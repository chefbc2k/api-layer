import {Interface,type Provider} from "ethers";
import {describe,it,expect,vi} from "vitest";
import {FundingSettlementProcessor,verifyUsdcReceipt,SettlementPending} from "./settlement.js";
import {BASE_SEPOLIA_USDC,BASE_USDC} from "./config.js";
const event=new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
const wallet="0x00000000000000000000000000000000000000aa",hash="0x"+"11".repeat(32),blockHash="0x"+"22".repeat(32),finalHash="0x"+"33".repeat(32);
export function receiptFixture(amount=10_000_001n) {
  const encoded=event.encodeEventLog(event.getEvent("Transfer")!,["0x00000000000000000000000000000000000000bb",wallet,amount]);
  const receipt={status:1,hash,blockNumber:10,blockHash,logs:[{address:BASE_SEPOLIA_USDC,index:3,removed:false,...encoded}]};
  const rpc={getNetwork:vi.fn(async()=>({chainId:84532n})),getTransactionReceipt:vi.fn(async()=>receipt),getBlock:vi.fn(async(tag:unknown)=>tag===10?{number:10,hash:blockHash}:{number:64,hash:finalHash})};
  const expected={chainId:84532,txHash:hash,recipient:wallet,amountUnits:amount};
  return {receipt,rpc,expected,run:()=>verifyUsdcReceipt(rpc as unknown as Provider,expected)};
}
describe("exact finalized USDC receipt verification",()=>{
  it("returns a precise unique transfer identity without rounding",async()=>{
    const {run}=receiptFixture(1_000_000_000_000_000_001n);
    expect(await run()).toMatchObject({txHash:hash,logIndex:3,tokenAddress:BASE_SEPOLIA_USDC,recipient:wallet,amountUnits:"1000000000000000001",blockHash,finalizedBlockNumber:64});
  });
  it("selects the Base mainnet USDC contract for production-chain receipts",async()=>{
    const {receipt,rpc,expected}=receiptFixture();
    expected.chainId=8453;
    receipt.logs[0].address=BASE_USDC;
    rpc.getNetwork.mockResolvedValue({chainId:8453n} as never);

    await expect(verifyUsdcReceipt(rpc as unknown as Provider,expected)).resolves.toMatchObject({chainId:8453,tokenAddress:BASE_USDC});
  });
  it("fails closed when a matching transfer topic cannot be decoded",async()=>{
    const {rpc,expected}=receiptFixture();
    const parser=vi.spyOn(Interface.prototype,"parseLog").mockReturnValue(null);

    try {
      await expect(verifyUsdcReceipt(rpc as unknown as Provider,expected)).rejects.toThrow("invalid_transfer_log");
    } finally {
      parser.mockRestore();
    }
  });
  it.each(["chain","hash","token","recipient","amount","failed","duplicate"])("rejects mismatched %s evidence",async mode=>{
    const {receipt,rpc,expected,run}=receiptFixture();
    if(mode==="chain") expected.chainId=8453;
    if(mode==="hash") receipt.hash="0x"+"44".repeat(32);
    if(mode==="token") receipt.logs[0].address=wallet;
    if(mode==="recipient") expected.recipient="0x00000000000000000000000000000000000000cc";
    if(mode==="amount") expected.amountUnits--;
    if(mode==="failed") receipt.status=0;
    if(mode==="duplicate") receipt.logs.push({...receipt.logs[0],index:4});
    await expect(run()).rejects.toThrow();expect(rpc.getTransactionReceipt.mock.calls.length).toBeLessThanOrEqual(1);
  });
  it("waits for a receipt and never substitutes latest for finalized",async()=>{
    const {rpc,run}=receiptFixture();rpc.getTransactionReceipt.mockResolvedValueOnce(null as never);
    await expect(run()).rejects.toBeInstanceOf(SettlementPending);
    rpc.getBlock.mockImplementationOnce(async()=>({number:9,hash:finalHash}));
    await expect(run()).rejects.toBeInstanceOf(SettlementPending);
    expect(rpc.getBlock.mock.calls[0][0]).toBe("finalized");
  });
  it("rejects removed or reorged logs before recording settlement",async()=>{
    const {receipt,rpc,run}=receiptFixture();receipt.logs[0].removed=true;await expect(run()).rejects.toBeInstanceOf(SettlementPending);
    receipt.logs[0].removed=false;rpc.getBlock.mockResolvedValueOnce({number:64,hash:finalHash}).mockResolvedValueOnce({number:10,hash:"0xwrong"});
    await expect(run()).rejects.toBeInstanceOf(SettlementPending);
  });
  it("detects block identity changing during verification",async()=>{
    const {rpc,run}=receiptFixture();rpc.getBlock.mockResolvedValueOnce({number:64,hash:finalHash}).mockResolvedValueOnce({number:10,hash:blockHash}).mockResolvedValueOnce({number:10,hash:"0xchanged"});
    await expect(run()).rejects.toBeInstanceOf(SettlementPending);
  });
  it("does not accept unavailable finality or invalid amounts",async()=>{
    const {rpc,expected,run}=receiptFixture();rpc.getBlock.mockRejectedValueOnce(new Error("finalized unsupported"));await expect(run()).rejects.toThrow();
    expected.amountUnits=0n;await expect(run()).rejects.toThrow("invalid_settlement_expectation");
  });
  it("returns idle and releases the database client when no settlement is due",async()=>{
    const query=vi.fn().mockResolvedValue({rows:[],rowCount:0});
    const release=vi.fn();
    const pool={connect:vi.fn().mockResolvedValue({query,release})};
    const processor=new FundingSettlementProcessor(pool as never,{} as Provider,8453);

    await expect(processor.runOne()).resolves.toBe("idle");

    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });
  it("schedules an unavailable receipt provider for retry and records a sanitized category",async()=>{
    const attempt={id:"attempt-1",provider_tx_hash:hash,expected_usdc_units:"10000001",wallet_address:wallet,sandbox:true};
    const query=vi.fn(async(sql:string)=>sql.startsWith("SELECT * FROM funding_attempts")?{rows:[attempt],rowCount:1}:{rows:[],rowCount:1});
    const release=vi.fn();
    const pool={connect:vi.fn().mockResolvedValue({query,release})};
    const provider={getNetwork:vi.fn().mockResolvedValue({chainId:84532n}),getTransactionReceipt:vi.fn().mockRejectedValue(new Error("private RPC credential failure"))};
    const processor=new FundingSettlementProcessor(pool as never,provider as unknown as Provider,84532);

    await expect(processor.runOne()).resolves.toBe("attention");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE funding_attempts SET settlement_error"),["attempt-1","settlement_rpc_unavailable",3600]);
    expect(release).toHaveBeenCalledOnce();
  });
  it("keeps attempts without provider receipt metadata pending",async()=>{
    const attempt={id:"attempt-metadata",provider_tx_hash:null,expected_usdc_units:null,wallet_address:wallet,sandbox:true};
    const query=vi.fn(async(sql:string)=>sql.startsWith("SELECT * FROM funding_attempts")?{rows:[attempt],rowCount:1}:{rows:[],rowCount:1});
    const release=vi.fn();
    const pool={connect:vi.fn().mockResolvedValue({query,release})};
    const processor=new FundingSettlementProcessor(pool as never,{} as Provider,84532);

    await expect(processor.runOne()).resolves.toBe("pending");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE funding_attempts SET settlement_error"),["attempt-metadata","provider_receipt_metadata_pending",30]);
    expect(release).toHaveBeenCalledOnce();
  });
  it("records a unique settlement identity conflict without accepting the receipt",async()=>{
    const {rpc}=receiptFixture();
    const attempt={id:"attempt-conflict",provider_tx_hash:hash,expected_usdc_units:"10000001",wallet_address:wallet,sandbox:true};
    const identityConflict=Object.assign(new Error("duplicate settlement identity"),{code:"23505"});
    const query=vi.fn(async(sql:string)=>{
      if(sql.startsWith("SELECT * FROM funding_attempts"))return {rows:[attempt],rowCount:1};
      if(sql.includes("INSERT INTO funding_settlements"))throw identityConflict;
      return {rows:[],rowCount:1};
    });
    const release=vi.fn();
    const pool={connect:vi.fn().mockResolvedValue({query,release})};
    const processor=new FundingSettlementProcessor(pool as never,rpc as unknown as Provider,84532);

    await expect(processor.runOne()).resolves.toBe("attention");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE funding_attempts SET settlement_error"),["attempt-conflict","settlement_identity_conflict",3600]);
    expect(release).toHaveBeenCalledOnce();
  });
  it("does not accept valid Base Sepolia receipts as production settlement",async()=>{
    const {rpc}=receiptFixture();
    const attempt={id:"attempt-2",provider_tx_hash:hash,expected_usdc_units:"10000001",wallet_address:wallet,sandbox:false};
    const query=vi.fn(async(sql:string)=>sql.startsWith("SELECT * FROM funding_attempts")?{rows:[attempt],rowCount:1}:{rows:[],rowCount:1});
    const pool={connect:vi.fn().mockResolvedValue({query,release:vi.fn()})};
    const processor=new FundingSettlementProcessor(pool as never,rpc as unknown as Provider,84532);

    await expect(processor.runOne()).resolves.toBe("attention");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE funding_attempts SET settlement_error"),["attempt-2","settlement_chain_mismatch",3600]);
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("INSERT INTO funding_settlements"),expect.any(Array));
  });
  it("persists a valid sandbox receipt as test-only settlement",async()=>{
    const {rpc}=receiptFixture();
    const attempt={id:"attempt-3",provider_tx_hash:hash,expected_usdc_units:"10000001",wallet_address:wallet,sandbox:true};
    const query=vi.fn(async(sql:string)=>sql.startsWith("SELECT * FROM funding_attempts")?{rows:[attempt],rowCount:1}:{rows:[],rowCount:1});
    const release=vi.fn();
    const pool={connect:vi.fn().mockResolvedValue({query,release})};
    const processor=new FundingSettlementProcessor(pool as never,rpc as unknown as Provider,84532);

    await expect(processor.runOne()).resolves.toBe("test_verified");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO funding_settlements"),[
      "attempt-3",84532,hash,3,10,blockHash.toLowerCase(),BASE_SEPOLIA_USDC,wallet, "10000001",true,
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE funding_attempts SET settlement_status"),["attempt-3","test_verified"]);
    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });
  it("rolls back and releases the client when the outer transaction fails",async()=>{
    const failure=new Error("database transaction unavailable");
    const query=vi.fn().mockRejectedValueOnce(failure).mockRejectedValueOnce(new Error("rollback unavailable"));
    const release=vi.fn();
    const pool={connect:vi.fn().mockResolvedValue({query,release})};
    const processor=new FundingSettlementProcessor(pool as never,{} as Provider,8453);

    await expect(processor.runOne()).rejects.toBe(failure);

    expect(query).toHaveBeenNthCalledWith(2,"ROLLBACK");
    expect(release).toHaveBeenCalledOnce();
  });
});
