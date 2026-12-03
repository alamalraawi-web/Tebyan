import { getCurrentUser } from "../auth/authStore.js";
import { supabase } from "./supabaseClient.js";

export const USER_PREFERENCES_CACHE_PREFIX = "tibyan-user-preferences-v2:";
export const LEGACY_USER_SETTINGS_PREFIX = "tibyan-app-settings-v1:";

export const DEFAULT_USER_PREFERENCES = Object.freeze({
  language: "ar",
  theme: "system",
  notificationsEnabled: true,
  appointmentReminders: true,
  reportNotifications: true,
  pharmacyNotifications: true,
  lockOnBackground: true,
  hideSensitivePreview: true,
  largeText: false,
  highContrast: false,
  reducedMotion: false,
  dataSaver: false,
  autoSync: true,
  adminCompact: false,
  adminMotion: true,
  adminRefreshSeconds: 0,
  pharmacyNotifyOrders: true,
  pharmacyNotifyMessages: true,
  pharmacyNotifyStock: true,
  pharmacyNotifyExpiry: true,
  pharmacyQuietHours: false,
  pharmacyQuietFrom: "00:00",
  pharmacyQuietTo: "07:00",
  pharmacyNotificationPrefsInitialized: false,
});

const SUPPORTED_LANGUAGES = new Set(["ar", "en", "fr", "es", "de", "tr", "zh"]);
const SUPPORTED_THEMES = new Set(["light", "dark", "system"]);
const ADMIN_REFRESH_OPTIONS = new Set([0, 30, 60, 300]);

const LEGACY_FIELD_ALIASES = {
  notificationsEnabled: "notifications_enabled",
  appointmentReminders: "appointment_reminders",
  reportNotifications: "report_notifications",
  pharmacyNotifications: "pharmacy_notifications",
  lockOnBackground: "lock_on_background",
  hideSensitivePreview: "hide_sensitive_preview",
  largeText: "large_text",
  highContrast: "high_contrast",
  reducedMotion: "reduced_motion",
  dataSaver: "data_saver",
  autoSync: "auto_sync",
};

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeLanguage(value) {
  return SUPPORTED_LANGUAGES.has(value) ? value : DEFAULT_USER_PREFERENCES.language;
}

function normalizeTheme(value) {
  return SUPPORTED_THEMES.has(value) ? value : DEFAULT_USER_PREFERENCES.theme;
}

function normalizeRefreshSeconds(value) {
  const seconds = Number(value);
  return ADMIN_REFRESH_OPTIONS.has(seconds)
    ? seconds
    : DEFAULT_USER_PREFERENCES.adminRefreshSeconds;
}

export function normalizeUserPreferences(input = {}) {
  const row = isObject(input) ? input : {};
  const raw = isObject(row.preferences) ? row.preferences : row;
  const normalized = {
    ...DEFAULT_USER_PREFERENCES,
    ...raw,
    language: normalizeLanguage(row.language ?? raw.language),
    theme: normalizeTheme(row.theme ?? raw.theme),
  };

  for (const [currentKey, legacyKey] of Object.entries(LEGACY_FIELD_ALIASES)) {
    if (raw[currentKey] === undefined && raw[legacyKey] !== undefined) {
      normalized[currentKey] = raw[legacyKey];
    }
  }

  normalized.notificationsEnabled = Boolean(normalized.notificationsEnabled);
  normalized.appointmentReminders = Boolean(normalized.appointmentReminders);
  normalized.reportNotifications = Boolean(normalized.reportNotifications);
  normalized.pharmacyNotifications = Boolean(normalized.pharmacyNotifications);
  normalized.lockOnBackground = Boolean(normalized.lockOnBackground);
  normalized.hideSensitivePreview = Boolean(normalized.hideSensitivePreview);
  normalized.largeText = Boolean(normalized.largeText);
  normalized.highContrast = Boolean(normalized.highContrast);
  normalized.reducedMotion = Boolean(normalized.reducedMotion);
  normalized.dataSaver = Boolean(normalized.dataSaver);
  normalized.autoSync = Boolean(normalized.autoSync);
  normalized.adminCompact = Boolean(normalized.adminCompact);
  normalized.adminMotion = normalized.adminMotion !== false;
  normalized.adminRefreshSeconds = normalizeRefreshSeconds(normalized.adminRefreshSeconds);
  normalized.pharmacyNotifyOrders = Boolean(normalized.pharmacyNotifyOrders);
  normalized.pharmacyNotifyMessages = Boolean(normalized.pharmacyNotifyMessages);
  normalized.pharmacyNotifyStock = Boolean(normalized.pharmacyNotifyStock);
  normalized.pharmacyNotifyExpiry = Boolean(normalized.pharmacyNotifyExpiry);
  normalized.pharmacyQuietHours = Boolean(normalized.pharmacyQuietHours);
  const normalizeTime = (value, fallback) => /^([01]\d|2[0-3]):[0-5]\d/.test(String(value || ""))
    ? String(value).slice(0, 5)
    : fallback;
  normalized.pharmacyQuietFrom = normalizeTime(normalized.pharmacyQuietFrom, "00:00");
  normalized.pharmacyQuietTo = normalizeTime(normalized.pharmacyQuietTo, "07:00");
  normalized.pharmacyNotificationPrefsInitialized = Boolean(normalized.pharmacyNotificationPrefsInitialized);

  return normalized;
}

