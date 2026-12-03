# Architecture

**Status:** `APPROVED` (aligned with `security-baseline.yaml` v0.1.0, approved `2026-12-03T10:20:10Z`)  
**Owner:** PrinceCaleb.dev owner  
**Risk tier:** `HIGH / FULL`

`security-baseline.yaml` is authoritative for security requirements and approval state. This document describes the proposed system structure.

## Constraint and relief

Accountants using QuickBooks Premier 2020 Accountant on a personal Windows laptop have no cloud API and Composio only supports QuickBooks Online, so Claude on web and mobile cannot reach their clients' books or work when the laptop is off.

This design solves that constraint with a **per-practice isolated cloud MCP connector** backed by an **encrypted read-only snapshot store**, fed by a **32-bit Windows tray sync agent** using Intuit's local QuickBooks Desktop SDK (`QBXMLRP2`).

## System context

```text
Accountant's Claude (Web / Mobile / Desktop / Code) [CMP-008]
        | OAuth 2.1 + PKCE + Passkey (TB-002)
        v
Practice's Private Cloud MCP & Sync API [CMP-002] ---> Dedicated AWS KMS Key [CMP-005]
        ^                                        ---> Encrypted Snapshot & Metadata Store [CMP-004]
        | Outbound TLS 1.3 + Device Token (TB-003)
        |
32-bit Windows Tray Sync Agent [CMP-003]
        | Local QBSDK / QBXMLRP2 + .QBW Allow-List (TB-004)
        v
QuickBooks Premier 2020 Accountant (.QBW files) [CMP-007]

Practice Console Web UI [CMP-001] <--- Accountant Browser (TB-001)
Local Operator Dashboard [CMP-006] --Operator Token--> [CMP-002] /operator/status, /operator/pause (TB-006)
```

Each accounting practice receives its own isolated AWS stack, KMS key, encrypted store, and MCP URL.

## Components

| ID | Component | Exposure | Responsibility |
|---|---|---|---|
| `CMP-001` | Practice Console & OAuth Sign-In Web UI | Internet | Ledger Studio UI for setup, passkey sign-in, Claude OAuth consent, `.QBW` allow-list status, permissions, and pause. Never displays financial figures. |
| `CMP-002` | Private Cloud MCP & Sync API | Internet | Serves read-only Composio-aligned QuickBooks MCP tools to Claude, ingests encrypted sync payloads from the Windows agent, and exposes operator status/pause endpoints. |
| `CMP-003` | 32-bit Windows Tray Sync Agent | Private (laptop) | 32-bit (x86) Windows utility querying only registered `.QBW` files via local `QBXMLRP2` (auto-sync open file every 10–15 min + manual "Sync all") and pushing deltas outbound over TLS. |
| `CMP-004` | Encrypted Snapshot & Metadata Store | Private (AWS) | Per-practice private store holding `company_id`-partitioned snapshots, settings, token hashes, and hash-chained activity logs. |
| `CMP-005` | Dedicated AWS KMS Key & Secrets Store | Private (AWS) | Envelope encryption (`AES-256-GCM` with `company_id` AAD) and service secret protection. |
| `CMP-006` | Local Operator Status Dashboard | Private (`127.0.0.1`) | Operator health monitoring and emergency pause without financial figures or client names. |
| `CMP-007` | QuickBooks Premier 2020 Accountant | Private (laptop) | Local 32-bit Windows QuickBooks Desktop 2020 and client `.QBW` files. |
| `CMP-008` | Anthropic Claude | Third party | Untrusted AI client invoking read-only MCP tools. |
| `CMP-009` | CI/CD and Release Signing Pipeline | Third party | GitHub Actions security tests, CycloneDX SBOM, SLSA L2 provenance, baseline digest gate, and Windows binary signing/checksums. |

## Main data flows

| Flow | Path | Classification | Key rule |
|---|---|---|---|
| `FLW-001` | Browser → Practice Console → Cloud API → Store | `RESTRICTED` | Single-use setup link, mandatory cloud/AI disclosure, passkey registration, 10-minute pairing code. |
| `FLW-002` | QB 2020 → 32-bit Tray Agent → Cloud API → KMS + Store | `RESTRICTED` | Raw `.QBW` files never leave the laptop; only allow-listed company IDs are queried via read-only QBXML and envelope-encrypted per `company_id`. |
| `FLW-003` | Claude → Cloud MCP API → KMS + Store | `RESTRICTED` | Requires explicit `company_id`, checks read-only permissions and pause state, labels every output with `company_name`, `data_as_of`, and untrusted-data framing. |
| `FLW-004` | Operator Dashboard → `/operator/status`, `/operator/pause` | `INTERNAL` | Aggregate health, last laptop sync, and instant pause only; zero financial data or client names. |

## Rejected alternatives

- **Live-only Windows bridge with zero cloud storage:** Cannot serve Claude web or mobile when the personal laptop is closed or offline.
- **QuickBooks Web Connector (QBWC) SOAP polling:** 1–5 minute polling latency breaks live MCP tool calls and still requires cloud storage for offline availability.
- **Multi-practice shared database:** Increases cross-practice breach blast radius; rejected in favour of one isolated AWS stack per practice.

## Architectural decisions

- `DEC-001` (`DECIDED`): AWS `eu-west-2` (London) for UK data residency.
- `DEC-002` (`DECIDED`): Unsigned 32-bit pilot-only Windows build with verified SHA-256 checksum and documented SmartScreen warning (Authenticode signing required before wider rollout).
- `DEC-003` (`DECIDED`): Accounting confidentiality regime marked `APPLICABLE`; initial pilot restricted to synthetic/test `.QBW` files until written practice and client consent is confirmed.
- `DEC-004` (`OPEN`, non-blocking): Keep `HIGH` for single-practice pilot; reassess for `CRITICAL` before wider rollout.
