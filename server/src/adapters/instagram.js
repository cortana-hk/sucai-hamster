const { BaseAdapter } = require('./base');
const { ParseError } = require('./xiaohongshu');
const { config } = require('../config');

const IG_URL_RE = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reels|reel|tv)\/([A-Za-z0-9_-]+)|instagr\.am\/(?:p|reel)\/([A-Za-z0-9_-]+)/i;
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const GRAPHQL_DOC_IDS = ['10015901848480474', '8845758582119845', '26929515570815394'];

function extractShortcode(url) {
  const m = String(url || '').match(IG_URL_RE);
  return m ? m[1] || m[2] : '';
}

function extractHashtags(text) {
  return [...String(text || '').matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
}

function normalizeGraphqlMedia(media, finalUrl, shortcode) {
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
  const comments = (media.edge_media_to_comment?.edges || []).map((e) => ({
    id: String(e.node.id || ''),
    nickname: e.node.owner?.username || 'anonymous',
    content: e.node.text || '',
    images: [],
    likeCount: Number(e.node.edge_liked_by?.count || 0),
    subComments: (e.node.edge_threaded_comments?.edges || []).map((s) => ({
      id: String(s.node.id || ''),
      nickname: s.node.owner?.username || 'anonymous',
      content: s.node.text || '',
      images: [],
      likeCount: 0,
      subComments: []
    }))
  }));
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
    comments,
    tags: extractHashtags(caption),
    stats: { likedCount: Number(media.edge_media_preview_like?.count || media.edge_liked_by?.count || 0) },
    fetchedAt: Date.now()
  };
}

function normalizeOembed(oe, finalUrl, shortcode) {
  const caption = oe.title || '';
  return {
    platform: 'instagram',
    platformName: 'Instagram',
    noteId: shortcode || String(oe.media_id || ''),
    url: finalUrl,
    type: 'image',
    title: caption.split('\n')[0].slice(0, 100),
    desc: caption,
    rawText: caption,
    author: { nickname: oe.author_name || '' },
    images: oe.thumbnail_url ? [{ url: oe.thumbnail_url, width: Number(oe.thumbnail_width || 0), height: Number(oe.thumbnail_height || 0) }] : [],
    videos: [],
    comments: [],
    tags: extractHashtags(caption),
    partial: true,
    fetchedAt: Date.now()
  };
}

async function parseInstagram(url, options = {}) {
  const shortcode = extractShortcode(url);
  if (!shortcode) throw new ParseError('INVALID_URL', '无效的 Instagram 帖子链接');
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const cookie = options.cookie ?? config.instagramCookie ?? '';
  const headers = {
    'User-Agent': DEFAULT_UA,
    'Accept-Language': 'en-US,en;q=0.9',
    'X-IG-App-ID': '936619743392459',
    ...(cookie ? { Cookie: cookie } : {})
  };

  if (cookie) {
    for (const docId of GRAPHQL_DOC_IDS) {
      try {
        const gqlUrl = new URL('https://www.instagram.com/api/graphql');
        gqlUrl.searchParams.set('variables', JSON.stringify({ shortcode }));
        gqlUrl.searchParams.set('doc_id', docId);
        gqlUrl.searchParams.set('lsd', 'AVqbxe3J_YA');
        const res = await fetchImpl(gqlUrl, {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-FB-LSD': 'AVqbxe3J_YA',
            'X-ASBD-ID': '129477',
            'Sec-Fetch-Site': 'same-origin'
          },
          signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) continue;
        const json = await res.json();
        const media = json?.data?.xdt_shortcode_media;
        if (media) return normalizeGraphqlMedia(media, url, shortcode);
      } catch { /* try next strategy */ }
    }
  }

  const oembedUrl = `https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(url)}`;
  const res = await fetchImpl(oembedUrl, {
    headers,
    signal: AbortSignal.timeout(10000)
  });
  if (res.status === 404 || res.status === 400) {
    throw new ParseError('NOTE_NOT_FOUND', 'Instagram 帖子不存在、已删除或为私密账号内容');
  }
  if (!res.ok) {
    throw new ParseError('FETCH_FAILED', `Instagram 请求失败（HTTP ${res.status}）`);
  }
  const oe = await res.json();
  if (!oe?.thumbnail_url && !oe?.title) {
    throw new ParseError('NOTE_NOT_FOUND', '未能提取到 Instagram 内容');
  }
  return normalizeOembed(oe, url, shortcode);
}

class InstagramAdapter extends BaseAdapter {
  constructor(options = {}) {
    super('instagram', 'Instagram');
    this.cookie = options.cookie ?? config.instagramCookie ?? '';
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
  }

  match(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am';
    } catch {
      return false;
    }
  }

  async parse(url, options = {}) {
    return parseInstagram(url, { cookie: options.cookie ?? this.cookie, fetchImpl: options.fetchImpl ?? this.fetchImpl });
  }
}

module.exports = { InstagramAdapter, ParseError, extractShortcode, normalizeGraphqlMedia, normalizeOembed, parseInstagram };
