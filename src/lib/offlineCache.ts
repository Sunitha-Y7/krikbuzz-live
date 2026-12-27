import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BallEvent, MatchSnapshot } from '../shared/types.ts';

interface KrikbuzzDB extends DBSchema {
  snapshots: {
    key: string;
    value: {
      matchId: string;
      snapshot: MatchSnapshot;
      lastSeq: number;
      cachedAt: string;
    };
  };
  balls: {
    key: string;
    value: {
      matchId: string;
      balls: BallEvent[];
      lastSeq: number;
      cachedAt: string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<KrikbuzzDB>> | null = null;

function getDb(): Promise<IDBPDatabase<KrikbuzzDB>> {
  if (!dbPromise) {
    dbPromise = openDB<KrikbuzzDB>('krikbuzz-live-cache', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'matchId' });
        }
        if (!db.objectStoreNames.contains('balls')) {
          db.createObjectStore('balls', { keyPath: 'matchId' });
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheMatchData(
  matchId: string,
  snapshot: MatchSnapshot,
  balls: BallEvent[]
): Promise<void> {
  try {
    const db = await getDb();
    const lastSeq = balls.length > 0 ? Math.max(...balls.map((b) => b.seq)) : snapshot.match.seq;
    const cachedAt = new Date().toISOString();
    await Promise.all([
      db.put('snapshots', { matchId, snapshot, lastSeq, cachedAt }),
      db.put('balls', { matchId, balls: balls.slice(-260), lastSeq, cachedAt }),
    ]);
  } catch {
    // IndexedDB unavailable in restricted browsing modes — silently continue
  }
}

export async function loadCachedMatchData(
  matchId: string
): Promise<{ snapshot: MatchSnapshot | null; balls: BallEvent[]; lastSeq: number; cachedAt: string | null }> {
  try {
    const db = await getDb();
    const [snapRow, ballRow] = await Promise.all([
      db.get('snapshots', matchId),
      db.get('balls', matchId),
    ]);
    return {
      snapshot: snapRow?.snapshot ?? null,
      balls: ballRow?.balls ?? [],
      lastSeq: ballRow?.lastSeq ?? snapRow?.lastSeq ?? 0,
      cachedAt: snapRow?.cachedAt ?? null,
    };
  } catch {
    return { snapshot: null, balls: [], lastSeq: 0, cachedAt: null };
  }
}
