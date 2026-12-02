import {
  BotPreset,
  CharacterCard,
  ChatSession,
  LLMChatMessage,
  LoreBookEntry,
  Persona,
  PromptItem,
  PromptRole,
  RisuModule,
} from '../types';
import { CbsContext, parseCbs } from './cbs';
import { activateLorebooks } from './lorebook';

export interface BuildPromptInput {
  character: CharacterCard;
  chat: ChatSession;
  preset: BotPreset;
  persona: Persona;
  modules: RisuModule[];
  globalVars?: Record<string, string>;
}

export interface BuiltPromptResult {
  messages: LLMChatMessage[];
  activatedLore: LoreBookEntry[];
}

function toLlmRole(role: PromptRole | 'char' | undefined): 'system' | 'user' | 'assistant' {
  if (role === 'user') return 'user';
  if (role === 'bot' || role === 'char') return 'assistant';
  return 'system';
}

function parseChatML(text: string): LLMChatMessage[] {
  const out: LLMChatMessage[] = [];
  const re = /<\|im_start\|>(system|user|assistant|bot|char)\s*\n?([\s\S]*?)(?:<\|im_end\|>|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const role = toLlmRole(match[1].toLowerCase() as PromptRole);
    const content = match[2].trim();
    if (content) {
      out.push({ role, content });
    }
  }
  if (!out.length && text.trim()) {
    out.push({ role: 'system', content: text.trim() });
  }
  return out;
}

function formatInner(innerFormat: string | undefined, slotContent: string, ctx: CbsContext): string {
  if (!slotContent.trim()) return '';
  if (!innerFormat || !innerFormat.trim()) return slotContent;
  return parseCbs(innerFormat, { ...ctx, slotValue: slotContent });
}

function buildDescriptionBlock(character: CharacterCard): string {
  const parts: string[] = [];
  if (character.desc?.trim()) parts.push(character.desc.trim());
  if (character.personality?.trim()) parts.push(`Personality:\n${character.personality.trim()}`);
  if (character.scenario?.trim()) parts.push(`Scenario:\n${character.scenario.trim()}`);
  if (character.exampleMessage?.trim()) {
    parts.push(`Example Dialogue:\n${character.exampleMessage.trim()}`);
  }
  return parts.join('\n\n');
}

function sliceChatRange(
  total: number,
  rangeStart: number,
  rangeEnd: number | 'end'
): [number, number] {
  const start = rangeStart < 0 ? Math.max(0, total + rangeStart) : Math.min(total, rangeStart);
  const end =
    rangeEnd === 'end'
      ? total
      : rangeEnd < 0
      ? Math.max(0, total + rangeEnd)
      : Math.min(total, rangeEnd);
  return [start, Math.max(start, end)];
}

/**
 * Builds the final ordered OpenAI/Anthropic/Gemini-ready message list using
 * the preset's `promptTemplate` (with fallback to `formatingOrder`), active lorebooks,
 * CBS macro evaluation, persona, author note, and assistant prefill.
 */
