const { BaseAdapter } = require('./base');
const { config } = require('../config');

const NOTE_ID_RE = /\/(?:explore|discovery\/item)\/([0-9a-fA-F]{24})|\/user\/profile\/[0-9a-fA-F]{24}\/([0-9a-fA-F]{24})/i;
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

class ParseError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function extractNoteId(url) {
  const m = String(url).match(NOTE_ID_RE);
  return m ? m[1] || m[2] : '';
}

function pickImageUrl(img) {
  if (!img) return '';
  const infoList = Array.isArray(img.infoList) ? img.infoList : [];
  const preferred = infoList.find((it) => it.imageScene === 'WB_DFT') || infoList[0];
  return preferred?.url || img.urlDefault || img.urlPre || img.url || '';
}

function normalizeComment(comment) {
  const pictures = Array.isArray(comment.pictures) ? comment.pictures : (Array.isArray(comment.images) ? comment.images : []);
  const sub = comment.subComments || comment.subCommentList || [];
  return {
    id: String(comment.id || comment.commentId || ''),
    nickname: comment.userInfo?.nickname || comment.user?.nickname || '匿名用户',
    content: comment.content || comment.text || '',
    images: pictures.map((p) => ({ url: pickImageUrl(p) })).filter((p) => p.url),
    likeCount: Number(comment.likeCount || comment.likes || 0),
    time: comment.createTime || comment.time || '',
    subComments: Array.isArray(sub) ? sub.map(normalizeComment) : []
  };
}

function extractInitialState(html) {
  const marker = 'window.__INITIAL_STATE__';
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const eq = html.indexOf('=', start + marker.length);
  const end = html.indexOf('</script>', eq);
  if (eq === -1 || end === -1) return null;
  const raw = html.slice(eq + 1, end).trim().replace(/;\s*$/, '');
  try {
    const jsonLike = raw
      .replace(/:\s*undefined\b/g, ':null')
      .replace(/new Set\((\[[^\]]*\])\)/g, '$1')
      .replace(/new Map\(\[\]\)/g, '{}')
      .replace(/:\s*NaN\b/g, ':null')
      .replace(/:\s*-?Infinity\b/g, ':null');
    return JSON.parse(jsonLike);
  } catch {
    return null;
  }
}

function extractMetaFallback(html) {
  const readMeta = (key, attr = 'property') => {
    const re = new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content=["']([^"']*)["']`, 'i');
    const m = html.match(re);
    if (m) return m[1];
    const reAlt = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${attr}=["']${key}["']`, 'i');
    return html.match(reAlt)?.[1] || '';
  };
  const decode = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const title = decode(readMeta('og:title') || readMeta('twitter:title'));
  const desc = decode(readMeta('og:description') || readMeta('description', 'name'));
  const img = readMeta('og:image');
  return { title, desc, images: img ? [{ url: img }] : [] };
}

function extractNote(state, noteId) {
  const detailMap = state?.note?.noteDetailMap || state?.note?.noteDetails || {};
  if (noteId && detailMap[noteId]) return detailMap[noteId];
  const keys = Object.keys(detailMap);
  if (keys.length) return detailMap[keys[0]];
  if (state?.note?.note && typeof state.note.note === 'object') return { note: state.note.note };
  return null;
}

function buildResultFromNote(detail, finalUrl, noteId) {
  const note = detail.note || detail;
  if (!note || typeof note !== 'object') return null;

  const images = (Array.isArray(note.imageList) ? note.imageList : [])
    .map((img) => ({
      url: pickImageUrl(img),
      width: Number(img.width || 0),
      height: Number(img.height || 0)
    }))
    .filter((img) => img.url);

  const videos = [];
  const stream = note.video?.media?.stream || note.video?.stream || {};
  const candidates = [
    ...(stream.h264 || []),
    ...(stream.h265 || []),
    ...(stream.av1 || [])
  ];
  const bestVideo = candidates.find((v) => v.masterUrl || (Array.isArray(v.backupUrls) && v.backupUrls.length));
  if (bestVideo) {
    videos.push({
      url: bestVideo.masterUrl || bestVideo.backupUrls[0],
      coverUrl: pickImageUrl(note.video?.image?.firstFrame || note.video?.cover) || images[0]?.url || '',
      duration: Number(note.video?.capa?.duration || bestVideo.duration || 0)
    });
  }

  const rawComments = Array.isArray(detail.comments)
    ? detail.comments
    : (detail.comments?.list || detail.commentList || []);
  const comments = rawComments.map(normalizeComment);

  const title = note.title || '';
  const desc = note.desc || '';
  if (!title && !desc && images.length === 0 && videos.length === 0) return null;

  return {
    platform: 'xiaohongshu',
    platformName: '小红书',
    noteId: noteId || note.noteId || '',
    url: finalUrl,
    type: videos.length ? 'video' : 'image',
    title,
    desc,
    rawText: [title, desc].filter(Boolean).join('\n'),
    author: {
      nickname: note.user?.nickname || note.user?.nickName || '',
      avatar: note.user?.avatar || ''
    },
    images,
    videos,
    comments,
    tags: (note.tagList || note.tags || []).map((t) => t.name || t).filter(Boolean),
    stats: {
      likedCount: Number(note.interactInfo?.likedCount || 0),
      collectedCount: Number(note.interactInfo?.collectedCount || 0),
      commentCount: Number(note.interactInfo?.commentCount || comments.length)
    },
    fetchedAt: Date.now()
  };
}

