import { describe, expect, it } from 'vitest';
import type { FetchLike } from '../server/adapters/live/types.js';
import { fetchAuthenticatedProfile } from '../server/auth/profileSync.js';

describe('fetchAuthenticatedProfile (Auto-Sync Handle & Account ID)', () => {
  it('syncs YouTube Shorts customUrl handle and channel ID', async () => {
    const mockFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'UC_dino_pixel_99',
              snippet: { title: 'Dino Pixel Studio', customUrl: '@dinopixelstudio' },
            },
          ],
        }),
        { status: 200 },
      );

    const profile = await fetchAuthenticatedProfile('youtube_shorts', 'yt-token', {
      fetchFn: mockFetch,
    });
    expect(profile.handle).toBe('@dinopixelstudio');
    expect(profile.accountId).toBe('UC_dino_pixel_99');
    expect(profile.displayName).toBe('Dino Pixel Studio');
  });

  it('syncs TikTok username and open_id', async () => {
    const mockFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          data: {
            user: {
              open_id: 'tt_open_123',
              display_name: 'Dino Kreator',
              username: 'dinokreator',
            },
          },
        }),
        { status: 200 },
      );

    const profile = await fetchAuthenticatedProfile('tiktok', 'tt-token', {
      fetchFn: mockFetch,
    });
    expect(profile.handle).toBe('@dinokreator');
    expect(profile.accountId).toBe('tt_open_123');
  });

  it('syncs X, LinkedIn, and Instagram Business profiles', async () => {
    const xFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({ data: { id: '998877', name: 'Dino', username: 'dinodev' } }),
        { status: 200 },
      );
    const x = await fetchAuthenticatedProfile('x', 'x-tok', { fetchFn: xFetch });
    expect(x.handle).toBe('@dinodev');
    expect(x.accountId).toBe('998877');

    const liFetch: FetchLike = async () =>
      new Response(JSON.stringify({ sub: 'abc123', name: 'Dino Dev' }), { status: 200 });
    const li = await fetchAuthenticatedProfile('linkedin', 'li-tok', { fetchFn: liFetch });
    expect(li.accountId).toBe('urn:li:person:abc123');

    const igFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'fb_page_1',
              name: 'Dino Studio',
              instagram_business_account: { id: 'ig_biz_42', username: 'dinostudio.id' },
            },
          ],
        }),
        { status: 200 },
      );
    const ig = await fetchAuthenticatedProfile('instagram', 'meta-tok', { fetchFn: igFetch });
    expect(ig.handle).toBe('@dinostudio.id');
    expect(ig.accountId).toBe('ig_biz_42');
  });
});
