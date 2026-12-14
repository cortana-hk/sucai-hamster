import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADSENSE } from './config.js';
import { locales } from './i18n.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const template = fs.readFileSync(path.join(root, 'src/template.html'), 'utf8');
const keys = ['en', 'zh-hans', 'zh-hant', 'ru', 'ja', 'es'];

const SITE_URL = (process.env.SITE_URL || 'https://sucai-hamster.github.io').replace(/\/+$/, '');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPage(langKey) {
  const dict = locales[langKey];
  const isDefault = langKey === 'en';
  const assetPrefix = isDefault ? './' : '../';
  const homeHref = isDefault ? './' : '../';
  const canonical = isDefault ? `${SITE_URL}/` : `${SITE_URL}/${langKey}/`;
  const pageHref = (k) => (k === 'en' ? (isDefault ? './' : '../') : (isDefault ? `./${k}/` : `../${k}/`));

  const hreflangs = [
    ...keys.map((k) => `<link rel="alternate" hreflang="${locales[k].lang}" href="${k === 'en' ? `${SITE_URL}/` : `${SITE_URL}/${k}/`}" />`),
    `<link rel="alternate" hreflang="x-default" href="${SITE_URL}/" />`
  ].join('\n  ');

  const langOptions = keys.map((k) => `<option value="${pageHref(k)}" lang="${locales[k].lang}"${k === langKey ? ' selected' : ''}>${escapeHtml(locales[k].label)}</option>`).join('\n          ');
  const footerLangs = keys.map((k) => `<a href="${pageHref(k)}" hreflang="${locales[k].lang}" lang="${locales[k].lang}"${k === langKey ? ' aria-current="page"' : ''}>${escapeHtml(locales[k].label)}</a>`).join(' · ');

  let html = template.replace(/{{(\w+)}}/g, (match, key) => {
    if (key === 'htmlLang') return dict.lang;
    if (key === 'dir') return dict.dir;
    if (key === 'langKey') return langKey;
    if (key === 'assetPrefix') return assetPrefix;
    if (key === 'homeHref') return homeHref;
    if (key === 'canonical') return canonical;
    if (key === 'hreflangs') return hreflangs;
    if (key === 'langRedirectScript') return isDefault ? '<script src="./lang-redirect.js"></script>' : '';
    if (key === 'adsenseClient') return ADSENSE.client?.startsWith('ca-pub-') ? ADSENSE.client : 'ca-pub-XXXXXXXXXXXXXXXX';
    if (key === 'adsenseHeadScript') {
      return ADSENSE.client?.startsWith('ca-pub-')
        ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE.client}" crossorigin="anonymous"></script>`
        : '';
    }
    if (key === 'langOptions') return langOptions;
    if (key === 'footerLangs') return footerLangs;
    if (key in dict) return escapeHtml(dict[key]);
    throw new Error(`Missing template key: ${key}`);
  });

  const outDir = isDefault ? root : path.join(root, langKey);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
}

keys.forEach(renderPage);

const sitemapUrls = keys.map((k) => {
  const loc = k === 'en' ? `${SITE_URL}/` : `${SITE_URL}/${k}/`;
  const alternates = keys.map((alt) => `    <xhtml:link rel="alternate" hreflang="${locales[alt].lang}" href="${alt === 'en' ? `${SITE_URL}/` : `${SITE_URL}/${alt}/`}" />`).join('\n');
  return `  <url>\n    <loc>${loc}</loc>\n${alternates}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/" />\n  </url>`;
}).join('\n');

fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemapUrls}\n</urlset>\n`);
fs.writeFileSync(path.join(root, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);

const pubId = ADSENSE.client?.startsWith('ca-pub-') ? ADSENSE.client.replace('ca-', '') : 'pub-XXXXXXXXXXXXXXXX';
fs.writeFileSync(path.join(root, 'ads.txt'), `# Google AdSense authorized sellers. Replace pub-XXXXXXXXXXXXXXXX with your publisher ID.\ngoogle.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);

console.log(`Built ${keys.length} static language pages (${keys.join(', ')})`);
