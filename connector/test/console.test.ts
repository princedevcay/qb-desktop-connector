import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { hashToken, LocalAesGcmCipher } from "../src/crypto.ts";
import { OAuthService } from "../src/oauth.ts";
import { createConnectorApp } from "../src/server.ts";
import { MemoryConnectorStore } from "../src/store.ts";

describe("Practice Console (Ledger Studio) — Setup, Session & CSRF Suite", () => {
  const fixedNow = new Date("2026-12-03T10:40:00Z");
  let server: http.Server;
  let baseUrl = "";
  let store: MemoryConnectorStore;
  let sessionCookie = "";
  let csrfToken = "";

  before(async () => {
    const cipher = new LocalAesGcmCipher(crypto.randomBytes(32), "practice-console-test");
    store = new MemoryConnectorStore({
      practiceId: "practice-console-test",
      cipher,
      operatorTokenHash: hashToken("op_console_test_token_12345"),
    });
    store.registerCompany("acme_synthetic", "Acme Synthetic Ltd", fixedNow);
    const oauth = new OAuthService(store);
    const app = createConnectorApp({ baseUrl: "http://127.0.0.1", store, oauth, nowFn: () => fixedNow });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    assert(addr && typeof addr === "object");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("enforces single-use setup link, mandatory disclosure, HttpOnly cookie, and 410 on replay", async () => {
    const { setup_token } = store.createSetupLink(600_000, fixedNow);

    const getRes = await fetch(`${baseUrl}/setup/${setup_token}`);
    assert.equal(getRes.status, 200);
    const setupHtml = await getRes.text();
    assert.match(setupHtml, /Set up your QuickBooks Connector/);

    // Missing disclosure rejected
    const noCheck = await fetch(`${baseUrl}/setup/${setup_token}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "",
      redirect: "manual",
    });
    assert.equal(noCheck.status, 400);

    // Accepted disclosure creates HttpOnly session cookie
    const okPost = await fetch(`${baseUrl}/setup/${setup_token}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "accept_disclosure=yes",
      redirect: "manual",
    });
    assert.equal(okPost.status, 303);
    const setCookie = okPost.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    sessionCookie = setCookie.split(";")[0]!;

    // Replaying the same setup link returns 410 and reveals no client names
    const replay = await fetch(`${baseUrl}/setup/${setup_token}`);
    assert.equal(replay.status, 410);
    const replayText = await replay.text();
    assert(!replayText.includes("Acme Synthetic Ltd"));
  });

  it("renders Ledger Studio HTML with zero inline scripts/styles, dark-mode meta, and native <dialog>", async () => {
    const res = await fetch(`${baseUrl}/`, { headers: { Cookie: sessionCookie } });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<meta name="color-scheme" content="light dark"/);
    assert.match(html, /<dialog id="client-drawer"/);
    assert.match(html, /<dialog id="confirm-dialog"/);
    assert(!html.includes("style=\""), "No inline style attributes allowed under strict CSP");
    const csrfMatch = html.match(/data-csrf="([^"]+)"/);
    assert(csrfMatch && csrfMatch[1]);
    csrfToken = csrfMatch[1];

    const cssRes = await fetch(`${baseUrl}/assets/console.css`);
    assert.equal(cssRes.status, 200);
    const jsRes = await fetch(`${baseUrl}/assets/console.js`);
    assert.equal(jsRes.status, 200);
  });

  it("enforces CSRF on state-changing routes and allows authenticated console actions", async () => {
    // Missing CSRF token -> 403
    const noCsrf = await fetch(`${baseUrl}/api/permissions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ reports: true, invoices_customers: true, bills_vendors: true, accounts_gl: false }),
    });
    assert.equal(noCsrf.status, 403);

    // Valid CSRF token -> 200
    const okPerm = await fetch(`${baseUrl}/api/permissions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie, "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ reports: true, invoices_customers: true, bills_vendors: true, accounts_gl: false }),
    });
    assert.equal(okPerm.status, 200);
    const permJson = (await okPerm.json()) as { permissions: { bills_vendors: boolean } };
    assert.equal(permJson.permissions.bills_vendors, true);

    // Generate 10-minute pairing code
    const pairRes = await fetch(`${baseUrl}/api/pairing/code`, {
      method: "POST",
      headers: { Cookie: sessionCookie, "X-CSRF-Token": csrfToken },
    });
    assert.equal(pairRes.status, 200);
    const pairJson = (await pairRes.json()) as { pairing_code: string };
    assert(pairJson.pairing_code.length >= 16);

    // Console state returns company metadata
    const stateRes = await fetch(`${baseUrl}/api/console/state`, { headers: { Cookie: sessionCookie } });
    assert.equal(stateRes.status, 200);
    const stateJson = (await stateRes.json()) as { companies: Array<{ company_id: string }> };
    assert.equal(stateJson.companies[0]?.company_id, "acme_synthetic");

    // OAuth consent page renders for valid Claude redirect + PKCE and redirects with code on approval
    const verifier = crypto.randomBytes(48).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier, "ascii").digest("base64url");
    const q = new URLSearchParams({
      client_id: "claude-web",
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "xyz123",
    });
    const consentGet = await fetch(`${baseUrl}/oauth/authorize?${q}`, { headers: { Cookie: sessionCookie } });
    assert.equal(consentGet.status, 200);
    const consentHtml = await consentGet.text();
    assert.match(consentHtml, /Approve read-only access/);
    assert(!consentHtml.includes('style="'));

    const approvePost = await fetch(`${baseUrl}/oauth/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: sessionCookie },
      body: new URLSearchParams({
        csrf_token: csrfToken,
        client_id: "claude-web",
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "xyz123",
        decision: "approve",
      }),
      redirect: "manual",
    });
    assert.equal(approvePost.status, 303);
    const loc = approvePost.headers.get("location") ?? "";
    assert.match(loc, /^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?code=.+&state=xyz123$/);
  });

  it("CTL-AUTH-001: issues WebAuthn passkey registration options only after disclosure acceptance", async () => {
    const { setup_token } = store.createSetupLink(600_000, fixedNow);
    const noDisc = await fetch(`${baseUrl}/setup/${setup_token}/passkey/options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept_disclosure: false }),
    });
    assert.equal(noDisc.status, 400);

    const okOpt = await fetch(`${baseUrl}/setup/${setup_token}/passkey/options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept_disclosure: true }),
    });
    assert.equal(okOpt.status, 200);
    const data = (await okOpt.json()) as { challenge_id: string; options: { challenge: string; rp: { id: string } } };
    assert(data.challenge_id.length > 10);
    assert(data.options.challenge.length > 20);

    const jsRes = await fetch(`${baseUrl}/assets/passkey.js`);
    assert.equal(jsRes.status, 200);
  });

  it("CHG-002: 14-day pilot expiry automatically wipes snapshots, blocks access (410), and reports ended to operator", async () => {
    const expiredNow = new Date("2026-12-17T12:00:01Z");
    const cipher = new LocalAesGcmCipher(crypto.randomBytes(32), "pilot-expiry-test");
    const expStore = new MemoryConnectorStore({
      practiceId: "pilot-expiry-test",
      cipher,
      operatorTokenHash: hashToken("op_expiry_test_12345"),
      pilotEndsAt: "2026-12-17T12:00:00Z",
    });
    expStore.registerCompany("client_a", "Client A", new Date("2026-12-03T12:00:00Z"));
    const expApp = createConnectorApp({
      baseUrl: "http://127.0.0.1",
      store: expStore,
      oauth: new OAuthService(expStore),
      nowFn: () => expiredNow,
    });
    const expSrv = http.createServer(expApp);
    await new Promise<void>((r) => expSrv.listen(0, "127.0.0.1", () => r()));
    const addr = expSrv.address();
    assert(addr && typeof addr === "object");
    const expUrl = `http://127.0.0.1:${addr.port}`;
    try {
      const htmlRes = await fetch(`${expUrl}/`);
      assert.equal(htmlRes.status, 410);
      assert.match(await htmlRes.text(), /This pilot has ended/);

      const mcpRes = await fetch(`${expUrl}/mcp`, { method: "POST" });
      assert.equal(mcpRes.status, 410);

      const opRes = await fetch(`${expUrl}/operator/status`, {
        headers: { Authorization: "Bearer op_expiry_test_12345" },
      });
      assert.equal(opRes.status, 200);
      const opJson = (await opRes.json()) as { status: string; pilot_ended_wiped: boolean };
      assert.equal(opJson.status, "ended");
      assert.equal(opJson.pilot_ended_wiped, true);
    } finally {
      await new Promise<void>((r) => expSrv.close(() => r()));
    }
  });
});
