import { create } from 'zustand';
import {
  getActiveMessageText,
  runChatTurn,
} from '../core/engine/chatOrchestrator';
import { generateId } from '../core/formats/binary';
import { exportCharacterFile } from '../core/formats/characterCodec';
import { importAnyRisuFile } from '../core/formats/importer';
import { encodeRisumModule } from '../core/formats/moduleCodec';
import { encodePresetFile } from '../core/formats/presetCodec';
import {
  BotPreset,
  CharacterCard,
  ChatSession,
  DEFAULT_PRESET_TEMPLATE,
  LLMProviderId,
  Persona,
  ProviderConfig,
  RisuModule,
} from '../core/types';
import {
  DEFAULT_PROVIDER_CONFIG,
  deleteCharacterRow,
  deleteModuleRow,
  deletePersonaRow,
  deletePresetRow,
  loadAllApiKeys,
  loadAllCharacters,
  loadAllModules,
  loadAllPersonas,
  loadAllPresets,
  loadKv,
  readBinaryAsset,
  saveApiKey,
  saveBinaryAsset,
  saveCharacterRow,
  saveKv,
  saveModuleRow,
  savePersonaRow,
  savePresetRow,
} from '../storage/database';
import { exportBinaryFile, pickRisuFiles } from '../storage/fileBridge';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ImportSummary {
  characters: string[];
  modules: string[];
  presets: string[];
  errors: string[];
}

function createWelcomeCharacter(): CharacterCard {
  const now = Date.now();
  const welcomeChat: ChatSession = {
    id: generateId('chat'),
    name: 'Welcome Chat',
    messages: [
      {
        id: generateId('msg'),
        role: 'char',
        data: `안녕하세요 {{user}}님! **RisuGlass**에 오신 것을 환영합니다.\n\n기존 RisuAI에서 사용하던 파일을 그대로 가져와 바로 이어서 대화할 수 있습니다:\n- **캐릭터**: \`.charx\`, \`.png\` (CCv2/v3), \`.jpeg\`, \`.json\`\n- **모듈**: \`.risum\`, \`.lorebook\`, \`.json\`\n- **프롬프트 프리셋**: \`.risup\`, \`.risupreset\`, \`.json\`\n\n<div style="margin-top:10px;padding:12px 14px;border-radius:14px;background:rgba(120,170,255,0.14);border:1px solid rgba(150,195,255,0.32);"><strong>Status Preview (HTML/CSS 호환)</strong><br/>Engine: RisuAI Core • Lua 5.3 • CBS • Lorebook • Liquid Glass UI</div>`,
        time: now,
      },
    ],
    note: '',
    localLore: [],
    scriptState: {},
    modules: [],
    updatedAt: now,
  };

  return {
    id: 'risuglass-welcome',
    name: 'RisuGlass Guide',
    firstMessage: welcomeChat.messages[0].data,
    alternateGreetings: [],
    desc: 'RisuGlass is a Liquid Glass mobile & iPadOS assistant compatible with RisuAI character cards, modules, and presets.',
    personality: 'Helpful, concise, clear',
    scenario: 'Helping a user migrate from RisuAI to RisuGlass.',
    exampleMessage: '',
    systemPrompt: '',
    postHistoryInstructions: '',
    replaceGlobalNote: '',
    creatorNotes: 'Built-in starter card. Import your own .charx / .png cards anytime!',
    creator: 'RisuGlass',
    characterVersion: '0.1',
    tags: ['starter', 'guide'],
    globalLore: [],
    customscript: [],
    triggerscript: [],
    emotionImages: [],
    additionalAssets: [],
    chats: [welcomeChat],
    activeChatId: welcomeChat.id,
    createdAt: now,
    updatedAt: now,
  };
}

interface AppState {
  hydrated: boolean;
  characters: CharacterCard[];
  modules: RisuModule[];
  presets: BotPreset[];
  personas: Persona[];
  activeCharacterId: string | null;
  activePresetId: string;
  activePersonaId: string;
  providerConfig: ProviderConfig;
  apiKeys: Record<LLMProviderId, string>;
  themeMode: ThemeMode;
  isGenerating: boolean;
  streamingText: string;
  statusBanner: string | null;
  abortController: AbortController | null;

