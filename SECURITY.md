# Security Baseline Summary

**Canonical record:** [security-baseline.yaml](security-baseline.yaml) (`schema_version: 2.3`, `baseline_version: 0.1.0`)  
**Lifecycle state:** `APPROVED` (`development_lock: UNLOCKED`, `deployment_lock: LOCKED`) — approved `2026-12-03T10:20:10Z` by PrinceCaleb.dev owner  
**Computed design digest:** `dfc2436d925da0cce4ea088467ff585bff546bc3077fbccbbbc9512211ecda19`  
**Risk classification:** `HIGH / FULL`  
**Proposed approval scope:** `development`, `staging`, `production:pilot-synthetic-only`  
**Owner & Executive Sponsor:** PrinceCaleb.dev owner

> **Honesty notice:** This is a pre-implementation security design baseline. All technical controls are `PLANNED` or `REQUIRED`, all gates are `NOT_YET_BUILT`, and no runtime or CI evidence has passed yet. Standards references show which topics the baseline addresses — they are not conformance or certification claims.

## Assurance targets & crosswalk coverage

- **ASVS 5.0 target (skill policy):** `L2`
- **SLSA 1.2 targets (skill policy):** Build Level `2`, Source Level `3`
- **Crosswalk coverage (`standards_coverage.py`, verified `2026-10-02`):** Overall `99.4%` of 80 items; `PRIMARY`-source items only `99.4%` of 77 items (`OWASP-T10-2025` 100%, `OWASP-LLM-2025` 100%, `OWASP-ASI-2026` 100%, `SSDF-1.1` 100%, `SLSA-1.2` 100%, `ASVS-5.0` 100%, `CISA-SBD` 93.8%).

## Top threats and controls

| Threat | Residual | Primary controls |
|---|---|---|
| `THR-001` Cross-client `.QBW` mix-up or unregistered sync | `LOW` | `CTL-AUTHZ-001`, `CTL-DATA-001`, `CTL-AI-002` |
| `THR-002` Indirect prompt injection via QB memos/notes | `LOW` | `CTL-AI-001`, `CTL-AI-002`, `CTL-INPUT-001` |
| `THR-003` Compromise of encrypted cloud snapshots | `MEDIUM` | `CTL-CRYPTO-001` (KMS + `company_id` AAD), `CTL-DATA-001`, `CTL-SECRETS-001`, `CTL-CONFIG-001` |
| `THR-004` Stolen personal laptop / tray agent token | `LOW` | `CTL-AUTH-002` (DPAPI + unpair), `CTL-AUTHZ-002` (upload-only), `CTL-REC-001` |
| `THR-005` Practice Console / Claude OAuth takeover | `LOW` | `CTL-AUTH-001` (passkey + OAuth 2.1 PKCE), `CTL-SESS-001`, `CTL-FE-001` |
| `THR-006` Ledger modification or excessive AI agency | `LOW` | `CTL-AI-002` (read-only v1 allow-list), `CTL-API-001`, `CTL-AUTHZ-001` |
| `THR-007` Tampered Windows agent or compromised dependency | `LOW` | `CTL-SC-001`, `CTL-DEP-001`, `CTL-FILE-001` |
| `THR-008` Stale snapshot misleads financial decisions | `LOW` | `CTL-ERR-001`, `CTL-LOG-001`, `CTL-AI-003` (`data_as_of` on every response) |

All 18 control domains (`AUTH`, `AUTHZ`, `SESSION`, `INPUT`, `API`, `FILE`, `FRONTEND`, `CRYPTO`, `SECRETS`, `CONFIG`, `DATA`, `ERROR_HANDLING`, `LOGGING`, `SUPPLY_CHAIN`, `DEPLOY`, `RECOVERY`, `AI_AGENT`, `GOVERNANCE`) are addressed in [security-baseline.yaml](security-baseline.yaml).

## Supply chain & vulnerability management

- **SBOM:** Required (`CYCLONEDX`, `PLANNED`) for cloud connector and 32-bit Windows agent.
- **Provenance:** Signed SLSA Level 2 provenance in GitHub Actions (`PLANNED`).
- **Dependencies:** Lockfiles required; Dependabot weekly PRs; CI blocks `HIGH` and `CRITICAL` CVEs.
- **Remediation SLA:** 7 days for Critical/High vulnerabilities; immediate connector pause if an active exploit cannot be patched.
- **Vulnerability disclosure:** Report security issues to `security@princecaleb.dev`.

## Approval status & resolved decisions

All blocking decisions are now resolved (`DEC-001`: AWS `eu-west-2` London; `DEC-002`: unsigned 32-bit pilot build with verified SHA-256 checksum; `DEC-003`: accounting confidentiality marked `APPLICABLE`, initial pilot restricted to synthetic/test `.QBW` files until written practice/client consent).

Remaining item before `APPROVED`:
- **`EVD-001`** — Explicit owner approval of `security-baseline.yaml` v0.1.0 (digest `dfc2436d925da0cce4ea088467ff585bff546bc3077fbccbbbc9512211ecda19`) and storing that digest in a protected CI secret.
