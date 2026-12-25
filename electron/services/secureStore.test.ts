import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Conf from 'conf';
import { createSecureStore, SettingsLockedError } from './secureStore';

// Electron 45 rejects with these exact messages and nothing else: no error
// code, and no `isTemporarilyUnavailable` property, whatever its docs say.
const TEMPORARILY_UNAVAILABLE = 'safeStorage.decryptStringAsync is temporarily unavailable. Please try again.';
const WRONG_KEY = 'Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.';

type StoreOptions = {
  defaults?: Record<string, unknown>;
  encryptionKey?: Buffer;
  name?: string;
};

const tmpDirs: string[] = [];

function createTempUserData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-store-'));
  tmpDirs.push(dir);
  return dir;
}

function asideFiles(userDataPath: string, name: string) {
  return fs.readdirSync(userDataPath).filter((entry) => entry.startsWith(name) && entry.includes('.unreadable-'));
}

function createSafeStorage(available = true, { shouldReEncrypt = false } = {}) {
  return {
    isAsyncEncryptionAvailable: vi.fn(async () => available),
    encryptStringAsync: vi.fn(async (plainText: string) => Buffer.from(`v10:${plainText}`, 'utf8')),
    decryptStringAsync: vi.fn(async (encrypted: Buffer) => ({
      result: encrypted.toString('utf8').replace(/^v10:/, ''),
      shouldReEncrypt,
    })),
  };
}

