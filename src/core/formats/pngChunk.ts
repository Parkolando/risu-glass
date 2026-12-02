import { concatBytes, crc32, readUInt32BE, utf8Decode, utf8Encode, writeUInt32BE } from './binary';

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

export interface PngReadResult {
  chunks: Record<string, string>;
  trimmedPng: Uint8Array;
}

/**
 * Reads tEXt chunks from a PNG and returns both matching text chunks and a trimmed PNG
 * (without ccv3 / chara / chara-ext-asset_* chunks) suitable for avatar display.
 */
export function readPngTextChunks(
  data: Uint8Array,
  options: { checkCrc?: boolean } = {}
): PngReadResult {
  if (!isPng(data)) {
    throw new Error('Invalid PNG signature');
  }

  const chunks: Record<string, string> = {};
  const keptParts: Uint8Array[] = [data.subarray(0, 8)];
  let pos = 8;

  while (pos + 12 <= data.length) {
    const len = readUInt32BE(data, pos);
    const chunkEnd = pos + 12 + len;
    if (chunkEnd > data.length) break;

    const typeBytes = data.subarray(pos + 4, pos + 8);
    const type = utf8Decode(typeBytes);

    if (options.checkCrc) {
      const expectedCrc = readUInt32BE(data, pos + 8 + len);
      const actualCrc = crc32(data.subarray(pos + 4, pos + 8 + len));
      if (expectedCrc !== actualCrc) {
        throw new Error(`PNG CRC check failed on chunk ${type}`);
      }
    }

    if (type === 'tEXt') {
      const payload = data.subarray(pos + 8, pos + 8 + len);
      let nullIndex = -1;
      for (let i = 0; i < Math.min(payload.length, 80); i++) {
        if (payload[i] === 0) {
          nullIndex = i;
          break;
        }
      }
      if (nullIndex > 0) {
        const key = utf8Decode(payload.subarray(0, nullIndex));
        const val = utf8Decode(payload.subarray(nullIndex + 1));
        chunks[key] = val;

        const isCardChunk =
          key === 'ccv3' || key === 'chara' || key.startsWith('chara-ext-asset_');
        if (!isCardChunk) {
          keptParts.push(data.subarray(pos, chunkEnd));
        }
      } else {
        keptParts.push(data.subarray(pos, chunkEnd));
      }
    } else {
      keptParts.push(data.subarray(pos, chunkEnd));
    }

    pos = chunkEnd;
    if (type === 'IEND') break;
  }

  return {
    chunks,
    trimmedPng: concatBytes(keptParts),
  };
}

function buildTextChunk(key: string, value: string): Uint8Array {
  const typeBytes = utf8Encode('tEXt');
  const keyBytes = utf8Encode(key);
  const valBytes = utf8Encode(value);
  const payload = concatBytes([keyBytes, new Uint8Array([0]), valBytes]);
  const typeAndPayload = concatBytes([typeBytes, payload]);
  const checksum = writeUInt32BE(crc32(typeAndPayload));
  return concatBytes([writeUInt32BE(payload.length), typeAndPayload, checksum]);
}

/**
 * Replaces existing ccv3/chara chunks and injects new tEXt chunks right before IEND.
 */
export function writePngTextChunks(
  basePng: Uint8Array,
  textEntries: Record<string, string>
): Uint8Array {
  if (!isPng(basePng)) {
    throw new Error('Base image is not a valid PNG');
  }

  const out: Uint8Array[] = [basePng.subarray(0, 8)];
  let pos = 8;
  let iendSlice: Uint8Array | null = null;

  while (pos + 12 <= basePng.length) {
    const len = readUInt32BE(basePng, pos);
    const chunkEnd = pos + 12 + len;
    if (chunkEnd > basePng.length) break;

    const type = utf8Decode(basePng.subarray(pos + 4, pos + 8));
    if (type === 'IEND') {
      iendSlice = basePng.subarray(pos, chunkEnd);
      break;
    }

    if (type === 'tEXt') {
      const payload = basePng.subarray(pos + 8, pos + 8 + len);
      let nullIndex = -1;
      for (let i = 0; i < Math.min(payload.length, 80); i++) {
        if (payload[i] === 0) {
          nullIndex = i;
          break;
        }
      }
      const key = nullIndex > 0 ? utf8Decode(payload.subarray(0, nullIndex)) : '';
      if (key === 'ccv3' || key === 'chara' || key in textEntries) {
        pos = chunkEnd;
        continue;
      }
    }

    out.push(basePng.subarray(pos, chunkEnd));
    pos = chunkEnd;
  }

  for (const [key, value] of Object.entries(textEntries)) {
    out.push(buildTextChunk(key, value));
  }

  if (iendSlice) {
    out.push(iendSlice);
  } else {
    const iendType = utf8Encode('IEND');
    out.push(concatBytes([writeUInt32BE(0), iendType, writeUInt32BE(crc32(iendType))]));
  }

  return concatBytes(out);
}
