import type {
  AISettingsStatus,
  AgentState,
  BrandProfile,
  ContentItem,
  InteractionItem,
  PlatformConnection,
  PlatformId,
  PublishMode,
  StudioEvent,
  StudioStateSnapshot,
} from '../../shared/types';
import { standaloneEngine } from './standaloneEngine';

let useStandalone = import.meta.env.VITE_STANDALONE_MODE === 'true';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      typeof body?.error === 'string' ? body.error : `Request failed (${res.status})`,
    );
  }
  return res.json() as Promise<T>;
}

export const api = {
  isStandalone: () => useStandalone,

  getState: async (): Promise<StudioStateSnapshot> => {
    if (useStandalone) return standaloneEngine.getState();
    try {
      return await request<StudioStateSnapshot>('/api/state');
    } catch {
      // Automatically switch to browser-standalone mode when hosted statically (e.g., GitHub Pages)
      useStandalone = true;
      return standaloneEngine.getState();
    }
  },

  updateBrand: async (patch: Partial<BrandProfile>): Promise<BrandProfile> => {
    if (useStandalone) return standaloneEngine.updateBrand(patch);
    return request<BrandProfile>('/api/brand', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  runPipeline: async (opts?: {
    platforms?: PlatformId[];
    topicHint?: string;
  }): Promise<{ items: ContentItem[]; count: number }> => {
    if (useStandalone) return standaloneEngine.runPipeline(opts);
    return request<{ items: ContentItem[]; count: number }>('/api/pipeline/run', {
      method: 'POST',
      body: JSON.stringify(opts ?? {}),
    });
  },

  sendAgentCoffeeBreak: async (agentId: string): Promise<AgentState> => {
    if (useStandalone) return standaloneEngine.sendAgentCoffeeBreak(agentId);
    return request<AgentState>(`/api/agents/${agentId}/coffee-break`, {
      method: 'POST',
    });
  },

  updateContent: async (id: string, patch: Partial<ContentItem>): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.updateContent(id, patch);
    return request<ContentItem>(`/api/content/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  approveContent: async (id: string, scheduledAt?: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.approveContent(id, scheduledAt);
    return request<ContentItem>(`/api/content/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ scheduledAt }),
    });
  },

  reviseContent: async (id: string, feedback: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.reviseContent(id, feedback);
    return request<ContentItem>(`/api/content/${id}/revise`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    });
  },

  publishContent: async (id: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.publishContent(id);
    return request<ContentItem>(`/api/content/${id}/publish`, {
      method: 'POST',
    });
  },

  rejectContent: async (id: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.rejectContent(id);
    return request<ContentItem>(`/api/content/${id}/reject`, {
      method: 'POST',
    });
  },

  simulateInteractions: async (
    contentId?: string,
  ): Promise<{ interactions: InteractionItem[] }> => {
    if (useStandalone) return standaloneEngine.simulateInteractions(contentId);
    return request<{ interactions: InteractionItem[] }>('/api/interactions/simulate', {
      method: 'POST',
      body: JSON.stringify({ contentId }),
    });
  },

  replyInteraction: async (id: string, replyText?: string): Promise<InteractionItem> => {
    if (useStandalone) return standaloneEngine.replyInteraction(id, replyText);
    return request<InteractionItem>(`/api/interactions/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ replyText }),
    });
  },

  generateAnalyticsInsight: async (): Promise<{
    summary: string;
    recommendations: string[];
    bestPlatform: string;
    generatedAt: string;
  }> => {
    if (useStandalone) return standaloneEngine.generateAnalyticsInsight();
    return request('/api/analytics/insight', { method: 'POST' });
  },

  updateConnection: async (
    platform: PlatformId,
    patch: { enabled?: boolean; mode?: PublishMode; handle?: string; accessToken?: string },
  ): Promise<PlatformConnection> => {
    if (useStandalone) return standaloneEngine.updateConnection(platform, patch);
    return request<PlatformConnection>(`/api/connections/${platform}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  updateAISettings: async (patch: {
    geminiApiKey?: string;
    model?: string;
    forceDemoMode?: boolean;
    simulationSpeed?: number;
  }): Promise<AISettingsStatus> => {
    if (useStandalone) return standaloneEngine.updateAISettings(patch);
    return request<AISettingsStatus>('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  subscribeEvents: (onEvent: (evt: StudioEvent) => void): (() => void) => {
    if (useStandalone) {
      return standaloneEngine.subscribe(onEvent);
    }

    let fallbackUnsub: (() => void) | null = null;
    const es = new EventSource('/api/events');
    es.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as StudioEvent;
        onEvent(parsed);
      } catch {
        // ignore heartbeat
      }
    };
    es.onerror = () => {
      if (!fallbackUnsub && es.readyState === EventSource.CLOSED) {
        useStandalone = true;
        fallbackUnsub = standaloneEngine.subscribe(onEvent);
      }
    };
    return () => {
      es.close();
      fallbackUnsub?.();
    };
  },
};
