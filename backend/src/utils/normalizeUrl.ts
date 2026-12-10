/**
 * Canonical form of a product URL, stored in products.normalized_url (unique).
 * Two URLs that normalise to the same string are treated as the same product,
 * so its already-learned knowledge is reused.
 *
 * Rules: http/https only; scheme and host lowercased; default port, credentials,
 * #fragment and trailing slash removed; path case and query string kept
 * (both can be meaningful).
 *
 * Returns null for anything that is not a valid http(s) URL.
 */
export function normalizeProductUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  // URL already lowercases scheme/host and drops default ports (:80 / :443).
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${path}${url.search}`;
}
