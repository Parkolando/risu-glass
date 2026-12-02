import {
  BotPreset,
  CharacterCard,
  ChatMessage,
  ChatSession,
  Persona,
  ProviderConfig,
  RegexScript,
  RisuModule,
} from '../types';
import { CbsContext, parseCbs } from './cbs';
import { streamChatCompletion } from './llmClient';
import { runAllLuaTriggers } from './luaRunner';
import { buildPromptMessages } from './promptBuilder';
import { runRegexScripts } from './regex';

export function collectRegexScripts(
  character: CharacterCard,
  preset: BotPreset,
  modules: RisuModule[]
): RegexScript[] {
  return [
    ...(preset.regex ?? []),
    ...character.customscript,
    ...modules.filter((m) => m.enabled).flatMap((m) => m.regex ?? []),
  ];
}

export function buildDisplayText(
  rawText: string,
  character: CharacterCard,
  chat: ChatSession,
  preset: BotPreset,
  persona: Persona,
  modules: RisuModule[],
  globalVars?: Record<string, string>
): string {
  const cbsCtx: CbsContext = {
    charName: character.name,
    userName: persona.name || 'User',
    character,
    chat,
    persona,
    modules,
    vars: chat.scriptState,
    globalVars,
    readOnly: true,
  };

  const scripts = collectRegexScripts(character, preset, modules);
  const afterCbs = parseCbs(rawText, cbsCtx);
  const afterRegex = runRegexScripts(afterCbs, scripts, 'editdisplay', cbsCtx);
  const luaRes = runAllLuaTriggers('display', {
    character,
    chat,
    persona,
    modules,
    globalVars,
    data: afterRegex,
  });
  return luaRes.data || afterRegex;
}

export function buildCombinedBackgroundHtml(
  character: CharacterCard,
  modules: RisuModule[],
  chat: ChatSession,
  persona: Persona
): string {
  const blocks: string[] = [];
  if (character.backgroundHTML?.trim()) blocks.push(character.backgroundHTML.trim());
  for (const mod of modules) {
    if (mod.enabled && mod.backgroundEmbedding?.trim()) {
      blocks.push(mod.backgroundEmbedding.trim());
    }
  }
  if (!blocks.length) return '';
  return parseCbs(blocks.join('\n'), {
    charName: character.name,
    userName: persona.name || 'User',
    character,
    chat,
    persona,
    modules,
    vars: chat.scriptState,
    readOnly: true,
  });
}

export interface RunTurnParams {
  userInput?: string;
  character: CharacterCard;
  chat: ChatSession;
  preset: BotPreset;
  persona: Persona;
  modules: RisuModule[];
  providerConfig: ProviderConfig;
  apiKey: string;
  globalVars?: Record<string, string>;
  onToken?: (partialReply: string) => void;
  signal?: AbortSignal;
}

export interface RunTurnResult {
  reply: string;
  processedUserInput?: string;
  alerts: string[];
  luaErrors: string[];
  stoppedByTrigger: boolean;
}

/**
 * Executes a full RisuAI-compatible chat turn:
 * 1. Input regex (`editinput`) + Lua `onInput` trigger
 * 2. Lorebook activation + CBS + Prompt template assembly
 * 3. Streaming LLM request
 * 4. Output regex (`editoutput`) + Lua `onOutput` trigger
 */
export async function runChatTurn(params: RunTurnParams): Promise<RunTurnResult> {
  const {
    userInput,
    character,
    chat,
    preset,
    persona,
    modules,
    providerConfig,
    apiKey,
    globalVars,
    onToken,
    signal,
  } = params;

  const alerts: string[] = [];
  const luaErrors: string[] = [];
  const scripts = collectRegexScripts(character, preset, modules);

  const cbsCtx: CbsContext = {
    charName: character.name,
    userName: persona.name || 'User',
    character,
    chat,
    persona,
    modules,
    vars: chat.scriptState,
    globalVars,
  };

  let processedUserInput = userInput;
  if (typeof userInput === 'string') {
    processedUserInput = runRegexScripts(userInput, scripts, 'editinput', cbsCtx);
    const inputTrigger = runAllLuaTriggers('input', {
      character,
      chat,
      persona,
      modules,
      globalVars,
      data: processedUserInput,
    });
    alerts.push(...inputTrigger.alerts);
    luaErrors.push(...inputTrigger.errors);
    if (inputTrigger.stopSending) {
      return {
        reply: '',
        processedUserInput,
        alerts,
        luaErrors,
        stoppedByTrigger: true,
      };
    }
  }

  // Build ordered messages with lorebooks & CBS
  const { messages } = buildPromptMessages({
    character,
    chat,
    preset,
    persona,
    modules,
    globalVars,
  });

  // Apply editprocess regex to outgoing messages
  const processedMessages = messages.map((m) => ({
    ...m,
    content: runRegexScripts(m.content, scripts, 'editprocess', { ...cbsCtx, readOnly: true }),
  }));

  const rawReply = await streamChatCompletion({
    providerConfig,
    apiKey,
    preset,
    messages: processedMessages,
    onToken: (_delta, full) => onToken?.(full),
    signal,
  });

  const afterOutputRegex = runRegexScripts(rawReply, scripts, 'editoutput', cbsCtx);

  const outputTrigger = runAllLuaTriggers('output', {
    character,
    chat,
    persona,
    modules,
    globalVars,
    data: afterOutputRegex,
  });
  alerts.push(...outputTrigger.alerts);
  luaErrors.push(...outputTrigger.errors);

  return {
    reply: afterOutputRegex,
    processedUserInput,
    alerts,
    luaErrors,
    stoppedByTrigger: false,
  };
}

export function getActiveMessageText(msg: ChatMessage): string {
  if (msg.swipes && msg.swipes.length > 0) {
    const idx = Math.max(0, Math.min(msg.swipes.length - 1, msg.swipeIndex ?? msg.swipes.length - 1));
    return msg.swipes[idx] ?? msg.data;
  }
  return msg.data;
}
