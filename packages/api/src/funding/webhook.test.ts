import { createHmac } from "node:crypto";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFundingWebhookRouter, PostgresWebhookInbox, verifyWebhook } from "./webhook.js";
const secret = "disposable-webhook-secret";
const body = Buffer.from('{ "data": { "status":"COMPLETED" } }');
const headers = { "content-type": "application/json", "x-event-id": "event-1", "x-event-type": "onramp.transaction.updated" };
function signature(raw = body, timestamp = Math.floor(Date.now()/1000), names = "content-type x-event-id x-event-type", signedHeaders = headers) {
  const values = names.split(" ").map(name => signedHeaders[name as keyof typeof signedHeaders]).join(".");
  return `t=${timestamp},h=${names},v1=${createHmac("sha256",secret).update(`${timestamp}.${names}.${values}.`).update(raw).digest("hex")}`;
}
afterEach(() => vi.restoreAllMocks());
describe("Coinbase raw webhook verification", () => {
  it("verifies signed bytes and required headers", () => {
    expect(verifyWebhook(body,signature(),secret,headers)).toBe(true);
    expect(verifyWebhook(Buffer.from(JSON.stringify(JSON.parse(body.toString()))),signature(),secret,headers)).toBe(false);
    expect(verifyWebhook(body,signature(),secret,{ ...headers,"x-event-id":"forged" })).toBe(false);
    expect(verifyWebhook(body,signature(),"wrong",headers)).toBe(false);
  });
  it("rejects stale and future timestamps and unsigned identities", () => {
    expect(verifyWebhook(body,signature(body,Math.floor(Date.now()/1000)-301),secret,headers)).toBe(false);
    expect(verifyWebhook(body,signature(body,Math.floor(Date.now()/1000)+301),secret,headers)).toBe(false);
    expect(verifyWebhook(body,signature(body,undefined,"content-type"),secret,headers)).toBe(false);
  });
  it.each([undefined,"","t=1,h=content-type,v1=x","t=1234567890,t=1234567890,v1=abc","v0=abc"])("rejects malformed signatures %s", value => {
    expect(verifyWebhook(body,value,secret,headers)).toBe(false);
  });
  it("rejects deterministic body, identity, timestamp, header-list, and MAC mutations", () => {
    const now = Date.now();
    const timestamp = Math.floor(now / 1000);
    const valid = signature(body, timestamp);
    const mutations: Array<[string, Buffer, string | undefined, Record<string, string | string[] | undefined>, number]> = [
      ["body byte", Buffer.concat([body.subarray(0, body.length - 1), Buffer.from("!")]), valid, headers, now],
      ["event id", body, valid, { ...headers, "x-event-id": "event-2" }, now],
      ["event type", body, valid, { ...headers, "x-event-type": "onramp.transaction.failed" }, now],
      ["content type", body, valid, { ...headers, "content-type": "text/plain" }, now],
      ["missing signed header", body, valid, { ...headers, "x-event-id": undefined }, now],
      ["duplicate transport header", body, valid, { ...headers, "x-event-id": ["event-1", "event-2"] }, now],
      ["stale timestamp", body, valid, headers, now + 301_000],
      ["future timestamp", body, valid, headers, now - 301_000],
      ["duplicate signed name", body, signature(body, timestamp, "content-type x-event-id x-event-id x-event-type"), headers, now],
      ["missing identity name", body, signature(body, timestamp, "content-type x-event-type"), headers, now],
      ["uppercase signed name", body, valid.replace("content-type", "Content-Type"), headers, now],
      ["duplicate timestamp field", body, `${valid},t=${timestamp}`, headers, now],
      ["duplicate MAC field", body, `${valid},v1=${"0".repeat(64)}`, headers, now],
      ["uppercase MAC", body, valid.replace(/v1=([a-f0-9]+)/, (_match, mac: string) => `v1=${mac.toUpperCase()}`), headers, now],
      ["short MAC", body, valid.replace(/v1=[a-f0-9]+/, "v1=00"), headers, now],
      ["extra separator", body, `${valid},`, headers, now],
    ];

    for (const [label, mutatedBody, mutatedSignature, mutatedHeaders, mutatedNow] of mutations) {
      expect(verifyWebhook(mutatedBody, mutatedSignature, secret, mutatedHeaders, mutatedNow), label).toBe(false);
    }
  });
  it("returns false if header access throws during verification", () => {
    const throwingHeaders = new Proxy({}, { get: () => { throw new Error("header access failed"); } });
    expect(verifyWebhook(body, signature(), secret, throwingHeaders as Record<string, string | undefined>)).toBe(false);
  });
  it("persists new inbox events, treats exact duplicates as idempotent, and rejects identity collisions", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ event_id: "event-1" }] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ body_digest: "digest-a", event_type: "updated" }] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ body_digest: "digest-b", event_type: "updated" }] });
    const inbox = new PostgresWebhookInbox({ query } as never);

    await expect(inbox.enqueue("event-1", "updated", "digest-a", body)).resolves.toBe(true);
    await expect(inbox.enqueue("event-1", "updated", "digest-a", body)).resolves.toBe(false);
    await expect(inbox.enqueue("event-1", "updated", "digest-a", body)).rejects.toThrow("Webhook identity collision");
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining("INSERT INTO funding_webhook_inbox"), ["event-1", "updated", "digest-a", body]);
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining("INSERT INTO funding_webhook_inbox"), ["event-1", "updated", "digest-a", body]);
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining("SELECT body_digest,event_type"), ["event-1"]);
  });
  it("keeps webhook ingestion disabled by default and rejects incomplete enabled configuration", () => {
    expect(createFundingWebhookRouter({}).stack).toHaveLength(0);
    const enabled = { API_LAYER_FUNDING_WEBHOOK_ENABLED: "true", API_LAYER_FUNDING_WEBHOOK_SECRET: secret, SUPABASE_DB_URL: "postgresql://localhost/test" };
    expect(() => createFundingWebhookRouter({ ...enabled, API_LAYER_FUNDING_WEBHOOK_SECRET: "short" }, { enqueue: vi.fn() })).toThrow("Funding webhook requires");
    expect(() => createFundingWebhookRouter({ ...enabled, SUPABASE_DB_URL: "https://invalid.example" }, { enqueue: vi.fn() })).toThrow("Funding webhook requires");
    expect(() => createFundingWebhookRouter({ API_LAYER_FUNDING_WEBHOOK_ENABLED: "true", API_LAYER_FUNDING_WEBHOOK_SECRET: secret }, { enqueue: vi.fn() })).toThrow("Funding webhook requires");
  });
  it("builds the default PostgreSQL inbox from enabled process environment", () => {
    const previous = {
      enabled: process.env.API_LAYER_FUNDING_WEBHOOK_ENABLED,
      secret: process.env.API_LAYER_FUNDING_WEBHOOK_SECRET,
      databaseUrl: process.env.SUPABASE_DB_URL,
    };
    process.env.API_LAYER_FUNDING_WEBHOOK_ENABLED = "true";
    process.env.API_LAYER_FUNDING_WEBHOOK_SECRET = secret;
    process.env.SUPABASE_DB_URL = "postgresql://localhost/test";

    try {
      expect(createFundingWebhookRouter().stack).toHaveLength(1);
    } finally {
      if (previous.enabled === undefined) delete process.env.API_LAYER_FUNDING_WEBHOOK_ENABLED;
      else process.env.API_LAYER_FUNDING_WEBHOOK_ENABLED = previous.enabled;
      if (previous.secret === undefined) delete process.env.API_LAYER_FUNDING_WEBHOOK_SECRET;
      else process.env.API_LAYER_FUNDING_WEBHOOK_SECRET = previous.secret;
      if (previous.databaseUrl === undefined) delete process.env.SUPABASE_DB_URL;
      else process.env.SUPABASE_DB_URL = previous.databaseUrl;
    }
  });
  it("mounts before JSON, acknowledges only after durable enqueue, and redacts errors", async () => {
    const enqueue = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("secret database failure"));
    const app=express();
    app.use(createFundingWebhookRouter({ API_LAYER_FUNDING_WEBHOOK_ENABLED:"true", API_LAYER_FUNDING_WEBHOOK_SECRET:secret, SUPABASE_DB_URL:"postgresql://localhost/test" },{enqueue}));
    app.use(express.json());
    const server=app.listen(0,"127.0.0.1");
    await new Promise<void>(resolve=>server.once("listening",resolve));
    const address=server.address() as {port:number};
    const send = (value: string | null = signature(), raw=body, transportHeaders=headers, signatureHeader="x-webhook-signature", requestHeaders: Record<string,string> = {})=>fetch(`http://127.0.0.1:${address.port}/v1/webhooks/coinbase/onramp`,{ method:"POST",headers:{...transportHeaders,...requestHeaders,...(value === null ? {} : {[signatureHeader]:value})},body:raw });
    try {
      for (const identity of ["founder", "admin", "operator", "buyer", "seller", "licensee", "collaborator", "read-only", "unknown-key"]) {
        expect((await send(null, body, headers, "x-webhook-signature", { "x-api-key": identity })).status, identity).toBe(401);
      }
      expect(enqueue).not.toHaveBeenCalled();
      expect((await send("invalid")).status).toBe(401); expect(enqueue).not.toHaveBeenCalled();
      expect(await (await send()).json()).toEqual({received:true,duplicate:false});
      expect(enqueue.mock.calls[0][3]).toEqual(body);
      expect(await (await send()).json()).toEqual({received:true,duplicate:true});
      const failed=await send(); expect(failed.status).toBe(503); expect(await failed.text()).not.toContain("secret");
      const alias=await send(signature(),body,headers,"x-hook0-signature"); expect(alias.status).toBe(200);
      const emptyIdentity={...headers,"x-event-id":""}; const invalidIdentity=await send(signature(body,undefined,"content-type x-event-id x-event-type",emptyIdentity),body,emptyIdentity); expect(invalidIdentity.status).toBe(400);
      const invalidBody=Buffer.from("{"); const invalidJson=await send(signature(invalidBody),invalidBody); expect(invalidJson.status).toBe(400);
      const nonJson=await send(signature(),body,{...headers,"content-type":"text/plain"}); expect(nonJson.status).toBe(401);
    } finally { server.closeAllConnections(); await new Promise<void>(resolve=>server.close(()=>resolve())); }
  });
});
