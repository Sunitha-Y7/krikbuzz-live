import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NotificationPrefs } from '../shared/types.ts';

const STORAGE_KEY = 'krikbuzz-notif-prefs';

const DEFAULT_PREFS: NotificationPrefs = {
  wickets: true,
  milestones: true,
  inningsEnd: true,
  matchResult: true,
  predictions: true,
};

export function useNotifications() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...DEFAULT_PREFS, ...JSON.parse(saved) };
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_PREFS;
  });

  const prefsRef = useRef<NotificationPrefs>(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }, [prefs]);

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return 'unsupported';
    }
    const res = await Notification.requestPermission();
    setPermission(res);
    return res;
  }, []);

  const notify = useCallback(
    (title: string, body: string, category: keyof NotificationPrefs) => {
      if (!prefsRef.current[category]) return;
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      try {
        new Notification(title, {
          body,
          icon: '/icon.svg',
          tag: `krikbuzz-${category}-${Date.now()}`,
        });
      } catch {
        // Ignore notification errors in restricted frames
      }
    },
    []
  );

  const togglePref = useCallback((key: keyof NotificationPrefs) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  return useMemo(
    () => ({ prefs, permission, requestPermission, togglePref, notify }),
    [prefs, permission, requestPermission, togglePref, notify]
  );
}
