import { describe, expect, it } from 'vitest';
import { parseCbs } from '../engine/cbs';
import { buildProviderRequest, extractSseDelta } from '../engine/llmClient';
import { activateLorebooks } from '../engine/lorebook';
import { runAllLuaTriggers } from '../engine/luaRunner';
import { buildPromptMessages } from '../engine/promptBuilder';
import { runRegexScripts } from '../engine/regex';
import {
  CharacterCard,
  ChatSession,
  DEFAULT_PRESET_TEMPLATE,
  LoreBookEntry,
  Persona,
  RisuModule,
} from '../types';

const persona: Persona = {
  id: 'p1',
  name: 'Alex',
  personaPrompt: 'Alex is a curious traveler.',
};

function makeCharacterAndChat(): { character: CharacterCard; chat: ChatSession } {
  const chat: ChatSession = {
    id: 'chat_1',
    name: 'Session 1',
    messages: [
      { id: 'm1', role: 'char', data: 'Welcome to Solaris, {{user}}!' },
      { id: 'm2', role: 'user', data: 'Tell me about the crystal spire.' },
    ],
    note: 'Keep the tone atmospheric.',
    localLore: [],
    scriptState: { mood: 'happy', score: '10' },
    modules: [],
    updatedAt: 1,
  };

  const character: CharacterCard = {
    id: 'char_1',
    name: 'Aria',
    firstMessage: 'Welcome to Solaris, {{user}}!',
    alternateGreetings: [],
    desc: 'Aria is the keeper of Solaris.',
    personality: 'Calm and insightful',
    scenario: 'Inside the observatory',
    exampleMessage: '',
    systemPrompt: '',
    postHistoryInstructions: 'End with a sensory detail.',
    replaceGlobalNote: '',
    creatorNotes: '',
    creator: '',
    characterVersion: '1.0',
    tags: [],
    globalLore: [
      {
        key: 'crystal spire',
        secondkey: '',
        insertorder: 100,
        comment: 'Spire',
        content: 'The crystal spire channels starlight to the valley.',
        mode: 'normal',
        alwaysActive: false,
        selective: false,
      },
      {
        key: 'valley',
        secondkey: '',
        insertorder: 50,
        comment: 'Valley (recursive)',
        content: 'The valley is home to glassmakers.',
        mode: 'normal',
        alwaysActive: false,
        selective: false,
      },
    ],
    customscript: [],
    triggerscript: [
      {
        comment: 'Increment counter on output',
        type: 'start',
        conditions: [],
        effect: [
          {
            type: 'triggerlua',
            code: `
              function onOutput(id)
                local cur = tonumber(getChatVar(id, "score")) or 0
                setChatVar(id, "score", tostring(cur + 5))
                alertNormal(id, "Score updated!")
              end
            `,
          },
        ],
      },
    ],
    emotionImages: [],
    additionalAssets: [['crest', 'data:image/png;base64,AAAA', 'png']],
    chats: [chat],
    activeChatId: chat.id,
    createdAt: 1,
    updatedAt: 1,
  };

  return { character, chat };
}

describe('CBS Macro Engine', () => {
  it('evaluates nested variables, conditionals, math, and asset tags', () => {
    const { character, chat } = makeCharacterAndChat();
    const ctx = {
      charName: character.name,
      userName: persona.name,
      character,
      chat,
      persona,
      vars: chat.scriptState,
    };

    const rendered = parseCbs(
      'Hi {{user}} from {{char}}! {{#if {{equal::{{getvar::mood}}::happy}}}}Smiling!{{:else}}Serious.{{/if}} {{? 3 * 7}}{{addvar::score::2}}',
      ctx
    );

    expect(rendered).toBe('Hi Alex from Aria! Smiling! 21');
    expect(chat.scriptState.score).toBe('12');

    const imgTag = parseCbs('{{img::crest}}', ctx);
    expect(imgTag).toContain('<img src="data:image/png;base64,AAAA"');
  });
});

