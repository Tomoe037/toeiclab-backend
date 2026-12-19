import { homedir } from 'node:os';
import { Injectable } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { AudioStorageProvider } from './media.types';

export const AUDIO_STORAGE = Symbol('AUDIO_STORAGE');

const SAFE_KEY = /^[a-zA-Z0-9._/-]+$/;

@Injectable()
export class LocalAudioStorageService implements AudioStorageProvider {
  private readonly baseDir: string;

  constructor() {
    this.baseDir = path.resolve(
      process.env.MEDIA_STORAGE_DIR ||
        path.join(homedir(), '.toeiclab', 'private-media'),
    );
  }

  async save(
    key: string,
    data: Buffer,
    mimeType: string,
  ): Promise<{ storageKey: string; sizeBytes: number }> {
    const safeKey = this.validateKey(key);
    const fullPath = this.resolveSafePath(safeKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    if (mimeType !== 'audio/wav') throw Error('Unsupported format');
    try {
      await fs.writeFile(fullPath, data, { flag: 'wx', mode: 0o600 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST')
        await this.remove(key);
      throw e;
    }
    return { storageKey: safeKey, sizeBytes: data.length };
  }

  async read(
    storageKey: string,
  ): Promise<{ data: Buffer; mimeType: string } | null> {
    const safeKey = this.validateKey(storageKey);
    const fullPath = this.resolveSafePath(safeKey);
    try {
      const data = await fs.readFile(fullPath);
      let mimeType = 'audio/wav';
      try {
        const metaRaw = await fs.readFile(`${fullPath}.meta.json`, 'utf8');
        const parsed = JSON.parse(metaRaw) as { mimeType?: string };
        if (typeof parsed.mimeType === 'string') {
          mimeType = parsed.mimeType;
        }
      } catch {
        // default to audio/wav
      }
      return { data, mimeType };
    } catch {
      return null;
    }
  }

  async remove(key: string) {
    await fs.rm(this.resolveSafePath(this.validateKey(key)), { force: true });
  }
  async exists(storageKey: string): Promise<boolean> {
    const safeKey = this.validateKey(storageKey);
    const fullPath = this.resolveSafePath(safeKey);
    try {
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  private validateKey(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!SAFE_KEY.test(normalized) || normalized.includes('..')) {
      throw new Error('Invalid media storage key.');
    }
    return normalized;
  }

  private resolveSafePath(safeKey: string): string {
    const resolved = path.resolve(this.baseDir, safeKey);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Media path escapes storage root.');
    }
    return resolved;
  }
}
