// Hermes / React Native runtime polyfills — MUST be imported before any app module.
// Ensures TextEncoder, TextDecoder, and minimal process.* fields exist for
// @msgpack/msgpack, @noble/ciphers, @noble/hashes, fflate, and fengari.

export function encodeUtf8Pure(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let codePoint = input.charCodeAt(i);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = ((codePoint - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

export function decodeUtf8Pure(input?: ArrayBufferView | ArrayBuffer | null): string {
  if (!input) return '';
  const bytes =
    input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);

  let out = '';
  let i = 0;
  // Strip UTF-8 BOM if present
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    i = 3;
  }

  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += '\ufffd';
    }
  }
  return out;
}

class PolyfillTextEncoder {
  readonly encoding = 'utf-8';
  encode(input = ''): Uint8Array {
    return encodeUtf8Pure(input);
  }
}

class PolyfillTextDecoder {
  readonly encoding = 'utf-8';
  readonly fatal = false;
  readonly ignoreBOM = false;
  constructor(_label?: string, _options?: { fatal?: boolean; ignoreBOM?: boolean }) {}
  decode(input?: ArrayBufferView | ArrayBuffer | null): string {
    return decodeUtf8Pure(input);
  }
}

export function installRuntimePolyfills(target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>): void {
  if (typeof target.TextEncoder === 'undefined') {
    target.TextEncoder = PolyfillTextEncoder;
  }
  if (typeof target.TextDecoder === 'undefined') {
    target.TextDecoder = PolyfillTextDecoder;
  }

  const proc = (target.process && typeof target.process === 'object'
    ? target.process
    : {}) as Record<string, unknown>;
  if (!proc.env || typeof proc.env !== 'object') {
    proc.env = {};
  }
  if (!proc.versions || typeof proc.versions !== 'object') {
    proc.versions = { node: '20.0.0' };
  }
  if (typeof proc.cwd !== 'function') {
    proc.cwd = () => '/';
  }
  if (!proc.stdout) {
    proc.stdout = { write: () => true };
  }
  if (!proc.stderr) {
    proc.stderr = { write: () => true };
  }
  if (!proc.stdin) {
    proc.stdin = { fd: 0 };
  }
  target.process = proc;
}

installRuntimePolyfills();
