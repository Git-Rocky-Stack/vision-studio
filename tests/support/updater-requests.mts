/**
 * Runs the app's updater service with the real electron-updater, and prints every request it makes.
 *
 * Started in a process of its own (`electron/services/updater-identity.test.ts`), because the
 * package picks its updater once, by the system. Only Electron is a stand-in, and with it the
 * network: it answers as updates.vision-studio-x.com does for a release 9.9.9. The arguments are
 * the address of `updater.ts`, the system, and an empty folder for everything that is written.
 */
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { join } from 'node:path';
import { Readable } from 'node:stream';

const [updaterUrl = '', platform = '', folder = ''] = process.argv.slice(2);
const FEED = `https://updates.vision-studio-x.com/${platform === 'win32' ? 'win' : 'linux'}/`;
const content = 'the new version';
const sha512 = createHash('sha512').update(content).digest('base64');

Object.defineProperty(process, 'platform', { value: platform });
Object.defineProperty(process, 'resourcesPath', { value: join(folder, 'resources') });
process.env.LOCALAPPDATA = process.env.XDG_CACHE_HOME = join(folder, 'cache');
process.env.HOME = process.env.USERPROFILE = folder;
process.env.APPIMAGE = join(folder, 'Vision-Studio-4.0.5-x86_64.AppImage');
writeFileSync(process.env.APPIMAGE, 'the old version');
mkdirSync(process.resourcesPath);
writeFileSync(
  join(process.resourcesPath, 'app-update.yml'),
  `provider: generic\nurl: ${FEED}\nuseMultipleRangeRequest: false\nupdaterCacheDirName: vision-studio-updater\n`,
);

/** The feeds have the shape of the published ones: on Windows a small installer and a package. */
function feed(): string {
  const installer = platform === 'win32' ? 'Vision-Studio-9.9.9-Setup.exe' : 'Vision-Studio-9.9.9-x86_64.AppImage';
  const pack = 'vision-studio-9.9.9-x64.nsis.7z';
  const packages = ['x64', 'arm64'].map(
    (arch) => `  ${arch}:\n    size: ${content.length}\n    sha512: ${sha512}\n    path: ${pack}\n    file: ${pack}\n`,
  );
  return [
    `version: 9.9.9\nfiles:\n  - url: ${installer}\n    sha512: ${sha512}\n    size: ${content.length}\n`,
    `path: ${installer}\nsha512: ${sha512}\n`,
    platform === 'win32' ? `packages:\n${packages.join('')}` : '',
    `releaseDate: '2026-12-31T00:00:00.000Z'\n`,
  ].join('');
}

const nothing = () => undefined;
const requests: { url: string; headers: Record<string, unknown> }[] = [];

/** Electron's own request, as far as the package uses it. */
function request(options: { hostname: string; path: string; headers: Record<string, unknown> }) {
  const sent = Object.assign(new EventEmitter(), {
    abort: nothing,
    end: () => {
      const url = `https://${options.hostname}${options.path}`;
      requests.push({ url, headers: { ...options.headers } });
      const body = /\.yml(\?|$)/.test(url) ? feed() : content;
      const response = Readable.from([Buffer.from(body)], { objectMode: false });
      sent.emit('response', Object.assign(response, { statusCode: 200, headers: {} }));
    },
  });
  return sent;
}

const app = {
  isPackaged: true,
  whenReady: async () => undefined,
  getVersion: () => '4.0.5',
  getName: () => 'Vision Studio',
  getPath: () => join(folder, 'user-data'),
  getAppPath: () => folder,
  on: nothing,
  once: nothing,
  quit: nothing,
};
const electron = { app, net: { request }, session: { fromPartition: () => ({}) }, autoUpdater: { on: nothing } };
const loader = Module as unknown as { _load(id: string, ...rest: unknown[]): unknown };
const load = loader._load;
loader._load = (id, ...rest) => (id === 'electron' ? electron : load.call(loader, id, ...rest));

const { autoUpdater } = createRequire(updaterUrl)('electron-updater');
autoUpdater.logger = null;

const { createUpdaterService } = await import(updaterUrl);
const done = new EventEmitter();
const updater = createUpdaterService({
  autoUpdater,
  isPackaged: true,
  env: {},
  platform,
  getMainWindow: () => ({
    webContents: { send: (_channel: string, status: { state: string }) => done.emit(status.state, status) },
  }),
  logger: { log: nothing, warn: nothing, error: nothing },
});
updater.start();
const checks = [await updater.check(), await updater.check()];
const checked = requests.length;
const ended = new Promise((resolve) => {
  done.once('downloaded', resolve);
  done.once('error', resolve);
});
await updater.download();
const download = await ended;
console.log(JSON.stringify({ checks, checked, download, requests }));
process.exit(0);
