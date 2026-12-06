import { normalizeCanonicalPath } from '../canonical-redirect.js';
import { siteMetadata } from '../data/siteMetadata';

export { normalizeCanonicalPath };

const canonicalSiteUrl = new URL(siteMetadata.url);

export function canonicalUrl(input: string | URL): string {
  const url = typeof input === 'string'
    ? new URL(input, canonicalSiteUrl)
    : new URL(input.toString());

  url.protocol = canonicalSiteUrl.protocol;
  url.hostname = canonicalSiteUrl.hostname;
  url.port = '';
  url.pathname = normalizeCanonicalPath(url.pathname);
  url.search = '';
  url.hash = '';

  return url.toString();
}

export function absoluteUrl(pathname: string): string {
  return canonicalUrl(new URL(pathname, canonicalSiteUrl));
}
