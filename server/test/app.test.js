const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { assertAllowedProxyUrl } = require('../src/proxy');

test('assertAllowedProxyUrl blocks SSRF targets', () => {
  assert.equal(assertAllowedProxyUrl('http://sns-web-i10.rednotecdn.com/a.webp').protocol, 'https:');
  assert.throws(() => assertAllowedProxyUrl('http://example.com/a.webp'), /白名单/);
  assert.throws(() => assertAllowedProxyUrl('https://127.0.0.1/a.webp'), /内网/);
  assert.throws(() => assertAllowedProxyUrl('https://192.168.1.1/a.webp'), /内网/);
  assert.throws(() => assertAllowedProxyUrl('https://evil.com/a.webp'), /白名单/);
  assert.equal(assertAllowedProxyUrl('https://sns-webpic-qc.xhscdn.com/a.webp').hostname, 'sns-webpic-qc.xhscdn.com');
});

test('Express app exposes health, parse and proxy endpoints', async (t) => {
  const mockFetch = async (url) => {
    if (String(url).includes('xhscdn.com')) {
      return new Response(Buffer.from('fake-image'), { status: 200, headers: { 'content-type': 'image/webp' } });
    }
    return new Response(`<script>window.__INITIAL_STATE__={"note":{"noteDetailMap":{"abc":{"note":{"title":"T","desc":"D","imageList":[{"urlDefault":"https://sns-webpic-qc.xhscdn.com/a.webp"}]}}}}};</script>`, { status: 200 });
  };
  const app = createApp({
    fetchImpl: mockFetch,
    xhsOptions: { fetchImpl: mockFetch }
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.status, 'ok');
  assert.equal(health.platforms.length, 3);

  const bad = await fetch(`${base}/api/parse`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: 'https://unknown.example.com/1' })
  });
  assert.equal(bad.status, 400);

  const parsed = await (await fetch(`${base}/api/parse`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.xiaohongshu.com/explore/65f1a2b3c4d5e6f7a8b9c0d1' })
  })).json();
  assert.equal(parsed.code, 0);
  assert.match(parsed.data.images[0].downloadUrl, /\/api\/proxy\?url=/);

  const proxied = await fetch(parsed.data.images[0].downloadUrl);
  assert.equal(proxied.status, 200);
  assert.equal(proxied.headers.get('content-type'), 'image/webp');
  assert.equal(await proxied.text(), 'fake-image');

  const blocked = await fetch(`${base}/api/proxy?url=${encodeURIComponent('https://evil.com/a')}`);
  assert.equal(blocked.status, 403);
});
