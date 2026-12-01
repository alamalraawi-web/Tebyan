export const ADMIN_PREFERENCES_EVENT = 'tibyan:admin-preferences';
export const ADMIN_REFRESH_KEY = 'tibyan-admin-refresh-seconds';
export const ADMIN_REFRESH_OPTIONS = [0, 30, 60, 300];

export function readAdminPreferences() {
  try {
    const seconds = Number(window.localStorage.getItem(ADMIN_REFRESH_KEY) || 0);
    return {
      compact: window.localStorage.getItem('tibyan-admin-compact') === '1',
      motion: window.localStorage.getItem('tibyan-admin-motion') !== '0',
      refreshSeconds: ADMIN_REFRESH_OPTIONS.includes(seconds) ? seconds : 0,
    };
  } catch {
    return { compact: false, motion: true, refreshSeconds: 0 };
  }
}

export function saveAdminRefresh(seconds) {
  if (!ADMIN_REFRESH_OPTIONS.includes(seconds)) throw new Error('اختر مدة تحديث صحيحة.');
  window.localStorage.setItem(ADMIN_REFRESH_KEY, String(seconds));
  window.dispatchEvent(new Event(ADMIN_PREFERENCES_EVENT));
}
