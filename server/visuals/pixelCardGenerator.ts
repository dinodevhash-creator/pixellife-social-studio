import type { PlatformId, VisualSpec } from '../../shared/types.js';

interface ThemePalette {
  skyTop: string;
  skyBottom: string;
  ground: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textMuted: string;
  badgeBg: string;
  badgeText: string;
  decorPrimary: string;
  decorSecondary: string;
}

const THEMES: Record<VisualSpec['theme'], ThemePalette> = {
  sunny_day: {
    skyTop: '#87CEEB',
    skyBottom: '#FDE6B0',
    ground: '#5B9A68',
    cardBg: '#FFFDF6',
    cardBorder: '#2B2118',
    textPrimary: '#2B2118',
    textMuted: '#6E5A47',
    badgeBg: '#D96B27',
    badgeText: '#FFFDF6',
    decorPrimary: '#F7C948',
    decorSecondary: '#FFFFFF',
  },
  sunset_cozy: {
    skyTop: '#D96B27',
    skyBottom: '#F5C178',
    ground: '#6B4226',
    cardBg: '#FFF8ED',
    cardBorder: '#2B2118',
    textPrimary: '#2B2118',
    textMuted: '#785238',
    badgeBg: '#3B7A57',
    badgeText: '#FFFDF6',
    decorPrimary: '#FFE49E',
    decorSecondary: '#F2994A',
  },
  neon_night: {
    skyTop: '#162436',
    skyBottom: '#294861',
    ground: '#1F3A3D',
    cardBg: '#1C2B3A',
    cardBorder: '#F2C94C',
    textPrimary: '#FAF3E0',
    textMuted: '#B8C9D9',
    badgeBg: '#F2994A',
    badgeText: '#1C2B3A',
    decorPrimary: '#F2C94C',
    decorSecondary: '#56CCF2',
  },
  forest_mint: {
    skyTop: '#3B7A57',
    skyBottom: '#A3D9A5',
    ground: '#2D5A3F',
    cardBg: '#FBFDF7',
    cardBorder: '#1E3A2A',
    textPrimary: '#1E3A2A',
    textMuted: '#4A6B56',
    badgeBg: '#D96B27',
    badgeText: '#FFFDF6',
    decorPrimary: '#F4D35E',
    decorSecondary: '#E6F4EA',
  },
  terracotta_warm: {
    skyTop: '#B8502C',
    skyBottom: '#E9B384',
    ground: '#7C3E24',
    cardBg: '#FDF6EC',
    cardBorder: '#2B2118',
    textPrimary: '#2B2118',
    textMuted: '#6D4C3D',
    badgeBg: '#2B2118',
    badgeText: '#FDF6EC',
    decorPrimary: '#F6D55C',
    decorSecondary: '#FFFDF6',
  },
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === 0) return [text.slice(0, maxCharsPerLine)];
  return lines;
}

const PIXEL_ICONS: Record<VisualSpec['mascotIcon'], string[]> = {
  coffee: [
    '....1..1....',
    '...1..1.....',
    '............',
    '..2222222...',
    '..233333222.',
    '..2333332.2.',
    '..233333222.',
    '..2222222...',
    '...22222....',
    '.444444444..',
  ],
  sparkle: [
    '.....11.....',
    '.....11.....',
    '....1221....',
    '..11222211..',
    '112223322211',
    '112223322211',
    '..11222211..',
    '....1221....',
    '.....11.....',
    '.....11.....',
  ],
  rocket: [
    '.....11.....',
    '....1221....',
    '...123321...',
    '...123321...',
    '..12222221..',
    '..12244221..',
    '.1122222211.',
    '.1..1221..1.',
    '....4..4....',
    '...4.33.4...',
  ],
  chart: [
    '..........11',
    '.........111',
    '........11.1',
    '.......11...',
    '..44..11..22',
    '..44.11...22',
    '..44.33...22',
    '..44.33...22',
    '..44.33...22',
    '.11111111111',
  ],
  camera: [
    '....1111....',
    '...122221...',
    '.1111111111.',
    '.1222222241.',
    '.1221111221.',
    '.1213333121.',
    '.1213333121.',
    '.1221111221.',
    '.1222222221.',
    '.1111111111.',
  ],
  heart: [
    '............',
    '..444..444..',
    '.4434444444.',
    '.4344444444.',
    '.4444444444.',
    '..44444444..',
    '...444444...',
    '....4444....',
    '.....44.....',
    '............',
  ],
  laptop: [
    '............',
    '..11111111..',
    '..13333331..',
    '..13222331..',
    '..13223331..',
    '..13333331..',
    '..11111111..',
    '.2222222222.',
    '222244442222',
    '............',
  ],
};

