/**
 * Types for host-models-core.cjs, which plain node runs. Hand-written for the
 * reason given in publish-r2-core.d.cts; the tests call the real module.
 */
import type { Readable } from 'node:stream';

/** One file the model server must hold. */
export interface HostedFile {
  id: string;
  key: string;
  url: string;
  source: string;
  sha256: string;
  bytes: number;
}

export interface HostedLicence {
  id: string;
  textFile: string;
  licenceKey: string;
  noticeKey: string;
  notice: string;
}

export interface ModelStore {
  head(key: string): Promise<{ bytes: number; sha256?: string } | null>;
  read(key: string): Promise<AsyncIterable<Uint8Array>>;
  upload(key: string, body: Readable, sha256: string): Promise<void>;
}

export declare function planHosting(
  manifest: { auto_set: object[] },
  sources: Record<string, Record<string, string>>,
): HostedFile[];

export declare function planLicences(
  manifest: { auto_set: object[] },
  texts: { licenses: object; model_texts: Record<string, string> },
): HostedLicence[];

export declare function hostFile(
  file: HostedFile,
  store: ModelStore,
  open: (url: string) => Promise<AsyncIterable<Uint8Array>>,
): Promise<'uploaded' | 'present'>;

export declare function checkPublic(
  files: Pick<HostedFile, 'url' | 'bytes'>[],
  head: (url: string) => Promise<{ status: number; bytes: number }>,
): Promise<string[]>;
