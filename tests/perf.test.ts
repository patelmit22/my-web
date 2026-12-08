import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { onIdle } from '../src/utils/idle';
import { readCache, setCacheStore, writeCache, type CacheStore } from '../src/utils/swr';

function memoryStore(): CacheStore {
  const saved = new Map<string, string>();
  return {
    get: key => saved.get(key) ?? null,
    set: (key, value) => { saved.set(key, value); }
  };
}

describe('short-lived read cache', () => {
  it('serves a fresh value and marks an older one stale', () => {
    setCacheStore(memoryStore());
    writeCache('whoop', { connected: true }, 1_000);
    const fresh = readCache<{ connected: boolean }>('whoop', 60_000, 1_000 + 10_000);
    assert.equal(fresh?.fresh, true);
    assert.equal(fresh?.value.connected, true);
    const stale = readCache<{ connected: boolean }>('whoop', 60_000, 1_000 + 90_000);
    assert.equal(stale?.fresh, false);
    assert.equal(stale?.value.connected, true);
    assert.equal(readCache('missing', 60_000), null);
  });
});

describe('idle work', () => {
  it('runs after the current turn when the browser has no idle callback', async () => {
    let ran = false;
    onIdle(() => { ran = true; }, 20);
    assert.equal(ran, false);
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(ran, true);
  });
});
