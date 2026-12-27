import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { isAsyncEncryptionAvailable, type AsyncSafeStorageLike } from './asyncSafeStorage';

const KEY_FILE_NAME = 'store-encryption-key';
const STORE_KEY_BYTES = 32;
const DEFAULT_STORE_NAME = 'config';
const DEFAULT_FILE_EXTENSION = 'json';

type LoggerLike = {
  warn: (...args: unknown[]) => void;
};

type StoreInstance<T extends object> = {
  store: T;
  get: <K extends keyof T>(key: K) => T[K];
  set: <K extends keyof T>(key: K, value: T[K]) => void;
  clear: () => void;
};

type StoreConstructor<T extends object> = new (
  options: Record<string, unknown>
) => StoreInstance<T>;

type SecureStoreOptions<T extends object> = Record<string, unknown> & {
  defaults?: T;
  fileExtension?: string;
  name?: string;
};

type CreateSecureStoreParams<T extends object> = {
  Store: StoreConstructor<T>;
  options: SecureStoreOptions<T>;
  safeStorage: AsyncSafeStorageLike;
  userDataPath: string;
  logger?: LoggerLike;
  /**
   * Called when the saved settings could not be read and the store started
   * over from its defaults, with the path the old file was kept at.
   */
  onSettingsReset?: (keptAt: string) => void;
  /**
   * The user chose to start over instead of waiting for the keychain: put the
   * locked key and settings aside, where SettingsLockedError would be thrown.
   */
  resetLockedSettings?: boolean;
};

/**
 * The settings are encrypted, and the system keychain did not unlock them this
 * time. Nothing on disk was changed: they open again once the keychain does.
 */
export class SettingsLockedError extends Error {
  constructor(options?: ErrorOptions) {
    super(
      'Your settings are encrypted and the system keychain did not unlock them. Unlock it, then start Vision Studio again.',
      options,
    );
    this.name = 'SettingsLockedError';
  }
}

const noopLogger: LoggerLike = {
  warn: () => undefined,
};

function getConfigPath(userDataPath: string, options: SecureStoreOptions<object>) {
  const storeName = options.name ?? DEFAULT_STORE_NAME;
  const extension = options.fileExtension ?? DEFAULT_FILE_EXTENSION;
  return path.join(userDataPath, `${storeName}.${extension}`);
}

function isProbablyPlainJson(configPath: string) {
  if (!fs.existsSync(configPath)) {
    return false;
  }

  // The first character alone does not tell: an encrypted file starts with
  // random bytes, and about 1 in 128 starts with one of these. Random bytes
  // are not UTF-8 text all the way through, though, and JSON always is.
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(configPath)).trimStart();
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
  return text.startsWith('{') || text.startsWith('[');
}

const PLAINTEXT_BACKUP_MARKER = '.plaintext-backup-';

function backupPlaintextConfig(configPath: string) {
  const backupPath = `${configPath}${PLAINTEXT_BACKUP_MARKER}${Date.now()}`;
  fs.copyFileSync(configPath, backupPath, fs.constants.COPYFILE_EXCL);
  return backupPath;
}

/**
 * Whether the config on disk is encrypted AND readable with this launch's key:
 * not plain JSON, and the store reads back without throwing (electron-store's
 * `store` getter re-reads and decrypts the file on every access).
 */
function isEncryptedAndReadable<T extends object>(configPath: string, store: StoreInstance<T>) {
  if (!fs.existsSync(configPath) || isProbablyPlainJson(configPath)) {
    return false;
  }
  try {
    void store.store;
    return true;
  } catch {
    return false;
  }
}

/**
 * The plaintext backups hold every secret the store had before encryption.
 * Once the encrypted store is verified readable they are only a liability, so
 * they are removed - including any left behind by an earlier launch.
 */
function removePlaintextBackups(configPath: string, logger: LoggerLike) {
  const directory = path.dirname(configPath);
  const prefix = `${path.basename(configPath)}${PLAINTEXT_BACKUP_MARKER}`;
  let entries: string[];
  try {
    entries = fs.readdirSync(directory);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.startsWith(prefix)) {
      continue;
    }
    try {
      fs.rmSync(path.join(directory, entry), { force: true });
    } catch {
      logger.warn(`[Store] Could not remove the plaintext config backup ${entry}; delete it manually.`);
    }
  }
}

