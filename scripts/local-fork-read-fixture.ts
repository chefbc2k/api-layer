import { isLoopbackRpcUrl } from "./alchemy-debug-lib.js";

export type RightsGroupFixtureInput = {
  rpcUrl: string;
  voiceHash: string;
  member: string;
  timestamp: bigint;
  fixtureName: string;
  readExisting: (voiceHash: string) => Promise<boolean>;
  fundSigner: () => Promise<void>;
  createGroup: (args: {
    voiceHash: string;
    name: string;
    rights: Array<{
      rightType: string;
      startTime: bigint;
      endTime: bigint;
      transferable: boolean;
      restrictions: string[];
      revocable: boolean;
    }>;
    members: string[];
  }) => Promise<{ status: number | null; transactionHash: string; blockNumber: number }>;
  verifyGroup: (voiceHash: string) => Promise<void>;
};

export type RightsGroupFixtureResult = {
  status: "already_present" | "created";
  methodKey: "RightsFacet.createRightsGroup" | "RightsFacet.getRightsGroup";
  voiceHash: string;
  groupIndex: "0";
  transactionHash: string | null;
  blockNumber: number | null;
};

export async function ensureLocalForkRightsGroupFixture(
  input: RightsGroupFixtureInput,
): Promise<RightsGroupFixtureResult> {
  if (!isLoopbackRpcUrl(input.rpcUrl)) {
    throw new Error("rights_group_fixture_requires_loopback_fork");
  }

  if (await input.readExisting(input.voiceHash)) {
    return {
      status: "already_present",
      methodKey: "RightsFacet.getRightsGroup",
      voiceHash: input.voiceHash,
      groupIndex: "0",
      transactionHash: null,
      blockNumber: null,
    };
  }

  await input.fundSigner();
  const receipt = await input.createGroup({
    voiceHash: input.voiceHash,
    name: input.fixtureName,
    rights: [{
      rightType: "commercial",
      startTime: input.timestamp,
      endTime: input.timestamp + 86_400n,
      transferable: true,
      restrictions: ["isolated-fork"],
      revocable: true,
    }],
    members: [input.member],
  });
  if (receipt.status !== 1) throw new Error("rights_group_fixture_receipt_failed");
  await input.verifyGroup(input.voiceHash);
  return {
    status: "created",
    methodKey: "RightsFacet.createRightsGroup",
    voiceHash: input.voiceHash,
    groupIndex: "0",
    transactionHash: receipt.transactionHash,
    blockNumber: receipt.blockNumber,
  };
}
