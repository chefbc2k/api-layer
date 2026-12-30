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
    const owner = Wallet.createRandom().connect(provider);
    await provider.send("anvil_setBalance", [owner.address, "0xde0b6b3a7640000"]);
    const voice = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceAssetFacet.json")), owner);
    const access = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "AccessControlFacet.json")), provider);
    const ipfs = `QmApi05LicenseTermsDisposable-${owner.address}`;
    const voiceHash = await voice.registerVoiceAsset.staticCall(ipfs, 175n);
    const registration = await (await voice.registerVoiceAsset(ipfs, 175n)).wait();
    assert.equal(registration.status, 1);
    const asset = await voice.getVoiceAsset(voiceHash);
    assert.equal(asset.owner.toLowerCase(), owner.address.toLowerCase());
    const templates = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceLicenseTemplateFacet.json")), owner);
    const license = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "VoiceLicenseFacet.json")), owner);
    const now = BigInt((await provider.getBlock("latest"))!.timestamp);
    const oldDuration = 45n * 86_400n;
    const oldPrice = 15000n;
    const name = `api05-terms-${owner.address}`;
    const template = { creator: owner.address, isActive: true, transferable: true, createdAt: now, updatedAt: now,
      defaultDuration: oldDuration, defaultPrice: oldPrice, maxUses: 12n, name, description: "isolated-fork terms", defaultRights: ["Narration"], defaultRestrictions: ["no-sublicense"],
      terms: { licenseHash: `0x${"0".repeat(64)}`, duration: oldDuration, price: oldPrice, maxUses: 12n, transferable: true, rights: ["Narration"], restrictions: ["no-sublicense"] } };
    const templateHash = await templates.createTemplate.staticCall(template);
    const templateReceipt = await (await templates.createTemplate(template)).wait();
    assert(templateReceipt && templateReceipt.status === 1);
    const state = async () => { const t = await templates.getTemplate(templateHash); return { creator: t.creator, active: t.isActive, transferable: t.transferable, defaultPrice: t.defaultPrice.toString(), defaultDuration: t.defaultDuration.toString(), termsHash: t.terms.licenseHash, createdAt: t.createdAt.toString(), updatedAt: t.updatedAt.toString(), maxUses: t.maxUses.toString(), defaultRights: Array.from(t.defaultRights), defaultRestrictions: Array.from(t.defaultRestrictions) }; };
    const before = await state();
    assert.equal(before.creator.toLowerCase(), owner.address.toLowerCase());
    assert.equal(before.defaultPrice, oldPrice.toString());
    assert.equal(before.defaultDuration, oldDuration.toString());
    const newPrice = 20000n;
    const newDuration = 60n * 86_400n;
    const newTerms = "isolated-fork updated terms";
    const role = id("LICENSE_MANAGER_ROLE");
    assert.equal(await access.hasRole(role, owner.address), false);
    await assert.rejects(() => license.updateLicenseTerms.staticCall(voiceHash, templateHash, newPrice, newDuration, newTerms), /CALL_EXCEPTION|execution reverted/i);
    const adminRole = await access.getRoleAdmin(role);
    const candidates = Array.from(await access.getRoleMembers(adminRole)) as string[];
    let admin: string | undefined;
    for (const candidate of candidates) {
      if (candidate !== ZeroAddress && candidate.toLowerCase() !== owner.address.toLowerCase() && await access.hasRole(adminRole, candidate)) { admin = candidate; break; }
    }
    assert(admin, "no active on-fork license-manager grantor");
    assert.equal((await access.getRoleConfig(role)).requiresApproval, false, "license-manager role requires approval; no direct grant permitted");
    await provider.send("anvil_impersonateAccount", [admin]);
    let roleGrantReceipt: string;
    try {
      await provider.send("anvil_setBalance", [admin, "0xde0b6b3a7640000"]);
      const data = access.interface.encodeFunctionData("grantRole", [role, owner.address, 0]);
      await provider.call({ from: admin, to: diamond, data });
      const hash = await provider.send("eth_sendTransaction", [{ from: admin, to: diamond, data }]);
      const grant = await provider.waitForTransaction(hash);
      assert(grant && grant.status === 1);
      roleGrantReceipt = grant.hash;
    } finally { await provider.send("anvil_stopImpersonatingAccount", [admin]); }
    assert.equal(await access.hasRole(role, owner.address), true);
    const apiKey = "local-license-manager-owner";
    Object.assign(process.env, {
      API_LAYER_KEYS_JSON: JSON.stringify({ [apiKey]: { label: apiKey, signerId: "owner", walletAddress: owner.address, roles: ["service"], allowGasless: false } }),
      API_LAYER_SIGNER_MAP_JSON: JSON.stringify({ owner: owner.privateKey }),
      API_LAYER_FUNDING_ENABLED: "false", API_LAYER_FUNDING_CHECKOUT_ENABLED: "false", API_LAYER_FUNDING_WEBHOOK_ENABLED: "false",
      API_LAYER_ALLOW_LIVE_ADMIN_WRITES: "false", RPC_URL: rpc, CBDP_RPC_URL: rpc, ALCHEMY_RPC_URL: rpc, API_LAYER_CHAIN_ID: String(reviewed.chainId),
    });
    const server = createApiServer({ quiet: true }).app.listen(0, "127.0.0.1");
    let txHash: string;
    const route = "/v1/licensing/commands/update-license-terms";
    try {
      await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else { server.once("listening", resolve); server.once("error", reject); } });
      const address = server.address();
      assert(address && typeof address === "object");
      const response = await fetch(`http://127.0.0.1:${address.port}${route}`, { method: "PATCH", headers: { "content-type": "application/json", "x-api-key": apiKey }, body: JSON.stringify({ voiceHash, templateHash, newPrice: newPrice.toString(), newDuration: newDuration.toString(), newTerms }), signal: AbortSignal.timeout(45_000) });
      const body = await response.json() as { txHash?: string; error?: string };
      assert.equal(response.status, 202, body.error ?? "license terms HTTP write failed");
      assert.match(body.txHash ?? "", /^0x[0-9a-fA-F]{64}$/u);
      txHash = body.txHash!;
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
    const transaction = await provider.getTransaction(txHash);
    assert(transaction && transaction.from.toLowerCase() === owner.address.toLowerCase());
    const receipt = await provider.waitForTransaction(txHash);
    assert(receipt && receipt.status === 1);
    const events = receipt.logs.flatMap((log) => { try { const event = license.interface.parseLog(log); return event?.name === "LicenseTermsUpdated" ? [event] : []; } catch { return []; } });
    assert.equal(events.length, 1);
    const event = events[0];
    assert.equal(event.args.voiceHash, voiceHash);
    assert.equal(event.args.templateHash, templateHash);
    assert.equal(event.args.price, newPrice);
    assert.equal(event.args.duration, newDuration);
    const after = await state();
    assert.deepEqual(after, { ...before, defaultPrice: newPrice.toString(), defaultDuration: newDuration.toString(), termsHash: id(newTerms), updatedAt: String((await provider.getBlock(receipt.blockNumber))!.timestamp) });
    assert.deepEqual(Array.from(await voice.getVoiceAsset(voiceHash)), Array.from(asset));
    let disposition = "same-transaction";
    try { assert.equal((await provider.broadcastTransaction(Transaction.from(transaction).serialized)).hash, txHash); }
    catch (error) { assert.match(String(error), /nonce|already known|already imported|already mined/i); disposition = "rejected-duplicate"; }
    assert.deepEqual(await state(), after);
    await writeJson(path.join(rootDir, ".runtime", "local-fork-proofs", "license-terms-update-receipt.json"), {
      schemaVersion: 1, status: "proven working", methodKey: "VoiceLicenseFacet.updateLicenseTerms", chainId: reviewed.chainId, rpcKind: "local-fork", forkBlock, diamond, diamondCodeHash: keccak256(code),
      owner: owner.address, templateHash, fixtureTemplateReceipt: templateReceipt.hash, authorizedRole: role, adminRole, grantor: admin, fixtureRoleGrantReceipt: roleGrantReceipt, unauthorizedBeforeGrantRejected: true, fixtureRegistrationReceipt: registration.hash,
      http: { method: "PATCH", route, status: 202 }, txHash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, receiptStatus: 1,
      event: { name: event.name, voiceHash, templateHash, price: newPrice.toString(), duration: newDuration.toString() }, before, after, replay: { identicalSignedTransaction: disposition, unchanged: true },
    });
    console.log(JSON.stringify({ status: "proven working", method: "VoiceLicenseFacet.updateLicenseTerms", txHash }));
  } finally { await provider.destroy(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
