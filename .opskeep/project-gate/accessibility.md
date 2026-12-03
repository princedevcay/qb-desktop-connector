# Accessibility

Accessibility requirements for **QuickBooks Desktop Connector** under **PG-014** (WCAG 2.2 AA baseline) and **PG-012** (light-first with WCAG AA dark mode).

## Contrast & colour

- All text, muted text, and button text pairs must use the validated light and dark token pairs in [tokens.json](tokens.json), which meet at least **4.5:1** contrast for normal text and **3:1** for large text and UI boundaries.
- Never communicate status by colour alone (PG-014). Every sync freshness pill, laptop online/offline badge, permission switch, and error alert must pair colour with an explicit text label and a distinct Lucide icon.
- `color.danger` is reserved strictly for failures and destructive/pause actions so urgent states remain unmistakable.

## Keyboard navigation & focus

- Every interactive control (sidebar links, client cards, permission switches, drawer close buttons, confirmation modals, copy buttons) must be reachable and operable via keyboard (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`).
- Provide a visible skip-to-content link as the first focusable element on every page.
- Visible focus ring on all focusable elements (`2px solid` high-contrast ring with `2px` offset, never `outline: none` without a replacement).
- Slide-over drawers (`DetailDrawer`) and confirmation modals (`ConfirmDialog`) must trap focus while open, close on `Escape`, and return focus to the triggering element on close.

## Semantics, labels & announcements

- Use semantic landmarks (`<nav>`, `<main>`, `<header>`) and a logical heading hierarchy (`h1` per screen, no skipped levels).
- Every form control, toggle switch (`role="switch"` with `aria-checked`), and icon-only button must have an accessible name (`<label>` or `aria-label`).
- Announce async state changes (copied confirmation, permission saved, sync status refreshed, error banners) via `aria-live="polite"` (or `aria-live="assertive"` for blocking errors).
- Explain errors in plain language with a concrete next step and retry action — never raw status codes or QBXML exceptions (PG-013).

## Motion & preferences

- Honour `prefers-reduced-motion: reduce`: disable slide-over transitions and hover motion, keeping only instant state changes.
- Honour `prefers-color-scheme: dark` using `color_dark` tokens in [tokens.json](tokens.json).

## Pre-release verification checklist

Before any release or pilot go-live:
1. Complete a full keyboard-only pass across setup, Claude sign-in, client list, detail drawer, permission toggle, and pause confirmation.
2. Verify focus trapping and focus restoration on the Client Detail Drawer and Confirmation Dialog.
3. Verify light and dark mode contrast against [tokens.json](tokens.json) and confirm zero colour-only status indicators.
4. Test at `375px` mobile width with `200%` browser zoom: zero horizontal overflow and all touch targets `>= 44x44px`.
5. Run a screen-reader check (VoiceOver on macOS/iOS) on the setup disclosure, passkey sign-in, and permission switches.
