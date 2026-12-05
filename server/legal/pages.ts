export interface LegalPageOptions {
  siteUrl: string;
  contactEmail?: string;
  lastUpdated?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLegalShell(opts: {
  title: string;
  subtitle: string;
  siteUrl: string;
  lastUpdated: string;
  active: 'terms' | 'privacy';
  bodyHtml: string;
}): string {
  const safeTitle = escapeHtml(opts.title);
  const safeSubtitle = escapeHtml(opts.subtitle);
  const safeSiteUrl = escapeHtml(opts.siteUrl);
  const safeDate = escapeHtml(opts.lastUpdated);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#EFE6D5" />
    <link rel="icon" type="image/png" sizes="64x64" href="/icons/favicon-64.png" />
    <title>${safeTitle} — PixelLife Social Studio</title>
    <style>
      :root {
        --bg: #EFE6D5;
        --card: #FFFDF7;
        --ink: #2B2118;
        --muted: #5E4C3C;
        --accent: #D96B27;
        --sage: #3B7A57;
        --border: #D9CBB5;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: var(--bg);
        color: var(--ink);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.65;
        padding: 24px 16px 48px;
      }
      .wrap { max-width: 820px; margin: 0 auto; }
      .header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        background: var(--card);
        border: 2px solid var(--ink);
        border-radius: 8px;
        box-shadow: 4px 4px 0 var(--ink);
        padding: 16px 20px;
        margin-bottom: 20px;
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 12px;
        text-decoration: none;
        color: var(--ink);
      }
      .brand img {
        width: 44px;
        height: 44px;
        border: 2px solid var(--ink);
        border-radius: 6px;
      }
      .brand-name { font-weight: 800; font-size: 16px; letter-spacing: 0.02em; }
      .brand-sub { font-size: 12px; color: var(--muted); }
      .nav { display: flex; flex-wrap: wrap; gap: 8px; }
      .nav a {
        text-decoration: none;
        font-size: 13px;
        font-weight: 700;
        color: var(--ink);
        background: #F7F0E3;
        border: 2px solid var(--ink);
        border-radius: 6px;
        padding: 6px 12px;
      }
      .nav a.active {
        background: var(--accent);
        color: #FFFDF7;
      }
      main {
        background: var(--card);
        border: 2px solid var(--ink);
        border-radius: 8px;
        box-shadow: 4px 4px 0 var(--ink);
        padding: 28px 24px;
      }
      h1 { margin: 0 0 6px; font-size: 26px; line-height: 1.25; }
      .meta { font-size: 13px; color: var(--muted); margin-bottom: 22px; }
      h2 {
        margin: 24px 0 8px;
        font-size: 17px;
        border-bottom: 2px solid #E5D7C0;
        padding-bottom: 4px;
      }
      p, li { font-size: 14.5px; color: #3A2E24; }
      ul { padding-left: 20px; }
      a { color: #1E5F8A; }
      code {
        background: #F7F0E3;
        border: 1px solid var(--border);
        border-radius: 4px;
        padding: 1px 5px;
        font-size: 13px;
      }
      .footer {
        margin-top: 22px;
        text-align: center;
        font-size: 12.5px;
        color: var(--muted);
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <header class="header">
        <a class="brand" href="/">
          <img src="/icons/pixellife-app-icon-512.png" alt="PixelLife Social Studio Icon" />
          <div>
            <div class="brand-name">PixelLife Social Studio</div>
            <div class="brand-sub">${safeSubtitle}</div>
          </div>
        </a>
        <nav class="nav" aria-label="Legal Navigation">
          <a href="/">Back to App</a>
          <a href="/terms" class="${opts.active === 'terms' ? 'active' : ''}">Terms of Service</a>
          <a href="/privacy" class="${opts.active === 'privacy' ? 'active' : ''}">Privacy Policy</a>
        </nav>
      </header>
      <main>
        <h1>${safeTitle}</h1>
        <div class="meta">
          Effective Date: ${safeDate} &bull; Official Website:
          <a href="${safeSiteUrl}">${safeSiteUrl}</a>
        </div>
        ${opts.bodyHtml}
      </main>
      <footer class="footer">
        &copy; ${new Date().getFullYear()} PixelLife Social Studio &bull;
        <a href="/terms">Terms of Service</a> &bull;
        <a href="/privacy">Privacy Policy</a>
      </footer>
    </div>
  </body>
</html>`;
}

export function renderTermsOfServiceHtml(opts: LegalPageOptions): string {
  const siteUrl = (opts.siteUrl || 'https://pixellife-social-studio-dino.fly.dev').replace(/\/$/, '');
  const contactEmail = opts.contactEmail?.trim();
  const lastUpdated = opts.lastUpdated || 'December 5, 2026';

  const contactLine = contactEmail
    ? `Email: <a href="mailto:${escapeHtml(contactEmail)}">${escapeHtml(contactEmail)}</a> or via our official project repository at <a href="https://github.com/dinodevhash-creator/pixellife-social-studio" rel="noopener noreferrer">github.com/dinodevhash-creator/pixellife-social-studio</a>.`
    : `Official project repository & support tracker: <a href="https://github.com/dinodevhash-creator/pixellife-social-studio" rel="noopener noreferrer">github.com/dinodevhash-creator/pixellife-social-studio</a>.`;

  return renderLegalShell({
    title: 'Terms of Service',
    subtitle: 'Legal Terms & Platform Integration Guidelines',
    siteUrl,
    lastUpdated,
    active: 'terms',
    bodyHtml: `
      <h2>1. Acceptance of Terms</h2>
      <p>
        By accessing or using <strong>PixelLife Social Studio</strong> (available at
        <code>${escapeHtml(siteUrl)}</code>, the &ldquo;Service&rdquo;), you agree to be bound by these
        Terms of Service. If you do not agree to these terms, please discontinue use of the Service.
      </p>

      <h2>2. Description of the Service</h2>
      <p>
        PixelLife Social Studio is a web-based creative workflow and multi-platform social media
        publishing studio. It enables creators and teams to plan topics, draft captions and scripts,
        prepare and format short-form videos (including 9:16 vertical aspect ratio formatting and
        subtitles), import source videos from authorized cloud storage, and publish or schedule
        content to supported third-party platforms such as <strong>TikTok</strong>,
        <strong>YouTube Shorts</strong>, <strong>Instagram</strong>, <strong>Facebook</strong>,
        <strong>X</strong>, and <strong>LinkedIn</strong> after explicit user review and consent.
      </p>

      <h2>3. Third-Party Platform Integrations &amp; OAuth</h2>
      <ul>
        <li>
          Connecting an external account (including TikTok Login Kit, TikTok Content Posting API,
          YouTube Data API v3, or Google Drive API) is strictly voluntary and initiated directly by
          the account owner through each platform&rsquo;s official OAuth 2.0 authorization flow.
        </li>
        <li>
          When posting to TikTok via the Content Posting API, users retain full control over video
          previews, captions, privacy settings, interaction settings (comments, duet, stitch),
          commercial content disclosures, and confirm compliance with TikTok&rsquo;s Music Usage
          Confirmation prior to publishing.
        </li>
        <li>
          Your use of connected platforms remains governed by each platform&rsquo;s respective Terms
          of Service and Community Guidelines (including
          <a href="https://www.tiktok.com/legal/terms-of-service" target="_blank" rel="noopener noreferrer">TikTok Terms of Service</a>
          and
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube Terms of Service</a>).
        </li>
      </ul>

      <h2>4. User Content &amp; Intellectual Property</h2>
      <p>
        You retain 100% ownership and copyright of all videos, images, captions, scripts, and media
        assets you create, import, or upload through PixelLife Social Studio. You represent and
        warrant that you have all necessary rights and permissions for any content you publish and
        will not upload unlawful, infringing, harmful, or spam content.
      </p>

      <h2>5. Acceptable Use</h2>
      <ul>
        <li>Do not use the Service to violate any third-party platform API rate limits, anti-spam rules, or community policies.</li>
        <li>Do not attempt to bypass authentication, reverse-engineer platform security controls, or upload unauthorized copyrighted material without permission.</li>
        <li>Always review automated drafts and video outputs before approving or publishing them to live accounts.</li>
      </ul>

      <h2>6. Disclaimer &amp; Limitation of Liability</h2>
      <p>
        The Service is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without
        warranties of any kind, whether express or implied. To the maximum extent permitted by law,
        the operators of PixelLife Social Studio shall not be liable for any indirect, incidental,
        or consequential damages, including platform API downtime, account restrictions, or data loss.
      </p>

      <h2>7. Changes &amp; Termination</h2>
      <p>
        We may update these Terms of Service from time to time to reflect feature updates or
        regulatory requirements. You may stop using the Service and revoke connected platform
        permissions at any time through your TikTok or Google account security settings.
      </p>

      <h2>8. Contact Information</h2>
      <p>${contactLine}</p>
    `,
  });
}

export function renderPrivacyPolicyHtml(opts: LegalPageOptions): string {
  const siteUrl = (opts.siteUrl || 'https://pixellife-social-studio-dino.fly.dev').replace(/\/$/, '');
  const contactEmail = opts.contactEmail?.trim();
  const lastUpdated = opts.lastUpdated || 'December 5, 2026';

  const contactLine = contactEmail
    ? `Email: <a href="mailto:${escapeHtml(contactEmail)}">${escapeHtml(contactEmail)}</a> or via our official project repository at <a href="https://github.com/dinodevhash-creator/pixellife-social-studio" rel="noopener noreferrer">github.com/dinodevhash-creator/pixellife-social-studio</a>.`
    : `Official project repository & privacy requests: <a href="https://github.com/dinodevhash-creator/pixellife-social-studio" rel="noopener noreferrer">github.com/dinodevhash-creator/pixellife-social-studio</a>.`;

  return renderLegalShell({
    title: 'Privacy Policy',
    subtitle: 'How PixelLife Social Studio Handles Your Data & API Tokens',
    siteUrl,
    lastUpdated,
    active: 'privacy',
    bodyHtml: `
      <h2>1. Overview</h2>
      <p>
        This Privacy Policy explains how <strong>PixelLife Social Studio</strong>
        (<code>${escapeHtml(siteUrl)}</code>) collects, uses, stores, and protects information when
        you use our web application and connect third-party social or cloud accounts such as
        <strong>TikTok</strong>, <strong>YouTube</strong>, and <strong>Google Drive</strong>.
      </p>

      <h2>2. Information We Access &amp; Collect</h2>
      <ul>
        <li>
          <strong>Account &amp; Profile Metadata (OAuth):</strong> When you explicitly authorize
          TikTok (<code>user.info.basic</code>) or YouTube (<code>youtube.readonly</code>), we read
          only your basic profile identifiers (display name, <code>@handle</code>, and open/channel
          ID) to display your connected account in the studio dashboard.
        </li>
        <li>
          <strong>OAuth Access &amp; Refresh Tokens:</strong> Issued by TikTok or Google solely to
          execute actions you explicitly trigger (such as uploading a video draft via
          <code>video.upload</code>, publishing a video via <code>video.publish</code>, uploading a
          YouTube Short via <code>youtube.upload</code>, or reading selected videos from Google Drive
          via <code>drive.readonly</code>).
        </li>
        <li>
          <strong>User-Provided Content &amp; Media:</strong> Brand persona settings, captions,
          uploaded or imported video files, and scheduling metadata stored on your dedicated studio
          server volume.
        </li>
      </ul>

      <h2>3. How We Use Information</h2>
      <ul>
        <li>To authenticate your requested uploads and profile synchronization with TikTok, YouTube, and other configured platforms.</li>
        <li>To format videos (aspect ratio conversion, trimming, optional subtitles/watermarks) using server-side FFmpeg prior to publishing.</li>
        <li>To display publishing status, job progress, and campaign analytics inside your studio workspace.</li>
      </ul>
      <p>
        We <strong>never sell, rent, or share</strong> your personal data, OAuth tokens, or video
        content with third-party data brokers or advertisers.
      </p>

      <h2>4. Data Storage &amp; Security</h2>
      <ul>
        <li>
          OAuth credentials and tokens are stored inside the application&rsquo;s private SQLite
          database on a dedicated encrypted server volume, with optional AES-256-GCM application-layer
          token encryption when <code>TOKEN_ENCRYPTION_KEY</code> is configured.
        </li>
        <li>All communications between your browser, our server, and TikTok/Google APIs use HTTPS/TLS encryption.</li>
        <li>Access tokens are never exposed in public logs or returned to browser clients after saving.</li>
      </ul>

      <h2>5. Data Retention, Revocation &amp; Deletion</h2>
      <ul>
        <li>
          <strong>Revoke TikTok Access:</strong> You can revoke PixelLife Social Studio&rsquo;s access
          at any time in the TikTok app under <em>Settings and privacy &rarr; Security &amp; permissions &rarr; Manage app permissions</em>.
        </li>
        <li>
          <strong>Revoke Google / YouTube / Drive Access:</strong> You can revoke access at any time via
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">Google Account Permissions</a>.
        </li>
        <li>
          <strong>Data Deletion:</strong> You may clear saved tokens or remove media assets directly
          within your studio instance or submit a deletion request via our contact channel below.
        </li>
      </ul>

      <h2>6. Children&rsquo;s Privacy</h2>
      <p>
        PixelLife Social Studio is not intended for children under the age of 13 (or the minimum
        digital consent age in your jurisdiction), and we do not knowingly collect personal
        information from children.
      </p>

      <h2>7. Policy Updates &amp; Contact</h2>
      <p>
        We may revise this Privacy Policy when adding new platform integrations or security
        improvements. For privacy inquiries or deletion requests, please reach us at:
      </p>
      <p>${contactLine}</p>
    `,
  });
}
