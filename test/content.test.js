import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { bannedWord } from '../v2/pdf-format.mjs';

test('the root calculator does not mention forbidden topics', () => {
  const root = new URL('../v2/', import.meta.url);
  const files = readdirSync(root).filter((name) => /\.(html|css|js|mjs)$/.test(name) && name !== 'pdf-format.mjs');
  const hits = [];
  for (const name of files) {
    const text = readFileSync(join(root.pathname, name), 'utf8');
    const word = bannedWord(text);
    if (word) hits.push(`${name}: ${word}`);
  }
  assert.deepEqual(hits, []);
});