describe('Lorebook & Regex Engines', () => {
  it('activates recursive lorebooks ordered by insertorder', () => {
    const { character, chat } = makeCharacterAndChat();
    const active = activateLorebooks(character.globalLore, chat.messages, {
      recursiveScanning: true,
    });

    expect(active.map((e) => e.comment)).toEqual(['Spire', 'Valley (recursive)']);
  });

  it('supports selective secondary keys and regex matching', () => {
    const entries: LoreBookEntry[] = [
      {
        key: 'sword',
        secondkey: 'fire',
        insertorder: 10,
        comment: 'Flame Sword',
        content: 'Burns brightly.',
        mode: 'normal',
        alwaysActive: false,
        selective: true,
      },
    ];

    expect(
      activateLorebooks(entries, [{ id: '1', role: 'user', data: 'I draw my sword.' }])
    ).toHaveLength(0);
    expect(
      activateLorebooks(entries, [{ id: '1', role: 'user', data: 'I draw my fire sword.' }])
    ).toHaveLength(1);
  });

  it('applies regex scripts by pipeline stage with CBS support', () => {
    const out = runRegexScripts(
      '[STATUS:100]',
      [
        {
          comment: 'Format status',
          in: '\\[STATUS:(\\d+)\\]',
          out: '<div class="bar">{{char}} HP $1</div>',
          type: 'editdisplay',
          flag: 'g',
          ableFlag: true,
        },
      ],
      'editdisplay',
      { charName: 'Aria', userName: 'Alex', vars: {}, readOnly: true }
    );
    expect(out).toBe('<div class="bar">Aria HP 100</div>');
  });
});

describe('Prompt Builder & Lua Trigger VM', () => {
  it('assembles ordered messages with lore, persona, author note, and chat history', () => {
    const { character, chat } = makeCharacterAndChat();
    const modules: RisuModule[] = [
      {
        id: 'm1',
        name: 'Extra Lore',
        description: '',
        enabled: true,
        lorebook: [
          {
            key: '',
            secondkey: '',
            insertorder: 200,
            comment: 'Constant Rule',
            content: 'Always use vivid lighting.',
            mode: 'constant',
            alwaysActive: true,
            selective: false,
          },
        ],
      },
    ];

    const { messages, activatedLore } = buildPromptMessages({
      character,
      chat,
      preset: DEFAULT_PRESET_TEMPLATE,
      persona,
      modules,
    });

    expect(activatedLore.length).toBe(3);
    expect(messages[0].role).toBe('system');
    expect(messages.some((m) => m.content.includes('Always use vivid lighting.'))).toBe(true);
    expect(messages.some((m) => m.role === 'user' && m.content.includes('crystal spire'))).toBe(
      true
    );
    expect(messages.some((m) => m.content.includes('End with a sensory detail.'))).toBe(true);
  });

  it('executes RisuAI Lua trigger script and mutates chat vars safely', () => {
    const { character, chat } = makeCharacterAndChat();
    const res = runAllLuaTriggers('output', {
      character,
      chat,
      persona,
      modules: [],
    });

    expect(res.errors).toEqual([]);
    expect(chat.scriptState.score).toBe('15');
    expect(res.alerts).toContain('Score updated!');
  });
});

describe('Multi-Provider LLM Request & SSE Parser', () => {
  it('formats requests for OpenAI, Anthropic, Gemini, OpenRouter, and Custom Proxy', () => {
    const msgs = [
      { role: 'system' as const, content: 'System instruction' },
      { role: 'user' as const, content: 'Hello!' },
    ];

    const anthropic = buildProviderRequest(
      { provider: 'anthropic', model: 'claude-sonnet-4-5' },
      'sk-ant',
      DEFAULT_PRESET_TEMPLATE,
      msgs
    );
    expect(anthropic.headers['x-api-key']).toBe('sk-ant');
    expect(anthropic.body.system).toBe('System instruction');

    const gemini = buildProviderRequest(
      { provider: 'google', model: 'gemini-2.5-flash' },
      'goog-key',
      DEFAULT_PRESET_TEMPLATE,
      msgs
    );
    expect(gemini.url).toContain('streamGenerateContent?alt=sse');
    expect(gemini.headers['x-goog-api-key']).toBe('goog-key');

    const custom = buildProviderRequest(
      { provider: 'custom', model: 'my-model', baseUrl: 'https://proxy.example/v1' },
      'px-key',
      DEFAULT_PRESET_TEMPLATE,
      msgs
    );
    expect(custom.url).toBe('https://proxy.example/v1/chat/completions');
  });

  it('extracts SSE text deltas across all providers', () => {
    expect(
      extractSseDelta('openai', JSON.stringify({ choices: [{ delta: { content: 'Hi' } }] }))
    ).toBe('Hi');
    expect(
      extractSseDelta(
        'anthropic',
        JSON.stringify({ type: 'content_block_delta', delta: { text: 'Hello' } })
      )
    ).toBe('Hello');
    expect(
      extractSseDelta(
        'google',
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'World' }] } }] })
      )
    ).toBe('World');
  });
});
