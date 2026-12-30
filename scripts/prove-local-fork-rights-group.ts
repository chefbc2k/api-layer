import assert from "node:assert/strict";
import path from "node:path";
import { Contract, JsonRpcProvider, Wallet, Transaction, isError, keccak256 } from "ethers";
import { createApiServer } from "../packages/api/src/app.js";
import { assertLocalForkReceiptRpcUrl } from "./indexer-receipt-proof-lib.js";
import { readJson, rootDir, writeJson } from "./utils.js";

const artifactPath = path.join(rootDir, ".runtime", "local-fork-proofs", "rights-group-receipt.json");

async function main(): Promise<void> {
  const rpc = process.env.RPC_URL ?? process.env.CBDP_RPC_URL;
  const diamond = process.env.DIAMOND_ADDRESS;
  assert(rpc && diamond, "local fork RPC and diamond are required");
  assertLocalForkReceiptRpcUrl(rpc);
  const reviewed = await readJson<{ chainId: number; diamond: string }>(path.join(rootDir, "reviewed", "ci-deployment-selectors.json"));
  assert.equal(diamond.toLowerCase(), reviewed.diamond.toLowerCase());
  const provider = new JsonRpcProvider(rpc, reviewed.chainId);
  try {
    const client = await provider.send("web3_clientVersion", []);
    const info = await provider.send("anvil_nodeInfo", []);
    assert.match(String(client), /anvil/i, "a disposable Anvil fork is required");
    assert(info?.forkConfig?.forkBlockNumber, "an upstream fork block is required");
    const forkBlock = Number(info.forkConfig.forkBlockNumber);
    assert.equal(Number((await provider.getNetwork()).chainId), reviewed.chainId);
    const forkCode = await provider.getCode(diamond);
    assert.notEqual(forkCode, "0x");
    const owner = Wallet.createRandom().connect(provider);
    const member = Wallet.createRandom().address;
    await provider.send("anvil_setBalance", [owner.address, "0xde0b6b3a7640000"]);
    const voice = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceAssetFacet.json")), owner);
    const groups = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "RightsFacet.json")), owner);
    const ipfs = `QmApi05RightsDisposable-${owner.address}`;
    const voiceHash = await voice.registerVoiceAsset.staticCall(ipfs, 175n);
    const registration = await (await voice.registerVoiceAsset(ipfs, 175n)).wait();
    assert.equal(registration.status, 1);
    const assetBefore = await voice.getVoiceAsset(voiceHash);
    assert.equal(assetBefore.owner.toLowerCase(), owner.address.toLowerCase());
    assert.equal(assetBefore.ipfsHash, ipfs);
    async function assertNoGroup(index: number): Promise<void> {
      await assert.rejects(() => groups.getRightsGroup(voiceHash, index), (error) => isError(error, "CALL_EXCEPTION") && /Panic|ARRAY_RANGE_ERROR/u.test(error.message));
    }
    await assertNoGroup(0);
    const now = BigInt((await provider.getBlock("latest"))!.timestamp);
    const name = "api05-local-rights-proof";
    const right = { rightType: "commercial", startTime: now, endTime: now + 86_400n, transferable: true, restrictions: ["isolated-fork"], revocable: true };
    // Use the mounted HTTP write route with a disposable owner key. Bind the test API
    // only to loopback, explicitly disable funding and live admin execution.
    const apiKey = "local-rights-owner";
    process.env.API_LAYER_KEYS_JSON = JSON.stringify({ [apiKey]: { label: apiKey, signerId: "owner", walletAddress: owner.address, roles: ["service"], allowGasless: false } });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ owner: owner.privateKey });
    process.env.API_LAYER_FUNDING_ENABLED = "false";
    process.env.API_LAYER_FUNDING_CHECKOUT_ENABLED = "false";
    process.env.API_LAYER_FUNDING_WEBHOOK_ENABLED = "false";
    process.env.API_LAYER_ALLOW_LIVE_ADMIN_WRITES = "false";
    // Force both configured API provider routes to the guarded fork.
    process.env.RPC_URL = rpc;
    process.env.CBDP_RPC_URL = rpc;
    process.env.ALCHEMY_RPC_URL = rpc;
    process.env.API_LAYER_CHAIN_ID = String(reviewed.chainId);
    const api = createApiServer({ quiet: true });
    const server = api.app.listen(0, "127.0.0.1");
    let txHash: string;
    const route = "/v1/licensing/rights/create-rights-group";
    try {
      await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else { server.once("listening", resolve); server.once("error", reject); } });
      const address = server.address();
      assert(address && typeof address === "object");
      const response = await fetch(`http://127.0.0.1:${address.port}${route}`, {
        method: "POST", headers: { "content-type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify({ voiceHash, name, rights: [{ ...right, startTime: right.startTime.toString(), endTime: right.endTime.toString() }], members: [member] }),
        signal: AbortSignal.timeout(45_000),
      });
      const body = await response.json() as { txHash?: string; error?: string };
      assert.equal(response.status, 202, body.error ?? "HTTP write rejected");
      assert.match(body.txHash ?? "", /^0x[0-9a-fA-F]{64}$/u);
      txHash = body.txHash!;
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
    const transaction = await provider.getTransaction(txHash);
    assert(transaction && transaction.from.toLowerCase() === owner.address.toLowerCase());
    const signed = Transaction.from(transaction).serialized;
    const receipt = await provider.waitForTransaction(txHash);
    assert(receipt && receipt.status === 1, "rights group receipt failed");
    const events = receipt.logs.flatMap((log) => {
      try { const decoded = groups.interface.parseLog(log); return decoded?.name === "RightsGroupCreated" ? [decoded] : []; }
      catch { return []; }
    });
    assert.equal(events.length, 1);
    const event = events[0];
    assert.equal(event.args.voiceHash, voiceHash);
    assert.equal(event.args.name, name);
    assert.equal(event.args.memberCount, 1n);
    const verifyState = async () => {
      const group = await groups.getRightsGroup(voiceHash, 0);
      assert.equal(group.name, name);
      assert.equal(group.active, true);
      assert.equal(group.createdAt, event.args.timestamp);
      assert.deepEqual(Array.from(group.members), [member]);
      assert.equal(group.rights.length, 1);
      const stored = group.rights[0];
      assert.equal(stored.rightType, right.rightType);
      assert.equal(stored.startTime, right.startTime);
      assert.equal(stored.endTime, right.endTime);
      assert.equal(stored.transferable, right.transferable);
      assert.deepEqual(Array.from(stored.restrictions), right.restrictions);
      assert.equal(stored.revocable, right.revocable);
      const assetAfter = await voice.getVoiceAsset(voiceHash);
      assert.deepEqual(Array.from(assetAfter), Array.from(assetBefore), "voice ownership and asset state are invariant");
      await assertNoGroup(1);
      return { name: group.name, active: group.active, member, createdAt: group.createdAt.toString(), right: { ...right, startTime: right.startTime.toString(), endTime: right.endTime.toString() } };
    };
    const state = await verifyState();
    // Replay the identical signed transaction, not a separately authorized new group.
    // A provider may return the original hash or reject the already-consumed nonce.
    let replayDisposition = "same-transaction";
    try { assert.equal((await provider.broadcastTransaction(signed)).hash, receipt.hash); }
    catch (error) {
      assert.match(String(error), /nonce|already known|already imported|already mined/i);
      replayDisposition = "rejected-duplicate";
    }
    assert.deepEqual(await verifyState(), state);
    await writeJson(artifactPath, {
      schemaVersion: 1, status: "proven working", methodKey: "RightsFacet.createRightsGroup",
      chainId: reviewed.chainId, rpcKind: "local-fork", forkBlock, diamond, diamondCodeHash: keccak256(forkCode),
      owner: owner.address, voiceHash, fixtureRegistrationReceipt: registration.hash,
      http: { method: "POST", route, status: 202 }, txHash: receipt.hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, receiptStatus: receipt.status,
      event: { name: event.name, voiceHash, groupName: name, memberCount: event.args.memberCount.toString(), timestamp: event.args.timestamp.toString() },
      stateBefore: { groupIndex: 0, exists: false, owner: owner.address }, stateAfter: state,
      replay: { identicalSignedTransaction: replayDisposition, unchanged: true, secondGroupAbsent: true },
    });
    console.log(JSON.stringify({ method: "RightsFacet.createRightsGroup", receipt: receipt.hash, status: "proven working" }));
  } finally { await provider.destroy(); }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
