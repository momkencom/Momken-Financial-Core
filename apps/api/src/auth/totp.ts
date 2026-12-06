import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function createTotpCode(secret: string, timestampMs = Date.now()): string {
  const counter = Math.floor(timestampMs / 1000 / STEP_SECONDS);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secret: string, code: string, timestampMs = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const currentStep = Math.floor(timestampMs / 1000 / STEP_SECONDS);
  const supplied = Buffer.from(code, 'ascii');
  for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
    const expected = Buffer.from(createTotpCode(secret, step * STEP_SECONDS * 1000), 'ascii');
    if (timingSafeEqual(supplied, expected)) return step;
  }
  return null;
}

export function encryptTotpSecret(secret: string, encodedKey: string): string {
  const key = readEncryptionKey(encodedKey);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', nonce.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptTotpSecret(encrypted: string, encodedKey: string): string {
  const [version, nonceText, tagText, ciphertextText, extra] = encrypted.split('.');
  if (version !== 'v1' || !nonceText || !tagText || !ciphertextText || extra !== undefined) throw new Error('Invalid encrypted TOTP secret.');
  const nonce = Buffer.from(nonceText, 'base64url');
  const tag = Buffer.from(tagText, 'base64url');
  if (nonce.length !== 12 || tag.length !== 16) throw new Error('Invalid encrypted TOTP secret.');
  const decipher = createDecipheriv('aes-256-gcm', readEncryptionKey(encodedKey), nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, 'base64url')), decipher.final()]).toString('utf8');
}

export function assertTotpEncryptionKey(encodedKey: string): void { readEncryptionKey(encodedKey); }

function readEncryptionKey(encodedKey: string): Buffer {
  let key: Buffer;
  try { key = Buffer.from(encodedKey, 'base64'); } catch { throw new Error('MFC_MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.'); }
  if (key.length !== 32 || key.toString('base64') !== encodedKey) throw new Error('MFC_MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  return key;
}

function encodeBase32(input: Buffer): string {
  let bits = 0; let value = 0; let output = '';
  for (const byte of input) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { output += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(input: string): Buffer {
  const normalized = input.toUpperCase().replace(/=+$/, '');
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) throw new Error('Invalid base32 TOTP secret.');
  let bits = 0; let value = 0; const output: number[] = [];
  for (const character of normalized) {
    value = (value << 5) | BASE32.indexOf(character); bits += 5;
    if (bits >= 8) { output.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(output);
}
