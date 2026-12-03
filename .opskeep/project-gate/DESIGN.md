# QuickBooks Desktop Connector: Design

This file is the source of truth for UI work. Read it before creating or changing any screen.

## 1. Product

QuickBooks Desktop Connector gives an accounting practice a private, standalone cloud MCP connector and a lightweight 32-bit Windows tray agent so an accountant using QuickBooks Premier 2020 Accountant on a personal Windows laptop can query multiple approved clients' books from Claude web and mobile 24/7, even when the laptop is off (PG-003, PG-005). Version 1 is strictly read-only, exposing Composio-aligned QuickBooks query and report tools across explicitly allow-listed `.QBW` company files, with every response labelled by company name and last-synced timestamp (PG-004, PG-006, PG-009, PG-017).

## 2. Direction: A — Ledger Studio

**Tagline:** Calm, elevated blue cards built for multi-client clarity.

**Why it fits:** Accounting work across multiple client `.QBW` files is high-stakes and repeated daily. Elevated white cards on a cool slate-blue canvas with a persistent left sidebar make it immediately clear which client files are connected, how fresh each file's sync is, and what Claude is allowed to read — feeling trustworthy, premium, and approachable rather than like a developer console (PG-008, PG-011, PG-019).

**What it is not:** It is not an accounting ledger editor, a report viewer, or a developer console. Accounting Q&A happens inside Claude; the web console manages approved client files, sync health, permissions, pairing, and Claude sign-in (PG-013, PG-019).

## 3. Foundation

| Item | Decision |
|---|---|
| Theme | Light-first with dark mode support, follows device preference (PG-012) |
| Navigation | Persistent left sidebar on desktop; collapses to mobile drawer (PG-008, PG-010) |
| Content width | Centered fluid, 1240px max |
| Density | Comfortable medium |
| Corner radius | 12px (`radius.md`) |
| Typography | Plus Jakarta Sans (`font.sans`); IBM Plex Mono (`font.mono`) for timestamps, company IDs, and `.QBW` file paths |
| Primary interaction | Elevated client cards + slide-over detail and permission drawer (PG-011, PG-019) |
| Mobile strategy | Quick-action cards for sync status, pause, and Claude sign-in (PG-010) |
| Animation | Gentle state transitions only (respects `prefers-reduced-motion`) |
| Icons | Lucide |

## 4. Rules

1. Version 1 is read-only: never expose write toggles, draft queues, or ledger-posting controls without reopening PG-017.
2. Never display raw accounting figures, invoices, balances, or client transaction rows in the web console, Windows tray, or operator dashboard. Financial Q&A happens only inside Claude (PG-007, PG-016, PG-019).
3. Every client card, detail drawer, and Claude tool response must show the approved company name and its last-synced timestamp (`Data as of ...`), plus a clear stale-data warning when the snapshot is older than the threshold (PG-006, PG-009).
4. Never sync or list an unregistered `.QBW` file automatically; adding or removing a client `.QBW` file requires explicit confirmation (PG-006, PG-007).
5. Use elevated cards (`color.surface` on `color.bg` with `color.border`) for client files and sync health summaries; use a slide-over drawer for per-client permissions and sync details so the client list stays visible (PG-011, PG-019).
6. Keep one clear primary button per view (`color.primary` with `color.primary_contrast`). Use `color.danger` only for pause/revoke actions, destructive removals, and sync failures (PG-007, PG-011).
7. Show connection, laptop online/offline, and sync states with words and an icon — never by colour alone (PG-014).
8. Require explicit confirmation before widening permissions, adding/removing a client `.QBW` file, or pausing Claude access (PG-007).
9. Avoid raw `QBXML`, `QBXMLRP2`, `COM`, `OAuth`, or `MCP` jargon in accountant-facing screens; explain offline-laptop or QuickBooks Application Certificate errors in plain steps with a Retry action (PG-013).
10. Keep the Windows tray UI minimal: paired status, registered `.QBW` files with last-synced times, one-click **Sync now / Sync all**, and a **Pause** toggle (PG-015, PG-018).
11. Keep the local operator status dashboard strictly free of financial figures and client names, exposing only connector health, last laptop sync, activity counts, and instant pause (PG-016).
12. Respect `prefers-reduced-motion` and keep all motion limited to brief state transitions (PG-014).

## 5. Do and don't

| Do | Don't |
|---|---|
| Show `"Acme Ltd — Synced 8 mins ago"` with a green check icon and a clear `"Laptop offline"` badge when closed. | Show raw error codes like `0x80040408` or omit when the data was last updated. |
| Say `"Claude can read reports and invoices for 4 approved client files. It cannot change or post anything."` | Show a raw list of MCP tool slugs or QBXML query names on setup screens. |
| Put per-client permission switches and sync logs inside a slide-over drawer while keeping the client grid visible. | Build a full accounting UI or show invoice/P&L tables inside the web console. |

## 6. Tokens

All colour (light and dark), radius, typography, spacing, and density values live in [tokens.json](tokens.json). Always reference token names; do not hardcode hex colours or pixel radii in components.

## 7. Change process

Do not edit these sealed files by hand. To change any design or product decision, reopen it with `gate.py reopen --id PG-XXX --reason "<reason>"`, re-confirm on the dashboard, update only the affected docs, and run `gate.py seal`.
