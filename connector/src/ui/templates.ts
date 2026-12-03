function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderPracticeConsoleHtml(csrfToken: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>QuickBooks Desktop Connector — Practice Console</title>
  <link rel="stylesheet" href="/assets/console.css" />
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <div id="live-status" class="hidden" aria-live="polite"></div>

  <header class="mobile-header">
    <button id="mobile-menu-btn" type="button" class="btn" aria-label="Open navigation">Menu</button>
    <span id="mobile-laptop-pill" class="badge neutral">Checking laptop…</span>
  </header>

  <div id="console-app" class="shell" data-csrf="${escapeHtml(csrfToken)}">
    <nav id="app-sidebar" class="sidebar" aria-label="Practice Console">
      <div class="brand">
        <p class="brand-title">QuickBooks Connector</p>
        <p class="brand-sub">Ledger Studio • Read-only v1</p>
      </div>
      <ul class="nav-list">
        <li><button type="button" class="nav-btn" data-view-nav="clients" aria-current="page">Client files</button></li>
        <li><button type="button" class="nav-btn" data-view-nav="sync">Sync &amp; laptop</button></li>
        <li><button type="button" class="nav-btn" data-view-nav="permissions">Permissions</button></li>
        <li><button type="button" class="nav-btn" data-view-nav="connection">Claude connection</button></li>
      </ul>
      <div class="sidebar-footer">
        <span id="sidebar-laptop-pill" class="badge neutral">Checking laptop…</span>
        <button type="button" class="btn danger" data-pause-trigger>Pause access</button>
      </div>
    </nav>

    <main id="main-content" class="main-wrap">
      <div id="paused-banner" class="banner danger hidden" role="alert">
        <div>
          <strong>Access is paused.</strong> Claude is signed out and laptop syncing is stopped. Ask your Opskeep administrator for a new setup link when you are ready to resume.
        </div>
      </div>

      <div id="error-banner" class="banner warning hidden" role="alert">
        <span id="error-banner-text">Could not load connector status.</span>
        <button id="error-retry-btn" type="button" class="btn">Retry</button>
      </div>

      <!-- 1. Client files (Home) -->
      <section data-view-panel="clients">
        <div class="page-header">
          <div>
            <h1>Client files</h1>
            <p class="page-sub">Only explicitly approved QuickBooks company files appear here. Accounting questions happen inside Claude.</p>
          </div>
          <button type="button" class="btn danger" data-pause-trigger>Pause Claude access</button>
        </div>

        <div id="clients-empty" class="card hidden">
          <h2>No client files approved yet</h2>
          <p class="page-sub">Open QuickBooks Premier 2020 Accountant on your Windows laptop, pair the tray helper from <strong>Sync &amp; laptop</strong>, and click <strong>Add currently open company file</strong>.</p>
        </div>

        <div id="clients-grid" class="card-grid"></div>
      </section>

      <!-- 2. Sync & laptop -->
      <section data-view-panel="sync" class="hidden">
        <div class="page-header">
          <div>
            <h1>Sync &amp; laptop</h1>
            <p class="page-sub">Auto-syncs whichever approved company file is open every 10–15 minutes, plus manual "Sync all" when QuickBooks is closed.</p>
          </div>
          <button id="generate-pair-btn" type="button" class="btn primary">Generate pairing code</button>
        </div>

        <div class="stack">
          <div class="card">
            <h2>Paired Windows laptop</h2>
            <p class="page-sub">Last seen: <span id="laptop-last-seen" class="mono">Checking…</span></p>
            <div id="pairing-code-box" class="copy-box hidden mt-12">
              <div>
                <strong>10-minute pairing code:</strong>
                <div id="pairing-code-output" class="mono"></div>
              </div>
              <span class="badge warning">Single use</span>
            </div>
          </div>

          <div class="card">
            <h2>Quick troubleshooting</h2>
            <ul>
              <li><strong>Laptop asleep or closed:</strong> Claude still answers using the latest encrypted snapshots and shows when each file last synced.</li>
              <li><strong>QuickBooks certificate prompt:</strong> Open the company file as QuickBooks Admin once and approve the Opskeep helper popup.</li>
              <li><strong>Switching client files:</strong> QuickBooks Desktop opens one file at a time; close QuickBooks and click <em>Sync all</em> in the tray helper to refresh all approved files.</li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 3. Permissions -->
      <section data-view-panel="permissions" class="hidden">
        <div class="page-header">
          <div>
            <h1>Permissions</h1>
            <p class="page-sub">Choose what Claude is allowed to read across your approved client files.</p>
          </div>
          <span class="badge success">Read-only v1 — Claude cannot edit books</span>
        </div>
        <div id="permissions-list" class="stack"></div>
      </section>

      <!-- 4. Claude connection -->
      <section data-view-panel="connection" class="hidden">
        <div class="page-header">
          <div>
            <h1>Claude connection</h1>
            <p class="page-sub">Add this private address as a Custom Connector in Claude web — it automatically works on Claude mobile too.</p>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <h2>Private connector address</h2>
            <div class="copy-box mt-12">
              <span id="connector-url-text" class="mono"></span>
              <button id="copy-url-btn" type="button" class="btn primary">Copy address</button>
            </div>
            <p class="page-sub mt-12">Last Claude sign-in: <strong id="last-claude-signin">Checking…</strong></p>
          </div>

          <div class="card">
            <h2>Emergency stop</h2>
            <p class="page-sub">Pause signs Claude out immediately and stops laptop syncing without touching your local QuickBooks files.</p>
            <button type="button" class="btn danger mt-12" data-pause-trigger>Pause Claude access</button>
          </div>
        </div>
      </section>
    </main>
  </div>

  <!-- Slide-Over Client Detail Drawer (native <dialog>) -->
  <dialog id="client-drawer" class="drawer" aria-labelledby="drawer-title">
    <div class="row">
      <h1 id="drawer-title" class="dialog-heading">Client details</h1>
      <form method="dialog"><button type="submit" class="btn" aria-label="Close details">Close</button></form>
    </div>
    <div>
      <p class="page-sub">Company ID</p>
      <p id="drawer-company-id" class="mono"></p>
    </div>
    <div>
      <p class="page-sub">Last synced</p>
      <p id="drawer-synced" class="mono"></p>
    </div>
    <div class="banner info">
      <span>Financial figures are never shown on this page — ask Claude directly on web or mobile.</span>
    </div>
    <div class="mt-auto">
      <button id="drawer-remove-btn" type="button" class="btn danger w-full">Remove from allow-list &amp; wipe snapshot</button>
    </div>
  </dialog>

  <!-- High-Stakes Confirmation Dialog (native <dialog>) -->
  <dialog id="confirm-dialog" aria-labelledby="confirm-title">
    <h1 id="confirm-title" class="dialog-heading">Confirm action</h1>
    <p id="confirm-body" class="page-sub"></p>
    <form method="dialog" class="dialog-actions">
      <button type="submit" value="cancel" class="btn" autofocus>Cancel</button>
      <button id="confirm-ok-btn" type="submit" value="confirm" class="btn danger">Confirm</button>
    </form>
  </dialog>

  <script src="/assets/console.js" defer></script>
</body>
</html>`;
}

export function renderSetupPageHtml(setupToken: string, isValid: boolean): string {
  if (!isValid) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>Setup link expired — QuickBooks Desktop Connector</title>
  <link rel="stylesheet" href="/assets/console.css" />
</head>
<body>
  <main class="setup-wrap">
    <div class="card">
      <h1>This setup link is no longer active</h1>
      <p class="page-sub">Setup links work once and expire automatically. Ask your Opskeep administrator for a fresh link to continue.</p>
    </div>
  </main>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>Set up QuickBooks Desktop Connector</title>
  <link rel="stylesheet" href="/assets/console.css" />
</head>
<body>
  <main class="setup-wrap">
    <div class="card stack">
      <h1>Set up your QuickBooks Connector</h1>
      <div class="banner info">
        <div>
          <strong>Before you begin:</strong> Only client QuickBooks files you explicitly approve on your Windows laptop will be synced as encrypted, read-only snapshots to your private AWS Ireland (eu-west-1) connector so Claude web and mobile can answer questions when your laptop is off. Claude cannot edit or post to your books in v1. At the end of the pilot, all stored snapshots are wiped automatically.
        </div>
      </div>
      <form method="POST" action="/setup/${escapeHtml(setupToken)}" class="stack">
        <label class="check-label">
          <input id="accept-disclosure" type="checkbox" name="accept_disclosure" value="yes" required class="check-input" />
          <span>I confirm my practice is authorised to connect these QuickBooks files, and I understand that encrypted read-only snapshots are stored in my private cloud connector and shared with Anthropic Claude when I ask a question.</span>
        </label>
        <button id="register-passkey-btn" type="button" data-setup-token="${escapeHtml(setupToken)}" class="btn primary">Register passkey &amp; open Practice Console</button>
        <p id="passkey-status" class="page-sub" aria-live="polite"></p>
      </form>
    </div>
  </main>
  <script src="/assets/passkey.js" defer></script>
</body>
</html>`;
}

