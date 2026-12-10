import { isIP } from 'node:net';

/**
 * Product URL validation and canonical form (stored in products.normalized_url, unique).
 * Two URLs that normalise to the same string are the same product, so its learned
 * knowledge is reused.
 *
 * Normalisation: trim; http/https only; scheme and host lowercased (URL parser);
 * default port and #fragment removed; trailing slash removed; path case and query kept
 * (both can be meaningful, so different pages are never merged). http and https differ.
 *
 * Rejected: malformed URLs, other protocols, embedded user:password, sensitive auth
 * query parameters, over-long URLs, and obviously internal hosts.
 *
 * SECURITY: this is a syntax-level filter only. It does NOT prevent SSRF. Public DNS names
 * can resolve to private IPs and redirects can go anywhere. The browser automation layer
 * (Dev B) must enforce destination rules at connection time. Registering a URL never makes
 * a network request.
 */

export const MAX_PRODUCT_URL_LENGTH = 2048;

/** Query parameter names that usually carry secrets; such URLs must not be stored. */
const SENSITIVE_QUERY_PARAMS = new Set([
  'token', 'access_token', 'id_token', 'refresh_token', 'auth', 'auth_token', 'authorization',
  'api_key', 'apikey', 'key', 'password', 'passwd', 'pwd', 'secret', 'client_secret',
  'session', 'sessionid', 'session_id', 'sid', 'jwt', 'signature', 'sig', 'x-amz-signature',
]);

export type ProductUrlResult =
  | { ok: true; normalizedUrl: string }
  | { ok: false; reason: string };

function isInternalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }

  const ipVersion = isIP(host);
  if (ipVersion === 4) {
    const [a = 0, b = 0] = host.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) || // link-local, incl. cloud metadata 169.254.169.254
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) // carrier-grade NAT
    );
  }
  if (ipVersion === 6) {
    return (
      host === '::' || host === '::1' ||
      host.startsWith('fc') || host.startsWith('fd') || // unique local
      host.startsWith('fe80') || // link-local
      host.startsWith('::ffff:') // IPv4-mapped: may point anywhere internal
    );
  }
  return false;
}

/** Validates a product URL and returns its canonical form, or a user-safe reason. */
export function parseProductUrl(input: string): ProductUrlResult {
  const trimmed = input.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'URL is required' };
  if (trimmed.length > MAX_PRODUCT_URL_LENGTH) {
    return { ok: false, reason: `URL must be at most ${MAX_PRODUCT_URL_LENGTH} characters` };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'URL is not valid' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'URL must use http or https' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'URL must not contain a username or password; use the test credential fields' };
  }
  if (!url.hostname) return { ok: false, reason: 'URL must include a host' };
  if (isInternalHost(url.hostname)) {
    return { ok: false, reason: 'URL must point to a public host' };
  }
  for (const name of url.searchParams.keys()) {
    if (SENSITIVE_QUERY_PARAMS.has(name.toLowerCase())) {
      return { ok: false, reason: 'URL must not contain authentication tokens or secrets in its query string' };
    }
  }

  // URL already lowercases scheme/host and drops default ports (:80 / :443).
  const path = url.pathname.replace(/\/+$/, '');
  return { ok: true, normalizedUrl: `${url.protocol}//${url.host}${path}${url.search}` };
}

/** Canonical form, or null if the URL is not acceptable. */
export function normalizeProductUrl(input: string): string | null {
  const result = parseProductUrl(input);
  return result.ok ? result.normalizedUrl : null;
}
