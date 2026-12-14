const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('all 6 locales share identical keys and generated HTML has valid lang/hreflang', async () => {
  const webRoot = path.resolve(__dirname, '../../web');
  const { locales } = await import(pathToFileURL(path.join(webRoot, 'i18n.js')).href);
  const keys = ['en', 'zh-hans', 'zh-hant', 'ru', 'ja', 'es'];
  const expected = Object.keys(locales.en).sort();
  assert.deepEqual(Object.keys(locales).sort(), keys.slice().sort());

  for (const key of keys) {
    assert.deepEqual(Object.keys(locales[key]).sort(), expected, `locale ${key} key mismatch`);
    const htmlPath = key === 'en' ? path.join(webRoot, 'index.html') : path.join(webRoot, key, 'index.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.match(html, new RegExp(`<html lang="${locales[key].lang}"`));
    assert.ok(!html.includes('{{'), `unrendered placeholder in ${key}`);
    assert.ok(html.includes('rel="alternate" hreflang="x-default"'));
  }

  const rootHtml = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
  assert.match(rootHtml, /<html lang="en"/);
  assert.match(rootHtml, /<h1>Media Hamster<\/h1>/);
  assert.match(rootHtml, /<script src="\.\/lang-redirect\.js"><\/script>/);
});

test('lang-redirect.js matches browser language, falls back to English and honors manual choice', () => {
  const vm = require('node:vm');
  const code = fs.readFileSync(path.resolve(__dirname, '../../web/lang-redirect.js'), 'utf8');

  function run({ languages, saved = null, pathname = '/' }) {
    let redirected = null;
    const sandbox = {
      document: { documentElement: { dataset: { lang: 'en' } } },
      location: {
        pathname,
        href: `https://hamster.maxshare.co.uk${pathname}`,
        replace(url) { redirected = url; }
      },
      localStorage: { getItem: (k) => (k === 'preferred_lang' ? saved : null) },
      navigator: { languages },
      URL
    };
    vm.runInNewContext(code, sandbox);
    return redirected;
  }

  assert.equal(run({ languages: ['ru-RU', 'en'] }), 'https://hamster.maxshare.co.uk/ru/');
  assert.equal(run({ languages: ['zh-CN'] }), 'https://hamster.maxshare.co.uk/zh-hans/');
  assert.equal(run({ languages: ['zh-TW'] }), 'https://hamster.maxshare.co.uk/zh-hant/');
  assert.equal(run({ languages: ['ja-JP'] }), 'https://hamster.maxshare.co.uk/ja/');
  assert.equal(run({ languages: ['es-MX'] }), 'https://hamster.maxshare.co.uk/es/');
  assert.equal(run({ languages: ['fr-FR', 'de-DE'] }), null, 'unsupported browser languages fall back to English');
  assert.equal(run({ languages: ['zh-CN'], saved: 'en' }), null, 'manual English choice is respected');
  assert.equal(run({ languages: ['en-US'], saved: 'ja' }), 'https://hamster.maxshare.co.uk/ja/', 'returning visitor goes to saved language');
});
