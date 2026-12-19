# USpeaks Lite Paper
## Decentralized Voice Asset Platform

**Version:** 1.2 review draft
**Date:** December 19, 2026
**Network:** Base (Ethereum L2)
**Token:** USPK

**Review status:** Internal APLA review draft only. It is not owner-approved, legally reviewed, approved for distribution, or a deployment specification. The current release evidence does not verify every contract/API capability or setting described below. Token allocations, payout and fee splits, staking/buyback percentages, APY, LBP parameters, revenue projections, security controls, and automation features are design assumptions until reconciled with the approved model and verified against a current deployment. Before external distribution, obtain the readable source deck, owner approval of the fee waterfall and tokenomics, current deployment evidence, approved product/contact links, and the required legal/compliance review. This document does not establish that a feature is live, fully tested, audited, or producing expected returns.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Problem Statement](#2-problem-statement)
3. [Solution Overview](#3-solution-overview)
4. [Platform Mechanics](#4-platform-mechanics)
5. [Token Economics](#5-token-economics)
6. [Governance](#6-governance)
7. [Technical Foundation](#7-technical-foundation)
8. [Use Cases](#8-use-cases)
9. [Visualizations](#9-visualizations)
10. [Conclusion](#10-conclusion)
11. [Risks & Disclaimers](#11-risks-disclaimers)
12. [For More Information](#12-for-more-information)

---

## 1. Executive Summary

### A Decentralized Voice Asset Platform

USpeaks is a proposed voice asset platform for creator ownership, cultural preservation, and digital voice licensing. This paper presents a product and contract design that includes voice assets, vesting, governance, and cultural metadata. It does not show that the described capabilities are deployed, independently audited, or available to users.

**Mission:** Develop tools intended to give voice asset owners more control over licensing and to support sustainable creator opportunities and language preservation. Outcomes depend on implementation, adoption, consent, and community governance.

### Core Value Proposition

USpeaks addresses three critical challenges in the voice economy:

1. **Cultural Preservation**: Economic incentives for preserving endangered languages and oral traditions
2. **Innovative Parameters**: Data-driven reputation system (Echo Score V3) replacing subjective valuation
3. **Voice Monetization**: A design target for creator ownership and revenue distribution; the 91.5% payout figure is subject to approved fee rules and deployed transaction evidence

### Platform Highlights

- **Creator Payout Target**: 91.5% in the design model; current deployed settings require verification
- **Platform Fee Target**: 8.5%, subject to approved contract configuration
- **Staking Allocation Target**: 30% of platform fees, subject to reward-token compatibility and deployed configuration
- **Buyback & Burn Design**: 20–40% of platform fees, conditional on approved revenue thresholds and deployment
- **Dataset Licensing**: Separate ERC721 license tokens are part of the design; deployed availability requires verification
- **Proposed LBP**: An illustrative configuration intended to support price discovery; market outcomes are not guaranteed

### Key Metrics

The figures below are planning assumptions and targets, not verified live settings, commitments, or forecasts. The model, owner approval, source data, and calculation basis are not attached; remove these values from external materials until they are reconciled.

- **Token Supply**: 42,000,000 USPK
- **Base FDV Target**: $21,000,000 (illustrative valuation assumption; calculation and token supply inputs require owner approval)
- **Base Price Target**: $0.50 per USPK (modeled assumption, not a forecast or guaranteed price)
- **LBP Allocation**: 2,500,000 USPK (~6% of supply)
- **LBP Target Raise**: $600,000 USDC (modeled assumption; no raise is guaranteed)
- **Platform Fee**: 8.5% target (the described internal split is unreconciled)
- **Creator Payout**: 91.5% of sale price
- **TGE Unlock**: 3.52% of total supply in the current model; the comparison to the original plan requires a cited, approved baseline

### Launch Strategy

USpeaks proposes a **Liquidity Bootstrapping Pool (LBP)** to support price discovery. The three-day configuration below (2.5M USPK / 250k USDC seed) is illustrative. Actual price, proceeds, distribution, and resistance to front-running depend on final configuration, liquidity, and participant behavior; none is guaranteed.

---

## 2. Problem Statement

### Voice Market Inefficiencies

Creators and researchers face varying licensing, compensation, and access practices across voice and media platforms. The examples below should be supported with dated sources and should not be read as universal market facts.

#### Fragmented Ownership Models

- Voice-asset licensing and ownership practices vary; avoid claiming that no standard exists without a documented market review
- Platform fees and creator revenue shares vary by service and contract; cite dated, named comparators before making a percentage claim
- Royalty reporting and transparency vary by platform and contract
- Voice cloning and unauthorized use create consent and attribution risks; the protections offered by any particular service require separate evidence
- Licensing practices may differ across services and use cases

#### Cultural Preservation Crisis

- UNESCO reports that roughly 40% of the world’s approximately 7,000 languages are endangered; estimates and definitions vary. [UNESCO](https://www.unesco.org/en/articles/unesco-supports-launch-mooc-initiation-dongba-script-last-living-pictographic-script-world)
- Oral traditions can be at risk when intergenerational transmission weakens; use community-led evidence for any specific example
- Economic incentives for language documentation vary and should not replace speakers’ rights or community-led priorities
- Access to voice datasets, consent, licensing, and representation vary by dataset and use case
- Digital preservation may complement community-led preservation, but cannot by itself ensure continuity or cultural benefit

#### Current Market Gaps

- **Voice asset standards**: General-purpose NFT standards may not cover every voice-specific licensing or consent need; cite a current standards review before making a comparative claim
- **Vesting mechanisms**: Availability varies; do not imply creators universally lack vesting or recurring-income options
- **Dataset bundling**: Existing options and limitations require a dated market review before describing a gap
- **Cultural impact measurement**: No single score can objectively value cultural preservation; any proposed measures require community review
- **Governance**: Platform governance varies; cite specific examples before comparing transparency or decentralization

#### Creator Economy Challenges

- **Revenue share**: Platform fees vary; quantify only with dated examples and defined fee bases
- **Monetization options**: Available revenue paths vary by creator, platform, rights, and market
- **Long-term income**: A one-time sale may not provide recurring income; outcomes depend on licensing terms and future demand
- **Control and rights**: Rights depend on the license, governing law, platform terms, and any applicable contract
- **Collaborative revenue sharing**: Contributor splits require clear rights, accounting, and enforceable agreements

### The Opportunity

Blockchain, digital asset standards, and voice technology may support new licensing and preservation models. A USpeaks implementation would need to demonstrate that it:

- operates with informed consent and community governance
- gives creators clear, enforceable license choices
- accounts for compensation and fees accurately
- explains how reputation scores are calculated and challenged
- applies documented sourcing, privacy, and access controls to research data

---

## 3. Solution Overview

The proposed USpeaks design groups its intended work into three areas: cultural preservation, reputation metrics, and creator monetization. These are goals, not verified outcomes.

### Pillar 1: Cultural Preservation

**Goal**: Incentivize the preservation of linguistic diversity and support underrepresented cultures through economic mechanisms.

**Proposed design**:

- **Geolinguistic Pools**: A proposed pool design; eligibility, consent, funding, governance, and payout criteria are not verified
- **Cultural Metadata**: Proposed fields for language, dialect, and region; collection requires consent, community input, privacy controls, and correction procedures
- **Preservation Incentives**: A proposed rewards model based on contribution criteria; no deployed pool, funding, or cultural impact is verified
- **Evidence System**: A proposed validation process; authenticity, community consent, and appeal procedures require definition
- **Echo Score Integration**: A proposed scoring input; no link to monetization or deployed scoring result is verified

**Intended outcome:** If implemented with community consent, sound data governance, and sustainable funding, these tools could support documentation and research. They do not by themselves ensure preservation or cultural benefit.

### Pillar 2: Innovative Parameters (Echo Score V3)

**Goal:** Explore measurable indicators related to voice assets and platform participation. Any score is a model output, not an objective measure of cultural or artistic value.

**Proposed design**:

- **Data-Driven Metrics**: A proposed calculation using selected data inputs; it does not remove subjective choices about data, weighting, and interpretation
- **Five-Dimensional Scoring**:
  - **Voice Quality (15%)**: Proposed input category; metric definitions, weights, validation, and appeal procedures require specification
  - **Community Engagement (30%)**: Proposed input category; data quality, manipulation controls, and privacy need review
  - **Governance Engagement (20%)**: Proposed input category; weighting and fairness require review
  - **Dataset Contribution (20%)**: Proposed input category; consent, rights, and quality criteria require review
  - **Marketplace Outcomes (15%)**: Proposed input category; score effects and data sources require review
- **Cumulative Reputation System**: A proposed scoring approach; no current score calculation or deployed result is verified
- **Trust & Transparency**: Formula publication and any on-chain commitments require implementation and deployment evidence; no automated oracle is verified here
- **Evidence-Based**: Cryptographic evidence is a proposed feature; sources, verification rules, and correction rights require specification

**Intended outcome:** A documented scoring model could make selected inputs easier to inspect. Its validity, fairness, data quality, and effect on creators require evaluation before it is described as objective or merit-based.

### Pillar 3: Voice Monetization

**Goal:** Explore voice-asset records, licensing, and revenue-sharing designs. Technical controls cannot guarantee complete control over a person’s voice or prevent misuse outside the platform.

**Proposed design**:

- **Voice Asset Records**: The design proposes ERC721 records and voice hashes; an NFT does not itself grant copyright, consent, publicity, or other legal rights
- **91.5% Creator Payout**: Proposed payout target; the fee waterfall is not yet reconciled or verified on the current deployment
- **Proposed revenue paths**:
  - Direct asset sales
  - Commercial, research, or educational licensing
  - Dataset bundling (the stated 1,000-asset limit needs verification)
  - Platform gifts (the 5% amount and claim/vesting rules are unapproved model assumptions)
- **Royalty Design**: The paper proposes 2.5–10% configurable royalties; deployed ranges, enforcement, and payment behavior require verification
- **Collaborative Revenue Sharing**: The paper proposes collaborator splits; limits and deployed behavior require verification
- **Legacy Planning**: The design proposes beneficiary, guardian, and timelock controls; current rules and legal effect require verification

**Intended outcome:** The proposed mechanisms may support creator compensation if implemented, adopted, and operated as specified. Fairness and sustainable income are not established by this design document.

### Integrated Value Creation

The design hypothesis is that these areas could reinforce one another. The platform has not established that preservation activity raises a score, that scores unlock benefits, or that revenue funds preservation.

The design hypothesis is that preservation activity, reputation measures, and licensing could reinforce one another. Whether this produces a sustainable ecosystem or benefits creators and communities remains to be demonstrated.

---

## 4. Platform Mechanics

*The mechanics below describe the proposed product and contract design. They do not confirm that a route, contract, role, fee, or operational control is live on the current deployment.*

### Voice Asset Lifecycle

The proposed platform design covers a voice asset lifecycle from registration through monetization, licensing, and legacy transfer. Availability of each step must be confirmed against the current deployed contracts and API.

#### Registration & Metadata

1. **Voice Registration**: Creator submits voice recording → `VoiceAssetFacet` mints ERC721 NFT with unique voice hash
2. **Metadata Assignment**: `VoiceMetadataFacet` stores rich classification:
   - Acoustic features (pitch, tone, cadence)
   - Linguistic attributes (language, dialect, region)
   - Cultural context (heritage, tradition, community)
   - Quality metrics (sample rate, clarity, duration)
3. **Security Setup**: The design assigns the following intended capabilities to `WhisperBlockFacet`; deployment and operational evidence must be confirmed:
   - Voice fingerprinting (spectral analysis, pitch patterns)
   - 256-bit encryption with automatic key rotation (90 days)
   - Time-limited access controls (up to 365 days)
   - Audit trails for all access

#### Rights & Licensing

4. **Rights Configuration**: The design assigns the following intended capabilities to `RightsFacet`; deployed limits and behavior must be confirmed:
   - Up to 10 collaborators per asset
   - Revenue sharing with basis point precision
   - Up to 50 different usage rights per user
   - Configurable expiration controls
5. **License Creation**: The design describes the following intended `VoiceLicenseFacet` capabilities; deployed availability must be confirmed:
   - Predefined templates (commercial, research, educational)
   - Custom license terms
   - Pricing structures
   - Usage tracking
6. **Dataset Licensing**: The proposed `VoiceDatasetLicense` design includes:
   - Separate ERC721 license tokens for datasets
   - Mint licenses specifically for dataset access
   - License metadata: datasetId, expiration, terms hash
   - EIP-2981 royalty support
   - Valid license checking per dataset

#### Marketplace & Trading

7. **Listing**: The proposed marketplace flow would create fixed-price listings, subject to deployed route and contract verification:
   - Asset placed in escrow via `EscrowFacet`
   - State management (Listed, InDispute, Reserved)
   - Batch operations support
8. **Purchase**: The proposed purchase flow would transfer the asset and request payment distribution; current behavior requires end-to-end verification
9. **Payment Distribution**: The economic model proposes a 91.5% creator payout target and an 8.5% platform fee target. The fee components and any staking/buyback deductions are not verified deployed settings and do not yet form a reconciled allocation waterfall; see the illustrative example below.
10. **Transfer**: The design expects an ownership update and escrow release; deployed behavior and failure handling require verification

### Payment Distribution Flow

**Illustrative example only; not a deployed payout quote**

A $100 sale with an 8.5% fee target would leave $91.50 for the creator and $8.50 as the total platform fee before any internal allocation. The internal uses of that $8.50 are not shown as a reconciled waterfall here: the treasury/development/gifts targets already total 8.5% of the sale, while staking and buyback are also described as shares of the platform fee. Those figures may overlap or exceed the available fee pool. The contract and treasury owners must approve one consistent allocation model and verify it on the deployed contracts before this example is used externally.

**Unreconciled component illustration (not additive):**

```
Total Sale: $100.00 USDC (illustrative)
├── Creator payout target: $91.50 (91.5%)
└── Total platform fee target: $8.50 (8.5%)
    └── Internal allocation: not specified here; requires owner-approved reconciliation
```

### Dataset Creation & Bundling

**Proposed capabilities (deployment not verified)**:
- Bundle up to 1,000 voice assets into cohesive datasets
- Unified licensing terms across all bundled assets
- Category system: Research, commercial, educational, custom
- Quality metrics: Audio quality ratings, duration tracking, language identification
- Access control: Public, private, or restricted access levels
- Automatic royalty distribution to all dataset contributors
- **Dataset Licensing**: Separate ERC721 license tokens for dataset access control

**Use Cases**:
- AI training datasets for voice synthesis
- Linguistic research collections
- Cultural preservation archives
- Commercial voice libraries

### Key Platform Numbers

The following are unapproved design values. They are not current contract settings or a reconciled financial model. The owner must approve one fee waterfall before any payout or return example is published.

- **Platform Fee**: 8.5% maximum (structured split)
- **Creator Payout**: 91.5% of sale price
- **Staking Allocation**: 30% of total platform fees (20-40% configurable)
- **Buyback Allocation**: 20-40% of total platform fees (revenue-activated)
- **Platform Gifts**: 5% of sale price (tracked, manual claim)
- **Up to 1,000 usage refs** per license
- **Collaborator limit**: unresolved; this draft lists both 10 and 20 in different sections. Confirm the approved and deployed limit before publication
- **1,000 assets** per dataset
- **Royalty range**: unresolved; this draft lists 2.5–10% and 1–50%. Confirm whether these describe different royalty types and specify each scope before publication

---

## 5. Token Economics

*Token allocations, APY, staking and buyback flows, revenue examples, and launch parameters in this section are modeled targets. They require approved tokenomics and current deployment evidence before external use.*

### Token Basics

The following values are stated in the current local design draft and must be checked against the approved token model and deployed token before publication.

- **Symbol**: USPK
- **Total Supply**: 42,000,000
- **Decimals**: 10
- **Network**: Base (Ethereum L2)
- **Standard**: ERC20 compliant

### Distribution Allocations

**Unverified model inputs — owner reconciliation required before APLA use.**

**Community/Ecosystem (59%)**:
- Treasury: 16% (6.72M USPK)
- Staking: 15% (6.3M USPK)
- Public: 14% (5.88M USPK)
- DEX: 7% (2.94M USPK)
- Growth: 7% (2.94M USPK)

**Insiders (41%)**:
- Private Sale: 12% (5.04M USPK)
- Union: 2% (840k USPK)
- Founder: 12% (5.04M USPK)
- Exec/Board/Senior: 7.75% (3.255M USPK)
- DevFund: 0.25% (105k USPK)
- CEX: 7% (2.94M USPK)

### Vesting Schedules

| Category | Allocation | Cliff | Duration | TGE Unlock | Revocable | Notes |
|---|---|---|---|---|---|---|
| **Founder** | 12% (5.04M) | 6 months | 20 years | 0.1% | No | Max unlock 65% |
| **Board** | 2% (840k) | 18 months | 36 months | 0% | Yes | — |
| **Executive** | 3% (1.26M) | 20 months | 36 months | 0% | Yes | — |
| **Senior** | 2.75% (1.155M) | 26 months | 36 months | 0% | Yes | — |
| **Private Sale** | 12% (5.04M) | 0 months | 48 months (linear) | 0.01% | Yes | — |
| **Public Sale** | 14% (5.88M) | 0 months | 64 months (linear) | **15%** | Yes | Reduced from 50% |
| **CEX Market Makers** | 7% (2.94M) | 0 months | 64 months (linear) | **20%** | Yes | Reduced from 53% |
| **DEX** | 7% (2.94M) | 0 months | 64 months | 0% | Yes | — |
| **Growth** | 7% (2.94M) | 0 months | 48 months | 0.01% | Yes | — |
| **Treasury** | 16% (6.72M) | 0 months | 52 months | 0.01% | Yes | — |
| **Union** | 2% (840k) | 0 months | 64 months | 0.01% | Yes | — |
| **Staking** | 15% (6.3M) | 0 months | 12 months | 0.01% | Yes | Per-schedule duration |
| **DevFund** | 0.25% (105k) | 0 months | 5 years | 0% | Yes | — |

**Modeled TGE unlock:** approximately 1.48M tokens (3.52% of the stated supply), assuming the listed percentages apply to each category allocation. Confirm the calculation, unlock basis, and prior-plan comparison against the approved token model before publication.

This modeled reduction is intended to lower immediate unlocks. Its effects on market stability and distribution fairness are not established.

### Proposed Token Utility

The utility, parameters, and availability below are modeled proposals. Confirm them against owner-approved tokenomics and current deployed contracts before external distribution.

#### 1. Governance

- **Token-Weighted Voting**: Base token balance determines voting power
- **Role Multipliers**:
  - Founder: 3.0x
  - Board Member: 2.0x
  - Executive: 1.5x
  - Standard: 1.0x
- **Time-Weighted Bonuses**: Long-term holders receive additional voting power
- **Delegation**: Delegate voting power to trusted representatives
- **Proposal Types**: Standard, Emergency, Role Change, System Upgrade, Parameter Change

#### 2. Staking Rewards

**Tiered APY Model**:
- Progressive decay based on stake amount
- APY ranges from 15% (lower tiers) down to 5% (higher tiers)
- Minimum stake duration required
- Withdrawal cooldown period
- Echo Score requirements for Sybil resistance

**Reward Pool Funding (design targets)**:
- Target allocation: 30% of platform fees, with a proposed 20–40% range; automatic allocation and deployed configuration are not verified
- Continuous funding from marketplace activity is a target, not an observed result
- Sustainable reward levels depend on approved rules, reward-token compatibility, revenue, and actual funding

**Staking Allocation**: 15% of total supply (6.3M USPK) with individual vesting schedules of 12 months and overall emission targeting a 3-5 year distribution curve

**Illustration only:** If monthly eligible sales were $75,000 and the approved total fee were 8.5%, the gross fee would be $6,375. A 30% share of that fee would be $1,912.50 before considering any other allocation. This calculation is not a funding forecast: the fee waterfall is unresolved, reward-token compatibility and funding are unverified, and the example must not be represented as an available reward.

#### 3. Buyback & Burn

**Proposed mechanism (not verified as active):**
- **20-40% of platform fees** allocated to buyback mechanism
- Requires consecutive months meeting minimum revenue target
- Accumulates USDC in `buybackAccumulatorUsdc`
- Quarterly execution cadence
- Purchased USPK tokens permanently burned

**Deflationary Pressure**:
- Year 1: ~0.5M tokens burned (if revenue targets met)
- Year 3: ~2.5M tokens burned
- Year 5: ~5.0M tokens burned
- A buyback and burn could reduce token supply if approved, funded, and executed; it does not guarantee scarcity value or price appreciation

**Activation Requirements**:
- Minimum monthly revenue threshold (configurable)
- Consecutive months meeting target (configurable)
- Governance-controlled parameters

**Illustration only:** If monthly eligible sales were $75,000, the total fee were 8.5%, and an approved allocation directed 30% of that fee to buyback, the modeled amount would be $1,912.50 per month before execution costs and conditions. No such allocation, accumulation, buy pressure, or burn is verified; the fee model and deployed configuration require approval and evidence.

#### 4. Proposed Platform Fee Participation

The model proposes these possible mechanisms; actual holder benefits are not established:
- Staking rewards (30% of platform fees)
- Buyback-driven scarcity (20-40% of platform fees)
- Governance control over fee parameters
- Value accrual as platform grows

### Economic Mechanisms

#### Staking Rewards Flow

- **Proposed initial funding**: 6.3M USPK from the model allocation (15% of stated supply); availability and transfer are unverified
- **Proposed ongoing funding**: a share of platform fees; rate, conversion route, reward token, and execution are unapproved and unverified
- **Modeled annual emission**: ~2M USPK in early years (+4.7% relative to the stated supply); the model and deployed schedule require verification
- **Emission Curve**: 3-5 year distribution
- **Net Effect**: Inflationary in early years, transitions as buyback activates

#### Buyback & Burn Flow

- **Proposed accumulation**: 20–40% of a fee pool; no allocation or accumulated balance is verified
- **Activation**: Requires consecutive months meeting revenue target
- **Proposed execution**: a quarterly DEX purchase and burn, conditional on approved rules, funding, liquidity, and successful execution
- **Modeled annual burn**: ~0.5M tokens in Year 1, conditional on the unverified assumptions and revenue targets
- **Net Effect**: Deflationary pressure increases as revenue grows

#### Net Token Flow

**Early Years (Year 1-2)**:
- Staking emissions: +2M USPK/year
- Buyback burns: -0.5M USPK/year
- **Net: +1.5M USPK/year (inflationary)**

**Mature Years (Year 3-5)**:
- Staking emissions: Decreasing
- Buyback burns: -2.5M USPK/year
- **Net: Deflationary (as revenue grows)**

**Long-Term (Year 5+)**:
- Staking emissions: Minimal (allocation exhausted)
- Buyback burns: -5M+ USPK/year
- **Net: Strongly deflationary**

### LBP Launch Details

**Configuration**:
- **Allocation**: 2,500,000 USPK (~6% of supply)
- **Quote Asset**: 250,000 USDC seed
- **Duration**: 3 days (72 hours)
- **Weights**: Start 96:4 (USPK:USDC) → End 50:50
- **Price Target**: $0.50 base case
- **Expected Raise**: $600k net USDC (Base Case)
- **Post-LBP Float**: ~5.8% circulating supply

**Illustrative price curve (simulation inputs and outputs not supplied):**
- **Hour 0**: $2.40 (proposed starting price)
- **Hour 20**: ~$0.50 (modeled target)
- **Hour 72**: $0.10 (modeled endpoint, not a guaranteed floor)

Do not publish these figures as expected prices without the model, assumptions, liquidity, and owner approval.

**Outcomes**:
- **Bear Case**: $200k raise, ~$0.23 end price
- **Base Case**: $600k raise, ~$0.55 end price (target)
- **Bull Case**: $1.2M raise, ~$1.10 end price

### Revenue Model

**Unresolved fee accounting:** the stated 1% treasury, 2.5% development, and 5% gifts components already equal the full 8.5% fee. The additional staking and buyback allocations are also described as shares of that same pool. They cannot all be treated as additive allocations. Obtain a single owner-approved waterfall and reconcile it to the deployed payment and treasury rules before using this section externally.

**Platform Fee Structure**:
- **Total Platform Fee**: 8.5% maximum
- **Fee Components** (each applied to total sale price):
  - DAO/Union Treasury: 1% of sale
  - Development Fund: 2.5% of sale
  - Platform Gifts: 5% of sale (tracked, manual claim)
  - Platform Operations: remainder of 8.5%

**Secondary Allocations** (drawn from the combined 8.5% platform fee total):
- **Staking Rewards**: 30% of total platform fees (20-40% configurable)
- **Buyback & Burn**: 20-40% of total platform fees (revenue-activated)

**Unverified projection inputs (source model not attached):**
- **Monthly Revenue**: $75,000 (the meaning of “revenue” must be defined as gross sales, total fee, or net protocol income before use)
- **Treasury Start**: $3,000,000 (60+ month runway)
- **Monthly OpEx**: $50,000

**Revenue Projections (remove from external materials until the owner-approved model and assumptions are attached):**
- **Base Case**: $75k/month = $900k/year platform fees
- **Growth Case**: $375k/month = $4.5M/year platform fees
- **Staking Funding**: $270k/year (Base) to $1.35M/year (Growth)
- **Buyback Funding**: $180k-$360k/year (Base) to $900k-$1.8M/year (Growth)

---

## 6. Governance

*This section describes intended governance rules. Current contract behavior, role grants, voting parameters, timelock enforcement, and deployed proposal behavior remain subject to release verification.*

### DAO Structure

The proposed governance design describes token-weighted voting, role-based multipliers, and proposal management. The active rules, role grants, and deployed proposal behavior require verification before they are presented as available capabilities.

### Governance Architecture

**Proposed components** (deployed behavior must be verified):
- **Proposal System**: Create, vote, and execute on-chain proposals
- **Voting Power Calculation**: Base token balance × role multiplier × time-weight bonuses × lock duration
- **Delegation**: Delegate voting power to trusted representatives with full tracking
- **Timelock Security**: Enforced delays between approval and execution
- **Checkpointing**: Historical voting power snapshots for fair voting

### Access Control

**Role assignment design (not deployed-role evidence):**
- The source design describes explicit role checks for selected revenue-critical functions
- Confirm exact role-admin paths, current grants, emergency powers, and deployed implementation before claiming that founder or owner privileges are restricted

**Role Types**:
- **FOUNDER_ROLE**: System initialization, highest permissions (but not for revenue-critical functions)
- **BOARD_MEMBER_ROLE**: Strategic governance, elevated voting power
- **EXECUTOR_ROLE**: Proposal execution, administrative functions
- **PLATFORM_ADMIN_ROLE**: Platform configuration and management
- **GOVERNANCE_ROLE**: Proposal creation and voting
- **FEE_MANAGER_ROLE**: Fee configuration (explicit assignment required)
- **TREASURY_ROLE**: Treasury management (explicit assignment required)

### Voting Power

The following are proposed parameters; deployed values and role assignments are not established by this paper.

**Role Multipliers**:
- **Founder**: 3.0x voting power
- **Board Member**: 2.0x voting power
- **Executive**: 1.5x voting power
- **Standard**: 1.0x base voting power

**Additional Factors**:
- **Time-Weighted**: Long-term holders receive bonuses
- **Lock Duration**: Staking lock periods increase voting power
- **Compound Bonuses**: Multiple factors compound for committed holders

### Proposal Types

The proposal types and timings below describe design intent. Confirm current deployed behavior and governance approvals before presenting them as available.

1. **STANDARD**: Regular governance proposals
   - Typical voting period: 7 days
   - Quorum: Configurable per proposal type
   - Timelock: Standard delay

2. **EMERGENCY**: Fast-track critical decisions
   - Shorter voting period
   - Higher quorum requirements
   - Reduced timelock (but still enforced)

3. **ROLE_CHANGE**: Modify role assignments
   - Requires explicit approval
   - Timelock enforced for security

4. **SYSTEM_UPGRADE**: Protocol upgrades via Diamond cuts
   - Extended review period
   - Technical validation required
   - Timelock for security

5. **PARAMETER_CHANGE**: Adjust system parameters
   - Fee structure changes
   - Threshold adjustments
   - Economic parameter modifications

### Proposal Lifecycle

1. **Creation**: Requires proposal threshold (minimum token balance)
2. **Voting Period**: Configurable duration per proposal type (typically 7 days)
3. **Quorum Check**: Minimum participation required (varies by proposal type)
4. **Timelock Queue**: Proposed security delay between approval and execution; timing and enforcement must be verified
5. **Execution**: Proposed automated or manual execution after any configured timelock expires

### Advanced Features

- **Quadratic Voting**: Optional quadratic voting to reduce whale dominance
- **Time-Weighted Voting Power**: Bonuses for long-term token holders
- **Compound Bonuses**: Multiple factors (time, lock, role) compound
- **Custom Voting Curves**: Linear, exponential, logarithmic options
- **EIP-712 Signature-Based Delegation**: Gasless delegation via signatures
- **Quorum Requirements**: Per-proposal-type quorum thresholds
- **Execution Delays**: Timelock enforced for all governance actions

### Democratic Transition

The governance roadmap proposes a gradual transition from centralized control toward DAO governance:

- **Initial State**: Founder/owner has elevated permissions for system setup
- **Transition Path**: Roles can be gradually transferred to governance addresses
- **Mature State**: Full DAO control over all parameters and treasury
- **Voluntary Step-Down**: Founder can renounce roles and transfer ownership to DAO

This is a proposed operating model. Its security properties and decentralization depend on implemented controls, approved role grants, and deployed governance processes.

---

## 7. Technical Foundation

### Diamond Standard Architecture (EIP-2535)

The contract design uses the Diamond Standard (EIP-2535) for selector-based facet modularity and upgrades. This does not mean upgrades are unlimited or remove code-size and operational constraints; deployed facets, cut permissions, audit results, and rollback procedures require verification.

**Core Benefits**:
- **Modularity**: 25+ specialized facets for different functionality
- **Facet Modularity**: Functions can be split across facets; each deployed facet and upgrade remains subject to chain, compiler, and operational constraints
- **Upgradeability**: Individual facet upgrades without full redeployment
- **Shared Storage**: All facets share unified state via Diamond Storage pattern
- **Gas Efficiency**: Optimized storage patterns and function routing

### Core Systems

#### Voice System (11 facets)
- `VoiceAssetFacet`: ERC721 NFT management
- `VoiceMetadataFacet`: Rich metadata storage
- `VoiceLicenseFacet`: License creation and management
- `VoiceLicenseTemplateFacet`: Predefined license templates
- `VoiceDatasetFacet`: Dataset bundling (up to 1,000 assets)
- `DatasetLicenseTemplateFacet`: Dataset license templates
- `RightsFacet`: Granular permission controls
- `LegacyFacet`: Digital inheritance planning
- `WhisperBlockFacet`: Voice security and fingerprinting
- `AuditTrailFacet`: Intended audit logging; immutability and event coverage require deployed verification
- `VoiceBundleMarketplaceFacet`: Dataset marketplace *(planned — not yet deployed)*

#### Governance System (5+ facets)
- `GovernorFacet`: Core governance functions
- `ProposalFacet`: Proposal management
- `VotingPowerFacet`: Voting power calculation
- `DelegationFacet`: Vote delegation
- `TimelockFacet`: Execution delays

#### Token System (5 facets)
- `TokenSupplyFacet`: ERC20 core functionality
- `BurnThresholdFacet`: Burn mechanism
- `VestingFacet`: Role-based vesting
- `MilestoneVestingFacet`: Achievement-based vesting
- `TimewaveVestingFacet`: Block-validated vesting

#### Marketplace System (4 facets)
- `MarketplaceFacet`: Listing and purchasing
- `EscrowFacet`: Asset custody
- `PaymentFacet`: Revenue distribution, staking funding, buyback accumulation
- `DatasetLicenseFacet`: Dataset licensing

#### Staking System (1 facet)
- `StakingFacet`: Tiered APY staking with reward pool management

### Security Features

#### Proposed Voice Security Controls
The design discusses voice fingerprinting, encryption, time-limited access, key management, and audit logging. This paper does not verify the algorithms, key custody, rotation schedule, deployed access controls, audit completeness, or resistance to voice cloning. Do not describe these controls as active or independently audited without implementation and security evidence.

#### Access Control
- **Explicit Role Assignment**: No "God mode" - all revenue-critical functions require explicit role grants
- **Role-Based Permissions**: Hierarchical permission system with term limits
- **Multi-Signature Support**: Proposed control; deployed signer thresholds and enforcement must be verified
- **Emergency Override**: Founder can override in emergency situations (with timelock)

#### Proposed Emergency Controls
The design proposes pause and recovery states, asset restrictions, incident reporting, and circuit-breaker behavior. Current state transitions, authorized roles, trigger conditions, and recovery procedures require deployment-specific verification.

#### Proposed Transaction-Risk Mitigations
The design mentions commit-reveal flows, private transaction relays, and deadlines for selected operations. Coverage and effectiveness against MEV or stale execution are not established; do not call these protections unless tested on the relevant deployed routes.

### Network & Infrastructure

**Proposed Network**: Base (Ethereum L2). Transaction fees and confirmation times vary with network conditions. Base’s relationship to Ethereum does not establish application, oracle, bridge, or user-key security. Verify the supported network and current contract addresses before publication.

**Proposed storage**: IPFS is named in the design; current use, pinning, persistence, privacy, and metadata availability have not been verified.

**Proposed oracle services**: Price-feed integrations are a design possibility; deployed feeds, data sources, freshness checks, and failure handling have not been verified.

**Future Expansion**:
- L2 deployment (Arbitrum, Optimism)
- Cross-chain bridge integration
- Enhanced stablecoin support
- Fiat payment gateway integration

### Upgradeability

- **Diamond Cuts**: Enable protocol evolution without full redeployment
- **Community Governance**: Upgrade proposals require DAO approval
- **Timelock Delays**: Security delays for all upgrades
- **Backward Compatibility**: Maintained across upgrades

---

## 8. Use Cases

*The people, transactions, balances, outcomes, and market conditions in these scenarios are hypothetical examples, not actual users or measured platform results.*

### Creator Scenarios

#### Scenario 1: Voice Actor Monetization

**Sarah, hypothetical voice actor; all prices and outcomes below are modeled, not observed**

Sarah registers 10 voice samples on USpeaks, each with different character voices and accents. She lists commercial licenses at $500 each.

**Assumed example**:
- Ten hypothetical sales at $500 each would total $5,000 gross sales
- Under the unapproved 91.5% / 8.5% headline assumption, the modeled creator amount is $4,575 and total platform fee is $425.
- No internal fee allocation is shown: the proposed treasury, development, and gifts amounts already total $425, while staking and buyback are also described as draws from that same $425. The owner-approved waterfall is required before this example can be used as a payout representation.
- Timing, gift attribution, staking, and buyback behavior are not verified for the current deployment.
- A reputation score could incorporate marketplace activity if the proposed scoring system is implemented and its data, weighting, and appeal process are approved
- Staking availability and rewards depend on approved parameters, eligible tokens, and actual funding; no return is promised
- Gift allocation and claim terms are not modeled because the fee waterfall is unresolved

**Possible follow-on activity (not promised):**
- If an approved scoring feature is deployed, marketplace activity may be one of its inputs
- Staking returns are not assumed; rates, eligibility, reward asset, and funding remain unverified
- A proposed buyback would not guarantee token scarcity value or price appreciation
- Gift amounts and claim rules depend on the unresolved fee model and deployed contract behavior

#### Scenario 2: Endangered Language Preservation

**Dr. Chen, hypothetical linguistic researcher; all prices and outcomes below are modeled, not observed**

Dr. Chen records a hypothetical collection with the informed consent of participating speakers and creates a research dataset bundle. Do not characterize a specific language, dialect, speaker group, or endangerment status without community review and a reliable source.

**Results**:
- Dataset sells to university for $50,000
- Under the unapproved 91.5% payout assumption, the modeled creator amount is $45,750; payout timing and availability are unverified
- A cultural-preservation score component is proposed; criteria, consent, governance, and impact are not verified
- Long-term preservation, storage availability, and community consent require separate operational safeguards
- Future licensing revenue is possible only if later licenses are made and paid; it is not assumed in this example
- A license can set terms, but data access controls and compliance require technical, operational, and legal verification

**Possible outcomes, subject to consent and implementation:**
- Documentation may support language research but does not guarantee preservation
- Compensation depends on actual paid licenses and approved distribution rules
- Research access depends on license terms and operational controls
- Cultural benefit requires community-led evaluation

### Buyer Scenarios

#### Scenario 3: AI Training Dataset

**TechCorp, hypothetical AI company**

TechCorp needs diverse voice data for speech recognition training. They purchase a dataset bundle: 500 voices, 20 languages, commercial AI training license.

**Results**:
- Pays $25,000 via USDC
- Receives unified license for commercial AI training
- Any contributor distribution is a proposed capability and must be verified for this product path before being promised
- The design proposes an ERC721 dataset license; token ownership alone does not establish access enforcement or compliance
- License checks may support an access policy; they cannot by themselves ensure legal or contractual compliance

**Potential benefits if verified:**
- Documented consent and data provenance
- Enforceable license terms and access controls
- Compensation under approved and executed agreements
- Any recurring royalty depends on the deployed contract and actual use

#### Scenario 4: Commercial Voice Licensing

**MediaStudio, hypothetical production company**

MediaStudio needs celebrity voice for documentary narration. They purchase a 5-year commercial license for $10,000.

**Results**:
- Under the unapproved 91.5% payout assumption, the modeled creator amount would be $9,150; timing and availability are unverified
- Platform fee: $850 (8.5%)
- On-chain enforcement, if available for this license type, must be tested against the deployed contracts and off-chain use
- Usage tracking is proposed and must be verified for the relevant deployment and off-chain systems
- Ongoing payments are not assumed; they require an applicable royalty obligation, tracking, and actual paid use

### Investor Scenarios

#### Scenario 5: Token Holder Participation

**Alex, hypothetical token participant; this scenario is not an offer or return projection**

For illustration, assume Alex acquires 10,000 USPK at a hypothetical $0.50 per token and attempts to stake for 12 months. This does not describe an available offering or establish eligibility.

**Results**:
- Any staking return depends on approved rates, eligibility, reward-token funding, and actual contract behavior; no APY is promised
- No reward amount is estimated because the rate, eligibility, reward token, and funding are unverified
- Could participate in governance if eligible under the approved and deployed rules
- Delegation availability and voting-power calculations require deployment verification
- No token-price outcome is predicted or promised

**Possible participation:** Governance and staking would depend on approved terms, eligibility, and deployed functionality. No yield, influence, liquidity, price increase, or value accrual is promised.

#### Scenario 6: Long-Term Value Accrual

**Illustrative arithmetic only (not a forecast or budget)**

This scenario uses an assumed $375,000 monthly sales volume and an 8.5% fee solely to illustrate arithmetic. The allocation waterfall is unreconciled. Do not treat the figures below as a funding plan, forecast, or expected outcome.

**Modeled results**:
- Platform fees: $31,875/month (8.5% of $375k)
- Staking funding: $9,562/month (30% of total platform fees)
- Buyback funding: $6,375-$12,750/month (20-40% of total platform fees)
- Annual buyback: ~$76k-$153k/year
- Tokens burned: ~152k-306k USPK/year (at $0.50)
- **Net supply change:** not estimated here; it depends on approved allocation rules, executed burns, emissions, and verified supply data

**Possible outcomes (not guaranteed):**
- Staking and buyback funding depend on approved rules, available funds, and executed transactions
- Token price and liquidity may fall, including to zero
- Governance rights depend on the deployed contracts and applicable rules

---

## 9. Visualizations

### Three-Pillar Integration

*All diagrams in this section visualize proposed designs or assumptions. They are not deployment diagrams, verified state flows, price forecasts, or payout quotes.*

```
┌─────────────────────────────────────────────────────────┐
│                    USpeaks Platform                      │
└─────────────────────────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        │                   │                   │
        ▼                   ▼                   ▼
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Cultural     │    │  Echo Score │    │  Voice        │
│Preservation│    │  (V3)        │    │  Monetization │
│            │    │              │    │              │
│• Geolinguistic│    │• Data-Driven│    │• 91.5% Payout│
│  Pools      │    │• 5 Dimensions│    │• Multiple    │
│• Metadata    │    │• Cumulative │    │  Revenue     │
│• Incentives  │    │• On-Chain   │    │  Streams    │
└──────┬──────┘    └──────┬──────┘    └──────┬──────┘
       │                  │                  │
       └──────────────────┼──────────────────┘
                          │
                  ┌───────▼────────┐
                  │  Integrated    │
                  │  Value Cycle   │
                  │                │
                  │ Cultural → Score│
                  │ Score → Revenue│
                  │ Revenue → Culture│
                  └─────────────────┘
```

### Payment Distribution Flow

```
Illustrative $100 sale (unapproved model)
├─ Creator payout target: $91.50 (91.5%)
└─ Total platform fee target: $8.50 (8.5%)
   └─ Internal allocation: unresolved; owner approval and deployed proof required
```

The previous diagram allocated more than the $8.50 fee by adding staking and buyback shares on top of components already totaling the full fee. This revised diagram keeps the total arithmetic consistent and does not imply that any payout is live.

### Token Economics Flow

```
Illustrative model only; no deployed funding flow is verified

Eligible sales → proposed total fee (up to 8.5%)
                         │
                         └─ internal allocation not reconciled
                            • treasury / development / gifts
                            • staking / buyback

No APY, token price, token value, or supply outcome is implied.
```
### Voice Asset Lifecycle

```
Registration
    │
    ▼
Metadata Assignment
    │
    ▼
Security Setup (WhisperBlock)
    │
    ▼
Rights Configuration
    │
    ▼
License Creation
    │
    ├─→ Direct Sale ──┐
    │                  │
    └─→ Dataset Bundle ─┤
                        │
                        ▼
                   Marketplace Listing
                        │
                        ▼
                   Escrow Custody
                        │
                        ▼
                   Purchase
                        │
                        ▼
                   Payment Distribution
                        │
                        ├─→ Creator (91.5%)
                        ├─→ Staking (30% of fees)
                        ├─→ Buyback (20-40% of fees)
                        └─→ Platform (remaining fees)
                        │
                        ▼
                   Asset Transfer
                        │
                        ▼
                   Legacy Planning (Optional)
```

### Governance Decision Flow

```
Proposal Creation
    │
    ▼
Voting Period (7 days)
    │
    ▼
Quorum Check
    │
    ▼
Timelock Queue (Security Delay)
    │
    ▼
Execution
    │
    ├─→ Role Assignment (Explicit)
    ├─→ Parameter Change
    ├─→ System Upgrade
    └─→ Treasury Action
```

### LBP Price Discovery Curve

```
Price ($)
│
$2.40 ┤●─────────────────
      │ \
      │  \
      │   \
$1.00 ┤    \───────────────
      │     \
      │      \
$0.50 ┤       \─────────────── (Target)
      │        \
      │         \
$0.25 ┤          \───────────────
      │           \
      │            \
$0.10 ┤             \──────────── (modeled endpoint, not a floor)
      └───────────────────────────────→ Time
      0h   12h   24h   48h   72h
```

---

## 10. Conclusion

### Design Vision

USpeaks represents a comprehensive solution for the decentralized voice economy, combining:

- **Cultural Preservation**: Proposed incentives for language documentation, subject to consent, community governance, and demonstrated benefit
- **Reputation Metrics**: Proposed indicators; not an objective or validated valuation measure
- **Creator Compensation**: Proposed payout target and revenue paths; the fee waterfall and deployed payout remain unverified
- **Governance**: Proposed DAO and role model; current role assignments and proposal controls remain unverified
- **Technical design**: Diamond Standard architecture; upgrades remain subject to facet, chain, governance, and operational constraints

### Key Differentiators

1. **Proposed LBP**: Intended to support price discovery; it cannot ensure fairness or eliminate insider advantage
2. **Economic Design**: Proposed staking and buyback models; funding, allocation, execution, and outcomes are unverified
3. **Cultural Impact**: A design goal that requires community review and evidence of benefit
4. **Technical design**: Diamond Standard architecture; testing, independent audit, and formal verification status must be stated from current evidence
5. **Governance Transition**: A proposed path; launch state, decentralization, and control remain to be verified

### Platform Status

Release acceptance remains in progress. Focused local Foundry suites pass on current contract PR source for proposal queue behavior (56 tests), treasury approval observability (39 tests), and vesting edge cases (36 tests) plus the beneficiary-credit/supply-conservation regression (1 test). The corresponding contract changes remain open drafts; hosted contract test/security checks are not passing; the current PR check state must be cleared before release acceptance, and no deployment verification has been recorded for those changes. Base Sepolia marketplace/governance workflows and production privacy rollout also remain unverified. Local tests do not establish deployed behavior, so this paper does not claim that all listed systems are live or fully tested on-chain.

### Launch Strategy

A proposed LBP is intended to support price discovery. Final pool funding, allocation, timing, contract configuration, and participant access must be verified before external distribution. Price, proceeds, liquidity, and distribution fairness depend on those choices and market participation; they are not guaranteed.

### Roadmap

*The following items are planned but not yet deployed. Timelines are estimates and subject to change based on governance decisions and market conditions.*

**Immediate (Post-LBP)**:
- Multi-band liquidity deployment
- Staking activation
- Buyback mechanism activation (when revenue targets met)
- Community governance expansion

**Near-Term (Months 1-6)**:
- Enhanced dataset marketplace
- Cross-chain bridge integration
- Fiat payment gateway
- Mobile wallet integration

**Long-Term (Year 1+)**:
- Global language preservation initiative
- AI model licensing marketplace
- Voice identity verification services
- Decentralized voice storage network

### Join the Voice Revolution

USpeaks proposes infrastructure for voice asset ownership and licensing, with creator compensation, cultural preservation, and community governance as goals subject to implementation and adoption.

**Proposed LBP**: Intended to support price discovery; fairness, transparency, and participant access depend on final design and execution.

**Build on USpeaks**: Developer access and documentation links must be verified before publication.

**Preserve Culture**: Economic incentives for linguistic heritage preservation.

**Govern Together**: Proposed DAO structure; role assignment and governance controls require deployment verification.

---

## 11. Risks & Disclaimers

This section outlines material risks associated with the USpeaks platform and USPK token. Participants should carefully consider these factors before engaging with the platform.

**Forward-Looking Statements.** Roadmaps and projections are unverified assumptions. They are not estimates based on an approved financial model and should not be presented as forecasts. Actual results may differ materially.

**Token status and value.** This paper describes proposed USPK utilities. It does not determine the token’s legal classification or establish that the stated functions are live. Token value and liquidity may fluctuate significantly or be lost. Nothing here is a guarantee of value or financial advice.

**Governance-Controlled Parameters.** Fee structures, staking allocations, buyback percentages, and other economic parameters described in this document are subject to change through DAO governance proposals. Token holders should understand that these parameters may be modified by community vote.

**Smart Contract Risk.** The contract repository and release review remain in progress. This paper does not establish an independent audit or verify that proposed role, transaction, or emergency controls are active. Smart contracts can contain vulnerabilities, upgrade risks, and risks from external protocols. Attach current audit and deployment evidence before making security claims.

**Token and economic model risk.** Allocation, fee, staking, buyback, APY, and revenue figures are unapproved assumptions. A payout or token-price outcome is not guaranteed. Do not distribute until the fee waterfall and economic model have been reconciled and approved.

**Regulatory Uncertainty.** The regulatory landscape for digital assets, tokens, and decentralized platforms is evolving across jurisdictions. USpeaks and USPK may be subject to varying regulatory requirements depending on your jurisdiction. Platform availability and token accessibility may be restricted in certain regions. Participants are responsible for understanding and complying with the laws and regulations applicable to them.

**Market and Liquidity Risk.** Token liquidity depends on market participation. A proposed LBP may support price discovery, but it cannot guarantee fair distribution or sufficient post-launch liquidity. Revenue projections assume marketplace adoption that may not materialize as expected.

**Technical Risk.** The proposed design references Base, IPFS, and oracle services. Confirm which dependencies are used in the current deployment. Disruptions to any used network, storage, or data service could affect availability or functionality.

---

**For More Information**:
- Technical documentation: Add a verified URL before external distribution.
- Platform overview: Add a verified URL before external distribution.

**Contact**:
- General inquiries: Add an approved contact channel before external distribution.

---

*Internal review draft dated December 19, 2026. Design claims, assumptions, and release evidence require owner verification before external distribution. This paper does not establish that all features are deployed or live and does not constitute an offer of securities or solicitation of investment in any jurisdiction.*
