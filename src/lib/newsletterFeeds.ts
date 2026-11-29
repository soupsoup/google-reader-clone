// Turning what someone pastes into a feed URL that actually exists.
//
// Substack is easy: every publication serves /feed on whatever domain it uses,
// including custom ones. beehiiv is not. RSS there is opt-in per publication,
// and when it is on the feed lives either at `<their-domain>/feed` or at
// `rss.beehiiv.com/feeds/<id>.xml`, where the id cannot be derived from the
// name. beehiiv pages also advertise `rss.hiivinternal.com`, which does not
// resolve publicly — the same id on rss.beehiiv.com does, so we rewrite it.
//
// Because no single guess covers every case, callers get an ordered list of
// candidates to try until one subscribes.

import { DISCOVER_FEEDS } from '../data/discoverCatalog';
import type { FeedPlatform } from '../data/discoverCatalog';

const BEEHIIV_RSS_HOST = 'rss.beehiiv.com';
const BEEHIIV_DEAD_RSS_HOST = 'rss.hiivinternal.com';

/** Paths worth trying on a publication's own domain, in order. */
const FEED_PATHS = ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml'];

function looksLikeFeedPath(pathname: string): boolean {
  const p = pathname.toLowerCase().replace(/\/$/, '');
  return (
    p.endsWith('.xml') ||
    p.endsWith('/feed') ||
    p.endsWith('/rss') ||
    p.endsWith('/feeds') ||
    p.includes('/rss/') ||
    p.includes('/feed/')
  );
}

/** Parses user input into a URL, tolerating a missing scheme and a leading @. */
function toUrl(raw: string): URL | null {
  const cleaned = raw.trim().replace(/^@+/, '');
  if (!cleaned) return null;
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes('.')) return null;
    // beehiiv advertises a host that has no public DNS record; the id is good.
    if (url.hostname.toLowerCase() === BEEHIIV_DEAD_RSS_HOST) {
      url.hostname = BEEHIIV_RSS_HOST;
    }
    return url;
  } catch {
    return null;
  }
}

/** True when the input is a bare handle such as `platformer` or `@platformer`. */
function isBareHandle(raw: string): boolean {
  const cleaned = raw.trim().replace(/^@+/, '');
  return /^[a-z0-9][a-z0-9-]{0,62}$/i.test(cleaned);
}

export function detectPlatform(input: string): FeedPlatform | null {
  const url = toUrl(input);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host === BEEHIIV_RSS_HOST || host.endsWith('.beehiiv.com')) return 'beehiiv';
  if (host.endsWith('.substack.com')) return 'substack';
  return null;
}

/**
 * Feed URLs to try for what someone typed, best guess first.
 *
 * The bare URL is included ahead of the guessed paths when it is not already
 * feed-shaped, so a server that can read a page's <link rel="alternate"> gets
 * its chance before we start probing paths.
 */
export function newsletterFeedCandidates(input: string): string[] {
  const raw = input.trim();
  if (!raw) return [];

  if (isBareHandle(raw)) {
    const handle = raw.replace(/^@+/, '').toLowerCase();
    return [
      `https://${handle}.substack.com/feed`,
      `https://${handle}.beehiiv.com/feed`,
    ];
  }

  const url = toUrl(raw);
  if (!url) return [];

  const host = url.hostname.toLowerCase();
  const candidates: string[] = [];

  // An explicit beehiiv RSS URL is already the real thing.
  if (host === BEEHIIV_RSS_HOST) return [url.toString()];

  if (looksLikeFeedPath(url.pathname)) candidates.push(url.toString());

  // Substack always answers on /feed, so skip straight to it.
  if (host.endsWith('.substack.com')) {
    candidates.push(new URL('/feed', url.origin).toString());
  } else {
    if (!looksLikeFeedPath(url.pathname)) candidates.push(url.toString());
    for (const path of FEED_PATHS) {
      candidates.push(new URL(path, url.origin).toString());
    }
  }

  return [...new Set(candidates)];
}

/** Collapses a feed URL so the same feed written two ways compares equal. */
export function normalizeFeedUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function hostKey(url: string | null): string | null {
  if (!url) return null;
  try {
    return `host:${new URL(url).hostname.toLowerCase().replace(/^www\./, '')}`;
  } catch {
    return null;
  }
}

// Hosts that publish more than one feed in the catalog (TLDR, for instance).
// Matching those by host alone would mark siblings as subscribed, so they only
// ever match on the full URL.
const SHARED_SITE_HOSTS = new Set(
  Object.entries(
    DISCOVER_FEEDS.reduce<Record<string, number>>((counts, feed) => {
      const key = hostKey(feed.siteUrl);
      if (key) counts[key] = (counts[key] || 0) + 1;
      return counts;
    }, {})
  )
    .filter(([, count]) => count > 1)
    .map(([key]) => key)
);

/**
 * Keys identifying the feeds a reader already has.
 *
 * Feeds are stored under the URL they finally resolved to, which is often not
 * the URL that was submitted — `foo.substack.com/feed` lands on the
 * publication's custom domain. Matching on the site host as well keeps the
 * catalog from offering a subscription someone already holds.
 */
export function subscribedFeedKeys(
  feeds: { url: string; site_url?: string | null }[]
): Set<string> {
  const keys = new Set<string>();
  for (const feed of feeds) {
    keys.add(normalizeFeedUrl(feed.url));
    for (const key of [hostKey(feed.url), hostKey(feed.site_url ?? null)]) {
      if (key) keys.add(key);
    }
  }
  return keys;
}

/** Whether a catalog entry is already subscribed, given keys from above. */
export function isSubscribed(
  entry: { feedUrl: string; siteUrl: string },
  keys: Set<string>
): boolean {
  if (keys.has(normalizeFeedUrl(entry.feedUrl))) return true;
  const siteHost = hostKey(entry.siteUrl);
  if (siteHost && !SHARED_SITE_HOSTS.has(siteHost) && keys.has(siteHost)) return true;
  const feedHost = hostKey(entry.feedUrl);
  // rss.beehiiv.com hosts every beehiiv feed, so it says nothing on its own.
  if (
    feedHost &&
    feedHost !== `host:${BEEHIIV_RSS_HOST}` &&
    !SHARED_SITE_HOSTS.has(feedHost) &&
    keys.has(feedHost)
  ) {
    return true;
  }
  return false;
}
