# GUI Handoff

**Status:** Pre-build specification (`NOT BUILT`).  
**Design source of truth:** [.opskeep/project-gate/DESIGN.md](.opskeep/project-gate/DESIGN.md) (Direction A — Ledger Studio) and [.opskeep/project-gate/tokens.json](.opskeep/project-gate/tokens.json).  
**Security source of truth:** [security-baseline.yaml](security-baseline.yaml).

This document is framework-, vendor-, and agent-neutral. All capabilities below are **`NOT BUILT`** until `GATE-001` is approved and implementation evidence is observed.

## Implementation boundary (strict)

Interface implementers may implement presentation and approved client-side behaviour only. Implementers **must not** silently change backend contracts, OAuth/passkey authentication, company allow-list authorization, KMS encryption, data classification/retention, read-only v1 enforcement, audit logging, infrastructure, or approval gates. Any UI need that crosses those boundaries requires a documented `CHG-*` proposal and re-approval.

## Routes & navigation

Desktop (`>= 1024px`) uses a persistent left sidebar (`240px`) collapsing to a mobile drawer (`< 1024px`). Two standalone flows render without the sidebar.

| Route | Purpose | Auth required |
|---|---|---|
| `/setup/:token` | One-time setup: cloud/AI disclosure, passkey registration, initial pairing code | Single-use setup token |
| `/oauth/authorize` | Claude web/mobile OAuth 2.1 + PKCE sign-in and consent with passkey | Passkey |
| `/clients` | **Home:** Elevated grid of allow-listed `.QBW` files, `Data as of` freshness, slide-over detail drawer | Passkey session |
| `/sync` | Paired Windows laptop status, 10-min pairing code generator, sync schedule & plain-language troubleshooting | Passkey session |
| `/permissions` | Practice-wide read-only QuickBooks permission toggles (with confirmation on widening) | Passkey session |
| `/connection` | Copyable MCP connector URL, last Claude sign-in, and emergency **Pause Claude access** | Passkey session |

Companion surfaces:
- **32-bit Windows Tray Window** (`CMP-003`): Paired status, registered `.QBW` list, **Add currently open .QBW file**, **Sync now / Sync all**, **Pause sync**.
- **Local Operator Dashboard** (`CMP-006`, `127.0.0.1` only): Practice connector health, last laptop sync, action counts, and instant pause.

## Backend API & event contracts (planned)

| Endpoint | Role | Purpose |
|---|---|---|
| `GET /api/clients` | Accountant (`ID-001`) | Returns allow-listed `company_id`, `company_name`, `data_as_of`, `sync_status`, `stale_flag` (never financial figures). |
| `DELETE /api/clients/:companyId` | Accountant (`ID-001`) | Removes `.QBW` from allow-list and triggers cryptographic wipe of its encrypted snapshot. |
| `POST /api/pairing/code` | Accountant (`ID-001`) | Issues 10-minute single-use pairing code for the Windows tray agent. |
| `GET /api/permissions` / `PATCH /api/permissions` | Accountant (`ID-001`) | Reads/updates read-only QuickBooks tool groups (Reports, Invoices & Customers, Bills & Vendors, Accounts & GL). |
| `POST /api/pause` | Accountant (`ID-001`) | Immediately pauses Claude & agent access and revokes all active tokens. |
| `POST /sync/upload` | Windows Agent (`ID-002`) | Accepts schema-validated, SHA-256-verified compressed JSON snapshot for one registered `company_id`. |
| `POST /mcp` | Claude (`ID-003`) | Serves read-only Composio-aligned QuickBooks MCP tools (`list_companies`, `query_*`, `get_*_report`). |
| `GET /operator/status`, `POST /operator/pause` | Operator (`ID-004`) | Aggregate health/counts and emergency pause; zero financial data or client names. |

## UI capability matrix

| Capability | State | Evidence / Gap |
|---|---|---|
| Setup flow, disclosure & passkey registration | `NOT BUILT` | Blocked on `GATE-001` (`development_lock: LOCKED`) |
| Claude OAuth 2.1 + PKCE sign-in screen | `NOT BUILT` | Blocked on `GATE-001` |
| Client files grid, freshness pills & detail drawer | `NOT BUILT` | Blocked on `GATE-001` |
| Sync & laptop pairing + troubleshooting view | `NOT BUILT` | Blocked on `GATE-001` |
| Read-only permissions toggles & confirmation modal | `NOT BUILT` | Blocked on `GATE-001` |
| Emergency pause & token revocation UI | `NOT BUILT` | Blocked on `GATE-001` |
| 32-bit Windows tray agent UI | `NOT BUILT` | Blocked on `GATE-001` |
| Local operator status dashboard | `NOT BUILT` | Blocked on `GATE-001` |

## Required states, tokens & accessibility

- **States:** Every view must implement `loading` (skeletons), `empty`, `error` (plain-language + Retry, never raw QBXML/HTTP errors), `success`, `disabled`, `unauthorized`, and `session-expired` (redirect to passkey sign-in).
- **Tokens (examples from approved `tokens.json`):** `color.bg` (`#f4f7fb`), `color.surface` (`#ffffff`), `color.primary` (`#1d4ed8`), `color.text` (`#141d2e`), `radius.md` (`12px`), `font.sans` (`Plus Jakarta Sans`), `font.mono` (`IBM Plex Mono`). Dark mode uses `color_dark` tokens.
- **Accessibility:** WCAG 2.2 AA (`4.5:1` text contrast, keyboard-only operation, focus trapping in drawers/dialogs, `>= 44x44px` mobile touch targets, `prefers-reduced-motion`, and status always paired with icon + text).