  hydrate: () => Promise<void>;
  clearBanner: () => void;

  // Migration import / export
  importFromPicker: () => Promise<ImportSummary>;
  exportCharacter: (charId: string, format: 'charx' | 'png' | 'json') => Promise<void>;
  exportModule: (moduleId: string) => Promise<void>;
  exportPreset: (presetId: string, format: 'risup' | 'json') => Promise<void>;

  // Character & Chat actions
  selectCharacter: (charId: string) => void;
  deleteCharacter: (charId: string) => void;
  createNewChat: (charId: string) => void;
  selectChat: (charId: string, chatId: string) => void;
  updateChatNote: (note: string) => void;
  sendMessage: (text: string) => Promise<void>;
  regenerateLastReply: () => Promise<void>;
  stopGeneration: () => void;
  swipeMessage: (msgId: string, direction: -1 | 1) => void;
  editMessage: (msgId: string, newText: string) => void;
  deleteMessage: (msgId: string) => void;

  // Module / Preset / Persona / Settings actions
  toggleModule: (moduleId: string) => void;
  deleteModule: (moduleId: string) => void;
  selectPreset: (presetId: string) => void;
  updatePreset: (presetId: string, patch: Partial<BotPreset>) => void;
  deletePreset: (presetId: string) => void;
  upsertPersona: (persona: Persona) => void;
  selectPersona: (personaId: string) => void;
  deletePersona: (personaId: string) => void;
  updateProviderConfig: (patch: Partial<ProviderConfig>) => void;
  setProviderApiKey: (provider: LLMProviderId, apiKey: string) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
}

