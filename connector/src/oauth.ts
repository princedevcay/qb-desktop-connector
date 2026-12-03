import { hashToken, randomToken, verifyPkceS256 } from "./crypto.ts";
import type { MemoryConnectorStore } from "./store.ts";

export const DEFAULT_ALLOWED_REDIRECT_URIS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);

export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000; // <= 15 minutes (CTL-SESS-001)
export const REFRESH_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const AUTH_CODE_TTL_MS = 60 * 1000; // 60 seconds

export class OAuthService {
  private readonly store: MemoryConnectorStore;
  private readonly allowedRedirects: Set<string>;

  constructor(store: MemoryConnectorStore, extraAllowedRedirects: string[] = []) {
    this.store = store;
    this.allowedRedirects = new Set([...DEFAULT_ALLOWED_REDIRECT_URIS, ...extraAllowedRedirects]);
  }

  isRedirectAllowed(redirectUri: string): boolean {
    return this.allowedRedirects.has(redirectUri);
  }

  issueAuthCode(params: {
    client_id: string;
    redirect_uri: string;
    code_challenge: string;
    code_challenge_method: string;
    now?: Date;
  }): { code: string } | { error: string } {
    const now = params.now ?? new Date();
    if (this.store.paused) {
      return { error: "connector_paused" };
    }
    if (!this.isRedirectAllowed(params.redirect_uri)) {
      this.store.audit.record({ actor: "claude_mcp", action: "oauth.authorize", outcome: "denied", reason_code: "invalid_redirect_uri", now });
      return { error: "invalid_redirect_uri" };
    }
    if (params.code_challenge_method !== "S256" || params.code_challenge.length < 43) {
      this.store.audit.record({ actor: "claude_mcp", action: "oauth.authorize", outcome: "denied", reason_code: "invalid_pkce", now });
      return { error: "invalid_request" };
    }

    const code = randomToken(32);
    this.store.saveAuthCode({
      code_hash: hashToken(code),
      client_id: params.client_id,
      redirect_uri: params.redirect_uri,
      code_challenge: params.code_challenge,
      expires_at_ms: now.getTime() + AUTH_CODE_TTL_MS,
      used: false,
    });
    this.store.audit.record({ actor: "accountant", action: "oauth.consent_granted", outcome: "allowed", now });
    return { code };
  }

  exchangeAuthCode(params: {
    code: string;
    client_id: string;
    redirect_uri: string;
    code_verifier: string;
    now?: Date;
  }): { access_token: string; refresh_token: string; token_type: "Bearer"; expires_in: number } | { error: string } {
    const now = params.now ?? new Date();
    if (this.store.paused) {
      return { error: "connector_paused" };
    }
    const rec = this.store.consumeAuthCode(params.code, now);
    if (!rec) {
      this.store.audit.record({ actor: "claude_mcp", action: "oauth.token_exchange", outcome: "denied", reason_code: "invalid_or_replayed_code", now });
      return { error: "invalid_grant" };
    }
    if (rec.client_id !== params.client_id || rec.redirect_uri !== params.redirect_uri) {
      this.store.audit.record({ actor: "claude_mcp", action: "oauth.token_exchange", outcome: "denied", reason_code: "client_or_redirect_mismatch", now });
      return { error: "invalid_grant" };
    }
    if (!verifyPkceS256(params.code_verifier, rec.code_challenge)) {
      this.store.audit.record({ actor: "claude_mcp", action: "oauth.token_exchange", outcome: "denied", reason_code: "pkce_verification_failed", now });
      return { error: "invalid_grant" };
    }

    const access_token = `qbd_at_${randomToken(32)}`;
    const refresh_token = `qbd_rt_${randomToken(32)}`;
    this.store.saveOAuthToken(
      {
        access_token_hash: hashToken(access_token),
        refresh_token_hash: hashToken(refresh_token),
        client_id: rec.client_id,
        access_expires_at_ms: now.getTime() + ACCESS_TOKEN_TTL_MS,
        refresh_expires_at_ms: now.getTime() + REFRESH_TOKEN_TTL_MS,
        revoked: false,
      },
      now,
    );
    this.store.audit.record({ actor: "claude_mcp", action: "oauth.token_issued", outcome: "allowed", now });
    return {
      access_token,
      refresh_token,
      token_type: "Bearer",
      expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    };
  }
}
