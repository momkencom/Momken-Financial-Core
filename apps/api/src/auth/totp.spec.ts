import { assertTotpEncryptionKey, createTotpCode, decryptTotpSecret, encryptTotpSecret, generateTotpSecret, verifyTotp } from './totp';

describe('TOTP security primitives', () => {
  const key = Buffer.alloc(32, 7).toString('base64');

  it('generates a base32 secret suitable for authenticator apps', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32,}$/);
  });

  it('verifies a valid six-digit TOTP within a bounded clock-skew window', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const now = 1_700_000_000_000;
    const valid = createTotpCode(secret, now);
    expect(verifyTotp(secret, valid, now)).toBe(Math.floor(now / 1000 / 30));
  });

  it('matches the published RFC 6238 SHA-1 test vector', () => {
    expect(createTotpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)).toBe('287082');
  });

  it('rejects a code outside the permitted time window', () => {
    const now = 1_700_000_000_000;
    const oldCode = createTotpCode('JBSWY3DPEHPK3PXP', now - 120_000);
    expect(verifyTotp('JBSWY3DPEHPK3PXP', oldCode, now)).toBeNull();
  });

  it('encrypts TOTP secrets with authenticated encryption and decrypts them', () => {
    const encrypted = encryptTotpSecret('JBSWY3DPEHPK3PXP', key);
    expect(encrypted).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptTotpSecret(encrypted, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('rejects tampered ciphertext and invalid encryption keys', () => {
    const encrypted = encryptTotpSecret('JBSWY3DPEHPK3PXP', key);
    expect(() => decryptTotpSecret(`${encrypted.slice(0, -2)}aa`, key)).toThrow();
    expect(() => encryptTotpSecret('secret', 'short')).toThrow();
    expect(() => assertTotpEncryptionKey('short')).toThrow();
    expect(() => assertTotpEncryptionKey(key)).not.toThrow();
  });
});
