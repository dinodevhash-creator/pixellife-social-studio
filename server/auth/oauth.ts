import crypto from 'node:crypto';
import type { PlatformId } from '../../shared/types.js';

export interface OAuthClientCreds {
  clientId?: string | null;
  clientSecret?: string | null;
}

export interface OAuthStartInfo {
  configured: boolean;
  authorizeUrl: string | null;
  redirectUri: string | null;
  missingEnv: string[];
}

export function resolveOAuthCreds(
  platform: PlatformId,
  dbCreds?: OAuthClientCreds,
): { clientId: string; clientSecret: string } {
  if (platform === 'youtube_shorts') {
    return {
      clientId: (dbCreds?.clientId || process.env.YOUTUBE_CLIENT_ID || '').trim(),
      clientSecret: (dbCreds?.clientSecret || process.env.YOUTUBE_CLIENT_SECRET || '').trim(),
    };
  }
  if (platform === 'tiktok') {
    return {
      clientId: (dbCreds?.clientId || process.env.TIKTOK_CLIENT_KEY || '').trim(),
      clientSecret: (dbCreds?.clientSecret || process.env.TIKTOK_CLIENT_SECRET || '').trim(),
    };
  }
  return { clientId: '', clientSecret: '' };
}

export type OAuthReturnTab = 'mission' | 'video' | 'settings';

export function parseOAuthReturnTab(state: string | undefined): OAuthReturnTab | null {
  if (!state) return null;
  const match = state.match(/return_(mission|video|settings)/);
  return (match?.[1] as OAuthReturnTab | undefined) ?? null;
}

export function buildOAuthStartUrl(
  platform: PlatformId,
  baseUrl: string,
  dbCreds?: OAuthClientCreds,
  opts?: { returnTo?: OAuthReturnTab },
): OAuthStartInfo {
  const cleanBase = baseUrl.replace(/\/$/, '');

  if (platform === 'youtube_shorts') {
    const redirectUri = `${cleanBase}/api/oauth/youtube_shorts/callback`;
    const { clientId, clientSecret } = resolveOAuthCreds(platform, dbCreds);
    if (!clientId || !clientSecret) {
      return {
        configured: false,
        authorizeUrl: null,
        redirectUri,
        missingEnv: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'],
      };
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope:
        'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/drive.readonly',
      access_type: 'offline',
      prompt: 'consent',
    });
    if (opts?.returnTo) {
      params.set('state', `pixellife_return_${opts.returnTo}`);
    }
    return {
      configured: true,
      authorizeUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      redirectUri,
      missingEnv: [],
    };
  }

  if (platform === 'tiktok') {
    const redirectUri = `${cleanBase}/api/oauth/tiktok/callback`;
    const { clientId, clientSecret } = resolveOAuthCreds(platform, dbCreds);
    if (!clientId || !clientSecret) {
      return {
        configured: false,
        authorizeUrl: null,
        redirectUri,
        missingEnv: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
      };
    }
    const csrfState = `pixellife-${crypto.randomBytes(10).toString('hex')}`;
    const params = new URLSearchParams({
      client_key: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'user.info.basic,video.upload,video.publish',
      state: csrfState,
    });
    return {
      configured: true,
      authorizeUrl: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
      redirectUri,
      missingEnv: [],
    };
  }

  return { configured: false, authorizeUrl: null, redirectUri: null, missingEnv: [] };
}

export async function exchangeOAuthCode(
  platform: PlatformId,
  code: string,
  baseUrl: string,
  dbCreds?: OAuthClientCreds,
): Promise<{ accessToken: string; refreshToken?: string }> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const { clientId, clientSecret } = resolveOAuthCreds(platform, dbCreds);

  if (platform === 'youtube_shorts') {
    const redirectUri = `${cleanBase}/api/oauth/youtube_shorts/callback`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`YouTube OAuth exchange failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { access_token: string; refresh_token?: string };
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  }

  if (platform === 'tiktok') {
    const redirectUri = `${cleanBase}/api/oauth/tiktok/callback`;
    const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_key: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`TikTok OAuth exchange failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { access_token: string; refresh_token?: string };
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  }

  throw new Error(`OAuth not supported for platform: ${platform}`);
}

export async function refreshYouTubeAccessToken(
  refreshToken: string,
  dbCreds?: OAuthClientCreds,
): Promise<string> {
  const { clientId, clientSecret } = resolveOAuthCreds('youtube_shorts', dbCreds);
  if (!clientId || !clientSecret) {
    throw new Error('YouTube OAuth Client ID/Secret tidak tersedia untuk refresh token.');
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`YouTube token refresh failed (${res.status}): ${txt.slice(0, 180)}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google OAuth tidak mengembalikan access_token baru.');
  }
  return data.access_token;
}

export async function refreshTikTokAccessToken(
  refreshToken: string,
  dbCreds?: OAuthClientCreds,
  fetchFn: typeof fetch = fetch,
): Promise<{ accessToken: string; refreshToken?: string }> {
  const { clientId, clientSecret } = resolveOAuthCreds('tiktok', dbCreds);
  if (!clientId || !clientSecret) {
    throw new Error('TikTok Client Key/Secret tidak tersedia untuk refresh token.');
  }
  const res = await fetchFn('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`TikTok token refresh failed (${res.status}): ${txt.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    error_description?: string;
  };
  if (!data.access_token) {
    throw new Error(
      data.error_description || 'TikTok OAuth tidak mengembalikan access_token baru.',
    );
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
  };
}