function createFakeStore(userDataPath: string) {
  const instances: Array<{
    options: StoreOptions;
    rewrites: number;
  }> = [];

  class FakeStore {
    options: StoreOptions;
    path: string;
    private currentStore: Record<string, unknown>;
    rewrites = 0;

    constructor(options: StoreOptions) {
      this.options = options;
      this.path = path.join(userDataPath, `${options.name ?? 'config'}.json`);
      this.currentStore = { ...(options.defaults ?? {}) };
      instances.push(this);
    }

    get store() {
      return this.currentStore;
    }

    set store(value: Record<string, unknown>) {
      this.rewrites += 1;
      this.currentStore = value;
      fs.writeFileSync(
        this.path,
        this.options.encryptionKey ? Buffer.from('encrypted-store') : JSON.stringify(value)
      );
    }

    get(key: string): unknown {
      return this.currentStore[key];
    }

    set(key: string, value: unknown): void {
      this.currentStore[key] = value;
    }

    clear(): void {
      this.currentStore = {};
    }
  }

  return { FakeStore, instances };
}

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('createSecureStore', () => {
  it('creates a safeStorage-protected encryption key and passes it to electron-store', async () => {
    const userDataPath = createTempUserData();
    const { FakeStore, instances } = createFakeStore(userDataPath);

    await createSecureStore({
      Store: FakeStore,
      safeStorage: createSafeStorage(),
      userDataPath,
      options: { defaults: { firstRun: true } },
    });

    expect(instances[0].options.encryptionKey).toBeInstanceOf(Buffer);
    expect(fs.existsSync(path.join(userDataPath, 'store-encryption-key'))).toBe(true);
  });

  const backupsIn = (dir: string) =>
    fs.readdirSync(dir).filter((file) => file.startsWith('config.json.plaintext-backup-'));

  it('backs up plaintext config before the encrypted rewrite, then removes the backup once verified', async () => {
    const userDataPath = createTempUserData();
    const configPath = path.join(userDataPath, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify({ firstRun: false }));
    const { FakeStore, instances } = createFakeStore(userDataPath);
    const backupsAtRewrite: string[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(FakeStore.prototype, 'store')!;
    Object.defineProperty(FakeStore.prototype, 'store', {
      ...descriptor,
      set(value: Record<string, unknown>) {
        for (const file of backupsIn(userDataPath)) {
          backupsAtRewrite.push(fs.readFileSync(path.join(userDataPath, file), 'utf8'));
        }
        descriptor.set!.call(this, value);
      },
    });

    await createSecureStore({
      Store: FakeStore,
      safeStorage: createSafeStorage(),
      userDataPath,
      options: { defaults: { firstRun: true } },
    });

    // The backup existed while the rewrite ran...
    expect(backupsAtRewrite).toEqual(['{"firstRun":false}']);
    expect(instances[0].rewrites).toBe(1);
    expect(fs.readFileSync(configPath, 'utf8')).toBe('encrypted-store');
    // ...and the plaintext copy of every secret is gone once the encrypted store reads back.
    expect(backupsIn(userDataPath)).toEqual([]);
  });

  it('removes plaintext backups an earlier launch left behind once the store is encrypted', async () => {
    const userDataPath = createTempUserData();
    fs.writeFileSync(path.join(userDataPath, 'config.json'), Buffer.from('encrypted-store'));
    fs.writeFileSync(path.join(userDataPath, 'config.json.plaintext-backup-1700000000000'), '{"secret":1}');
    fs.writeFileSync(path.join(userDataPath, 'unrelated.json'), '{}');
    const { FakeStore } = createFakeStore(userDataPath);

    await createSecureStore({
      Store: FakeStore,
      safeStorage: createSafeStorage(),
      userDataPath,
      options: { defaults: { firstRun: true } },
    });

    expect(backupsIn(userDataPath)).toEqual([]);
    expect(fs.existsSync(path.join(userDataPath, 'unrelated.json'))).toBe(true);
  });

  it('keeps the backups when the encrypted store cannot be read back', async () => {
    const userDataPath = createTempUserData();
    fs.writeFileSync(path.join(userDataPath, 'config.json'), Buffer.from('encrypted-store'));
    fs.writeFileSync(path.join(userDataPath, 'config.json.plaintext-backup-1700000000000'), '{"secret":1}');
    const { FakeStore } = createFakeStore(userDataPath);
    Object.defineProperty(FakeStore.prototype, 'store', {
      configurable: true,
      get() {
        throw new SyntaxError('Unexpected token in JSON');
      },
    });

    await createSecureStore({
      Store: FakeStore,
      safeStorage: createSafeStorage(),
      userDataPath,
      options: { defaults: { firstRun: true } },
    });

    expect(backupsIn(userDataPath)).toHaveLength(1);
  });

  it('keeps the backups while OS encryption is unavailable', async () => {
    const userDataPath = createTempUserData();
    fs.writeFileSync(path.join(userDataPath, 'config.json'), JSON.stringify({ firstRun: false }));
    fs.writeFileSync(path.join(userDataPath, 'config.json.plaintext-backup-1700000000000'), '{"secret":1}');
    const { FakeStore } = createFakeStore(userDataPath);

    await createSecureStore({
      Store: FakeStore,
      safeStorage: createSafeStorage(false),
      userDataPath,
      options: { defaults: { firstRun: true } },
    });

    expect(backupsIn(userDataPath)).toHaveLength(1);
  });

  it('falls back to plaintext without rewriting when OS encryption is unavailable', async () => {
    const userDataPath = createTempUserData();
    const configPath = path.join(userDataPath, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify({ firstRun: false }));
    const { FakeStore, instances } = createFakeStore(userDataPath);

    await createSecureStore({
      Store: FakeStore,
      safeStorage: createSafeStorage(false),
      userDataPath,
      options: { defaults: { firstRun: true } },
    });

    expect(instances[0].options.encryptionKey).toBeUndefined();
    expect(instances[0].rewrites).toBe(0);
    expect(fs.readFileSync(configPath, 'utf8')).toBe('{"firstRun":false}');
  });

  it('falls back to plaintext if backup cannot be created', async () => {
    const userDataPath = createTempUserData();
    const configPath = path.join(userDataPath, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify({ firstRun: false }));
    const { FakeStore, instances } = createFakeStore(userDataPath);
    const copyFileSync = vi.spyOn(fs, 'copyFileSync').mockImplementationOnce(() => {
      throw new Error('disk full');
    });

    try {
      await createSecureStore({
        Store: FakeStore,
        safeStorage: createSafeStorage(),
        userDataPath,
        options: { defaults: { firstRun: true } },
      });
    } finally {
      copyFileSync.mockRestore();
    }

    expect(instances[0].options.encryptionKey).toBeUndefined();
    expect(instances[0].rewrites).toBe(0);
    expect(fs.readFileSync(configPath, 'utf8')).toBe('{"firstRun":false}');
  });
  describe('async safeStorage (Electron 45+)', () => {
    const keyPathIn = (dir: string) => path.join(dir, 'store-encryption-key');

    it('reads back a key the deprecated sync encryptString wrote, with the same bytes', async () => {
      const userDataPath = createTempUserData();
      const key = Buffer.alloc(32, 7);
      // Same on-disk format the sync API produced: base64 of the encrypted base64 key.
      fs.writeFileSync(keyPathIn(userDataPath), Buffer.from(`v10:${key.toString('base64')}`).toString('base64'));
      const { FakeStore, instances } = createFakeStore(userDataPath);

      await createSecureStore({ Store: FakeStore, safeStorage: createSafeStorage(), userDataPath, options: {} });

      expect(instances[0].options.encryptionKey).toEqual(key);
    });

    it('re-encrypts and persists the store key when the OS asks for it, keeping the same key', async () => {
      const userDataPath = createTempUserData();
      const key = Buffer.alloc(32, 9);
      fs.writeFileSync(keyPathIn(userDataPath), Buffer.from(`legacy:${key.toString('base64')}`).toString('base64'));
      const safeStorage = {
        isAsyncEncryptionAvailable: vi.fn(async () => true),
        encryptStringAsync: vi.fn(async (plainText: string) => Buffer.from(`v10:${plainText}`, 'utf8')),
        decryptStringAsync: vi.fn(async (encrypted: Buffer) => {
          const text = encrypted.toString('utf8');
          return { result: text.replace(/^(legacy|v10):/, ''), shouldReEncrypt: text.startsWith('legacy:') };
        }),
      };
      const { FakeStore, instances } = createFakeStore(userDataPath);

      await createSecureStore({ Store: FakeStore, safeStorage, userDataPath, options: {} });

      expect(instances[0].options.encryptionKey).toEqual(key);
      expect(safeStorage.encryptStringAsync).toHaveBeenCalledWith(key.toString('base64'));
      expect(Buffer.from(fs.readFileSync(keyPathIn(userDataPath), 'utf8'), 'base64').toString('utf8')).toBe(
        `v10:${key.toString('base64')}`,
      );
      // No temp file is left beside the key.
      expect(fs.readdirSync(userDataPath).filter((file) => file.includes('.tmp-'))).toEqual([]);
    });

    it('keeps using the key for this launch when re-encrypting it fails', async () => {
      const userDataPath = createTempUserData();
      const key = Buffer.alloc(32, 3);
      const original = Buffer.from(`v10:${key.toString('base64')}`).toString('base64');
      fs.writeFileSync(keyPathIn(userDataPath), original);
      const safeStorage = createSafeStorage(true, { shouldReEncrypt: true });
      safeStorage.encryptStringAsync.mockRejectedValueOnce(new Error('keychain locked'));
      const logger = { warn: vi.fn() };
      const { FakeStore, instances } = createFakeStore(userDataPath);

      await createSecureStore({ Store: FakeStore, safeStorage, userDataPath, logger, options: {} });

      expect(instances[0].options.encryptionKey).toEqual(key);
      expect(fs.readFileSync(keyPathIn(userDataPath), 'utf8')).toBe(original);
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Could not re-encrypt'));
    });

    it('does not rewrite the key file when no re-encryption is requested', async () => {
      const userDataPath = createTempUserData();
      const { FakeStore } = createFakeStore(userDataPath);
      const safeStorage = createSafeStorage();
      await createSecureStore({ Store: FakeStore, safeStorage, userDataPath, options: {} });
      safeStorage.encryptStringAsync.mockClear();

      await createSecureStore({ Store: FakeStore, safeStorage, userDataPath, options: {} });

      expect(safeStorage.decryptStringAsync).toHaveBeenCalledTimes(1);
      expect(safeStorage.encryptStringAsync).not.toHaveBeenCalled();
    });

    it('stays plaintext when the availability probe rejects', async () => {
      const userDataPath = createTempUserData();
      const safeStorage = createSafeStorage();
      safeStorage.isAsyncEncryptionAvailable.mockRejectedValueOnce(new Error('no keyring'));
      const { FakeStore, instances } = createFakeStore(userDataPath);

      await createSecureStore({ Store: FakeStore, safeStorage, userDataPath, options: {} });

      expect(instances[0].options.encryptionKey).toBeUndefined();
      expect(fs.existsSync(keyPathIn(userDataPath))).toBe(false);
    });

    it('replaces a key the OS can no longer unlock, and keeps the old file', async () => {
      const userDataPath = createTempUserData();
      fs.writeFileSync(keyPathIn(userDataPath), 'garbage');
      const safeStorage = createSafeStorage();
      safeStorage.decryptStringAsync.mockRejectedValueOnce(new Error('bad key'));
      const { FakeStore, instances } = createFakeStore(userDataPath);

      await createSecureStore({ Store: FakeStore, safeStorage, userDataPath, options: {} });

      expect(instances[0].options.encryptionKey).toBeInstanceOf(Buffer);
      expect(fs.readFileSync(keyPathIn(userDataPath), 'utf8')).not.toBe('garbage');
      expect(asideFiles(userDataPath, 'store-encryption-key')).toHaveLength(1);
    });
  });

  // Killed within about ten seconds of its first start, the app has its store
  // key on disk but Chromium has not yet saved the OS key that unlocks it. The
  // app then failed every later start with "config.json is not valid JSON".
  // These use the real settings library, whose errors are the point.
  describe('a settings file that can never be read again', () => {
    class RealStore extends Conf<Record<string, unknown>> {
      constructor(options: Record<string, unknown>) {
        super({ ...options, cwd: realStoreDir } as never);
      }
    }
    let realStoreDir = '';
    const Store = RealStore as unknown as Parameters<typeof createSecureStore>[0]['Store'];
    const options = { defaults: { theme: 'dark' } };

    async function seedEncryptedSettings() {
      realStoreDir = createTempUserData();
      const store = await createSecureStore({
        Store, safeStorage: createSafeStorage(), userDataPath: realStoreDir, options,
      });
      store.set('theme' as never, 'light' as never);
      return realStoreDir;
    }

    it('starts with defaults, keeps the old file and reports it', async () => {
      const userDataPath = await seedEncryptedSettings();
      const oldBytes = fs.readFileSync(path.join(userDataPath, 'config.json'));
      const safeStorage = createSafeStorage();
      safeStorage.decryptStringAsync.mockRejectedValueOnce(new Error(WRONG_KEY));
      const onSettingsReset = vi.fn();

      const store = await createSecureStore({ Store, safeStorage, userDataPath, options, onSettingsReset });

      expect(store.get('theme' as never)).toBe('dark');
      const [aside] = asideFiles(userDataPath, 'config.json');
      expect(fs.readFileSync(path.join(userDataPath, aside))).toEqual(oldBytes);
      expect(onSettingsReset).toHaveBeenCalledWith(path.join(userDataPath, aside));

      // The key that opens the old file is kept under the same stamp.
      const [keyAside] = asideFiles(userDataPath, 'store-encryption-key');
      expect(keyAside.split('.unreadable-')[1]).toBe(aside.split('.unreadable-')[1]);

      // The next start is an ordinary one: same key, settings kept.
      store.set('theme' as never, 'light' as never);
      const next = await createSecureStore({ Store, safeStorage: createSafeStorage(), userDataPath, options });
      expect(next.get('theme' as never)).toBe('light');
    });

    it('recovers from a key file a power cut left full of zeros', async () => {
      const userDataPath = await seedEncryptedSettings();
      fs.writeFileSync(path.join(userDataPath, 'store-encryption-key'), Buffer.alloc(64));

      const store = await createSecureStore({ Store, safeStorage: createSafeStorage(), userDataPath, options });

      expect(store.get('theme' as never)).toBe('dark');
      expect(asideFiles(userDataPath, 'store-encryption-key')).toHaveLength(1);
      expect(asideFiles(userDataPath, 'config.json')).toHaveLength(1);
    });

    // A rejected decryption alone does not prove the key is lost. Replacing it
    // then would leave the app on default settings even after the keychain is back.
    describe('while the key may still be good', () => {
      type FakeSafeStorage = ReturnType<typeof createSafeStorage>;
      const cases: Array<[string, (safeStorage: FakeSafeStorage) => void]> = [
        ['the keychain is temporarily unavailable', (safeStorage) => {
          safeStorage.decryptStringAsync.mockRejectedValue(new Error(TEMPORARILY_UNAVAILABLE));
        }],
        ['the failure is not one Electron documents', (safeStorage) => {
          safeStorage.decryptStringAsync.mockRejectedValue(new Error('Access is denied.'));
        }],
        ['the keychain cannot encrypt either', (safeStorage) => {
          safeStorage.decryptStringAsync.mockRejectedValue(new Error(WRONG_KEY));
          safeStorage.encryptStringAsync.mockRejectedValue(new Error('Error while encrypting the text'));
        }],
        ['the keychain cannot read back what it just encrypted', (safeStorage) => {
          safeStorage.decryptStringAsync.mockRejectedValue(new Error(WRONG_KEY));
        }],
        ['another key provider answers than the one that made the key', (safeStorage) => {
          safeStorage.encryptStringAsync.mockImplementation(async (text: string) => Buffer.from(`v11:${text}`));
          safeStorage.decryptStringAsync.mockImplementation(async (encrypted: Buffer) => {
            const text = encrypted.toString('utf8');
            if (!text.startsWith('v11:')) throw new Error(WRONG_KEY);
            return { result: text.slice(4), shouldReEncrypt: false };
          });
        }],
      ];

      it.each(cases)('changes no file and keeps the settings when %s', async (_name, breakKeychain) => {
        const userDataPath = await seedEncryptedSettings();
        const snapshot = () =>
          Object.fromEntries(
            fs.readdirSync(userDataPath).map((name) => [name, fs.readFileSync(path.join(userDataPath, name), 'hex')]),
          );
        const before = snapshot();
        const safeStorage = createSafeStorage();
        breakKeychain(safeStorage);
        const onSettingsReset = vi.fn();

        await expect(
          createSecureStore({ Store, safeStorage, userDataPath, options, onSettingsReset }),
        ).rejects.toBeInstanceOf(SettingsLockedError);

        expect(snapshot()).toEqual(before);
        expect(onSettingsReset).not.toHaveBeenCalled();
        const healthy = await createSecureStore({ Store, safeStorage: createSafeStorage(), userDataPath, options });
        expect(healthy.get('theme' as never)).toBe('light');
      });

      // The file starts with a random IV, so about 1 save in 128 starts like JSON.
      it.each(['{', '['])('knows an encrypted file that happens to start with %s', async (firstCharacter) => {
        const randomBytes = crypto.randomBytes;
        const spy = vi.spyOn(crypto, 'randomBytes').mockImplementation(((size: number) => {
          const bytes = randomBytes(size);
          if (size === 16) bytes.write(firstCharacter);
          return bytes;
        }) as typeof crypto.randomBytes);
        let userDataPath: string;
        try {
          userDataPath = await seedEncryptedSettings();
        } finally {
          spy.mockRestore();
        }
        const before = fs.readFileSync(path.join(userDataPath, 'config.json'));
        expect(before.toString('latin1', 0, 1)).toBe(firstCharacter);

        await expect(
          createSecureStore({ Store, safeStorage: createSafeStorage(false), userDataPath, options }),
        ).rejects.toBeInstanceOf(SettingsLockedError);

        expect(fs.readFileSync(path.join(userDataPath, 'config.json'))).toEqual(before);
      });

      it('changes no file when the key file cannot be read', async () => {
        const userDataPath = await seedEncryptedSettings();
        const keyPath = path.join(userDataPath, 'store-encryption-key');
        const readFileSync = fs.readFileSync;
        const spy = vi.spyOn(fs, 'readFileSync').mockImplementation(((...args: Parameters<typeof fs.readFileSync>) => {
          if (args[0] === keyPath) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
          return readFileSync(...args);
        }) as typeof fs.readFileSync);
        try {
          await expect(
            createSecureStore({ Store, safeStorage: createSafeStorage(), userDataPath, options }),
          ).rejects.toBeInstanceOf(SettingsLockedError);
        } finally {
          spy.mockRestore();
        }
        expect(fs.readdirSync(userDataPath).filter((name) => name.includes('.unreadable-'))).toEqual([]);
      });

      it.each([
        ['locked', true],
        ['unavailable', false],
      ])('starts over only when the user asks for it, with the keychain %s', async (_name, available) => {
        const userDataPath = await seedEncryptedSettings();
        const safeStorage = createSafeStorage(available);
        safeStorage.decryptStringAsync.mockRejectedValueOnce(new Error(TEMPORARILY_UNAVAILABLE));
        const onSettingsReset = vi.fn();

        const store = await createSecureStore({
          Store, safeStorage, userDataPath, options, onSettingsReset, resetLockedSettings: true,
        });

        expect(store.get('theme' as never)).toBe('dark');
        const [key] = asideFiles(userDataPath, 'store-encryption-key');
        const [config] = asideFiles(userDataPath, 'config.json');
        expect(key.split('.unreadable-')[1]).toBe(config.split('.unreadable-')[1]);
        expect(onSettingsReset).toHaveBeenCalledWith(path.join(userDataPath, config));

        // Put back together, the pair opens the old settings.
        fs.renameSync(path.join(userDataPath, key), path.join(userDataPath, 'store-encryption-key'));
        fs.renameSync(path.join(userDataPath, config), path.join(userDataPath, 'config.json'));
        const restored = await createSecureStore({ Store, safeStorage: createSafeStorage(), userDataPath, options });
        expect(restored.get('theme' as never)).toBe('light');
      });
    });

    it('recovers from a file a power cut left full of zeros', async () => {
      const userDataPath = await seedEncryptedSettings();
      fs.writeFileSync(path.join(userDataPath, 'config.json'), Buffer.alloc(512));
      const onSettingsReset = vi.fn();

      const store = await createSecureStore({
        Store, safeStorage: createSafeStorage(), userDataPath, options, onSettingsReset,
      });

      expect(store.get('theme' as never)).toBe('dark');
      expect(onSettingsReset).toHaveBeenCalledTimes(1);
    });

    it('leaves the files alone while the OS keychain is unavailable, and says what to do', async () => {
      const userDataPath = await seedEncryptedSettings();
      const before = fs.readFileSync(path.join(userDataPath, 'config.json'));

      await expect(
        createSecureStore({ Store, safeStorage: createSafeStorage(false), userDataPath, options }),
      ).rejects.toBeInstanceOf(SettingsLockedError);

      expect(fs.readFileSync(path.join(userDataPath, 'config.json'))).toEqual(before);
      expect(asideFiles(userDataPath, '')).toEqual([]);
      const later = await createSecureStore({ Store, safeStorage: createSafeStorage(), userDataPath, options });
      expect(later.get('theme' as never)).toBe('light');
    });

    it('recovers a damaged file on a system that never had a keychain', async () => {
      realStoreDir = createTempUserData();
      fs.writeFileSync(path.join(realStoreDir, 'config.json'), Buffer.alloc(512));

      const store = await createSecureStore({
        Store, safeStorage: createSafeStorage(false), userDataPath: realStoreDir, options,
      });

      expect(store.get('theme' as never)).toBe('dark');
      expect(asideFiles(realStoreDir, 'config.json')).toHaveLength(1);
    });

    it('keeps settings that open normally', async () => {
      const userDataPath = await seedEncryptedSettings();
      const onSettingsReset = vi.fn();
      const store = await createSecureStore({
        Store, safeStorage: createSafeStorage(), userDataPath, options, onSettingsReset,
      });
      expect(store.get('theme' as never)).toBe('light');
      expect(onSettingsReset).not.toHaveBeenCalled();
    });
  });
});
