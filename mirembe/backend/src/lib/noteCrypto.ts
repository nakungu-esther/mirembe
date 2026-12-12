// Encryption for confidential counselling notes. Each note gets its own random IV; GCM's auth tag
// means a tampered ciphertext fails to decrypt rather than returning altered text.
// Stored format: "v1:<iv>:<tag>:<ciphertext>", each part base64.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

function key() {
  if (!env.COUNSELLING_NOTES_KEY) {
    throw new AppError(503, 'NOTES_NOT_CONFIGURED', 'Confidential notes are not available on this server yet. Ask the administrator to configure them.');
  }
  return Buffer.from(env.COUNSELLING_NOTES_KEY, 'base64');
}

export function encryptNote(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join(':');
}

export function decryptNote(stored: string): string {
  const [version, iv, tag, body] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unrecognised note format');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
}

export const notesConfigured = () => Boolean(env.COUNSELLING_NOTES_KEY);
/** Fails with a clear 503 before anything is read, written or audited when no key is configured. */
export const assertNotesConfigured = () => void key();
