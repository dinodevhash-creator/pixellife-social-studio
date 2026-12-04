import { GoogleGenAI } from '@google/genai';
import type { z } from 'zod';

export class GeminiAIClient {
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model = 'gemini-2.5-flash') {
    this.apiKey = apiKey;
    this.model = model;
  }

  setConfig(apiKey: string, model?: string): void {
    this.apiKey = apiKey;
    if (model) this.model = model;
  }

  isConfigured(): boolean {
    return this.apiKey.trim().length > 0;
  }

  getModel(): string {
    return this.model;
  }

  async generateJson<T>(prompt: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T> {
    if (!this.isConfigured()) {
      throw new Error('GEMINI_API_KEY is not configured');
    }

    const ai = new GoogleGenAI({ apiKey: this.apiKey });
    const response = await ai.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.75,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Empty response from Gemini API');
    }

    // Strip accidental markdown code fences if present
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(cleaned);
    return schema.parse(parsed);
  }
}