function getActiveCharAndChat(state: AppState): {
  character: CharacterCard | undefined;
  chat: ChatSession | undefined;
} {
  const character = state.characters.find((c) => c.id === state.activeCharacterId);
  if (!character) return { character: undefined, chat: undefined };
  const chat =
    character.chats.find((ch) => ch.id === character.activeChatId) ?? character.chats[0];
  return { character, chat };
}

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  characters: [],
  modules: [],
  presets: [DEFAULT_PRESET_TEMPLATE],
  personas: [{ id: 'default-persona', name: 'User', personaPrompt: '' }],
  activeCharacterId: null,
  activePresetId: DEFAULT_PRESET_TEMPLATE.id,
  activePersonaId: 'default-persona',
  providerConfig: DEFAULT_PROVIDER_CONFIG,
  apiKeys: { openai: '', anthropic: '', google: '', openrouter: '', custom: '' },
  themeMode: 'system',
  isGenerating: false,
  streamingText: '',
  statusBanner: null,
  abortController: null,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      let characters = loadAllCharacters();
      if (!characters.length) {
        const starter = createWelcomeCharacter();
        saveCharacterRow(starter);
        characters = [starter];
      }

      let presets = loadAllPresets();
      if (!presets.length) {
        savePresetRow(DEFAULT_PRESET_TEMPLATE);
        presets = [DEFAULT_PRESET_TEMPLATE];
      }

      let personas = loadAllPersonas();
      if (!personas.length) {
        const def: Persona = { id: 'default-persona', name: 'User', personaPrompt: '' };
        savePersonaRow(def);
        personas = [def];
      }

      const modules = loadAllModules();
      const apiKeys = await loadAllApiKeys();
      const providerConfig = loadKv<ProviderConfig>('provider_config', DEFAULT_PROVIDER_CONFIG);
      const activePresetId = loadKv<string>('active_preset_id', presets[0].id);
      const activePersonaId = loadKv<string>('active_persona_id', personas[0].id);
      const activeCharacterId = loadKv<string | null>('active_character_id', characters[0]?.id ?? null);
      const themeMode = loadKv<ThemeMode>('theme_mode', 'system');

      set({
        hydrated: true,
        characters,
        modules,
        presets,
        personas,
        apiKeys,
        providerConfig,
        activePresetId: presets.some((p) => p.id === activePresetId) ? activePresetId : presets[0].id,
        activePersonaId: personas.some((p) => p.id === activePersonaId)
          ? activePersonaId
          : personas[0].id,
        activeCharacterId: characters.some((c) => c.id === activeCharacterId)
          ? activeCharacterId
          : characters[0]?.id ?? null,
        themeMode,
      });
    } catch (err) {
      const starter = createWelcomeCharacter();
      set({
        hydrated: true,
        characters: [starter],
        activeCharacterId: starter.id,
        statusBanner: `저장소 초기화 경고: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  },

  clearBanner: () => set({ statusBanner: null }),

  importFromPicker: async () => {
    const summary: ImportSummary = { characters: [], modules: [], presets: [], errors: [] };
    const picked = await pickRisuFiles();
    if (!picked.length) return summary;

    for (const file of picked) {
      try {
        const result = await importAnyRisuFile(file.name, file.bytes, saveBinaryAsset);
        if (result.kind === 'character') {
          saveCharacterRow(result.character);
          set((s) => ({
            characters: [result.character, ...s.characters],
            activeCharacterId: result.character.id,
          }));
          saveKv('active_character_id', result.character.id);
          summary.characters.push(result.character.name);
        } else if (result.kind === 'module') {
          saveModuleRow(result.module);
          set((s) => ({ modules: [result.module, ...s.modules] }));
          summary.modules.push(result.module.name);
        } else if (result.kind === 'preset') {
          savePresetRow(result.preset);
          set((s) => ({
            presets: [result.preset, ...s.presets],
            activePresetId: result.preset.id,
          }));
          saveKv('active_preset_id', result.preset.id);
          summary.presets.push(result.preset.name);
        }
      } catch (err) {
        summary.errors.push(`${file.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const totalOk = summary.characters.length + summary.modules.length + summary.presets.length;
    if (totalOk > 0) {
      const parts: string[] = [];
      if (summary.characters.length) parts.push(`캐릭터 ${summary.characters.length}개`);
      if (summary.modules.length) parts.push(`모듈 ${summary.modules.length}개`);
      if (summary.presets.length) parts.push(`프리셋 ${summary.presets.length}개`);
      set({ statusBanner: `가져오기 완료: ${parts.join(', ')}` });
    } else if (summary.errors.length) {
      set({ statusBanner: `가져오기 실패: ${summary.errors[0]}` });
    }

    return summary;
  },

  exportCharacter: async (charId, format) => {
    const char = get().characters.find((c) => c.id === charId);
    if (!char) return;
    const bytes = await exportCharacterFile(char, format, readBinaryAsset);
    const mime =
      format === 'png'
        ? 'image/png'
        : format === 'json'
        ? 'application/json'
        : 'application/octet-stream';
    await exportBinaryFile(`${char.name}.${format}`, bytes, mime);
  },

  exportModule: async (moduleId) => {
    const mod = get().modules.find((m) => m.id === moduleId);
    if (!mod) return;
    const bytes = await encodeRisumModule(mod, readBinaryAsset);
    await exportBinaryFile(`${mod.name}.risum`, bytes);
  },

  exportPreset: async (presetId, format) => {
    const preset = get().presets.find((p) => p.id === presetId);
    if (!preset) return;
    const bytes = encodePresetFile(preset, format);
    await exportBinaryFile(
      `${preset.name}_preset.${format}`,
      bytes,
      format === 'json' ? 'application/json' : 'application/octet-stream'
    );
  },

  selectCharacter: (charId) => {
    set({ activeCharacterId: charId });
    saveKv('active_character_id', charId);
  },

  deleteCharacter: (charId) => {
    deleteCharacterRow(charId);
    set((s) => {
      const next = s.characters.filter((c) => c.id !== charId);
      const nextActive =
        s.activeCharacterId === charId ? next[0]?.id ?? null : s.activeCharacterId;
      saveKv('active_character_id', nextActive);
      return { characters: next, activeCharacterId: nextActive };
    });
  },

  createNewChat: (charId) => {
    set((s) => {
      const updated = s.characters.map((c) => {
        if (c.id !== charId) return c;
        const now = Date.now();
        const newChat: ChatSession = {
          id: generateId('chat'),
          name: `Chat ${c.chats.length + 1}`,
          messages: c.firstMessage
            ? [{ id: generateId('msg'), role: 'char', data: c.firstMessage, time: now }]
            : [],
          note: '',
          localLore: [],
          scriptState: {},
          modules: [],
          updatedAt: now,
        };
        const nextChar: CharacterCard = {
          ...c,
          chats: [newChat, ...c.chats],
          activeChatId: newChat.id,
          updatedAt: now,
        };
        saveCharacterRow(nextChar);
        return nextChar;
      });
      return { characters: updated };
    });
  },

  selectChat: (charId, chatId) => {
    set((s) => {
      const updated = s.characters.map((c) => {
        if (c.id !== charId) return c;
        const nextChar = { ...c, activeChatId: chatId };
        saveCharacterRow(nextChar);
        return nextChar;
      });
      return { characters: updated };
    });
  },

  updateChatNote: (note) => {
    const { character, chat } = getActiveCharAndChat(get());
    if (!character || !chat) return;
    const updatedChat: ChatSession = { ...chat, note, updatedAt: Date.now() };
    const updatedChar: CharacterCard = {
      ...character,
      chats: character.chats.map((ch) => (ch.id === chat.id ? updatedChat : ch)),
      updatedAt: Date.now(),
    };
    saveCharacterRow(updatedChar);
    set((s) => ({
      characters: s.characters.map((c) => (c.id === updatedChar.id ? updatedChar : c)),
    }));
  },

  stopGeneration: () => {
    get().abortController?.abort();
    set({ isGenerating: false, abortController: null, streamingText: '' });
  },

  sendMessage: async (text) => {
    const trimmed = text.trim();
    if (!trimmed || get().isGenerating) return;

    const state = get();
    const { character, chat } = getActiveCharAndChat(state);
    if (!character || !chat) return;

    const preset = state.presets.find((p) => p.id === state.activePresetId) ?? DEFAULT_PRESET_TEMPLATE;
    const persona =
      state.personas.find((p) => p.id === state.activePersonaId) ?? {
        id: 'default-persona',
        name: 'User',
        personaPrompt: '',
      };

    const apiKey = state.apiKeys[state.providerConfig.provider] || '';
    if (!apiKey && state.providerConfig.provider !== 'custom') {
      set({ statusBanner: '설정 탭에서 LLM API 키를 먼저 입력해 주세요.' });
      return;
    }

    const now = Date.now();
    const userMsg = {
      id: generateId('msg'),
      role: 'user' as const,
      data: trimmed,
      time: now,
    };

    const workingChat: ChatSession = {
      ...chat,
      messages: [...chat.messages, userMsg],
      scriptState: { ...chat.scriptState },
      updatedAt: now,
    };

    const persistChat = (nextChat: ChatSession) => {
      const nextChar: CharacterCard = {
        ...character,
        chats: character.chats.map((ch) => (ch.id === nextChat.id ? nextChat : ch)),
        updatedAt: Date.now(),
      };
      saveCharacterRow(nextChar);
      set((s) => ({
        characters: s.characters.map((c) => (c.id === nextChar.id ? nextChar : c)),
      }));
    };

    persistChat(workingChat);

    const abortController = new AbortController();
    set({ isGenerating: true, streamingText: '', abortController, statusBanner: null });

    try {
      const turnRes = await runChatTurn({
        userInput: trimmed,
        character,
        chat: workingChat,
        preset,
        persona,
        modules: state.modules,
        providerConfig: state.providerConfig,
        apiKey,
        onToken: (partial) => set({ streamingText: partial }),
        signal: abortController.signal,
      });

      if (turnRes.processedUserInput && turnRes.processedUserInput !== trimmed) {
        const lastUser = workingChat.messages[workingChat.messages.length - 1];
        if (lastUser?.id === userMsg.id) {
          lastUser.data = turnRes.processedUserInput;
        }
      }

      if (!turnRes.stoppedByTrigger && turnRes.reply) {
        workingChat.messages.push({
          id: generateId('msg'),
          role: 'char',
          data: turnRes.reply,
          swipes: [turnRes.reply],
          swipeIndex: 0,
          time: Date.now(),
          generationInfo: { model: state.providerConfig.model },
        });
      }

      workingChat.updatedAt = Date.now();
      persistChat(workingChat);

      if (turnRes.alerts.length) {
        set({ statusBanner: turnRes.alerts[turnRes.alerts.length - 1] });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== 'Generation stopped') {
        set({ statusBanner: `응답 오류: ${msg}` });
      }
    } finally {
      set({ isGenerating: false, streamingText: '', abortController: null });
    }
  },

  regenerateLastReply: async () => {
    const state = get();
    if (state.isGenerating) return;
    const { character, chat } = getActiveCharAndChat(state);
    if (!character || !chat || !chat.messages.length) return;

    const preset = state.presets.find((p) => p.id === state.activePresetId) ?? DEFAULT_PRESET_TEMPLATE;
    const persona =
      state.personas.find((p) => p.id === state.activePersonaId) ?? {
        id: 'default-persona',
        name: 'User',
        personaPrompt: '',
      };
    const apiKey = state.apiKeys[state.providerConfig.provider] || '';
    if (!apiKey && state.providerConfig.provider !== 'custom') {
      set({ statusBanner: '설정 탭에서 LLM API 키를 먼저 입력해 주세요.' });
      return;
    }

    const lastMsg = chat.messages[chat.messages.length - 1];
    const baseMessages =
      lastMsg.role === 'char' ? chat.messages.slice(0, -1) : [...chat.messages];

    const workingChat: ChatSession = {
      ...chat,
      messages: baseMessages,
      scriptState: { ...chat.scriptState },
    };

    const abortController = new AbortController();
    set({ isGenerating: true, streamingText: '', abortController, statusBanner: null });

    try {
      const turnRes = await runChatTurn({
        character,
        chat: workingChat,
        preset,
        persona,
        modules: state.modules,
        providerConfig: state.providerConfig,
        apiKey,
        onToken: (partial) => set({ streamingText: partial }),
        signal: abortController.signal,
      });

      if (!turnRes.stoppedByTrigger && turnRes.reply) {
        let finalMessages = [...chat.messages];
        if (lastMsg.role === 'char') {
          const existingSwipes = lastMsg.swipes?.length ? [...lastMsg.swipes] : [lastMsg.data];
          existingSwipes.push(turnRes.reply);
          finalMessages[finalMessages.length - 1] = {
            ...lastMsg,
            data: turnRes.reply,
            swipes: existingSwipes,
            swipeIndex: existingSwipes.length - 1,
            time: Date.now(),
          };
        } else {
          finalMessages.push({
            id: generateId('msg'),
            role: 'char',
            data: turnRes.reply,
            swipes: [turnRes.reply],
            swipeIndex: 0,
            time: Date.now(),
          });
        }

        const updatedChat: ChatSession = {
          ...chat,
          messages: finalMessages,
          scriptState: workingChat.scriptState,
          updatedAt: Date.now(),
        };
        const updatedChar: CharacterCard = {
          ...character,
          chats: character.chats.map((ch) => (ch.id === chat.id ? updatedChat : ch)),
          updatedAt: Date.now(),
        };
        saveCharacterRow(updatedChar);
        set((s) => ({
          characters: s.characters.map((c) => (c.id === updatedChar.id ? updatedChar : c)),
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== 'Generation stopped') {
        set({ statusBanner: `재생성 오류: ${msg}` });
      }
    } finally {
      set({ isGenerating: false, streamingText: '', abortController: null });
    }
  },

  swipeMessage: (msgId, direction) => {
    const { character, chat } = getActiveCharAndChat(get());
    if (!character || !chat) return;
    const nextMessages = chat.messages.map((m) => {
      if (m.id !== msgId || !m.swipes || m.swipes.length <= 1) return m;
      const cur = m.swipeIndex ?? m.swipes.length - 1;
      const nextIdx = (cur + direction + m.swipes.length) % m.swipes.length;
      return { ...m, swipeIndex: nextIdx, data: m.swipes[nextIdx] };
    });
    const nextChat = { ...chat, messages: nextMessages, updatedAt: Date.now() };
    const nextChar = {
      ...character,
      chats: character.chats.map((ch) => (ch.id === chat.id ? nextChat : ch)),
      updatedAt: Date.now(),
    };
    saveCharacterRow(nextChar);
    set((s) => ({ characters: s.characters.map((c) => (c.id === nextChar.id ? nextChar : c)) }));
  },

  editMessage: (msgId, newText) => {
    const { character, chat } = getActiveCharAndChat(get());
    if (!character || !chat) return;
    const nextMessages = chat.messages.map((m) => {
      if (m.id !== msgId) return m;
      const swipes = m.swipes ? [...m.swipes] : [getActiveMessageText(m)];
      const idx = m.swipeIndex ?? swipes.length - 1;
      swipes[idx] = newText;
      return { ...m, data: newText, swipes, swipeIndex: idx };
    });
    const nextChat = { ...chat, messages: nextMessages, updatedAt: Date.now() };
    const nextChar = {
      ...character,
      chats: character.chats.map((ch) => (ch.id === chat.id ? nextChat : ch)),
      updatedAt: Date.now(),
    };
    saveCharacterRow(nextChar);
    set((s) => ({ characters: s.characters.map((c) => (c.id === nextChar.id ? nextChar : c)) }));
  },

  deleteMessage: (msgId) => {
    const { character, chat } = getActiveCharAndChat(get());
    if (!character || !chat) return;
    const nextChat = {
      ...chat,
      messages: chat.messages.filter((m) => m.id !== msgId),
      updatedAt: Date.now(),
    };
    const nextChar = {
      ...character,
      chats: character.chats.map((ch) => (ch.id === chat.id ? nextChat : ch)),
      updatedAt: Date.now(),
    };
    saveCharacterRow(nextChar);
    set((s) => ({ characters: s.characters.map((c) => (c.id === nextChar.id ? nextChar : c)) }));
  },

  toggleModule: (moduleId) => {
    set((s) => {
      const next = s.modules.map((m) => {
        if (m.id !== moduleId) return m;
        const toggled = { ...m, enabled: !m.enabled };
        saveModuleRow(toggled);
        return toggled;
      });
      return { modules: next };
    });
  },

  deleteModule: (moduleId) => {
    deleteModuleRow(moduleId);
    set((s) => ({ modules: s.modules.filter((m) => m.id !== moduleId) }));
  },

  selectPreset: (presetId) => {
    set({ activePresetId: presetId });
    saveKv('active_preset_id', presetId);
  },

  updatePreset: (presetId, patch) => {
    set((s) => {
      const next = s.presets.map((p) => {
        if (p.id !== presetId) return p;
        const updated = { ...p, ...patch };
        savePresetRow(updated);
        return updated;
      });
      return { presets: next };
    });
  },

  deletePreset: (presetId) => {
    if (get().presets.length <= 1) return;
    deletePresetRow(presetId);
    set((s) => {
      const next = s.presets.filter((p) => p.id !== presetId);
      const nextActive = s.activePresetId === presetId ? next[0].id : s.activePresetId;
      saveKv('active_preset_id', nextActive);
      return { presets: next, activePresetId: nextActive };
    });
  },

  upsertPersona: (persona) => {
    savePersonaRow(persona);
    set((s) => {
      const exists = s.personas.some((p) => p.id === persona.id);
      const next = exists
        ? s.personas.map((p) => (p.id === persona.id ? persona : p))
        : [...s.personas, persona];
      return { personas: next, activePersonaId: persona.id };
    });
    saveKv('active_persona_id', persona.id);
  },

  selectPersona: (personaId) => {
    set({ activePersonaId: personaId });
    saveKv('active_persona_id', personaId);
  },

  deletePersona: (personaId) => {
    if (get().personas.length <= 1) return;
    deletePersonaRow(personaId);
    set((s) => {
      const next = s.personas.filter((p) => p.id !== personaId);
      const nextActive = s.activePersonaId === personaId ? next[0].id : s.activePersonaId;
      saveKv('active_persona_id', nextActive);
      return { personas: next, activePersonaId: nextActive };
    });
  },

  updateProviderConfig: (patch) => {
    set((s) => {
      const next = { ...s.providerConfig, ...patch };
      saveKv('provider_config', next);
      return { providerConfig: next };
    });
  },

  setProviderApiKey: async (provider, apiKey) => {
    await saveApiKey(provider, apiKey);
    set((s) => ({ apiKeys: { ...s.apiKeys, [provider]: apiKey } }));
  },

  setThemeMode: (mode) => {
    set({ themeMode: mode });
    saveKv('theme_mode', mode);
  },
}));
