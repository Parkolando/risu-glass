import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export interface PickedBinaryFile {
  name: string;
  bytes: Uint8Array;
}

/**
 * Opens the native iOS/iPadOS/Android document picker allowing any RisuAI migration file
 * (`.charx`, `.png`, `.jpeg`, `.risum`, `.risup`, `.risupreset`, `.lorebook`, `.json`).
 */
export async function pickRisuFiles(): Promise<PickedBinaryFile[]> {
  const res = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    multiple: true,
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets?.length) {
    return [];
  }

  const results: PickedBinaryFile[] = [];
  for (const asset of res.assets) {
    if (Platform.OS === 'web' && asset.file) {
      const ab = await asset.file.arrayBuffer();
      results.push({ name: asset.name, bytes: new Uint8Array(ab) });
    } else {
      const file = new File(asset.uri);
      const bytes = await file.bytes();
      results.push({ name: asset.name, bytes });
    }
  }
  return results;
}

/**
 * Writes binary bytes to cache and opens the OS share sheet (Files, AirDrop, Nearby Share, etc.).
 */
export async function exportBinaryFile(
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream'
): Promise<void> {
  const safeName = filename.replace(/[<>:"/\\|?*]+/g, '_');

  if (Platform.OS === 'web') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const outFile = new File(Paths.cache, safeName);
  outFile.create({ overwrite: true });
  outFile.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('System sharing is not available on this device');
  }
  await Sharing.shareAsync(outFile.uri, {
    mimeType,
    dialogTitle: `Export ${safeName}`,
  });
}
