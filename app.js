import { extractUrl } from './parser.js';
import { locales } from './i18n.js';
import { initAds } from './ads.js';
import { WORKER_URL } from './config.js';

const $ = (id) => document.getElementById(id);
const langKey = document.documentElement.dataset.lang || 'en';
const t = locales[langKey] || locales.en;

const form = $('parse-form');
const urlInput = $('url-input');
const parseBtn = $('parse-btn');
const pasteBtn = $('paste-btn');
const formStatus = $('form-status');
const resultSection = $('result-section');
const historyCard = $('history-card');
const historyList = $('history-list');
const clearHistoryBtn = $('clear-history');
const langSwitcher = $('lang-switcher');

const HISTORY_KEY = 'sucai_hamster_history';

langSwitcher.addEventListener('change', () => {
  const targetPath = new URL(langSwitcher.value, location.href).pathname;
  const matched = ['zh-hans', 'zh-hant', 'ru', 'ja', 'es'].find((k) => targetPath.includes(`/${k}/`)) || 'en';
  localStorage.setItem('preferred_lang', matched);
  window.location.href = langSwitcher.value;
});

initAds();

function setStatus(text, ok = false) {
  formStatus.textContent = text;
  formStatus.classList.toggle('ok', ok);
}

async function fetchAndParse(rawUrl) {
  const res = await fetch(`${WORKER_URL}/api/parse?url=${encodeURIComponent(rawUrl)}`);
  const data = await res.json();
  if (!res.ok || data.code !== 0) throw new Error(data.message || t.statusFail);
  return data.data;
}

function proxiedMediaUrl(mediaUrl) {
  return `${WORKER_URL}/api/proxy?url=${encodeURIComponent(mediaUrl)}`;
}

async function downloadMedia(mediaUrl, filename) {
  try {
    const res = await fetch(proxiedMediaUrl(mediaUrl));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
  } catch {
    window.open(mediaUrl, '_blank', 'noopener,noreferrer');
  }
}

const copyTimers = new WeakMap();
async function copyText(button, text, tipEl) {
  if (!text) return;
  clearTimeout(copyTimers.get(button));
  try {
    await navigator.clipboard.writeText(text);
    tipEl.textContent = t.copiedTip;
  } catch {
    tipEl.textContent = t.copyFailedTip;
  }
  tipEl.setAttribute('data-show', '');
  copyTimers.set(button, setTimeout(() => {
    tipEl.removeAttribute('data-show');
    tipEl.textContent = '';
  }, 2000));
}

