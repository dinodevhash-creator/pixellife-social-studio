import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { FetchLike } from '../server/adapters/live/types.js';
import { createStudioApp } from '../server/app.js';
import { parseOAuthReturnTab } from '../server/auth/oauth.js';
import { checkGoogleDriveAuthStatus } from '../server/video/googleDrive.js';

describe('Google Auth (YouTube Shorts + Google Drive)', () => {
  it('detects active Drive connection, insufficient scope (403), and disabled Drive API (accessNotConfigured)', async () => {
    // 1. Connected
    const okFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          user: {
            displayName: 'Dino Creator',
            emailAddress: 'dino@example.com',
          },
        }),
        { status: 200 },
      );
    const okStatus = await checkGoogleDriveAuthStatus('valid-token', okFetch);
    expect(okStatus.driveConnected).toBe(true);
    expect(okStatus.needsDriveScope).toBe(false);
    expect(okStatus.apiDisabled).toBe(false);
    expect(okStatus.accountEmail).toBe('dino@example.com');

    // 2. Insufficient scope (old YouTube-only token)
    const scopeErrFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message: 'Request had insufficient authentication scopes.',
            errors: [{ message: 'Insufficient Permission', reason: 'insufficientPermissions' }],
          },
        }),
        { status: 403 },
      );
    const scopeStatus = await checkGoogleDriveAuthStatus('old-yt-token', scopeErrFetch);
    expect(scopeStatus.driveConnected).toBe(false);
    expect(scopeStatus.needsDriveScope).toBe(true);
    expect(scopeStatus.apiDisabled).toBe(false);
    expect(scopeStatus.error).toMatch(/Google Drive/i);

    // 3. Google Drive API disabled in GCP
    const disabledApiFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message:
              'Google Drive API has not been used in project 12345 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=12345',
            errors: [{ reason: 'accessNotConfigured' }],
          },
        }),
        { status: 403 },
      );
    const disabledStatus = await checkGoogleDriveAuthStatus('valid-scope-token', disabledApiFetch);
    expect(disabledStatus.driveConnected).toBe(false);
    expect(disabledStatus.apiDisabled).toBe(true);
    expect(disabledStatus.apiEnableUrl).toContain('drive.googleapis.com');
  });

  it('serves GET /api/oauth/google/status and embeds returnTo tab state in OAuth URL', async () => {
    const okFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          user: {
            displayName: 'ShortAnyVid',
            emailAddress: 'shortanyvid@gmail.com',
          },
        }),
        { status: 200 },
      );

    const { app, repo } = createStudioApp({
      dbPath: ':memory:',
      stepDelayMs: 0,
      driveFetchFn: okFetch,
    });

    repo.updateConnection('youtube_shorts', {
      oauthClientId: '12345.apps.googleusercontent.com',
      oauthClientSecret: 'GOCSPX-secret',
      accessToken: 'live-google-token',
      handle: '@shortanyvid',
    });

    const statusRes = await request(app).get('/api/oauth/google/status?returnTo=mission');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.oauthConfigured).toBe(true);
    expect(statusRes.body.hasToken).toBe(true);
    expect(statusRes.body.driveConnected).toBe(true);
    expect(statusRes.body.accountEmail).toBe('shortanyvid@gmail.com');
    expect(statusRes.body.youtubeHandle).toBe('@shortanyvid');
    expect(statusRes.body.authorizeUrl).toContain('drive.readonly');
    expect(statusRes.body.authorizeUrl).toContain('state=pixellife_return_mission');

    const startRes = await request(app).get('/api/oauth/google/start?returnTo=mission');
    expect(startRes.status).toBe(200);
    expect(startRes.body.configured).toBe(true);
    expect(startRes.body.authorizeUrl).toContain('state=pixellife_return_mission');

    expect(parseOAuthReturnTab('pixellife_return_mission')).toBe('mission');
    expect(parseOAuthReturnTab('pixellife_return_video')).toBe('video');
    expect(parseOAuthReturnTab('pixellife_return_settings')).toBe('settings');
    expect(parseOAuthReturnTab('unrelated_state')).toBeNull();
  });
});
