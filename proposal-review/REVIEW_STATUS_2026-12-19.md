# APLA and contract packet review — December 19, 2026

## Review result

The available Lite Paper has been revised as an internal review draft at `proposal-review/USPEAKS_LITE_PAPER_APLA_REVIEW_DRAFT_2026-12-19.md`. It is clearer about proposed versus verified capabilities, cites UNESCO for the language-risk statistic, and corrects the worked $100 fee diagram so creator payout and total platform fees add to the sale price without double-counting internal allocations.

The draft is **not ready for APLA distribution**. It intentionally retains unresolved values and internal review notes so they are not mistaken for approved terms.

## Material issues surfaced and recorded

- The proposed 1% treasury, 2.5% development, and 5% gifts allocations consume the full 8.5% platform fee. Staking and buyback are also described as shares of that same fee pool. The owner-approved fee waterfall is missing.
- The draft lists both 10 and 20 collaborators per asset and two royalty ranges, 2.5–10% and 1–50%. Owners must confirm each scope and approved value.
- Token allocations, TGE unlocks, revenue, treasury runway, APY, staking emissions, LBP price/raise cases, and buyback projections lack an attached approved model and calculation basis.
- Several market comparisons and capability claims lacked sources or deployment evidence; these are now qualified or identified as requiring evidence.
- Scenario outcomes are hypothetical; no payout, access-control, cultural, return, liquidity, or preservation outcome is guaranteed.
- The PPTX source deck remains unreadable and product/contact links remain placeholders.

The primary language-risk statistic now links to [UNESCO’s overview](https://www.unesco.org/en/articles/unesco-supports-launch-mooc-initiation-dongba-script-last-living-pictographic-script-world), which states that about 40% of the world’s approximately 7,000 languages are endangered. Estimates and definitions vary.

## Contract evidence

- CONTRACTS PR #189 (ProposalFacet expiry), #190 (treasury approval observability), #191 (vesting beneficiary payout), and #192 (governor gas evidence) remain open and draft. Their latest hosted Foundry, Slither, and Aderyn checks fail; Halmos is skipped. No corrected deployment or contract write is evidenced.
- Read-only local Foundry follow-up on the exact PR heads passed three targeted PR #190 treasury signer/multisig tests and one PR #191 beneficiary-credit/supply-conservation regression. The detailed commands and results are in `output/apla-contract-pr-local-checks-2026-12-19.json`. These are source-level tests, not deployed acceptance.
- A paper or proposal packet is not a smart-contract deployment artifact. Updating this document cannot deploy it to the contract. Any contract change needs its own reviewed source, passing required checks, approved upgrade procedure, and transaction/deployment evidence.

## Remaining owner inputs before distribution or deployment

1. Provide the readable PPTX/source materials and approve the fee waterfall, tokenomics, collaborator limit, and royalty ranges.
2. Provide Drive update scope/authorization and approved product/contact links.
3. Complete required legal/compliance and community/consent review.
4. Clear hosted contract checks and provide the approved APLA packet and contract upgrade/release approval.
5. Provide approved RPC configuration, correct token configuration, funded test actors and allowances for the two previously authorized Base Sepolia workflows.
6. Provide deployed API revision, owner-scoped test identities, migration/grants attestation, rollback target, and security-advisory disposition for privacy rollout.

The current API release acceptance remains 4/14 (28.6%); durable method receipts remain 143/260. The focused documentation revision does not advance those acceptance counts.