function renderPixelSprite(
  icon: VisualSpec['mascotIcon'],
  originX: number,
  originY: number,
  pixelSize: number,
  colors: { c1: string; c2: string; c3: string; c4: string },
): string {
  const rows = PIXEL_ICONS[icon] ?? PIXEL_ICONS.sparkle;
  const colorMap: Record<string, string> = {
    '1': colors.c1,
    '2': colors.c2,
    '3': colors.c3,
    '4': colors.c4,
  };
  let rects = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const fill = colorMap[ch] ?? colors.c1;
      rects += `<rect x="${originX + x * pixelSize}" y="${originY + y * pixelSize}" width="${pixelSize}" height="${pixelSize}" fill="${fill}" />`;
    }
  });
  return rects;
}

function renderPixelCharacter(originX: number, originY: number, px: number, shirt: string, hair: string): string {
  // Cute 10x12 Pixel Life studio mascot character
  const grid = [
    '..hhhhhh..',
    '.hhhhhhhh.',
    '.hhsssshh.',
    '.hseseseh.',
    '.hssssssh.',
    '..hssssh..',
    '.cccccccc.',
    '.cccaaccc.',
    '..cccccc..',
    '..pp..pp..',
    '..pp..pp..',
    '.bb....bb.',
  ];
  const map: Record<string, string> = {
    h: hair,
    s: '#F6CFA8',
    e: '#2B2118',
    c: shirt,
    a: '#FFFDF6',
    p: '#334155',
    b: '#2B2118',
  };
  let out = '';
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      out += `<rect x="${originX + x * px}" y="${originY + y * px}" width="${px}" height="${px}" fill="${map[ch]}" />`;
    }
  });
  return out;
}

