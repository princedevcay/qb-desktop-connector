(() => {
  const root = document.getElementById("console-app");
  if (!root) return;

  const csrfToken = root.dataset.csrf || "";
  const liveRegion = document.getElementById("live-status");
  const sidebar = document.getElementById("app-sidebar");
  const menuBtn = document.getElementById("mobile-menu-btn");
  const detailDialog = document.getElementById("client-drawer");
  const confirmDialog = document.getElementById("confirm-dialog");

  let appState = null;
  let activeView = "clients";
  let pendingConfirmAction = null;

  function announce(message) {
    if (liveRegion) liveRegion.textContent = message;
  }

  function formatRelative(iso) {
    if (!iso) return "Not synced yet";
    const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 48) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
  }

  async function api(path, opts = {}) {
    const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    if (opts.method && opts.method !== "GET") {
      headers["X-CSRF-Token"] = csrfToken;
    }
    const res = await fetch(path, { ...opts, headers, credentials: "same-origin" });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      throw new Error("Your session has expired. Please sign in again.");
    }
    if (!res.ok) {
      throw new Error(data.error || "Something went wrong. Please try again.");
    }
    return data;
  }

  function openConfirm({ title, body, confirmLabel, danger = true, onConfirm }) {
    document.getElementById("confirm-title").textContent = title;
    document.getElementById("confirm-body").textContent = body;
    const okBtn = document.getElementById("confirm-ok-btn");
    okBtn.textContent = confirmLabel;
    okBtn.className = danger ? "btn danger" : "btn primary";
    pendingConfirmAction = onConfirm;
    confirmDialog.showModal();
  }

  if (confirmDialog) {
    confirmDialog.addEventListener("close", async () => {
      const choice = confirmDialog.returnValue;
      confirmDialog.returnValue = "";
      const action = pendingConfirmAction;
      pendingConfirmAction = null;
      if (choice === "confirm" && typeof action === "function") {
        await action();
      }
    });
  }

  if (detailDialog) {
    detailDialog.addEventListener("close", () => {
      detailDialog.returnValue = "";
    });
  }

  function renderLaptopPill(targetEl) {
    if (!targetEl || !appState) return;
    if (appState.paused) {
      targetEl.className = "badge danger";
      targetEl.textContent = "Paused — Claude signed out";
      return;
    }
    if (!appState.last_laptop_heartbeat_at) {
      targetEl.className = "badge warning";
      targetEl.textContent = "Laptop not paired yet";
      return;
    }
    const mins = Math.round((Date.now() - Date.parse(appState.last_laptop_heartbeat_at)) / 60000);
    if (mins <= 20) {
      targetEl.className = "badge success";
      targetEl.textContent = "Laptop online";
    } else {
      targetEl.className = "badge warning";
      targetEl.textContent = `Laptop offline (${formatRelative(appState.last_laptop_heartbeat_at)})`;
    }
  }

  function openClientDrawer(company) {
    document.getElementById("drawer-title").textContent = company.company_name;
    document.getElementById("drawer-company-id").textContent = company.company_id;
    document.getElementById("drawer-synced").textContent = company.last_synced_at
      ? `${formatRelative(company.last_synced_at)} (${company.last_synced_at})`
      : "Waiting for first sync from your Windows laptop";
    const removeBtn = document.getElementById("drawer-remove-btn");
    removeBtn.onclick = () => {
      detailDialog.close();
      openConfirm({
        title: `Remove ${company.company_name}?`,
        body: "Claude will no longer be able to answer questions about this company, and its encrypted snapshot will be deleted immediately. Your local QuickBooks file is untouched.",
        confirmLabel: "Remove client file",
        danger: true,
        onConfirm: async () => {
          await api(`/api/clients/${encodeURIComponent(company.company_id)}`, { method: "DELETE" });
          announce(`${company.company_name} removed and encrypted snapshot deleted.`);
          await loadState();
        },
      });
    };
    detailDialog.showModal();
  }

  function renderClientsView() {
    const grid = document.getElementById("clients-grid");
    const empty = document.getElementById("clients-empty");
    grid.replaceChildren();
    if (!appState.companies.length) {
      empty.classList.remove("hidden");
      return;
    }
    empty.classList.add("hidden");
    for (const c of appState.companies) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "card client-card";
      const badgeClass = c.stale_warning ? "warning" : "success";
      const badgeText = !c.last_synced_at
        ? "Waiting for first sync"
        : c.stale_warning
          ? `Stale — ${formatRelative(c.last_synced_at)}`
          : `Synced ${formatRelative(c.last_synced_at)}`;

      const head = document.createElement("div");
      head.className = "client-card-head";
      const nameEl = document.createElement("h2");
      nameEl.className = "client-name";
      nameEl.textContent = c.company_name;
      const badge = document.createElement("span");
      badge.className = `badge ${badgeClass}`;
      badge.textContent = badgeText;
      head.append(nameEl, badge);

      const meta = document.createElement("div");
      meta.className = "row";
      const idSpan = document.createElement("span");
      idSpan.className = "mono";
      idSpan.textContent = c.company_id;
      const roSpan = document.createElement("span");
      roSpan.className = "badge neutral";
      roSpan.textContent = "Read-only";
      meta.append(idSpan, roSpan);

      card.append(head, meta);
      card.addEventListener("click", () => openClientDrawer(c));
      grid.append(card);
    }
  }

  function renderPermissionsView() {
    const list = document.getElementById("permissions-list");
    list.replaceChildren();
    const defs = [
      { key: "reports", title: "Financial reports", desc: "Profit & Loss, Balance Sheet, Trial Balance, General Ledger, and AR/AP Aging." },
      { key: "invoices_customers", title: "Invoices & customers", desc: "Customer list, open balances, invoice lists, and invoice details." },
      { key: "bills_vendors", title: "Bills & vendors", desc: "Vendor list, unpaid bills, due dates, and bill details." },
      { key: "accounts_gl", title: "Chart of Accounts & journal entries", desc: "Account balances and journal entry lookups." },
    ];
    for (const d of defs) {
      const enabled = Boolean(appState.permissions[d.key]);
      const row = document.createElement("div");
      row.className = "perm-row";
      const left = document.createElement("div");
      const t = document.createElement("p");
      t.className = "perm-title";
      t.textContent = d.title;
      const desc = document.createElement("p");
      desc.className = "perm-desc";
      desc.textContent = d.desc;
      left.append(t, desc);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "switch-btn";
      btn.setAttribute("role", "switch");
      btn.setAttribute("aria-checked", String(enabled));
      btn.textContent = enabled ? "Allowed" : "Off";

      btn.addEventListener("click", () => {
        const nextVal = !enabled;
        const applyChange = async () => {
          btn.disabled = true;
          try {
            const nextPerms = { ...appState.permissions, [d.key]: nextVal };
            await api("/api/permissions", { method: "PATCH", body: JSON.stringify(nextPerms) });
            announce(`${d.title} ${nextVal ? "allowed" : "turned off"}.`);
            await loadState();
          } catch (err) {
            announce(err.message);
            btn.disabled = false;
          }
        };
        if (nextVal) {
          openConfirm({
            title: `Allow Claude to read ${d.title.toLowerCase()}?`,
            body: "Claude will be able to read this category across your approved client files. Version 1 remains strictly read-only.",
            confirmLabel: `Allow ${d.title}`,
            danger: false,
            onConfirm: applyChange,
          });
        } else {
          applyChange();
        }
      });

      row.append(left, btn);
      list.append(row);
    }
  }

  function renderAll() {
    if (!appState) return;
    renderLaptopPill(document.getElementById("sidebar-laptop-pill"));
    renderLaptopPill(document.getElementById("mobile-laptop-pill"));

    const pausedBanner = document.getElementById("paused-banner");
    pausedBanner.classList.toggle("hidden", !appState.paused);

    document.getElementById("connector-url-text").textContent = appState.connector_url;
    document.getElementById("last-claude-signin").textContent = appState.last_claude_sign_in_at
      ? formatRelative(appState.last_claude_sign_in_at)
      : "Not signed in yet";
    document.getElementById("laptop-last-seen").textContent = appState.last_laptop_heartbeat_at
      ? `${formatRelative(appState.last_laptop_heartbeat_at)} (${appState.last_laptop_heartbeat_at})`
      : "No laptop paired yet";

    renderClientsView();
    renderPermissionsView();
  }

  async function loadState() {
    const errBanner = document.getElementById("error-banner");
    errBanner.classList.add("hidden");
    try {
      appState = await api("/api/console/state");
      renderAll();
    } catch (err) {
      document.getElementById("error-banner-text").textContent = err.message;
      errBanner.classList.remove("hidden");
    }
  }

  function switchView(view) {
    activeView = view;
    for (const sec of document.querySelectorAll("[data-view-panel]")) {
      sec.classList.toggle("hidden", sec.dataset.viewPanel !== view);
    }
    for (const btn of document.querySelectorAll("[data-view-nav]")) {
      if (btn.dataset.viewNav === view) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
    if (sidebar) sidebar.classList.remove("open");
  }

  for (const btn of document.querySelectorAll("[data-view-nav]")) {
    btn.addEventListener("click", () => switchView(btn.dataset.viewNav));
  }

  if (menuBtn && sidebar) {
    menuBtn.addEventListener("click", () => sidebar.classList.toggle("open"));
  }

  const pairBtn = document.getElementById("generate-pair-btn");
  if (pairBtn) {
    pairBtn.addEventListener("click", async () => {
      pairBtn.disabled = true;
      try {
        const res = await api("/api/pairing/code", { method: "POST" });
        document.getElementById("pairing-code-output").textContent = res.pairing_code;
        document.getElementById("pairing-code-box").classList.remove("hidden");
        announce("New 10-minute laptop pairing code generated.");
      } catch (err) {
        announce(err.message);
      } finally {
        pairBtn.disabled = false;
      }
    });
  }

  const copyUrlBtn = document.getElementById("copy-url-btn");
  if (copyUrlBtn) {
    copyUrlBtn.addEventListener("click", async () => {
      const txt = document.getElementById("connector-url-text").textContent;
      if (navigator.clipboard) await navigator.clipboard.writeText(txt);
      copyUrlBtn.textContent = "Copied";
      announce("Connector address copied.");
      setTimeout(() => { copyUrlBtn.textContent = "Copy address"; }, 2000);
    });
  }

  for (const pauseBtn of document.querySelectorAll("[data-pause-trigger]")) {
    pauseBtn.addEventListener("click", () => {
      openConfirm({
        title: "Pause Claude access?",
        body: "This signs Claude out immediately and stops laptop syncing. None of your QuickBooks files are changed.",
        confirmLabel: "Pause Claude access",
        danger: true,
        onConfirm: async () => {
          await api("/api/pause", { method: "POST" });
          announce("Claude access paused immediately.");
          await loadState();
        },
      });
    });
  }

  const retryBtn = document.getElementById("error-retry-btn");
  if (retryBtn) retryBtn.addEventListener("click", () => loadState());

  switchView(activeView);
  loadState();
})();
