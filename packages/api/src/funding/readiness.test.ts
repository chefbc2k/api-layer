import { Interface,type Provider } from "ethers";
import { describe,it,expect,vi } from "vitest";
import { assertFreshReadinessBlock, inspectReadiness } from "./readiness.js";
import { BASE_USDC, BASE_SEPOLIA_USDC } from "./config.js";
const wallet="0x00000000000000000000000000000000000000aa",diamond="0x00000000000000000000000000000000000000dd";
const nowMs=Date.parse("2026-10-27T00:00:00Z"),nowSeconds=Math.floor(nowMs/1000);
const abi=new Interface(["function getUsdcToken() view returns(address)","function getListing(uint256) view returns(tuple(uint256 tokenId,address seller,uint256 price,uint256 createdAt,uint256 createdBlock,uint256 lastUpdateBlock,uint256 expiresAt,bool isActive))","function decimals() view returns(uint8)","function balanceOf(address) view returns(uint256)","function allowance(address,address) view returns(uint256)"]);
function fixture(patch:Record<string,unknown>={}) {
  const settings={chain:84532,token:BASE_SEPOLIA_USDC,decimals:6,balance:10_000_001n,allowance:10_000_001n,price:10_000_001n,native:10n**18n,code:"0x",active:true,expiry:0n,seller:"0x00000000000000000000000000000000000000bb",blockNumber:100,blockTimestamp:nowSeconds,blockHashes:["0xblock","0xblock"],...patch};
  const call=vi.fn(async (tx:{data:string})=>{
    const parsed=abi.parseTransaction(tx)!;
    const values:Record<string,unknown[]>={getUsdcToken:[settings.token],getListing:[[1,settings.seller,settings.price,0,0,0,settings.expiry,settings.active]],decimals:[settings.decimals],balanceOf:[settings.balance],allowance:[settings.allowance]};
    return abi.encodeFunctionResult(parsed.name,values[parsed.name]);
  });
  let blockRead=0;
  const rpc={getNetwork:vi.fn(async()=>({chainId:BigInt(settings.chain)})),getBlockNumber:vi.fn(async()=>100),getBlock:vi.fn(async()=>({number:settings.blockNumber,timestamp:settings.blockTimestamp,hash:settings.blockHashes[Math.min(blockRead++,settings.blockHashes.length-1)]})),call,getBalance:vi.fn(async()=>settings.native),getCode:vi.fn(async()=>settings.code),estimateGas:vi.fn(async()=>100_000n),getFeeData:vi.fn(async()=>({maxFeePerGas:2n,gasPrice:1n}))};
  return {rpc,run:()=>inspectReadiness(rpc as unknown as Provider,settings.chain,diamond,wallet,"1",nowMs)};
}
describe("live customer wallet readiness",()=>{
  it("reads exact USDC units and actual diamond allowance, estimates bounded gas without authorizing a purchase",async()=>{
    const {rpc,run}=fixture(); const result=await run();
    expect(result).toMatchObject({requiredUsdcUnits:"10000001",balanceUsdcUnits:"10000001",allowanceUsdcUnits:"10000001",gasUnits:"120000",gasBudgetWei:"240000",readiness:"ready_for_user_signature",purchaseAuthorized:false,settlementStatus:"unverified"});
    const allowance=rpc.call.mock.calls.map(([tx])=>abi.parseTransaction(tx)).find(tx=>tx?.name==="allowance")!;
    expect(String(allowance.args[1]).toLowerCase()).toBe(diamond);
    expect(rpc.estimateGas).toHaveBeenCalledWith(expect.objectContaining({to:expect.stringMatching(/dd$/i),from:expect.stringMatching(/aa$/i)}));
  });
  it.each([{balance:10_000_000n},{allowance:10_000_000n}])("reports insufficient units before gas estimation %s",async patch=>{
    const {rpc,run}=fixture(patch);expect((await run()).readiness).toBe("action_required"); expect(rpc.estimateGas).not.toHaveBeenCalled();
  });
  it("does not treat global relay configuration as customer sponsorship",async()=>{
    const {rpc,run}=fixture({code:"0x6000"});expect((await run()).blockers).toContain("customer_sponsorship_unverified");expect(rpc.estimateGas).not.toHaveBeenCalled();
  });
  it("reports gas shortage and failed simulations explicitly",async()=>{
    expect((await fixture({native:1n}).run()).blockers).toContain("insufficient_gas");
    const {rpc,run}=fixture();rpc.estimateGas.mockRejectedValueOnce(new Error("private provider error"));
    expect((await run()).blockers).toEqual(["purchase_simulation_unavailable"]);
  });
  it("uses the legacy gas-price quote when max fee is unavailable",async()=>{
    const {rpc,run}=fixture();rpc.getFeeData.mockResolvedValueOnce({maxFeePerGas:null,gasPrice:3n} as never);
    expect(await run()).toMatchObject({gasBudgetWei:"360000",readiness:"ready_for_user_signature"});
  });
  it("selects native USDC for Base mainnet",async()=>{
    const result=await fixture({chain:8453,token:BASE_USDC}).run();
    expect(result).toMatchObject({chainId:8453,readiness:"ready_for_user_signature"});
    expect(result.tokenAddress.toLowerCase()).toBe(BASE_USDC.toLowerCase());
  });
  it("rejects a missing or mismatched height in the RPC block snapshot",async()=>{
    const missing=fixture();missing.rpc.getBlock.mockResolvedValueOnce(null as never);
    await expect(missing.run()).rejects.toThrow("Readiness block unavailable");
    const mismatched=fixture();mismatched.rpc.getBlock.mockResolvedValueOnce({number:99,timestamp:nowSeconds,hash:"0xblock"} as never);
    await expect(mismatched.run()).rejects.toThrow("stale or inconsistent");
    const hashless=fixture();hashless.rpc.getBlock.mockResolvedValueOnce({number:100,timestamp:nowSeconds,hash:null} as never);
    await expect(hashless.run()).rejects.toThrow("stale or inconsistent");
  });
  it("rejects missing hashes and non-integer timestamps in the initial snapshot",async()=>{
    await expect(fixture({blockHashes:[null,"0xblock"]}).run()).rejects.toThrow("stale or inconsistent");
    await expect(fixture({blockTimestamp:Number.NaN}).run()).rejects.toThrow("stale or inconsistent");
    await expect(fixture({blockTimestamp:nowSeconds+0.5}).run()).rejects.toThrow("stale or inconsistent");
  });
  it.each([{chain:1},{token:wallet},{decimals:18},{active:false},{expiry:999n},{price:0n}])("rejects wrong deployment or unavailable listing %s",async patch=>{
    await expect(fixture(patch).run()).rejects.toThrow();
  });
  it("allows the listing through its exact expiry timestamp and rejects an expiry one second earlier",async()=>{
    expect((await fixture({expiry:BigInt(nowSeconds)}).run()).readiness).toBe("ready_for_user_signature");
    await expect(fixture({expiry:BigInt(nowSeconds-1)}).run()).rejects.toThrow("Listing is unavailable");
  });
  it("rejects the authenticated buyer as listing seller",async()=>{
    await expect(fixture({seller:wallet}).run()).rejects.toThrow("Listing is unavailable");
  });
  it("does not estimate customer gas for a contract wallet and reports unusable fee data",async()=>{
    const contractWallet=fixture({code:"0x6000"});
    expect((await contractWallet.run()).blockers).toContain("customer_sponsorship_unverified");
    expect(contractWallet.rpc.estimateGas).not.toHaveBeenCalled();
    const noFee=fixture();noFee.rpc.getFeeData.mockResolvedValueOnce({maxFeePerGas:null,gasPrice:null} as never);
    expect((await noFee.run()).blockers).toContain("purchase_simulation_unavailable");
  });
  it.each([
    [{blockNumber:99},0],
    [{blockTimestamp:nowSeconds-301},0],
    [{blockTimestamp:nowSeconds+31},0],
    [{blockHashes:["0xfirst","0xsecond"]},0],
  ] as const)("fails closed for stale, future, mismatched, or reorged RPC snapshots %#",async (patch,gasCalls)=>{
    const {rpc,run}=fixture(patch);
    await expect(run()).rejects.toThrow("stale or inconsistent");
    expect(rpc.estimateGas).toHaveBeenCalledTimes(gasCalls);
  });
  it("enforces the exact freshness boundaries",()=>{
    expect(()=>assertFreshReadinessBlock({number:100,timestamp:nowSeconds-300,hash:"0xhash"},100,nowMs)).not.toThrow();
    expect(()=>assertFreshReadinessBlock({number:100,timestamp:nowSeconds+30,hash:"0xhash"},100,nowMs)).not.toThrow();
  });
});
