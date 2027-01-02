import { readFileSync, rmSync, existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import type { ObjectStorage } from '@/lib/storage/ports';

/**
 * 12-testing.md §3: presign returns /__fake/upload/<key>, which accepts PUT.
 *
 * Backed by the filesystem, not an in-memory Map: a `put()` from the `/__fake/upload/[...key]`
 * route handler and the later `get()` from the `completeUpload` server action are two separate
 * requests, and in a production Next.js build (`next start`, which `pnpm test:e2e` runs against)
 * they can be served by separately-bundled chunks that do not share one module's in-memory state
 * — an in-memory Map silently loses every object written this way, throwing "object not found" on
 * the very next request. The filesystem is the one thing every chunk in the same container shares.
 */
export class FakeStorage implements ObjectStorage {
  private readonly root = join(tmpdir(), 'hurbad-fake-storage');

  constructor(private readonly mediaHost: string) {}

  private pathFor(key: string): string {
    const resolved = resolve(this.root, key);
    if (resolved !== this.root && !resolved.startsWith(this.root + sep)) {
      throw new Error(`invalid storage key: ${key}`);
    }
    return resolved;
  }

  async presignUpload(key: string, _contentType: string, _maxBytes: number): Promise<{ url: string }> {
    return { url: `/__fake/upload/${key}` };
  }

  async presignDownload(key: string, expiresSeconds: number, downloadFilename?: string): Promise<string> {
    const qs = new URLSearchParams({ exp: String(expiresSeconds) });
    if (downloadFilename) qs.set('filename', downloadFilename);
    return `/__fake/download/${key}?${qs.toString()}`;
  }

  publicUrl(key: string): string {
    return `https://${this.mediaHost}/storage/v1/object/public/media/${key}`;
  }

  async put(key: string, body: Buffer, _contentType: string): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async get(key: string): Promise<Buffer> {
    try {
      return await readFile(this.pathFor(key));
    } catch {
      throw new Error(`object not found: ${key}`);
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  /* test helpers */
  read(key: string): Buffer | undefined {
    try {
      return readFileSync(this.pathFor(key));
    } catch {
      return undefined;
    }
  }
  keys(): string[] {
    if (!existsSync(this.root)) return [];
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else out.push(relative(this.root, full).split(sep).join('/'));
      }
    };
    walk(this.root);
    return out;
  }
  reset(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
