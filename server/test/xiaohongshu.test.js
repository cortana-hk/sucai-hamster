const test = require('node:test');
const assert = require('node:assert/strict');
const { XiaohongshuAdapter, extractNoteId } = require('../src/adapters/xiaohongshu');

const NOTE_ID = '65f1a2b3c4d5e6f7a8b9c0d1';

const sampleState = {
  note: {
    noteDetailMap: {
      [NOTE_ID]: {
        note: {
          noteId: NOTE_ID,
          title: '春日穿搭灵感',
          desc: '分享三套通勤搭配 #穿搭',
          type: 'video',
          user: { nickname: '灵感博主', avatar: 'https://sns-avatar-qc.xhscdn.com/avatar.jpg' },
          imageList: [
            {
              width: 1080,
              height: 1440,
              urlDefault: 'https://sns-webpic-qc.xhscdn.com/default.webp',
              infoList: [
                { imageScene: 'WB_PRV', url: 'https://sns-webpic-qc.xhscdn.com/preview.webp' },
                { imageScene: 'WB_DFT', url: 'https://sns-webpic-qc.xhscdn.com/original.webp' }
              ]
            }
          ],
          video: {
            media: {
              stream: {
                h264: [{ masterUrl: 'https://sns-video-qc.xhscdn.com/master.mp4', duration: 15 }]
              }
            },
            capa: { duration: 15 },
            image: { firstFrame: { urlDefault: 'https://sns-webpic-qc.xhscdn.com/cover.webp' } }
          },
          tagList: [{ name: '穿搭' }],
          interactInfo: { likedCount: 120, collectedCount: 30, commentCount: 2 }
        },
        comments: {
          list: [
            {
              id: 'c1',
              content: '太好看了，求链接',
              likeCount: '8',
              userInfo: { nickname: '小红薯A' },
              pictures: [{ urlDefault: 'https://sns-webpic-qc.xhscdn.com/comment.webp' }],
              subComments: [
                { id: 'c2', content: '已发你私信啦', userInfo: { nickname: '灵感博主' } }
              ]
            }
          ]
        }
      }
    }
  }
};

const sampleHtml = `<!doctype html><html><head><title>test</title></head><body>
<script>window.__INITIAL_STATE__=${JSON.stringify(sampleState).replace('120', 'undefined')};</script>
</body></html>`;

test('extractNoteId supports explore and profile URLs', () => {
  assert.equal(extractNoteId(`https://www.xiaohongshu.com/explore/${NOTE_ID}?xsec_token=abc`), NOTE_ID);
  assert.equal(extractNoteId(`https://www.xiaohongshu.com/user/profile/5f0000000000000000000000/${NOTE_ID}`), NOTE_ID);
});

test('XiaohongshuAdapter matches domains and resolves short links', async () => {
  const calls = [];
  const adapter = new XiaohongshuAdapter({
    fetchImpl: async (url) => {
      calls.push(url);
      if (String(url).includes('xhslink.com')) {
        const redirected = new Response('', { status: 200 });
        Object.defineProperty(redirected, 'url', {
          value: `https://www.xiaohongshu.com/explore/${NOTE_ID}?xsec_token=xyz`
        });
        return redirected;
      }
      return new Response(sampleHtml, { status: 200 });
    }
  });

  assert.equal(adapter.match('https://xhslink.com/a/abc'), true);
  assert.equal(adapter.match('https://www.xiaohongshu.com/explore/123'), true);
  assert.equal(adapter.match('https://example.com'), false);

  const result = await adapter.parse('https://xhslink.com/a/abc');
  assert.equal(calls.length, 2);
  assert.equal(result.platform, 'xiaohongshu');
  assert.equal(result.title, '春日穿搭灵感');
  assert.equal(result.images[0].url, 'https://sns-webpic-qc.xhscdn.com/original.webp');
  assert.equal(result.videos[0].url, 'https://sns-video-qc.xhscdn.com/master.mp4');
  assert.equal(result.videos[0].coverUrl, 'https://sns-webpic-qc.xhscdn.com/cover.webp');
  assert.equal(result.comments.length, 1);
  assert.equal(result.comments[0].nickname, '小红薯A');
  assert.equal(result.comments[0].images[0].url, 'https://sns-webpic-qc.xhscdn.com/comment.webp');
  assert.equal(result.comments[0].subComments[0].content, '已发你私信啦');
});

test('XiaohongshuAdapter falls back to meta tags when state is absent', async () => {
  const adapter = new XiaohongshuAdapter({
    fetchImpl: async () => new Response(`
      <html><head>
        <meta property="og:title" content="露营清单" />
        <meta property="og:description" content="装备分享" />
        <meta property="og:image" content="https://sns-webpic-qc.xhscdn.com/og.webp" />
      </head><body></body></html>`, { status: 200 })
  });
  const result = await adapter.parse(`https://www.xiaohongshu.com/explore/${NOTE_ID}`);
  assert.equal(result.partial, true);
  assert.equal(result.title, '露营清单');
  assert.equal(result.images[0].url, 'https://sns-webpic-qc.xhscdn.com/og.webp');
});

test('XiaohongshuAdapter surfaces login requirement', async () => {
  const adapter = new XiaohongshuAdapter({
    fetchImpl: async () => new Response('<html><body>登录后查看</body></html>', { status: 200 })
  });
  await assert.rejects(() => adapter.parse(`https://www.xiaohongshu.com/explore/${NOTE_ID}`), /Cookie/);
});
