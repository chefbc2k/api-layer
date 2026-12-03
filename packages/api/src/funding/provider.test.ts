import {describe,expect,it,vi} from "vitest";
import {CoinbaseFundingProvider,providerOrderSchema} from "./provider.js";
import type {FundingConfig} from "./config.js";

const baseConfig:FundingConfig={mode:"sandbox",apiKeyId:"key",apiKeySecret:"secret",origins:["https://app.example"],databaseUrl:"postgresql://localhost/funding"};
const order={
  orderId:"11111111-1111-4111-8111-111111111111",partnerUserRef:"sandbox-user",destinationAddress:"0x00000000000000000000000000000000000000aa",destinationNetwork:"base",
  purchaseCurrency:"USDC",purchaseAmount:"10.000001",paymentCurrency:"USD",paymentTotal:"10.50",paymentSubtotal:"10",
  fees:[{type:"NETWORK",amount:"0.50",currency:"USD"}],status:"ONRAMP_ORDER_STATUS_PENDING_PAYMENT",
};
const signed=vi.fn().mockResolvedValue("test-jwt");

function provider(config:FundingConfig=baseConfig,payload:unknown={order,paymentLink:{url:"https://pay.coinbase.com/buy?session=opaque"}}){
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(payload),{status:200,headers:{"content-type":"application/json"}}));
  return {client:new CoinbaseFundingProvider(config,fetcher,signed),fetcher};
}

