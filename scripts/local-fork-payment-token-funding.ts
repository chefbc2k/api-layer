export type ForkPaymentTokenReceipt = { status: number | null };

export type ForkPaymentTokenFunding = {
  isLoopbackFork: boolean;
  recipient: string;
  minimumBalance: bigint;
  readBalance: (account: string) => Promise<bigint>;
  simulateMint: (recipient: string, amount: bigint) => Promise<unknown>;
  mint: (recipient: string, amount: bigint) => Promise<ForkPaymentTokenReceipt>;
  readFunderBalance: () => Promise<bigint>;
  transferFromFunder: (recipient: string, amount: bigint) => Promise<ForkPaymentTokenReceipt>;
};

export async function ensureForkPaymentTokenBalance(args: ForkPaymentTokenFunding): Promise<void> {
  const currentBalance = await args.readBalance(args.recipient);
  if (currentBalance >= args.minimumBalance) return;
  if (!args.isLoopbackFork) {
    throw new Error("payment-token fixture funding is restricted to an isolated loopback fork");
  }

  const amount = args.minimumBalance - currentBalance;
  let mintAvailable = false;
  try {
    await args.simulateMint(args.recipient, amount);
    mintAvailable = true;
  } catch {
    // Canonical tokens generally have no authorized mint method; use the funded fork account instead.
  }

  if (mintAvailable) {
    const receipt = await args.mint(args.recipient, amount);
    if (receipt.status !== 1) throw new Error("isolated-fork payment-token mint transaction failed");
    if (await args.readBalance(args.recipient) < args.minimumBalance) {
      throw new Error("loopback fork payment-token mint succeeded without funding the requested recipient balance");
    }
    return;
  }

  if (await args.readFunderBalance() < amount) {
    throw new Error("loopback fork has no authorized mint path or sufficient funded transfer source");
  }
  const receipt = await args.transferFromFunder(args.recipient, amount);
  if (receipt.status !== 1) throw new Error("loopback fork payment-token funding transfer failed");
  if (await args.readBalance(args.recipient) < args.minimumBalance) {
    throw new Error("loopback fork payment-token transfer did not fund the requested recipient balance");
  }
}
