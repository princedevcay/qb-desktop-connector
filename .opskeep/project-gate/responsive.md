# Responsive Behaviour

Responsive rules for **QuickBooks Desktop Connector** following **PG-008** (persistent left sidebar on desktop) and **PG-010** (desktop + quick-action mobile experience).

## Breakpoints

| Name | Width | Layout behaviour |
|---|---|---|
| Mobile | `< 640px` | Single column, top mobile header + slide-out nav drawer, quick-action priority |
| Tablet | `640px – 1023px` | Collapsible nav drawer, 2-column client card grid, full-height detail sheet |
| Desktop | `>= 1024px` | Persistent `240px` left sidebar, 2–3 column client card grid (`1240px` max content width), right slide-over drawer (`440px`) |

## Navigation adaptation

- **Desktop (`>= 1024px`):** Persistent left sidebar with the 4 primary sections and a pinned laptop online/offline indicator at the bottom (PG-008).
- **Mobile & Tablet (`< 1024px`):** Sidebar collapses into a top header bar with a labelled menu button (`44x44px`) that opens a slide-out navigation drawer. The laptop status badge stays visible in the top header without opening the menu.

## Screen-by-screen mobile adaptation (Quick-action strategy, PG-010)

The accountant uses Claude mobile on the move and opens the web console on a phone for quick checks and safety actions rather than heavy configuration:
- **Client files (Home):** Stacked single-column cards showing company name, `Data as of` timestamp, and freshness badge. Global **Pause Claude access** stays reachable at the top of the view.
- **Client Detail Drawer:** Opens as a full-screen bottom/side sheet on `< 640px` with a sticky top close button (`44x44px`).
- **Sync & laptop:** Leads with the laptop online/offline status card and recent sync timestamps; pairing instructions collapse into an expandable card since pairing happens on the Windows laptop.
- **Permissions:** Full-width switch rows with generous vertical padding (`>= 56px` row height) and confirmation modals adapted to full-width stacked action buttons.
- **Claude connection & OAuth sign-in:** Single-column full-width passkey sign-in and one-tap **Copy connector URL** / **Pause access** actions.

## Touch targets & readability

- Minimum interactive target size on touch viewports: **`44 x 44px`** for all buttons, switches, drawer close buttons, and nav items.
- Minimum body font size: `15px` (`16px` on form inputs to prevent iOS Safari auto-zoom).
- Mono values (`.QBW` paths, connector URLs) wrap cleanly with `overflow-wrap: anywhere` inside bounded containers so mobile views never scroll horizontally.

## Slow or patchy network behaviour

Because the accountant may check sync status or sign in on mobile data while on the move:
- Keep payloads small (metadata and timestamps only; no financial data).
- Show card skeletons while loading and keep last-known sync timestamps visible until refreshed.
- Every network failure shows a plain-language retry banner without losing form state or falsely flipping a permission switch (PG-013).
