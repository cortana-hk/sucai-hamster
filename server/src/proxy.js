const { config } = require('./config');

const BLOCKED_HOST_RE = /^(localhost|0\.0\.0\.0|::1|\[::1\]|.*\.(local|internal))$|^(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./i;

function assertAllowedProxyUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('无效的媒体地址'), { statusCode: 400 });
  }
  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOST_RE.test(host)) {
    throw Object.assign(new Error('禁止访问内网地址'), { statusCode: 403 });
  }
  const allowed = config.allowedProxySuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  if (!allowed) {
    throw Object.assign(new Error('该媒体域名不在中转白名单内'), { statusCode: 403 });
  }
  if (parsed.protocol !== 'https:') {
    if (parsed.protocol === 'http:' && /(^|\.)(xhscdn|rednotecdn)\.com$/i.test(host)) {
      parsed.protocol = 'https:';
    } else {
      throw Object.assign(new Error('仅支持 HTTPS 媒体地址'), { statusCode: 400 });
    }
  }
  return parsed;
}

async function proxyMedia(rawUrl, res, options = {}) {
  const parsed = assertAllowedProxyUrl(rawUrl);
  const upstream = await (options.fetchImpl || globalThis.fetch)(parsed.toString(), {
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ...(options.referer ? { Referer: options.referer } : {})
    },
    signal: AbortSignal.timeout(30000)
  });
  if (!upstream.ok || !upstream.body) {
    throw Object.assign(new Error(`媒体拉取失败（HTTP ${upstream.status}）`), { statusCode: 502 });
  }
  const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) res.setHeader('Content-Length', contentLength);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  if (options.filename) {
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(options.filename)}`);
  }
  res.status(200);
  if (typeof upstream.body.pipeTo === 'function') {
    await upstream.body.pipeTo(new WritableStream({
      write(chunk) {
        res.write(Buffer.from(chunk));
      },
      close() {
        res.end();
      },
      abort(reason) {
        res.destroy(reason);
      }
    }));
  } else {
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  }
}

module.exports = { assertAllowedProxyUrl, proxyMedia };
