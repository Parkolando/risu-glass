import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import {
  AssetPayload,
  BotPreset,
  CharacterCard,
  LLMProviderId,
  Persona,
  ProviderConfig,
  RisuModule,
} from '../core/types';
import { base64Decode, generateId, toDataUri } from '../core/formats/binary';

let dbInstance: SQLite.SQLiteDatabase | null = null;

function getDb(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync('risuglass.db');
    dbInstance.execSync(`
      CREATE TABLE IF NOT EXISTS characters (
        id TEXT PRIMARY KEY NOT NULL,
        updated_at INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS modules (
        id TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS presets (
        id TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS personas (
        id TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
  }
  return dbInstance;
}

export function loadAllCharacters(): CharacterCard[] {
  const rows = getDb().getAllSync<{ payload: string }>(
    'SELECT payload FROM characters ORDER BY updated_at DESC'
  );
  return rows.map((r) => JSON.parse(r.payload) as CharacterCard);
}

export function saveCharacterRow(char: CharacterCard): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO characters (id, updated_at, payload) VALUES (?, ?, ?)',
    char.id,
    char.updatedAt || Date.now(),
    JSON.stringify(char)
  );
}

export function deleteCharacterRow(id: string): void {
  getDb().runSync('DELETE FROM characters WHERE id = ?', id);
}

export function loadAllModules(): RisuModule[] {
  const rows = getDb().getAllSync<{ payload: string }>('SELECT payload FROM modules');
  return rows.map((r) => JSON.parse(r.payload) as RisuModule);
}

export function saveModuleRow(mod: RisuModule): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO modules (id, payload) VALUES (?, ?)',
    mod.id,
    JSON.stringify(mod)
  );
}

export function deleteModuleRow(id: string): void {
  getDb().runSync('DELETE FROM modules WHERE id = ?', id);
}

export function loadAllPresets(): BotPreset[] {
  const rows = getDb().getAllSync<{ payload: string }>('SELECT payload FROM presets');
  return rows.map((r) => JSON.parse(r.payload) as BotPreset);
}

export function savePresetRow(preset: BotPreset): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO presets (id, payload) VALUES (?, ?)',
    preset.id,
    JSON.stringify(preset)
  );
}

export function deletePresetRow(id: string): void {
  getDb().runSync('DELETE FROM presets WHERE id = ?', id);
}

export function loadAllPersonas(): Persona[] {
  const rows = getDb().getAllSync<{ payload: string }>('SELECT payload FROM personas');
  return rows.map((r) => JSON.parse(r.payload) as Persona);
}

export function savePersonaRow(persona: Persona): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO personas (id, payload) VALUES (?, ?)',
    persona.id,
    JSON.stringify(persona)
  );
}

export function deletePersonaRow(id: string): void {
  getDb().runSync('DELETE FROM personas WHERE id = ?', id);
}

export function loadKv<T>(key: string, fallback: T): T {
  const row = getDb().getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function saveKv(key: string, value: unknown): void {
  getDb().runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}

// --- Binary Asset Storage (expo-file-system) ---

function getAssetsDir(): Directory {
  const dir = new Directory(Paths.document, 'risuglass_assets');
  if (!dir.exists) {
    dir.create({ intermediates: true });
  }
  return dir;
}

export async function saveBinaryAsset(asset: AssetPayload): Promise<string> {
  if (Platform.OS === 'web') {
    return toDataUri(asset.data, asset.ext);
  }
  const cleanExt = (asset.ext || 'png').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const fileName = `${generateId('asset')}.${cleanExt}`;
  const file = new File(getAssetsDir(), fileName);
  file.create({ overwrite: true });
  file.write(asset.data);
  return file.uri;
}

export async function readBinaryAsset(uri: string): Promise<Uint8Array | null> {
  if (!uri) return null;
  if (uri.startsWith('data:')) {
    const b64 = uri.split(',')[1] ?? '';
    return base64Decode(b64);
  }
  if (Platform.OS === 'web') return null;
  try {
    const file = new File(uri);
    if (!file.exists) return null;
    return await file.bytes();
  } catch {
    return null;
  }
}

// --- Secure API Key Storage (expo-secure-store) ---

const PROVIDER_IDS: LLMProviderId[] = ['openai', 'anthropic', 'google', 'openrouter', 'custom'];

export async function loadAllApiKeys(): Promise<Record<LLMProviderId, string>> {
  const out: Record<LLMProviderId, string> = {
    openai: '',
    anthropic: '',
    google: '',
    openrouter: '',
    custom: '',
  };
  for (const id of PROVIDER_IDS) {
    const keyName = `risuglass_apikey_${id}`;
    if (Platform.OS === 'web') {
      out[id] = loadKv<string>(keyName, '');
    } else {
      try {
        out[id] = (await SecureStore.getItemAsync(keyName)) ?? '';
      } catch {
        out[id] = '';
      }
    }
  }
  return out;
}

export async function saveApiKey(provider: LLMProviderId, apiKey: string): Promise<void> {
  const keyName = `risuglass_apikey_${provider}`;
  if (Platform.OS === 'web') {
    saveKv(keyName, apiKey);
    return;
  }
  if (!apiKey) {
    await SecureStore.deleteItemAsync(keyName).catch(() => {});
  } else {
    await SecureStore.setItemAsync(keyName, apiKey);
  }
}

export const DEFAULT_PROVIDER_CONFIG: ProviderConfig = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  baseUrl: '',
};