class XiaohongshuAdapter extends BaseAdapter {
  constructor(options = {}) {
    super('xiaohongshu', '小红书');
    this.cookie = options.cookie ?? config.xhsCookie;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
  }

  match(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'xiaohongshu.com' || host.endsWith('.xiaohongshu.com') ||
        host === 'rednote.com' || host.endsWith('.rednote.com') ||
        host === 'xhslink.com' || host.endsWith('.xhslink.com') ||
        host === 'xhslink.cn' || host.endsWith('.xhslink.cn');
    } catch {
      return false;
    }
  }

  async resolveShortLink(url, cookie) {
    if (!/xhslink\.(com|cn)/i.test(url)) return url;
    const res = await this.fetchImpl(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': DEFAULT_UA,
        ...(cookie ? { Cookie: cookie } : {})
      },
      signal: AbortSignal.timeout(config.requestTimeoutMs)
    });
    return res.url || url;
  }

  async fetchNoteHtml(url, cookie) {
    const res = await this.fetchImpl(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': DEFAULT_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        Referer: 'https://www.rednote.com/',
        ...(cookie ? { Cookie: cookie } : {})
      },
      signal: AbortSignal.timeout(config.requestTimeoutMs)
    });
    if (!res.ok) {
      throw new ParseError('FETCH_FAILED', `笔记页面请求失败（HTTP ${res.status}）`);
    }
    return res.text();
  }

  async parse(inputUrl, options = {}) {
    let finalUrl;
    try {
      finalUrl = await this.resolveShortLink(inputUrl, options.cookie ?? this.cookie);
    } catch {
      finalUrl = inputUrl;
    }
    finalUrl = finalUrl.replace(/^https?:\/\/(?:www\.)?xiaohongshu\.com/i, 'https://www.rednote.com');
    const noteId = extractNoteId(finalUrl);
    const html = await this.fetchNoteHtml(finalUrl, options.cookie ?? this.cookie);

    if (/登录后查看|扫码登录|login-container/i.test(html) && !html.includes('__INITIAL_STATE__')) {
      throw new ParseError('LOGIN_REQUIRED', '该内容需要登录态才能查看，请在服务端配置 Cookie');
    }

    const state = extractInitialState(html);
    const detail = state ? extractNote(state, noteId) : null;
    const result = detail ? buildResultFromNote(detail, finalUrl, noteId) : null;
    if (result) return result;

    const fallback = extractMetaFallback(html);
    if (fallback.title || fallback.desc || fallback.images.length) {
      return {
        platform: 'xiaohongshu',
        platformName: '小红书',
        noteId,
        url: finalUrl,
        type: 'image',
        title: fallback.title,
        desc: fallback.desc,
        rawText: [fallback.title, fallback.desc].filter(Boolean).join('\n'),
        author: { nickname: '', avatar: '' },
        images: fallback.images,
        videos: [],
        comments: [],
        tags: [],
        stats: { likedCount: 0, collectedCount: 0, commentCount: 0 },
        fetchedAt: Date.now(),
        partial: true
      };
    }

    if (/验证|安全限制|风控|verify/i.test(html)) {
      throw new ParseError('RISK_CONTROL', '触发了平台安全验证，请稍后重试或在服务端配置有效 Cookie');
    }
    throw new ParseError('NOTE_NOT_FOUND', '未能提取到笔记内容，链接可能已失效或平台页面结构已更新');
  }
}

module.exports = { XiaohongshuAdapter, ParseError, extractInitialState, buildResultFromNote, extractNoteId };