function makeCopyButton(label, getText) {
  const wrap = document.createElement('span');
  wrap.className = 'copyable';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-ghost btn-sm';
  btn.textContent = label;
  const tip = document.createElement('span');
  tip.className = 'copy-tip';
  tip.setAttribute('role', 'status');
  btn.addEventListener('click', () => copyText(btn, getText(), tip));
  wrap.append(btn, tip);
  return wrap;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderResult(result) {
  resultSection.replaceChildren();

  const metaCard = el('div', 'card');
  const metaRow = el('div', 'meta-row');
  metaRow.append(el('span', 'tag', result.platformName));
  if (result.author?.nickname) metaRow.append(el('span', '', `@${result.author.nickname}`));
  const link = el('a', '', t.originalLink);
  link.href = result.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  metaRow.append(link);
  metaCard.append(metaRow);
  resultSection.append(metaCard);

  if (result.videos?.length) {
    const video = result.videos[0];
    const card = el('section', 'card');
    const head = el('div', 'section-head');
    head.append(el('h2', '', `${t.videoTitle}${video.duration ? ` (${video.duration}s)` : ''}`));
    const dlBtn = el('button', 'btn-primary btn-sm', t.downloadVideo);
    dlBtn.type = 'button';
    dlBtn.addEventListener('click', () => downloadMedia(video.url, `${result.noteId || 'video'}.mp4`));
    head.append(dlBtn);
    const player = document.createElement('video');
    player.className = 'video-player';
    player.controls = true;
    player.playsInline = true;
    player.src = video.url;
    if (video.coverUrl) player.poster = video.coverUrl;
    card.append(head, player);
    resultSection.append(card);
  }

  const textCard = el('section', 'card');
  const textHead = el('div', 'section-head');
  textHead.append(el('h2', '', t.textTitle));
  textHead.append(makeCopyButton(t.copyTextBtn, () => result.rawText));
  textCard.append(textHead);
  if (result.title) textCard.append(el('h3', 'note-title', result.title));
  if (result.desc) textCard.append(el('p', 'note-desc', result.desc));
  if (result.tags?.length) {
    const tagRow = el('div', 'meta-row');
    tagRow.style.marginTop = '12px';
    result.tags.forEach((tag) => tagRow.append(el('span', 'tag', `#${tag}`)));
    textCard.append(tagRow);
  }
  if (result.partial) textCard.append(el('p', 'hint', t.partialHint));
  resultSection.append(textCard);

  if (result.images?.length) {
    const imgCard = el('section', 'card');
    const head = el('div', 'section-head');
    head.append(el('h2', '', `${t.imageTitle} (${result.images.length})`));
    const dlAll = el('button', 'btn-ghost', t.downloadAll);
    dlAll.type = 'button';
    dlAll.addEventListener('click', async () => {
      dlAll.disabled = true;
      for (let i = 0; i < result.images.length; i += 1) {
        dlAll.textContent = `${t.downloading} ${i + 1}/${result.images.length}`;
        await downloadMedia(result.images[i].url, `${result.noteId || 'img'}_${i + 1}.jpg`);
      }
      dlAll.textContent = t.downloadAll;
      dlAll.disabled = false;
    });
    head.append(dlAll);
    const grid = el('div', 'image-grid');
    result.images.forEach((img, i) => {
      const cell = el('div', 'image-cell');
      const image = document.createElement('img');
      image.src = img.url;
      image.alt = result.title || `${t.imageTitle} ${i + 1}`;
      image.loading = 'lazy';
      const btn = el('button', 'dl-btn', t.saveImg);
      btn.type = 'button';
      btn.setAttribute('aria-label', `${t.saveImgAria} ${i + 1}`);
      btn.addEventListener('click', () => downloadMedia(img.url, `${result.noteId || 'img'}_${i + 1}.jpg`));
      cell.append(image, btn);
      grid.append(cell);
    });
    imgCard.append(head, grid);
    resultSection.append(imgCard);
  }

  const cmtCard = el('section', 'card');
  const cmtHead = el('div', 'section-head');
  cmtHead.append(el('h2', '', `${t.commentsTitle} (${result.comments?.length || 0})`));
  if (result.comments?.length) {
    const expBtn = el('button', 'btn-ghost', t.exportComments);
    expBtn.type = 'button';
    expBtn.addEventListener('click', () => {
      const lines = [`${result.title || t.untitled}`, ''];
      const append = (list, indent = '') => (list || []).forEach((c, idx) => {
        lines.push(`${indent}${idx + 1}. ${c.nickname}: ${c.content}`);
        (c.images || []).forEach((im, i) => lines.push(`${indent}   [${t.imageTitle}${i + 1}] ${im.url}`));
        if (c.subComments?.length) append(c.subComments, `${indent}  `);
      });
      append(result.comments);
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(result.title || 'comments').slice(0, 20)}_comments.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
    cmtHead.append(expBtn);
  }
  cmtCard.append(cmtHead);
  if (!result.comments?.length) {
    cmtCard.append(el('p', 'hint', t.commentsEmpty));
  } else {
    result.comments.forEach((c) => {
      const item = el('article', 'comment');
      item.append(el('div', 'comment-nick', `${c.nickname || t.anonymousUser}${c.likeCount ? ` · ${c.likeCount} ${t.likesLabel}` : ''}`));
      item.append(el('div', 'comment-body', c.content));
      if (c.images?.length) {
        const imgs = el('div', 'comment-imgs');
        c.images.forEach((im) => {
          const pic = document.createElement('img');
          pic.src = im.url;
          pic.loading = 'lazy';
          pic.alt = t.imageTitle;
          imgs.append(pic);
        });
        item.append(imgs);
      }
      (c.subComments || []).forEach((sc) => item.append(el('div', 'sub-comment', `${sc.nickname}: ${sc.content}`)));
      cmtCard.append(item);
    });
  }
  resultSection.append(cmtCard);
  resultSection.hidden = false;
}

function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    historyList.replaceChildren();
    historyCard.hidden = list.length === 0;
    list.forEach((item) => {
      const li = el('li', 'history-item');
      const btn = el('button', 'btn-ghost history-title', item.title);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        urlInput.value = item.url;
        form.requestSubmit();
      });
      li.append(el('span', 'tag', new Date(item.time).toLocaleDateString(t.lang)), btn);
      historyList.append(li);
    });
  } catch {
    historyCard.hidden = true;
  }
}

function saveHistory(result) {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]').filter((x) => x.url !== result.url);
    list.unshift({ url: result.url, title: result.title || t.untitled, time: Date.now() });
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
  } catch { /* ignore quota errors */ }
}

pasteBtn.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    const url = extractUrl(text) || text.trim();
    if (!url) return setStatus(t.statusClipboardEmpty);
    urlInput.value = url;
    urlInput.focus();
  } catch {
    setStatus(t.statusClipboardDenied);
  }
});

clearHistoryBtn.addEventListener('click', () => {
  localStorage.removeItem(HISTORY_KEY);
  loadHistory();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = extractUrl(urlInput.value) || urlInput.value.trim();
  if (!/^https?:\/\//i.test(url)) return setStatus(t.statusInvalidUrl);
  parseBtn.disabled = true;
  parseBtn.textContent = t.parsingBtn;
  setStatus(t.statusLoading);
  try {
    const result = await fetchAndParse(url);
    renderResult(result);
    saveHistory(result);
    loadHistory();
    setStatus(t.statusSuccess, true);
    resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    setStatus(err.message || t.statusFail);
  } finally {
    parseBtn.disabled = false;
    parseBtn.textContent = t.parseBtn;
  }
});

loadHistory();
