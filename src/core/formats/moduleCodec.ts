import { decodeRPack, encodeRPack } from '../crypto/rpack';
import {
  AssetPayload,
  LoreBookEntry,
  RisuModule,
} from '../types';
import {
  concatBytes,
  generateId,
  readUInt32LE,
  toDataUri,
  utf8Decode,
  utf8Encode,
  writeUInt32LE,
} from './binary';

export type AssetSaver = (asset: AssetPayload) => Promise<string> | string;
export type AssetReader = (assetIdOrUri: string) => Promise<Uint8Array | null> | Uint8Array | null;

const defaultAssetSaver: AssetSaver = (asset) => toDataUri(asset.data, asset.ext);

export function isRisumBinary(bytes: Uint8Array): boolean {
  return bytes.length >= 6 && bytes[0] === 111 && bytes[1] === 0;
}

/**
 * Decodes a RisuAI `.risum` binary module file.
 * Layout:
 *   byte 0: 111 (magic)
 *   byte 1: 0 (version)
 *   u32le mainLen, mainLen bytes of RPack(UTF-8 JSON { type: 'risuModule', module })
 *   repeated: byte 1, u32le assetLen, assetLen bytes of RPack(rawAssetBytes)
 *   terminator: byte 0
 */
export async function decodeRisumModule(
  bytes: Uint8Array,
  saveAsset: AssetSaver = defaultAssetSaver
): Promise<RisuModule> {
  if (bytes.length < 7) {
    throw new Error('Invalid .risum file: too short');
  }
  let pos = 0;
  const readByte = () => {
    if (pos >= bytes.length) throw new Error('Unexpected EOF in .risum');
    return bytes[pos++];
  };
  const readLen = () => {
    if (pos + 4 > bytes.length) throw new Error('Unexpected EOF reading length in .risum');
    const len = readUInt32LE(bytes, pos);
    pos += 4;
    return len;
  };
  const readSlice = (len: number) => {
    if (pos + len > bytes.length) throw new Error('Unexpected EOF reading payload in .risum');
    const slice = bytes.subarray(pos, pos + len);
    pos += len;
    return slice;
  };

  if (readByte() !== 111) {
    throw new Error('Invalid .risum magic number (expected 111)');
  }
  if (readByte() !== 0) {
    throw new Error('Unsupported .risum version (expected 0)');
  }

  const mainLen = readLen();
  const mainEncoded = readSlice(mainLen);
  const mainJson = utf8Decode(decodeRPack(mainEncoded));
  const parsed = JSON.parse(mainJson) as { type?: string; module?: RisuModule };

  if (parsed.type !== 'risuModule' || !parsed.module) {
    throw new Error('Invalid .risum payload: missing risuModule');
  }

  const mod: RisuModule = {
    ...parsed.module,
    id: generateId('mod'),
    name: parsed.module.name || 'Imported Module',
    description: parsed.module.description || '',
    lorebook: Array.isArray(parsed.module.lorebook) ? parsed.module.lorebook : [],
    regex: Array.isArray(parsed.module.regex) ? parsed.module.regex : [],
    trigger: Array.isArray(parsed.module.trigger) ? parsed.module.trigger : [],
    assets: Array.isArray(parsed.module.assets)
      ? parsed.module.assets.map((a) => [a[0] ?? '', a[1] ?? '', a[2] ?? 'png'] as [string, string, string])
      : [],
    enabled: true,
  };

  let assetIdx = 0;
  while (pos < bytes.length) {
    const mark = readByte();
    if (mark === 0) break;
    if (mark !== 1) {
      throw new Error(`Invalid .risum asset marker: ${mark}`);
    }
    const len = readLen();
    const raw = decodeRPack(readSlice(len));
    if (mod.assets && mod.assets[assetIdx]) {
      const [name, , ext] = mod.assets[assetIdx];
      const saved = await saveAsset({ name: name || `asset_${assetIdx}`, ext: ext || 'png', data: raw });
      mod.assets[assetIdx][1] = saved;
    }
    assetIdx++;
  }

  return mod;
}

/**
 * Encodes a RisuModule into RisuAI-compatible `.risum` binary bytes.
 */