export function generatePixelCardSvg(
  spec: VisualSpec,
  brandName: string,
  platform: PlatformId,
): string {
  const palette = THEMES[spec.theme] ?? THEMES.sunset_cozy;
  const dimensions =
    spec.aspectRatio === '16:9'
      ? { w: 960, h: 540 }
      : spec.aspectRatio === '9:16'
        ? { w: 540, h: 960 }
        : { w: 720, h: 720 };

  const { w, h } = dimensions;
  const isVertical = spec.aspectRatio === '9:16';
  const isWide = spec.aspectRatio === '16:9';

  const pad = isVertical ? 36 : 42;
  const cardX = pad;
  const cardY = isVertical ? 140 : isWide ? 46 : 96;
  const cardW = w - pad * 2;
  const cardH = isVertical ? h - 280 : isWide ? h - 92 : h - 192;

  const headlineLines = wrapText(spec.headline, isWide ? 24 : isVertical ? 15 : 20, 3);
  const subLines = wrapText(spec.subheadline, isWide ? 44 : isVertical ? 28 : 36, 3);

  const headlineFontSize = isWide ? 36 : isVertical ? 40 : 40;
  const subFontSize = isWide ? 20 : isVertical ? 22 : 22;

  const pixelSize = isWide ? 9 : 11;
  const iconX = cardX + cardW - 12 * pixelSize - 28;
  const iconY = cardY + 26;

  const charScale = isWide ? 9 : 10;
  const charX = cardX + cardW - 10 * charScale - 34;
  const charY = cardY + cardH - 12 * charScale - 22;

  // Pixel clouds / stars in sky background
  const skyDecor =
    spec.theme === 'neon_night'
      ? `
        <rect x="64" y="34" width="10" height="10" fill="${palette.decorPrimary}" />
        <rect x="190" y="52" width="8" height="8" fill="${palette.decorSecondary}" />
        <rect x="${w - 140}" y="40" width="12" height="12" fill="${palette.decorPrimary}" />
        <rect x="${w - 240}" y="70" width="8" height="8" fill="${palette.decorSecondary}" />
        <rect x="${Math.round(w / 2)}" y="28" width="10" height="10" fill="#FFFFFF" />
      `
      : `
        <rect x="48" y="28" width="72" height="20" fill="${palette.decorSecondary}" opacity="0.85" />
        <rect x="64" y="16" width="40" height="14" fill="${palette.decorSecondary}" opacity="0.85" />
        <rect x="${w - 150}" y="38" width="84" height="22" fill="${palette.decorSecondary}" opacity="0.8" />
        <rect x="${w - 130}" y="24" width="44" height="16" fill="${palette.decorSecondary}" opacity="0.8" />
        <rect x="${w - 92}" y="18" width="32" height="32" fill="${palette.decorPrimary}" />
      `;

  // Stepped pixel horizon buildings/trees silhouette
  const groundY = h - (isVertical ? 110 : 72);
  const skyline = `
    <rect x="0" y="${groundY}" width="${w}" height="${h - groundY}" fill="${palette.ground}" />
    <rect x="0" y="${groundY}" width="${w}" height="8" fill="${palette.cardBorder}" opacity="0.25" />
    <rect x="30" y="${groundY - 26}" width="26" height="26" fill="${palette.ground}" />
    <rect x="${w - 86}" y="${groundY - 34}" width="34" height="34" fill="${palette.ground}" />
    <rect x="${w - 130}" y="${groundY - 18}" width="22" height="18" fill="${palette.ground}" />
  `;

  const headlineYStart = cardY + (isVertical ? 132 : 112);
  const headlineSvg = headlineLines
    .map(
      (line, idx) =>
        `<text x="${cardX + 34}" y="${headlineYStart + idx * (headlineFontSize + 10)}" font-family="'Plus Jakarta Sans', 'Segoe UI', sans-serif" font-weight="800" font-size="${headlineFontSize}" fill="${palette.textPrimary}">${escapeXml(line)}</text>`,
    )
    .join('');

  const subYStart = headlineYStart + headlineLines.length * (headlineFontSize + 10) + 18;
  const subSvg = subLines
    .map(
      (line, idx) =>
        `<text x="${cardX + 34}" y="${subYStart + idx * (subFontSize + 10)}" font-family="'Plus Jakarta Sans', 'Segoe UI', sans-serif" font-weight="500" font-size="${subFontSize}" fill="${palette.textMuted}">${escapeXml(line)}</text>`,
    )
    .join('');

  const ctaY = cardY + cardH - 54;
  const badgeLabel = escapeXml(spec.badgeText.toUpperCase().slice(0, 22));
  const brandLabel = escapeXml(brandName.slice(0, 26));
  const platformLabel = escapeXml(platform.replace('_', ' ').toUpperCase());
  const ctaLabel = escapeXml(spec.ctaText.slice(0, 30));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.skyTop}" />
      <stop offset="100%" stop-color="${palette.skyBottom}" />
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#skyGrad)" />
  ${skyDecor}
  ${skyline}

  <!-- Retro Pixel Window Shadow -->
  <rect x="${cardX + 10}" y="${cardY + 10}" width="${cardW}" height="${cardH}" fill="${palette.cardBorder}" opacity="0.35" />
  <!-- Main Pixel Dialog Window -->
  <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="6" />

  <!-- Top Pixel Window Title Bar -->
  <rect x="${cardX + 3}" y="${cardY + 3}" width="${cardW - 6}" height="44" fill="${palette.badgeBg}" />
  <rect x="${cardX + 18}" y="${cardY + 17}" width="14" height="14" fill="${palette.decorPrimary}" />
  <rect x="${cardX + 40}" y="${cardY + 17}" width="14" height="14" fill="${palette.cardBg}" />
  <text x="${cardX + 68}" y="${cardY + 31}" font-family="'Courier New', monospace" font-weight="700" font-size="18" fill="${palette.badgeText}">${badgeLabel}</text>
  <text x="${cardX + cardW - 22}" y="${cardY + 31}" text-anchor="end" font-family="'Courier New', monospace" font-weight="700" font-size="16" fill="${palette.badgeText}" opacity="0.9">${platformLabel}</text>

  <!-- Pixel Mascot Icon -->
  <g opacity="0.95">
    ${renderPixelSprite(spec.mascotIcon, iconX, iconY + 42, pixelSize, {
      c1: palette.cardBorder,
      c2: spec.accentColor || palette.badgeBg,
      c3: palette.decorPrimary,
      c4: '#D96B27',
    })}
  </g>

  <!-- Main Copy -->
  ${headlineSvg}
  ${subSvg}

  <!-- Cozy Pixel Character -->
  <g>
    ${renderPixelCharacter(charX, charY, charScale, spec.accentColor || palette.badgeBg, '#3B2820')}
  </g>

  <!-- Bottom CTA Pill & Brand Footer -->
  <rect x="${cardX + 34}" y="${ctaY - 26}" width="${Math.min(cardW - 180, Math.max(210, ctaLabel.length * 11 + 36))}" height="42" fill="${palette.cardBorder}" />
  <rect x="${cardX + 30}" y="${ctaY - 30}" width="${Math.min(cardW - 180, Math.max(210, ctaLabel.length * 11 + 36))}" height="42" fill="${palette.badgeBg}" stroke="${palette.cardBorder}" stroke-width="3" />
  <text x="${cardX + 48}" y="${ctaY - 3}" font-family="'Plus Jakarta Sans', sans-serif" font-weight="700" font-size="18" fill="${palette.badgeText}">${ctaLabel}</text>

  <text x="${cardX + 34}" y="${h - 24}" font-family="'Courier New', monospace" font-weight="700" font-size="17" fill="#FFFDF6">${brandLabel} • PIXELLIFE STUDIO</text>
</svg>`;
}
