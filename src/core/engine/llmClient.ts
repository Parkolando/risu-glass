import { BotPreset, LLMChatMessage, LLMProviderId, ProviderConfig } from '../types';

export interface LLMRequestParams {
  providerConfig: ProviderConfig;
  apiKey: string;
  preset: BotPreset;
  messages: LLMChatMessage[];
  onToken?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
}

export interface BuiltHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function extractSystemAndTurns(messages: LLMChatMessage[]) {
  const systemParts: string[] = [];
  const turns: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (const m of messages) {
    if (m.role === 'system') {
      systemParts.push(m.content);
    } else {
      const prev = turns[turns.length - 1];
      if (prev && prev.role === m.role) {
        prev.content += `\n\n${m.content}`;
      } else {
        turns.push({ role: m.role, content: m.content });
      }
    }
  }

  if (!turns.length) {
    turns.push({ role: 'user', content: 'Continue.' });
  }

  return {
    systemPrompt: systemParts.join('\n\n'),
    turns,
  };
}

/**
 * Constructs provider-specific HTTP request payload & headers (pure function, unit-testable).
 */
export function buildProviderRequest(
  providerConfig: ProviderConfig,
  apiKey: string,
  preset: BotPreset,
  messages: LLMChatMessage[],
  stream = true
): BuiltHttpRequest {
  const temperature = clamp((preset.temperature ?? 80) / 100, 0, 2);
  const maxTokens = Math.max(64, preset.maxResponse || 1024);
  const provider: LLMProviderId = providerConfig.provider;
  const model = providerConfig.model.trim();
  const customHeaders = providerConfig.customHeaders ?? {};

  if (provider === 'anthropic') {
    const base = (providerConfig.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
    const { systemPrompt, turns } = extractSystemAndTurns(messages);
    return {
      url: `${base}/v1/messages`,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        ...customHeaders,
      },
      body: {
        model: model || 'claude-sonnet-4-5',
        max_tokens: maxTokens,
        temperature: clamp(temperature, 0, 1),
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: turns,
        stream,
      },
    };
  }

  if (provider === 'google') {
    const base = (providerConfig.baseUrl || 'https://generativelanguage.googleapis.com').replace(
      /\/+$/,
      ''
    );
    const { systemPrompt, turns } = extractSystemAndTurns(messages);
    const targetModel = model || 'gemini-2.5-flash';
    const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    return {
      url: `${base}/v1beta/models/${encodeURIComponent(targetModel)}:${action}`,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        ...customHeaders,
      },
      body: {
        ...(systemPrompt
          ? { system_instruction: { parts: [{ text: systemPrompt }] } }
          : {}),
        contents: turns.map((t) => ({
          role: t.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: t.content }],
        })),
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          ...(typeof preset.top_p === 'number' ? { topP: preset.top_p } : {}),
          ...(typeof preset.top_k === 'number' && preset.top_k > 0 ? { topK: preset.top_k } : {}),
        },
      },
    };
  }

  // OpenAI, OpenRouter, and Custom Reverse Proxy (OpenAI-compatible)
  let url = 'https://api.openai.com/v1/chat/completions';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    ...customHeaders,
  };

  if (provider === 'openrouter') {
    url = 'https://openrouter.ai/api/v1/chat/completions';
    headers['HTTP-Referer'] = 'https://github.com/risu-glass';
    headers['X-Title'] = 'RisuGlass';
  } else if (provider === 'custom') {
    const raw = (providerConfig.baseUrl || '').trim().replace(/\/+$/, '');
    url = raw.endsWith('/chat/completions') ? raw : `${raw}/chat/completions`;
  } else if (providerConfig.baseUrl) {
    const raw = providerConfig.baseUrl.trim().replace(/\/+$/, '');
    url = raw.endsWith('/chat/completions') ? raw : `${raw}/v1/chat/completions`;
  }

  const freqPen = clamp((preset.frequencyPenalty ?? 0) / 100, -2, 2);
  const presPen = clamp((preset.PresensePenalty ?? 0) / 100, -2, 2);

  return {
    url,
    headers,
    body: {
      model: model || 'gpt-4o-mini',
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      temperature,
      max_tokens: maxTokens,
      ...(freqPen !== 0 ? { frequency_penalty: freqPen } : {}),
      ...(presPen !== 0 ? { presence_penalty: presPen } : {}),
      ...(typeof preset.top_p === 'number' && preset.top_p < 1 ? { top_p: preset.top_p } : {}),
      ...(preset.localStopStrings?.length ? { stop: preset.localStopStrings } : {}),
      stream,
    },
  };
}

/**
 * Extracts text delta from a single SSE `data:` JSON payload for any supported provider.
 */
