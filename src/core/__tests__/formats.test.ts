import { describe, expect, it } from 'vitest';
import { decodeRPack, encodeRPack } from '../crypto/rpack';
import { decryptRisuBuffer, encryptRisuBuffer } from '../crypto/risuCrypto';
import {
  base64Decode,
  base64Encode,
  concatBytes,
  utf8Decode,
  utf8Encode,
} from '../formats/binary';
import { exportCharacterFile, importCharacterFile } from '../formats/characterCodec';
import { importAnyRisuFile } from '../formats/importer';
import { decodeRisumModule, encodeRisumModule, parseModuleFromJson } from '../formats/moduleCodec';
import { readPngTextChunks, writePngTextChunks } from '../formats/pngChunk';
import { decodePresetFile, encodePresetFile } from '../formats/presetCodec';
import { CharacterCard, DEFAULT_PRESET_TEMPLATE, RisuModule } from '../types';

// Minimal valid 1x1 transparent PNG
const SAMPLE_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SAMPLE_PNG = base64Decode(SAMPLE_PNG_B64);

describe('RisuAI Binary & Crypto Codecs', () => {
  it('RPack encodes and decodes all 256 byte values bijectively', () => {
    const allBytes = new Uint8Array(256);
    for (let i = 0; i < 256; i++) allBytes[i] = i;

    const encoded = encodeRPack(allBytes);
    expect(encoded).not.toEqual(allBytes);

    const decoded = decodeRPack(encoded);
    expect(decoded).toEqual(allBytes);
  });

  it('AES-256-GCM RisuAI buffer encryption round-trips cleanly', () => {
    const plaintext = utf8Encode('RisuAI preset secret payload 한글 테스트');
    const ciphertext = encryptRisuBuffer(plaintext, 'risupreset');
    expect(ciphertext).not.toEqual(plaintext);
    const decrypted = decryptRisuBuffer(ciphertext, 'risupreset');
    expect(utf8Decode(decrypted)).toBe('RisuAI preset secret payload 한글 테스트');
  });

  it('PNG tEXt chunk writer and reader preserve image and strip card chunks on trim', () => {
    const payload = base64Encode(utf8Encode(JSON.stringify({ spec: 'chara_card_v3' })));
    const written = writePngTextChunks(SAMPLE_PNG, { ccv3: payload, chara: payload });

    const { chunks, trimmedPng } = readPngTextChunks(written, { checkCrc: true });
    expect(chunks.ccv3).toBe(payload);
    expect(chunks.chara).toBe(payload);
    expect(trimmedPng.length).toBeLessThan(written.length);

    const afterTrim = readPngTextChunks(trimmedPng, { checkCrc: true });
    expect(afterTrim.chunks.ccv3).toBeUndefined();
  });
});

describe('RisuAI .risum Module Codec', () => {
  it('round-trips .risum binary module with lorebook, regex, triggers, and assets', async () => {
    const sampleAsset = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const original: RisuModule = {
      id: 'mod_1',
      name: 'Status Window Module',
      description: 'Adds status panel & lore',
      lorebook: [
        {
          key: 'status, stats',
          secondkey: '',
          insertorder: 100,
          comment: 'Status Lore',
          content: 'Always track HP and MP.',
          mode: 'normal',
          alwaysActive: true,
          selective: false,
        },
      ],
      regex: [
        {
          comment: 'Format HP badge',
          in: '\\[HP:(\\d+)\\]',
          out: '<span class="hp">$1</span>',
          type: 'editdisplay',
          flag: 'g',
          ableFlag: true,
        },
      ],
      trigger: [
        {
          comment: 'Lua counter',
          type: 'start',
          conditions: [],
          effect: [{ type: 'triggerlua', code: 'function onOutput(id) end' }],
        },
      ],
      backgroundEmbedding: '<style>.hp{color:#ff5577;}</style>',
      assets: [['hp_icon', 'asset://hp', 'png']],
      enabled: true,
    };

    const encoded = await encodeRisumModule(original, async (ref) =>
      ref === 'asset://hp' ? sampleAsset : null
    );
    expect(encoded[0]).toBe(111);
    expect(encoded[1]).toBe(0);

    const savedAssets: Uint8Array[] = [];
    const decoded = await decodeRisumModule(encoded, (asset) => {
      savedAssets.push(asset.data);
      return `saved://${asset.name}`;
    });

    expect(decoded.name).toBe('Status Window Module');
    expect(decoded.lorebook).toHaveLength(1);
    expect(decoded.regex).toHaveLength(1);
    expect(decoded.trigger).toHaveLength(1);
    expect(decoded.backgroundEmbedding).toContain('.hp');
    expect(decoded.assets?.[0][1]).toBe('saved://hp_icon');
    expect(savedAssets[0]).toEqual(sampleAsset);
  });

  it('imports SillyTavern World Info JSON into a RisuModule', () => {
    const stWorldInfo = JSON.stringify({
      name: 'Fantasy Realm',
      entries: {
        '0': {
          key: ['dragon', 'wyrm'],
          content: 'Ancient scaled beasts.',
          constant: false,
          order: 90,
        },
      },
    });
    const mod = parseModuleFromJson(stWorldInfo);
    expect(mod.name).toBe('Fantasy Realm');
    expect(mod.lorebook?.[0].key).toBe('dragon, wyrm');
    expect(mod.lorebook?.[0].insertorder).toBe(90);
  });
});

