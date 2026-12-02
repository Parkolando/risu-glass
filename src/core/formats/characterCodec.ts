import * as fflate from 'fflate';
import {
  CharacterCard,
  ChatSession,
  LoreBookEntry,
  RegexScript,
  RisuModule,
  TriggerScript,
} from '../types';
import {
  base64Decode,
  base64Encode,
  generateId,
  toDataUri,
  utf8Decode,
  utf8Encode,
} from './binary';
import { AssetReader, AssetSaver, decodeRisumModule, encodeRisumModule } from './moduleCodec';
import { isPng, readPngTextChunks, writePngTextChunks } from './pngChunk';

const defaultAssetSaver: AssetSaver = (asset) => toDataUri(asset.data, asset.ext);

/**
 * Finds the start of a ZIP local file header (`PK\x03\x04`) inside a buffer.
 * Supports `.charx` directly (offset 0) as well as CharX-embedded `.jpeg`/`.jpg` files.
 */
export function findZipOffset(bytes: Uint8Array): number {
  for (let i = 0; i <= bytes.length - 4; i++) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x03 &&
      bytes[i + 3] === 0x04
    ) {
      return i;
    }
  }
  return -1;
}

function convertCharacterBookEntries(book: Record<string, unknown> | undefined): LoreBookEntry[] {
  if (!book || !Array.isArray(book.entries)) return [];
  return (book.entries as Record<string, unknown>[]).map((entry, idx) => {
    const ext = (entry.extensions ?? {}) as Record<string, unknown>;
    return {
      key: Array.isArray(entry.keys) ? entry.keys.join(', ') : String(entry.key ?? ''),
      secondkey: Array.isArray(entry.secondary_keys)
        ? entry.secondary_keys.join(', ')
        : String(entry.secondkey ?? ''),
      insertorder: Number(entry.insertion_order ?? entry.insertorder ?? 100 - idx),
      comment: String(entry.comment ?? entry.name ?? `Lore ${idx + 1}`),
      content: String(entry.content ?? ''),
      mode: (ext.risu_loreMode as LoreBookEntry['mode']) ?? 'normal',
      alwaysActive: Boolean(entry.constant ?? entry.alwaysActive ?? false),
      selective: Boolean(entry.selective ?? false),
      useRegex: Boolean(entry.use_regex ?? entry.useRegex ?? false),
      activationPercent:
        typeof ext.risu_activationPercent === 'number'
          ? ext.risu_activationPercent
          : typeof entry.probability === 'number'
          ? entry.probability
          : undefined,
      extentions: {
        risu_case_sensitive: Boolean(
          entry.case_sensitive ?? (ext.risu_case_sensitive as boolean | undefined) ?? false
        ),
      },
      id: typeof entry.id === 'string' ? entry.id : undefined,
    };
  });
}

function createInitialChat(firstMessage: string): ChatSession {
  const now = Date.now();
  return {
    id: generateId('chat'),
    name: 'New Chat',
    messages: firstMessage
      ? [
          {
            id: generateId('msg'),
            role: 'char',
            data: firstMessage,
            time: now,
          },
        ]
      : [],
    note: '',
    localLore: [],
    scriptState: {},
    modules: [],
    updatedAt: now,
  };
}

