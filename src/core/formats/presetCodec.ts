import { decode as decodeMsgpack, encode as encodeMsgpack } from '@msgpack/msgpack';
import * as fflate from 'fflate';
import { decryptRisuBuffer, encryptRisuBuffer } from '../crypto/risuCrypto';
import { decodeRPack, encodeRPack } from '../crypto/rpack';
import {
  BotPreset,
  DEFAULT_PRESET_TEMPLATE,
  PromptItem,
  PromptRole,
} from '../types';
import { generateId, utf8Decode, utf8Encode } from './binary';

const RISU_PRESET_KEY = 'risupreset';

function normalizeRole(role: unknown): PromptRole {
  if (role === 'user' || role === 'bot' || role === 'system') return role;
  if (role === 'assistant' || role === 'char') return 'bot';
  return 'system';
}

export function normalizePromptTemplate(items: unknown): PromptItem[] | undefined {
  if (!Array.isArray(items)) return undefined;
  return items
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it) => {
      const type = String(it.type ?? 'plain');
      if (type === 'plain' || type === 'jailbreak' || type === 'cot') {
        return {
          type,
          type2: (it.type2 as 'normal' | 'globalNote' | 'main') ?? 'normal',
          text: String(it.text ?? ''),
          role: normalizeRole(it.role),
          name: it.name ? String(it.name) : undefined,
        } satisfies PromptItem;
      }
      if (type === 'chat') {
        return {
          type: 'chat',
          rangeStart: Number(it.rangeStart ?? 0),
          rangeEnd: it.rangeEnd === 'end' ? 'end' : Number(it.rangeEnd ?? 0),
          chatAsOriginalOnSystem: Boolean(it.chatAsOriginalOnSystem),
          name: it.name ? String(it.name) : undefined,
        } satisfies PromptItem;
      }
      if (type === 'chatML') {
        return {
          type: 'chatML',
          text: String(it.text ?? ''),
          name: it.name ? String(it.name) : undefined,
        } satisfies PromptItem;
      }
      if (type === 'authornote') {
        return {
          type: 'authornote',
          innerFormat: it.innerFormat ? String(it.innerFormat) : undefined,
          defaultText: it.defaultText ? String(it.defaultText) : undefined,
          role2: it.role2 ? normalizeRole(it.role2) : 'system',
          name: it.name ? String(it.name) : undefined,
        } satisfies PromptItem;
      }
      if (type === 'cache') {
        return {
          type: 'cache',
          name: String(it.name ?? 'cache'),
          depth: Number(it.depth ?? 0),
          role: (it.role as 'user' | 'assistant' | 'system' | 'all') ?? 'all',
        } satisfies PromptItem;
      }
      return {
        type: (['persona', 'description', 'lorebook', 'postEverything', 'memory'].includes(type)
          ? type
          : 'lorebook') as 'persona' | 'description' | 'lorebook' | 'postEverything' | 'memory',
        innerFormat: it.innerFormat ? String(it.innerFormat) : undefined,
        role2: it.role2 ? normalizeRole(it.role2) : 'system',
        name: it.name ? String(it.name) : undefined,
      } satisfies PromptItem;
    });
}

function convertSillyTavernPreset(raw: Record<string, unknown>, fallbackName: string): BotPreset {
  const prompts = Array.isArray(raw.prompts) ? (raw.prompts as Record<string, unknown>[]) : [];
  const promptOrders = Array.isArray(raw.prompt_order)
    ? (raw.prompt_order as Array<{ order?: Array<{ identifier?: string; enabled?: boolean }> }>)
    : [];
  const order = promptOrders[promptOrders.length - 1]?.order ?? promptOrders[0]?.order ?? [];

  const template: PromptItem[] = [];
  const findPrompt = (id: string) => prompts.find((p) => p.identifier === id);

  for (const item of order) {
    if (!item?.enabled || !item.identifier) continue;
    const p = findPrompt(item.identifier);
    switch (item.identifier) {
      case 'main':
        template.push({
          type: 'plain',
          type2: 'main',
          text: String(p?.content ?? ''),
          role: normalizeRole(p?.role),
          name: p?.name ? String(p.name) : 'Main',
        });
        break;
      case 'jailbreak':
      case 'nsfw':
        template.push({
          type: 'jailbreak',
          type2: 'normal',
          text: String(p?.content ?? ''),
          role: normalizeRole(p?.role),
          name: p?.name ? String(p.name) : 'Jailbreak',
        });
        break;
      case 'charDescription':
        template.push({ type: 'description', role2: 'system' });
        break;
      case 'personaDescription':
        template.push({ type: 'persona', role2: 'system' });
        break;
      case 'worldInfoBefore':
      case 'worldInfoAfter':
        template.push({ type: 'lorebook', role2: 'system' });
        break;
      case 'chatHistory':
        template.push({ type: 'chat', rangeStart: 0, rangeEnd: 'end' });
        break;
      default:
        if (p?.content) {
          template.push({
            type: 'plain',
            type2: 'normal',
            text: String(p.content),
            role: normalizeRole(p.role),
            name: p.name ? String(p.name) : item.identifier,
          });
        }
        break;
    }
  }

  return {
    ...DEFAULT_PRESET_TEMPLATE,
    id: generateId('preset'),
    name: typeof raw.name === 'string' && raw.name ? raw.name : fallbackName,
    temperature: Math.round(Number(raw.temperature ?? 0.8) * 100),
    frequencyPenalty: Math.round(Number(raw.frequency_penalty ?? 0) * 100),
    PresensePenalty: Math.round(Number(raw.presence_penalty ?? 0) * 100),
    top_p: typeof raw.top_p === 'number' ? raw.top_p : 1,
    maxResponse: Number(raw.openai_max_tokens ?? raw.max_tokens ?? 1024),
    maxContext: Number(raw.openai_max_context ?? 16000),
    promptTemplate: template.length ? template : DEFAULT_PRESET_TEMPLATE.promptTemplate,
  };
}

