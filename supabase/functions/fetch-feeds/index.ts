import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { XMLParser } from 'https://esm.sh/fast-xml-parser@4.3.2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface FeedItem {
  guid: string;
  title: string;
  url: string;
  author: string | null;
  content: string | null;
  summary: string | null;
  published_at: string | null;
}

interface ParsedFeed {
  title: string;
  description: string | null;
  site_url: string | null;
  items: FeedItem[];
}

function getText(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && '#text' in val) return String((val as Record<string, unknown>)['#text']);
  return String(val);
}

function parseRSS(xml: string, feedUrl: string): ParsedFeed {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
  });
  const doc = parser.parse(xml);

  // RSS 2.0
  if (doc.rss?.channel) {
    const channel = doc.rss.channel;
    const title = getText(channel.title) || 'Untitled Feed';
    const items: FeedItem[] = [];
    const itemElements = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item] : [];

    for (const item of itemElements) {
      const itemLink = getText(item.link) || '';
      items.push({
        guid: getText(item.guid) || itemLink || `${feedUrl}-${getText(item.title)}`,
        title: getText(item.title) || 'Untitled',
        url: itemLink,
        author: getText(item.author) || getText(item['dc:creator']),
        content: getText(item['content:encoded']) || getText(item.description),
        summary: getText(item.description),
        published_at: getText(item.pubDate) ? new Date(getText(item.pubDate)!).toISOString() : null,
      });
    }
    return { title, description: getText(channel.description), site_url: getText(channel.link), items };
  }

  // Atom
  if (doc.feed) {
    const feed = doc.feed;
    const links = Array.isArray(feed.link) ? feed.link : feed.link ? [feed.link] : [];
    const altLink = links.find((l: any) => l['@_rel'] === 'alternate') || links[0];
    
    const items: FeedItem[] = [];
    const entries = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : [];

    for (const entry of entries) {
      const entryLinks = Array.isArray(entry.link) ? entry.link : entry.link ? [entry.link] : [];
      const entryAltLink = entryLinks.find((l: any) => l['@_rel'] === 'alternate') || entryLinks[0];
      const entryLink = entryAltLink?.['@_href'] || '';
      items.push({
        guid: getText(entry.id) || entryLink || `${feedUrl}-${getText(entry.title)}`,
        title: getText(entry.title) || 'Untitled',
        url: entryLink,
        author: entry.author ? getText(entry.author.name) : null,
        content: getText(entry.content) || getText(entry.summary),
        summary: getText(entry.summary),
        published_at: (getText(entry.published) || getText(entry.updated)) ? new Date((getText(entry.published) || getText(entry.updated))!).toISOString() : null,
      });
    }
    return { title: getText(feed.title) || 'Untitled Feed', description: getText(feed.subtitle), site_url: altLink?.['@_href'] || null, items };
  }

  throw new Error('Unable to parse feed format');
}

// beehiiv pages advertise this host, but it has no public DNS record. The same
// feed id is served by rss.beehiiv.com, so the swap turns a dead link into a
// working one.
function repairFeedUrl(url: string): string {
  return url.replace('://rss.hiivinternal.com/', '://rss.beehiiv.com/');
}

function looksLikeFeed(body: string, contentType: string): boolean {
  if (/(rss|atom)\+xml|application\/xml|text\/xml/i.test(contentType)) return true;
  return /<rss[\s>]|<feed[\s>]|<rdf:RDF/i.test(body.slice(0, 2000));
}

// Feeds a page declares with <link rel="alternate" type="application/rss+xml">.
function discoverFeedLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/rel\s*=\s*["']?[^"'>]*alternate/i.test(tag)) continue;
    if (!/type\s*=\s*["']?application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    try {
      links.push(repairFeedUrl(new URL(href.replace(/&amp;/g, '&'), baseUrl).toString()));
    } catch {
      // An href we cannot resolve is not worth failing the whole add over.
    }
  }
  return links;
}