export async function encodeRisumModule(
  module: RisuModule,
  readAsset?: AssetReader
): Promise<Uint8Array> {
  const originalAssets = module.assets ?? [];
  const cloned: RisuModule = {
    ...module,
    assets: originalAssets.map(([name, , ext]) => [name, '', ext] as [string, string, string]),
  };

  const mainJsonBytes = utf8Encode(
    JSON.stringify({ module: cloned, type: 'risuModule' }, null, 2)
  );
  const encodedMain = encodeRPack(mainJsonBytes);

  const chunks: Uint8Array[] = [
    new Uint8Array([111, 0]),
    writeUInt32LE(encodedMain.length),
    encodedMain,
  ];

  for (const [, assetRef] of originalAssets) {
    let raw: Uint8Array = new Uint8Array(0);
    if (readAsset && assetRef) {
      const loaded = await readAsset(assetRef);
      if (loaded) raw = loaded;
    } else if (assetRef.startsWith('data:')) {
      const base64Part = assetRef.split(',')[1] ?? '';
      const { base64Decode } = await import('./binary');
      raw = base64Decode(base64Part);
    }
    const encodedAsset = encodeRPack(raw);
    chunks.push(new Uint8Array([1]), writeUInt32LE(encodedAsset.length), encodedAsset);
  }

  chunks.push(new Uint8Array([0]));
  return concatBytes(chunks);
}

/**
 * Converts external lorebook JSON (RisuAI lorebook / SillyTavern World Info / CharacterBook)
 * or raw RisuModule JSON into a RisuModule.
 */
export function parseModuleFromJson(rawJson: string, fallbackName = 'Imported Module'): RisuModule {
  const parsed = JSON.parse(rawJson);

  // Direct RisuModule or wrapped { type: 'risuModule', module }
  if (parsed?.type === 'risuModule' && parsed.module) {
    return normalizeModule(parsed.module, fallbackName);
  }
  if (
    typeof parsed?.name === 'string' &&
    (Array.isArray(parsed.lorebook) ||
      Array.isArray(parsed.regex) ||
      Array.isArray(parsed.trigger) ||
      typeof parsed.backgroundEmbedding === 'string')
  ) {
    return normalizeModule(parsed, fallbackName);
  }

  // RisuAI lorebook export { type: 'risu', data: LoreBookEntry[] }
  if (parsed?.type === 'risu' && Array.isArray(parsed.data)) {
    return {
      id: generateId('mod'),
      name: fallbackName,
      description: 'Imported RisuAI Lorebook',
      lorebook: parsed.data,
      regex: [],
      trigger: [],
      assets: [],
      enabled: true,
    };
  }

  // SillyTavern / CCv2 World Info ({ entries: Record<string, ...> | Array })
  if (parsed?.entries && typeof parsed.entries === 'object') {
    const rawEntries = Array.isArray(parsed.entries)
      ? parsed.entries
      : Object.values(parsed.entries);
    const lorebook: LoreBookEntry[] = rawEntries.map((e: Record<string, unknown>, idx: number) => ({
      key: Array.isArray(e.key) ? e.key.join(', ') : String(e.key ?? e.keys ?? ''),
      secondkey: Array.isArray(e.keysecondary)
        ? e.keysecondary.join(', ')
        : String(e.secondary_keys ?? e.secondkey ?? ''),
      insertorder: Number(e.order ?? e.insertion_order ?? 100 - idx),
      comment: String(e.comment ?? e.name ?? `Entry ${idx + 1}`),
      content: String(e.content ?? ''),
      mode: 'normal',
      alwaysActive: Boolean(e.constant ?? e.alwaysActive ?? false),
      selective: Boolean(e.selective ?? false),
      useRegex: Boolean(e.use_regex ?? e.useRegex ?? false),
      extentions: {
        risu_case_sensitive: Boolean(e.case_sensitive ?? e.caseSensitive ?? false),
      },
      activationPercent: typeof e.probability === 'number' ? e.probability : undefined,
    }));

    return {
      id: generateId('mod'),
      name: typeof parsed.name === 'string' && parsed.name ? parsed.name : fallbackName,
      description: typeof parsed.description === 'string' ? parsed.description : 'Imported Lorebook',
      lorebook,
      regex: [],
      trigger: [],
      assets: [],
      enabled: true,
    };
  }

  throw new Error('Unrecognized module or lorebook JSON format');
}

function normalizeModule(raw: Partial<RisuModule>, fallbackName: string): RisuModule {
  return {
    id: generateId('mod'),
    name: raw.name || fallbackName,
    description: raw.description || '',
    lorebook: Array.isArray(raw.lorebook) ? raw.lorebook : [],
    regex: Array.isArray(raw.regex) ? raw.regex : [],
    trigger: Array.isArray(raw.trigger) ? raw.trigger : [],
    cjs: raw.cjs,
    lowLevelAccess: Boolean(raw.lowLevelAccess),
    hideIcon: Boolean(raw.hideIcon),
    backgroundEmbedding: raw.backgroundEmbedding,
    assets: Array.isArray(raw.assets) ? raw.assets : [],
    namespace: raw.namespace,
    customModuleToggle: raw.customModuleToggle,
    icon: raw.icon,
    enabled: raw.enabled ?? true,
  };
}
