import fs from 'fs';
import path from 'path';
import { app, safeStorage } from 'electron';

/**
 * The Meta access token. It is encrypted with the operating system's key store and kept in its
 * own file, NOT in the database: the database is copied into every backup and its settings are
 * readable by the UI. The token itself never leaves the main process.
 */
let memoryToken: string | null = null;

const tokenFile = () => path.join(app.getPath('userData'), 'whatsapp-token.bin');

/** False when there is no real key store (on Linux, Electron then uses a fixed, public key). */
export function canStoreToken(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
}

/** Returns whether the token will still be there after a restart. */
export function saveToken(token: string): { persisted: boolean } {
  memoryToken = token;
  if (!canStoreToken()) {
    fs.rmSync(tokenFile(), { force: true });
    return { persisted: false };
  }
  fs.writeFileSync(tokenFile(), safeStorage.encryptString(token), { mode: 0o600 });
  return { persisted: true };
}

export function getToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    if (!canStoreToken() || !fs.existsSync(tokenFile())) return null;
    memoryToken = safeStorage.decryptString(fs.readFileSync(tokenFile()));
    return memoryToken;
  } catch (err) {
    console.error('The stored WhatsApp token could not be read:', (err as Error).message);
    return null;
  }
}

export function clearToken(): void {
  memoryToken = null;
  fs.rmSync(tokenFile(), { force: true });
}