export function getUserPreferencesCacheKey(userId = getCurrentUser()?.id) {
  return userId ? `${USER_PREFERENCES_CACHE_PREFIX}${userId}` : null;
}

function readLegacyUserSettings(userId) {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${LEGACY_USER_SETTINGS_PREFIX}${userId}`);
    const parsed = raw ? safeJson(raw) : null;
    return isObject(parsed) ? normalizeUserPreferences(parsed) : null;
  } catch {
    return null;
  }
}

export function readCachedUserPreferences(userId = getCurrentUser()?.id) {
  if (!userId || typeof window === "undefined") {
    return { ...DEFAULT_USER_PREFERENCES };
  }

  try {
    const raw = window.localStorage.getItem(getUserPreferencesCacheKey(userId));
    const parsed = raw ? safeJson(raw) : null;
    if (isObject(parsed)) return normalizeUserPreferences(parsed);
  } catch {
    // Continue to the account-scoped legacy cache only.
  }

  return readLegacyUserSettings(userId) || { ...DEFAULT_USER_PREFERENCES };
}

export function cacheUserPreferences(userId, value, { dispatch = false } = {}) {
  if (!userId || typeof window === "undefined" || getCurrentUser()?.id !== userId) {
    return false;
  }

  const normalized = normalizeUserPreferences(value);
  try {
    window.localStorage.setItem(
      getUserPreferencesCacheKey(userId),
      JSON.stringify(normalized)
    );
  } catch {
    // Supabase remains the source of truth if local storage is unavailable.
  }

  window.__TIBYAN_SETTINGS__ = normalized;
  if (dispatch) {
    window.dispatchEvent(
      new CustomEvent("tibyan:settings-changed", { detail: normalized })
    );
  }
  return normalized;
}

function toPreferencePatch(value) {
  const normalized = normalizeUserPreferences(value);
  const patch = { ...normalized };
  delete patch.language;
  delete patch.theme;
  return patch;
}

function rowToPreferences(row) {
  return normalizeUserPreferences({
    ...(isObject(row?.preferences) ? row.preferences : {}),
    language: row?.language,
    theme: row?.theme,
  });
}

export async function loadCurrentUserPreferences({ throwOnError = false } = {}) {
  const user = getCurrentUser();
  if (!user?.id) return { ...DEFAULT_USER_PREFERENCES };

  const cached = readCachedUserPreferences(user.id);
  try {
    const { data, error } = await supabase
      .from("tibyan_user_preferences")
      .select("user_id, language, theme, preferences, updated_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (getCurrentUser()?.id !== user.id) {
      throw new Error("SESSION_CHANGED");
    }

    if (data) {
      return cacheUserPreferences(user.id, rowToPreferences(data), { dispatch: true }) || cached;
    }

    const legacy = readLegacyUserSettings(user.id);
    if (legacy) {
      try {
        return await saveCurrentUserPreferences(legacy);
      } catch (migrationError) {
        console.warn("تعذر ترحيل إعدادات الحساب القديمة إلى Supabase:", migrationError);
        return legacy;
      }
    }

    return cached;
  } catch (error) {
    if (throwOnError) throw error;
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("tibyan:preferences-sync-error", {
          detail: { message: error?.message || "PREFERENCES_SYNC_FAILED" },
        })
      );
    }
    return cached;
  }
}

export async function saveCurrentUserPreferences(value) {
  const user = getCurrentUser();
  if (!user?.id) throw new Error("NO_SESSION");

  const normalized = normalizeUserPreferences(value);
  const { data, error } = await supabase.rpc("tibyan_update_my_preferences", {
    p_language: normalized.language,
    p_theme: normalized.theme,
    p_patch: toPreferencePatch(normalized),
  });

  if (error) throw error;
  if (getCurrentUser()?.id !== user.id) throw new Error("SESSION_CHANGED");

  const saved = isObject(data) ? rowToPreferences(data) : normalized;
  const cached = cacheUserPreferences(user.id, saved, { dispatch: true });
  return cached || saved;
}

export async function patchCurrentUserPreferences(patch) {
  const user = getCurrentUser();
  if (!user?.id) throw new Error("NO_SESSION");
  if (!isObject(patch) || !Object.keys(patch).length) {
    throw new Error("INVALID_PREFERENCES_PATCH");
  }

  const current = readCachedUserPreferences(user.id);
  const merged = normalizeUserPreferences({ ...current, ...patch });
  const preferencePatch = {};
  for (const key of Object.keys(patch)) {
    if (key !== "language" && key !== "theme") {
      preferencePatch[key] = merged[key];
    }
  }
  if (Object.keys(patch).some((key) => key.startsWith("pharmacyNotify") || key.startsWith("pharmacyQuiet"))) {
    preferencePatch.pharmacyNotificationPrefsInitialized = true;
  }

  const { data, error } = await supabase.rpc("tibyan_update_my_preferences", {
    p_language: Object.prototype.hasOwnProperty.call(patch, "language") ? merged.language : null,
    p_theme: Object.prototype.hasOwnProperty.call(patch, "theme") ? merged.theme : null,
    p_patch: preferencePatch,
  });

  if (error) throw error;
  if (getCurrentUser()?.id !== user.id) throw new Error("SESSION_CHANGED");

  const saved = isObject(data) ? rowToPreferences(data) : merged;
  return cacheUserPreferences(user.id, saved, { dispatch: true }) || saved;
}
