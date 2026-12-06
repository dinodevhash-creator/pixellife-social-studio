export type PlatformId =
  | 'x'
  | 'instagram'
  | 'threads'
  | 'tiktok'
  | 'youtube_shorts'
  | 'linkedin'
  | 'facebook';

export type AgentRole =
  | 'researcher'
  | 'copywriter'
  | 'designer'
  | 'scheduler'
  | 'analyst';

export type AgentStatus =
  | 'idle'
  | 'walking'
  | 'working'
  | 'resting'
  | 'chatting';

export type StudioZone =
  | 'research_desk'
  | 'writer_desk'
  | 'design_easel'
  | 'broadcast_terminal'
  | 'analytics_lounge'
  | 'coffee_bar'
  | 'meeting_table';

export type ContentStatus =
  | 'ideation'
  | 'drafting'
  | 'designing'
  | 'pending_approval'
  | 'revision_requested'
  | 'scheduled'
  | 'published'
  | 'rejected';

export type ContentFormat =
  | 'post'
  | 'thread'
  | 'carousel'
  | 'short_video';

export type PublishMode = 'simulation' | 'live';

export type InteractionSentiment =
  | 'positive'
  | 'question'
  | 'neutral'
  | 'complaint';

export type InteractionStatus = 'pending' | 'replied' | 'ignored';

export interface BrandProfile {
  id: string;
  name: string;
  handle: string;
  niche: string;
  targetAudience: string;
  toneOfVoice: string;
  language: 'id' | 'en';
  contentPillars: string[];
  activePlatforms: PlatformId[];
  autoApprove: boolean;
  autoReply: boolean;
  autopilotEnabled: boolean;
  autopilotIntervalMin: number;
  updatedAt: string;
}

export interface AgentPalette {
  hair: string;
  skin: string;
  shirt: string;
  accent: string;
  pants: string;
}

export interface AgentState {
  id: string;
  name: string;
  role: AgentRole;
  title: string;
  bio: string;
  palette: AgentPalette;
  energy: number; // 0..100
  mood: number; // 0..100
  xp: number;
  level: number;
  status: AgentStatus;
  zone: StudioZone;
  homeZone: StudioZone;
  currentThought: string;
  speechBubble: string | null;
  tasksCompleted: number;
  updatedAt: string;
}

export interface VisualSpec {
  theme: 'sunny_day' | 'sunset_cozy' | 'neon_night' | 'forest_mint' | 'terracotta_warm';
  headline: string;
  subheadline: string;
  badgeText: string;
  mascotIcon: 'coffee' | 'sparkle' | 'rocket' | 'chart' | 'camera' | 'heart' | 'laptop';
  aspectRatio: '1:1' | '16:9' | '9:16';
  ctaText: string;
  accentColor: string;
}

export interface ScriptScene {
  timecode: string;
  visual: string;
  voiceover: string;
}

export interface MediaAsset {
  id: string;
  filename: string;
  url: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  aspectRatio: string;
  hasAudio: boolean;
  sourceType: 'upload' | 'generated' | 'transformed';
  parentAssetId: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
}

export interface VideoTransformOptions {
  targetAspect: 'keep' | '9:16_blur' | '9:16_crop' | '1:1' | '16:9';
  trimStartSec?: number;
  trimDurationSec?: number;
  subtitleText?: string;
  watermarkText?: string;
}

export type TikTokPrivacyLevel =
  | 'PUBLIC_TO_EVERYONE'
  | 'MUTUAL_FOLLOW_FRIENDS'
  | 'FOLLOWER_OF_CREATOR'
  | 'SELF_ONLY';

export interface TikTokPostOptions {
  privacyLevel?: TikTokPrivacyLevel;
  allowComment?: boolean;
  allowDuet?: boolean;
  allowStitch?: boolean;
  brandOrganicToggle?: boolean;
  brandContentToggle?: boolean;
}