export function renderSignInPageHtml(nextPath: string): string {
  const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>Sign in — QuickBooks Desktop Connector</title>
  <link rel="stylesheet" href="/assets/console.css" />
</head>
<body>
  <main class="setup-wrap">
    <div class="card stack">
      <h1>Sign in with your passkey</h1>
      <p class="page-sub">Use the passkey you registered during setup to open Practice Console or approve Claude access.</p>
      <button id="signin-passkey-btn" type="button" data-next="${escapeHtml(safeNext)}" class="btn primary">Sign in with passkey</button>
      <p id="signin-status" class="page-sub" aria-live="polite"></p>
    </div>
  </main>
  <script src="/assets/passkey.js" defer></script>
</body>
</html>`;
}

export function renderPilotEndedHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>Pilot ended — QuickBooks Desktop Connector</title>
  <link rel="stylesheet" href="/assets/console.css" />
</head>
<body>
  <main class="setup-wrap">
    <div class="card stack">
      <h1>This pilot has ended</h1>
      <p class="page-sub">Claude and laptop syncing have been signed out automatically, and all encrypted snapshots have been deleted. Your local QuickBooks files are untouched.</p>
      <p class="page-sub">Contact Prince Caleb at Opskeep if you would like to continue or start a full practice setup.</p>
    </div>
  </main>
</body>
</html>`;
}

