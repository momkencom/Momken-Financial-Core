import { scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const DUMMY_SALT = Buffer.from('mfc-auth-dummy-salt-2026');
const DUMMY_HASH = Buffer.from('6a'.repeat(64), 'hex');

export async function verifyScryptPassword(
  password: string | undefined,
  encoded: string | null | undefined,
): Promise<boolean> {
  if (typeof password !== 'string' || !password.length || password.length > 256) {
    return false;
  }
  let salt = DUMMY_SALT;
  let expected = DUMMY_HASH;
  let hasValidFormat = false;
  if (encoded) {
    const parts = encoded.split('$');
    if (
      parts.length === 3 &&
      parts[0] === 'scrypt' &&
      /^[0-9a-f]{32}$/i.test(parts[1]) &&
      /^[0-9a-f]{128}$/i.test(parts[2])
    ) {
      salt = Buffer.from(parts[1], 'hex');
      expected = Buffer.from(parts[2], 'hex');
      hasValidFormat = true;
    }
  }
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const matches = derived.length === expected.length && timingSafeEqual(derived, expected);
  return Boolean(encoded && hasValidFormat && matches);
}
