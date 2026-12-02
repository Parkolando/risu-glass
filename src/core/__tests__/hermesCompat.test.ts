import { describe, expect, it } from 'vitest';
import {
  decodeUtf8Pure,
  encodeUtf8Pure,
  installRuntimePolyfills,
} from '../../shims/runtimePolyfills';

describe('Hermes / React Native Runtime Compatibility', () => {
  it('pure UTF-8 encoder/decoder handles ASCII, Korean, emoji, and BOM', () => {
    const sample = 'Hello RisuGlass! 한글 테스트 🔮✨';
    const bytes = encodeUtf8Pure(sample);
    expect(decodeUtf8Pure(bytes)).toBe(sample);

    // UTF-8 BOM stripping
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...bytes]);
    expect(decodeUtf8Pure(withBom)).toBe(sample);
  });

  it('installRuntimePolyfills populates missing TextEncoder, TextDecoder, and process.versions', () => {
    const mockGlobal: Record<string, unknown> = {
      process: { env: { NODE_ENV: 'production' } },
    };

    installRuntimePolyfills(mockGlobal);

    expect(typeof mockGlobal.TextEncoder).toBe('function');
    expect(typeof mockGlobal.TextDecoder).toBe('function');
    const proc = mockGlobal.process as { versions?: { node?: string }; cwd?: () => string };
    expect(proc.versions?.node).toBeTruthy();
    expect(proc.cwd?.()).toBe('/');

    const Enc = mockGlobal.TextEncoder as new () => { encode(s: string): Uint8Array };
    const Dec = mockGlobal.TextDecoder as new (enc?: string) => { decode(b: Uint8Array): string };
    const encoded = new Enc().encode('리퀴드 글래스 🧊');
    expect(new Dec('utf-8').decode(encoded)).toBe('리퀴드 글래스 🧊');
  });
});
