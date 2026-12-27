import { useCallback, useEffect, useState } from 'react';
import type { MatchSummary, NotificationPrefs } from '../shared/types.ts';

const REMINDERS_STORAGE_KEY = 'krikbuzz-match-reminders';
const FIRED_STORAGE_KEY = 'krikbuzz-reminders-fired';

function loadSavedReminders(): string[] {
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Global match reminder scheduler.
 * Runs regardless of active route while the browser tab remains open.
 * Note: Closed-browser background Web Push requires VAPID keys + push subscriptions.
 */
export function useMatchReminders(
  matches: MatchSummary[],
  notifPermission: NotificationPermission | 'unsupported',
  onRequestNotifPermission: () => Promise<NotificationPermission | 'unsupported'>,
  onNotify: (title: string, body: string, category: keyof NotificationPrefs) => void
) {
  const [reminders, setReminders] = useState<string[]>(() => loadSavedReminders());

  useEffect(() => {
    try {
      localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
    } catch {
      // Ignore storage errors
    }
  }, [reminders]);

  useEffect(() => {
    if (reminders.length === 0 || notifPermission !== 'granted') return;

    let fired = new Set<string>();
    try {
      const raw = sessionStorage.getItem(FIRED_STORAGE_KEY);
      if (raw) fired = new Set(JSON.parse(raw));
    } catch {
      // Ignore storage errors
    }

    const check = () => {
      const now = Date.now();
      for (const m of matches) {
        if (m.status !== 'upcoming' || !reminders.includes(m.id) || fired.has(m.id)) continue;
        const startMs = new Date(m.startTime).getTime();
        if (Number.isNaN(startMs)) continue;
        const minsUntil = (startMs - now) / 60000;
        if (minsUntil <= 15 && minsUntil >= -5) {
          fired.add(m.id);
          try {
            sessionStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(Array.from(fired)));
          } catch {
            // Ignore storage errors
          }
          onNotify(
            `Match starting soon: ${m.teams[0].shortName} vs ${m.teams[1].shortName}`,
            `${m.tournament} at ${m.venue}`,
            'matchResult'
          );
        }
      }
    };

    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [reminders, notifPermission, matches, onNotify]);

  const toggleReminder = useCallback(
    async (match: MatchSummary): Promise<string> => {
      const isActive = reminders.includes(match.id);
      if (isActive) {
        setReminders((prev) => prev.filter((id) => id !== match.id));
        return 'Reminder cancelled.';
      }

      if (notifPermission === 'unsupported') {
        setReminders((prev) => [...prev, match.id]);
        return 'Saved locally. This browser does not support desktop notifications.';
      }

      let perm: NotificationPermission | 'unsupported' = notifPermission;
      if (perm === 'default') {
        perm = await onRequestNotifPermission();
      }

      setReminders((prev) => (prev.includes(match.id) ? prev : [...prev, match.id]));
      if (perm === 'granted') {
        return 'Reminder active across all pages while this tab stays open (closed-browser push unavailable).';
      }
      if (perm === 'denied') {
        return 'Saved locally — browser notifications are blocked in site settings.';
      }
      return 'Reminder saved locally (tab open required).';
    },
    [reminders, notifPermission, onRequestNotifPermission]
  );

  return { reminders, toggleReminder };
}
