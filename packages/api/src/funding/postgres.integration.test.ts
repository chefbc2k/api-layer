import { createHash } from "node:crypto";
import { FundingProcessor } from "./processor.js";
import { PostgresWebhookInbox } from "./webhook.js";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { FundingStore } from "./store.js";
import { BASE_USDC } from "./config.js";

const database = process.env.API_LAYER_FUNDING_TEST_DB_URL;
describe.skipIf(!database)("durable PostgreSQL funding quotes", () => {
  const pool = new Pool({ connectionString: database });
  const store = new FundingStore(pool);
  afterAll(async () => { await pool.end(); });
  const input = {
    userId: "funding_customer_a", wallet: "0x00000000000000000000000000000000000000AA", chainId: 8453,
    token: BASE_USDC, paymentMethod: "GUEST_CHECKOUT_APPLE_PAY", requestAmount: "100", amountKind: "purchase" as const, sandbox: true,
    quote: { paymentTotal: "100.75", paymentSubtotal: "100", paymentCurrency: "USD" as const,
      purchaseAmount: "100.000000", purchaseCurrency: "USDC" as const, destinationAddress: "0x00000000000000000000000000000000000000AA",
      destinationNetwork: "base" as const, fees: [{ type: "FEE_TYPE_NETWORK", amount: "0.75", currency: "USD" as const }] },
  };

  it("persists exact decimal pricing across independent connections and denies another owner", async () => {
    const record = await store.insertQuote(input);
    expect(record.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(new Date(record.expiresAt).getTime()).toBeGreaterThan(Date.now());
    const otherPool = new Pool({ connectionString: database });
    try {
      const restarted = new FundingStore(otherPool);
      expect(await restarted.getQuote(record.id, input.userId)).toEqual(input.quote);
      expect(await restarted.getQuote(record.id, "funding_customer_b")).toBeNull();
      const row = await otherPool.query("SELECT request_amount::text, wallet_address FROM funding_quotes WHERE id=$1", [record.id]);
      expect(row.rows[0]).toEqual({ request_amount: "100.000000", wallet_address: input.wallet.toLowerCase() });
    } finally { await otherPool.end(); }
  });

  it("does not return expired quotes", async () => {
    const record = await store.insertQuote(input);
    await pool.query("UPDATE funding_quotes SET created_at=now()-interval '2 minutes', expires_at=now()-interval '1 minute' WHERE id=$1", [record.id]);
    expect(await store.getQuote(record.id, input.userId)).toBeNull();
  });

  it("prevents public and browser-authenticated access to private pricing records", async () => {
    const client = await pool.connect();
    try {
      for (const role of ["anon", "authenticated"]) {
        await client.query(`SET ROLE ${role}`);
        await expect(client.query("SELECT * FROM funding_quotes")).rejects.toThrow("permission denied");
        await client.query("RESET ROLE");
      }
      await client.query("SET ROLE service_role");
      expect((await client.query("SELECT * FROM funding_quotes")).rows.length).toBeGreaterThan(0);
    } finally { await client.query("RESET ROLE"); client.release(); }
  });

  it.each([
    { requestAmount: "0" }, { requestAmount: "-1" }, { paymentMethod: "CARD" }, { chainId: 1 }, { chainId: 84532, sandbox: false },
  ])("enforces database financial constraints %j", async patch => {
    await expect(store.insertQuote({ ...input, ...patch })).rejects.toThrow();
  });
});

describe.skipIf(!database)("durable checkout concurrency and restart", () => {
  const pool = new Pool({ connectionString: database });
  const store = new FundingStore(pool);
  afterAll(async () => { await pool.end(); });
  const input = (userId: string, key = "checkout_key_0001") => ({ userId, key, kind: "hosted" as const,
    fingerprint: "a".repeat(64), wallet: "0x00000000000000000000000000000000000000aa", chainId: 8453, sandbox: true });

  it("reserves exactly once across concurrent connections", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => store.beginAttempt(input("concurrent_owner"))));
    expect(results.filter(result => result.created)).toHaveLength(1);
    expect(new Set(results.map(result => result.attempt.id)).size).toBe(1);
  });
  it("rejects a changed fingerprint and a new key while creation is unresolved", async () => {
    await store.beginAttempt(input("locked_owner"));
    await expect(store.beginAttempt({ ...input("locked_owner"), fingerprint: "b".repeat(64) })).rejects.toThrow("different checkout");
    await expect(store.beginAttempt(input("locked_owner", "checkout_key_0002"))).rejects.toThrow("unresolved funding attempt");
  });
  it("persists ambiguity and blocks duplicates after a process restart", async () => {
    const { attempt } = await store.beginAttempt(input("restart_owner"));
    await store.markUncertain(attempt.id, "restart_owner");
    const restartedPool = new Pool({ connectionString: database });
    try {
      const restarted = new FundingStore(restartedPool);
      expect((await restarted.findAttempt("restart_owner", "hosted", "checkout_key_0001"))?.state).toBe("uncertain");
      await expect(restarted.beginAttempt(input("restart_owner", "checkout_key_0002"))).rejects.toThrow("unresolved funding attempt");
    } finally { await restartedPool.end(); }
  });
  it("never overwrites a committed result on a lost acknowledgement", async () => {
    const { attempt } = await store.beginAttempt(input("committed_owner"));
    await store.completeAttempt(attempt.id, "committed_owner", "encrypted-value", new Date(Date.now()+300_000));
    await store.markUncertain(attempt.id, "committed_owner");
    expect((await store.getAttempt(attempt.id, "committed_owner"))?.state).toBe("ready");
    expect(await store.getAttempt(attempt.id, "other_owner")).toBeNull();
    await expect(store.completeAttempt(attempt.id, "other_owner", "replacement", new Date())).rejects.toThrow();
  });
  it("paginates equal-timestamp rows deterministically without another owner's cursor", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const { attempt } = await store.beginAttempt(input("history_owner", `history_key_000${i}`));
      await store.completeAttempt(attempt.id, "history_owner", "ciphertext", new Date(Date.now()+300_000));
      ids.push(attempt.id);
    }
    await pool.query("UPDATE funding_attempts SET created_at='2026-01-01' WHERE user_id='history_owner'");
    const first = await store.history("history_owner", 2);
    const second = await store.history("history_owner", 2, first[1].id);
    expect([...first,...second].map(row => row.id)).toEqual(ids.sort().reverse());
    expect(await store.history("other_owner", 2, first[1].id)).toEqual([]);
  });
  it("denies browser roles access to checkout secrets", async () => {
    const client = await pool.connect();
    try {
      for (const role of ["anon", "authenticated"]) {
        await client.query(`SET ROLE ${role}`);
        await expect(client.query("SELECT * FROM funding_attempts")).rejects.toThrow("permission denied");
        await client.query("RESET ROLE");
      }
      await client.query("SET ROLE service_role");
      expect((await client.query("SELECT * FROM funding_attempts")).rowCount).toBeGreaterThan(0);
    } finally { await client.query("RESET ROLE"); client.release(); }
  });
});

