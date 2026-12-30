import assert from "node:assert/strict";
import path from "node:path";
import { Contract, JsonRpcProvider, Transaction, Wallet, keccak256 } from "ethers";
import { createApiServer } from "../packages/api/src/app.js";
import { assertLocalForkReceiptRpcUrl } from "./indexer-receipt-proof-lib.js";
import { readJson, rootDir, writeJson } from "./utils.js";

async function main(): Promise<void> {
  const rpc = process.env.RPC_URL ?? process.env.CBDP_RPC_URL;
  const diamond = process.env.DIAMOND_ADDRESS;
  assert(rpc && diamond, "local fork RPC and diamond required");
  assertLocalForkReceiptRpcUrl(rpc);
  const reviewed = await readJson<{ chainId: number; diamond: string }>(path.join(rootDir, "reviewed", "ci-deployment-selectors.json"));
  assert.equal(diamond.toLowerCase(), reviewed.diamond.toLowerCase());
  const provider = new JsonRpcProvider(rpc, reviewed.chainId);
  try {
    assert.match(String(await provider.send("web3_clientVersion", [])), /anvil/i);
    const info = await provider.send("anvil_nodeInfo", []);
    assert(info?.forkConfig?.forkBlockNumber, "an upstream fork block is required");
    const forkBlock = Number(info.forkConfig.forkBlockNumber);
    assert.equal(Number((await provider.getNetwork()).chainId), reviewed.chainId);
    const code = await provider.getCode(diamond);
    assert.notEqual(code, "0x");
    const owner = Wallet.createRandom().connect(provider);
    const holder = Wallet.createRandom().address;
    await provider.send("anvil_setBalance", [owner.address, "0xde0b6b3a7640000"]);
    const voice = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceAssetFacet.json")), owner);
    const rights = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "RightsFacet.json")), owner);
    const ipfs = `QmApi05UserRightsDisposable-${owner.address}`;
    const voiceHash = await voice.registerVoiceAsset.staticCall(ipfs, 175n);
    const registration = await (await voice.registerVoiceAsset(ipfs, 175n)).wait();
    assert.equal(registration.status, 1);
    const asset = await voice.getVoiceAsset(voiceHash);
    assert.equal(asset.owner.toLowerCase(), owner.address.toLowerCase());
    assert.equal(asset.ipfsHash, ipfs);
    const now = BigInt((await provider.getBlock("latest"))!.timestamp);
    // Animation is a source-reviewed RightsInit default (CONTRACTS Main dda484e).
    // Actual route preflight still has to validate the deployed fork's active right type.
    const granted = { rightType: "Animation", startTime: now.toString(), endTime: (now + 86_400n).toString(), transferable: true, restrictions: ["isolated-fork"], revocable: true };
    const state = async () => (await rights.getUserRights(voiceHash, holder)).map((row: { rightType: string; startTime: bigint; endTime: bigint; transferable: boolean; restrictions: string[]; revocable: boolean }) => ({
      rightType: row.rightType, startTime: row.startTime.toString(), endTime: row.endTime.toString(), transferable: row.transferable, restrictions: Array.from(row.restrictions), revocable: row.revocable,
    }));
    assert.deepEqual(await state(), []);
    const apiKey = "local-usage-rights-owner";
    Object.assign(process.env, {
      API_LAYER_KEYS_JSON: JSON.stringify({ [apiKey]: { label: apiKey, signerId: "owner", walletAddress: owner.address, roles: ["service"], allowGasless: false } }),
      API_LAYER_SIGNER_MAP_JSON: JSON.stringify({ owner: owner.privateKey }),
      API_LAYER_FUNDING_ENABLED: "false", API_LAYER_FUNDING_CHECKOUT_ENABLED: "false", API_LAYER_FUNDING_WEBHOOK_ENABLED: "false",
      API_LAYER_ALLOW_LIVE_ADMIN_WRITES: "false", RPC_URL: rpc, CBDP_RPC_URL: rpc, ALCHEMY_RPC_URL: rpc, API_LAYER_CHAIN_ID: String(reviewed.chainId),
    });
    const server = createApiServer({ quiet: true }).app.listen(0, "127.0.0.1");
    const evidence = [];
    try {
      await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else { server.once("listening", resolve); server.once("error", reject); } });
      const address = server.address();
      assert(address && typeof address === "object");
      const methods = [
        { methodKey: "RightsFacet.grantRight", method: "POST", command: "grant-right", args: { grantee: holder, right: granted }, expected: [granted], event: "RightGranted" },
        { methodKey: "RightsFacet.revokeRight", method: "DELETE", command: "revoke-right", args: { holder, rightType: granted.rightType }, expected: [], event: "RightRevoked" },
      ];
      for (const item of methods) {
        const before = await state();
        const route = `/v1/licensing/commands/${item.command}`;
        const response = await fetch(`http://127.0.0.1:${address.port}${route}`, {
          method: item.method, headers: { "content-type": "application/json", "x-api-key": apiKey },
          body: JSON.stringify({ voiceHash, ...item.args }), signal: AbortSignal.timeout(45_000),
        });
        const body = await response.json() as { txHash?: string; error?: string };
        assert.equal(response.status, 202, `${item.methodKey}: ${body.error ?? "HTTP write rejected"}`);
        assert.match(body.txHash ?? "", /^0x[0-9a-fA-F]{64}$/u);
        const txHash = body.txHash!;
        const transaction = await provider.getTransaction(txHash);
        assert(transaction && transaction.from.toLowerCase() === owner.address.toLowerCase());
        const receipt = await provider.waitForTransaction(txHash);
        assert(receipt && receipt.status === 1);
        const events = receipt.logs.flatMap((log) => { try { const event = rights.interface.parseLog(log); return event?.name === item.event ? [event] : []; } catch { return []; } });
        assert.equal(events.length, 1);
        const event = events[0];
        assert.equal(event.args.voiceHash, voiceHash);
        assert.equal((item.event === "RightGranted" ? event.args.grantee : event.args.holder).toLowerCase(), holder.toLowerCase());
        assert.equal(event.args.rightType, granted.rightType);
        if (item.event === "RightGranted") {
          assert.equal(event.args.startTime.toString(), granted.startTime);
          assert.equal(event.args.endTime.toString(), granted.endTime);
        } else {
          assert.equal(event.args.timestamp.toString(), String((await provider.getBlock(receipt.blockNumber))!.timestamp));
        }
        const after = await state();
        assert.deepEqual(after, item.expected);
        assert.deepEqual(Array.from(await voice.getVoiceAsset(voiceHash)), Array.from(asset));
        let disposition = "same-transaction";
        try { assert.equal((await provider.broadcastTransaction(Transaction.from(transaction).serialized)).hash, txHash); }
        catch (error) { assert.match(String(error), /nonce|already known|already imported|already mined/i); disposition = "rejected-duplicate"; }
        assert.deepEqual(await state(), after);
        assert.deepEqual(Array.from(await voice.getVoiceAsset(voiceHash)), Array.from(asset));
        if (item.event === "RightRevoked") {
          await assert.rejects(() => rights.revokeRight.staticCall(voiceHash, holder, granted.rightType), /RightNotFound|CALL_EXCEPTION|execution reverted/i);
          assert.deepEqual(await state(), []);
        }
        evidence.push({ methodKey: item.methodKey, http: { method: item.method, route, status: response.status }, txHash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, receiptStatus: 1,
          event: { name: event.name, voiceHash, holder, rightType: granted.rightType, ...(item.event === "RightGranted" ? { startTime: event.args.startTime.toString(), endTime: event.args.endTime.toString() } : { timestamp: event.args.timestamp.toString() }) }, before, after, replay: { identicalSignedTransaction: disposition, unchanged: true, ...(item.event === "RightRevoked" ? { duplicateSemanticRevokeRejected: true } : {}) } });
      }
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
    await writeJson(path.join(rootDir, ".runtime", "local-fork-proofs", "rights-usage-receipts.json"), {
      schemaVersion: 1, status: "proven working", chainId: reviewed.chainId, rpcKind: "local-fork", forkBlock, diamond, diamondCodeHash: keccak256(code),
      owner: owner.address, voiceHash, holder, fixtureRegistrationReceipt: registration.hash, evidence,
    });
    console.log(JSON.stringify({ status: "proven working", methods: evidence.map((item) => item.methodKey) }));
  } finally { await provider.destroy(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
