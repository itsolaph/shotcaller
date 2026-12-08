// Local leaderboard shared by index.html and board.html on the same machine.
// localStorage is the source of truth; BroadcastChannel and the `storage` event
// tell the other page to re-render. No network, no backend.

import { localDay } from './engine/prng';

export interface Entry {
  id: string;
  initials: string;
  score: number;
  /** 0..1 share of best calls. */
  accuracy: number;
  avgMs: number | null;
  archetype: string;
  day: string;
  at: number;
}

export interface Settings {
  muted: boolean;
}

const ENTRIES_KEY = 'shotcaller.v1.entries';
const SETTINGS_KEY = 'shotcaller.v1.settings';
const CHANNEL = 'shotcaller.v1';
const PER_DAY = 25;
const MAX_ENTRIES = 600;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the game still plays, the board just will not update.
  }
}

const byScore = (a: Entry, b: Entry) => b.score - a.score || a.at - b.at;

export function loadEntries(): Entry[] {
  const list = read<unknown>(ENTRIES_KEY, []);
  return validateEntries(list);
}

export function validateEntries(list: unknown): Entry[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (e): e is Entry =>
      !!e &&
      typeof e === 'object' &&
      typeof (e as Entry).id === 'string' &&
      typeof (e as Entry).initials === 'string' &&
      typeof (e as Entry).score === 'number' &&
      Number.isFinite((e as Entry).score) &&
      typeof (e as Entry).day === 'string' &&
      typeof (e as Entry).at === 'number' &&
      Number.isFinite((e as Entry).at),
  );
}

/** Keep the top PER_DAY per day and at most MAX_ENTRIES overall (newest days win). */
export function trim(entries: Entry[]): Entry[] {
  const days = new Map<string, Entry[]>();
  for (const e of entries) {
    const list = days.get(e.day) ?? [];
    list.push(e);
    days.set(e.day, list);
  }
  const kept: Entry[] = [];
  for (const day of [...days.keys()].sort().reverse()) {
    const list = (days.get(day) ?? []).sort(byScore).slice(0, PER_DAY);
    for (const e of list) if (kept.length < MAX_ENTRIES) kept.push(e);
  }
  return kept;
}

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof BroadcastChannel === 'undefined') return null;
  channel = new BroadcastChannel(CHANNEL);
  return channel;
}

function announce(): void {
  getChannel()?.postMessage({ type: 'entries', at: Date.now() });
}

export function addEntry(e: Omit<Entry, 'id' | 'day' | 'at'>, now = new Date()): Entry {
  const entry: Entry = {
    ...e,
    id: `${now.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    day: localDay(now),
    at: now.getTime(),
  };
  write(ENTRIES_KEY, trim([...loadEntries(), entry]));
  announce();
  return entry;
}

export function todayTop(day = localDay(), n = 10): Entry[] {
  return loadEntries().filter((e) => e.day === day).sort(byScore).slice(0, n);
}

export function bestEver(): Entry | null {
  return loadEntries().sort(byScore)[0] ?? null;
}

/** 1-based rank of an entry on its day's board, or null if it fell off. */
export function rankOf(id: string, day = localDay()): number | null {
  const i = loadEntries().filter((e) => e.day === day).sort(byScore).findIndex((e) => e.id === id);
  return i < 0 ? null : i + 1;
}

export function clearDay(day = localDay()): void {
  write(ENTRIES_KEY, loadEntries().filter((e) => e.day !== day));
  announce();
}

/** Returns the CSV content for the given entries. */
export function buildCSV(entries: Entry[]): string {
  const header = 'rank,initials,score,accuracy_percent,avg_ms,archetype,day';
  const rows = entries.map((e, i) => {
    const fields = [
      String(i + 1),
      e.initials,
      String(e.score),
      String(Math.round(e.accuracy * 100)),
      e.avgMs === null ? '' : e.avgMs.toFixed(0),
      e.archetype,
      e.day,
    ];
    const escaped = fields.map((f) => {
      if (f.includes(',') || f.includes('"') || f.includes('\n') || f.includes('\r')) {
        return `"${f.replace(/"/g, '""')}"`;
      }
      return f;
    });
    return escaped.join(',');
  });
  return [header, ...rows].join('\n');
}

export function loadSettings(): Settings {
  const s = read<Partial<Settings>>(SETTINGS_KEY, {});
  return { muted: s.muted === true };
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

/** Calls `onChange` when the board changes in this or another page. Returns an unsubscribe. */
export function subscribe(onChange: () => void): () => void {
  const ch = getChannel();
  const onMessage = () => onChange();
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === ENTRIES_KEY) onChange();
  };
  ch?.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  return () => {
    ch?.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
  };
}
