import type { Repository } from './repository';

export interface StateStore {
  readJson(path: string, options?: { maxBytes?: number }): Promise<unknown>;
  listJson(directory: string): Promise<string[]>;
  writeJson(path: string, value: unknown): Promise<void>;
}

export const fileStateStore: StateStore;

export function createStateStore(options: {
  root: string;
  repository: Pick<Repository, 'readState' | 'writeState' | 'listStateKeys'>;
}): StateStore;
