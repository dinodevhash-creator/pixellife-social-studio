import type { PlatformId } from '../../shared/types.js';

export interface OAuthStartInfo {
  configured: boolean;
  authorizeUrl: string | null;
  missingEnv: string[];
}

export function buildOAuthStartUrl(
  platform: PlatformId,
  baseUrl: string,
): OAuthStartInfo {
  const cleanBase = baseUrl.replace(/\/$/, '');

  if (platform === 'youtube_shorts') {
    const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return {
        configured: false,
        authorizeUrl: null,
        missingEnv: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'],
      };
    }
    const redirectUri = `${cleanBase}/api/oauth/youtube_shorts/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      access_type: 'offline',
      prompt: 'consent',
    });
    return {
      configured: true,
      authorizeUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      missingEnv: [],
    };
  }

  if (platform === 'tiktok') {
    const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
    if (!clientKey || !clientSecret) {
      return {
        configured: false,
        authorizeUrl: null,
        missingEnv: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
      };
    }
    const redirectUri = `${cleanBase}/api/oauth/tiktok/callback`;
    const params = new URLSearchParams({
      client_key: clientKey,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'user.info.basic,video.upload,video.publish',
      state: 'pixellife-tiktok',
    });
    return {
      configured: true,
      authorizeUrl: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
      missingEnv: [],
    };
  }

  return { configured: false, authorizeUrl: null, missingEnv: [] };
}

export async function exchangeOAuthCode(
  platform: PlatformId,
  code: string,
  baseUrl: string,
): Promise<{ accessToken: string; refreshToken?: string }> {
  const cleanBase = baseUrl.replace(/\/$/, '');

  if (platform === 'youtube_shorts') {
    const redirectUri = `${cleanBase}/api/oauth/youtube_shorts/callback`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.YOUTUBE_CLIENT_ID || '',
        client_secret: process.env.YOUTUBE_CLIENT_SECRET || '',
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!res.ok) throw new Error(`YouTube OAuth exchange failed (${res.status})`);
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
        client_key: process.env.TIKTOK_CLIENT_KEY || '',
        client_secret: process.env.TIKTOK_CLIENT_SECRET || '',
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!res.ok) throw new Error(`TikTok OAuth exchange failed (${res.status})`);
    const data = (await res.json()) as { access_token: string; refresh_token?: string };
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  }

  throw new Error(`OAuth not supported for platform: ${platform}`);
}
