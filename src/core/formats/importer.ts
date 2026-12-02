import { BotPreset, CharacterCard, RisuModule } from '../types';
import { utf8Decode } from './binary';
import { findZipOffset, importCharacterFile } from './characterCodec';
import { AssetSaver, decodeRisumModule, isRisumBinary, parseModuleFromJson } from './moduleCodec';
import { isPng } from './pngChunk';
import { decodePresetFile } from './presetCodec';

export type RisuImportResult =
  | { kind: 'character'; character: CharacterCard }
  | { kind: 'module'; module: RisuModule }
  | { kind: 'preset'; preset: BotPreset };

/**
 * Automatically detects and imports any RisuAI migration file:
 * - Characters: `.charx`, `.jpeg`/`.jpg` (CharX-embedded), `.png` (CCv2/CCv3), `.json`
 * - Modules: `.risum`, `.lorebook`, `.json`
 * - Prompt Presets: `.risup`, `.risupreset`, `.preset`, `.json`
 */
export async function importAnyRisuFile(
  filename: string,
  bytes: Uint8Array,
  saveAsset?: AssetSaver
): Promise<RisuImportResult> {
  const lower = filename.toLowerCase();

  // Binary presets
  if (lower.endsWith('.risup') || lower.endsWith('.risupreset') || lower.endsWith('.preset')) {
    return { kind: 'preset', preset: decodePresetFile(filename, bytes) };
  }

  // Binary modules
  if (lower.endsWith('.risum') || isRisumBinary(bytes)) {
    return { kind: 'module', module: await decodeRisumModule(bytes, saveAsset) };
  }

  // Character archives / images
  if (
    lower.endsWith('.charx') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    isPng(bytes) ||
    findZipOffset(bytes) >= 0
  ) {
    return {
      kind: 'character',
      character: await importCharacterFile(filename, bytes, saveAsset),
    };
  }

  // Lorebook files
  if (lower.endsWith('.lorebook')) {
    return {
      kind: 'module',
      module: parseModuleFromJson(utf8Decode(bytes), filename.replace(/\.lorebook$/i, '')),
    };
  }

  // JSON auto-classification
  if (lower.endsWith('.json')) {
    const text = utf8Decode(bytes);
    const parsed = JSON.parse(text) as Record<string, unknown>;

    // Character card check
    if (
      parsed.spec === 'chara_card_v3' ||
      parsed.spec === 'chara_card_v2' ||
      Boolean(parsed.data && typeof parsed.data === 'object' && 'first_mes' in (parsed.data as object)) ||
      ('char_name' in parsed && 'char_greeting' in parsed) ||
      ('name' in parsed && 'first_mes' in parsed)
    ) {
      return {
        kind: 'character',
        character: await importCharacterFile(filename, bytes, saveAsset),
      };
    }

    // Preset check (RisuAI or SillyTavern)
    if (
      typeof parsed.mainPrompt === 'string' ||
      Array.isArray(parsed.promptTemplate) ||
      (Array.isArray(parsed.prompts) && Array.isArray(parsed.prompt_order))
    ) {
      return {
        kind: 'preset',
        preset: decodePresetFile(filename, bytes),
      };
    }

    // Module / Lorebook check
    if (
      parsed.type === 'risuModule' ||
      parsed.type === 'risu' ||
      Array.isArray(parsed.lorebook) ||
      Array.isArray(parsed.regex) ||
      Array.isArray(parsed.trigger) ||
      Boolean(parsed.entries && typeof parsed.entries === 'object')
    ) {
      return {
        kind: 'module',
        module: parseModuleFromJson(text, filename.replace(/\.json$/i, '')),
      };
    }
  }

  throw new Error(`Could not detect RisuAI file type for "${filename}"`);
}
