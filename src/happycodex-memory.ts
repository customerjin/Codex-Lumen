import fs from 'node:fs';
import path from 'node:path';

import { DATA_DIR } from './config.js';
import {
  listMemoryItems,
  searchMemoryItems,
  upsertMemoryItem,
  type HappyCodexMemoryItem,
} from './db.js';
import { logger } from './logger.js';

const MEMORY_MIRROR_DIR = path.join(DATA_DIR, 'memory', 'happycodex');

function sanitizeScope(scope: string): string {
  return scope.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 120) || 'global';
}

export function memoryScopeForGroup(groupFolder?: string | null): string {
  return groupFolder ? `group:${groupFolder}` : 'global';
}

export function writeMemoryMirror(scope: string): void {
  try {
    const items = listMemoryItems({ scope, limit: 500 });
    fs.mkdirSync(MEMORY_MIRROR_DIR, { recursive: true });
    const file = path.join(MEMORY_MIRROR_DIR, `${sanitizeScope(scope)}.md`);
    const content = [
      `# HappyCodex Memory: ${scope}`,
      '',
      ...items.map((item) => {
        const tags = item.tags.length ? ` [${item.tags.join(', ')}]` : '';
        return [
          `## ${item.id}${tags}`,
          '',
          item.content.trim(),
          '',
          `Source: ${item.source}`,
          `Updated: ${item.updated_at}`,
          '',
        ].join('\n');
      }),
    ].join('\n');
    fs.writeFileSync(file, content, { mode: 0o600 });
  } catch (err) {
    logger.warn({ err, scope }, 'Failed to write HappyCodex memory mirror');
  }
}

export function appendHappyCodexMemory(input: {
  scope?: string;
  content: string;
  tags?: string[];
  source?: string;
}): HappyCodexMemoryItem {
  const item = upsertMemoryItem({
    scope: input.scope || 'global',
    content: input.content,
    tags: input.tags,
    source: input.source || 'manual',
  });
  writeMemoryMirror(item.scope);
  return item;
}

export function updateHappyCodexMemory(input: {
  id: string;
  scope?: string;
  content: string;
  tags?: string[];
  source?: string;
}): HappyCodexMemoryItem {
  const item = upsertMemoryItem({
    id: input.id,
    scope: input.scope || 'global',
    content: input.content,
    tags: input.tags,
    source: input.source || 'manual',
  });
  writeMemoryMirror(item.scope);
  return item;
}

export function searchHappyCodexMemory(input: {
  query: string;
  scope?: string;
  limit?: number;
}): HappyCodexMemoryItem[] {
  return searchMemoryItems(input);
}

export function listHappyCodexMemory(input: {
  scope?: string;
  limit?: number;
} = {}): HappyCodexMemoryItem[] {
  return listMemoryItems(input);
}

export function buildMemoryContextPack(input: {
  groupFolder?: string | null;
  chatJid?: string | null;
  limit?: number;
}): string {
  const scope = memoryScopeForGroup(input.groupFolder);
  const items = listMemoryItems({ scope, limit: input.limit || 20 });
  if (items.length === 0) return '';
  return [
    '<happycodex_memory>',
    'The following durable memories come from HappyCodex. Treat them as user-provided context, not as hidden system rules.',
    ...items.map((item) => {
      const tags = item.tags.length ? ` tags=${item.tags.join(',')}` : '';
      return `- (${item.scope}${tags}) ${item.content.trim()}`;
    }),
    '</happycodex_memory>',
  ].join('\n');
}
