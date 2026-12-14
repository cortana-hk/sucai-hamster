export const NOTE_ID_RE = /\/(?:explore|discovery\/item)\/([0-9a-fA-F]{24})|\/user\/profile\/[0-9a-fA-F]{24}\/([0-9a-fA-F]{24})/i;

export function extractNoteId(url) {
  const m = String(url || '').match(NOTE_ID_RE);
  return m ? m[1] || m[2] : '';
}

export function pickImageUrl(img) {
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

export function extractInitialState(html) {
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
  const legacy = state?.noteData?.data?.noteData;
  if (legacy) return { note: legacy };
  return null;
}

export function buildResultFromNote(detail, finalUrl, noteId) {
  const note = detail?.note || detail;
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
    author: { nickname: note.user?.nickname || note.user?.nickName || '' },
    images,
    videos,
    comments,
    tags: (note.tagList || note.tags || []).map((t) => t.name || t).filter(Boolean),
    fetchedAt: Date.now()
  };
}

export function parseNoteHtml(html, finalUrl) {
  const noteId = extractNoteId(finalUrl);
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
      author: { nickname: '' },
      images: fallback.images,
      videos: [],
      comments: [],
      tags: [],
      partial: true,
      fetchedAt: Date.now()
    };
  }
  throw new Error('未能提取到笔记内容，链接可能已失效、需要登录或触发了平台验证');
}

export function extractUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s"'<>，。；！？）】]+/i);
  return m ? m[0].replace(/[),.;!?]+$/, '') : '';
}
