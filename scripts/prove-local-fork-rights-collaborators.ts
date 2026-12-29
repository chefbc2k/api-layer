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
    const collaborator = Wallet.createRandom().address;
    await provider.send("anvil_setBalance", [owner.address, "0xde0b6b3a7640000"]);
    const voice = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceAssetFacet.json")), owner);
    const rights = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "RightsFacet.json")), owner);
    const ipfs = `QmApi05CollaboratorsDisposable-${owner.address}`;
    const voiceHash = await voice.registerVoiceAsset.staticCall(ipfs, 175n);
    const registration = await (await voice.registerVoiceAsset(ipfs, 175n)).wait();
    assert.equal(registration.status, 1);
    const asset = await voice.getVoiceAsset(voiceHash);
    assert.equal(asset.owner.toLowerCase(), owner.address.toLowerCase());
    assert.equal(asset.ipfsHash, ipfs);
    const state = async () => { const row = await rights.getCollaborator(voiceHash, collaborator); return { active: row.isActive, share: row.share.toString() }; };
    const initial = await state();
    assert.deepEqual(initial, { active: false, share: "0" });
    const apiKey = "local-collaborator-owner";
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
        { methodKey: "RightsFacet.addCollaborator", method: "POST", command: "add-collaborator", args: { share: "2500" }, expected: { active: true, share: "2500" } },
        { methodKey: "RightsFacet.updateCollaboratorShare", method: "PATCH", command: "update-collaborator-share", args: { newShare: "1750" }, expected: { active: true, share: "1750" } },
        { methodKey: "RightsFacet.removeCollaborator", method: "DELETE", command: "remove-collaborator", args: {}, expected: { active: false, share: "0" } },
      ];
      for (const item of methods) {
        const before = await state();
        const route = `/v1/licensing/commands/${item.command}`;
        const response = await fetch(`http://127.0.0.1:${address.port}${route}`, {
          method: item.method, headers: { "content-type": "application/json", "x-api-key": apiKey },
          body: JSON.stringify({ voiceHash, collaborator, ...item.args }), signal: AbortSignal.timeout(45_000),
        });
        const body = await response.json() as { txHash?: string; error?: string };
        assert.equal(response.status, 202, `${item.methodKey}: ${body.error ?? "HTTP write rejected"}`);
        assert.match(body.txHash ?? "", /^0x[0-9a-fA-F]{64}$/u);
        const txHash = body.txHash!;
        const transaction = await provider.getTransaction(txHash);
        assert(transaction && transaction.from.toLowerCase() === owner.address.toLowerCase());
        const receipt = await provider.waitForTransaction(txHash);
        assert(receipt && receipt.status === 1);
        const events = receipt.logs.flatMap((log) => { try { const event = rights.interface.parseLog(log); return event?.name === "CollaboratorUpdated" ? [event] : []; } catch { return []; } });
        assert.equal(events.length, 1);
        const event = events[0];
        assert.equal(event.args.voiceHash, voiceHash);
        assert.equal(event.args.collaborator.toLowerCase(), collaborator.toLowerCase());
        assert.equal(event.args.isActive, item.expected.active);
        assert.equal(event.args.share.toString(), item.expected.share);
        const after = await state();
        assert.deepEqual(after, item.expected);
        assert.deepEqual(Array.from(await voice.getVoiceAsset(voiceHash)), Array.from(asset));
        let disposition = "same-transaction";
        try { assert.equal((await provider.broadcastTransaction(Transaction.from(transaction).serialized)).hash, txHash); }
        catch (error) { assert.match(String(error), /nonce|already known|already imported|already mined/i); disposition = "rejected-duplicate"; }
        assert.deepEqual(await state(), after);
        assert.deepEqual(Array.from(await voice.getVoiceAsset(voiceHash)), Array.from(asset));
        evidence.push({ methodKey: item.methodKey, http: { method: item.method, route, status: response.status }, txHash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, receiptStatus: 1,
          event: { name: event.name, voiceHash, collaborator, active: event.args.isActive, share: event.args.share.toString() }, before, after, replay: { identicalSignedTransaction: disposition, unchanged: true } });
      }
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
    await writeJson(path.join(rootDir, ".runtime", "local-fork-proofs", "rights-collaborator-receipts.json"), {
      schemaVersion: 1, status: "proven working", chainId: reviewed.chainId, rpcKind: "local-fork", forkBlock, diamond, diamondCodeHash: keccak256(code),
      owner: owner.address, voiceHash, collaborator, fixtureRegistrationReceipt: registration.hash, evidence,
    });
    console.log(JSON.stringify({ status: "proven working", methods: evidence.map((item) => item.methodKey) }));
  } finally { await provider.destroy(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
