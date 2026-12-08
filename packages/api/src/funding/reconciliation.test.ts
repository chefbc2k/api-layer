import {describe,it,expect,vi} from "vitest";
import {createHash} from "node:crypto";
import {CoinbaseFundingProvider} from "./provider.js";
import {FundingReconciler,validateHealthSettings} from "./reconciliation.js";
import type {FundingAttempt} from "./store.js";
const id="11111111-1111-4111-8111-111111111111";
const webhookUrl="https://api.example/v1/webhooks/coinbase/onramp";
const eventTypes=["onramp.transaction.created","onramp.transaction.updated","onramp.transaction.success","onramp.transaction.failed"];
const config={mode:"sandbox" as const,apiKeyId:"fixture",apiKeySecret:"fixture",origins:["https://app.example"],databaseUrl:"postgresql://unused"};
const transaction={transaction_id:"33333333-3333-4333-8333-333333333333",partner_user_ref:"provider-ref",wallet_address:"0x00000000000000000000000000000000000000aa",purchase_currency:"USDC",purchase_network:"base",purchase_amount:{currency:"USDC",value:"10.000000"},payment_total:{currency:"USD",value:"10.00"},created_at:new Date().toISOString(),status:"ONRAMP_TRANSACTION_STATUS_SUCCESS" as const,completed_at:new Date().toISOString(),tx_hash:`0x${"1".repeat(64)}`};
function attempt(patch:Record<string,unknown>={}):FundingAttempt & Record<string,unknown> {
  return {id, user_id:"owner",kind:"headless",fingerprint:"a".repeat(64),wallet_address:"0x00000000000000000000000000000000000000aa",chain_id:"84532",sandbox:true,state:"uncertain",provider_order_id:null,provider_transaction_id:null,provider_user_ref:"provider-ref",provider_status:null,provider_updated_at:null,provider_tx_hash:null,expected_usdc_units:null,settlement_status:"unverified",reconcile_next_at:new Date(),reconcile_attempts:0,reconcile_error:null,reconcile_page_key:null,reconcile_candidates:[],reconcile_seen_keys:[],quote_id:id,quote_amount_kind:"purchase",quote_request_amount:"10.000000",created_at:new Date(Date.now()-60_000),checkout_ciphertext:null,checkout_expires_at:null,...patch} as FundingAttempt & Record<string,unknown>;
}
function workerHarness(row:Record<string,unknown>|null,provider:Record<string,ReturnType<typeof vi.fn>>={}) {
  const queries:Array<{sql:string,values?:unknown[]}>=[];
  const client={query:vi.fn(async(sql:string,values?:unknown[])=>{queries.push({sql,values});if(sql.startsWith("SELECT a.*"))return {rows:row?[row]:[]};return {rows:[],rowCount:1};}),release:vi.fn()};
  const pool={connect:vi.fn().mockResolvedValue(client)};
  const source={transactions:vi.fn().mockResolvedValue({transactions:[transaction]}),getOrder:vi.fn(),subscription:vi.fn(),...provider};
  return {worker:new FundingReconciler(pool as never,source as never),client,pool,source,queries};
}
describe("reconciliation provider boundary",()=>{
  it("binds JWT method/host/path and paginates without accepting arbitrary hosts",async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({transactions:[],next_page_key:"next/=?secret"})));
    const sign=vi.fn().mockResolvedValue("fixture-jwt");
    const provider=new CoinbaseFundingProvider(config,fetcher,sign);
    expect((await provider.transactions("sandbox-reference","prior/?" )).next_page_key).toBe("next/=?secret");
    expect(sign).toHaveBeenCalledWith(expect.objectContaining({requestMethod:"GET",requestHost:"api.developer.coinbase.com",requestPath:"/onramp/v1/buy/user/sandbox-reference/transactions"}));
    const url=new URL(String(fetcher.mock.calls[0][0]));expect(url.searchParams.get("pageKey")).toBe("prior/?");expect(url.searchParams.get("pageSize")).toBe("100");
    await expect(provider.transactions("../other")).rejects.toThrow();
  });
  it("only reads subscription state and strips secrets from its response",async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({subscriptionId:id,isEnabled:true,eventTypes:[],target:{url:"https://api.example/v1/webhooks/coinbase/onramp",method:"POST"},secret:"never-return",metadata:{secret:"never-return"}})));
    const sign=vi.fn().mockResolvedValue("fixture-jwt");
    const result=await new CoinbaseFundingProvider(config,fetcher,sign).subscription(id);
    expect(JSON.stringify(result)).not.toContain("never-return");expect(sign).toHaveBeenCalledWith(expect.objectContaining({requestMethod:"GET",requestPath:`/platform/v2/data/webhooks/subscriptions/${id}`}));
    expect(fetcher.mock.calls[0][1]?.method).toBe("GET");
  });
  it.each(["http://api.example/v1/webhooks/coinbase/onramp","https://user:password@api.example/v1/webhooks/coinbase/onramp","https://api.example/other","https://api.example/v1/webhooks/coinbase/onramp?token=x"])("rejects invalid health callback settings %s",webhookUrl=>expect(()=>validateHealthSettings({webhookUrl})).toThrow());
  it("accepts an exact HTTPS receiver and rejects non-UUID subscriptions",()=>{
    expect(()=>validateHealthSettings({subscriptionId:id,webhookUrl})).not.toThrow();
    expect(()=>validateHealthSettings({subscriptionId:"../other"})).toThrow();
  });
  it("persists unconfigured subscription health without calling Coinbase",async()=>{
    const query=vi.fn().mockResolvedValue({rowCount:1,rows:[]});
    const subscription=vi.fn();
    const reconciler=new FundingReconciler({query} as never,{subscription} as never);

    await expect(reconciler.checkHealth({})).resolves.toBe("unconfigured");

    expect(subscription).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO funding_subscription_health"),["unconfigured","unconfigured"]);
  });
  it("claims no attempt when the reconciliation queue is empty",async()=>{
    const h=workerHarness(null);
    await expect(h.worker.runOne()).resolves.toBe("idle");
    expect(h.client.query).toHaveBeenCalledWith("COMMIT");expect(h.client.release).toHaveBeenCalledOnce();
  });
  it("continues provider pagination while retaining the candidate and seen cursor",async()=>{
    const h=workerHarness(attempt({reconcile_page_key:"page-1",reconcile_seen_keys:[]}),{
      transactions:vi.fn().mockResolvedValue({transactions:[transaction],next_page_key:"page-2"}),
    });
    await expect(h.worker.runOne()).resolves.toBe("page");
    const paginationUpdate=h.queries.find(q=>q.sql.includes("SET reconcile_page_key=$2"))?.values;
    expect(paginationUpdate?.slice(0,2)).toEqual([id,"page-2"]);
    expect(JSON.parse(String(paginationUpdate?.[2]))).toMatchObject([{transaction_id:transaction.transaction_id,status:transaction.status}]);
    expect(JSON.parse(String(paginationUpdate?.[3]))).toEqual(["page-2"]);
    expect(h.queries.at(-1)?.sql).toBe("COMMIT");
  });
  it("escalates ambiguous provider visibility when multiple transactions match",async()=>{
    const second={...transaction,transaction_id:"55555555-5555-4555-8555-555555555555"};
    const h=workerHarness(attempt(),{transactions:vi.fn().mockResolvedValue({transactions:[transaction,second]})});
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("multiple_transactions");
  });
  it("does not query provider transactions for a legacy attempt without its customer identity",async()=>{
    const h=workerHarness(attempt({provider_user_ref:null}));
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.source.transactions).not.toHaveBeenCalled();
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("legacy_identity_required");
  });
  it("flags an overdue provider-visibility gap for operator attention",async()=>{
    const h=workerHarness(attempt({created_at:new Date(Date.now()-25*60*60_000)}),{
      transactions:vi.fn().mockResolvedValue({transactions:[]}),
    });
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("reconcile_next_at=now()+($2::text||' seconds')"))?.values).toEqual([
      id,3600,"provider_visibility_overdue",
    ]);
  });
  it("escalates an order missing its optional timestamp as invalid evidence",async()=>{
    const orderId="44444444-4444-4444-8444-444444444444";
    const row=attempt({provider_order_id:orderId});
    const order={paymentTotal:"10.000000",paymentSubtotal:"10.000000",paymentCurrency:"USD" as const,
      purchaseAmount:"10.000000",purchaseCurrency:"USDC" as const,destinationAddress:row.wallet_address.toLowerCase(),
      destinationNetwork:"base" as const,fees:[{type:"network",amount:"0.000000",currency:"USD" as const}],orderId,partnerUserRef:"provider-ref",
      status:"ONRAMP_ORDER_STATUS_PROCESSING" as const};
    const h=workerHarness(row,{getOrder:vi.fn().mockResolvedValue(order)});

    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("identity_mismatch");
  });
  it("marks invalid pagination cycles for operator attention",async()=>{
    const h=workerHarness(attempt({reconcile_page_key:"page-2",reconcile_seen_keys:["page-1","page-2"]}),{
      transactions:vi.fn().mockResolvedValue({transactions:[],next_page_key:"page-1"}),
    });
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("pagination_cycle");
  });
  it.each([
    [attempt({reconcile_page_key:"page-2",reconcile_seen_keys:["page-1"]}),"page-2"],
    [attempt({reconcile_seen_keys:Array.from({length:100},(_,i)=>`page-${i}`)}),"page-100"],
  ])("rejects a repeated or exhausted provider cursor",async(row,nextPageKey)=>{
    const h=workerHarness(row,{transactions:vi.fn().mockResolvedValue({transactions:[],next_page_key:nextPageKey})});
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("pagination_cycle");
  });
  it("uses bounded exponential retry then escalates repeated provider outages",async()=>{
    const h=workerHarness(attempt({reconcile_attempts:7}),{transactions:vi.fn().mockRejectedValue(new Error("temporary outage"))});
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values).toEqual([
      id,8,"provider_unavailable",256,
    ]);
  });
  it("does not regress a newer provider status when an older update arrives",async()=>{
    const row=attempt({kind:"widget",provider_status:"ONRAMP_ORDER_STATUS_PROCESSING",provider_updated_at:new Date(Date.now()+60_000),settlement_status:"unverified"});
    const h=workerHarness(row,{transactions:vi.fn().mockResolvedValue({transactions:[{...transaction,status:"ONRAMP_TRANSACTION_STATUS_CREATED",completed_at:new Date(Date.now()-60_000).toISOString()}]})});
    await expect(h.worker.runOne()).resolves.toBe("updated");
    expect(h.queries.some(q=>q.sql.includes("SET provider_status=$2"))).toBe(false);
  });
  it("maps provider transaction states and ignores malformed optional hashes",async()=>{
    const h=workerHarness(attempt(),{transactions:vi.fn().mockResolvedValue({transactions:[{...transaction,status:"ONRAMP_TRANSACTION_STATUS_CREATED",tx_hash:"bad-hash"}]})});
    await expect(h.worker.runOne()).resolves.toBe("updated");
    expect(h.queries.some(q=>q.values?.includes("ONRAMP_ORDER_STATUS_PENDING_PAYMENT"))).toBe(true);
    expect(h.queries.some(q=>q.values?.includes(null))).toBe(true);
  });
  it.each([
    ["ONRAMP_TRANSACTION_STATUS_IN_PROGRESS","ONRAMP_ORDER_STATUS_PROCESSING"],
    ["ONRAMP_TRANSACTION_STATUS_FAILED","ONRAMP_ORDER_STATUS_FAILED"],
  ])("maps provider transaction status %s to %s",async(providerStatus,expectedStatus)=>{
    const h=workerHarness(attempt(),{transactions:vi.fn().mockResolvedValue({transactions:[{
      ...transaction,status:providerStatus,
    }]})});

    await expect(h.worker.runOne()).resolves.toBe("updated");

    expect(h.queries.some(q=>q.values?.includes(expectedStatus))).toBe(true);
  });
  it("reconciles canonical provider-order responses against the saved identity and quote",async()=>{
    const orderId="44444444-4444-4444-8444-444444444444";
    const row=attempt({provider_order_id:orderId});
    const order={paymentTotal:"10.000000",paymentSubtotal:"10.000000",paymentCurrency:"USD" as const,
      purchaseAmount:"10.000000",purchaseCurrency:"USDC" as const,destinationAddress:row.wallet_address,
      destinationNetwork:"base" as const,fees:[],updatedAt:new Date(Date.now()-1_000).toISOString(),
      txHash:`0x${"2".repeat(64)}`,orderId,partnerUserRef:"provider-ref",status:"ONRAMP_ORDER_STATUS_PROCESSING" as const};
    const h=workerHarness(row,{getOrder:vi.fn().mockResolvedValue(order)});

    await expect(h.worker.runOne()).resolves.toBe("updated");

    expect(h.source.getOrder).toHaveBeenCalledWith(orderId);
    expect(h.queries.some(q=>q.values?.includes("ONRAMP_ORDER_STATUS_PROCESSING"))).toBe(true);
    expect(h.queries.some(q=>q.values?.includes(order.txHash))).toBe(true);
  });
  it.each([true,false])("derives the historical customer reference for a missing stored reference (sandbox=%s)",async sandbox=>{
    const orderId="44444444-4444-4444-8444-444444444444";
    const row=attempt({provider_order_id:orderId,provider_user_ref:null,sandbox});
    const legacyRef=`${sandbox?"sandbox-":""}${createHash("sha256").update("uspeaks:owner").digest("hex").slice(0,32)}`;
    const order={paymentTotal:"10.000000",paymentSubtotal:"10.000000",paymentCurrency:"USD" as const,
      purchaseAmount:"10.000000",purchaseCurrency:"USDC" as const,destinationAddress:row.wallet_address,
      destinationNetwork:"base" as const,fees:[],updatedAt:new Date(Date.now()-1_000).toISOString(),
      txHash:`0x${"2".repeat(64)}`,orderId,partnerUserRef:legacyRef,status:"ONRAMP_ORDER_STATUS_PROCESSING" as const};
    const h=workerHarness(row,{getOrder:vi.fn().mockResolvedValue(order)});

    await expect(h.worker.runOne()).resolves.toBe("updated");

    expect(h.source.getOrder).toHaveBeenCalledWith(orderId);
  });
  it("escalates a provider order without an observation timestamp",async()=>{
    const orderId="44444444-4444-4444-8444-444444444444";
    const row=attempt({provider_order_id:orderId});
    const order={paymentTotal:"10.000000",paymentSubtotal:"10.000000",paymentCurrency:"USD" as const,
      purchaseAmount:"10.000000",purchaseCurrency:"USDC" as const,destinationAddress:row.wallet_address,
      destinationNetwork:"base" as const,fees:[],txHash:`0x${"2".repeat(64)}`,orderId,
      partnerUserRef:"provider-ref",status:"ONRAMP_ORDER_STATUS_PROCESSING" as const};
    const h=workerHarness(row,{getOrder:vi.fn().mockResolvedValue(order)});
    await expect(h.worker.runOne()).resolves.toBe("attention");
    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("identity_mismatch");
  });
  it("escalates canonical order identity mismatches instead of reconciling another wallet",async()=>{
    const orderId="44444444-4444-4444-8444-444444444444";
    const row=attempt({provider_order_id:orderId});
    const order={paymentTotal:"10.000000",paymentSubtotal:"10.000000",paymentCurrency:"USD" as const,
      purchaseAmount:"10.000000",purchaseCurrency:"USDC" as const,destinationAddress:"0x00000000000000000000000000000000000000bb",
      destinationNetwork:"base" as const,fees:[],updatedAt:new Date(Date.now()-1_000).toISOString(),
      orderId,partnerUserRef:"provider-ref",status:"ONRAMP_ORDER_STATUS_PROCESSING" as const};
    const h=workerHarness(row,{getOrder:vi.fn().mockResolvedValue(order)});

    await expect(h.worker.runOne()).resolves.toBe("attention");

    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("identity_mismatch");
  });
  it("escalates a provider transaction that no longer matches the headless quote",async()=>{
    const h=workerHarness(attempt(),{transactions:vi.fn().mockResolvedValue({transactions:[{
      ...transaction,purchase_amount:{currency:"USDC",value:"9.000000"},payment_total:{currency:"USD",value:"9.00"},
    }]})});

    await expect(h.worker.runOne()).resolves.toBe("attention");

    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("invalid_amount");
  });
  it("escalates a provider transaction with a zero purchase amount",async()=>{
    const h=workerHarness(attempt(),{transactions:vi.fn().mockResolvedValue({transactions:[{
      ...transaction,purchase_amount:{currency:"USDC",value:"0.000000"},
    }]})});

    await expect(h.worker.runOne()).resolves.toBe("attention");

    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("invalid_amount");
  });
  it("rejects a provider transaction that conflicts with the saved transaction identity",async()=>{
    const h=workerHarness(attempt({provider_transaction_id:"44444444-4444-4444-8444-444444444444"}));

    await expect(h.worker.runOne()).resolves.toBe("attention");

    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("identity_mismatch");
  });
  it("rejects provider transactions paid in a non-USD currency",async()=>{
    const h=workerHarness(attempt(),{transactions:vi.fn().mockResolvedValue({transactions:[{
      ...transaction,payment_total:{currency:"EUR",value:"10.00"},
    }]})});

    await expect(h.worker.runOne()).resolves.toBe("attention");

    expect(h.queries.find(q=>q.sql.includes("SET reconcile_attempts=$2"))?.values?.[2]).toBe("identity_mismatch");
  });
  it("uses the payment quote amount when validating a headless transaction",async()=>{
    const row=attempt({quote_amount_kind:"payment",quote_request_amount:"10.00"});
    const h=workerHarness(row);
    await expect(h.worker.runOne()).resolves.toBe("updated");
  });
  it("does not overwrite an earlier completed status with a failed provider update",async()=>{
    const row=attempt({provider_status:"ONRAMP_ORDER_STATUS_COMPLETED",provider_updated_at:new Date(Date.now()+60_000),settlement_status:"unverified"});
    const h=workerHarness(row,{transactions:vi.fn().mockResolvedValue({transactions:[{...transaction,status:"ONRAMP_TRANSACTION_STATUS_FAILED"}]})});
    await expect(h.worker.runOne()).resolves.toBe("updated");
    expect(h.queries.some(q=>q.sql.includes("SET provider_status=$2"))).toBe(false);
  });
  it("refreshes a repeated completed status without regressing settlement state",async()=>{
    const row=attempt({provider_status:"ONRAMP_ORDER_STATUS_COMPLETED",provider_updated_at:new Date(Date.now()-60_000),settlement_status:"unverified"});
    const h=workerHarness(row,{transactions:vi.fn().mockResolvedValue({transactions:[transaction]})});
    await expect(h.worker.runOne()).resolves.toBe("updated");
    expect(h.queries.some(q=>q.sql.includes("SET provider_status=$2"))).toBe(true);
    expect(h.queries.some(q=>q.values?.includes("ONRAMP_ORDER_STATUS_COMPLETED"))).toBe(true);
  });
  it("retries provider outages and releases the claimed connection",async()=>{
    const h=workerHarness(attempt(),{transactions:vi.fn().mockRejectedValue(new Error("private provider detail"))});
    await expect(h.worker.runOne()).resolves.toBe("retry");
    expect(h.queries.some(q=>q.values?.includes("provider_unavailable"))).toBe(true);expect(h.client.release).toHaveBeenCalledOnce();
  });
  it("rolls back and rethrows an outer transaction failure",async()=>{
    const h=workerHarness(null);h.client.query.mockImplementation(async(sql:string)=>{if(sql==="BEGIN")throw new Error("database unavailable");return {rows:[],rowCount:1};});
    await expect(h.worker.runOne()).rejects.toThrow("database unavailable");
    expect(h.client.query).toHaveBeenCalledWith("ROLLBACK");expect(h.client.release).toHaveBeenCalledOnce();
  });
  it.each([
    ["healthy",{subscriptionId:id,isEnabled:true,eventTypes,target:{url:webhookUrl,method:"POST"}}],
    ["disabled",{subscriptionId:id,isEnabled:false,eventTypes,target:{url:webhookUrl,method:"POST"}}],
    ["mismatch",{subscriptionId:id,isEnabled:true,eventTypes:eventTypes.slice(1),target:{url:webhookUrl,method:"POST"}}],
    ["mismatch",{subscriptionId:id,isEnabled:true,eventTypes,target:{url:"https://other.example/v1/webhooks/coinbase/onramp",method:"POST"}}],
    ["mismatch",{subscriptionId:id,isEnabled:true,eventTypes,target:{url:webhookUrl,method:"PUT"}}],
    ["mismatch",{subscriptionId:"22222222-2222-4222-8222-222222222222",isEnabled:true,eventTypes,target:{url:webhookUrl,method:"POST"}}],
  ] as const)("persists %s subscription health for provider configuration",async(expected,providerState)=>{
    const query=vi.fn().mockResolvedValue({rowCount:1,rows:[]});
    const subscription=vi.fn().mockResolvedValue(providerState);
    const reconciler=new FundingReconciler({query} as never,{subscription} as never);

    await expect(reconciler.checkHealth({subscriptionId:id,webhookUrl})).resolves.toBe(expected);

    expect(subscription).toHaveBeenCalledWith(id);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO funding_subscription_health"),[id,expected]);
  });
  it("persists unavailable status when Coinbase subscription lookup fails",async()=>{
    const query=vi.fn().mockResolvedValue({rowCount:1,rows:[]});
    const subscription=vi.fn().mockRejectedValue(new Error("provider credentials are private"));
    const reconciler=new FundingReconciler({query} as never,{subscription} as never);

    await expect(reconciler.checkHealth({subscriptionId:id,webhookUrl})).resolves.toBe("unavailable");

    expect(query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO funding_subscription_health"),[id,"unavailable"]);
  });
});

describe("funding reconciliation cleanup",()=>{
  it("preserves the original connection failure when rollback also fails",async()=>{
    const originalError=new Error("begin failed");
    const client={
      query:vi.fn().mockRejectedValueOnce(originalError).mockRejectedValueOnce(new Error("rollback failed")),
      release:vi.fn(),
    };
    const pool={connect:vi.fn().mockResolvedValue(client)};
    const worker=new FundingReconciler(pool as never,{} as never);

    await expect(worker.runOne()).rejects.toBe(originalError);
    expect(client.query).toHaveBeenNthCalledWith(1,"BEGIN");
    expect(client.query).toHaveBeenNthCalledWith(2,"ROLLBACK");
    expect(client.release).toHaveBeenCalledOnce();
  });
});
