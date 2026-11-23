const { ApiError } = require('../../middleware/errorHandler');

class OpenAiClient {
  constructor() {
    this.provider = 'openai';
  }

  get apiKey() {
    return (process.env.OPENAI_API_KEY || '').trim();
  }

  get model() {
    return (process.env.OPENAI_MODEL || '').trim();
  }

  get baseUrl() {
    return (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  }

  get timeoutMs() {
    const value = Number(process.env.OPENAI_TIMEOUT_MS);
    return Number.isFinite(value) && value > 0 ? value : 60000;
  }

  get maxOutputTokens() {
    const value = Number(process.env.OPENAI_MAX_OUTPUT_TOKENS);
    return Number.isFinite(value) && value > 0 ? value : 8000;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.model);
  }

  assertConfigured() {
    if (!this.apiKey) {
      throw new ApiError(503, 'OPENAI_API_KEY belum dikonfigurasi di server');
    }
    if (!this.model) {
      throw new ApiError(503, 'OPENAI_MODEL belum dikonfigurasi di server');
    }
  }

  async generateWeeklyPlan({ systemPrompt, userPrompt, schema }) {
    this.assertConfigured();

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const model = this.model;
      const isReasoningModel = /^(o1|o3|o4|gpt-5)/i.test(model);

      const payload = {
        model,
        max_completion_tokens: this.maxOutputTokens,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'flowfits_weekly_plan',
            strict: true,
            schema,
          },
        },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };

      // Model reasoning menolak temperature non-default.
      if (!isReasoningModel) {
        payload.temperature = 0.2;
      }

      // Retry sekali-dua kali untuk 502/503/504 dari proxy/upstream.
      // Provider seperti cfrouter kadang mengembalikan 502 sementara.
      const maxAttempts = 3;
      let response = null;
      let bodyText = '';

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        bodyText = await response.text();

        if (response.ok) break;

        const retryable = [502, 503, 504].includes(response.status);
        if (retryable && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
          continue;
        }

        let detail = bodyText.slice(0, 500);
        try {
          const parsed = JSON.parse(bodyText);
          detail = parsed?.error?.message || detail;
        } catch {
          // biarkan detail mentah
        }
        throw new ApiError(
          response.status === 429 ? 429 : 502,
          `OpenAI request gagal (${response.status}): ${detail}`
        );
      }

      const latencyMs = Date.now() - startedAt;

      if (!response || !response.ok) {
        throw new ApiError(502, 'OpenAI request gagal setelah beberapa percobaan');
      }

      let body;
      try {
        body = JSON.parse(bodyText);
      } catch {
        throw new ApiError(502, 'Respons OpenAI bukan JSON yang valid');
      }

      const choice = body.choices?.[0];
      const message = choice?.message;
      if (!message) {
        throw new ApiError(502, 'Respons OpenAI tidak berisi message');
      }
      if (message.refusal) {
        throw new ApiError(502, `OpenAI menolak permintaan: ${message.refusal}`);
      }

      const content = message.content;
      if (!content) {
        throw new ApiError(502, 'OpenAI tidak mengembalikan konten plan');
      }

      let data;
      try {
        data = typeof content === 'string' ? JSON.parse(content) : content;
      } catch {
        throw new ApiError(502, 'Konten plan dari OpenAI bukan JSON yang valid');
      }

      return {
        data,
        meta: {
          provider: this.provider,
          model: body.model || this.model,
          requestId: body.id || null,
          tokens: {
            input: body.usage?.prompt_tokens ?? null,
            output: body.usage?.completion_tokens ?? null,
            total: body.usage?.total_tokens ?? null,
          },
          latencyMs,
          promptVersion: 'weekly-plan.v1',
        },
      };
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new ApiError(504, `OpenAI timeout setelah ${this.timeoutMs} ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async generateStructuredJson({
    schemaName,
    systemPrompt,
    userPrompt,
    schema,
    promptVersion = 'structured.v1',
    maxOutputTokens = 1000,
    temperature = 0.2,
  }) {
    this.assertConfigured();

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const model = this.model;
      const isReasoningModel = /^(o1|o3|o4|gpt-5)/i.test(model);

      const payload = {
        model,
        max_completion_tokens: maxOutputTokens,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: schemaName,
            strict: true,
            schema,
          },
        },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };

      if (!isReasoningModel) {
        payload.temperature = temperature;
      }

      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startedAt;
      const bodyText = await response.text();

      if (!response.ok) {
        let detail = bodyText.slice(0, 500);
        try {
          const parsed = JSON.parse(bodyText);
          detail = parsed?.error?.message || detail;
        } catch {
          // biarkan detail mentah
        }
        throw new ApiError(
          response.status === 429 ? 429 : 502,
          `OpenAI request gagal (${response.status}): ${detail}`
        );
      }

      let body;
      try {
        body = JSON.parse(bodyText);
      } catch {
        throw new ApiError(502, 'Respons OpenAI bukan JSON yang valid');
      }

      const message = body.choices?.[0]?.message;
      if (!message) {
        throw new ApiError(502, 'Respons OpenAI tidak berisi message');
      }
      if (message.refusal) {
        throw new ApiError(502, `OpenAI menolak permintaan: ${message.refusal}`);
      }
      if (!message.content) {
        throw new ApiError(502, 'OpenAI tidak mengembalikan konten');
      }

      let data;
      try {
        if (typeof message.content === 'string') {
          const cleaned = message.content
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          data = JSON.parse(cleaned);
        } else {
          data = message.content;
        }
      } catch {
        throw new ApiError(502, 'Konten dari OpenAI bukan JSON yang valid');
      }

      return {
        data,
        meta: {
          provider: this.provider,
          model: body.model || this.model,
          requestId: body.id || null,
          tokens: {
            input: body.usage?.prompt_tokens ?? null,
            output: body.usage?.completion_tokens ?? null,
            total: body.usage?.total_tokens ?? null,
          },
          latencyMs,
          promptVersion,
        },
      };
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new ApiError(504, `OpenAI timeout setelah ${this.timeoutMs} ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = new OpenAiClient();