/**
 * Replace the key file without ever leaving a truncated one behind: a torn
 * key file would make the encrypted store unreadable on the next launch.
 */
function writeKeyFileAtomically(keyPath: string, encryptedKey: Buffer) {
  const tempPath = `${keyPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tempPath, encryptedKey.toString('base64'), { mode: 0o600 });
    fs.renameSync(tempPath, keyPath);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

/**
 * Move a file that cannot be read out of the way, without deleting it. A key
 * and the settings it opens share one stamp, so the pair can be put back.
 */
function setAside(filePath: string, stamp: number) {
  const keptAt = `${filePath}.unreadable-${stamp}`;
  fs.renameSync(filePath, keptAt);
  return keptAt;
}

/**
 * How Electron reports ciphertext that its OS key does not open. A keychain
 * that is only unavailable for now rejects with another message; neither error
 * carries a code or a property to tell them apart.
 */
const CIPHERTEXT_REJECTED = 'Error while decrypting the ciphertext';

/** The key provider that made a ciphertext ("v10", "v11"), or null if none did. */
function providerTagOf(ciphertext: Buffer) {
  return /^v\d\d/.exec(ciphertext.toString('latin1', 0, 3))?.[0] ?? null;
}

/**
 * Whether a wrapped key can never be opened again: it is damaged, or the OS
 * keychain works but holds another key than the one that wrapped it. That is
 * so when the profile moved to another account or PC, or when the app was
 * killed on its first start, before Chromium saved the OS key (about ten
 * seconds). Any other failure may pass, so it is not proof.
 */
async function isKeyLost(encryptedKey: Buffer, error: unknown, safeStorage: AsyncSafeStorageLike) {
  const provider = providerTagOf(encryptedKey);
  if (!provider) {
    return true;
  }
  if (!(error instanceof Error) || !error.message.startsWith(CIPHERTEXT_REJECTED)) {
    return false;
  }
  try {
    const probe = await safeStorage.encryptStringAsync(KEY_FILE_NAME);
    return providerTagOf(probe) === provider && (await safeStorage.decryptStringAsync(probe)).result === KEY_FILE_NAME;
  } catch {
    return false;
  }
}

type UnwrappedKey = { result: string; shouldReEncrypt: boolean };

/** The stored key, or null when it is lost for good. Throws SettingsLockedError when it may not be. */
async function unwrapStoredKey(keyPath: string, safeStorage: AsyncSafeStorageLike): Promise<UnwrappedKey | null> {
  let encryptedKey: Buffer;
  try {
    encryptedKey = Buffer.from(fs.readFileSync(keyPath, 'utf8'), 'base64');
  } catch (error) {
    throw new SettingsLockedError({ cause: error });
  }
  try {
    const decrypted = await safeStorage.decryptStringAsync(encryptedKey);
    // An emptied or zeroed file decrypts to an empty string, not an error.
    return Buffer.from(decrypted.result, 'base64').length === STORE_KEY_BYTES ? decrypted : null;
  } catch (error) {
    if (await isKeyLost(encryptedKey, error, safeStorage)) {
      return null;
    }
    throw new SettingsLockedError({ cause: error });
  }
}

async function getOrCreateEncryptionKey(
  userDataPath: string,
  safeStorage: AsyncSafeStorageLike,
  logger: LoggerLike,
  { resetLocked, stamp }: { resetLocked: boolean; stamp: number }
): Promise<Buffer | null> {
  if (!(await isAsyncEncryptionAvailable(safeStorage))) {
    logger.warn('[Store] OS encryption is unavailable; keeping electron-store plaintext for this launch.');
    return null;
  }

  fs.mkdirSync(userDataPath, { recursive: true });
  const keyPath = path.join(userDataPath, KEY_FILE_NAME);

  let decrypted: UnwrappedKey | null = null;
  if (fs.existsSync(keyPath)) {
    try {
      decrypted = await unwrapStoredKey(keyPath, safeStorage);
    } catch (error) {
      if (!resetLocked) {
        throw error;
      }
    }
    if (!decrypted) {
      logger.warn('[Store] Could not decrypt the existing store encryption key; keeping it aside and making a new one.');
      setAside(keyPath, stamp);
    }
  }

  if (decrypted) {
    // The OS rotated its key (or offers a stronger one): re-wrap the same
    // store key so the next launch reads it with the current one. The store
    // key itself never changes, so a failure here costs nothing this launch.
    if (decrypted.shouldReEncrypt) {
      try {
        writeKeyFileAtomically(keyPath, await safeStorage.encryptStringAsync(decrypted.result));
      } catch {
        logger.warn('[Store] Could not re-encrypt the store encryption key; it stays readable with the previous OS key.');
      }
    }
    return Buffer.from(decrypted.result, 'base64');
  }

  const key = crypto.randomBytes(STORE_KEY_BYTES);
  const encryptedKey = await safeStorage.encryptStringAsync(key.toString('base64'));
  writeKeyFileAtomically(keyPath, encryptedKey);
  return key;
}

/**
 * electron-store encrypted with a random key that the OS keychain protects
 * (safeStorage). Call only after the app's 'ready' event: before it,
 * safeStorage.isAsyncEncryptionAvailable() resolves false on Windows and
 * Linux and the store silently stays plaintext.
 *
 * Settings that can never be read again are kept aside and replaced by the
 * defaults (onSettingsReset). Settings the keychain merely did not unlock are
 * left alone: that throws SettingsLockedError.
 */
export async function createSecureStore<T extends object>({
  Store,
  options,
  safeStorage,
  userDataPath,
  logger = noopLogger,
  onSettingsReset,
  resetLockedSettings = false,
}: CreateSecureStoreParams<T>): Promise<StoreInstance<T>> {
  const configPath = getConfigPath(userDataPath, options);
  const stamp = Date.now();
  const encryptionKey = await getOrCreateEncryptionKey(userDataPath, safeStorage, logger, {
    resetLocked: resetLockedSettings,
    stamp,
  });
  let shouldRewritePlaintextConfig = false;

  if (encryptionKey && isProbablyPlainJson(configPath)) {
    try {
      backupPlaintextConfig(configPath);
      shouldRewritePlaintextConfig = true;
    } catch {
      logger.warn('[Store] Could not back up plaintext config; keeping electron-store plaintext for this launch.');
      const store = new Store(options);
      return store;
    }
  }

  // Without the OS keychain an encrypted file reads as damaged. It is not, so
  // it stays where it is: the next start with the keychain unlocked reads it.
  const keyPath = path.join(userDataPath, KEY_FILE_NAME);
  if (!encryptionKey && fs.existsSync(keyPath) && fs.existsSync(configPath) && !isProbablyPlainJson(configPath)) {
    if (!resetLockedSettings) {
      throw new SettingsLockedError();
    }
    setAside(keyPath, stamp);
  }

  const openStore = () =>
    new Store({
      ...options,
      ...(encryptionKey ? { encryptionKey } : {}),
    });

  let store: StoreInstance<T>;
  try {
    store = openStore();
  } catch (error) {
    // A file that does not parse with this launch's key never will: it was
    // written with a lost key, or cut short by a power failure. Left in place
    // it would stop every later start.
    if (!(error instanceof SyntaxError) || !fs.existsSync(configPath)) {
      throw error;
    }
    const keptAt = setAside(configPath, stamp);
    logger.warn(`[Store] Could not read the saved settings; starting with the defaults. The old file is ${keptAt}`);
    store = openStore();
    onSettingsReset?.(keptAt);
  }

  if (encryptionKey && shouldRewritePlaintextConfig) {
    store.store = { ...store.store };
  }

  if (encryptionKey && isEncryptedAndReadable(configPath, store)) {
    removePlaintextBackups(configPath, logger);
  }

  return store;
}
