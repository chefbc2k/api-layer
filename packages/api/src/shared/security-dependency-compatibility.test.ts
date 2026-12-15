import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

const requireFromHere = createRequire(import.meta.url);
const requireFromAlchemy = createRequire(requireFromHere.resolve("alchemy-sdk"));
const { Connection } = requireFromAlchemy("@solana/web3.js") as {
  Connection: new (endpoint: string) => {
    getVersion(): Promise<{ "solana-core": string; "feature-set": number }>;
  };
};

describe("pinned Solana RPC dependency compatibility", () => {
  let server: Server | undefined;

  afterEach(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    server = undefined;
  });

  it("preserves the Jayson browser client JSON-RPC path used by Solana web3", async () => {
    let requestMethod: string | undefined;
    server = createServer((request, response) => {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => { body += chunk; });
      request.on("end", () => {
        const rpcRequest = JSON.parse(body) as { id: string | number; method: string };
        requestMethod = rpcRequest.method;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          jsonrpc: "2.0",
          id: rpcRequest.id,
          result: { "solana-core": "local-jayson-compatibility-proof", "feature-set": 1 },
        }));
      });
    });

    await new Promise<void>((resolve, reject) => {
      server?.once("error", reject);
      server?.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address() as AddressInfo;
    const version = await new Connection(`http://127.0.0.1:${address.port}`).getVersion();

    expect(requestMethod).toBe("getVersion");
    expect(version).toEqual({ "solana-core": "local-jayson-compatibility-proof", "feature-set": 1 });
  });
});
