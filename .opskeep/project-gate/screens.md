# Screens

Navigation and screen inventory for **QuickBooks Desktop Connector** under Direction A (**Ledger Studio**), scoped for read-only v1 (PG-008, PG-017, PG-019).

## Navigation map

Desktop uses a persistent left sidebar (`240px`) with four top-level areas plus a bottom status pill showing laptop connection state (PG-008, PG-009):
1. **Client files** (Home / default view)
2. **Sync & laptop** (Windows agent pairing, online/offline state, sync schedule & history)
3. **Permissions** (Practice-wide read-only tool scopes and safety disclosures)
4. **Claude connection** (Connector URL, passkey sign-in status, pause/revoke)

Two standalone public-entry flows sit outside the sidebar:
- **Initial setup & pairing** (one-time link flow for passkey creation, disclosure acceptance, and laptop pairing)
- **Claude OAuth sign-in** (passkey sign-in & consent screen when connecting Claude web or mobile)

Two companion surfaces:
- **Windows tray window** (32-bit native tray utility on the accountant's laptop, PG-015)
- **Local operator dashboard** (`127.0.0.1` only on the operator's machine, PG-016)

---

## Screen inventory

### 1. Client files (Home)
- **Purpose:** Primary workspace showing all explicitly allow-listed `.QBW` client files and their sync freshness (PG-006, PG-009, PG-019).
- **Primary user job:** Verify at a glance which client books Claude can currently answer questions about and how fresh each snapshot is.
- **Layout:** Persistent left sidebar + header summary strip (laptop status, active client count, global Pause button) + responsive grid of elevated client cards (`1240px` max).
- **Key components:** Sidebar nav, laptop status badge, client file card (company name, `Data as of` timestamp, sync state icon + label, read-only badge, quick pause toggle), slide-over Client Detail Drawer (file path in mono, last 5 sync timestamps, remove-from-allow-list action with confirmation).
- **States:**
  - *Empty:* Explains how to register the first `.QBW` file from the Windows tray agent, with a clear 3-step guide.
  - *Loading:* Card skeleton placeholders matching card geometry.
  - *Error:* Plain-language banner explaining why status could not be loaded, with Retry.
  - *Populated:* Elevated cards sorted by most recently synced, with amber stale badges when older than threshold.
- **Entry / Exit:** Default route after sign-in; opens Client Detail Drawer or navigates via sidebar.

### 2. Sync & laptop
- **Purpose:** Manage the paired Windows laptop running QuickBooks Premier 2020 Accountant and monitor sync health (PG-003, PG-018).
- **Primary user job:** Confirm the Windows tray agent is paired, understand whether the laptop is online or offline, and troubleshoot QuickBooks certificate or locked-file issues.
- **Layout:** Left sidebar + two stacked elevated cards (Paired Laptop Card, Sync Rules & Recent Sync Log Card).
- **Key components:** Pairing code generator (time-limited, single-use), laptop online/offline indicator, sync mode summary (`Auto-sync open file every 10-15 min + manual 'Sync all'`, PG-018), plain-language troubleshooting accordion (QuickBooks Admin certificate popup, single-file-open rule, 32-bit agent check), unpair laptop danger action.
- **States:** Unpaired (shows pairing code + download/install steps), Paired & Online, Paired & Offline (explains Claude still answers using latest encrypted snapshots), Sync Error (plain-language cause + next step, PG-013).
- **Entry / Exit:** Sidebar item; linked from stale-data warnings on Client files.

### 3. Permissions
- **Purpose:** Control which read-only QuickBooks capabilities Claude is allowed to use across approved client files (PG-004, PG-007, PG-017).
- **Primary user job:** Review and toggle read-only permission groups (Reports, Invoices & Customers, Bills & Vendors, Chart of Accounts & General Ledger) with clear explanations of what Claude can and cannot do.
- **Layout:** Left sidebar + single-column stack of elevated permission cards + read-only guarantee notice.
- **Key components:** Permission switch rows (icon + plain-language description + state word), confirmation modal when widening access (PG-007), "Read-only v1" informational banner confirming Claude cannot modify or post to QuickBooks.
- **States:** Default (Reports + Invoices/Customers on; others selectable), Saving (disabled switch until server confirms), Error (reverts switch to previous state + Retry).
- **Entry / Exit:** Sidebar item; also reviewed during initial setup.

### 4. Claude connection
- **Purpose:** Connect Claude web and mobile to the private MCP connector and manage emergency pause/sign-out (PG-003, PG-007).
- **Primary user job:** Copy the private connector URL into Claude, verify last Claude sign-in, or immediately pause all Claude access.
- **Layout:** Left sidebar + elevated Connection Card + Danger Zone Card (Pause access).
- **Key components:** Copyable connector URL (`font.mono`), last Claude sign-in timestamp, passkey status, **Pause Claude access** confirmation dialog (stops access and signs Claude out immediately without deleting snapshots).
- **States:** Waiting for first Claude sign-in, Connected, Paused (banner across all screens showing Claude is paused and how to resume).
- **Entry / Exit:** Sidebar item; quick-action shortcut on mobile.

### 5. Initial setup & Claude OAuth sign-in (Standalone flows)
- **Purpose:** Guide the accountant through first-time disclosure acceptance, passkey registration, and subsequent Claude web/mobile OAuth sign-in.
- **Primary user job:** Sign in securely with a passkey and confirm what Claude is allowed to access.
- **Layout:** Centered single-column elevated card (`520px` max), no sidebar.
- **Key components:** Data-storage & AI-provider disclosure callout (explicitly explaining encrypted cloud snapshots of approved `.QBW` files), passkey button, single-use link expired/used error state (revealing no client details).
- **States:** Active, Submitting, Expired/Used link, Error with retry.
- **Entry / Exit:** Opened from setup link or Claude OAuth redirect; exits to Client files or back to Claude.

### 6. Windows tray window (Companion native UI)
- **Purpose:** Minimal on-laptop control panel for the 32-bit QBSDK sync agent (PG-015, PG-018).
- **Primary user job:** Register/unregister `.QBW` files, see live sync progress, click **Sync now / Sync all**, or pause syncing.
- **Layout:** Compact native window (`420px` wide) opened from Windows system tray icon.
- **Key components:** Paired status header, registered `.QBW` list with last-synced times and active-file badge, **Add currently open .QBW file** button (with confirmation), **Sync now / Sync all** primary button, **Pause sync** toggle.
- **States:** Unpaired, Idle (QB closed), Active (syncing open `.QBW`), Batch syncing (cycling through registered files when QB closed), Error (plain-language QB certificate or locked-file message, PG-013).
- **Entry / Exit:** Windows system tray icon.

### 7. Local operator dashboard (Companion operator UI)
- **Purpose:** Monitor all practice connectors from the operator's Mac (`127.0.0.1` only) without seeing any financial data or client names (PG-016).
- **Primary user job:** Verify connector health, last laptop sync time, 24h/all-time action counts, and pause a connector immediately if needed.
- **Layout:** Simple card grid matching Mail Connector's operator dashboard pattern.
- **Key components:** Practice connector status card (Working / Paused / Laptop offline / Ended / Not responding), last sync timestamp, action counts, Pause button with confirmation.
- **States:** Working, Paused, Offline, Problem/Not responding.
- **Entry / Exit:** Local CLI command on operator machine.