function buildCharacterFromCardObject(
  cardObj: Record<string, unknown>,
  options: {
    avatarUri?: string;
    assetsByPath?: Record<string, string>;
    embeddedModule?: RisuModule;
    pngExtAssets?: Record<string, string>;
  } = {}
): CharacterCard {
  const now = Date.now();
  const isV2OrV3 = Boolean(cardObj.data && typeof cardObj.data === 'object');
  const data = (isV2OrV3 ? cardObj.data : cardObj) as Record<string, unknown>;
  const extensions = (data.extensions ?? {}) as Record<string, unknown>;
  const risuExt = (extensions.risuai ?? {}) as Record<string, unknown>;

  const name = String(data.name ?? data.char_name ?? 'Unnamed Character');
  const firstMessage = String(data.first_mes ?? data.char_greeting ?? '');
  const alternateGreetings = Array.isArray(data.alternate_greetings)
    ? data.alternate_greetings.map(String)
    : [];

  const desc = String(data.description ?? data.char_persona ?? '');
  const personality = String(data.personality ?? '');
  const scenario = String(data.scenario ?? data.world_scenario ?? '');
  const exampleMessage = String(data.mes_example ?? data.example_dialogue ?? '');
  const systemPrompt = String(data.system_prompt ?? '');
  const postHistoryInstructions = String(data.post_history_instructions ?? '');
  const creatorNotes = String(data.creator_notes ?? '');
  const creator = String(data.creator ?? '');
  const characterVersion = String(data.character_version ?? '1.0');
  const tags = Array.isArray(data.tags) ? data.tags.map(String) : [];

  const bookLore = convertCharacterBookEntries(
    data.character_book as Record<string, unknown> | undefined
  );
  const globalLore: LoreBookEntry[] = options.embeddedModule?.lorebook?.length
    ? options.embeddedModule.lorebook
    : bookLore;

  const customscript: RegexScript[] =
    (options.embeddedModule?.regex?.length ? options.embeddedModule.regex : undefined) ??
    (Array.isArray(risuExt.customScripts) ? (risuExt.customScripts as RegexScript[]) : []);

  const triggerscript: TriggerScript[] =
    (options.embeddedModule?.trigger?.length ? options.embeddedModule.trigger : undefined) ??
    (Array.isArray(risuExt.triggerscript) ? (risuExt.triggerscript as TriggerScript[]) : []);

  const additionalAssets: [string, string, string][] = [];
  const emotionImages: [string, string][] = [];
  let avatarUri = options.avatarUri;

  // Map CCv3 data.assets[]
  if (Array.isArray(data.assets)) {
    for (const rawAsset of data.assets as Array<Record<string, unknown>>) {
      const aName = String(rawAsset.name ?? 'asset');
      const aType = String(rawAsset.type ?? 'x_risu_asset');
      const aExt = String(rawAsset.ext ?? 'png');
      const rawUri = String(rawAsset.uri ?? '');

      let resolved = rawUri;
      if (rawUri.startsWith('embeded://') || rawUri.startsWith('embedded://')) {
        const relPath = rawUri.replace(/^embedd?ed:\/\//, '');
        resolved = options.assetsByPath?.[relPath] ?? options.assetsByPath?.[aName] ?? rawUri;
      } else if (rawUri.startsWith('__asset:')) {
        const idxKey = rawUri.replace('__asset:', '');
        resolved = options.pngExtAssets?.[idxKey] ?? rawUri;
      } else if (rawUri === 'ccdefault:' && avatarUri) {
        resolved = avatarUri;
      }

      if (aType === 'icon' && aName === 'main' && resolved && !resolved.startsWith('ccdefault:')) {
        avatarUri = resolved;
      } else if (aType === 'emotion' && resolved) {
        emotionImages.push([aName, resolved]);
      } else if (resolved) {
        additionalAssets.push([aName, resolved, aExt]);
      }
    }
  }

  // Map RisuAI v2 extensions.risuai.additionalAssets / emotions
  if (Array.isArray(risuExt.additionalAssets)) {
    for (const entry of risuExt.additionalAssets as [string, string, string][]) {
      const [aName, rawRef, aExt] = entry;
      let resolved = rawRef;
      if (rawRef?.startsWith('__asset:')) {
        resolved = options.pngExtAssets?.[rawRef.replace('__asset:', '')] ?? rawRef;
      }
      if (resolved && !additionalAssets.some(([n]) => n === aName)) {
        additionalAssets.push([aName, resolved, aExt || 'png']);
      }
    }
  }

  if (Array.isArray(risuExt.emotions)) {
    for (const [emoName, rawRef] of risuExt.emotions as [string, string][]) {
      let resolved = rawRef;
      if (rawRef?.startsWith('__asset:')) {
        resolved = options.pngExtAssets?.[rawRef.replace('__asset:', '')] ?? rawRef;
      }
      if (resolved && !emotionImages.some(([n]) => n === emoName)) {
        emotionImages.push([emoName, resolved]);
      }
    }
  }

  // Merge embedded module assets if not already present
  if (options.embeddedModule?.assets) {
    for (const [mName, mUri, mExt] of options.embeddedModule.assets) {
      if (mUri && !additionalAssets.some(([n]) => n === mName)) {
        additionalAssets.push([mName, mUri, mExt || 'png']);
      }
    }
  }

  const initialChat = createInitialChat(firstMessage);

  return {
    id: generateId('char'),
    name,
    image: avatarUri,
    firstMessage,
    alternateGreetings,
    desc,
    personality,
    scenario,
    exampleMessage,
    systemPrompt,
    postHistoryInstructions,
    replaceGlobalNote: String(risuExt.replaceGlobalNote ?? ''),
    creatorNotes,
    creator,
    characterVersion,
    tags,
    globalLore,
    customscript,
    triggerscript,
    emotionImages,
    additionalAssets,
    backgroundHTML:
      typeof risuExt.backgroundHTML === 'string'
        ? risuExt.backgroundHTML
        : options.embeddedModule?.backgroundEmbedding,
    defaultVariables:
      typeof risuExt.defaultVariables === 'string' ? risuExt.defaultVariables : undefined,
    lowLevelAccess: Boolean(risuExt.lowLevelAccess ?? options.embeddedModule?.lowLevelAccess),
    chats: [initialChat],
    activeChatId: initialChat.id,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Imports a RisuAI / CharacterCard character from `.charx`, `.jpeg`/`.jpg` (CharX-embedded),
 * `.png` (CCv3 / CCv2 + chara-ext-asset_*), or `.json`.
 */
export async function importCharacterFile(
  filename: string,
  bytes: Uint8Array,
  saveAsset: AssetSaver = defaultAssetSaver
): Promise<CharacterCard> {
  const lower = filename.toLowerCase();

  // 1. JSON card
  if (lower.endsWith('.json')) {
    const parsed = JSON.parse(utf8Decode(bytes)) as Record<string, unknown>;
    return buildCharacterFromCardObject(parsed);
  }

  // 2. CharX or CharX-embedded JPEG
  const zipOffset =
    lower.endsWith('.charx') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.zip')
      ? findZipOffset(bytes)
      : -1;

  if (zipOffset >= 0) {
    const zipBytes = zipOffset === 0 ? bytes : bytes.subarray(zipOffset);
    const unzipped = fflate.unzipSync(zipBytes);

    const cardKey = Object.keys(unzipped).find((k) => k.toLowerCase() === 'card.json');
    if (!cardKey) {
      throw new Error('CharX archive is missing card.json');
    }

    const cardObj = JSON.parse(utf8Decode(unzipped[cardKey])) as Record<string, unknown>;
    const assetsByPath: Record<string, string> = {};
    let embeddedModule: RisuModule | undefined;

    // Save leading JPEG cover if embedded JPEG
    let fallbackAvatar: string | undefined;
    if (zipOffset > 0) {
      fallbackAvatar = await saveAsset({
        name: 'cover',
        ext: 'jpeg',
        data: bytes.subarray(0, zipOffset),
      });
    }

    for (const [entryPath, entryBytes] of Object.entries(unzipped)) {
      const lowerPath = entryPath.toLowerCase();
      if (lowerPath === 'card.json') continue;
      if (lowerPath === 'module.risum') {
        embeddedModule = await decodeRisumModule(entryBytes, saveAsset);
        continue;
      }
      if (entryPath.endsWith('/') || entryBytes.length === 0) continue;

      const ext = entryPath.split('.').pop() || 'png';
      const baseName = entryPath.split('/').pop() || entryPath;
      const saved = await saveAsset({ name: baseName, ext, data: entryBytes });
      assetsByPath[entryPath] = saved;
      if (!fallbackAvatar && /icon|main/i.test(entryPath)) {
        fallbackAvatar = saved;
      }
    }

    return buildCharacterFromCardObject(cardObj, {
      avatarUri: fallbackAvatar,
      assetsByPath,
      embeddedModule,
    });
  }

  // 3. PNG Character Card v3 / v2
  if (lower.endsWith('.png') || isPng(bytes)) {
    const { chunks, trimmedPng } = readPngTextChunks(bytes);
    const encodedCard = chunks['ccv3'] || chunks['chara'];
    if (!encodedCard) {
      throw new Error('PNG file does not contain ccv3 or chara metadata');
    }

    const cardObj = JSON.parse(utf8Decode(base64Decode(encodedCard))) as Record<string, unknown>;
    const avatarUri = await saveAsset({ name: 'avatar', ext: 'png', data: trimmedPng });

    const pngExtAssets: Record<string, string> = {};
    for (const [key, val] of Object.entries(chunks)) {
      if (key.startsWith('chara-ext-asset_')) {
        const assetKey = key.replace('chara-ext-asset_', '').replace(/^:/, '');
        const rawBytes = base64Decode(val);
        pngExtAssets[assetKey] = await saveAsset({
          name: `ext_${assetKey}`,
          ext: 'png',
          data: rawBytes,
        });
      }
    }

    return buildCharacterFromCardObject(cardObj, {
      avatarUri,
      pngExtAssets,
    });
  }

  throw new Error(`Unsupported character file format: ${filename}`);
}

function buildCCv3Object(
  char: CharacterCard,
  assetsList: Array<{ type: string; uri: string; name: string; ext: string }>
): Record<string, unknown> {
  return {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: char.name,
      description: char.desc,
      personality: char.personality,
      scenario: char.scenario,
      first_mes: char.firstMessage,
      mes_example: char.exampleMessage,
      creator_notes: char.creatorNotes,
      system_prompt: char.systemPrompt,
      post_history_instructions: char.postHistoryInstructions,
      alternate_greetings: char.alternateGreetings,
      tags: char.tags,
      creator: char.creator,
      character_version: char.characterVersion,
      assets: assetsList,
      character_book: {
        name: `${char.name} Lorebook`,
        entries: char.globalLore.map((l, idx) => ({
          id: l.id ?? String(idx),
          keys: l.key
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          secondary_keys: l.secondkey
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          comment: l.comment,
          content: l.content,
          constant: l.alwaysActive,
          selective: l.selective,
          insertion_order: l.insertorder,
          enabled: true,
          use_regex: Boolean(l.useRegex),
          case_sensitive: Boolean(l.extentions?.risu_case_sensitive),
          extensions: {
            risu_case_sensitive: Boolean(l.extentions?.risu_case_sensitive),
            risu_loreMode: l.mode,
            risu_activationPercent: l.activationPercent,
          },
        })),
      },
      extensions: {
        risuai: {
          customScripts: char.customscript,
          triggerscript: char.triggerscript,
          replaceGlobalNote: char.replaceGlobalNote,
          backgroundHTML: char.backgroundHTML ?? '',
          defaultVariables: char.defaultVariables ?? '',
          lowLevelAccess: Boolean(char.lowLevelAccess),
        },
      },
    },
  };
}

/**
 * Exports a CharacterCard to RisuAI-compatible `.charx` (CCv3 ZIP + module.risum + assets),
 * `.png` (CCv3 tEXt chunk), or `.json` (CCv3 JSON).
 */
export async function exportCharacterFile(
  char: CharacterCard,
  format: 'charx' | 'png' | 'json',
  readAsset?: AssetReader
): Promise<Uint8Array> {
  const resolveBytes = async (ref?: string): Promise<Uint8Array | null> => {
    if (!ref) return null;
    if (readAsset) {
      const loaded = await readAsset(ref);
      if (loaded) return loaded;
    }
    if (ref.startsWith('data:')) {
      const b64 = ref.split(',')[1] ?? '';
      return base64Decode(b64);
    }
    return null;
  };

  if (format === 'json') {
    const obj = buildCCv3Object(char, []);
    return utf8Encode(JSON.stringify(obj, null, 2));
  }

  if (format === 'png') {
    const basePng = await resolveBytes(char.image);
    if (!basePng || !isPng(basePng)) {
      throw new Error('PNG export requires a PNG character avatar');
    }
    const obj = buildCCv3Object(char, [{ type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' }]);
    const b64 = base64Encode(utf8Encode(JSON.stringify(obj)));
    return writePngTextChunks(basePng, { ccv3: b64, chara: b64 });
  }

  // `.charx` ZIP export
  const zipEntries: Record<string, Uint8Array> = {};
  const assetsList: Array<{ type: string; uri: string; name: string; ext: string }> = [];

  const avatarBytes = await resolveBytes(char.image);
  if (avatarBytes) {
    const iconPath = 'assets/icon/images/main.png';
    zipEntries[iconPath] = avatarBytes;
    assetsList.push({ type: 'icon', uri: `embeded://${iconPath}`, name: 'main', ext: 'png' });
  }

  for (let i = 0; i < char.emotionImages.length; i++) {
    const [emoName, ref] = char.emotionImages[i];
    const bytes = await resolveBytes(ref);
    if (bytes) {
      const path = `assets/emotion/images/${i}_${emoName.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
      zipEntries[path] = bytes;
      assetsList.push({ type: 'emotion', uri: `embeded://${path}`, name: emoName, ext: 'png' });
    }
  }

  for (let i = 0; i < char.additionalAssets.length; i++) {
    const [aName, ref, aExt] = char.additionalAssets[i];
    const bytes = await resolveBytes(ref);
    if (bytes) {
      const cleanExt = (aExt || 'png').replace(/^\./, '');
      const path = `assets/other/images/${i}_${aName.replace(/[^a-zA-Z0-9_-]/g, '_')}.${cleanExt}`;
      zipEntries[path] = bytes;
      assetsList.push({
        type: 'x_risu_asset',
        uri: `embeded://${path}`,
        name: aName,
        ext: cleanExt,
      });
    }
  }

  if (char.customscript.length || char.triggerscript.length || char.globalLore.length) {
    const mod: RisuModule = {
      id: generateId('mod'),
      name: `${char.name} Module`,
      description: '',
      lorebook: char.globalLore,
      regex: char.customscript,
      trigger: char.triggerscript,
      backgroundEmbedding: char.backgroundHTML,
      lowLevelAccess: char.lowLevelAccess,
    };
    zipEntries['module.risum'] = await encodeRisumModule(mod, readAsset);
  }

  const cardObj = buildCCv3Object(char, assetsList);
  zipEntries['card.json'] = utf8Encode(JSON.stringify(cardObj, null, 2));

  return fflate.zipSync(zipEntries, { level: 0 });
}
