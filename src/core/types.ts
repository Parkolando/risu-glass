export type PromptRole = 'user' | 'bot' | 'system';

export interface RegexScript {
  comment: string;
  in: string;
  out: string;
  type: 'editinput' | 'editoutput' | 'editprocess' | 'editdisplay' | 'edittrans' | 'disabled' | string;
  flag?: string;
  ableFlag?: boolean;
}

export interface LoreBookEntry {
  key: string;
  secondkey: string;
  insertorder: number;
  comment: string;
  content: string;
  mode: 'multiple' | 'constant' | 'normal' | 'child' | 'folder';
  alwaysActive: boolean;
  selective: boolean;
  extentions?: {
    risu_case_sensitive?: boolean;
    [key: string]: unknown;
  };
  activationPercent?: number;
  useRegex?: boolean;
  bookVersion?: number;
  id?: string;
  folder?: string;
}

export interface TriggerCondition {
  type: 'var' | 'value' | 'chatindex' | 'exists';
  var?: string;
  value: string;
  operator?: '=' | '!=' | '>' | '<' | '>=' | '<=' | 'null' | 'true';
  type2?: 'strict' | 'loose' | 'regex';
  depth?: number;
}

export interface TriggerEffect {
  type: string;
  code?: string;
  var?: string;
  value?: string;
  operator?: string;
  [key: string]: unknown;
}

export interface TriggerScript {
  comment: string;
  type: 'start' | 'manual' | 'output' | 'input' | 'display' | 'request';
  conditions: TriggerCondition[];
  effect: TriggerEffect[];
  lowLevelAccess?: boolean;
}

export interface RisuModule {
  id: string;
  name: string;
  description: string;
  lorebook?: LoreBookEntry[];
  regex?: RegexScript[];
  trigger?: TriggerScript[];
  cjs?: string;
  lowLevelAccess?: boolean;
  hideIcon?: boolean;
  backgroundEmbedding?: string;
  /** [assetName, assetIdOrUri, extension] */
  assets?: [string, string, string][];
  namespace?: string;
  customModuleToggle?: string;
  icon?: string;
  enabled?: boolean;
}

export interface PromptItemPlain {
  type: 'plain' | 'jailbreak' | 'cot';
  type2: 'normal' | 'globalNote' | 'main';
  text: string;
  role: PromptRole;
  name?: string;
}

export interface PromptItemChatML {
  type: 'chatML';
  text: string;
  name?: string;
}

export interface PromptItemTyped {
  type: 'persona' | 'description' | 'lorebook' | 'postEverything' | 'memory';
  innerFormat?: string;
  role2?: PromptRole;
  name?: string;
}

export interface PromptItemAuthorNote {
  type: 'authornote';
  innerFormat?: string;
  defaultText?: string;
  role2?: PromptRole;
  name?: string;
}

export interface PromptItemChat {
  type: 'chat';
  rangeStart: number;
  rangeEnd: number | 'end';
  chatAsOriginalOnSystem?: boolean;
  name?: string;
}

export interface PromptItemCache {
  type: 'cache';
  name: string;
  depth: number;
  role: 'user' | 'assistant' | 'system' | 'all';
}

export type PromptItem =
  | PromptItemPlain
  | PromptItemTyped
  | PromptItemChat
  | PromptItemAuthorNote
  | PromptItemChatML
  | PromptItemCache;

export interface PromptSettings {
  assistantPrefill?: string;
  postEndInnerFormat?: string;
  sendChatAsSystem?: boolean;
  sendName?: boolean;
  utilOverride?: boolean;
  customChainOfThought?: boolean;
  maxThoughtTagDepth?: number;
  trimStartNewChat?: boolean;
}

export type FormatingOrderItem =
  | 'main'
  | 'jailbreak'
  | 'chats'
  | 'lorebook'
  | 'globalNote'
  | 'authorNote'
  | 'lastChat'
  | 'description'
  | 'postEverything'
  | 'personaPrompt';

