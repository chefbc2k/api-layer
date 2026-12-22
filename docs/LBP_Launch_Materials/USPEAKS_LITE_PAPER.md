# USpeaks Lite Paper
## Decentralized Voice Asset Platform

**Version:** 1.1
**Date:** December 22, 2026
**Network:** Base (Ethereum L2)
**Token:** USPK

**Release status:** This is an owner-review draft, not an approved APLA packet or deployment specification. Release acceptance remains in progress, and current evidence does not verify every contract/API capability or setting described below. Treat token allocations, payout and fee splits, staking/buyback percentages, APY, LBP parameters, revenue projections, and security/automation features as assumptions unless supported by an approved current deployment and test evidence. Do not use this draft for external distribution or contract deployment until the contract and document owners reconcile the economics, approve the final wording, and verify the deployed configuration.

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
11. [Risks and Disclaimers](#11-risks-and-disclaimers)
12. [For More Information](#12-for-more-information)

---

## 1. Executive Summary

### A Decentralized Voice Asset Platform

USpeaks is a proposed voice asset platform intended to support creator ownership, cultural preservation, and digital voice monetization. The design describes NFT-based voice ownership, vesting, DAO governance, cultural impact measurement, and voice security using the Diamond Standard (EIP-2535). The feature descriptions below are not evidence that each capability is deployed, independently audited, or available to users.

**Mission:** Empower voice asset owners with complete control over their digital voice identity while creating sustainable economic opportunities and preserving linguistic and cultural heritage for future generations.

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

The figures below are planning assumptions and targets, not verified live settings, commitments, or forecasts.

- **Token Supply**: 42,000,000 USPK
- **Base FDV Target**: $21,000,000
- **Base Price Target**: $0.50 per USPK
- **LBP Allocation**: 2,500,000 USPK (~6% of supply)
- **LBP Target Raise**: $600,000 USDC
- **Platform Fee**: 8.5% (structured split)
- **Creator Payout**: 91.5% of sale price
- **TGE Unlock**: 3.52% of total supply (67% reduction from original plan)

### Launch Strategy

USpeaks proposes a **Liquidity Bootstrapping Pool (LBP)** to support price discovery. The three-day configuration below (2.5M USPK / 250k USDC seed) is illustrative. Actual price, proceeds, distribution, and resistance to front-running depend on final configuration, liquidity, and participant behavior; none is guaranteed.

---

## 2. Problem Statement

### Voice Market Inefficiencies

The following statements describe the project team’s assessment of market gaps; they are not independently substantiated in this draft. Add approved sources or qualify/remove each claim before external distribution. The document does not establish that these conditions hold across the full market:

#### Fragmented Ownership Models

- No standardized format for voice asset ownership
- Centralized platforms extract 30-50% of creator revenue
- Limited transparency in royalty distribution
- No protection against unauthorized voice cloning or deepfakes
- Fragmented licensing systems across multiple platforms

#### Cultural Preservation Crisis

- UNESCO has reported a prediction that roughly half of the world’s spoken languages could vanish or be on the brink of extinction by 2100 ([UNESCO](https://www.unesco.org/en/articles/digital-future-indigenous-languages-insights-partnerships-forum)). This is a global projection, not a USpeaks outcome.
- Oral traditions disappearing with elder generations
- No economic incentive to preserve endangered languages
- Limited access to diverse voice datasets for AI training
- Cultural heritage lost without digital preservation mechanisms

#### Current Market Gaps

- **No voice-specific NFT standard**: Existing NFT platforms don't address voice-specific needs (fingerprinting, licensing, cultural metadata)
- **Missing vesting mechanisms**: Creators lack sustainable income models beyond one-time sales
- **Absence of dataset bundling**: No efficient way to create and license voice collections for research/AI
- **Lack of cultural impact measurement**: No objective metrics for valuing cultural preservation contributions
- **No decentralized governance**: Voice asset platforms remain centralized with opaque decision-making

#### Creator Economy Challenges

- **Revenue extraction**: Traditional platforms take 30-50% of creator earnings
- **Limited monetization options**: Creators restricted to single revenue streams
- **No long-term value accrual**: One-time sales don't build sustainable creator economies
- **Lack of ownership control**: Creators lose control after initial sale
- **No collaborative revenue sharing**: Difficult to split earnings among multiple contributors

### The Opportunity

The convergence of blockchain technology, NFT standards, and voice AI creates an unprecedented opportunity to build a decentralized voice asset economy that:

- Preserves cultural heritage through economic incentives
- Empowers creators with true ownership and control
- Enables sustainable monetization through multiple revenue streams
- Provides transparent, data-driven valuation
- Supports research and AI development with ethically sourced data

---

## 3. Solution Overview

The proposed design addresses these challenges through three pillars: cultural preservation, data-driven valuation, and monetization. This section describes goals and assumptions, not verified capabilities or outcomes.

### Pillar 1: Cultural Preservation

**Goal**: Incentivize the preservation of linguistic diversity and support underrepresented cultures through economic mechanisms.

**Implementation**:

- **Geolinguistic Pools**: Language-specific token pools that reward contributions to endangered or specific languages/dialects
- **Cultural Metadata**: Rich metadata tracking (Language, Dialect, Region) to attribute voice assets correctly and track preservation metrics
- **Preservation Incentives**: Rewards based on rarity and contribution to specific cultural pools, ensuring economic value supports cultural vitality
- **Evidence System**: Validation mechanism to ensure authenticity of cultural contributions
- **Echo Score Integration**: Cultural preservation activities contribute to reputation scores, unlocking additional monetization opportunities

**Impact**: Creates sustainable economic incentives for preserving languages and oral traditions that might otherwise disappear, while building comprehensive datasets for linguistic research.

### Pillar 2: Innovative Parameters (Echo Score V3)

**Goal**: Establish measurable, objective standards for voice asset value using real-world data, replacing subjective scoring with transparent, verifiable metrics.

**Implementation**:

- **Data-Driven Metrics**: Replaces subjective scoring with PostgreSQL-based calculations
- **Five-Dimensional Scoring**:
  - **Voice Quality (15%)**: Technical metrics (sample rate, clarity, completeness, HNR, jitter, shimmer)
  - **Community Engagement (30%)**: Marketplace interactions (views, likes, plays, ratings) with recency bonuses
  - **Governance Engagement (20%)**: Proposal creation, success rate, and vote participation
  - **Dataset Contribution (20%)**: Dataset count, asset coverage, duration, and quality multipliers
  - **Marketplace Outcomes (15%)**: Sales volume, licensing activity, royalty realization
- **Cumulative Reputation System**: Unbounded point accumulation (not percentage-based)
- **Trust & Transparency**: All scores calculated via open formulas and committed on-chain by automated Oracle
- **Evidence-Based**: Cryptographic proof of contributions with hash verification

**Impact**: Provides objective, verifiable value metrics that creators can improve through platform participation, creating a merit-based reputation system that rewards quality and engagement.

### Pillar 3: Voice Monetization

**Design goal**: Support creator ownership, revenue sharing, and multiple monetization models. Security, payout behavior, and user control depend on current code, approved configuration, and deployment evidence.

**Implementation**:

- **NFT-Based Ownership**: ERC721 voice assets with unique voice hashes and clear ownership rights
- **Creator Payout Target**: 91.5% in the modeled design; current deployment and transaction behavior require verification
- **Multiple Revenue Streams**:
  - Direct asset sales
  - Licensing (commercial, research, educational)
  - Dataset bundling (up to 1,000 assets)
  - Platform gifts (5% tracked allocation, manual claim/vesting)
- **Proposed Royalty Model**: 2.5–10% configurable royalties with basis-point precision; configuration and payout behavior require verification
- **Proposed Collaborative Revenue Sharing**: Up to 10 collaborators per asset; limits and deployed behavior require verification
- **Proposed Legacy Planning**: Digital inheritance with beneficiary designation, guardian approvals, and timelocks; deployed coverage requires verification

**Impact**: Creates sustainable monetization models that reward creators fairly while building long-term value through multiple revenue streams and platform participation.

### Integrated Value Creation

The design expects these pillars to interact, but the outcomes below are hypotheses that require product, deployment, and usage evidence:

- **Cultural preservation assets** earn higher Echo Scores through evidence-based contributions
- **Higher Echo Scores** unlock additional monetization opportunities and platform benefits
- **Monetization success** provides resources for further cultural preservation work
- **Platform participation** (governance, staking, dataset creation) builds reputation and value

This creates a virtuous cycle where cultural preservation, reputation building, and monetization reinforce each other, building a sustainable ecosystem that benefits creators, researchers, and cultural preservation efforts.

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

7. **Listing**: `MarketplaceFacet` creates fixed-price listings:
   - Asset placed in escrow via `EscrowFacet`
   - State management (Listed, InDispute, Reserved)
   - Batch operations support
8. **Purchase**: Buyer purchases asset → triggers payment distribution
9. **Payment Distribution**: The economic model proposes a 91.5% creator payout target and an 8.5% platform fee target. The fee components and any staking/buyback deductions are not verified deployed settings and do not yet form a reconciled allocation waterfall; see the illustrative example below.
10. **Transfer**: Asset ownership updated, escrow released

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

- **Platform Fee**: 8.5% maximum (structured split)
- **Creator Payout**: 91.5% of sale price
- **Staking Allocation**: 30% of total platform fees (20-40% configurable)
- **Buyback Allocation**: 20-40% of total platform fees (revenue-activated)
- **Platform Gifts**: 5% of sale price (tracked, manual claim)
- **Up to 1,000 usage refs** per license
- **Up to 20 collaborators** per asset
- **1,000 assets** per dataset
- **Configurable royalties**: 1-50% (basis points)

---

## 5. Token Economics

*Token allocations, APY, staking and buyback flows, revenue examples, and launch parameters in this section are modeled targets. They require approved tokenomics and current deployment evidence before external use.*

### Token Basics

- **Symbol**: USPK
- **Total Supply**: 42,000,000
- **Decimals**: 10
- **Network**: Base (Ethereum L2)
- **Standard**: ERC20 compliant

### Distribution Allocations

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

**Total TGE Unlock**: 3.52% of supply (1.48M tokens) — **67% reduction from original plan**

This modeled reduction is intended to lower immediate unlocks. Its effects on market stability and distribution fairness are not established.

### Token Utility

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

**Illustrative arithmetic only**: If monthly gross sales were $75,000 and the 8.5% fee target applied, the total platform-fee pool would be $6,375. A 30% staking allocation target would be $1,912.50 before resolving overlap with other proposed fee uses. This is not a forecast, deployed setting, or promised reward.

#### 3. Buyback & Burn

**Revenue-Activated Mechanism**:
- **20-40% of platform fees** allocated to buyback mechanism
- Requires consecutive months meeting minimum revenue target
- Accumulates USDC in `buybackAccumulatorUsdc`
- Quarterly execution cadence
- Purchased USPK tokens permanently burned

**Deflationary Pressure**:
- Year 1: ~0.5M tokens burned (if revenue targets met)
- Year 3: ~2.5M tokens burned
- Year 5: ~5.0M tokens burned
- Creates permanent scarcity as platform revenue grows

**Activation Requirements**:
- Minimum monthly revenue threshold (configurable)
- Consecutive months meeting target (configurable)
- Governance-controlled parameters

**Illustrative arithmetic only**: On $75,000 in monthly gross sales, an 8.5% fee target yields a $6,375 platform-fee pool; a 30% buyback allocation would be $1,912.50 if approved and activated. Staking and buyback targets may compete for the same pool. No buyback, token removal, or price effect is guaranteed.

#### 4. Platform Fee Participation

The design proposes staking and buyback allocations from a platform-fee pool, but the total uses have not been reconciled or verified on a current deployment. These proposals do not establish token-holder benefits, returns, scarcity, or value accrual.

### Economic Mechanisms

*The following figures are unreconciled design scenarios, not approved funding schedules, observed results, or forecasts. Do not add the proposed internal allocations together: the current component targets already consume the full 8.5% fee target, while staking and buyback are also described as draws from that pool.*

#### Staking Rewards Flow

- Proposed initial allocation: 6.3M USPK (15% of modeled supply); approval and deployment are unverified
- Proposed ongoing allocation: 30% of platform fees; conversion and reward-token compatibility are unverified
- The earlier emission, inflation, and duration figures are unverified model assumptions and are not stated as expected outcomes here

#### Buyback & Burn Flow

- Proposed allocation: 20–40% of platform fees; approved basis, caps, activation, and deployment are unverified
- No accumulation, execution schedule, annual burn, or net token-supply effect is asserted without owner-approved rules and current contract evidence

#### Net Token Flow

No net inflation or deflation projection is included. The prior token-flow figures are withdrawn because they rely on unapproved emissions and buyback assumptions and an unreconciled fee allocation. Recalculate only after owners approve the token supply, reward source, fee waterfall, and buyback rules.

### LBP Launch Details

**Illustrative design targets only; not an approved or deployed configuration**:
- **Allocation**: 2,500,000 USPK (~6% of supply)
- **Quote Asset**: 250,000 USDC seed
- **Duration**: 3 days (72 hours)
- **Weights**: Start 96:4 (USPK:USDC) → End 50:50
- **Price Target**: $0.50 base case
- **Illustrative Raise Scenario**: $600k net USDC (not a forecast or commitment)
- **Post-LBP Float**: ~5.8% circulating supply

**Price Discovery Curve**:
- **Hour 0**: $2.40 (high start to capture hype)
- **Hour 20**: ~$0.50 (base target crossed)
- **Hour 72**: $0.10 (mechanical floor)

**Outcomes**:
- **Bear Case**: $200k raise, ~$0.23 end price
- **Base Case**: $600k raise, ~$0.55 end price (target)
- **Bull Case**: $1.2M raise, ~$1.10 end price

### Revenue Model

**Fee model status**: No owner-approved, internally consistent allocation waterfall is available. The proposed 1% treasury, 2.5% development, and 5% gifts targets sum to the full 8.5% sale-price fee target, leaving no operations remainder. Staking and buyback are separately described as allocations from that same fee pool. The figures overlap unless the owners approve a different basis and explicit priority/caps. Do not treat any of these descriptions as deployed rules.

**Illustrative gross-sales arithmetic (not a forecast)**:
- $75,000 monthly gross sales × 8.5% fee target = $6,375 monthly fee pool, or $76,500 annualized before internal allocations.
- $375,000 monthly gross sales × 8.5% fee target = $31,875 monthly fee pool, or $382,500 annualized before internal allocations.
- At a hypothetical 30% staking allocation, these pools imply $1,912.50 and $9,562.50 monthly respectively, before resolving overlap with other proposed uses.
- Treasury balance, operating expenses, revenue, token emissions, and buyback capacity require owner-supplied evidence and an approved model; no runway or return is asserted here.

---

## 6. Governance

*This section describes intended governance rules. Current contract behavior, role grants, voting parameters, timelock enforcement, and deployed proposal behavior remain subject to release verification.*

### DAO Structure

The proposed governance design describes token-weighted voting, role-based multipliers, and proposal management. The active rules, role grants, and deployed proposal behavior require verification before they are presented as available capabilities.

### Governance Architecture

**Core Components**:
- **Proposal System**: Create, vote, and execute on-chain proposals
- **Voting Power Calculation**: Base token balance × role multiplier × time-weight bonuses × lock duration
- **Delegation**: Delegate voting power to trusted representatives with full tracking
- **Timelock Security**: Enforced delays between approval and execution
- **Checkpointing**: Historical voting power snapshots for fair voting

### Access Control

**Explicit Role Assignment**:
- **No "God Mode"**: Founder/owner blanket permissions disabled for revenue-critical functions
- **Explicit Requirements**: All roles must be explicitly granted via `_requiresExplicitRoleAssignment()` check
- **Revenue-Critical Protection**: Treasury, payment, and fee management require explicit role assignment
- **Role Hierarchy**: Admin roles can grant subordinate roles, but founder cannot bypass explicit requirements

**Role Types**:
- **FOUNDER_ROLE**: System initialization, highest permissions (but not for revenue-critical functions)
- **BOARD_MEMBER_ROLE**: Strategic governance, elevated voting power
- **EXECUTOR_ROLE**: Proposal execution, administrative functions
- **PLATFORM_ADMIN_ROLE**: Platform configuration and management
- **GOVERNANCE_ROLE**: Proposal creation and voting
- **FEE_MANAGER_ROLE**: Fee configuration (explicit assignment required)
- **TREASURY_ROLE**: Treasury management (explicit assignment required)

### Voting Power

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

#### WhisperBlock™ Security
- **Voice Fingerprinting**: Unique biometric identification using spectral analysis, pitch patterns, and cadence signatures
- **Encryption**: Minimum 256-bit key strength with configurable algorithms
- **Access Control**: Time-limited access grants (up to 365 days) with automatic expiration
- **Off-chain Entropy**: Additional randomness for enhanced key generation
- **Key Refresh**: Automatic encryption key rotation every 90 days
- **Audit Trails**: Intended logging of access and modifications; completeness and immutability are not established by this paper

#### Access Control
- **Explicit Role Assignment**: No "God mode" - all revenue-critical functions require explicit role grants
- **Role-Based Permissions**: Hierarchical permission system with term limits
- **Multi-Signature Support**: Proposed control; deployed signer thresholds and enforcement must be verified
- **Emergency Override**: Founder can override in emergency situations (with timelock)

#### Emergency System
- **Four-Tier States**: NORMAL → PAUSED → LOCKED_DOWN → RECOVERY
- **Asset Freezing**: Individual or batch asset freezing capabilities
- **Incident Reporting**: Structured reporting with severity levels
- **Circuit Breakers**: Automatic system pause on anomaly detection

#### MEV Protection
- **Commit-Reveal Scheme**: Proposed mitigation for selected transactions; coverage and effectiveness against MEV are not established
- **Flashbots Integration**: Optional Flashbots relay suggestions for large transactions
- **Deadline Protection**: Stale transaction protection via deadline parameters

### Network & Infrastructure

**Primary Network**: Base (Ethereum L2)
- Low gas costs (~$0.01 per transaction)
- Fast transaction finality
- Base inherits some security properties from Ethereum; this does not guarantee application, oracle, or bridge security
- EVM compatibility

**Storage**: IPFS for decentralized metadata storage

**Oracle Services**: Proposed price-feed integrations for multi-currency support; deployed feeds and failure handling require verification

**Future Expansion**:
- L2 deployment (Arbitrum, Optimism)
- Cross-chain bridge integration
- Enhanced stablecoin support
- Fiat payment gateway integration

### Upgradeability

- **Diamond Cuts**: Enable protocol evolution without full redeployment
- **Community Governance**: Upgrade proposals are intended to require governance approval; deployed controls and current role assignments require verification
- **Timelock Delays**: Proposed security delays; deployed enforcement and coverage require verification
- **Backward Compatibility**: Maintained across upgrades

---

## 8. Use Cases

*The people, transactions, balances, outcomes, and market conditions in these scenarios are hypothetical examples, not actual users or measured platform results.*

### Creator Scenarios

#### Scenario 1: Voice Actor Monetization

**Sarah, hypothetical professional voice actor**

Sarah registers 10 voice samples on USpeaks, each with different character voices and accents. She lists commercial licenses at $500 each.

**Illustrative model only (not a deployed quote)**:
- If 10 hypothetical sales total $5,000, the 91.5% creator-payout target implies $4,575 before any verified transaction-specific deductions or rules.
- The 8.5% fee target implies a $425 total platform-fee pool. No internal waterfall is approved: the proposed treasury/development/gifts targets already sum to $425, while staking/buyback are also proposed from that pool. These amounts must not be added together.
- Echo Score outcomes, staking rewards/APY, gift balances, and claim/vesting behavior require their own approved deployed evidence.

**Unverified possibilities**: Marketplace activity, reputation changes, staking rewards, buyback effects, and gift claims depend on implemented features, approved rules, and actual transactions; no income or token-value outcome is promised.

#### Scenario 2: Endangered Language Preservation

**Dr. Chen, hypothetical linguistic researcher**

Dr. Chen records 100 hours of Hokkien dialect (critically endangered language) from elderly native speakers. She creates a research dataset bundle with 1,000 voice assets.

**Hypothetical model only**:
- If a dataset sale were modeled at $50,000
- The 91.5% creator-payout target would imply $45,750 before transaction-specific rules, if the assumed $50,000 sale and target were both applicable; this is not a deployed payout quote.
- Any score change, on-chain persistence, future licensing revenue, and dataset access controls require separate evidence and are not asserted by this example.

**Impact**:
- Language preserved for future generations
- Economic value created for speakers
- Research dataset available for academic use
- Cultural heritage protected

### Buyer Scenarios

#### Scenario 3: AI Training Dataset

**TechCorp, AI Development Company**

TechCorp needs diverse voice data for speech recognition training. They purchase a dataset bundle: 500 voices, 20 languages, commercial AI training license.

**Hypothetical model only**:
- The example assumes a $25,000 purchase and a 500-voice, 20-language dataset. It does not establish dataset availability, an executed license, automated royalty distribution, ERC721 access control, or compliance behavior; each requires current evidence.

**Potential benefits, subject to verification**:
- Ethical sourcing, creator compensation, license terms, and ongoing royalty behavior require evidence for any actual dataset and transaction.

#### Scenario 4: Commercial Voice Licensing

**Hypothetical buyer scenario**

MediaStudio, a fictional documentary production company,

needs a hypothetical five-year commercial license for documentary narration, modeled at $10,000. The example does not establish that a celebrity voice or five-year license is available.

**Results**:
- The design targets imply $9,150 to the creator and an $850 total fee pool on a hypothetical $10,000 sale, subject to approved deployed rules; this is not a payout quote.
- License enforcement, usage tracking, and royalty behavior require verification against an approved current deployment; the scenario does not establish those capabilities.

### Hypothetical Token Scenarios

#### Scenario 5: Token Holder Participation

**Illustrative scenario only; not a forecast or offer**

A hypothetical purchase and stake of 10,000 USPK at $0.50 per token would have an assumed $5,000 purchase value before fees. The example does not assert an available LBP, current price, staking tier, APY, reward amount, governance right, or future value. Any such terms depend on approved rules, contract deployment, and actual market conditions.

#### Scenario 6: Long-Term Value Accrual

**Illustrative projection only (not a forecast)**

This scenario assumes $375k monthly gross sales (five times the illustrative $75k base case) and an activated buyback mechanism; it is arithmetic only, not a forecast. The allocation waterfall remains unreconciled, so the figures below must not be treated as a funding plan or expected outcome.

**Arithmetic illustration only**:
- $375,000 hypothetical monthly gross sales × 8.5% fee target = $31,875 monthly platform-fee pool.
- 30% of that pool is $9,562.50; 20–40% is $6,375–$12,750. These proposed uses overlap with other components and cannot be treated as additive.
- The earlier token-burn and net-deflation outputs are withdrawn: they depended on an unreconciled fee waterfall, and the stated buyback amounts do not support the prior net-deflation claim.

**Unverified outcomes**: Staking, buyback, governance, and token-price effects are conditional design hypotheses. No return, scarcity, or value accrual is guaranteed.

---

## 9. Visualizations

### Three-Pillar Integration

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
Illustrative $100 gross sale (targets only)
│
├─ Creator payout target: $91.50 (91.5%)
└─ Total platform-fee target: $8.50 (8.5%)
   └─ Internal allocation: unresolved; owner-approved fee rules and deployed evidence required

Do not add the separately proposed staking, buyback, treasury, development, gifts, or operations figures until an approved waterfall reconciles their basis and caps.
```

### Token Economics Flow

```
Platform Revenue
    │
    ▼
Platform Fees (8.5%)
    │
    ├─→ Staking Rewards (30%)
    │   └─→ Tiered APY (15%-5%)
    │       └─→ Token Value ↑
    │
    ├─→ Buyback & Burn (20-40%)
    │   └─→ Permanent Token Burn
    │       └─→ Token Scarcity ↑
    │
    ├─→ DAO Treasury (1%)
    │   └─→ Governance Proposals
    │
    └─→ Platform Operations
        └─→ Infrastructure & Development
            └─→ Platform Growth
                └─→ More Revenue
                    └─→ (Cycle Continues)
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
$0.10 ┤             \──────────── (Floor)
      └───────────────────────────────→ Time
      0h   12h   24h   48h   72h
```

---

## 10. Conclusion

### Vision Realized

USpeaks represents a comprehensive solution for the decentralized voice economy, combining:

- **Cultural Preservation**: Economic incentives for preserving linguistic heritage
- **Data-Driven Valuation**: Objective, transparent reputation system
- **Creator Monetization Target**: 91.5% modeled payout target and multiple proposed revenue streams; deployed rules and transaction results require verification
- **Community Governance**: DAO structure with explicit role requirements
- **Technical design**: Diamond Standard architecture; upgrades remain subject to facet, chain, governance, and operational constraints

### Key Differentiators

1. **Proposed LBP**: Intended to support price discovery; it cannot ensure fairness or eliminate insider advantage
2. **Sustainable Economics**: Revenue-driven staking and buyback (not speculation-driven)
3. **Cultural Impact**: An innovative platform designed to economically incentivize language preservation
4. **Technical design**: Diamond Standard architecture; testing, independent audit, and formal verification status must be stated from current evidence
5. **Community Ownership**: A proposed governance roadmap; current role assignments and control require deployment verification

### Platform Status

Release acceptance remains in progress. Focused local Foundry suites pass on current contract PR source for proposal queue behavior (56 tests), treasury approval observability (39 tests), and vesting edge cases (36 tests) plus the beneficiary-credit/supply-conservation regression (1 test). Contract PRs #189–#192 remain open drafts. Local focused test results do not establish deployed behavior. The current hosted Foundry and security checks show failure before job start due to repository account billing/spending-limit status; no deployment verification has been recorded for those changes. Base Sepolia marketplace/governance workflows and production privacy rollout also remain unverified. Local tests do not establish deployed behavior, so this paper does not claim that all listed systems are live or fully tested on-chain.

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

## 11. Risks and Disclaimers

This section outlines material risks associated with the USpeaks platform and USPK token. Participants should carefully consider these factors before engaging with the platform.

**Forward-Looking Statements.** This owner-review draft contains modeled scenarios and proposed roadmap items. They are assumptions, not forecasts or commitments; actual results may differ materially or not occur.

**No Guarantee of Token Value.** This document describes proposed token uses but makes no legal classification of USPK. It is not financial, investment, tax, or legal advice and does not guarantee token value or appreciation. Any token price may fluctuate and could fall to zero.

**Governance-Controlled Parameters.** Fee structures, staking allocations, buyback percentages, and other economic parameters are design proposals. Whether they can be changed through deployed governance, and which actors hold those permissions, requires current contract and role evidence.

**Smart Contract Risk.** Smart contracts can contain vulnerabilities and may be affected by upgrades, permissions, external dependencies, or interactions with other protocols. This draft does not establish that the current implementation has specific security controls, MEV protection, an independent audit, or deployed emergency systems; verify each claim against current code, audit, and deployment evidence.

**Regulatory Uncertainty.** The regulatory landscape for digital assets, tokens, and decentralized platforms is evolving across jurisdictions. USpeaks and USPK may be subject to varying regulatory requirements depending on your jurisdiction. Platform availability and token accessibility may be restricted in certain regions. Participants are responsible for understanding and complying with the laws and regulations applicable to them.

**Market and Liquidity Risk.** Token liquidity depends on market participation. A proposed LBP may support price discovery, but it cannot guarantee fair distribution or sufficient post-launch liquidity. Revenue projections assume marketplace adoption that may not materialize as expected.

**Technical Risk.** The platform depends on the Base network (Ethereum L2), IPFS, and oracle services. Disruptions to these underlying systems could affect platform availability and functionality.

---

## 12. For More Information

**For More Information**:
- Technical documentation: Add a verified URL before external distribution.
- Platform overview: Add a verified URL before external distribution.

**Contact**:
- General inquiries: Add an approved contact channel before external distribution.

---

*This owner-review draft reflects design targets and available release evidence as of December 22, 2026. It is not an approved APLA packet, must not be externally distributed or used as a deployment specification, and does not establish that features are deployed or live. Have qualified counsel review applicable legal statements before publication.*