export function buildPromptMessages(input: BuildPromptInput): BuiltPromptResult {
  const { character, chat, preset, persona, modules, globalVars } = input;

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

  // Gather lorebooks from character, chat local lore, and enabled modules
  const allLore: LoreBookEntry[] = [
    ...character.globalLore,
    ...chat.localLore,
    ...modules.filter((m) => m.enabled).flatMap((m) => m.lorebook ?? []),
  ];

  const activatedLore = activateLorebooks(allLore, chat.messages, {
    scanDepth: character.loreSettings?.scanDepth ?? 8,
    recursiveScanning: character.loreSettings?.recursiveScanning ?? true,
    cbsCtx,
  });

  const loreText = activatedLore.map((e) => e.content).filter(Boolean).join('\n\n');
  const descText = parseCbs(buildDescriptionBlock(character), cbsCtx);
  const personaText = parseCbs(persona.personaPrompt || '', cbsCtx);
  const mainPromptText = parseCbs(
    character.systemPrompt?.trim() ? character.systemPrompt : preset.mainPrompt,
    cbsCtx
  );
  const globalNoteText = parseCbs(
    character.replaceGlobalNote?.trim() ? character.replaceGlobalNote : preset.globalNote,
    cbsCtx
  );
  const postHistoryText = parseCbs(character.postHistoryInstructions || '', cbsCtx);

  const template: PromptItem[] =
    preset.promptTemplate && preset.promptTemplate.length > 0
      ? preset.promptTemplate
      : [
          { type: 'plain', type2: 'main', role: 'system', text: '{{slot}}' },
          { type: 'description', role2: 'system' },
          { type: 'persona', role2: 'system' },
          { type: 'lorebook', role2: 'system' },
          { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
          { type: 'authornote', role2: 'system' },
          { type: 'jailbreak', type2: 'normal', role: 'system', text: preset.jailbreak },
          { type: 'plain', type2: 'globalNote', role: 'system', text: '{{slot}}' },
          { type: 'postEverything', role2: 'system' },
        ];

  const messages: LLMChatMessage[] = [];
  const pushMsg = (role: 'system' | 'user' | 'assistant', content: string, name?: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    messages.push(name ? { role, content: trimmed, name } : { role, content: trimmed });
  };

  for (const item of template) {
    switch (item.type) {
      case 'plain':
      case 'jailbreak':
      case 'cot': {
        let slot = '';
        if (item.type2 === 'main') slot = mainPromptText;
        else if (item.type2 === 'globalNote') slot = globalNoteText;
        else if (item.type === 'jailbreak') slot = parseCbs(preset.jailbreak || '', cbsCtx);

        const raw = item.text || (slot ? '{{slot}}' : '');
        const resolved = parseCbs(raw, { ...cbsCtx, slotValue: slot });
        pushMsg(toLlmRole(item.role), resolved);
        break;
      }

      case 'chatML': {
        const resolved = parseCbs(item.text, cbsCtx);
        for (const m of parseChatML(resolved)) {
          pushMsg(m.role, m.content);
        }
        break;
      }

      case 'description': {
        const text = formatInner(item.innerFormat, descText, cbsCtx);
        pushMsg(toLlmRole(item.role2), text);
        break;
      }

      case 'persona': {
        const text = formatInner(item.innerFormat, personaText, cbsCtx);
        pushMsg(toLlmRole(item.role2), text);
        break;
      }

      case 'lorebook': {
        const text = formatInner(item.innerFormat, loreText, cbsCtx);
        pushMsg(toLlmRole(item.role2), text);
        break;
      }

      case 'authornote': {
        const rawNote = chat.note?.trim() || item.defaultText || '';
        const evaluated = parseCbs(rawNote, cbsCtx);
        const text = formatInner(item.innerFormat, evaluated, cbsCtx);
        pushMsg(toLlmRole(item.role2), text);
        break;
      }

      case 'postEverything': {
        const text = formatInner(item.innerFormat, postHistoryText, cbsCtx);
        pushMsg(toLlmRole(item.role2), text);
        break;
      }

      case 'chat': {
        const [start, end] = sliceChatRange(chat.messages.length, item.rangeStart, item.rangeEnd);
        const sliced = chat.messages.slice(start, end);
        for (const msg of sliced) {
          const role =
            preset.promptSettings?.sendChatAsSystem && !item.chatAsOriginalOnSystem
              ? 'system'
              : toLlmRole(msg.role);
          const content = parseCbs(msg.data, cbsCtx);
          const speaker = preset.promptSettings?.sendName
            ? msg.role === 'user'
              ? persona.name
              : character.name
            : undefined;
          pushMsg(role, speaker ? `${speaker}: ${content}` : content);
        }
        break;
      }

      case 'memory':
      case 'cache':
        break;
    }
  }

  // Optional Assistant Prefill
  const prefill = preset.promptSettings?.assistantPrefill?.trim();
  if (prefill) {
    pushMsg('assistant', parseCbs(prefill, cbsCtx));
  }

  return { messages, activatedLore };
}
