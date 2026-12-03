import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import express, { type Request, type Response, type NextFunction } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { sha256Hex, verifyTokenHash } from "./crypto.ts";
import { createQuickBooksMcpServer } from "./mcp.ts";
import { OAuthService } from "./oauth.ts";
import {
  CompanyIdSchema,
  CompanySnapshotSchema,
  MAX_SYNC_PAYLOAD_BYTES,
  PermissionsSchema,
  STALE_THRESHOLD_MINUTES,
  SyncUploadRequestSchema,
} from "./schemas.ts";
import type { ConsoleSessionRecord, MemoryConnectorStore } from "./store.ts";
import {
  renderOAuthConsentHtml,
  renderPilotEndedHtml,
  renderPracticeConsoleHtml,
  renderSetupPageHtml,
  renderSignInPageHtml,
} from "./ui/templates.ts";

const currentDir =
  typeof __dirname === "string"
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));
const CONSOLE_CSS = fs.readFileSync(path.join(currentDir, "ui", "console.css"), "utf8");
const CONSOLE_JS = fs.readFileSync(path.join(currentDir, "ui", "console.js"), "utf8");
const PASSKEY_JS = fs.readFileSync(path.join(currentDir, "ui", "passkey.js"), "utf8");

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface AppOptions {
  baseUrl: string;
  store: MemoryConnectorStore;
  oauth: OAuthService;
  nowFn?: () => Date;
  rateLimitPerMinute?: number;
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const token = auth.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export function createConnectorApp(opts: AppOptions): express.Express {
  const app = express();
  const nowFn = opts.nowFn ?? (() => new Date());
  const rateLimitPerMinute = opts.rateLimitPerMinute ?? 120;

  // Strict security headers (CTL-FE-001)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  // Simple sliding-window rate limiter per IP (CTL-API-001)
  const hits = new Map<string, number[]>();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? "unknown";
    const nowMs = nowFn().getTime();
    const recent = (hits.get(key) ?? []).filter((t) => nowMs - t < 60_000);
    if (recent.length >= rateLimitPerMinute) {
      res.status(429).json({ error: "rate_limit_exceeded" });
      return;
    }
    recent.push(nowMs);
    hits.set(key, recent);
    next();
  });

  app.use(express.json({ limit: MAX_SYNC_PAYLOAD_BYTES }));
  app.use(express.urlencoded({ extended: false, limit: "64kb" }));

  // Static Practice Console assets (strict CSP: zero inline scripts or styles)
  app.get("/assets/console.css", (_req, res) => {
    res.type("text/css; charset=utf-8").send(CONSOLE_CSS);
  });

  app.get("/assets/console.js", (_req, res) => {
    res.type("application/javascript; charset=utf-8").send(CONSOLE_JS);
  });

  app.get("/assets/passkey.js", (_req, res) => {
    res.type("application/javascript; charset=utf-8").send(PASSKEY_JS);
  });

  // 14-day pilot expiry & auto-wipe guard (CHG-002, CTL-DATA-001)
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith("/operator/") || req.path.startsWith("/assets/")) {
      next();
      return;
    }
    const ended = await opts.store.enforcePilotExpiry(nowFn());
    if (ended) {
      if (req.path.startsWith("/api/") || req.path.startsWith("/mcp") || req.path.startsWith("/sync/") || req.path.startsWith("/oauth/token")) {
        res.status(410).json({ error: "pilot_ended", message: "This pilot has ended and stored snapshots have been wiped." });
      } else {
        res.status(410).type("text/html; charset=utf-8").send(renderPilotEndedHtml());
      }
      return;
    }
    next();
  });

  function setSessionCookie(res: Response, sessionToken: string): void {
    const isHttps = opts.baseUrl.startsWith("https://");
    const cookieParts = [
      `qbd_session=${encodeURIComponent(sessionToken)}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=28800",
    ];
    if (isHttps) cookieParts.push("Secure");
    res.setHeader("Set-Cookie", cookieParts.join("; "));
  }

  const baseUrlObj = new URL(opts.baseUrl);
  const rpID = baseUrlObj.hostname;
  const expectedOrigin = baseUrlObj.origin;

  // WebAuthn passkey registration during single-use setup (CTL-AUTH-001)
  app.post("/setup/:token/passkey/options", async (req, res) => {
    const now = nowFn();
    if (!opts.store.isSetupLinkValid(req.params.token, now)) {
      res.status(410).json({ error: "This setup link is no longer active." });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (body.accept_disclosure !== true) {
      res.status(400).json({ error: "Disclosure acceptance is required." });
      return;
    }
    const options = await generateRegistrationOptions({
      rpName: "Opskeep QuickBooks Connector",
      rpID,
      userName: `practice-${opts.store.practiceId}`,
      attestationType: "none",
      authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
    });
    const challenge_id = opts.store.saveWebAuthnChallenge(options.challenge, "register", req.params.token, now);
    res.json({ challenge_id, options });
  });

  app.post("/setup/:token/passkey/verify", async (req, res) => {
    const now = nowFn();
    const body = req.body as { challenge_id?: string; credential?: any };
    const ch = body.challenge_id ? opts.store.consumeWebAuthnChallenge(body.challenge_id, "register", now) : null;
    if (!ch || !body.credential || !opts.store.isSetupLinkValid(req.params.token, now)) {
      res.status(400).json({ error: "Passkey setup expired. Reload the page and try again." });
      return;
    }
    try {
      const verification = await verifyRegistrationResponse({
        response: body.credential,
        expectedChallenge: ch.challenge,
        expectedOrigin,
        expectedRPID: rpID,
      });
      if (!verification.verified || !verification.registrationInfo) {
        res.status(400).json({ error: "Passkey verification failed." });
        return;
      }
      const { credential } = verification.registrationInfo;
      opts.store.savePasskey(
        {
          id: credential.id,
          public_key_b64: Buffer.from(credential.publicKey).toString("base64"),
          counter: credential.counter,
          transports: credential.transports,
          registered_at: now.toISOString(),
        },
        now,
      );
      const created = opts.store.completeSetup(req.params.token, now);
      if (!created) {
        res.status(410).json({ error: "Setup link already used." });
        return;
      }
      setSessionCookie(res, created.session_token);
      res.json({ ok: true });
    } catch {
      res.status(400).json({ error: "Passkey verification failed." });
    }
  });

  // Passkey Sign-In for returning Practice Console & Claude OAuth sessions (CTL-AUTH-001)
  app.get("/signin", (req, res) => {
    if (!opts.store.passkey) {
      res.status(401).type("text/html; charset=utf-8").send(renderSetupPageHtml("", false));
      return;
    }
    res.type("text/html; charset=utf-8").send(renderSignInPageHtml(String(req.query.next ?? "/")));
  });

  app.post("/signin/passkey/options", async (_req, res) => {
    if (!opts.store.passkey) {
      res.status(401).json({ error: "No passkey registered yet." });
      return;
    }
    const now = nowFn();
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials: [{ id: opts.store.passkey.id }],
    });
    const challenge_id = opts.store.saveWebAuthnChallenge(options.challenge, "authenticate", undefined, now);
    res.json({ challenge_id, options });
  });

  app.post("/signin/passkey/verify", async (req, res) => {
    if (!opts.store.passkey) {
      res.status(401).json({ error: "No passkey registered." });
      return;
    }
    const now = nowFn();
    const body = req.body as { challenge_id?: string; credential?: any };
    const ch = body.challenge_id ? opts.store.consumeWebAuthnChallenge(body.challenge_id, "authenticate", now) : null;
    if (!ch || !body.credential) {
      res.status(400).json({ error: "Sign-in expired. Please try again." });
      return;
    }
    try {
      const verification = await verifyAuthenticationResponse({
        response: body.credential,
        expectedChallenge: ch.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        credential: {
          id: opts.store.passkey.id,
          publicKey: new Uint8Array(Buffer.from(opts.store.passkey.public_key_b64, "base64")),
          counter: opts.store.passkey.counter,
        },
      });
      if (!verification.verified) {
        res.status(401).json({ error: "Passkey verification failed." });
        return;
      }
      opts.store.updatePasskeyCounter(verification.authenticationInfo.newCounter);
      const created = opts.store.createConsoleSession(now);
      setSessionCookie(res, created.session_token);
      opts.store.audit.record({ actor: "accountant", action: "passkey.signin", outcome: "allowed", now });
      res.json({ ok: true });
    } catch {
      res.status(401).json({ error: "Passkey verification failed." });
    }
  });

  // Single-use setup link flow (FLW-001, PG-007, PG-013)
  app.get("/setup/:token", (req, res) => {
    const valid = opts.store.isSetupLinkValid(req.params.token, nowFn());
    res.status(valid ? 200 : 410).type("text/html; charset=utf-8").send(renderSetupPageHtml(req.params.token, valid));
  });

  app.post("/setup/:token", (req, res) => {
    const body = req.body as Record<string, unknown>;
    if (body.accept_disclosure !== "yes") {
      res.status(400).send("Disclosure acceptance is required.");
      return;
    }
    const created = opts.store.completeSetup(req.params.token, nowFn());
    if (!created) {
      res.status(410).type("text/html; charset=utf-8").send(renderSetupPageHtml(req.params.token, false));
      return;
    }
    const isHttps = opts.baseUrl.startsWith("https://");
    const cookieParts = [
      `qbd_session=${encodeURIComponent(created.session_token)}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=28800",
    ];
    if (isHttps) cookieParts.push("Secure");
    res.setHeader("Set-Cookie", cookieParts.join("; "));
    res.redirect(303, "/");
  });

  function requireConsoleSession(req: Request, res: Response, requireCsrf = false): ConsoleSessionRecord | null {
    const cookies = parseCookies(req.headers.cookie);
    const rawSess = cookies.qbd_session;
    const sess = rawSess ? opts.store.authenticateConsoleSession(rawSess, nowFn()) : null;
    if (!sess) {
      res.status(401).json({ error: "session_required" });
      return null;
    }
    if (requireCsrf) {
      const provided = String(req.headers["x-csrf-token"] ?? "");
      if (!provided || !timingSafeStringEqual(provided, sess.csrf_token)) {
        opts.store.audit.record({ actor: "accountant", action: "console.csrf", outcome: "denied", reason_code: "invalid_csrf_token", now: nowFn() });
        res.status(403).json({ error: "invalid_csrf_token" });
        return null;
      }
    }
    return sess;
  }

  // Practice Console HTML entry (Ledger Studio, PG-019)
  app.get("/", (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const sess = cookies.qbd_session ? opts.store.authenticateConsoleSession(cookies.qbd_session, nowFn()) : null;
    if (!sess) {
      if (opts.store.passkey) {
        res.redirect(303, "/signin?next=%2F");
        return;
      }
      res.status(401).type("text/html; charset=utf-8").send(renderSetupPageHtml("", false));
      return;
    }
    res.type("text/html; charset=utf-8").send(renderPracticeConsoleHtml(sess.csrf_token));
  });

  // Practice Console JSON API (never returns financial figures, PG-007, PG-019)
  app.get("/api/console/state", (req, res) => {
    const sess = requireConsoleSession(req, res, false);
    if (!sess) return;
    const nowMs = nowFn().getTime();
    const companies = opts.store.listCompanies().map((c) => {
      const ageMins = c.last_synced_at ? Math.max(0, Math.round((nowMs - Date.parse(c.last_synced_at)) / 60000)) : null;
      return {
        company_id: c.company_id,
        company_name: c.company_name,
        last_synced_at: c.last_synced_at,
        snapshot_age_minutes: ageMins,
        stale_warning: ageMins === null || ageMins > STALE_THRESHOLD_MINUTES,
      };
    });
    res.json({
      paused: opts.store.paused,
      paused_at: opts.store.pausedAt,
      permissions: opts.store.permissions,
      connector_url: `${opts.baseUrl}/mcp`,
      last_claude_sign_in_at: opts.store.lastClaudeSignInAt,
      last_laptop_heartbeat_at: opts.store.getLastLaptopHeartbeat(),
      companies,
    });
  });

  app.post("/api/pairing/code", (req, res) => {
    const sess = requireConsoleSession(req, res, true);
    if (!sess) return;
    if (opts.store.paused) {
      res.status(403).json({ error: "connector_paused" });
      return;
    }
    const created = opts.store.createPairingCode(10 * 60 * 1000, nowFn());
    res.setHeader("Cache-Control", "no-store");
    res.json(created);
  });

  app.patch("/api/permissions", (req, res) => {
    const sess = requireConsoleSession(req, res, true);
    if (!sess) return;
    const parsed = PermissionsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_permissions" });
      return;
    }
    const updated = opts.store.updatePermissions(parsed.data, nowFn());
    res.json({ ok: true, permissions: updated });
  });

  app.delete("/api/clients/:companyId", (req, res) => {
    const sess = requireConsoleSession(req, res, true);
    if (!sess) return;
    const parsedId = CompanyIdSchema.safeParse(req.params.companyId);
    if (!parsedId.success) {
      res.status(400).json({ error: "invalid_company_id" });
      return;
    }
    const deleted = opts.store.deleteCompany(parsedId.data, nowFn());
    if (!deleted) {
      res.status(404).json({ error: "company_not_found" });
      return;
    }
    res.json({ ok: true, company_id: parsedId.data });
  });

  app.post("/api/pause", (req, res) => {
    const sess = requireConsoleSession(req, res, true);
    if (!sess) return;
    opts.store.pause("accountant", nowFn());
    res.json({ ok: true, status: "paused", paused_at: opts.store.pausedAt });
  });

  // OAuth discovery metadata (Claude Custom Connector)
  app.get("/.well-known/oauth-protected-resource", (_req, res) => {
    res.json({
      resource: `${opts.baseUrl}/mcp`,
      authorization_servers: [opts.baseUrl],
      bearer_methods_supported: ["header"],
    });
  });

  app.get("/.well-known/oauth-authorization-server", (_req, res) => {
    res.json({
      issuer: opts.baseUrl,
      authorization_endpoint: `${opts.baseUrl}/oauth/authorize`,
      token_endpoint: `${opts.baseUrl}/oauth/token`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
  });

  // OAuth 2.1 + PKCE consent endpoint for Claude web & mobile (CTL-AUTH-001, CTL-FE-001)
  app.get("/oauth/authorize", (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const sess = cookies.qbd_session ? opts.store.authenticateConsoleSession(cookies.qbd_session, nowFn()) : null;
    if (!sess) {
      if (opts.store.passkey) {
        res.redirect(303, `/signin?next=${encodeURIComponent(req.originalUrl)}`);
        return;
      }
      res.status(401).type("text/html; charset=utf-8").send(renderSetupPageHtml("", false));
      return;
    }
    const clientId = String(req.query.client_id ?? "");
    const redirectUri = String(req.query.redirect_uri ?? "");
    const codeChallenge = String(req.query.code_challenge ?? "");
    const codeChallengeMethod = String(req.query.code_challenge_method ?? "");
    const state = String(req.query.state ?? "");
    if (!opts.oauth.isRedirectAllowed(redirectUri) || codeChallengeMethod !== "S256" || codeChallenge.length < 43) {
      res.status(400).send("Invalid OAuth request.");
      return;
    }
    res.type("text/html; charset=utf-8").send(
      renderOAuthConsentHtml({
        csrfToken: sess.csrf_token,
        clientId,
        redirectUri,
        codeChallenge,
        codeChallengeMethod,
        state,
        companyCount: opts.store.listCompanies().length,
      }),
    );
  });

  app.post("/oauth/authorize", (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const sess = cookies.qbd_session ? opts.store.authenticateConsoleSession(cookies.qbd_session, nowFn()) : null;
    const body = req.body as Record<string, unknown>;
    const providedCsrf = String(body.csrf_token ?? "");
    if (!sess || !providedCsrf || !timingSafeStringEqual(providedCsrf, sess.csrf_token)) {
      res.status(403).send("Invalid session or CSRF token.");
      return;
    }
    const redirectUri = String(body.redirect_uri ?? "");
    const state = String(body.state ?? "");
    if (!opts.oauth.isRedirectAllowed(redirectUri)) {
      res.status(400).send("Invalid redirect URI.");
      return;
    }
    const target = new URL(redirectUri);
    if (body.decision !== "approve") {
      target.searchParams.set("error", "access_denied");
      if (state) target.searchParams.set("state", state);
      res.redirect(303, target.toString());
      return;
    }
    const issued = opts.oauth.issueAuthCode({
      client_id: String(body.client_id ?? ""),
      redirect_uri: redirectUri,
      code_challenge: String(body.code_challenge ?? ""),
      code_challenge_method: String(body.code_challenge_method ?? ""),
      now: nowFn(),
    });
    if ("error" in issued) {
      target.searchParams.set("error", issued.error);
      if (state) target.searchParams.set("state", state);
      res.redirect(303, target.toString());
      return;
    }
    target.searchParams.set("code", issued.code);
    if (state) target.searchParams.set("state", state);
    res.redirect(303, target.toString());
  });

  // OAuth 2.1 token endpoint (CTL-AUTH-001, CTL-SESS-001)
  app.post("/oauth/token", (req, res) => {
    const body = req.body as Record<string, unknown>;
    if (body.grant_type !== "authorization_code") {
      res.status(400).json({ error: "unsupported_grant_type" });
      return;
    }
    const result = opts.oauth.exchangeAuthCode({
      code: String(body.code ?? ""),
      client_id: String(body.client_id ?? ""),
      redirect_uri: String(body.redirect_uri ?? ""),
      code_verifier: String(body.code_verifier ?? ""),
      now: nowFn(),
    });
    if ("error" in result) {
      res.status(400).json(result);
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  });

  // Windows Tray Agent pairing (CTL-AUTH-002)
  const PairBodySchema = z.object({
    pairing_code: z.string().min(10).max(128),
    device_label: z.string().min(1).max(120),
  });

  app.post("/sync/pair", (req, res) => {
    if (opts.store.paused) {
      res.status(403).json({ error: "connector_paused" });
      return;
    }
    const parsed = PairBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_request" });
      return;
    }
    const paired = opts.store.redeemPairingCode(parsed.data.pairing_code, parsed.data.device_label, nowFn());
    if (!paired) {
      res.status(401).json({ error: "invalid_or_expired_pairing_code" });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(paired);
  });

  // Windows Tray Agent 1-click company registration after explicit accountant Yes/No confirmation (PG-006)
  const RegisterCompanySchema = z.object({
    company_id: CompanyIdSchema,
    company_name: z.string().min(1).max(200),
  });

  app.post("/sync/register-company", (req, res) => {
    const token = extractBearer(req);
    const device = token ? opts.store.authenticateAgentToken(token, nowFn()) : null;
    if (!device) {
      opts.store.audit.record({ actor: "windows_agent", action: "company.register", outcome: "denied", reason_code: "unauthorized", now: nowFn() });
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const parsed = RegisterCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_company_payload" });
      return;
    }
    const rec = opts.store.registerCompany(parsed.data.company_id, parsed.data.company_name, nowFn());
    res.json({ ok: true, company_id: rec.company_id, company_name: rec.company_name });
  });

  // Windows Tray Agent encrypted snapshot upload (CTL-AUTHZ-002, CTL-FILE-001, CTL-CRYPTO-001)
  app.post("/sync/upload", async (req, res) => {
    const token = extractBearer(req);
    const device = token ? opts.store.authenticateAgentToken(token, nowFn()) : null;
    if (!device) {
      opts.store.audit.record({ actor: "windows_agent", action: "sync.upload", outcome: "denied", reason_code: "unauthorized", now: nowFn() });
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const parsedUpload = SyncUploadRequestSchema.safeParse(req.body);
    if (!parsedUpload.success) {
      opts.store.audit.record({ actor: "windows_agent", action: "sync.upload", outcome: "denied", reason_code: "invalid_upload_schema", now: nowFn() });
      res.status(400).json({ error: "invalid_upload_schema" });
      return;
    }
    const { company_id, payload_sha256, snapshot_json } = parsedUpload.data;
    if (sha256Hex(snapshot_json) !== payload_sha256) {
      opts.store.audit.record({ actor: "windows_agent", action: "sync.upload", company_id, outcome: "denied", reason_code: "sha256_mismatch", now: nowFn() });
      res.status(400).json({ error: "sha256_mismatch" });
      return;
    }
    if (!opts.store.getCompany(company_id)) {
      opts.store.audit.record({ actor: "windows_agent", action: "sync.upload", company_id, outcome: "denied", reason_code: "company_not_allow_listed", now: nowFn() });
      res.status(403).json({ error: "company_not_allow_listed" });
      return;
    }
    let rawObj: unknown;
    try {
      rawObj = JSON.parse(snapshot_json);
    } catch {
      res.status(400).json({ error: "invalid_json" });
      return;
    }
    const snapshotResult = CompanySnapshotSchema.safeParse(rawObj);
    if (!snapshotResult.success || snapshotResult.data.company_id !== company_id) {
      opts.store.audit.record({ actor: "windows_agent", action: "sync.upload", company_id, outcome: "denied", reason_code: "invalid_snapshot_payload", now: nowFn() });
      res.status(400).json({ error: "invalid_snapshot_payload" });
      return;
    }
    try {
      await opts.store.saveSnapshot(snapshotResult.data, payload_sha256, nowFn());
      res.json({ ok: true, company_id, data_as_of: snapshotResult.data.synced_at });
    } catch {
      res.status(500).json({ error: "sync_storage_failed" });
    }
  });

  // Claude MCP Streamable HTTP endpoint (TB-002, CTL-AUTHZ-001)
  app.post("/mcp", async (req, res) => {
    const token = extractBearer(req);
    const auth = token ? opts.store.authenticateClaudeToken(token, nowFn()) : null;
    if (!auth) {
      opts.store.audit.record({ actor: "claude_mcp", action: "mcp.request", outcome: "denied", reason_code: "unauthorized", now: nowFn() });
      res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${opts.baseUrl}/.well-known/oauth-protected-resource"`);
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const mcpServer = createQuickBooksMcpServer(opts.store, nowFn);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } finally {
      await transport.close();
      await mcpServer.close();
    }
  });

  // Operator status & pause endpoints — zero financial figures or client names (PG-016, CTL-AUTHZ-002)
  function requireOperator(req: Request, res: Response): boolean {
    const token = extractBearer(req);
    if (!token || !verifyTokenHash(token, opts.store.operatorTokenHash)) {
      opts.store.audit.record({ actor: "operator", action: "operator.auth", outcome: "denied", reason_code: "invalid_operator_token", now: nowFn() });
      res.status(401).json({ error: "unauthorized" });
      return false;
    }
    return true;
  }

  app.get("/operator/status", async (req, res) => {
    if (!requireOperator(req, res)) return;
    await opts.store.enforcePilotExpiry(nowFn());
    const companies = opts.store.listCompanies();
    const latestSync = companies
      .map((c) => c.last_synced_at)
      .filter((t): t is string => t !== null)
      .sort()
      .at(-1) ?? null;

    res.json({
      status: opts.store.isPilotEnded(nowFn()) ? "ended" : opts.store.paused ? "paused" : "working",
      pilot_ends_at: opts.store.pilotEndsAt,
      pilot_ended_wiped: opts.store.pilotEndedWiped,
      passkey_registered: Boolean(opts.store.passkey),
      paused_at: opts.store.pausedAt,
      permissions: opts.store.permissions,
      registered_company_count: companies.length,
      last_laptop_heartbeat_at: opts.store.getLastLaptopHeartbeat(),
      last_snapshot_sync_at: latestSync,
      last_claude_sign_in_at: opts.store.lastClaudeSignInAt,
      activity: opts.store.audit.summarize(nowFn()),
    });
  });

  app.post("/operator/pause", (req, res) => {
    if (!requireOperator(req, res)) return;
    opts.store.pause("operator", nowFn());
    res.json({ ok: true, status: "paused", paused_at: opts.store.pausedAt });
  });

  // Fail-closed error handler — never leak stack traces (CTL-ERR-001)
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: "internal_error" });
  });

  return app;
}