async function get(url: string) {
  const res = await fetch(repairFeedUrl(url), {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
  });
  return {
    ok: res.ok,
    status: res.status,
    body: await res.text(),
    finalUrl: res.url,
    contentType: res.headers.get('content-type') || '',
  };
}

// Accepts a feed URL or a publication's page. For a page, the feed it declares
// is followed, then the usual paths are tried, which covers newsletters (a lot
// of beehiiv ones) that serve /feed without advertising it.
//
// Only a new subscription resolves this way. A refresh fetches the stored URL
// exactly (fetchExact), so a feed that answers with a page for a while cannot
// resolve to a second URL and split off a duplicate feeds row.
async function fetchExact(url: string) {
  const res = await get(url);
  if (!res.ok) throw new Error(`Fetch error: ${res.status}`);
  return { xml: res.body, finalUrl: res.finalUrl };
}

async function fetchFeed(url: string) {
  const res = await get(url);
  if (res.ok && looksLikeFeed(res.body, res.contentType)) {
    return { xml: res.body, finalUrl: res.finalUrl };
  }
  if (!res.ok && !res.body) throw new Error(`Fetch error: ${res.status}`);

  const base = res.ok ? res.finalUrl : url;
  const candidates = [
    ...(res.ok ? discoverFeedLinks(res.body, base) : []),
    ...['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml'].map(
      (path) => new URL(path, new URL(base).origin).toString()
    ),
  ];

  for (const candidate of candidates) {
    if (candidate === res.finalUrl) continue;
    try {
      const attempt = await get(candidate);
      if (attempt.ok && looksLikeFeed(attempt.body, attempt.contentType)) {
        return { xml: attempt.body, finalUrl: attempt.finalUrl };
      }
    } catch {
      // Try the next candidate.
    }
  }

  if (!res.ok) throw new Error(`Fetch error: ${res.status}`);
  throw new Error('No RSS or Atom feed found at that address');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { feed_url, feed_id, user_id } = await req.json();

    // If feed_id is provided, fetch the feed URL from the database
    let feedUrl = feed_url;
    if (feed_id && !feed_url) {
      const { data: feedData, error: fetchError } = await supabase
        .from('feeds')
        .select('url')
        .eq('id', feed_id)
        .single();

      if (fetchError) throw new Error(`Failed to fetch feed URL: ${fetchError.message}`);
      if (!feedData) throw new Error(`Feed not found with id: ${feed_id}`);
      feedUrl = feedData.url;
    }

    if (!feedUrl) throw new Error("feed_url or feed_id is required");

    const { xml, finalUrl } = feed_url ? await fetchFeed(feedUrl) : await fetchExact(feedUrl);
    const parsed = parseRSS(xml, finalUrl);

    const { data: feed, error: feedError } = await supabase
      .from('feeds')
      .upsert({
        url: finalUrl,
        title: parsed.title,
        description: parsed.description,
        site_url: parsed.site_url,
        favicon_url: parsed.site_url ? `https://www.google.com/s2/favicons?domain=${new URL(parsed.site_url).hostname}&sz=32` : null,
        last_fetched_at: new Date().toISOString(),
      }, { onConflict: 'url' })
      .select().single();

    if (feedError) throw feedError;

    if (parsed.items.length > 0) {
      const articles = parsed.items.map(item => ({
        feed_id: feed.id,
        guid: item.guid,
        title: item.title,
        url: item.url,
        author: item.author,
        content: item.content,
        summary: item.summary,
        published_at: item.published_at,
      }));
      await supabase.from('articles').upsert(articles, { onConflict: 'feed_id,guid' });
    }

    if (user_id) {
      await supabase.from('user_feeds').upsert({ user_id, feed_id: feed.id }, { onConflict: 'user_id,feed_id' });
    }

    return new Response(JSON.stringify({ success: true, feed }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});