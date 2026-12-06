import { useEffect, useRef } from 'react';
import { getCurrentUser } from '../auth/authStore.js';
import { readCachedUserPreferences } from '../lib/userPreferences.js';

// Initial and explicit post-save/manual refreshes stay available when background sync is off.
export default function useAutoRefresh(load, key = '', interval = 30000) {
  const latest = useRef(load); latest.current = load;
  useEffect(() => {
    const uid = getCurrentUser()?.id;
    let stopped = false, busy = false, queued = null, timer = null, configured = false;
    const backgroundEnabled = () => getCurrentUser()?.id === uid && readCachedUserPreferences(uid).autoSync !== false;
    const refresh = async (background = false) => {
      if (stopped || getCurrentUser()?.id !== uid || document.visibilityState === 'hidden' || (background && !backgroundEnabled())) return;
      if (busy) { queued = queued === null ? background : queued && background; return; }
      busy = true;
      try { await latest.current(); } catch (error) { console.error('Follow-up refresh failed:', error?.code || error?.message); }
      finally {
        busy = false;
        if (!stopped && queued !== null) { const next = queued; queued = null; void refresh(next); }
      }
    };
    const background = () => { void refresh(true); };
    const explicit = () => { void refresh(false); };
    const configure = () => {
      const wasRunning = timer !== null;
      if (timer !== null) window.clearInterval(timer);
      timer = null;
      if (backgroundEnabled()) {
        if (interval > 0) timer = window.setInterval(background, interval);
        if (!wasRunning && configured) background();
      } else if (queued === true) queued = null;
      configured = true;
    };
    void refresh();
    configure();
    window.addEventListener('focus', background); window.addEventListener('online', background);
    window.addEventListener('pageshow', background); window.addEventListener('tibyan:data-refresh', explicit);
    window.addEventListener('tibyan:settings-changed', configure);
    const onStorage = event => { if (event.key === `tibyan-user-preferences-v2:${uid}`) configure(); };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', background);
    return () => {
      stopped = true; if (timer !== null) window.clearInterval(timer);
      window.removeEventListener('focus', background); window.removeEventListener('online', background);
      window.removeEventListener('pageshow', background); window.removeEventListener('tibyan:data-refresh', explicit);
      window.removeEventListener('tibyan:settings-changed', configure); window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', background);
    };
  }, [key, interval]);
}
