import { gcm } from '@noble/ciphers/aes.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8Encode } from '../formats/binary';

const ZERO_IV = new Uint8Array(12);

/**
 * Matches RisuAI's encryptBuffer(data, keys):
 * SHA-256(utf8(keys)) -> 32-byte AES-256-GCM key, 12-byte zero IV.
 */
export function encryptRisuBuffer(data: Uint8Array, passphrase: string): Uint8Array {
  const key = sha256(utf8Encode(passphrase));
  const cipher = gcm(key, ZERO_IV);
  return cipher.encrypt(data);
}

/**
 * Matches RisuAI's decryptBuffer(data, keys):
 * SHA-256(utf8(keys)) -> 32-byte AES-256-GCM key, 12-byte zero IV.
 */
export function decryptRisuBuffer(data: Uint8Array, passphrase: string): Uint8Array {
  const key = sha256(utf8Encode(passphrase));
  const cipher = gcm(key, ZERO_IV);
  return cipher.decrypt(data);
}
