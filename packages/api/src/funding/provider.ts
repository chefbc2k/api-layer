// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Vercel compiles app.ts without discovering the ambient SDK export type.
/// <reference path="./cdp-sdk-auth.d.ts" />
import { generateJwt } from "@coinbase/cdp-sdk/auth";
import { z } from "zod";
import { HttpError } from "../shared/errors.js";
import type { FundingConfig } from "./config.js";

const limitSchema = z.object({ id: z.string(), min: z.string(), max: z.string() });
export const optionsSchema = z.object({
  payment_currencies: z.array(z.object({ id: z.string(), limits: z.array(limitSchema) })),
  purchase_currencies: z.array(z.object({ symbol: z.string(), networks: z.array(z.object({
    name: z.string(), chain_id: z.union([z.string(), z.number()]), contract_address: z.string(),
  })) })),
});
export const quoteSchema = z.object({ order: z.object({
  paymentTotal: z.string(), paymentSubtotal: z.string(), paymentCurrency: z.literal("USD"),
  purchaseAmount: z.string(), purchaseCurrency: z.literal("USDC"),
  destinationAddress: z.string(), destinationNetwork: z.literal("base"),
  fees: z.array(z.object({ type: z.string(), amount: z.string(), currency: z.literal("USD") })),
}) });
export type CoinbaseQuote = z.infer<typeof quoteSchema>["order"];
export const providerOrderSchema = quoteSchema.shape.order.extend({
  updatedAt: z.string().datetime().optional(), txHash: z.string().refine(value => value === "" || value === "0x" || /^0x[0-9a-fA-F]{64}$/.test(value)).optional().transform(value => value && value.length === 66 ? value : undefined),
  orderId: z.string().uuid(), partnerUserRef: z.string(),
  status: z.enum(["ONRAMP_ORDER_STATUS_PENDING_AUTH", "ONRAMP_ORDER_STATUS_PENDING_PAYMENT", "ONRAMP_ORDER_STATUS_PROCESSING", "ONRAMP_ORDER_STATUS_COMPLETED", "ONRAMP_ORDER_STATUS_FAILED"]),
});
export type CoinbaseOrder = z.infer<typeof providerOrderSchema>;
export const fundingTransactionSchema = z.object({
  transaction_id: z.string().uuid(), partner_user_ref: z.string(), wallet_address: z.string(),
  purchase_currency: z.string(), purchase_network: z.string(),
  purchase_amount: z.object({currency:z.string(),value:z.string()}),
  payment_total: z.object({currency:z.string(),value:z.string()}),
  created_at:z.string().datetime(), completed_at:z.string().datetime().optional(),
  status:z.enum(["ONRAMP_TRANSACTION_STATUS_CREATED","ONRAMP_TRANSACTION_STATUS_IN_PROGRESS","ONRAMP_TRANSACTION_STATUS_SUCCESS","ONRAMP_TRANSACTION_STATUS_FAILED"]),
  tx_hash:z.string().optional(),
});
export type FundingTransaction = z.infer<typeof fundingTransactionSchema>;
export const fundingTransactionPageSchema = z.object({transactions:z.array(fundingTransactionSchema).max(100), next_page_key:z.string().max(4096).optional()});
const subscriptionSchema=z.object({subscriptionId:z.string(),isEnabled:z.boolean(),eventTypes:z.array(z.string()),target:z.object({url:z.string().url(),method:z.string().optional()})});

const checkoutUrl = z.string().url().refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "pay.coinbase.com" && !url.port && !url.username && !url.password;
}, "Invalid Coinbase checkout URL");
const createdOrderSchema = z.object({ order: providerOrderSchema,
  paymentLink: z.object({ url: checkoutUrl }), userAuthToken: z.string().optional(),
});

export class CoinbaseFundingProvider {
  constructor(
    private readonly config: FundingConfig,
    private readonly fetcher: typeof fetch = fetch,
    private readonly sign: typeof generateJwt = generateJwt,
  ) {}

