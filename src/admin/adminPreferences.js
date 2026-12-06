import { getCurrentUser } from '../auth/authStore.js';
import {
  patchCurrentUserPreferences,
  readCachedUserPreferences,
} from "../lib/userPreferences.js";

export const ADMIN_PREFERENCES_EVENT = "tibyan:admin-preferences";
export const ADMIN_REFRESH_KEY = "adminRefreshSeconds";
export const ADMIN_REFRESH_OPTIONS = [0, 30, 60, 300];

export function readAdminPreferences(userId = getCurrentUser()?.id) {
  const preferences = readCachedUserPreferences(userId);
  const seconds = Number(preferences.adminRefreshSeconds || 0);
  return {
    compact: Boolean(preferences.adminCompact),
    motion: preferences.adminMotion !== false,
    refreshSeconds: ADMIN_REFRESH_OPTIONS.includes(seconds) ? seconds : 0,
  };
}

export async function saveAdminPreference(key, value, expectedUserId = getCurrentUser()?.id) {
  if (!expectedUserId || getCurrentUser()?.id !== expectedUserId) throw new Error("SESSION_CHANGED");
  const fieldMap = {
    compact: "adminCompact",
    motion: "adminMotion",
    refreshSeconds: "adminRefreshSeconds",
  };
  const field = Object.prototype.hasOwnProperty.call(fieldMap, key) ? fieldMap[key] : null;
  if (!field) throw new Error("ADMIN_PREFERENCE_NOT_SUPPORTED");
  if (key === "refreshSeconds" && !ADMIN_REFRESH_OPTIONS.includes(Number(value))) {
    throw new Error("اختر مدة تحديث صحيحة.");
  }

  const nextValue = key === "refreshSeconds" ? Number(value) : Boolean(value);
  const saved = await patchCurrentUserPreferences({ [field]: nextValue }, expectedUserId);
  if (getCurrentUser()?.id !== expectedUserId) throw new Error("SESSION_CHANGED");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ADMIN_PREFERENCES_EVENT));
  }
  return saved;
}

export function saveAdminRefresh(seconds, expectedUserId = getCurrentUser()?.id) {
  return saveAdminPreference("refreshSeconds", Number(seconds), expectedUserId);
}
