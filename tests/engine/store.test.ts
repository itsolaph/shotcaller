import { beforeEach, describe, expect, it } from 'vitest';
import {
  addEntry,
  buildCSV,
  clearDay,
  loadEntries,
  rankOf,
  todayTop,
  trim,
  validateEntries,
  type Entry,
} from '../../src/store';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  clear(): void {
    this.data.clear();
  }
}

const KEY = 'shotcaller.v1.entries';
const storage = new MemoryStorage();
(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = storage;

const DAY = '2026-12-09';

function entry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'id-1',
    initials: 'ABC',
    score: 100,
    accuracy: 0.5,
    avgMs: 250,
    archetype: 'Shotcaller',
    day: DAY,
    at: 1000,
    ...overrides,
  };
}

function seed(list: unknown): void {
  storage.setItem(KEY, JSON.stringify(list));
}

describe('store: loadEntries', () => {
  beforeEach(() => storage.clear());

  it('returns [] for corrupted JSON', () => {
    storage.setItem(KEY, '{not json');
    expect(loadEntries()).toEqual([]);
  });

  it('returns [] when the stored value is not an array', () => {
    seed({ id: 'x' });
    expect(loadEntries()).toEqual([]);
    seed('oops');
    expect(loadEntries()).toEqual([]);
  });

  it('drops malformed records and keeps valid ones', () => {
    const good = entry({ id: 'good' });
    seed([
      good,
      null,
      42,
      entry({ id: 'nan-score', score: Number.NaN }),
      entry({ id: 'inf-score', score: Number.POSITIVE_INFINITY }),
      entry({ id: 'bad-day', day: 20261209 as unknown as string }),
      entry({ id: 'nan-at', at: Number.NaN }),
      { ...entry(), id: 7 },
      { id: 'no-initials', score: 1, day: DAY, at: 1 },
    ]);
    expect(loadEntries().map((e) => e.id)).toEqual(['good']);
  });

  it('validateEntries is pure and filters the same way', () => {
    expect(validateEntries(null)).toEqual([]);
    expect(validateEntries([entry({ id: 'a' }), entry({ id: 'b', at: Number.NaN })]).map((e) => e.id)).toEqual(['a']);
  });
});

describe('store: addEntry, todayTop, rankOf, clearDay', () => {
  beforeEach(() => storage.clear());

  const now = new Date(2026, 11, 9, 12, 0, 0);

  it('orders today by score descending, with the earlier entry winning a tie', () => {
    seed([]);
    const low = addEntry({ initials: 'LOW', score: 50, accuracy: 0.1, avgMs: null, archetype: 'A' }, now);
    const first = addEntry({ initials: 'TIE', score: 80, accuracy: 0.8, avgMs: 200, archetype: 'A' }, new Date(now.getTime() + 1000));
    const second = addEntry({ initials: 'TI2', score: 80, accuracy: 0.8, avgMs: 210, archetype: 'A' }, new Date(now.getTime() + 2000));
    const top = addEntry({ initials: 'TOP', score: 120, accuracy: 0.9, avgMs: 180, archetype: 'A' }, new Date(now.getTime() + 3000));

    expect(todayTop(DAY).map((e) => e.initials)).toEqual(['TOP', 'TIE', 'TI2', 'LOW']);
    expect(rankOf(top.id, DAY)).toBe(1);
    expect(rankOf(first.id, DAY)).toBe(2);
    expect(rankOf(second.id, DAY)).toBe(3);
    expect(rankOf(low.id, DAY)).toBe(4);
    expect(rankOf('missing', DAY)).toBeNull();
  });

  it('todayTop respects the limit and ignores other days', () => {
    seed([entry({ id: 'old', day: '2026-12-08', score: 999 }), entry({ id: 'a', score: 5, at: 1 }), entry({ id: 'b', score: 6, at: 2 })]);
    expect(todayTop(DAY, 1).map((e) => e.id)).toEqual(['b']);
  });

  it('clearDay removes only that day', () => {
    seed([entry({ id: 'today' }), entry({ id: 'old', day: '2026-12-08' })]);
    clearDay(DAY);
    expect(loadEntries().map((e) => e.id)).toEqual(['old']);
  });
});

describe('store: trim', () => {
  it('keeps only the top 25 per day, by score', () => {
    const list: Entry[] = [];
    for (let i = 0; i < 30; i++) {
      list.push(entry({ id: `t${i}`, score: i, at: i }));
    }
    list.push(entry({ id: 'other', day: '2026-12-08', score: 1, at: 0 }));
    const kept = trim(list);
    const today = kept.filter((e) => e.day === DAY);
    expect(today).toHaveLength(25);
    expect(today.map((e) => e.score)).toContain(29);
    expect(today.map((e) => e.score)).not.toContain(4);
    expect(kept.some((e) => e.id === 'other')).toBe(true);
  });
});

describe('store: buildCSV', () => {
  it('writes the header and one row per entry with rank', () => {
    const csv = buildCSV([
      entry({ id: 'a', initials: 'ABC', score: 90, accuracy: 0.756, avgMs: 312.4, archetype: 'Shotcaller' }),
      entry({ id: 'b', initials: 'DEF', score: 40, accuracy: 0.2, avgMs: null, archetype: 'Rookie' }),
    ]);
    expect(csv).toBe(
      [
        'rank,initials,score,accuracy_percent,avg_ms,archetype,day',
        '1,ABC,90,76,312,Shotcaller,2026-12-09',
        '2,DEF,40,20,,Rookie,2026-12-09',
      ].join('\n'),
    );
  });

  it('returns only the header for no entries', () => {
    expect(buildCSV([])).toBe('rank,initials,score,accuracy_percent,avg_ms,archetype,day');
  });

  it('escapes commas, quotes and newlines', () => {
    const csv = buildCSV([entry({ initials: 'A,B', archetype: 'Lead, "Core"\nX' })]);
    expect(csv).toBe(
      'rank,initials,score,accuracy_percent,avg_ms,archetype,day\n' +
        '1,"A,B",100,50,250,"Lead, ""Core""\nX",2026-12-09',
    );
  });
});