export function extractSseDelta(provider: LLMProviderId, jsonPayload: string): string {
  const trimmed = jsonPayload.trim();
  if (!trimmed || trimmed === '[DONE]') return '';

  try {
    const data = JSON.parse(trimmed) as Record<string, unknown>;

    if (provider === 'anthropic') {
      if (data.type === 'content_block_delta') {
        const delta = data.delta as { text?: string } | undefined;
        return delta?.text ?? '';
      }
      return '';
    }

    if (provider === 'google') {
      const candidates = data.candidates as
        | Array<{ content?: { parts?: Array<{ text?: string }> } }>
        | undefined;
      const parts = candidates?.[0]?.content?.parts ?? [];
      return parts.map((p) => p.text ?? '').join('');
    }

    // OpenAI / OpenRouter / Custom
    const choices = data.choices as
      | Array<{ delta?: { content?: string }; message?: { content?: string }; text?: string }>
      | undefined;
    const first = choices?.[0];
    return first?.delta?.content ?? first?.message?.content ?? first?.text ?? '';
  } catch {
    return '';
  }
}

function parseSseBuffer(
  provider: LLMProviderId,
  buffer: string,
  onDelta: (delta: string) => void
): string {
  const lines = buffer.split(/\r?\n/);
  const remainder = lines.pop() ?? '';
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    const delta = extractSseDelta(provider, payload);
    if (delta) onDelta(delta);
  }
  return remainder;
}

function streamWithXhr(
  req: BuiltHttpRequest,
  provider: LLMProviderId,
  onToken?: (delta: string, fullText: string) => void,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', req.url, true);
    for (const [k, v] of Object.entries(req.headers)) {
      xhr.setRequestHeader(k, v);
    }

    let seenLen = 0;
    let sseRemainder = '';
    let fullText = '';

    const onAbort = () => {
      xhr.abort();
      reject(new Error('Generation stopped'));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const consume = () => {
      const text = xhr.responseText || '';
      if (text.length <= seenLen) return;
      const chunk = text.slice(seenLen);
      seenLen = text.length;
      sseRemainder = parseSseBuffer(provider, sseRemainder + chunk, (delta) => {
        fullText += delta;
        onToken?.(delta, fullText);
      });
    };

    xhr.onprogress = consume;
    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`LLM HTTP ${xhr.status}: ${(xhr.responseText || '').slice(0, 300)}`));
        return;
      }
      consume();
      // Fallback if proxy returned non-SSE JSON despite stream:true
      if (!fullText && xhr.responseText?.trim().startsWith('{')) {
        const direct = extractSseDelta(provider, xhr.responseText);
        if (direct) {
          fullText = direct;
          onToken?.(direct, fullText);
        }
      }
      resolve(fullText);
    };
    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error while contacting LLM provider'));
    };

    xhr.send(JSON.stringify(req.body));
  });
}

/**
 * Streams a chat completion from OpenAI, Anthropic, Google Gemini, OpenRouter, or Custom Proxy.
 * Uses native `fetch` ReadableStream where supported and `XMLHttpRequest` progressive streaming
 * on React Native runtimes without ReadableStream body support.
 */
export async function streamChatCompletion(params: LLMRequestParams): Promise<string> {
  const { providerConfig, apiKey, preset, messages, onToken, signal } = params;
  const req = buildProviderRequest(providerConfig, apiKey, preset, messages, true);

  // On React Native (Hermes), XMLHttpRequest provides reliable incremental SSE streaming
  if (typeof XMLHttpRequest !== 'undefined' && typeof navigator !== 'undefined' && navigator.product === 'ReactNative') {
    return streamWithXhr(req, providerConfig.provider, onToken, signal);
  }

  const response = await fetch(req.url, {
    method: 'POST',
    headers: req.headers,
    body: JSON.stringify(req.body),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`LLM HTTP ${response.status}: ${errText.slice(0, 300)}`);
  }

  const reader = response.body?.getReader?.();
  if (!reader) {
    const raw = await response.text();
    let full = '';
    parseSseBuffer(providerConfig.provider, `${raw}\n`, (delta) => {
      full += delta;
      onToken?.(delta, full);
    });
    if (!full && raw.trim().startsWith('{')) {
      full = extractSseDelta(providerConfig.provider, raw);
      if (full) onToken?.(full, full);
    }
    return full;
  }

  const decoder = new TextDecoder('utf-8');
  let remainder = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    remainder = parseSseBuffer(providerConfig.provider, remainder + chunk, (delta) => {
      fullText += delta;
      onToken?.(delta, fullText);
    });
  }

  return fullText;
}
