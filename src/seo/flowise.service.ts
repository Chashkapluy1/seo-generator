import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import {
  FlowiseTimeoutError,
  FlowiseEmptyResponseError,
  FlowiseInvalidJsonError,
} from './errors/flowise.errors';
import { SeoResult } from './interfaces/seo-result.interface';
import { GenerateSeoDto } from './dto/generate-seo.dto';

// ────────────────────────────────────────────────────────────────────────────
// Config (read from env; fail fast if critical values are missing)
// ────────────────────────────────────────────────────────────────────────────

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Environment variable "${key}" is not set`);
  return value;
}

const FLOWISE_BASE_URL = process.env.FLOWISE_BASE_URL ?? 'http://localhost:3000';
const FLOWISE_CHATFLOW_ID = process.env.FLOWISE_CHATFLOW_ID ?? '';
const FLOWISE_API_KEY = process.env.FLOWISE_API_KEY ?? '';
const REQUEST_TIMEOUT_MS = parseInt(process.env.REQUEST_TIMEOUT_MS ?? '30000', 10);

// ────────────────────────────────────────────────────────────────────────────
// Service
// ────────────────────────────────────────────────────────────────────────────

@Injectable()
export class FlowiseService {
  private readonly logger = new Logger(FlowiseService.name);

  /**
   * Calls the Flowise Prediction API with the SEO prompt variables and
   * returns a validated, parsed SeoResult.
   *
   * @throws FlowiseTimeoutError       — Flowise did not respond in time
   * @throws FlowiseEmptyResponseError — Flowise returned empty body
   * @throws FlowiseInvalidJsonError   — LLM output is not valid SEO JSON
   */
  async generateSeo(dto: GenerateSeoDto): Promise<SeoResult> {
    if (!FLOWISE_CHATFLOW_ID) {
      throw new Error(
        'FLOWISE_CHATFLOW_ID is not configured. ' +
          'Set it in .env or environment variables.',
      );
    }

    const url = `${FLOWISE_BASE_URL}/api/v1/prediction/${FLOWISE_CHATFLOW_ID}`;

    // The question text acts as the user turn in Flowise.
    // Variables injected via overrideConfig reach the Prompt Template node.
    const payload = {
      question: `Generate SEO content for the product "${dto.product_name}"`,
      overrideConfig: {
        promptValues: {
          product_name: dto.product_name,
          category: dto.category,
          keywords: dto.keywords.join(', '),
        },
      },
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (FLOWISE_API_KEY) {
      headers['Authorization'] = `Bearer ${FLOWISE_API_KEY}`;
    }

    let rawText: string;

    try {
      this.logger.log(`Calling Flowise: POST ${url}`);

      const response = await axios.post<{ text: string } | string>(
        url,
        payload,
        { headers, timeout: REQUEST_TIMEOUT_MS },
      );

      // Flowise can return { text: "..." } or a plain string depending on version
      const data = response.data;
      rawText =
        typeof data === 'string'
          ? data
          : typeof data === 'object' && data !== null && 'text' in data
            ? (data as { text: string }).text
            : JSON.stringify(data);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const axiosErr = err as AxiosError;
        if (axiosErr.code === 'ECONNABORTED' || axiosErr.message.includes('timeout')) {
          throw new FlowiseTimeoutError(REQUEST_TIMEOUT_MS);
        }
        const status = axiosErr.response?.status;
        throw new Error(
          `Flowise HTTP error ${status ?? 'unknown'}: ${axiosErr.message}`,
        );
      }
      throw err;
    }

    return this.parseAndValidate(rawText);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Private helpers
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * Extracts JSON from the LLM output (handles markdown code fences),
   * parses it, and checks that all required fields are present.
   */
  private parseAndValidate(raw: string): SeoResult {
    if (!raw || !raw.trim()) {
      throw new FlowiseEmptyResponseError();
    }

    // Strip optional markdown code fences: ```json … ```
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/, '')
      .trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      throw new FlowiseInvalidJsonError(raw, err);
    }

    if (!this.isSeoResult(parsed)) {
      throw new FlowiseInvalidJsonError(raw);
    }

    return parsed;
  }

  private isSeoResult(obj: unknown): obj is SeoResult {
    if (typeof obj !== 'object' || obj === null) return false;
    const r = obj as Record<string, unknown>;
    return (
      typeof r.title === 'string' &&
      typeof r.meta_description === 'string' &&
      typeof r.h1 === 'string' &&
      typeof r.description === 'string' &&
      Array.isArray(r.bullets) &&
      (r.bullets as unknown[]).every((b) => typeof b === 'string')
    );
  }
}