describe.skipIf(!database)("durable webhook replay identity", () => {
  const pool = new Pool({ connectionString: database });
  afterAll(async () => { await pool.end(); });
  it("enqueues exactly once across concurrent writers and rejects identity collisions", async () => {
    const inbox = new PostgresWebhookInbox(pool);
    const results = await Promise.all(Array.from({length:8}, () => inbox.enqueue("delivery-1","onramp.updated","a".repeat(64),Buffer.from("{}"))));
    expect(results.filter(Boolean)).toHaveLength(1);
    const restartedPool = new Pool({connectionString:database});
    try { expect(await new PostgresWebhookInbox(restartedPool).enqueue("delivery-1","onramp.updated","a".repeat(64),Buffer.from("{}"))).toBe(false); }
    finally { await restartedPool.end(); }
    await expect(inbox.enqueue("delivery-1","onramp.updated","b".repeat(64),Buffer.from("different"))).rejects.toThrow("collision");
    await expect(inbox.enqueue("delivery-1","different","a".repeat(64),Buffer.from("{}"))).rejects.toThrow("collision");
  });
  it("keeps authenticated provider bytes private from browser roles", async () => {
    const client=await pool.connect();
    try { await client.query("SET ROLE authenticated"); await expect(client.query("SELECT raw_body FROM funding_webhook_inbox")).rejects.toThrow("permission denied"); }
    finally { await client.query("RESET ROLE"); client.release(); }
  });
});

