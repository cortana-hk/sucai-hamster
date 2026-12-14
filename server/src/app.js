const express = require('express');
const { config } = require('./config');
const { AdapterRegistry } = require('./adapters/registry');
const { XiaohongshuAdapter, ParseError } = require('./adapters/xiaohongshu');
const { DouyinAdapter } = require('./adapters/douyin');
const { InstagramAdapter } = require('./adapters/instagram');
const { assertAllowedProxyUrl, proxyMedia } = require('./proxy');

function toProxyUrl(originalUrl, baseUrl) {
  if (!originalUrl) return '';
  return `${baseUrl}/api/proxy?url=${encodeURIComponent(originalUrl)}`;
}

function decorateMedia(item, baseUrl) {
  if (typeof item === 'string') {
    return { url: item, downloadUrl: toProxyUrl(item, baseUrl) };
  }
  return {
    ...item,
    url: item.url,
    downloadUrl: toProxyUrl(item.url, baseUrl),
    ...(item.coverUrl ? { coverDownloadUrl: toProxyUrl(item.coverUrl, baseUrl) } : {})
  };
}

function decorateResult(result, req) {
  const baseUrl = process.env.PUBLIC_BASE_URL
    ? config.publicBaseUrl
    : `${req.protocol}://${req.get('host')}`;
  const comments = (result.comments || []).map((c) => ({
    ...c,
    images: (c.images || []).map((img) => decorateMedia(img, baseUrl)),
    subComments: (c.subComments || []).map((sc) => ({ ...sc, images: (sc.images || []).map((img) => decorateMedia(img, baseUrl)) }))
  }));
  return {
    ...result,
    images: (result.images || []).map((img) => decorateMedia(img, baseUrl)),
    videos: (result.videos || []).map((v) => decorateMedia(v, baseUrl)),
    comments
  };
}

function createApp(options = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const registry = options.registry || new AdapterRegistry()
    .register(new XiaohongshuAdapter(options.xhsOptions))
    .register(new InstagramAdapter(options.instagramOptions))
    .register(new DouyinAdapter());

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', platforms: registry.list() });
  });

  app.post('/api/parse', async (req, res, next) => {
    try {
      const { url } = req.body || {};
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
        return res.status(400).json({ code: 'INVALID_URL', message: '请提供以 http/https 开头的有效链接' });
      }
      const adapter = registry.find(url.trim());
      if (!adapter) {
        return res.status(400).json({ code: 'UNSUPPORTED_PLATFORM', message: '暂不支持该平台，目前支持 rednote（小红书）与 Instagram 链接' });
      }
      const result = await adapter.parse(url.trim());
      res.json({ code: 0, data: decorateResult(result, req) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/proxy', async (req, res, next) => {
    try {
      const target = String(req.query.url || '');
      assertAllowedProxyUrl(target);
      await proxyMedia(target, res, { filename: req.query.filename, fetchImpl: options.fetchImpl });
    } catch (err) {
      next(err);
    }
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.statusCode || (err instanceof ParseError ? 422 : 500);
    if (status >= 500) console.error('[server]', err.message);
    res.status(status).json({
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || '服务内部错误，请稍后重试'
    });
  });

  return app;
}

module.exports = { createApp };