  private async request(host: string, pathname: string, schema: z.ZodType, query?: URLSearchParams, body?: unknown): Promise<unknown> {
    const method = body === undefined ? "GET" : "POST";
    try {
      const token = await this.sign({
        apiKeyId: this.config.apiKeyId, apiKeySecret: this.config.apiKeySecret,
        requestMethod: method, requestHost: host, requestPath: pathname, expiresIn: 120,
      });
      const response = await this.fetcher(`https://${host}${pathname}${query ? `?${query}` : ""}`, {
        method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(10_000), redirect: "error",
      });
      if (!response.ok) throw new Error("upstream rejected request");
      return schema.parse(await response.json());
    } catch {
      // Provider error bodies can contain PII, credentials and request details.
      throw new HttpError(502, "Coinbase funding request failed; retry later");
    }
  }

  async options(country: string, subdivision?: string): Promise<z.infer<typeof optionsSchema>> {
    const query = new URLSearchParams({ country, networks: "base" });
    if (subdivision) query.set("subdivision", subdivision);
    return await this.request("api.developer.coinbase.com", "/onramp/v1/buy/options", optionsSchema, query) as z.infer<typeof optionsSchema>;
  }

  async quote(input: Record<string, unknown>): Promise<CoinbaseQuote> {
    // This adapter deliberately cannot create a payable order.
    const result = await this.request("api.cdp.coinbase.com", "/platform/v2/onramp/orders", quoteSchema, undefined, {
      ...input, isQuote: true, destinationNetwork: "base", purchaseCurrency: "USDC", paymentCurrency: "USD",
    }) as z.infer<typeof quoteSchema>;
    return result.order;
  }

  async createOrder(input: Record<string, unknown>): Promise<z.infer<typeof createdOrderSchema>> {
    const result = await this.request("api.cdp.coinbase.com", "/platform/v2/onramp/orders", createdOrderSchema, undefined, {
      ...input, isQuote: false, destinationNetwork: "base", purchaseCurrency: "USDC", paymentCurrency: "USD",
    }) as z.infer<typeof createdOrderSchema>;
    if (this.config.mode === "sandbox") {
      const url = new URL(result.paymentLink.url);
      if (input.paymentMethod === "GUEST_CHECKOUT_APPLE_PAY") url.searchParams.set("useApplePaySandbox", "true");
      if (input.paymentMethod === "GUEST_CHECKOUT_GOOGLE_PAY") url.searchParams.set("useGooglePaySandbox", "true");
      result.paymentLink.url = url.toString();
    }
    return result;
  }

  async getOrder(id: string): Promise<CoinbaseOrder> {
    z.string().uuid().parse(id);
    const result = await this.request("api.cdp.coinbase.com", `/platform/v2/onramp/orders/${id}`, z.object({ order: providerOrderSchema })) as { order: CoinbaseOrder };
    return result.order;
  }

  async transactions(ref:string, pageKey?:string):Promise<z.infer<typeof fundingTransactionPageSchema>> {
    z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/).parse(ref);
    const query=new URLSearchParams({pageSize:"100"});
    if(pageKey) query.set("pageKey",z.string().max(4096).parse(pageKey));
    return await this.request("api.developer.coinbase.com",`/onramp/v1/buy/user/${encodeURIComponent(ref)}/transactions`,fundingTransactionPageSchema,query) as z.infer<typeof fundingTransactionPageSchema>;
  }

  async subscription(id:string):Promise<z.infer<typeof subscriptionSchema>> {
    z.string().uuid().parse(id);
    return await this.request("api.cdp.coinbase.com",`/platform/v2/data/webhooks/subscriptions/${id}`,subscriptionSchema) as z.infer<typeof subscriptionSchema>;
  }

  async createSession(input: Record<string, unknown>): Promise<{ session: { onrampUrl: string } }> {
    return await this.request("api.cdp.coinbase.com", "/platform/v2/onramp/sessions", z.object({ session: z.object({ onrampUrl: checkoutUrl }) }), undefined, {
      ...input, destinationNetwork: "base", purchaseCurrency: "USDC",
    }) as { session: { onrampUrl: string } };
  }
}
