import {
  patchCurrentUserPreferences,
  readCachedUserPreferences,
} from "../lib/userPreferences.js";

export const ADMIN_PREFERENCES_EVENT = "tibyan:admin-preferences";
export const ADMIN_REFRESH_KEY = "adminRefreshSeconds";
export const ADMIN_REFRESH_OPTIONS = [0, 30, 60, 300];

export function readAdminPreferences() {
  const preferences = readCachedUserPreferences();
  const seconds = Number(preferences.adminRefreshSeconds || 0);
  return {
    compact: Boolean(preferences.adminCompact),
    motion: preferences.adminMotion !== false,
    refreshSeconds: ADMIN_REFRESH_OPTIONS.includes(seconds) ? seconds : 0,
  };
}

export async function saveAdminPreference(key, value) {
  const fieldMap = {
    compact: "adminCompact",
    motion: "adminMotion",
    refreshSeconds: "adminRefreshSeconds",
  };
  const field = fieldMap[key];
  if (!field) throw new Error("ADMIN_PREFERENCE_NOT_SUPPORTED");
  if (key === "refreshSeconds" && !ADMIN_REFRESH_OPTIONS.includes(Number(value))) {
    throw new Error("اختر مدة تحديث صحيحة.");
  }

  const nextValue = key === "refreshSeconds" ? Number(value) : Boolean(value);
  const saved = await patchCurrentUserPreferences({ [field]: nextValue });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ADMIN_PREFERENCES_EVENT));
  }
  return saved;
}

export function saveAdminRefresh(seconds) {
  return saveAdminPreference("refreshSeconds", Number(seconds));
}
