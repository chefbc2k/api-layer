# API-only automation completion plan

The user's scope clarification supersedes the earlier cross-repository completion plan: **only `/Users/chef/Public/api-layer` and its own contract/API integration may have active automation**. No Paperclip/MOLTSTUDIOS/robotics/project execution or consuming frontend implementation is authorized. F01 is excluded scope, not completed; preserve the original C01–C20 backend denominator.

## Applied state

- **Current Codex automation inventory rechecked December 18, 2026:** 3 active and 34 paused across 37 automations. The 3 active API jobs are `api-assurance-production-indexer-write-coverage`, `api-assurance-economic-invariants`, and `contracts-api`; each still owns open API-04/API-05, API-06, or API-08/rollout work.
- **13 of the 16 API-scoped jobs are paused.** This includes completed/consolidated owners (API-01, API-02, DELIVERY-01, TEST-01) and dependency/external-waiting owners (API-07, C19/C20). There is no completed job among the 3 active jobs to pause at this snapshot.
- The other 21 Codex automations are paused. The prior Paperclip stop receipt remains historical; no Paperclip work is part of this API release.
- No further automation creation or non-API resumption is authorized by this plan. Resume a paused API owner only when its recorded dependency changes.

## API jobs that can stop

| Job | State / reason |
| --- | --- |
| ABI Gap Report | Paused: report-generator buildout complete |
| Report-Driven Gap Completion | Paused: static queue has zero non-ready items |
| Office Gap Checker | Paused: repeats the same completed static queue |
| Office Gap Builder | Paused: no static batch remains |
| Event Indexer Proof | Paused: duplicate backlog handed to exact-method owner |
| Write Invariants | Paused: completed buildout revalidated on default source; pinned generation, 7 invariant tests and 260/260 invariant gate passed |
| Actor Negative Paths | Paused: completed buildout revalidated; 1,034 actor checks and current full gates passed |
| Red Team Harness | Paused: tooling buildout already delivered; remaining guarded real-fork release validation is consolidated into the proof owner, not declared complete |
| Local Fork Automation | Paused: runner already exists; remaining full-runner release acceptance is consolidated into the proof owner, not declared complete |

Current verification is actual GitHub [API quality run 43797771150](https://github.com/chefbc2k/api-layer/actions/runs/43797771150) for delivered default source `3e75b84765bb541ddda159151f6cdecd913cca14`. It completed successfully with pinned canonical generation, TypeScript, lint, build, PostgreSQL/native-USDC fork, 2,785 regression tests, measured coverage, surface checks, 1,034 actor checks, 277 red-team checks and 272 active indexer checks. Skipped live/fork cases are not new acceptance. CI's deterministic red-team/native-funding proofs do not claim the outstanding full protocol fork-runner or every exact-method receipt proof.

## Three currently active jobs

| Job | Owned API scope | Stopping point |
| --- | --- | --- |
| Production Indexer Write Coverage | API-04/API-05; API-03 is already accepted | Merge CONTRACTS PR #189 with its guarded ProposalFacet replacement script/runbook, restore GitHub billing, run hosted checks, deploy, rerun API-04, and continue exact-method proof. Local regression passes; hosted contract validation is blocked by GitHub payment/spending-limit enforcement. Latest cumulative artifact after run 5 has 140/260 local durable method proofs; default is 109/260, leaving 120 local keys without local proof and 151 local proofs not delivered to default. Run 5 added 43 receipts across 34 method keys but no new unique key. The full aggregate failed with five gaps, including the USDC-to-USPK staking mismatch and two safe-read HTTP 500s. CONTRACTS PR #190 now has a local-tested guard that keeps USDC treasury liabilities when the actual StakingStorage reward token differs; its hosted jobs failed before executing any steps and deployment remains open. |
| Economic Invariants | API-06 | Finish deployed treasury role/approval observability and vesting beneficiary-credit proof. Candidate contract PR #190 has a dedicated PaymentFacet replacement/rollback script, generated selector manifest, and 10 focused Foundry tests passing locally. PR #191 has the local beneficiary-credit regression. Hosted checks cannot start because GitHub reports account payment failure or an insufficient spending limit; deployed role/payout evidence is absent. |
| API release completion coordinator | API-08, PRIV-ROLLOUT, COORD-01 | Close only after API release, owner-scoped privacy rollout, security/deployment and coordination criteria have verified evidence. |

Base Sepolia Promotion and Coinbase backend completion are paused while their API-04 or external prerequisites are unresolved; they are not among the active jobs. DELIVERY-01 and TEST-01 are accepted and their owner automations are paused.


## Ledger and stop rules

`ops/automations/finite-completion-ledger.json` contains **14 API acceptance items**. Current snapshot (December 18, 2026): API-01/API-02/API-03 and TEST-01 are accepted (4/14 top-level items, 28.6%). DELIVERY-01 remains in progress after PRs #75 and #76 passed exact-head and post-merge CI; three retained uncommitted payloads remain unavailable. API-04/API-05/API-06/API-08 and external/dependency items remain open. Write invariant inventory (260/260), durable method receipts (143/260), and code coverage are distinct measures. The 24 removed PC/frontend items remain preserved under `excludedItems` with `excluded_scope`; exclusions are not earned completion and are not prerequisites. Do not average heterogeneous ticket/method/unit counts into a production-readiness percentage.

Read the latest actual default branch and owning instructions before edits, preserve unrelated worktrees, use pinned dependencies and explicit deployment selection, and update only owned ledger fields from current source. Source and commits belong to this repo and its isolated worktrees. Never blindly replace concurrent JSON owner updates. Validate meaningful affected tests and all required gates; unavailable integrations remain blockers. Safely deliver scoped changes to the actual default `master`, verify remote refs and real CI, and retain exact proof/source/command/result/commit evidence.

When all owned acceptance and delivery pass, pause the automation through the automation tool with reason complete. If every residual item needs external action and no independent API implementation remains, keep items open as blocked_external, record exact prerequisite/owner/action once, and pause waiting_external. For dependency-only waiting, pause waiting_dependency; the API coordinator may resume the same unfinished API owner when prerequisite evidence changes. A failed scheduler pause must be reported, not described as a successful stop. Do not repeatedly commit unchanged blocker checkpoints.

The backend can require approved provider/domain/webhook configuration, test funds or reviewed runtime/deployment settings. Prepare concrete reviewable rollout, verification and rollback artifacts; do not invent acceptance, perform production schema changes, enable real-value operations or publish/deploy outside actual authorization. Migration 0008 is already recorded applied in `output/database-migration-2026-11-08.json`; production runtime privacy verification remains distinct and must not blindly reapply the schema.

`ops/automations/finite-completion-configuration.json` exports current API scheduler settings plus the paused non-API inventory. Editing this snapshot does not apply scheduler changes; use the automation tool. `output/api-only-automation-review-2026-11-15.json` records the applied scope/pause receipt. The earlier audit and configuration verification are historical snapshots; this plan supersedes their broader scheduling scope.

November 16 Coinbase-owner receipt: source `9daadaf` passed every required local and exact-source GitHub gate (run 43883645807), then default delivery was verified and scheduler PAUSED waiting_external with schedule/preferences retained. Two backend items stay blocked_external, not completed. The aggregate seven-active/nine-paused counts above are the November 15 snapshot; this owner transition does not audit or alter other scheduler states. No non-API or terminal completed job was resumed. See `output/coinbase-usdc/2026-11-16-am-pause-receipt.json`.