/**
 * Imports `.risup`, `.risupreset`, `.json` (RisuAI or SillyTavern) prompt presets.
 */
export function decodePresetFile(filename: string, bytes: Uint8Array): BotPreset {
  const lower = filename.toLowerCase();
  const baseName = filename.replace(/\.(risup|risupreset|json|preset)$/i, '') || 'Imported Preset';

  let rawObj: Record<string, unknown>;

  if (lower.endsWith('.risup') || lower.endsWith('.risupreset')) {
    const deRpacked = lower.endsWith('.risup') ? decodeRPack(bytes) : bytes;
    const inflated = fflate.decompressSync(deRpacked);
    const outer = decodeMsgpack(inflated) as {
      presetVersion?: number;
      type?: string;
      preset?: Uint8Array;
      pres?: Uint8Array;
    };

    if ((outer.presetVersion === 0 || outer.presetVersion === 2) && outer.type === 'preset') {
      const encrypted = outer.preset ?? outer.pres;
      if (!encrypted) {
        throw new Error('Preset container missing encrypted payload');
      }
      const decrypted = decryptRisuBuffer(new Uint8Array(encrypted), RISU_PRESET_KEY);
      rawObj = decodeMsgpack(decrypted) as Record<string, unknown>;
    } else {
      throw new Error(`Unsupported RisuAI preset container version: ${outer.presetVersion}`);
    }
  } else {
    rawObj = JSON.parse(utf8Decode(bytes)) as Record<string, unknown>;
  }

  // Detect SillyTavern Chat Completion preset
  if (Array.isArray(rawObj.prompts) && Array.isArray(rawObj.prompt_order)) {
    return convertSillyTavernPreset(rawObj, baseName);
  }

  const preset: BotPreset = {
    ...DEFAULT_PRESET_TEMPLATE,
    ...rawObj,
    id: generateId('preset'),
    name: typeof rawObj.name === 'string' && rawObj.name ? rawObj.name : baseName,
    mainPrompt: typeof rawObj.mainPrompt === 'string' ? rawObj.mainPrompt : DEFAULT_PRESET_TEMPLATE.mainPrompt,
    jailbreak: typeof rawObj.jailbreak === 'string' ? rawObj.jailbreak : '',
    globalNote: typeof rawObj.globalNote === 'string' ? rawObj.globalNote : '',
    temperature: typeof rawObj.temperature === 'number' ? rawObj.temperature : DEFAULT_PRESET_TEMPLATE.temperature,
    maxContext: typeof rawObj.maxContext === 'number' ? rawObj.maxContext : DEFAULT_PRESET_TEMPLATE.maxContext,
    maxResponse: typeof rawObj.maxResponse === 'number' ? rawObj.maxResponse : DEFAULT_PRESET_TEMPLATE.maxResponse,
    frequencyPenalty: typeof rawObj.frequencyPenalty === 'number' ? rawObj.frequencyPenalty : 0,
    PresensePenalty: typeof rawObj.PresensePenalty === 'number' ? rawObj.PresensePenalty : 0,
    formatingOrder: Array.isArray(rawObj.formatingOrder)
      ? (rawObj.formatingOrder as BotPreset['formatingOrder'])
      : DEFAULT_PRESET_TEMPLATE.formatingOrder,
  };

  if (rawObj.promptTemplate !== undefined) {
    preset.promptTemplate = normalizePromptTemplate(rawObj.promptTemplate);
  }

  return preset;
}

/**
 * Exports a BotPreset into RisuAI `.risup` format (RPack + zlib + msgpack + AES-256-GCM + msgpack)
 * or `.json`, stripping any private API keys just like RisuAI.
 */
export function encodePresetFile(preset: BotPreset, format: 'risup' | 'json' = 'risup'): Uint8Array {
  const sanitized: Record<string, unknown> = {
    ...preset,
    openAIKey: '',
    forceReplaceUrl: '',
    forceReplaceUrl2: '',
    proxyKey: '',
    textgenWebUIStreamURL: '',
    textgenWebUIBlockingURL: '',
  };

  if (format === 'json') {
    return utf8Encode(JSON.stringify(sanitized, null, 2));
  }

  const innerMsgpack = encodeMsgpack(sanitized);
  const encrypted = encryptRisuBuffer(innerMsgpack, RISU_PRESET_KEY);
  const outerMsgpack = encodeMsgpack({
    presetVersion: 2,
    type: 'preset',
    preset: encrypted,
  });
  const compressed = fflate.compressSync(outerMsgpack);
  return encodeRPack(compressed);
}
