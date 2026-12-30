import assert from "node:assert/strict";
import path from "node:path";
import { Contract, JsonRpcProvider, Transaction, Wallet, ZeroAddress, id, keccak256 } from "ethers";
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
    assert(info?.forkConfig?.forkBlockNumber, "upstream fork block required");
    const forkBlock = Number(info.forkConfig.forkBlockNumber);
    assert.equal(Number((await provider.getNetwork()).chainId), reviewed.chainId);
    const code = await provider.getCode(diamond);
    assert.notEqual(code, "0x");
    const recorder = Wallet.createRandom().connect(provider);
    const caller = Wallet.createRandom().address;
    await provider.send("anvil_setBalance", [recorder.address, "0xde0b6b3a7640000"]);
    const voice = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceAssetFacet.json")), recorder);
    const access = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "AccessControlFacet.json")), provider);
    const ipfs = `QmApi05VoiceUsageDisposable-${recorder.address}`;
    const voiceHash = await voice.registerVoiceAsset.staticCall(ipfs, 175n);
    const registration = await (await voice.registerVoiceAsset(ipfs, 175n)).wait();
    assert.equal(registration.status, 1);
    const state = async () => { const asset = await voice.getVoiceAsset(voiceHash); return { owner: asset.owner, ipfsHash: asset.ipfsHash, royaltyRate: asset.royaltyRate.toString(), isLocked: asset.isLocked, usageCount: asset.usageCount.toString(), createdAt: asset.createdAt.toString() }; };
    const before = await state();
    assert.equal(before.owner.toLowerCase(), recorder.address.toLowerCase());
    assert.equal(before.usageCount, "0");
    const usageRef = id(`api05-usage-${voiceHash}`);
    const role = id("VOICE_USAGE_RECORDER_ROLE");
    assert.equal(await access.hasRole(role, recorder.address), false);
    await assert.rejects(() => voice.recordUsageFrom.staticCall(voiceHash, usageRef, caller), /CALL_EXCEPTION|execution reverted/i);
    const adminRole = await access.getRoleAdmin(role);
    const candidates = Array.from(await access.getRoleMembers(adminRole)) as string[];
    let admin: string | undefined;
    for (const candidate of candidates) {
      if (candidate !== ZeroAddress && candidate.toLowerCase() !== recorder.address.toLowerCase() && await access.hasRole(adminRole, candidate)) { admin = candidate; break; }
    }
    assert(admin, "no active on-fork recorder-role grantor");
    assert.equal((await access.getRoleConfig(role)).requiresApproval, false, "recorder role requires approval; no direct grant permitted");
    await provider.send("anvil_impersonateAccount", [admin]);
    let roleGrantReceipt: string;
    try {
      await provider.send("anvil_setBalance", [admin, "0xde0b6b3a7640000"]);
      const data = access.interface.encodeFunctionData("grantRole", [role, recorder.address, 0]);
      await provider.call({ from: admin, to: diamond, data });
      const hash = await provider.send("eth_sendTransaction", [{ from: admin, to: diamond, data }]);
      const grant = await provider.waitForTransaction(hash);
      assert(grant && grant.status === 1);
      roleGrantReceipt = grant.hash;
    } finally { await provider.send("anvil_stopImpersonatingAccount", [admin]); }
    assert.equal(await access.hasRole(role, recorder.address), true);
    const apiKey = "local-voice-use-recorder";
    Object.assign(process.env, {
      API_LAYER_KEYS_JSON: JSON.stringify({ [apiKey]: { label: apiKey, signerId: "recorder", walletAddress: recorder.address, roles: ["service"], allowGasless: false } }),
      API_LAYER_SIGNER_MAP_JSON: JSON.stringify({ recorder: recorder.privateKey }),
      API_LAYER_FUNDING_ENABLED: "false", API_LAYER_FUNDING_CHECKOUT_ENABLED: "false", API_LAYER_FUNDING_WEBHOOK_ENABLED: "false",
      API_LAYER_ALLOW_LIVE_ADMIN_WRITES: "false", RPC_URL: rpc, CBDP_RPC_URL: rpc, ALCHEMY_RPC_URL: rpc, API_LAYER_CHAIN_ID: String(reviewed.chainId),
    });
    const server = createApiServer({ quiet: true }).app.listen(0, "127.0.0.1");
    let txHash: string;
    const route = "/v1/voice-assets/commands/record-usage-from";
    try {
      await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else { server.once("listening", resolve); server.once("error", reject); } });
      const address = server.address();
      assert(address && typeof address === "object");
      const response = await fetch(`http://127.0.0.1:${address.port}${route}`, { method: "POST", headers: { "content-type": "application/json", "x-api-key": apiKey }, body: JSON.stringify({ voiceHash, usageRef, caller }), signal: AbortSignal.timeout(45_000) });
      const body = await response.json() as { txHash?: string; error?: string };
      assert.equal(response.status, 202, body.error ?? "usage HTTP write failed");
      assert.match(body.txHash ?? "", /^0x[0-9a-fA-F]{64}$/u);
      txHash = body.txHash!;
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
    const transaction = await provider.getTransaction(txHash);
    assert(transaction && transaction.from.toLowerCase() === recorder.address.toLowerCase());
    const receipt = await provider.waitForTransaction(txHash);
    assert(receipt && receipt.status === 1);
    const events = receipt.logs.flatMap((log) => { try { const event = voice.interface.parseLog(log); return event?.name === "VoiceAssetUsed" ? [event] : []; } catch { return []; } });
    assert.equal(events.length, 1);
    const event = events[0];
    assert.equal(event.args.voiceHash, voiceHash);
    assert.equal(event.args.usageRef, usageRef);
    assert.equal(event.args.user.toLowerCase(), caller.toLowerCase());
    const after = await state();
    assert.deepEqual(after, { ...before, usageCount: "1" });
    let disposition = "same-transaction";
    try { assert.equal((await provider.broadcastTransaction(Transaction.from(transaction).serialized)).hash, txHash); }
    catch (error) { assert.match(String(error), /nonce|already known|already imported|already mined/i); disposition = "rejected-duplicate"; }
    await assert.rejects(() => voice.recordUsageFrom.staticCall(voiceHash, usageRef, caller), /UsageRefAlreadyExists|CALL_EXCEPTION|execution reverted/i);
    assert.deepEqual(await state(), after);
    await writeJson(path.join(rootDir, ".runtime", "local-fork-proofs", "voice-usage-from-receipt.json"), {
      schemaVersion: 1, status: "proven working", methodKey: "VoiceAssetFacet.recordUsageFrom", chainId: reviewed.chainId, rpcKind: "local-fork", forkBlock, diamond, diamondCodeHash: keccak256(code),
      recorder: recorder.address, attributedCaller: caller, authorizedRole: role, adminRole, grantor: admin, fixtureRoleGrantReceipt: roleGrantReceipt, unauthorizedBeforeGrantRejected: true, fixtureRegistrationReceipt: registration.hash,
      http: { method: "POST", route, status: 202 }, txHash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, receiptStatus: 1,
      event: { name: event.name, voiceHash, usageRef, user: caller }, before, after, replay: { identicalSignedTransaction: disposition, duplicateSemanticUsageRejected: true, unchanged: true },
    });
    console.log(JSON.stringify({ status: "proven working", method: "VoiceAssetFacet.recordUsageFrom", txHash }));
  } finally { await provider.destroy(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
