const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('browser parser (web/parser.js) extracts notes and rejects empty pages', async () => {
  const parser = await import(pathToFileURL(path.resolve(__dirname, '../../web/parser.js')).href);
  const noteId = '65f1a2b3c4d5e6f7a8b9c0d1';
  const state = {
    note: {
      noteDetailMap: {
        [noteId]: {
          note: {
            title: '露营清单',
            desc: '装备分享',
            imageList: [{ urlDefault: 'https://sns-webpic-qc.xhscdn.com/1.webp' }],
            video: { media: { stream: { h266: [{ masterUrl: 'https://sns-video-qc.xhscdn.com/v.mp4' }] } } }
          },
          comments: [{ id: 'c1', content: '求链接', userInfo: { nickname: 'A' } }]
        }
      }
    }
  };
  const html = `<script>window.__INITIAL_STATE__=${JSON.stringify(state)};</script>`;
  const result = parser.parseNoteHtml(html, `https://www.xiaohongshu.com/explore/${noteId}`);
  assert.equal(result.title, '露营清单');
  assert.equal(result.videos[0].url, 'https://sns-video-qc.xhscdn.com/v.mp4');
  assert.equal(result.comments[0].nickname, 'A');
  assert.equal(parser.extractUrl('看这个 http://xhslink.com/a/xyz 不错'), 'http://xhslink.com/a/xyz');
  assert.throws(() => parser.parseNoteHtml('<html></html>', 'https://www.xiaohongshu.com/explore/abc'), /未能提取/);
});
