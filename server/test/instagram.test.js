const test = require('node:test');
const assert = require('node:assert/strict');
const { InstagramAdapter, extractShortcode } = require('../src/adapters/instagram');

test('extractShortcode supports /p/, /reel/, /reels/ and instagr.am URLs', () => {
  assert.equal(extractShortcode('https://www.instagram.com/p/DLNsnpUTdVS/'), 'DLNsnpUTdVS');
  assert.equal(extractShortcode('https://www.instagram.com/reel/DGOSAUyC903/?igsh=abc'), 'DGOSAUyC903');
  assert.equal(extractShortcode('https://www.instagram.com/natgeo/reels/ABC_123/'), 'ABC_123');
  assert.equal(extractShortcode('https://instagr.am/p/XYZ-789/'), 'XYZ-789');
});

test('InstagramAdapter matches domains and normalizes oEmbed fallback', async () => {
  const adapter = new InstagramAdapter({
    fetchImpl: async (url) => {
      assert.match(String(url), /\/api\/v1\/oembed\//);
      return new Response(JSON.stringify({
        title: 'Your phone isn’t rotting your brain #science #natgeo',
        author_name: 'natgeo',
        media_id: '3660778310592222546',
        thumbnail_url: 'https://instagram.fhkg1-2.fna.fbcdn.net/v/t51.75761-15/cover.jpg',
        thumbnail_width: 1080,
        thumbnail_height: 1350
      }), { status: 200 });
    }
  });

  assert.equal(adapter.match('https://www.instagram.com/p/DLNsnpUTdVS/'), true);
  assert.equal(adapter.match('https://example.com'), false);

  const result = await adapter.parse('https://www.instagram.com/p/DLNsnpUTdVS/');
  assert.equal(result.platform, 'instagram');
  assert.equal(result.author.nickname, 'natgeo');
  assert.equal(result.images[0].url, 'https://instagram.fhkg1-2.fna.fbcdn.net/v/t51.75761-15/cover.jpg');
  assert.deepEqual(result.tags, ['science', 'natgeo']);
  assert.equal(result.partial, true);
});

test('InstagramAdapter uses GraphQL for carousel videos and images when cookie is set', async () => {
  const adapter = new InstagramAdapter({
    cookie: 'sessionid=test-session',
    fetchImpl: async (url, init) => {
      assert.match(String(url), /\/api\/graphql/);
      assert.equal(init.headers.Cookie, 'sessionid=test-session');
      return new Response(JSON.stringify({
        data: {
          xdt_shortcode_media: {
            __typename: 'GraphSidecar',
            edge_media_to_caption: { edges: [{ node: { text: 'Carousel post #travel' } }] },
            owner: { username: 'traveler' },
            edge_sidecar_to_children: {
              edges: [
                { node: { display_url: 'https://scontent.cdninstagram.com/1.jpg', dimensions: { width: 1080, height: 1080 }, is_video: false } },
                { node: { display_url: 'https://scontent.cdninstagram.com/2.jpg', video_url: 'https://scontent.cdninstagram.com/2.mp4', video_duration: 8.4, is_video: true } }
              ]
            },
            edge_media_to_comment: { edges: [{ node: { id: '1', text: 'Nice!', owner: { username: 'fan' }, edge_liked_by: { count: 3 } } }] }
          }
        }
      }), { status: 200 });
    }
  });

  const result = await adapter.parse('https://www.instagram.com/p/ABC123/');
  assert.equal(result.images.length, 2);
  assert.equal(result.videos.length, 1);
  assert.equal(result.videos[0].duration, 8);
  assert.equal(result.comments[0].nickname, 'fan');
  assert.equal(result.partial, undefined);
});
