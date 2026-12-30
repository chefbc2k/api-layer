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
    assert(info?.forkConfig?.forkBlockNumber, "an upstream fork block is required");
    const forkBlock = Number(info.forkConfig.forkBlockNumber);
    assert.equal(Number((await provider.getNetwork()).chainId), reviewed.chainId);
    const code = await provider.getCode(diamond);
    assert.notEqual(code, "0x");
    const actor = Wallet.createRandom().connect(provider);
    const voiceAdminRole = id("VOICE_ADMIN_ROLE");
    const access = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "AccessControlFacet.json")), provider);
    const rights = new Contract(diamond, await readJson(path.join(rootDir, "abis", "facets", "RightsFacet.json")), actor);
    const adminRole = await access.getRoleAdmin(voiceAdminRole);
    const admins = Array.from(await access.getRoleMembers(adminRole)) as string[];
    assert.equal(await access.hasRole(voiceAdminRole, actor.address), false);
    await provider.send("anvil_setBalance", [actor.address, "0xde0b6b3a7640000"]);
    // Deploy two tiny inert fixture contracts; registry proof tests address mappings,
    // not enforcement behavior of these disposable contracts.
    const deploy = async () => {
      const nonce = Number(await provider.send("eth_getTransactionCount", [actor.address, "pending"]));
      const receipt = await (await actor.sendTransaction({ data: "0x6001600c60003960016000f300", nonce })).wait();
      assert(receipt && receipt.status === 1 && receipt.contractAddress);
      assert.notEqual(await provider.getCode(receipt.contractAddress), "0x");
      return { address: receipt.contractAddress, receipt: receipt.hash };
    };
    const first = await deploy();
    const second = await deploy();
    assert.notEqual(first.address, second.address);
    const category = "Animation";
    await assert.rejects(() => rights.registerRightContract.staticCall(category, first.address), /CALL_EXCEPTION|execution reverted/i);
    let admin: string | undefined;
    for (const candidate of admins) {
      if (candidate !== ZeroAddress && candidate.toLowerCase() !== actor.address.toLowerCase() && await access.hasRole(adminRole, candidate)) { admin = candidate; break; }
    }
    assert(admin, "no active on-fork voice-admin grantor found");
    // Use the existing access-control grant path on the disposable fork only. No
    // storage injection, private user keys, or bypass of approval/member limits.
    const config = await access.getRoleConfig(voiceAdminRole);
    assert.equal(config.requiresApproval, false, "voice-admin role requires approval; no direct grant permitted");
    await provider.send("anvil_impersonateAccount", [admin]);
    let roleGrantReceipt: string;
    try {
      await provider.send("anvil_setBalance", [admin, "0xde0b6b3a7640000"]);
      const grantData = access.interface.encodeFunctionData("grantRole", [voiceAdminRole, actor.address, 0]);
      await provider.call({ from: admin, to: diamond, data: grantData });
      const hash = await provider.send("eth_sendTransaction", [{ from: admin, to: diamond, data: grantData }]);
      const grant = await provider.waitForTransaction(hash);
      assert(grant && grant.status === 1);
      roleGrantReceipt = grant.hash;
    } finally { await provider.send("anvil_stopImpersonatingAccount", [admin]); }
    assert.equal(await access.hasRole(voiceAdminRole, actor.address), true);
    const originalIds = Array.from(await rights.getCategoryContracts(category));
    const apiKey = "local-right-registry-admin";
    Object.assign(process.env, {
      API_LAYER_KEYS_JSON: JSON.stringify({ [apiKey]: { label: apiKey, signerId: "voiceAdmin", walletAddress: actor.address, roles: ["service"], allowGasless: false } }),
      API_LAYER_SIGNER_MAP_JSON: JSON.stringify({ voiceAdmin: actor.privateKey }),
      API_LAYER_FUNDING_ENABLED: "false", API_LAYER_FUNDING_CHECKOUT_ENABLED: "false", API_LAYER_FUNDING_WEBHOOK_ENABLED: "false",
      API_LAYER_ALLOW_LIVE_ADMIN_WRITES: "false", RPC_URL: rpc, CBDP_RPC_URL: rpc, ALCHEMY_RPC_URL: rpc, API_LAYER_CHAIN_ID: String(reviewed.chainId),
    });
    const server = createApiServer({ quiet: true }).app.listen(0, "127.0.0.1");
    const evidence = [];
    const replay = async (transaction: Transaction, txHash: string) => {
      try { assert.equal((await provider.broadcastTransaction(transaction.serialized)).hash, txHash); return "same-transaction"; }
      catch (error) { assert.match(String(error), /nonce|already known|already imported|already mined/i); return "rejected-duplicate"; }
    };
    try {
      await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else { server.once("listening", resolve); server.once("error", reject); } });
      const address = server.address();
      assert(address && typeof address === "object");
      const submit = async (method: string, route: string, body: unknown, eventName: string) => {
        const response = await fetch(`http://127.0.0.1:${address.port}${route}`, { method, headers: { "content-type": "application/json", "x-api-key": apiKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
        const value = await response.json() as { txHash?: string; error?: string };
        assert.equal(response.status, 202, value.error ?? "registry HTTP write rejected");
        assert.match(value.txHash ?? "", /^0x[0-9a-fA-F]{64}$/u);
        const txHash = value.txHash!;
        const transaction = await provider.getTransaction(txHash);
        assert(transaction && transaction.from.toLowerCase() === actor.address.toLowerCase());
        const receipt = await provider.waitForTransaction(txHash);
        assert(receipt && receipt.status === 1);
        const events = receipt.logs.flatMap((log) => { try { const event = rights.interface.parseLog(log); return event?.name === eventName ? [event] : []; } catch { return []; } });
        assert.equal(events.length, 1);
        return { txHash, transaction: Transaction.from(transaction), receipt, event: events[0], http: { method, route, status: response.status } };
      };
      const register = await submit("POST", "/v1/licensing/rights/register-right-contract", { category, contractAddress: first.address }, "RightContractRegistered");
      const ids = Array.from(await rights.getCategoryContracts(category));
      assert.equal(ids.length, originalIds.length + 1);
      assert.deepEqual(ids.slice(0, -1), originalIds);
      const rightId = String(ids.at(-1));
      assert.equal(register.event.args.category.hash, id(category));
      assert.equal(register.event.args.rightId.hash, id(rightId));
      assert.equal(register.event.args.contractAddress.toLowerCase(), first.address.toLowerCase());
      const readState = async () => ({ rightId, category: await rights.getRightCategory(rightId), exists: await rights.rightIdExists(rightId), contractAddress: await rights.getRightContract(rightId), ids: Array.from(await rights.getCategoryContracts(category)) });
      const registered = await readState();
      assert.deepEqual(registered, { rightId, category, exists: true, contractAddress: first.address, ids });
      const regReplay = await replay(register.transaction, register.txHash);
      assert.deepEqual(await readState(), registered);
      evidence.push({ methodKey: "RightsFacet.registerRightContract", http: register.http, txHash: register.txHash, blockNumber: register.receipt.blockNumber, blockHash: register.receipt.blockHash, receiptStatus: 1, event: { name: register.event.name, category, rightId, contractAddress: first.address }, before: { category, ids: originalIds }, after: registered, replay: { identicalSignedTransaction: regReplay, unchanged: true } });
      const update = await submit("PATCH", "/v1/licensing/commands/update-right-contract", { rightId, newContractAddress: second.address }, "RightContractUpdated");
      assert.equal(update.event.args.rightId.hash, id(rightId));
      assert.equal(update.event.args.oldContract.toLowerCase(), first.address.toLowerCase());
      assert.equal(update.event.args.newContract.toLowerCase(), second.address.toLowerCase());
      const updated = await readState();
      assert.deepEqual(updated, { ...registered, contractAddress: second.address });
      const updateReplay = await replay(update.transaction, update.txHash);
      assert.deepEqual(await readState(), updated);
      evidence.push({ methodKey: "RightsFacet.updateRightContract", http: update.http, txHash: update.txHash, blockNumber: update.receipt.blockNumber, blockHash: update.receipt.blockHash, receiptStatus: 1, event: { name: update.event.name, rightId, oldContract: first.address, newContract: second.address }, before: registered, after: updated, replay: { identicalSignedTransaction: updateReplay, unchanged: true } });
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
    await writeJson(path.join(rootDir, ".runtime", "local-fork-proofs", "rights-registry-receipts.json"), {
      schemaVersion: 1, status: "proven working", chainId: reviewed.chainId, rpcKind: "local-fork", forkBlock, diamond, diamondCodeHash: keccak256(code),
      actor: actor.address, authorizedRole: voiceAdminRole, adminRole, grantor: admin, fixtureRoleGrantReceipt: roleGrantReceipt, unauthorizedBeforeGrantRejected: true, fixtureContracts: [first.address, second.address], fixtureDeploymentReceipts: [first.receipt, second.receipt], evidence,
    });
    console.log(JSON.stringify({ status: "proven working", methods: evidence.map((entry) => entry.methodKey) }));
  } finally { await provider.destroy(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
