import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, defaultSettings } from '../src/data/db.ts';
import { logKey, type Draft } from '../src/domain/types.ts';
import { DEFAULT_WARMUPS } from '../src/domain/warmup.ts';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('indexedDB', () => {
  it('seeds settings and keeps a draft after the connection is reopened', async () => {
    const db = createDatabase();
    const first = await db.load();
    expect(first.settings).toMatchObject({ barWeight: 45, rounding: 2.5, theme: 'system' });
    expect(first.settings.spreadsheetId).toBe(defaultSettings().spreadsheetId);
    expect(first.meta.lastSyncAt).toBeNull();
    expect(first.warmups.lifts.map((lift) => lift.exercise)).toEqual(DEFAULT_WARMUPS.lifts.map((lift) => lift.exercise));
    const draft: Draft = {
      id: logKey('2026-12-14-B', 'Squat', 1),
      sessionId: '2026-12-14-B',
      date: '2026-12-14',
      template: 'Workout B (Press)',
      exercise: 'Squat',
      setNumber: 1,
      weight: 165,
      reps: 5,
      notes: 'belt',
      done: true,
      synced: false,
    };
    await db.putDraft(draft);
    await db.saveSettings({ ...first.settings, theme: 'dark', barWeight: 35 });
    db.close();
    const again = await createDatabase().load();
    expect(again.drafts).toEqual([draft]);
    expect(again.settings.theme).toBe('dark');
    expect(again.settings.barWeight).toBe(35);
    expect(again.meta.installedAt).toBe(first.meta.installedAt);
  });

  it('replaces the sheet snapshot without deleting unsynced drafts', async () => {
    const db = createDatabase();
    const loaded = await db.load();
    await db.putDraft({
      id: logKey('2026-12-14-B', 'Press', 1),
      sessionId: '2026-12-14-B',
      date: '2026-12-14',
      template: 'Workout B (Press)',
      exercise: 'Press',
      setNumber: 1,
      weight: 77.5,
      reps: 5,
      notes: '',
      done: true,
      synced: false,
    });
    await db.saveSnapshot({
      basis: { summary: 'Late-novice linear progression.', elements: [] },
      warmups: DEFAULT_WARMUPS,
      plan: [],
      coach: [],
      remoteSets: [],
      knownSessionIds: ['2026-12-12-A'],
    });
    const next = await db.load();
    expect(next.basis?.summary).toContain('Late-novice');
    expect(next.knownSessionIds).toEqual(['2026-12-12-A']);
    expect(next.drafts).toHaveLength(1);
    expect(next.meta.installedAt).toBe(loaded.meta.installedAt);
    db.close();
  });
});
