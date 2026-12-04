import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { FetchLike } from '../server/adapters/live/types.js';
import {
  downloadGoogleDriveFile,
  extractDriveFileId,
  listGoogleDriveVideos,
} from '../server/video/googleDrive.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-gdrive-test-'));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Google Drive Importer & Browser', () => {
  it('extracts file and folder IDs from all common Google Drive URL formats', () => {
    expect(
      extractDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing'),
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');
    expect(extractDriveFileId('https://drive.google.com/open?id=1XyZ9876543210AbCdEf')).toBe(
      '1XyZ9876543210AbCdEf',
    );
    expect(
      extractDriveFileId('https://drive.google.com/drive/folders/1FolderIdExample998877'),
    ).toBe('1FolderIdExample998877');
    expect(extractDriveFileId('1RawDriveIdValue12345')).toBe('1RawDriveIdValue12345');
    expect(extractDriveFileId('not a valid link!')).toBeNull();
  });

  it('lists video files from Google Drive API v3 with search & folder filter', async () => {
    let capturedUrl = '';
    const mockFetch: FetchLike = async (input) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          files: [
            {
              id: '1VidFileA123456',
              name: 'promo-kopi.mp4',
              mimeType: 'video/mp4',
              size: '5242880',
              modifiedTime: '2026-12-01T10:00:00Z',
              videoMediaMetadata: { width: 1080, height: 1920, durationMillis: '28500' },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const files = await listGoogleDriveVideos('google-tok', {
      query: 'kopi',
      folder: 'https://drive.google.com/drive/folders/1FolderAbc123456',
      fetchFn: mockFetch,
    });

    expect(capturedUrl).toContain('1FolderAbc123456');
    expect(capturedUrl).toContain('kopi');
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('promo-kopi.mp4');
    expect(files[0].durationSec).toBe(28.5);
  });

  it('downloads via OAuth Drive API v3 and falls back to public link when no token is provided', async () => {
    const fakeVideoBytes = Buffer.alloc(128, 0x42);

    // 1. OAuth download
    const oauthFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('fields=id,name,mimeType,size')) {
        return new Response(
          JSON.stringify({ id: '1VidOAuth999', name: 'shorts-clip.mp4', mimeType: 'video/mp4', size: '128' }),
          { status: 200 },
        );
      }
      return new Response(fakeVideoBytes, {
        status: 200,
        headers: { 'content-type': 'video/mp4' },
      });
    };

    const resOAuth = await downloadGoogleDriveFile({
      fileId: '1VidOAuth999',
      destDir: tmpDir,
      accessToken: 'google-tok',
      fetchFn: oauthFetch,
    });
    expect(resOAuth.method).toBe('oauth');
    expect(resOAuth.originalName).toBe('shorts-clip.mp4');
    expect(fs.existsSync(path.join(tmpDir, resOAuth.filename))).toBe(true);

    // 2. Public link download
    const pubFetch: FetchLike = async () =>
      new Response(fakeVideoBytes, {
        status: 200,
        headers: {
          'content-type': 'video/mp4',
          'content-disposition': 'attachment; filename="public-demo.mp4"',
        },
      });

    const resPub = await downloadGoogleDriveFile({
      fileId: '1VidPub88888',
      destDir: tmpDir,
      accessToken: null,
      fetchFn: pubFetch,
    });
    expect(resPub.method).toBe('public_link');
    expect(resPub.originalName).toBe('public-demo.mp4');

    // 3. Rejects HTML login page on private file without OAuth
    const htmlFetch: FetchLike = async () =>
      new Response('<html><body>Sign in to Google Drive</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });

    await expect(
      downloadGoogleDriveFile({
        fileId: '1PrivateFile777',
        destDir: tmpDir,
        accessToken: null,
        fetchFn: htmlFetch,
      }),
    ).rejects.toThrow(/privat/i);
  });
});
