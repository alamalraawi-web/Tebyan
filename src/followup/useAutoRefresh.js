import { useEffect, useRef } from 'react';
// Polling is a fallback, not the source of truth. No concurrent refreshes; always clean up on logout/navigation.
export default function useAutoRefresh(load, key = '', interval = 30000) {
  const latest = useRef(load); latest.current = load;
  useEffect(() => {
    let stopped = false, busy = false, queued = false;
    const refresh = async () => {
      if (stopped || document.visibilityState === 'hidden') return;
      if (busy) { queued = true; return; }
      busy = true;
      try { await latest.current(); } catch (error) { console.error('Follow-up refresh failed:', error?.code || error?.message); }
      finally { busy = false; if (!stopped && queued) { queued = false; void refresh(); } }
    };
    void refresh();
    const handle = () => { void refresh(); };
    window.addEventListener('focus', handle); window.addEventListener('online', handle);
    window.addEventListener('pageshow', handle); window.addEventListener('tibyan:data-refresh', handle);
    document.addEventListener('visibilitychange', handle);
    const timer = window.setInterval(handle, interval);
    return () => {
      stopped = true; window.clearInterval(timer);
      window.removeEventListener('focus', handle); window.removeEventListener('online', handle);
      window.removeEventListener('pageshow', handle); window.removeEventListener('tibyan:data-refresh', handle);
      document.removeEventListener('visibilitychange', handle);
    };
  }, [key, interval]);
}