export interface BotPreset {
  id: string;
  name: string;
  apiType?: string;
  aiModel?: string;
  subModel?: string;
  mainPrompt: string;
  jailbreak: string;
  globalNote: string;
  /** RisuAI stores temperature scaled by 100 (e.g., 80 => 0.80) */
  temperature: number;
  maxContext: number;
  maxResponse: number;
  /** RisuAI scales frequency/presence penalty by 100 (e.g., 70 => 0.70) */
  frequencyPenalty: number;
  PresensePenalty: number;
  top_p?: number;
  top_k?: number;
  min_p?: number;
  repetition_penalty?: number;
  formatingOrder: FormatingOrderItem[];
  promptTemplate?: PromptItem[];
  promptSettings?: PromptSettings;
  regex?: RegexScript[];
  bias?: [string, number][];
  localStopStrings?: string[];
  customPromptTemplateToggle?: string;
  templateDefaultVariables?: string;
  reasonEffort?: number;
  thinkingTokens?: number;
  thinkingType?: 'off' | 'budget' | 'adaptive';
  [key: string]: unknown;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'char' | 'system';
  data: string;
  swipes?: string[];
  swipeIndex?: number;
  saying?: string;
  time?: number;
  generationInfo?: {
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
  };
}

export interface ChatSession {
  id: string;
  name: string;
  messages: ChatMessage[];
  note: string;
  localLore: LoreBookEntry[];
  scriptState: Record<string, string>;
  modules: string[];
  bindedPersona?: string;
  firstMsgIndex?: number;
  updatedAt: number;
}

export interface CharacterCard {
  id: string;
  name: string;
  image?: string;
  firstMessage: string;
  alternateGreetings: string[];
  desc: string;
  personality: string;
  scenario: string;
  exampleMessage: string;
  systemPrompt: string;
  postHistoryInstructions: string;
  replaceGlobalNote: string;
  creatorNotes: string;
  creator: string;
  characterVersion: string;
  tags: string[];
  globalLore: LoreBookEntry[];
  customscript: RegexScript[];
  triggerscript: TriggerScript[];
  emotionImages: [string, string][];
  /** [assetName, assetIdOrUri, extension] */
  additionalAssets: [string, string, string][];
  backgroundHTML?: string;
  defaultVariables?: string;
  lowLevelAccess?: boolean;
  chats: ChatSession[];
  activeChatId?: string;
  loreSettings?: {
    tokenBudget?: number;
    scanDepth?: number;
    fullWordMatching?: boolean;
    recursiveScanning?: boolean;
  };
  createdAt: number;
  updatedAt: number;
}

export interface Persona {
  id: string;
  name: string;
  personaPrompt: string;
  icon?: string;
  note?: string;
}

export type LLMProviderId = 'openai' | 'anthropic' | 'google' | 'openrouter' | 'custom';

export interface ProviderConfig {
  provider: LLMProviderId;
  model: string;
  baseUrl?: string;
  customHeaders?: Record<string, string>;
}

export interface LLMChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  name?: string;
}

export interface AssetPayload {
  name: string;
  ext: string;
  data: Uint8Array;
}

export interface ImportedAssetMap {
  /** logical key (e.g. 'assets/icon.png' or asset name) -> saved asset ID / data URI */
  [key: string]: string;
}

export const DEFAULT_PRESET_TEMPLATE: BotPreset = {
  id: 'default-preset',
  name: 'RisuGlass Default',
  mainPrompt:
    'Write {{char}}\'s next reply in a fictional roleplay chat between {{char}} and {{user}}. Stay completely in character and keep responses vivid, grounded, and responsive to {{user}}.',
  jailbreak: '',
  globalNote: '',
  temperature: 80,
  maxContext: 16000,
  maxResponse: 1024,
  frequencyPenalty: 0,
  PresensePenalty: 0,
  top_p: 1,
  formatingOrder: [
    'main',
    'description',
    'personaPrompt',
    'lorebook',
    'chats',
    'lastChat',
    'jailbreak',
    'authorNote',
    'globalNote',
    'postEverything',
  ],
  promptTemplate: [
    { type: 'plain', type2: 'main', role: 'system', text: '{{slot}}' },
    { type: 'description', role2: 'system' },
    { type: 'persona', role2: 'system' },
    { type: 'lorebook', role2: 'system' },
    { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
    { type: 'authornote', role2: 'system' },
    { type: 'plain', type2: 'globalNote', role: 'system', text: '{{slot}}' },
    { type: 'postEverything', role2: 'system' },
  ],
  promptSettings: {
    assistantPrefill: '',
    sendChatAsSystem: false,
    sendName: false,
  },
};
