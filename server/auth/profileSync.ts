import type { PlatformId } from '../../shared/types.js';
import type { FetchLike } from '../adapters/live/types.js';

export interface AuthenticatedProfile {
  handle: string;
  accountId: string;
  displayName: string;
}

function normalizeHandle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

export async function fetchAuthenticatedProfile(
  platform: PlatformId,
  accessToken: string,
  opts?: { fetchFn?: FetchLike },
): Promise<AuthenticatedProfile> {
  const fetcher = opts?.fetchFn ?? fetch;

  if (platform === 'youtube_shorts') {
    const res = await fetcher(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`YouTube channels API gagal (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      items?: Array<{ id?: string; snippet?: { title?: string; customUrl?: string } }>;
    };
    const ch = data.items?.[0];
    if (!ch?.id) {
      throw new Error('Tidak ditemukan channel YouTube pada akun Google ini.');
    }
    const title = ch.snippet?.title?.trim() || 'YouTube Channel';
    const rawHandle = ch.snippet?.customUrl?.trim() || title.replace(/\s+/g, '');
    return {
      handle: normalizeHandle(rawHandle),
      accountId: ch.id,
      displayName: title,
    };
  }

  if (platform === 'tiktok') {
    const res = await fetcher(
      'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`TikTok user info API gagal (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      data?: { user?: { open_id?: string; display_name?: string; username?: string } };
    };
    const user = data.data?.user;
    if (!user?.open_id) {
      throw new Error('Profil TikTok tidak ditemukan dari token saat ini.');
    }
    const displayName = user.display_name?.trim() || user.username?.trim() || 'TikTok Creator';
    const rawHandle = user.username?.trim() || displayName.replace(/\s+/g, '');
    return {
      handle: normalizeHandle(rawHandle),
      accountId: user.open_id,
      displayName,
    };
  }

  if (platform === 'x') {
    const res = await fetcher('https://api.x.com/2/users/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`X users/me gagal (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      data?: { id?: string; name?: string; username?: string };
    };
    if (!data.data?.id || !data.data?.username) {
      throw new Error('Profil X tidak ditemukan.');
    }
    return {
      handle: normalizeHandle(data.data.username),
      accountId: data.data.id,
      displayName: data.data.name || data.data.username,
    };
  }

  if (platform === 'linkedin') {
    const res = await fetcher('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`LinkedIn userinfo gagal (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as { sub?: string; name?: string };
    if (!data.sub) {
      throw new Error('Profil LinkedIn (sub) tidak ditemukan.');
    }
    const name = data.name?.trim() || 'LinkedIn Creator';
    return {
      handle: normalizeHandle(name.replace(/\s+/g, '')),
      accountId: `urn:li:person:${data.sub}`,
      displayName: name,
    };
  }

  if (platform === 'instagram' || platform === 'facebook') {
    const res = await fetcher(
      `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account{id,username}&access_token=${encodeURIComponent(accessToken)}`,
    );
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Meta Graph API gagal (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        instagram_business_account?: { id?: string; username?: string };
      }>;
    };
    const pages = data.data ?? [];
    if (platform === 'instagram') {
      const igPage = pages.find((p) => p.instagram_business_account?.id);
      const ig = igPage?.instagram_business_account;
      if (!ig?.id) {
        throw new Error('Tidak ditemukan Instagram Business Account terhubung ke Meta token ini.');
      }
      const username = ig.username?.trim() || igPage?.name?.replace(/\s+/g, '') || ig.id;
      return {
        handle: normalizeHandle(username),
        accountId: ig.id,
        displayName: ig.username || igPage?.name || 'Instagram Account',
      };
    }

    const fbPage = pages[0];
    if (!fbPage?.id) {
      throw new Error('Tidak ditemukan Facebook Page pada Meta token ini.');
    }
    const pageName = fbPage.name?.trim() || fbPage.id;
    return {
      handle: normalizeHandle(pageName.replace(/\s+/g, '')),
      accountId: fbPage.id,
      displayName: pageName,
    };
  }

  throw new Error(`Auto-sync profil belum didukung untuk platform ${platform}.`);
}
