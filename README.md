# QuickBooks Desktop Connector

**Status:** `APPROVED` (Security Baseline `0.1.0`, `HIGH / FULL` tier, approved `2026-12-03T10:20:10Z` by PrinceCaleb.dev owner). Project Gate **PASSED** (Direction A — Ledger Studio). **Development is UNLOCKED** (`development`, `staging`, `production:pilot-synthetic-only`); **deployment remains LOCKED** until `GATE-002` and `GATE-003` are built and passed.

A private, standalone per-practice cloud MCP connector and lightweight 32-bit Windows tray sync agent that lets an accountant using **QuickBooks Premier 2020 Accountant** on a personal Windows laptop query multiple explicitly allow-listed client `.QBW` files from **Claude web, mobile, Desktop, and Code** 24/7 — even when the laptop is off. Version 1 is strictly **read-only**, mirroring Composio's QuickBooks query and report tools.

## Project records

| File | Purpose |
|---|---|
| [security-baseline.yaml](security-baseline.yaml) | Authoritative machine-readable security baseline, risk tier, controls, gates, and approval state |
| [SECURITY.md](SECURITY.md) | Human-readable security baseline, threat model, controls, supply chain, and disclosure |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System structure, components, trust boundaries, data flows, and material decisions |
| [GUI.md](GUI.md) | Framework-neutral interface handoff, routes, API contracts, and capability matrix (`NOT BUILT`) |
| [.opskeep/project-gate/DESIGN.md](.opskeep/project-gate/DESIGN.md) | Sealed Project Gate design source of truth (Direction A — Ledger Studio) |
| [.opskeep/security/dashboard.html](.opskeep/security/dashboard.html) | Visual security review dashboard for owner approval |

## Setup, testing, and deployment

Not yet built (`development_lock: LOCKED`, `deployment_lock: LOCKED`). Repository scaffolding, CI workflows, AWS CDK stacks, and the 32-bit Windows tray agent may not begin until `GATE-001` is satisfied by explicit owner approval of `security-baseline.yaml` v0.1.0.