describe('RisuAI .risup / .risupreset / JSON Preset Codec', () => {
  it('round-trips .risup binary preset and strips private API keys', () => {
    const preset = {
      ...DEFAULT_PRESET_TEMPLATE,
      name: 'Glass RP Preset',
      temperature: 92,
      maxResponse: 2048,
      openAIKey: 'sk-should-be-stripped',
      mainPrompt: 'Custom system prompt for {{char}}.',
    };

    const risupBytes = encodePresetFile(preset, 'risup');
    const decoded = decodePresetFile('Glass_RP.risup', risupBytes);

    expect(decoded.name).toBe('Glass RP Preset');
    expect(decoded.temperature).toBe(92);
    expect(decoded.maxResponse).toBe(2048);
    expect(decoded.mainPrompt).toBe('Custom system prompt for {{char}}.');
    expect(decoded.openAIKey).toBe('');
  });

  it('imports SillyTavern JSON chat completion preset', () => {
    const stPreset = utf8Encode(
      JSON.stringify({
        name: 'ST Classic',
        temperature: 0.85,
        prompts: [
          { identifier: 'main', name: 'Main', role: 'system', content: 'Be creative.' },
          { identifier: 'jailbreak', name: 'JB', role: 'system', content: 'Stay immersive.' },
        ],
        prompt_order: [
          {
            order: [
              { identifier: 'main', enabled: true },
              { identifier: 'charDescription', enabled: true },
              { identifier: 'chatHistory', enabled: true },
              { identifier: 'jailbreak', enabled: true },
            ],
          },
        ],
      })
    );

    const preset = decodePresetFile('st.json', stPreset);
    expect(preset.name).toBe('ST Classic');
    expect(preset.temperature).toBe(85);
    expect(preset.promptTemplate?.length).toBe(4);
    expect(preset.promptTemplate?.[0].type).toBe('plain');
  });
});

describe('RisuAI Character Card Codecs (.charx, JPEG-CharX, .png, .json)', () => {
  const sampleChar: CharacterCard = {
    id: 'char_1',
    name: 'Luna',
    image: `data:image/png;base64,${SAMPLE_PNG_B64}`,
    firstMessage: 'Hello {{user}}, welcome to the glass observatory!',
    alternateGreetings: ['Good evening, {{user}}.'],
    desc: 'Luna is an astronomer living in a crystal tower.',
    personality: 'Warm, curious',
    scenario: 'Stargazing night',
    exampleMessage: '',
    systemPrompt: '',
    postHistoryInstructions: 'Keep responses vivid.',
    replaceGlobalNote: '',
    creatorNotes: 'Test card',
    creator: 'RisuGlass',
    characterVersion: '3.0',
    tags: ['sci-fi', 'liquid-glass'],
    globalLore: [
      {
        key: 'telescope',
        secondkey: '',
        insertorder: 100,
        comment: 'Telescope',
        content: 'A brass refractor built in 2099.',
        mode: 'normal',
        alwaysActive: false,
        selective: false,
      },
    ],
    customscript: [
      {
        comment: 'Highlight stars',
        in: '\\*star\\*',
        out: '✨',
        type: 'editdisplay',
        flag: 'g',
        ableFlag: true,
      },
    ],
    triggerscript: [
      {
        comment: 'Track turns',
        type: 'start',
        conditions: [],
        effect: [{ type: 'triggerlua', code: 'function onOutput(id) setChatVar(id, "seen", "1") end' }],
      },
    ],
    emotionImages: [['smile', `data:image/png;base64,${SAMPLE_PNG_B64}`]],
    additionalAssets: [['bg', `data:image/png;base64,${SAMPLE_PNG_B64}`, 'png']],
    backgroundHTML: '<style>.luna{opacity:0.95;}</style>',
    chats: [],
    createdAt: 1,
    updatedAt: 1,
  };

  it('round-trips .charx archive including embedded module.risum and assets', async () => {
    const charxBytes = await exportCharacterFile(sampleChar, 'charx');
    const imported = await importCharacterFile('luna.charx', charxBytes);

    expect(imported.name).toBe('Luna');
    expect(imported.firstMessage).toContain('glass observatory');
    expect(imported.globalLore).toHaveLength(1);
    expect(imported.customscript).toHaveLength(1);
    expect(imported.triggerscript).toHaveLength(1);
    expect(imported.emotionImages).toHaveLength(1);
    expect(imported.additionalAssets).toHaveLength(1);
    expect(imported.image).toMatch(/^data:image\/png;base64,/);
  });

  it('imports CharX-embedded JPEG files', async () => {
    const fakeJpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const charxBytes = await exportCharacterFile(sampleChar, 'charx');
    const hybridJpeg = concatBytes([fakeJpegHeader, charxBytes]);

    const detected = await importAnyRisuFile('luna_embedded.jpeg', hybridJpeg);
    expect(detected.kind).toBe('character');
    if (detected.kind === 'character') {
      expect(detected.character.name).toBe('Luna');
      expect(detected.character.globalLore[0].key).toBe('telescope');
    }
  });

  it('round-trips PNG CCv3 character card', async () => {
    const pngBytes = await exportCharacterFile(sampleChar, 'png');
    const detected = await importAnyRisuFile('luna.png', pngBytes);
    expect(detected.kind).toBe('character');
    if (detected.kind === 'character') {
      expect(detected.character.name).toBe('Luna');
      expect(detected.character.alternateGreetings).toEqual(['Good evening, {{user}}.']);
      expect(detected.character.backgroundHTML).toContain('.luna');
    }
  });
});
