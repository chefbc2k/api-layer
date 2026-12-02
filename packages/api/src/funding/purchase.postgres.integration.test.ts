import {randomUUID} from "node:crypto";
import express from "express";
import {Pool} from "pg";
import {Interface} from "ethers";
import {afterAll,describe,it,expect,vi} from "vitest";
import {createPurchaseRouter} from "./purchase.js";
import {FundingStore} from "./store.js";
import {BASE_SEPOLIA_USDC,BASE_USDC} from "./config.js";
import {loadApiKeys} from "../shared/auth.js";
import {RateLimiter} from "../shared/rate-limit.js";
import type {ApiExecutionContext} from "../shared/execution-context.js";
const database=process.env.API_LAYER_FUNDING_TEST_DB_URL,wallet="0x00000000000000000000000000000000000000aa";
describe.skipIf(!database)("private durable funding purchase",()=>{
 const pool=new Pool({connectionString:database});afterAll(async()=>{await pool.end();});
 async function setup(providerOverride?:Record<string,unknown>,routePool:Pool=pool,sandbox=true){
  const userId="purchase_"+randomUUID().replaceAll("-",""),store=new FundingStore(pool);
  const {attempt}=await store.beginAttempt({userId,kind:"hosted",key:"purchase_test_0001",fingerprint:"b".repeat(64),wallet,chainId:sandbox?84532:8453,sandbox});
  const apiKeys=loadApiKeys({API_LAYER_KEYS_JSON:JSON.stringify(Object.fromEntries(["buyer","role-only-buyer","read-only","founder","admin","operator","seller","licensee","collaborator"].map(role=>[role,{label:role,roles:[role==="role-only-buyer"?"buyer":role],fundingUserId:role==="buyer" || role==="read-only"?userId:undefined,walletAddress:wallet}])))});
  const withProvider=vi.fn(async(_kind:string,_operation:string,callback:(provider:unknown)=>unknown)=>callback(providerOverride??{}));
  const context={config:{chainId:sandbox?84532:8453,diamondAddress:"0x00000000000000000000000000000000000000dd"},apiKeys,rateLimiter:new RateLimiter(),providerRouter:{withProvider}} as unknown as ApiExecutionContext;
  const app=express();app.use(express.json());app.use(createPurchaseRouter(context,routePool,sandbox));const server=app.listen(0,"127.0.0.1");await new Promise<void>(resolve=>server.once("listening",resolve));
  const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/v1/funding/purchase-requests`;
  const call=(url=base,key="buyer",body:unknown={fundingAttemptId:attempt.id,tokenId:"1",expectedPriceUsdcUnits:"1",expectedSeller:"0x00000000000000000000000000000000000000bb",authorizePurchase:true},extra={})=>fetch(url,{method:"POST",headers:{"content-type":"application/json","x-api-key":key,...extra},body:JSON.stringify(body)});
  return{userId,attempt,call,base,withProvider,close:async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}};
 }
 it("requires real verified settlement, exact mode/chain/customer and never calls RPC on invalid funding",async()=>{
  const f=await setup();try{const invalid=await f.call();expect(invalid.status).toBe(409);expect(await invalid.json()).toMatchObject({error:"Verified customer funding settlement required"});await pool.query("UPDATE funding_attempts SET settlement_status='test_verified',user_id='different' WHERE id=$1",[f.attempt.id]);expect((await f.call()).status).toBe(409);await pool.query("UPDATE funding_attempts SET user_id=$2,settlement_status='verified' WHERE id=$1",[f.attempt.id,f.userId]);expect((await f.call()).status).toBe(409);expect(f.withProvider).not.toHaveBeenCalled();}finally{await f.close();}
 });
 it("hides upstream purchase-provider errors from the customer response",async()=>{
  const provider={getNetwork:vi.fn(async()=>({chainId:84532n})),getBlockNumber:vi.fn(async()=>100),getBlock:vi.fn(async()=>({number:100,timestamp:Math.floor(Date.now()/1000),hash:"0x"+"ab".repeat(32)})),call:vi.fn(async()=>{throw new Error("sensitive upstream detail");})};
  const f=await setup(provider);try{await pool.query("UPDATE funding_attempts SET settlement_status='test_verified' WHERE id=$1",[f.attempt.id]);const response=await f.call();expect(response.status).toBe(500);expect(await response.json()).toMatchObject({error:"Funding purchase unavailable"});expect(provider.call).toHaveBeenCalled();}finally{await f.close();}
 });
 it("denies unknown, reader, role-only and substituted wallets on both routes before chain access",async()=>{
  const f=await setup();try{for(const path of [f.base,f.base+"/"+randomUUID()+"/receipt"]){for(const key of ["unknown","role-only-buyer","read-only","founder","admin","operator","seller","licensee","collaborator"]){expect([401,403]).toContain((await f.call(path,key,{})).status);}expect((await f.call(path,"buyer",{},{"x-wallet-address":"0x00000000000000000000000000000000000000cc"})).status).toBe(403);}expect(f.withProvider).not.toHaveBeenCalled();}finally{await f.close();}
 });
 it("keeps receipt lookup owner scoped and prevents duplicate chain transaction attribution in durable SQL",async()=>{
  const f=await setup();try{
   const saved=await pool.query("INSERT INTO funding_purchase_requests(user_id,wallet_address,funding_attempt_id,chain_id,sandbox,intent,expires_at,tx_hash) VALUES($1,$2,$3,84532,true,'{}',now(),$4) RETURNING id",[f.userId,wallet,f.attempt.id,"0x"+"67".repeat(32)]);
   await pool.query("UPDATE funding_purchase_requests SET user_id='other' WHERE id=$1",[saved.rows[0].id]);expect((await f.call(f.base+"/"+saved.rows[0].id+"/receipt","buyer",{txHash:"0x"+"67".repeat(32)})).status).toBe(404);expect(f.withProvider).not.toHaveBeenCalled();
   await expect(pool.query("INSERT INTO funding_purchase_requests(user_id,wallet_address,funding_attempt_id,chain_id,sandbox,intent,expires_at,tx_hash) VALUES($1,$2,$3,84532,true,'{}',now(),$4)",[f.userId,wallet,f.attempt.id,"0x"+"67".repeat(32)])).rejects.toMatchObject({code:"23505"});
   const client=await pool.connect();try{for(const role of ["anon","authenticated"]){await client.query(`SET ROLE ${role}`);await expect(client.query("SELECT * FROM funding_purchase_requests")).rejects.toThrow("permission denied");await client.query("RESET ROLE");}}finally{client.release();}
  }finally{await f.close();}
 });
 it.each([{sandbox:true,settlement:"test_verified",status:"test_confirmed"},{sandbox:false,settlement:"verified",status:"confirmed"}])("persists and confirms a customer purchase in sandbox=$sandbox mode",async({sandbox,settlement,status})=>{
  const buyer=wallet,diamond="0x00000000000000000000000000000000000000dd",seller="0x00000000000000000000000000000000000000bb";
  const marketAbi=new Interface(["function getUsdcToken() view returns(address)","function getListing(uint256) view returns(tuple(uint256 tokenId,address seller,uint256 price,uint256 createdAt,uint256 createdBlock,uint256 lastUpdateBlock,uint256 expiresAt,bool isActive))","function decimals() view returns(uint8)","function balanceOf(address) view returns(uint256)","function allowance(address,address) view returns(uint256)","function ownerOf(uint256) view returns(address)","function getOriginalOwner(uint256) view returns(address)","function isInEscrow(uint256) view returns(bool)","function isPaused() view returns(bool)","function paymentPaused() view returns(bool)","function purchaseAsset(uint256)","event AssetPurchased(uint256 indexed tokenId,address indexed seller,address indexed buyer,uint256 price)","event Transfer(address indexed from,address indexed to,uint256 value)"]);
  const tokenAddress=sandbox?BASE_SEPOLIA_USDC:BASE_USDC,chainId=sandbox?84532:8453;
  const values:Record<string,unknown[]>={getUsdcToken:[tokenAddress],getListing:[[1,seller,1n,0,0,0,0,true]],decimals:[6],balanceOf:[1n],allowance:[1n],ownerOf:[diamond],getOriginalOwner:[seller],isInEscrow:[true],isPaused:[false],paymentPaused:[false]};
  const blockHash="0x"+"ab".repeat(32),block={number:100,timestamp:Math.floor(Date.now()/1000),hash:blockHash};
  const hash="0x"+"cd".repeat(32);let forceWriteConflict=false,updateErrorCode:string|undefined;const routePool=new Proxy(pool,{get(target,property){if(property==="query")return (...args:unknown[])=>{if(forceWriteConflict&&String(args[0]).startsWith("UPDATE funding_purchase_requests SET tx_hash"))return Promise.resolve({rows:[],rowCount:0});return (pool.query as (...queryArgs:unknown[])=>Promise<unknown>)(...args).catch((error:unknown)=>{if(String(args[0]).startsWith("UPDATE funding_purchase_requests SET tx_hash"))updateErrorCode=(error as {code?:string}).code;throw error;});};const value=Reflect.get(target,property,target);return typeof value==="function"?value.bind(target):value;}});
  const provider={getNetwork:vi.fn(async()=>({chainId:BigInt(chainId)})),getBlockNumber:vi.fn(async()=>100),getBlock:vi.fn(async()=>block),getCode:vi.fn(async()=>"0x"),getBalance:vi.fn(async()=>10n**18n),estimateGas:vi.fn(async()=>100000n),getFeeData:vi.fn(async()=>({maxFeePerGas:2n})),call:vi.fn(async(tx:{data:string})=>{const parsed=marketAbi.parseTransaction(tx)!;return marketAbi.encodeFunctionResult(parsed.name,values[parsed.name]);})};
  const f=await setup(provider,routePool,sandbox);try{
   await pool.query("UPDATE funding_attempts SET settlement_status=$2 WHERE id=$1",[f.attempt.id,settlement]);
   const prepared=await f.call();expect(prepared.status).toBe(200);const intent=await prepared.json() as {requestId:string;transaction:{data:string};priceUsdcUnits:string};expect(intent).toMatchObject({priceUsdcUnits:"1",requiresUserSignature:true,mustRevalidateBeforeSigning:true});
   const stored=await pool.query("SELECT user_id,wallet_address,funding_attempt_id,chain_id,sandbox,intent,tx_hash FROM funding_purchase_requests WHERE id=$1",[intent.requestId]);expect(stored.rows[0]).toMatchObject({user_id:f.userId,wallet_address:buyer,funding_attempt_id:f.attempt.id,chain_id:String(chainId),sandbox,tx_hash:null});expect(stored.rows[0].intent).toMatchObject({transaction:{data:intent.transaction.data},requiresUserSignature:true});
   const event=marketAbi.encodeEventLog(marketAbi.getEvent("AssetPurchased")!,[1,seller,buyer,1n]),debit=marketAbi.encodeEventLog(marketAbi.getEvent("Transfer")!,[buyer,seller,1n]);
   Object.assign(provider,{getTransaction:vi.fn(async()=>({hash,chainId:BigInt(chainId),from:buyer,to:diamond,data:intent.transaction.data,value:0n})),getTransactionReceipt:vi.fn(async()=>({hash,status:1,blockNumber:100,blockHash,logs:[{address:diamond,...event,removed:false},{address:tokenAddress,...debit,removed:false}]}))});values.ownerOf=[buyer];
   await pool.query("UPDATE funding_purchase_requests SET expires_at=now()-interval '1 second' WHERE id=$1",[intent.requestId]);
   const confirmed=await f.call(f.base+"/"+intent.requestId+"/receipt","buyer",{txHash:hash});expect(confirmed.status).toBe(200);expect(await confirmed.json()).toMatchObject({requestId:intent.requestId,status,late:true,proof:{txHash:hash,priceUsdcUnits:"1",owner:"0x00000000000000000000000000000000000000AA",blockNumber:100}});
   const proof=await pool.query("SELECT tx_hash,proof,confirmed_at FROM funding_purchase_requests WHERE id=$1",[intent.requestId]);expect(proof.rows[0].tx_hash).toBe(hash);expect(proof.rows[0].confirmed_at).not.toBeNull();expect(proof.rows[0].proof).toMatchObject({txHash:hash,owner:"0x00000000000000000000000000000000000000AA",priceUsdcUnits:"1"});
   const duplicate=await pool.query("INSERT INTO funding_purchase_requests(user_id,wallet_address,funding_attempt_id,chain_id,sandbox,intent,expires_at) VALUES($1,$2,$3,$4,$5,$6::jsonb,now()) RETURNING id",[f.userId,buyer,f.attempt.id,chainId,sandbox,JSON.stringify(stored.rows[0].intent)]);
   updateErrorCode=undefined;const duplicateReceipt=await f.call(f.base+"/"+duplicate.rows[0].id+"/receipt","buyer",{txHash:hash});expect(duplicateReceipt.status).toBe(409);expect(await duplicateReceipt.json()).toMatchObject({error:"Invalid funding purchase request"});expect(updateErrorCode).toBe("23505");
   expect((await f.call(f.base+"/"+intent.requestId+"/receipt","buyer",{txHash:"0x"+"ef".repeat(32)})).status).toBe(409);
   forceWriteConflict=true;expect((await f.call(f.base+"/"+intent.requestId+"/receipt","buyer",{txHash:hash})).status).toBe(409);
  }finally{await f.close();}
 });
});
