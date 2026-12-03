# Components

Core UI components for **QuickBooks Desktop Connector** under Direction A (**Ledger Studio**). All colours, radii, typography, spacing, and row heights reference [tokens.json](tokens.json).

## Character-carrying components

These three components define the product's visual identity and trust model:
1. **Client File Card** — elevated white surface (`color.surface`) on `color.bg`, `radius.md`, subtle border (`color.border`) and soft elevation. Displays company name, prominent `Data as of` timestamp (`font.mono`), icon+text freshness pill, and read-only badge.
2. **Freshness & Laptop Status Pill** — paired icon + explicit text (`Online`, `Laptop offline`, `Synced 8m ago`, `Stale — 2d ago`) using `color.success`, `color.warning`, or `color.danger` alongside unambiguous wording (PG-009, PG-014).
3. **Slide-Over Client Detail Drawer** — opens from the right on desktop (full-height sheet on mobile) so the accountant inspects `.QBW` path (`font.mono`), sync history, and removal controls without losing the client grid (PG-011).

---

## Navigation

### Left Sidebar (`AppSidebar`)
- **When to use:** All authenticated Practice Console screens on desktop (`>= 1024px`).
- **Variants:** Expanded (`240px`), Mobile Drawer (`< 1024px`).
- **States:** Default, active nav item (`color.primary` accent tint + bold `color.text`), focus-visible ring.
- **Tokens:** `color.surface`, `color.border`, `color.text`, `color.muted`, `color.primary`, `radius.sm`.

### Mobile Header Bar (`MobileHeader`)
- **When to use:** Viewports `< 1024px` to open the navigation drawer and display the global laptop status pill.
- **Tokens:** `color.surface`, `color.border`, `color.text`.

---

## Data display

### Client File Card (`ClientFileCard`)
- **When to use:** Client files home grid (one card per allow-listed `.QBW` company file, PG-006).
- **Variants:** Active, Stale (warning accent strip + clear message), Paused.
- **States:** Default, hover (gentle border emphasis), focus-visible, loading skeleton.
- **Tokens:** `color.surface`, `color.border`, `color.text`, `color.muted`, `color.warning`, `radius.md`, `font.sans`, `font.mono`.

### Status & Freshness Badge (`StatusBadge`)
- **When to use:** Sync status, laptop connectivity, permission state, and read-only indicators.
- **Variants:** `success` (`Synced` / `Online`), `warning` (`Stale` / `Laptop offline`), `danger` (`Sync failed` / `Paused`), `neutral` (`Read-only`).
- **Rule:** Must always include an icon (Lucide) and text label; never colour alone (PG-014).
- **Tokens:** `color.success`, `color.warning`, `color.danger`, `color.muted`, `radius.sm`.

### Sync Timeline Row (`SyncEventRow`)
- **When to use:** Inside the Client Detail Drawer and Sync & Laptop screen to show recent sync timestamps and outcomes (never financial figures, PG-007).
- **Tokens:** `color.border`, `color.text`, `color.muted`, `font.mono`, `density.row_height`.

---

## Forms & controls

### Primary, Secondary & Danger Buttons (`Button`)
- **When to use:** One primary button per screen (`color.primary` / `color.primary_contrast`); secondary outline buttons for routine actions; danger buttons (`color.danger`) strictly for Pause access, Unpair laptop, or Remove `.QBW` file (PG-007).
- **Sizes:** `md` (`40px` desktop, `44px` minimum touch height on mobile), `sm` (`34px` for secondary inline controls on desktop only).
- **States:** Default, hover, active, focus-visible, loading (spinner + disabled), disabled.
- **Tokens:** `color.primary`, `color.primary_contrast`, `color.danger`, `color.border`, `radius.sm`.

### Permission Switch Row (`PermissionToggle`)
- **When to use:** Permissions screen and initial setup to toggle read-only QuickBooks tool groups.
- **States:** On (with visible `"Allowed"` label), Off (`"Off"` label), Saving (locked until server confirms), Error (reverts to previous confirmed state with inline error + retry).
- **Tokens:** `color.surface`, `color.border`, `color.primary`, `color.text`, `color.muted`, `radius.md`.

### Copyable Field (`CopyField`)
- **When to use:** Connector URL and one-time laptop pairing code.
- **States:** Default, copied confirmation (`"Copied"` for 2s with check icon).
- **Tokens:** `color.bg`, `color.border`, `color.text`, `font.mono`, `radius.sm`.

---

## Feedback

### Plain-Language Alert Banner (`AlertBanner`)
- **When to use:** Paused-access banner, laptop-offline notice, sync failure explanations, and disclosure notices before setup (PG-013).
- **Variants:** `info`, `warning`, `danger`, `success`.
- **Rule:** Always pairs an icon, plain-language explanation, and an explicit next step or Retry button.
- **Tokens:** `color.surface`, `color.warning`, `color.danger`, `color.success`, `color.primary`, `radius.md`.

### Empty State (`EmptyState`)
- **When to use:** When zero `.QBW` files are registered yet or no sync events exist.
- **Tokens:** `color.surface`, `color.border`, `color.text`, `color.muted`, `radius.md`.

---

## Overlays

### Slide-Over Detail Drawer (`DetailDrawer`)
- **When to use:** Inspecting a single client `.QBW` file's sync history, path, and allow-list removal without leaving the Client files grid.
- **States:** Open (focus trapped, `Esc` closes), closing.
- **Tokens:** `color.surface`, `color.border`, `color.text`, `radius.lg`.

### High-Stakes Confirmation Dialog (`ConfirmDialog`)
- **When to use:** Required before pausing Claude access, widening permissions, unpairing the laptop, or removing a client `.QBW` file (PG-007).
- **Rule:** States clearly what will happen (e.g. whether encrypted snapshots are kept or deleted) and labels the confirm button with the exact verb (e.g. `"Pause Claude access"`, `"Remove client file"`).
- **Tokens:** `color.surface`, `color.border`, `color.danger`, `color.primary`, `color.text`, `radius.lg`.
