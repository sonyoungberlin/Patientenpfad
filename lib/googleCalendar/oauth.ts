export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
] as const;

export const GOOGLE_CALENDAR_CALLBACK_PATH =
  "/api/practice/google-calendar/oauth/callback";

export type GoogleOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

export type GoogleTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
};

export class GoogleOAuthError extends Error {
  constructor(
    message: string,
    readonly reauthorizationRequired = false,
  ) {
    super(message);
    this.name = "GoogleOAuthError";
  }
}

export function getGoogleOAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): GoogleOAuthConfig | null {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const redirectUri = env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri) return null;

  try {
    const redirect = new URL(redirectUri);
    const localHttp = redirect.protocol === "http:" &&
      (redirect.hostname === "localhost" || redirect.hostname === "127.0.0.1");
    if (
      (redirect.protocol !== "https:" && !localHttp) ||
      redirect.pathname !== GOOGLE_CALENDAR_CALLBACK_PATH ||
      redirect.search ||
      redirect.hash
    ) return null;
  } catch {
    return null;
  }

  return { clientId, clientSecret, redirectUri };
}

export function createGoogleAuthorizationUrl(
  config: GoogleOAuthConfig,
  state: string,
  codeChallenge: string,
): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_CALENDAR_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "false");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeGoogleAuthorizationCode(
  config: GoogleOAuthConfig,
  code: string,
  codeVerifier: string,
  fetcher: typeof fetch = fetch,
): Promise<GoogleTokenResponse> {
  return requestToken(config, {
    code,
    code_verifier: codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
  }, fetcher);
}

export async function refreshGoogleAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
  fetcher: typeof fetch = fetch,
): Promise<GoogleTokenResponse> {
  return requestToken(config, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  }, fetcher);
}

async function requestToken(
  config: GoogleOAuthConfig,
  fields: Record<string, string>,
  fetcher: typeof fetch,
): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    ...fields,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  let response: Response;
  try {
    response = await fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleOAuthError("Google ist vorübergehend nicht erreichbar.");
  }

  const payload: unknown = await response.json().catch(() => null);
  const data = isRecord(payload) ? payload : {};
  if (!response.ok) {
    const invalidGrant = data.error === "invalid_grant";
    throw new GoogleOAuthError(
      invalidGrant
        ? "Die Google-Autorisierung ist abgelaufen und muss erneuert werden."
        : "Google konnte die Autorisierung nicht abschließen.",
      invalidGrant,
    );
  }
  if (
    typeof data.access_token !== "string" ||
    typeof data.token_type !== "string" ||
    typeof data.expires_in !== "number"
  ) {
    throw new GoogleOAuthError("Google hat eine ungültige Token-Antwort geliefert.");
  }

  return data as GoogleTokenResponse;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}