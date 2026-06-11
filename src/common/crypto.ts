import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16;
const KEY_LENGTH = 32;

function deriveKey(passphrase: string): Buffer {
  const salt = Buffer.from('auth-integrations-salt-v1');
  return scryptSync(passphrase, salt, KEY_LENGTH) as Buffer;
}

export function encrypt(plaintext: string, passphrase: string): string {
  const key = deriveKey(passphrase);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(encryptedText: string, passphrase: string): string {
  const [ivHex, encryptedHex] = encryptedText.split(':');
  if (!ivHex || !encryptedHex) {
    throw new Error('Invalid encrypted text format');
  }
  const key = deriveKey(passphrase);
  const iv = Buffer.from(ivHex, 'hex');
  const encryptedData = Buffer.from(encryptedHex, 'hex');
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()]);
  return decrypted.toString('utf8');
}

export function isSecretKey(key: string): boolean {
  return key.toUpperCase().includes('SECRET');
}

export function encryptConfig(
  configObj: Record<string, unknown>,
  passphrase: string,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(configObj)) {
    if (isSecretKey(key) && typeof value === 'string') {
      result[key] = encrypt(value, passphrase);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export function decryptConfig(
  configObj: Record<string, unknown>,
  passphrase: string,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(configObj)) {
    if (isSecretKey(key) && typeof value === 'string') {
      try {
        result[key] = decrypt(value, passphrase);
      } catch {
        result[key] = value;
      }
    } else {
      result[key] = value;
    }
  }
  return result;
}