export function renderOAuthConsentHtml(opts: {
  csrfToken: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state: string;
  companyCount: number;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>Approve Claude access — QuickBooks Desktop Connector</title>
  <link rel="stylesheet" href="/assets/console.css" />
</head>
<body>
  <main class="setup-wrap">
    <div class="card stack">
      <h1>Connect Claude to your QuickBooks Connector?</h1>
      <p class="page-sub">Claude is asking for <strong>read-only</strong> access to your ${opts.companyCount} approved client file(s) within the permissions set in Practice Console.</p>
      <div class="banner info">
        <span>Claude cannot edit, delete, or post anything to QuickBooks in v1. You can pause access immediately at any time.</span>
      </div>
      <form method="POST" action="/oauth/authorize" class="stack">
        <input type="hidden" name="csrf_token" value="${escapeHtml(opts.csrfToken)}" />
        <input type="hidden" name="client_id" value="${escapeHtml(opts.clientId)}" />
        <input type="hidden" name="redirect_uri" value="${escapeHtml(opts.redirectUri)}" />
        <input type="hidden" name="code_challenge" value="${escapeHtml(opts.codeChallenge)}" />
        <input type="hidden" name="code_challenge_method" value="${escapeHtml(opts.codeChallengeMethod)}" />
        <input type="hidden" name="state" value="${escapeHtml(opts.state)}" />
        <button type="submit" name="decision" value="approve" class="btn primary">Approve read-only access</button>
        <button type="submit" name="decision" value="deny" class="btn">Cancel</button>
      </form>
    </div>
  </main>
</body>
</html>`;
}
