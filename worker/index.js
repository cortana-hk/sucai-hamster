const NOTE_ID_RE = /\/(?:explore|discovery\/item)\/([0-9a-fA-F]{24})|\/user\/profile\/[0-9a-fA-F]{24}\/([0-9a-fA-F]{24})/i;
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BLOCKED_HOST_RE = /^(localhost|0\.0\.0\.0|::1|\[::1\]|.*\.(local|internal))$|^(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./i;
const ALLOWED_PROXY_SUFFIXES = ['xhscdn.com', 'xiaohongshu.com', 'rednote.com', 'rednotecdn.com', 'xhslink.com', 'instagram.com', 'cdninstagram.com', 'fbcdn.net', 'douyinpic.com', 'douyincdn.com', 'hdslb.com', 'sinaimg.cn'];
const IG_URL_RE = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reels|reel|tv)\/([A-Za-z0-9_-]+)|instagr\.am\/(?:p|reel)\/([A-Za-z0-9_-]+)/i;
const IG_DOC_IDS = ['10015901848480474', '8845758582119845', '26929515570815394'];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function extractNoteId(url) {
  const m = String(url || '').match(NOTE_ID_RE);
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

function extractNote(state, noteId) {
  const detailMap = state?.note?.noteDetailMap || state?.note?.noteDetails || {};
  if (noteId && detailMap[noteId]) return detailMap[noteId];
  const keys = Object.keys(detailMap);
  if (keys.length) return detailMap[keys[0]];
  const legacy = state?.noteData?.data?.noteData;
  if (legacy) return { note: legacy };
  return null;
}

function buildResult(detail, finalUrl, noteId) {
  const note = detail?.note || detail;
  if (!note || typeof note !== 'object') return null;
  const images = (Array.isArray(note.imageList) ? note.imageList : [])
    .map((img) => ({ url: pickImageUrl(img), width: Number(img.width || 0), height: Number(img.height || 0) }))
    .filter((img) => img.url);
  const videos = [];
  const stream = note.video?.media?.stream || note.video?.stream || {};
  const candidates = [...(stream.h266 || []), ...(stream.h264 || []), ...(stream.h265 || []), ...(stream.av1 || [])];
  const bestVideo = candidates.find((v) => v.masterUrl || (Array.isArray(v.backupUrls) && v.backupUrls.length));
  if (bestVideo) {
    videos.push({
      url: bestVideo.masterUrl || bestVideo.backupUrls[0],
      coverUrl: pickImageUrl(note.video?.image?.firstFrame || note.video?.cover) || images[0]?.url || '',
      duration: Number(note.video?.capa?.duration || bestVideo.duration || 0)
    });
  }
  const rawComments = Array.isArray(detail.comments) ? detail.comments : (detail.comments?.list || detail.commentList || []);
  const title = note.title || '';
  const desc = note.desc || '';
  if (!title && !desc && !images.length && !videos.length) return null;
  return {
    platform: 'xiaohongshu',
    platformName: '小红书',
    noteId: noteId || note.noteId || '',
    url: finalUrl,
    type: videos.length ? 'video' : 'image',
    title,
    desc,
    rawText: [title, desc].filter(Boolean).join('\n'),
    author: { nickname: note.user?.nickname || note.user?.nickName || '' },
    images,
    videos,
    comments: rawComments.map(normalizeComment),
    tags: (note.tagList || note.tags || []).map((t) => t.name || t).filter(Boolean),
    fetchedAt: Date.now()
  };
}

function extractIgShortcode(url) {
  const m = String(url || '').match(IG_URL_RE);
  return m ? m[1] || m[2] : '';
}

function igHashtags(text) {
  return [...String(text || '').matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
}

function normalizeIgGraphql(media, finalUrl, shortcode) {
  const nodes = Array.isArray(media.edge_sidecar_to_children?.edges) && media.edge_sidecar_to_children.edges.length
    ? media.edge_sidecar_to_children.edges.map((e) => e.node)
    : [media];
  const images = [];
  const videos = [];
  for (const node of nodes) {
    const imgUrl = node.display_url || node.thumbnail_src;
    if (imgUrl) images.push({ url: imgUrl, width: Number(node.dimensions?.width || 0), height: Number(node.dimensions?.height || 0) });
    if (node.is_video && node.video_url) {
      videos.push({ url: node.video_url, coverUrl: imgUrl || '', duration: Math.round(Number(node.video_duration || 0)) });
    }
  }
  const caption = media.edge_media_to_caption?.edges?.[0]?.node?.text || '';
  return {
    platform: 'instagram',
    platformName: 'Instagram',
    noteId: shortcode,
    url: finalUrl,
    type: videos.length ? 'video' : 'image',
    title: caption.split('\n')[0].slice(0, 100),
    desc: caption,
    rawText: caption,
    author: { nickname: media.owner?.username || '' },
    images,
    videos,
    comments: (media.edge_media_to_comment?.edges || []).map((e) => ({
      id: String(e.node.id || ''),
      nickname: e.node.owner?.username || 'anonymous',
      content: e.node.text || '',
      images: [],
      likeCount: Number(e.node.edge_liked_by?.count || 0),
      subComments: []
    })),
    tags: igHashtags(caption),
    stats: { likedCount: Number(media.edge_media_preview_like?.count || media.edge_liked_by?.count || 0) },
    fetchedAt: Date.now()
  };
}

async function handleInstagramParse(url, env) {
  const shortcode = extractIgShortcode(url);
  if (!shortcode) return jsonResponse({ code: 'INVALID_URL', message: '无效的 Instagram 帖子链接' }, 400);
  const baseHeaders = {
    'User-Agent': DEFAULT_UA,
    'Accept-Language': 'en-US,en;q=0.9',
    'X-IG-App-ID': '936619743392459',
    ...(env.INSTAGRAM_COOKIE ? { Cookie: env.INSTAGRAM_COOKIE } : {})
  };

  if (env.INSTAGRAM_COOKIE) {
    for (const docId of IG_DOC_IDS) {
      try {
        const gql = new URL('https://www.instagram.com/api/graphql');
        gql.searchParams.set('variables', JSON.stringify({ shortcode }));
        gql.searchParams.set('doc_id', docId);
        gql.searchParams.set('lsd', 'AVqbxe3J_YA');
        const res = await fetch(gql, {
          method: 'POST',
          headers: { ...baseHeaders, 'Content-Type': 'application/x-www-form-urlencoded', 'X-FB-LSD': 'AVqbxe3J_YA', 'X-ASBD-ID': '129477' }
        });
        if (!res.ok) continue;
        const media = (await res.json())?.data?.xdt_shortcode_media;
        if (media) return jsonResponse({ code: 0, data: normalizeIgGraphql(media, url, shortcode) });
      } catch { /* fallback to oEmbed */ }
    }
  }

  const res = await fetch(`https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(url)}`, { headers: baseHeaders });
  if (!res.ok) {
    return jsonResponse({ code: 'NOTE_NOT_FOUND', message: 'Instagram 帖子不存在、已删除或为私密账号内容' }, 422);
  }
  const oe = await res.json();
  const caption = oe.title || '';
  return jsonResponse({
    code: 0,
    data: {
      platform: 'instagram',
      platformName: 'Instagram',
      noteId: shortcode || String(oe.media_id || ''),
      url,
      type: 'image',
      title: caption.split('\n')[0].slice(0, 100),
      desc: caption,
      rawText: caption,
      author: { nickname: oe.author_name || '' },
      images: oe.thumbnail_url ? [{ url: oe.thumbnail_url, width: Number(oe.thumbnail_width || 0), height: Number(oe.thumbnail_height || 0) }] : [],
      videos: [],
      comments: [],
      tags: igHashtags(caption),
      partial: true,
      fetchedAt: Date.now()
    }
  });
}

async function handleParse(url, env) {
  if (/instagram\.com|instagr\.am/i.test(url)) return handleInstagramParse(url, env);
  let finalUrl = url.replace(/^https?:\/\/(?:www\.)?xiaohongshu\.com/i, 'https://www.rednote.com');
  if (/xhslink\.(com|cn)/i.test(url)) {
    const head = await fetch(url, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': DEFAULT_UA } });
    const loc = head.headers.get('location');
    if (loc) {
      finalUrl = (loc.startsWith('http') ? loc : new URL(loc, url).toString())
        .replace(/^https?:\/\/(?:www\.)?xiaohongshu\.com/i, 'https://www.rednote.com');
    }
  }
  const noteId = extractNoteId(finalUrl);
  const res = await fetch(finalUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent': DEFAULT_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
      'sec-ch-ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': '"Windows"',
      Referer: 'https://www.rednote.com/',
      ...(env.XHS_COOKIE ? { Cookie: env.XHS_COOKIE } : {})
    }
  });
  const html = await res.text();
  const state = extractInitialState(html);
  const detail = state ? extractNote(state, noteId) : null;
  const data = detail ? buildResult(detail, finalUrl, noteId) : null;
  if (!data) {
    return jsonResponse({ code: 'NOTE_NOT_FOUND', message: '未能提取到笔记内容，可能需要登录 Cookie 或触发了平台验证' }, 422);
  }
  return jsonResponse({ code: 0, data });
}

async function handleProxy(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'https:' || BLOCKED_HOST_RE.test(host)) {
    return jsonResponse({ code: 'FORBIDDEN', message: '非法媒体地址' }, 403);
  }
  if (!ALLOWED_PROXY_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) {
    return jsonResponse({ code: 'FORBIDDEN', message: '媒体域名不在白名单内' }, 403);
  }
  const upstream = await fetch(parsed.toString(), {
    headers: {
      'User-Agent': DEFAULT_UA,
      Referer: /(xhscdn|rednotecdn)\.com$/i.test(host) ? 'https://www.rednote.com/' : 'https://www.douyin.com/'
    }
  });
  const headers = new Headers(CORS_HEADERS);
  headers.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=86400');
  return new Response(upstream.body, { status: upstream.status, headers });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
    const url = new URL(request.url);
    const target = url.searchParams.get('url');
    try {
      if (url.pathname === '/api/health') return jsonResponse({ status: 'ok' });
      if (url.pathname === '/api/parse') {
        if (!target || !/^https?:\/\//i.test(target)) return jsonResponse({ code: 'INVALID_URL', message: '缺少有效链接' }, 400);
        return await handleParse(target, env);
      }
      if (url.pathname === '/api/proxy') {
        if (!target) return jsonResponse({ code: 'INVALID_URL', message: '缺少媒体地址' }, 400);
        return await handleProxy(target);
      }
      return jsonResponse({ code: 'NOT_FOUND', message: 'Not Found' }, 404);
    } catch (err) {
      return jsonResponse({ code: 'ERROR', message: err.message || 'Worker 执行失败' }, 500);
    }
  }
};
