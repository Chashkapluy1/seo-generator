import {
  Controller,
  Post,
  Body,
  Res,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { GenerateSeoDto } from './dto/generate-seo.dto';
import { FlowiseService } from './flowise.service';
import {
  FlowiseTimeoutError,
  FlowiseEmptyResponseError,
  FlowiseInvalidJsonError,
} from './errors/flowise.errors';

@Controller('api')
export class SeoController {
  private readonly logger = new Logger(SeoController.name);

  constructor(private readonly flowiseService: FlowiseService) {}

  /**
   * POST /api/generate-seo
   *
   * Accepts: { product_name, category, keywords }
   * Returns:  NDJSON stream — one JSON object per line.
   *
   * Streaming protocol:
   *   • Each chunk line: { type: "chunk", data: <partial_text> }
   *   • Final result:    { type: "result", data: <SeoResult> }
   *   • On error:        { type: "error",  code: <string>, message: <string> }
   *
   * Why NDJSON over SSE?
   *   Simpler to consume from any HTTP client (curl, fetch, axios).
   *   SSE would require an EventSource — overkill for a single-shot request.
   */
  @Post('generate-seo')
  async generateSeo(
    @Body() dto: GenerateSeoDto,
    @Res() res: Response,
  ): Promise<void> {
    // Set headers before any data is written
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Transfer-Encoding', 'chunked');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Accel-Buffering', 'no'); // prevent nginx buffering
    res.status(HttpStatus.OK);

    const write = (line: object) => res.write(JSON.stringify(line) + '\n');

    // ── Simulated progress stream ────────────────────────────────────────────
    // Flowise itself is not always capable of token-level streaming depending
    // on the configured chain. We emit heartbeat chunks while the LLM works so
    // the client never sees a silent connection. When Flowise adds native
    // streaming (v1.8+), replace this with axios responseType: 'stream' and
    // forward tokens as they arrive.
    const heartbeat = setInterval(() => {
      write({ type: 'chunk', data: '' }); // keep-alive
    }, 2000);

    try {
      this.logger.log(
        `SEO generation request: product="${dto.product_name}" category="${dto.category}"`,
      );

      write({ type: 'chunk', data: 'Generating SEO content…' });

      const result = await this.flowiseService.generateSeo(dto);

      clearInterval(heartbeat);
      write({ type: 'result', data: result });
      this.logger.log(`SEO generation complete for "${dto.product_name}"`);
    } catch (err) {
      clearInterval(heartbeat);
      this.logger.error('SEO generation failed', err);
      write(this.mapErrorToResponse(err));
    } finally {
      res.end();
    }
  }

  // ──────────────────────────────────────────────────────────────────────────

  private mapErrorToResponse(err: unknown): object {
    if (err instanceof FlowiseTimeoutError) {
      return {
        type: 'error',
        code: 'FLOWISE_TIMEOUT',
        message: err.message,
        hint: 'Increase REQUEST_TIMEOUT_MS or check Flowise server load.',
      };
    }
    if (err instanceof FlowiseEmptyResponseError) {
      return {
        type: 'error',
        code: 'EMPTY_RESPONSE',
        message: err.message,
        hint: 'Check that the Flowise chatflow is configured and the LLM is responding.',
      };
    }
    if (err instanceof FlowiseInvalidJsonError) {
      return {
        type: 'error',
        code: 'INVALID_JSON',
        message: err.message,
        raw: err.raw,
        hint: 'The LLM returned a non-JSON response. Check the prompt template and structured output parser.',
      };
    }
    if (err instanceof Error) {
      return {
        type: 'error',
        code: 'INTERNAL_ERROR',
        message: err.message,
      };
    }
    return { type: 'error', code: 'UNKNOWN_ERROR', message: String(err) };
  }
}
