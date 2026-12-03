# QuickBooks Desktop Connector — Project brief

A private, standalone MCP connector and lightweight Windows sync agent that lets an accountant reach multiple QuickBooks Desktop (Premier 2020 Accountant) client files from Claude web and mobile 24/7, with Composio-style QuickBooks tools and per-client permissions.

## The problem

**Constraint:** Accountants using QuickBooks Desktop (such as Premier 2020 Accountant on a personal Windows laptop) have no cloud API and Composio only supports QuickBooks Online, so Claude on web and mobile cannot reach their clients' books or work when the laptop is off.

**Evidence:** The user runs QuickBooks Premier 2020 Accountant on a personal Windows laptop for multiple client company files (.QBW). Composio's QuickBooks toolkit only connects to QuickBooks Online.

**Forces on the people served**

- Push: Having to be at the Windows laptop and manually open each client's QuickBooks Desktop file to look up invoices, bills, or financial reports.
- Pull: Ask Claude about any approved client's books (invoices, bills, P&L, balance sheet, general ledger, customers, vendors) from web or mobile 24/7, even when the laptop is off.
- Anxiety: Storing multiple clients' financial data in the cloud; accidentally syncing or mixing up two clients' .QBW files; Claude posting unreviewed write entries to a live ledger.
- Habit: Opening QuickBooks Premier 2020 Accountant on the Windows laptop and pulling reports or looking up transactions by hand.

**Already working or existing:** Opskeep Mail Connector pattern (private per-client cloud MCP, OAuth + passkey, AWS KMS, operator status/pause dashboard); Intuit local QuickBooks Desktop SDK (QBXMLRP2); Composio's QuickBooks Online tool set as functional reference

## The bet

We believe accountants on QuickBooks Desktop will use Claude on web and mobile across their clients if each .QBW file is explicitly allow-listed, encrypted in a private connector, and clearly shows when it was last synced, so we are betting a few weeks that this produces Accountants on QuickBooks Desktop can query approved clients' books from Claude web and mobile 24/7, with strict client separation and controlled permissions. We will watch time saved, retention or repeat use, and fewer errors or incidents.

**Outcomes**

- Accountants on QuickBooks Desktop can query approved clients' books from Claude web and mobile 24/7, with strict client separation and controlled permissions
- No client company file is synced or queried without explicit allow-listing and visible data-freshness timestamps

## Paths considered and rejected

- **Practice Desk: Structured, compact and table-led for high-volume practices.** — Feels more utilitarian and less warm/friendly; tighter rows require more care on mobile screens.
- **Quiet Vault: Minimal guided setup and sign-in, with everything else inside Claude.** — Faster to build and smaller attack surface, but harder to monitor sync health across many client .QBW files or review queued writes without a sidebar workspace.

## Intent

- **Product:** Private per-practice QuickBooks Desktop MCP connector + 32-bit Windows sync agent
- **Primary user:** Accountant managing multiple client .QBW files in QuickBooks Premier 2020 Accountant
- **Usage:** Daily, across desktop and mobile via Claude web/mobile
- **Primary job:** Query client invoices, bills, accounts, and financial reports 24/7 even when the laptop is off
- **Platform:** Cloud web console (desktop + mobile quick actions) + Windows 32-bit tray agent + Claude MCP

## Product character

- Trustworthy: 100%
- Premium: 85%
- Friendly: 80%
- Operational: 75%

## Chosen direction: Ledger Studio

Calm, elevated blue cards built for multi-client clarity.

Matches your friendly, trustworthy, premium choices with a left sidebar and elevated cards — making it effortless to see which client .QBW files are connected, when each last synced, and what Claude is allowed to do.

## Users & jobs

- **PG-005 Primary user: multi-client accountant** — An accountant running QuickBooks Premier 2020 Accountant on a personal Windows laptop across multiple client .QBW files, checking books daily at a desk and on the move.

## Project

- **PG-003 Standalone per-practice deployment with encrypted cloud sync** — Each accounting practice gets an isolated cloud MCP connector with a dedicated AWS KMS encrypted snapshot store, synced by a lightweight 32-bit Windows agent on the accountant's laptop so Claude web and mobile work 24/7 even when the laptop is off.
- **PG-004 Composio-aligned QuickBooks tool surface** — Expose Composio-style QuickBooks tools (customers, vendors, accounts, invoices, bills, journal entries, P&L, balance sheet, general ledger, aging, trial balance) plus list_companies for multi-client selection.
- **PG-017 Write tools scope for v1** — Read-only v1 (Recommended)

## Risks

- (high) Storing encrypted snapshots of multiple clients' financial books in the cloud raises security, retention, and regulatory obligations; must pass Opskeep/Elliot security gate before build.
- (high) QuickBooks Premier 2020 Accountant opens multiple client .QBW files; without strict company-ID locking, Claude or the sync agent could mix up client data.
- (med) QuickBooks Desktop 2020 is 32-bit Windows software; the local sync agent must be built as 32-bit (x86) to talk to QBXMLRP2 reliably.
- (med) Data freshness depends on the personal laptop being awake to sync; stale snapshots could mislead decisions unless 'Data as of' timestamps are prominent.

