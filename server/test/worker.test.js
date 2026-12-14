const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Cloudflare Worker handles parse, proxy and CORS headers', async (t) => {
  const code = fs.readFileSync(path.resolve(__dirname, '../../worker/index.js'), 'utf8');
  const worker = (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;

  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  const state = {
    note: {
      noteDetailMap: {
        '65f1a2b3c4d5e6f7a8b9c0d1': {
          note: { title: 'Test Note', desc: 'Body', imageList: [{ urlDefault: 'https://sns-webpic-qc.xhscdn.com/1.webp' }] }
        }
      }
    }
  };

  globalThis.fetch = async (url) => {
    if (String(url).includes('xhscdn.com')) {
      return new Response(Buffer.from('img'), { status: 200, headers: { 'content-type': 'image/webp' } });
    }
    return new Response(`<script>window.__INITIAL_STATE__=${JSON.stringify(state)};</script>`, { status: 200 });
  };

  const parseRes = await worker.fetch(new Request('https://hamster-api.maxshare.co.uk/api/parse?url=https://www.xiaohongshu.com/explore/65f1a2b3c4d5e6f7a8b9c0d1'), {});
  assert.equal(parseRes.status, 200);
  assert.equal(parseRes.headers.get('access-control-allow-origin'), '*');
  const parsed = await parseRes.json();
  assert.equal(parsed.data.title, 'Test Note');

  const proxyRes = await worker.fetch(new Request('https://hamster-api.maxshare.co.uk/api/proxy?url=https://sns-webpic-qc.xhscdn.com/1.webp'), {});
  assert.equal(proxyRes.status, 200);
  assert.equal(proxyRes.headers.get('content-type'), 'image/webp');

  const preflight = await worker.fetch(new Request('https://hamster-api.maxshare.co.uk/api/parse', { method: 'OPTIONS' }), {});
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, OPTIONS');
});