describe.skipIf(!database)("funding event processing", () => {
  const pool=new Pool({connectionString:database});
  const store=new FundingStore(pool);
  afterAll(async()=>{await pool.end();});
  const wallet="0x00000000000000000000000000000000000000aa";
  async function fixture(userId:string) {
    const {attempt}=await store.beginAttempt({userId,kind:"hosted",key:"processor_request",fingerprint:"a".repeat(64),wallet,chainId:8453,sandbox:true});
    const event={eventType:"onramp.transaction.updated",transactionId:crypto.randomUUID(),partnerUserRef:attempt.provider_user_ref,
      walletAddress:wallet,purchaseCurrency:"USDC",purchaseNetwork:"base",purchaseAmount:{currency:"USDC",value:"10.000001"},
      createdAt:"2026-10-27T00:00:00Z",status:"ONRAMP_TRANSACTION_STATUS_IN_PROGRESS"};
    return {attempt,event};
  }
  async function headlessAttempt(userId:string,key:string) {
    const quote=await store.insertQuote({userId,wallet,chainId:8453,token:BASE_USDC,paymentMethod:"GUEST_CHECKOUT_APPLE_PAY",requestAmount:"10",amountKind:"purchase",sandbox:true,
      quote:{paymentTotal:"10",paymentSubtotal:"10",paymentCurrency:"USD",purchaseAmount:"10",purchaseCurrency:"USDC",destinationAddress:wallet,destinationNetwork:"base",fees:[]}});
    return (await store.beginAttempt({userId,kind:"headless",key,fingerprint:"d".repeat(64),quoteId:quote.id,wallet,chainId:8453,sandbox:true})).attempt;
  }
  async function enqueue(id:string,event:unknown) {
    const raw=Buffer.from(JSON.stringify(event));
    await new PostgresWebhookInbox(pool).enqueue(id,"onramp.transaction.updated",createHash("sha256").update(raw).digest("hex"),raw);
  }
  async function drain() {
    for(let i=0;i<30;i++) if(await new FundingProcessor(pool,{getOrder:async()=>{throw new Error("not headless");}}).runOne()==="idle") break;
  }
  it("processes exactly once across simultaneous workers and persists restart-visible status",async()=>{
    // Quarantine unrelated prior inbox fixtures to isolate this worker proof.
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const {attempt,event}=await fixture("worker_owner"); await enqueue("worker_event",event);
    const worker=new FundingProcessor(pool,{getOrder:async()=>{throw new Error("not used");}});
    const results=await Promise.all([worker.runOne(),worker.runOne()]);
    expect(results.sort()).toEqual(["idle","processed"]);
    const restarted=new Pool({connectionString:database});
    try {
      const row=await new FundingStore(restarted).getAttempt(attempt.id,"worker_owner");
      expect(row?.provider_status).toBe("ONRAMP_ORDER_STATUS_PROCESSING"); expect(row?.state).toBe("ready");
      expect((await restarted.query("SELECT attempts,processed_at FROM funding_webhook_inbox WHERE event_id='worker_event'")).rows[0]).toMatchObject({attempts:1,processed_at:expect.any(Date)});
    } finally {await restarted.end();}
  });
  it("handles failure, late completion and reordered pending without claiming credit",async()=>{
    const {attempt,event}=await fixture("lifecycle_owner");
    for(const [id,status] of [["life1","ONRAMP_TRANSACTION_STATUS_FAILED"],["life2","ONRAMP_TRANSACTION_STATUS_SUCCESS"],["life3","ONRAMP_TRANSACTION_STATUS_IN_PROGRESS"]]) {
      await enqueue(id,{...event,status}); await drain();
    }
    const txHash="0x"+"cc".repeat(32);await enqueue("life4",{...event,status:"ONRAMP_TRANSACTION_STATUS_SUCCESS",completedAt:"2026-10-27T00:00:01Z",txHash});await drain();
    expect((await store.getAttempt(attempt.id,"lifecycle_owner"))?.provider_status).toBe("ONRAMP_ORDER_STATUS_COMPLETED");
    expect((await pool.query("SELECT provider_transaction_id,provider_tx_hash FROM funding_attempts WHERE id=$1",[attempt.id])).rows[0]).toEqual({provider_transaction_id:event.transactionId,provider_tx_hash:txHash});
  });
  it("classifies unsupported event types, payload/type mismatches, and malformed provider bytes",async()=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const inbox=new PostgresWebhookInbox(pool);
    const enqueueRaw=async(id:string,eventType:string,raw:Buffer)=>inbox.enqueue(id,eventType,createHash("sha256").update(raw).digest("hex"),raw);
    await enqueueRaw("unsupported_type","onramp.transaction.unknown",Buffer.from(JSON.stringify({eventType:"onramp.transaction.unknown"})));
    await enqueueRaw("mismatched_type","onramp.transaction.updated",Buffer.from(JSON.stringify({eventType:"onramp.transaction.failed"})));
    await enqueueRaw("malformed_provider_body","onramp.transaction.updated",Buffer.from("{"));
    const worker=new FundingProcessor(pool,{getOrder:async()=>{throw new Error("untrusted provider detail");}});
    for(let i=0;i<3;i++)expect(await worker.runOne()).toBe("retry");
    const rows=(await pool.query("SELECT event_id,last_error,attempts,processed_at FROM funding_webhook_inbox WHERE event_id=ANY($1::text[])",[ ["unsupported_type","mismatched_type","malformed_provider_body"] ])).rows;
    expect(Object.fromEntries(rows.map(row=>[row.event_id,row.last_error]))).toEqual({unsupported_type:"unsupported_event",mismatched_type:"unsupported_event",malformed_provider_body:"processing_failed"});
    expect(rows.every(row=>row.attempts===1 && row.processed_at===null)).toBe(true);
  });
  it("keeps poisoned/unknown events durable, retries then quarantines without leaking payloads",async()=>{
    await enqueue("unknown_event",{eventType:"onramp.transaction.updated",partnerUserRef:"unknown",secret:"never log this"});
    for(let i=0;i<8;i++) {
      await pool.query("UPDATE funding_webhook_inbox SET next_attempt_at=now() WHERE event_id='unknown_event'");
      await drain();
    }
    const row=(await pool.query("SELECT * FROM funding_webhook_inbox WHERE event_id='unknown_event'")).rows[0];
    expect(row.quarantined_at).toBeInstanceOf(Date); expect(row.processed_at).toBeNull(); expect(row.attempts).toBe(8);
    expect(row.last_error).toBe("unmatched_attempt"); expect(row.raw_body.toString()).toContain("never log this");
  });
  it("rolls back identity mismatches and preserves the unresolved reservation",async()=>{
    const {attempt,event}=await fixture("mismatch_owner"); await enqueue("mismatch_event",{...event,walletAddress:"0x00000000000000000000000000000000000000bb"});
    await drain(); expect((await store.getAttempt(attempt.id,"mismatch_owner"))?.state).toBe("creating");
    expect((await pool.query("SELECT processed_at,last_error FROM funding_webhook_inbox WHERE event_id='mismatch_event'")).rows[0]).toEqual({processed_at:null,last_error:"identity_mismatch"});
  });
  it.each([
    {name:"zero transaction amount",expectedUnits:null,storedHash:null,actualUnits:"0",actualHash:null,error:"invalid_amount"},
    {name:"settled amount mismatch",expectedUnits:"10000002",storedHash:null,actualUnits:"10.000001",actualHash:null,error:"invalid_amount"},
    {name:"settled transaction hash mismatch",expectedUnits:"10000001",storedHash:"0x"+"aa".repeat(32),actualUnits:"10.000001",actualHash:"0x"+"bb".repeat(32),error:"identity_mismatch"},
  ])("rejects $name before recording provider progress",async({name,expectedUnits,storedHash,actualUnits,actualHash,error})=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const userId=`processor_guard_${name.replaceAll(" ","_")}`,{attempt,event}=await fixture(userId);
    if(expectedUnits || storedHash)await pool.query("UPDATE funding_attempts SET settlement_status='test_verified',expected_usdc_units=$2,provider_tx_hash=$3 WHERE id=$1",[attempt.id,expectedUnits,storedHash]);
    const eventId=`processor_guard_${name.replaceAll(" ","_")}`;
    await enqueue(eventId,{...event,purchaseAmount:{currency:"USDC",value:actualUnits},...(actualHash?{txHash:actualHash}:{})});
    const worker=new FundingProcessor(pool,{getOrder:async()=>{throw new Error("not headless");}});
    expect(await worker.runOne()).toBe("retry");
    expect((await pool.query("SELECT last_error,processed_at FROM funding_webhook_inbox WHERE event_id=$1",[eventId])).rows[0]).toEqual({last_error:error,processed_at:null});
    expect((await store.getAttempt(attempt.id,userId))?.provider_status).toBeNull();
  });
  it("rejects a mismatched stable reference even when the canonical order ID locates its attempt",async()=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const attempt=await headlessAttempt("headless_wrong_ref","headless_wrong_ref_key"),orderId=crypto.randomUUID();
    await pool.query("UPDATE funding_attempts SET provider_order_id=$2 WHERE id=$1",[attempt.id,orderId]);
    await enqueue("headless_wrong_ref_event",{eventType:"onramp.transaction.updated",orderId,partnerUserRef:"wrong-reference"});
    expect(await new FundingProcessor(pool,{getOrder:async()=>{throw new Error("must not fetch wrong identity");}}).runOne()).toBe("retry");
    expect((await pool.query("SELECT last_error FROM funding_webhook_inbox WHERE event_id='headless_wrong_ref_event'")).rows[0].last_error).toBe("identity_mismatch");
  });
  it("rejects hosted/order mismatches and headless events without an order ID",async()=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const hosted=await fixture("hosted_order_mismatch"),hostedOrderId=crypto.randomUUID();
    await enqueue("hosted_order_mismatch_event",{...hosted.event,orderId:hostedOrderId});
    const hostedWorker=new FundingProcessor(pool,{getOrder:async()=>{throw new Error("must not fetch hosted order");}});
    expect(await hostedWorker.runOne()).toBe("retry");
    const headless=await headlessAttempt("headless_missing_order","headless_missing_order_key");
    await enqueue("headless_missing_order_event",{eventType:"onramp.transaction.updated",partnerUserRef:headless.provider_user_ref});
    expect(await hostedWorker.runOne()).toBe("retry");
    const errors=(await pool.query("SELECT event_id,last_error FROM funding_webhook_inbox WHERE event_id=ANY($1::text[])",[["hosted_order_mismatch_event","headless_missing_order_event"]])).rows;
    expect(Object.fromEntries(errors.map(row=>[row.event_id,row.last_error]))).toEqual({hosted_order_mismatch_event:"identity_mismatch",headless_missing_order_event:"identity_mismatch"});
  });
  it.each(["orderId","partnerUserRef","destinationAddress","updatedAt"])("rejects noncanonical provider order %s",async(field)=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const userId=`headless_order_${field}`,attempt=await headlessAttempt(userId,`headless_order_${field}_key`),orderId=crypto.randomUUID();
    await pool.query("UPDATE funding_attempts SET provider_order_id=$2 WHERE id=$1",[attempt.id,orderId]);
    await enqueue(`headless_order_${field}_event`,{eventType:"onramp.transaction.updated",orderId,partnerUserRef:attempt.provider_user_ref});
    const canonical={orderId,partnerUserRef:attempt.provider_user_ref!,status:"ONRAMP_ORDER_STATUS_COMPLETED",updatedAt:new Date().toISOString(),destinationAddress:wallet,destinationNetwork:"base",
      purchaseCurrency:"USDC",purchaseAmount:"10",paymentCurrency:"USD",paymentTotal:"10",paymentSubtotal:"10",fees:[]};
    const altered={...canonical};
    if(field==="orderId")altered.orderId=crypto.randomUUID();
    if(field==="partnerUserRef")altered.partnerUserRef="other-reference";
    if(field==="destinationAddress")altered.destinationAddress="0x00000000000000000000000000000000000000bb";
    if(field==="updatedAt")delete (altered as {updatedAt?:string}).updatedAt;
    const worker=new FundingProcessor(pool,{getOrder:async()=>altered});
    expect(await worker.runOne()).toBe("retry");
    expect((await pool.query("SELECT last_error FROM funding_webhook_inbox WHERE event_id=$1",[`headless_order_${field}_event`])).rows[0].last_error).toBe("identity_mismatch");
  });
  it("fetches canonical headless status and commits it atomically with inbox completion",async()=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const quote=await store.insertQuote({userId:"headless_worker",wallet,chainId:8453,token:BASE_USDC,paymentMethod:"GUEST_CHECKOUT_APPLE_PAY",requestAmount:"10",amountKind:"purchase",sandbox:true,
      quote:{paymentTotal:"10",paymentSubtotal:"10",paymentCurrency:"USD",purchaseAmount:"10",purchaseCurrency:"USDC",destinationAddress:wallet,destinationNetwork:"base",fees:[]}});
    const {attempt}=await store.beginAttempt({userId:"headless_worker",kind:"headless",key:"headless_key_0001",fingerprint:"a".repeat(64),quoteId:quote.id,wallet,chainId:8453,sandbox:true});
    const orderId=crypto.randomUUID();
    await enqueue("headless_event",{eventType:"onramp.transaction.updated",orderId,partnerUserRef:attempt.provider_user_ref,status:"FORGED_BODY_STATE"});
    let calls=0;
    const worker=new FundingProcessor(pool,{getOrder:async(id)=>{calls++;expect(id).toBe(orderId);return {
      orderId,partnerUserRef:attempt.provider_user_ref!,status:"ONRAMP_ORDER_STATUS_COMPLETED",updatedAt:"2026-10-27T01:00:00Z",
      destinationAddress:wallet,destinationNetwork:"base",purchaseCurrency:"USDC",purchaseAmount:calls===1?"9.999999":"10",
      paymentCurrency:"USD",paymentTotal:"10",paymentSubtotal:"10",fees:[]};}});
    expect(await worker.runOne()).toBe("retry");
    expect((await store.getAttempt(attempt.id,"headless_worker"))?.state).toBe("creating");
    expect((await pool.query("SELECT processed_at,last_error FROM funding_webhook_inbox WHERE event_id='headless_event'")).rows[0]).toEqual({processed_at:null,last_error:"invalid_amount"});
    await pool.query("UPDATE funding_webhook_inbox SET next_attempt_at=now() WHERE event_id='headless_event'");
    expect(await worker.runOne()).toBe("processed");expect(calls).toBe(2);
    const saved=await store.getAttempt(attempt.id,"headless_worker");expect(saved?.provider_status).toBe("ONRAMP_ORDER_STATUS_COMPLETED");expect(saved?.provider_order_id).toBe(orderId);
    expect(await worker.runOne()).toBe("idle");
  });
  it.each([true,false])( "resolves legacy stable identity without a per-attempt provider reference in sandbox=%s",async(sandbox)=>{
    await pool.query("UPDATE funding_webhook_inbox SET quarantined_at=now() WHERE processed_at IS NULL");
    const userId=`legacy_headless_${sandbox?"sandbox":"live"}`;
    const quote=await store.insertQuote({userId,wallet,chainId:8453,token:BASE_USDC,paymentMethod:"GUEST_CHECKOUT_APPLE_PAY",requestAmount:"10",amountKind:"purchase",sandbox,
      quote:{paymentTotal:"10",paymentSubtotal:"10",paymentCurrency:"USD",purchaseAmount:"10",purchaseCurrency:"USDC",destinationAddress:wallet,destinationNetwork:"base",fees:[]}});
    const {attempt}=await store.beginAttempt({userId,kind:"headless",key:`legacy_key_${sandbox?"sandbox":"live"}`,fingerprint:"c".repeat(64),quoteId:quote.id,wallet,chainId:8453,sandbox});
    const orderId=crypto.randomUUID(),partnerUserRef=`${sandbox?"sandbox-":""}${createHash("sha256").update(`uspeaks:${userId}`).digest("hex").slice(0,32)}`;
    await pool.query("UPDATE funding_attempts SET provider_user_ref=NULL,provider_order_id=$2 WHERE id=$1",[attempt.id,orderId]);
    await enqueue(`legacy_headless_${sandbox?"sandbox":"live"}`,{eventType:"onramp.transaction.updated",orderId,partnerUserRef});
    const worker=new FundingProcessor(pool,{getOrder:async(id)=>{expect(id).toBe(orderId);return {
      orderId,partnerUserRef,status:"ONRAMP_ORDER_STATUS_COMPLETED",updatedAt:new Date().toISOString(),destinationAddress:wallet,destinationNetwork:"base",
      purchaseCurrency:"USDC",purchaseAmount:"10",paymentCurrency:"USD",paymentTotal:"10",paymentSubtotal:"10",fees:[]};}});
    expect(await worker.runOne()).toBe("processed");
    const saved=await store.getAttempt(attempt.id,userId);expect(saved?.provider_order_id).toBe(orderId);expect(saved?.provider_status).toBe("ONRAMP_ORDER_STATUS_COMPLETED");
  });

});
