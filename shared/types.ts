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

export interface ContentItem {
  id: string;
  brandId: string;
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
  hasCredentials: boolean;
  apiGuide: string;
  maxChars: number;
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
}

export interface StudioStateSnapshot {
  brand: BrandProfile;
  agents: AgentState[];
  contents: ContentItem[];
  connections: PlatformConnection[];
  interactions: InteractionItem[];
  analytics: AnalyticsSummary;
  logs: ActivityLog[];
  ai: AISettingsStatus;
  pipelineRunning: boolean;
}

export interface StudioEvent {
  type:
    | 'state_sync'
    | 'agent_update'
    | 'content_update'
    | 'interaction_update'
    | 'log_added'
    | 'pipeline_status'
    | 'clock_tick';
  payload: unknown;
  timestamp: string;
}

export const PLATFORM_META: Record<
  PlatformId,
  {
    displayName: string;
    shortName: string;
    maxChars: number;
    aspectRatio: '1:1' | '16:9' | '9:16';
    defaultFormat: ContentFormat;
    accentColor: string;
    apiGuide: string;
  }
> = {
  x: {
    displayName: 'X (Twitter)',
    shortName: 'X',
    maxChars: 280,
    aspectRatio: '16:9',
    defaultFormat: 'thread',
    accentColor: '#1D1D1F',
    apiGuide: 'X API v2 (OAuth 2.0 User Context / Bearer Token via X_BEARER_TOKEN)',
  },
  instagram: {
    displayName: 'Instagram',
    shortName: 'IG',
    maxChars: 2200,
    aspectRatio: '1:1',
    defaultFormat: 'carousel',
    accentColor: '#C84B31',
    apiGuide: 'Meta Instagram Graph API (Business Account + META_ACCESS_TOKEN)',
  },
  threads: {
    displayName: 'Threads',
    shortName: 'Threads',
    maxChars: 500,
    aspectRatio: '1:1',
    defaultFormat: 'post',
    accentColor: '#2B2118',
    apiGuide: 'Meta Threads Publishing API (threads_content_publish + META_ACCESS_TOKEN)',
  },
  tiktok: {
    displayName: 'TikTok',
    shortName: 'TikTok',
    maxChars: 2200,
    aspectRatio: '9:16',
    defaultFormat: 'short_video',
    accentColor: '#0F766E',
    apiGuide: 'TikTok Content Posting API v2 (video.publish scope + TIKTOK_ACCESS_TOKEN)',
  },
  youtube_shorts: {
    displayName: 'YouTube Shorts',
    shortName: 'Shorts',
    maxChars: 1000,
    aspectRatio: '9:16',
    defaultFormat: 'short_video',
    accentColor: '#B91C1C',
    apiGuide: 'YouTube Data API v3 (youtube.upload OAuth + YOUTUBE_ACCESS_TOKEN)',
  },
  linkedin: {
    displayName: 'LinkedIn',
    shortName: 'LinkedIn',
    maxChars: 3000,
    aspectRatio: '1:1',
    defaultFormat: 'post',
    accentColor: '#1E5F8A',
    apiGuide: 'LinkedIn Posts API (w_member_social / w_organization_social + LINKEDIN_ACCESS_TOKEN)',
  },
  facebook: {
    displayName: 'Facebook',
    shortName: 'FB',
    maxChars: 4000,
    aspectRatio: '1:1',
    defaultFormat: 'post',
    accentColor: '#2E5EAA',
    apiGuide: 'Meta Graph API Pages (pages_manage_posts + META_ACCESS_TOKEN)',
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
