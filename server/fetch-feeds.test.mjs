// Run with: node --test server/fetch-feeds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchFeed,
  verifyJwt,
  assertPublicUrl,
  resolveFeed,
  repairFeedUrl,
  discoverFeedLinks,
  looksLikeFeed,
} from './fetch-feeds.mjs';

const URL = 'http://93.184.215.14/feed.xml'; // a public IP literal, so no DNS lookup
const ok = () => new Response('<rss></rss>', { status: 200 });

function stubFetch(answers) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next();
  };
  return calls;
}

test('retries once after a dropped connection', async () => {
  const calls = stubFetch([new TypeError('fetch failed'), ok]);
  const { xml } = await fetchFeed(URL, { pauseMs: 0 });
  assert.equal(xml, '<rss></rss>');
  assert.equal(calls.length, 2);
});

test('retries once after a 503, then gives up', async () => {
  const calls = stubFetch([() => new Response('', { status: 503 }), () => new Response('', { status: 502 })]);
  await assert.rejects(fetchFeed(URL, { pauseMs: 0 }), /Fetch error: 502/);
  assert.equal(calls.length, 2);
});

test('does not retry a 404', async () => {
  const calls = stubFetch([() => new Response('', { status: 404 }), ok]);
  await assert.rejects(fetchFeed(URL, { pauseMs: 0 }), /Fetch error: 404/);
  assert.equal(calls.length, 1);
});

test('does not retry a private address', async () => {
  const calls = stubFetch([ok]);
  await assert.rejects(fetchFeed('http://127.0.0.1/feed', { pauseMs: 0 }), /private address/);
  assert.equal(calls.length, 0);
});

test('a timeout counts as brief and is retried', async () => {
  const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
  const calls = stubFetch([timeout, ok]);
  await fetchFeed(URL, { pauseMs: 0 });
  assert.equal(calls.length, 2);
});

test('rejects a token whose header or payload is JSON null instead of throwing', () => {
  // bnVsbA is base64url for "null", e30 for "{}".
  assert.equal(verifyJwt('bnVsbA.e30.eA', 'secret'), null);
  assert.equal(verifyJwt('e30.bnVsbA.eA', 'secret'), null);
  assert.equal(verifyJwt('MQ.MQ.eA', 'secret'), null);
});

// ---- finding the feed from a publication's page ----------------------------

const PAGE = 'http://93.184.215.14/';
const html = (body) => () => new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });

test('a URL that is already a feed is used as it is', async () => {
  const calls = stubFetch([ok]);
  const { xml } = await resolveFeed(URL, { pauseMs: 0 });
  assert.equal(xml, '<rss></rss>');
  assert.equal(calls.length, 1);
});

test('follows the feed a page declares', async () => {
  const calls = stubFetch([
    html('<html><head><link rel="alternate" type="application/rss+xml" href="/atom"></head></html>'),
    ok,
  ]);
  await resolveFeed(PAGE, { pauseMs: 0 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1], 'http://93.184.215.14/atom');
});

test('tries the usual paths when a page declares nothing', async () => {
  // Mirrors the beehiiv publications that serve /feed without advertising it.
  const calls = stubFetch([html('<html><head></head></html>'), ok]);
  await resolveFeed(PAGE, { pauseMs: 0 });
  assert.deepEqual(calls, [PAGE, 'http://93.184.215.14/feed']);
});

test('gives a clear error when a publication has no feed', async () => {
  const page = html('<html></html>');
  const calls = stubFetch([page, page, page, page, page, page]);
  await assert.rejects(resolveFeed(PAGE, { pauseMs: 0 }), /No RSS or Atom feed found/);
  assert.equal(calls.length, 6); // the page itself, then each candidate path
});

test('a declared feed cannot aim the server at a private address', async () => {
  const metadata = '<link rel="alternate" type="application/rss+xml" href="http://169.254.169.254/latest/meta-data/">';

  // The link-local candidate is refused before a request goes out, so the
  // same-origin paths are what answers.
  const calls = stubFetch([html(metadata), ok]);
  const { xml } = await resolveFeed(PAGE, { pauseMs: 0 });
  assert.equal(xml, '<rss></rss>');
  assert.ok(!calls.some((u) => String(u).includes('169.254.169.254')));

  // With nothing else to fall back on it fails, and still never asks.
  const page = html(metadata);
  const only = stubFetch([page, page, page, page, page, page]);
  await assert.rejects(resolveFeed(PAGE, { pauseMs: 0 }), /No RSS or Atom feed found/);
  assert.ok(!only.some((u) => String(u).includes('169.254.169.254')));
});

test('swaps the dead beehiiv RSS host for the live one', () => {
  assert.equal(
    repairFeedUrl('https://rss.hiivinternal.com/feeds/N4eCstxvgX.xml'),
    'https://rss.beehiiv.com/feeds/N4eCstxvgX.xml'
  );
  assert.equal(repairFeedUrl('https://example.com/feed'), 'https://example.com/feed');
});

test('repairs the dead beehiiv host a redirect points at', async () => {
  const calls = stubFetch([
    () => new Response('', { status: 301, headers: { location: 'https://rss.hiivinternal.com/feeds/x.xml' } }),
    ok,
  ]);
  await fetchFeed(URL, { pauseMs: 0 });
  assert.equal(calls[1], 'https://rss.beehiiv.com/feeds/x.xml');
});

test('reads only real feed links out of a page', () => {
  const links = discoverFeedLinks(
    `<link rel="stylesheet" href="/a.css">
     <link rel="alternate" type="application/rss+xml" href="/feed?x=1&amp;y=2">
     <link rel="alternate" type="application/atom+xml" href="https://other.example/atom">
     <link rel="alternate" type="application/json" href="/feed.json">
     <link rel="alternate" type="application/rss+xml">`,
    'https://example.com/blog/'
  );
  assert.deepEqual(links, ['https://example.com/feed?x=1&y=2', 'https://other.example/atom']);
});

test('tells a feed from a page', () => {
  assert.ok(looksLikeFeed('<?xml version="1.0"?><rss version="2.0"><channel>'));
  assert.ok(looksLikeFeed('<feed xmlns="http://www.w3.org/2005/Atom">'));
  assert.ok(looksLikeFeed('<rdf:RDF'));
  assert.ok(!looksLikeFeed('<!doctype html><html><head><title>Subscribe</title>'));
});

test('blocks IPv4-mapped IPv6 addresses that point at private ranges', async () => {
  for (const u of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/', 'http://[0:0:0:0:0:ffff:a00:1]/', 'http://[::ffff:192.168.1.1]/']) {
    await assert.rejects(assertPublicUrl(u), /private address/, u);
  }
  await assertPublicUrl('http://[::ffff:93.184.215.14]/');
});
