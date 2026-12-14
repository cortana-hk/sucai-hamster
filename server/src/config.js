require('node:process');

const config = {
  port: Number(process.env.PORT || 3000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/+$/, ''),
  xhsCookie: process.env.XHS_COOKIE || '',
  instagramCookie: process.env.INSTAGRAM_COOKIE || '',
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 15000),
  allowedProxySuffixes: [
    'xhscdn.com',
    'xiaohongshu.com',
    'rednote.com',
    'rednotecdn.com',
    'xhslink.com',
    'instagram.com',
    'cdninstagram.com',
    'fbcdn.net',
    'douyinpic.com',
    'douyincdn.com',
    'iesdouyin.com',
    'bytecdn.cn',
    'bdstatic.com',
    'biliapi.net',
    'hdslb.com',
    'sinaimg.cn'
  ]
};

module.exports = { config };