export interface TikTokCreatorInfo {
  creatorUsername: string;
  creatorNickname: string;
  creatorAvatarUrl: string | null;
  privacyLevelOptions: TikTokPrivacyLevel[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoPostDurationSec: number;
}

export interface TikTokVerificationFileEntry {
  filename: string;
  content: string;
  verificationUrl: string;
}

export interface TikTokVerificationConfig {
  filename: string;
  content: string;
  contactEmail: string;
  verificationUrl: string | null;
  configured: boolean;
  files: TikTokVerificationFileEntry[];
}

export type PublishJobStatus =
  | 'queued'
  | 'uploading'
  | 'processing'
  | 'published'
  | 'failed';

export interface PublishJob {
  id: string;
  contentId: string;
  mediaAssetId: string | null;
  accountId?: string | null;
  platform: PlatformId;
  mode: PublishMode;
  status: PublishJobStatus;
  progressPct: number;
  externalPostId: string | null;
  permalink: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContentItem {
  id: string;
  brandId: string;
  accountId?: string | null;
  accountHandle?: string | null;
  platform: PlatformId;
  format: ContentFormat;
  topic: string;
  trendReason: string;
  viralScore: number;
  hook: string;
  caption: string;
  threadPosts: string[];
  videoScript: ScriptScene[];
  hashtags: string[];
  visualSpec: VisualSpec;
  visualSvg: string;
  mediaAssetId?: string | null;
  status: ContentStatus;
  revisionNotes: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalPostId: string | null;
  publishMode: PublishMode;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformConnection {
  platform: PlatformId;
  displayName: string;
  enabled: boolean;
  mode: PublishMode;
  handle: string;
  accountId: string;
  publishTarget: 'direct' | 'inbox';
  hasCredentials: boolean;
  oauthSupported: boolean;
  oauthConfigured: boolean;
  apiGuide: string;
  maxChars: number;
  maxVideoSec: number;
  aspectRatio: '1:1' | '16:9' | '9:16';
  lastSyncedAt: string | null;
}

export interface InteractionItem {
  id: string;
  contentId: string;
  platform: PlatformId;
  authorName: string;
  authorHandle: string;
  message: string;
  sentiment: InteractionSentiment;
  replyText: string | null;
  status: InteractionStatus;
  repliedByAgent: string | null;
  createdAt: string;
  repliedAt: string | null;
}

export interface AnalyticsSnapshot {
  id: string;
  contentId: string;
  platform: PlatformId;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  engagementRate: number;
  recordedAt: string;
}

export interface AnalyticsSummary {
  totalImpressions: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalSaves: number;
  avgEngagementRate: number;
  publishedCount: number;
  scheduledCount: number;
  pendingApprovalCount: number;
  repliedCount: number;
  byPlatform: Array<{
    platform: PlatformId;
    posts: number;
    impressions: number;
    engagementRate: number;
    likes: number;
  }>;
  latestInsight: {
    summary: string;
    recommendations: string[];
    bestPlatform: string;
    generatedAt: string;
  } | null;
}

export interface ActivityLog {
  id: string;
  agentId: string | null;
  agentName: string | null;
  level: 'info' | 'success' | 'warning' | 'error';
  action: string;
  message: string;
  createdAt: string;
}

export interface AISettingsStatus {
  provider: 'gemini' | 'demo';
  geminiConfigured: boolean;
  forceDemoMode: boolean;
  model: string;
  studioClockMinutes: number; // 0..1439 in-game minutes
  dayNumber: number;
  simulationSpeed: number;
  ffmpegAvailable: boolean;
  publicBaseUrl: string;
}

export interface StudioStateSnapshot {
  brand: BrandProfile;
  agents: AgentState[];
  contents: ContentItem[];
  connections: PlatformConnection[];
  interactions: InteractionItem[];
  analytics: AnalyticsSummary;
  logs: ActivityLog[];
  mediaAssets: MediaAsset[];
  publishJobs: PublishJob[];
  ai: AISettingsStatus;
  pipelineRunning: boolean;
}

export interface StudioEvent {
  type:
    | 'state_sync'
    | 'agent_update'
    | 'content_update'
    | 'interaction_update'
    | 'media_update'
    | 'job_update'
    | 'log_added'
    | 'pipeline_status'
    | 'clock_tick';
  payload: unknown;
  timestamp: string;
}

export type QuickProduceActionMode = 'approval' | 'schedule' | 'publish_now';

export interface QuickProduceBrief {
  niche: string;
  targetAudience: string;
  toneOfVoice: string;
  language: 'id' | 'en';
  contentPillars: string[];
  topicHint: string;
  brandName?: string;
  handle?: string;
}

export interface QuickProduceResponse {
  brand: BrandProfile;
  brief: QuickProduceBrief;
  mediaAsset: MediaAsset | null;
  autoConverted916: boolean;
  usedDriveMethod: 'oauth' | 'public_link' | 'folder_oauth' | null;
  driveSourceName: string | null;
  actionMode: QuickProduceActionMode;
  contents: ContentItem[];
  jobs: PublishJob[];
}

export interface GoogleAuthStatus {
  oauthConfigured: boolean;
  hasToken: boolean;
  driveConnected: boolean;
  needsDriveScope: boolean;
  apiDisabled: boolean;
  apiEnableUrl: string | null;
  accountEmail: string | null;
  accountName: string | null;
  youtubeHandle: string | null;
  authorizeUrl: string | null;
  redirectUri: string | null;
  error: string | null;
}

export type AutoUploadActionMode = 'schedule_drip' | 'approval' | 'publish_now';

export interface AutoUploadConfig {
  enabled: boolean;
  driveFolderUrl: string;
  platforms: PlatformId[];
  actionMode: AutoUploadActionMode;
  postSpacingHours: number;
  checkIntervalMin: number;
  maxPerSync: number;
  autoFixVertical: boolean;
  briefHint: string;
  defaultHashtags: string;
  ctaFooter: string;
  lastSyncAt: string | null;
  lastSyncSummary: string | null;
  lastSyncError: string | null;
}

export interface ProcessedDriveFile {
  driveFileId: string;
  folderId: string;
  filename: string;
  mediaAssetId: string | null;
  status: string;
  processedAt: string;
}

export interface AutoUploadSyncResult {
  config: AutoUploadConfig;
  scannedCount: number;
  skippedDuplicateCount: number;
  processedCount: number;
  reencodedCount: number;
  contents: ContentItem[];
  jobs: PublishJob[];
  processedFiles: ProcessedDriveFile[];
}

// ===== ClipOps Multi-Account Clipper Types =====
export type DriveAuthSource = 'master' | 'self';
export type ClipDistributionMode = 'single' | 'round_robin' | 'cross_post';
export type ClipIntakeActionMode = 'schedule_slots' | 'publish_now';
export type RunwayStatus = 'healthy' | 'low' | 'empty';

export interface ClipperAccount {
  id: string;
  name: string;
  platform: PlatformId;
  handle: string;
  externalAccountId: string;
  niche: string;
  colorTag: string;
  mode: PublishMode;
  paused: boolean;
  publishTarget: 'direct' | 'inbox';
  hasCredentials: boolean;
  hasRefreshToken: boolean;
  postingSlots: string[]; // e.g. ["09:00", "15:00", "20:00"]
  timezone: string; // e.g. "Asia/Jakarta"
  jitterMinutes: number; // 0..30
  maxPostsPerDay: number; // 1..24
  autoWatchEnabled: boolean;
  driveFolderUrl: string;
  driveAuthSource: DriveAuthSource;
  checkIntervalMin: number;
  maxPerSync: number;
  autoFixVertical: boolean;
  titlePrefix: string;
  descriptionTemplate: string;
  briefHint: string;
  defaultHashtags: string;
  ctaFooter: string;
  lastSyncedAt: string | null;
  lastSyncSummary: string | null;
  lastSyncError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MetadataSheetRow {
  filename: string;
  title: string;
  description: string;
  hashtags: string;
}

export interface ClipperAccountMetrics {
  postedToday: number;
  dailyTarget: number;
  queuedCount: number;
  failedCount: number;
  runwayDays: number;
  runwayStatus: RunwayStatus;
  streakDays: number;
  nextScheduledAt: string | null;
  lastPublishedAt: string | null;
}

export interface ClipperAccountWithMetrics extends ClipperAccount {
  metrics: ClipperAccountMetrics;
}

export interface ClipperFleetSummary {
  totalAccounts: number;
  activeAccounts: number;
  pausedAccounts: number;
  liveAccounts: number;
  postedTodayTotal: number;
  dailyTargetTotal: number;
  queuedTotal: number;
  failedTotal: number;
  lowRunwayAccounts: number;
  emptyRunwayAccounts: number;
}

export interface ClipperProcessedDriveEntry {
  accountId: string;
  driveFileId: string;
  folderId: string;
  filename: string;
  mediaAssetId: string | null;
  status: string;
  processedAt: string;
}

export interface ClipperMatrixCell {
  date: string; // YYYY-MM-DD in account timezone
  slotsTotal: number;
  published: number;
  scheduled: number;
  failed: number;
  items: ContentItem[];
}

export interface ClipperMatrixRow {
  account: ClipperAccountWithMetrics;
  cells: ClipperMatrixCell[];
}

export interface ClipperMatrixResponse {
  days: string[];
  rows: ClipperMatrixRow[];
}

export interface ClipperIntakeResult {
  mode: ClipDistributionMode;
  actionMode: ClipIntakeActionMode;
  processedFilesCount: number;
  reencodedCount: number;
  scheduledCount: number;
  publishedCount: number;
  skippedDuplicateCount: number;
  accountBreakdown: Array<{ accountId: string; handle: string; platform: PlatformId; count: number }>;
  contents: ContentItem[];
  jobs: PublishJob[];
}

export interface GlobalOAuthAppsStatus {
  google: {
    configured: boolean;
    hasDbOverride: boolean;
    redirectUri: string;
  };
  tiktok: {
    configured: boolean;
    hasDbOverride: boolean;
    redirectUri: string;
  };
}

export interface ClipperFleetSnapshot {
  summary: ClipperFleetSummary;
  accounts: ClipperAccountWithMetrics[];
  queue: ContentItem[];
  mediaAssets: MediaAsset[];
  recentJobs: PublishJob[];
  logs: ActivityLog[];
  masterDrive: GoogleAuthStatus;
  oauthApps: GlobalOAuthAppsStatus;
  ffmpegAvailable: boolean;
  publicBaseUrl: string;
  aiStatus: AISettingsStatus;
}

export const PLATFORM_META: Record<
  PlatformId,
  {
    displayName: string;
    shortName: string;
    maxChars: number;
    maxVideoSec: number;
    aspectRatio: '1:1' | '16:9' | '9:16';
    defaultFormat: ContentFormat;
    accentColor: string;
    oauthSupported: boolean;
    accountIdLabel: string;
    apiGuide: string;
  }
> = {
  x: {
    displayName: 'X (Twitter)',
    shortName: 'X',
    maxChars: 280,
    maxVideoSec: 140,
    aspectRatio: '16:9',
    defaultFormat: 'thread',
    accentColor: '#1D1D1F',
    oauthSupported: false,
    accountIdLabel: 'X User ID (opsional)',
    apiGuide: 'X API v2 + Chunked Media Upload (OAuth 2.0 User Token / X_BEARER_TOKEN)',
  },
  instagram: {
    displayName: 'Instagram',
    shortName: 'IG',
    maxChars: 2200,
    maxVideoSec: 90,
    aspectRatio: '1:1',
    defaultFormat: 'carousel',
    accentColor: '#C84B31',
    oauthSupported: false,
    accountIdLabel: 'IG Business Account ID',
    apiGuide: 'Meta Instagram Graph API v21 (Reels butuh PUBLIC_BASE_URL HTTPS + IG User ID + META_ACCESS_TOKEN)',
  },
  threads: {
    displayName: 'Threads',
    shortName: 'Threads',
    maxChars: 500,
    maxVideoSec: 300,
    aspectRatio: '1:1',
    defaultFormat: 'post',
    accentColor: '#2B2118',
    oauthSupported: false,
    accountIdLabel: 'Threads User ID',
    apiGuide: 'Meta Threads Publishing API (threads_content_publish + META_ACCESS_TOKEN)',
  },
  tiktok: {
    displayName: 'TikTok',
    shortName: 'TikTok',
    maxChars: 2200,
    maxVideoSec: 600,
    aspectRatio: '9:16',
    defaultFormat: 'short_video',
    accentColor: '#0F766E',
    oauthSupported: true,
    accountIdLabel: 'TikTok Open ID (opsional)',
    apiGuide: 'TikTok Content Posting API v2 (video.upload / video.publish + TIKTOK_ACCESS_TOKEN)',
  },
  youtube_shorts: {
    displayName: 'YouTube Shorts',
    shortName: 'Shorts',
    maxChars: 1000,
    maxVideoSec: 60,
    aspectRatio: '9:16',
    defaultFormat: 'short_video',
    accentColor: '#B91C1C',
    oauthSupported: true,
    accountIdLabel: 'YouTube Channel ID (opsional)',
    apiGuide: 'YouTube Data API v3 Resumable Upload (youtube.upload OAuth + YOUTUBE_ACCESS_TOKEN)',
  },
  linkedin: {
    displayName: 'LinkedIn',
    shortName: 'LinkedIn',
    maxChars: 3000,
    maxVideoSec: 600,
    aspectRatio: '1:1',
    defaultFormat: 'post',
    accentColor: '#1E5F8A',
    oauthSupported: false,
    accountIdLabel: 'Author URN (urn:li:person:...)',
    apiGuide: 'LinkedIn Videos & Posts API (w_member_social + Author URN + LINKEDIN_ACCESS_TOKEN)',
  },
  facebook: {
    displayName: 'Facebook',
    shortName: 'FB',
    maxChars: 4000,
    maxVideoSec: 90,
    aspectRatio: '1:1',
    defaultFormat: 'post',
    accentColor: '#2E5EAA',
    oauthSupported: false,
    accountIdLabel: 'Facebook Page ID',
    apiGuide: 'Meta Graph API Facebook Reels (pages_manage_posts + Page ID + META_ACCESS_TOKEN)',
  },
};

export const ALL_PLATFORMS: PlatformId[] = [
  'x',
  'instagram',
  'threads',
  'tiktok',
  'youtube_shorts',
  'linkedin',
  'facebook',
];

export const VIDEO_PLATFORMS: PlatformId[] = [
  'youtube_shorts',
  'tiktok',
  'instagram',
  'facebook',
  'x',
  'linkedin',
];