describe("Coinbase funding provider adapter",()=>{
  it.each([
    ["GUEST_CHECKOUT_APPLE_PAY","useApplePaySandbox"],
    ["GUEST_CHECKOUT_GOOGLE_PAY","useGooglePaySandbox"],
  ])("marks sandbox %s checkout URLs for the provider",async(paymentMethod,param)=>{
    const {client,fetcher}=provider();
    const result=await client.createOrder({paymentMethod,partnerUserRef:"sandbox-user"});
    const url=new URL(result.paymentLink.url);
    expect(url.searchParams.get(param)).toBe("true");
    expect(fetcher.mock.calls[0][1]).toMatchObject({method:"POST",redirect:"error"});
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({isQuote:false,destinationNetwork:"base",purchaseCurrency:"USDC",paymentCurrency:"USD"});
  });

  it("creates a live order without adding sandbox checkout parameters",async()=>{
    const {client}=provider({...baseConfig,mode:"live"});
    const result=await client.createOrder({paymentMethod:"GUEST_CHECKOUT_APPLE_PAY"});
    expect(result.paymentLink.url).toBe("https://pay.coinbase.com/buy?session=opaque");
  });

  it("requests a quote with fixed Base USDC/USD currencies",async()=>{
    const quoteOrder={paymentTotal:"10.50",paymentSubtotal:"10",paymentCurrency:"USD",purchaseAmount:"10.000001",purchaseCurrency:"USDC",destinationAddress:order.destinationAddress,destinationNetwork:"base",fees:order.fees};
    const {client,fetcher}=provider(baseConfig,{order:quoteOrder});
    expect(await client.quote({destinationNetwork:"ethereum",purchaseCurrency:"ETH",paymentCurrency:"EUR"})).toEqual(quoteOrder);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({isQuote:true,destinationNetwork:"base",purchaseCurrency:"USDC",paymentCurrency:"USD"});
  });

  it("creates a constrained checkout session and returns only its validated URL",async()=>{
    const payload={session:{onrampUrl:"https://pay.coinbase.com/buy/session"}};
    const {client,fetcher}=provider(baseConfig,payload);
    expect(await client.createSession({partnerUserRef:"sandbox-user",destinationNetwork:"ethereum",purchaseCurrency:"ETH"})).toEqual(payload);
    expect(fetcher.mock.calls[0][0]).toBe("https://api.cdp.coinbase.com/platform/v2/onramp/sessions");
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({destinationNetwork:"base",purchaseCurrency:"USDC"});
  });

  it("reads options with the requested region and optional subdivision",async()=>{
    const payload={payment_currencies:[],purchase_currencies:[]};
    const {client,fetcher}=provider(baseConfig,payload);
    await client.options("US","CA");
    const url=new URL(String(fetcher.mock.calls[0][0]));
    expect(url.pathname).toBe("/onramp/v1/buy/options");
    expect(url.searchParams.get("country")).toBe("US");
    expect(url.searchParams.get("networks")).toBe("base");
    expect(url.searchParams.get("subdivision")).toBe("CA");
    const noSubdivision=provider(baseConfig,payload);
    await noSubdivision.client.options("US");
    expect(new URL(String(noSubdivision.fetcher.mock.calls[0][0])).searchParams.has("subdivision")).toBe(false);
  });

  it("reads canonical orders and validates their identifiers before network access",async()=>{
    const {client,fetcher}=provider(baseConfig,{order:{...order,txHash:"0x"}});
    const result=await client.getOrder(order.orderId);
    expect(result.txHash).toBeUndefined();
    expect(fetcher.mock.calls[0][0]).toBe(`https://api.cdp.coinbase.com/platform/v2/onramp/orders/${order.orderId}`);
    await expect(client.getOrder("../not-an-order")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reads webhook subscription status through GET only",async()=>{
    const id="22222222-2222-4222-8222-222222222222";
    const payload={subscriptionId:id,isEnabled:true,eventTypes:["onramp.transaction.success"],target:{url:"https://api.example/hook",method:"POST"}};
    const {client,fetcher}=provider(baseConfig,payload);
    expect(await client.subscription(id)).toEqual(payload);
    expect(fetcher.mock.calls[0][1]).toMatchObject({method:"GET",redirect:"error"});
    await expect(client.subscription("invalid")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("omits an absent pagination cursor and rejects an oversized cursor before fetch",async()=>{
    const {client,fetcher}=provider(baseConfig,{transactions:[]});
    await client.transactions("sandbox-user");
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.has("pageKey")).toBe(false);
    await expect(client.transactions("sandbox-user","x".repeat(4097))).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["",undefined],["0x",undefined],[`0x${"a".repeat(64)}`,`0x${"a".repeat(64)}`],
  ])("normalizes provider transaction hashes safely",(txHash,expected)=>{
    expect(providerOrderSchema.parse({...order,txHash,orderId:order.orderId,partnerUserRef:order.partnerUserRef} ).txHash).toBe(expected);
  });

  it("redacts signing, transport, and provider schema failures",async()=>{
    const failedFetch=vi.fn<typeof fetch>().mockRejectedValue(new Error("private-token-and-pii"));
    const request=new CoinbaseFundingProvider(baseConfig,failedFetch,signed);
    await expect(request.quote({})).rejects.toThrow("Coinbase funding request failed; retry later");
    expect(failedFetch).toHaveBeenCalledTimes(1);
    const invalidPayload=provider(baseConfig,{order:{...order,purchaseCurrency:"ETH"}}).client;
    await expect(invalidPayload.quote({})).rejects.toThrow("Coinbase funding request failed; retry later");
    const failedSign=new CoinbaseFundingProvider(baseConfig,vi.fn<typeof fetch>(),vi.fn().mockRejectedValue(new Error("secret")));
    await expect(failedSign.quote({})).rejects.toThrow("Coinbase funding request failed; retry later");
  });

  it("redacts non-success provider responses and invalid responses with default adapter dependencies",async()=>{
    const rejectedResponse=provider(baseConfig,{});
    rejectedResponse.fetcher.mockResolvedValue(new Response("private provider body",{status:503}));
    await expect(rejectedResponse.client.quote({})).rejects.toThrow("Coinbase funding request failed; retry later");
    const defaultDependencies=new CoinbaseFundingProvider(baseConfig);
    await expect(defaultDependencies.quote({})).rejects.toThrow("Coinbase funding request failed; retry later");
  });
});
