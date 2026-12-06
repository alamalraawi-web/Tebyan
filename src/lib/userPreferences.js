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
  hideSensitivePreview: false,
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
const preferenceRevisions = new Map();
const preferenceRevision = userId => preferenceRevisions.get(userId) || 0;
function markPreferenceChange(userId) { const next = preferenceRevision(userId) + 1; preferenceRevisions.set(userId, next); return next; }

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

function normalizeBoolean(value, fallback) {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || (typeof value === "string" && value.trim().toLowerCase() === "true")) return true;
  if (value === 0 || value === "0" || (typeof value === "string" && value.trim().toLowerCase() === "false")) return false;
  return fallback;
}

export function getUserPreferencesErrorMessage(error) {
  const code = String(error?.code || error?.message || "");
  const detail = String(error?.message || "").toLowerCase();
  if (code === "SESSION_CHANGED" || code === "NO_SESSION") return "تغيّرت جلسة الحساب. أعد فتح الإعدادات بعد تسجيل الدخول.";
  if (["PGRST202", "PGRST205", "42P01", "42883"].includes(code) || /could not find.*(function|table)|does not exist/.test(detail)) {
    return "خدمة إعدادات الحساب غير مهيأة حاليًا. تعذّر حفظ التغييرات؛ حاول لاحقًا أو تواصل مع إدارة تبيان.";
  }
  if (["42501", "PGRST301", "PGRST302"].includes(code) || /permission denied|row-level security/.test(detail)) {
    return "لم يسمح الحساب بإتمام تحديث الإعدادات. أعد تسجيل الدخول ثم حاول مجددًا.";
  }
  return "تعذر حفظ إعدادات الحساب. تحقق من الاتصال ثم أعد المحاولة؛ ما زالت اختياراتك ظاهرة هنا.";
}

async function requirePreferencesIdentity(userId) {
  if (!userId || getCurrentUser()?.id !== userId) throw new Error("SESSION_CHANGED");
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (getCurrentUser()?.id !== userId || data?.session?.user?.id !== userId) throw new Error("SESSION_CHANGED");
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

  normalized.notificationsEnabled = normalizeBoolean(normalized.notificationsEnabled, DEFAULT_USER_PREFERENCES.notificationsEnabled);
  normalized.appointmentReminders = normalizeBoolean(normalized.appointmentReminders, DEFAULT_USER_PREFERENCES.appointmentReminders);
  normalized.reportNotifications = normalizeBoolean(normalized.reportNotifications, DEFAULT_USER_PREFERENCES.reportNotifications);
  normalized.pharmacyNotifications = normalizeBoolean(normalized.pharmacyNotifications, DEFAULT_USER_PREFERENCES.pharmacyNotifications);
  normalized.lockOnBackground = normalizeBoolean(normalized.lockOnBackground, DEFAULT_USER_PREFERENCES.lockOnBackground);
  // Preview masking was retired. Keep the preference key for compatibility
  // with existing Supabase rows and legacy local settings, but never apply it.
  normalized.hideSensitivePreview = false;
  if (Object.prototype.hasOwnProperty.call(normalized, "hide_sensitive_preview")) {
    normalized.hide_sensitive_preview = false;
  }
  normalized.largeText = normalizeBoolean(normalized.largeText, DEFAULT_USER_PREFERENCES.largeText);
  normalized.highContrast = normalizeBoolean(normalized.highContrast, DEFAULT_USER_PREFERENCES.highContrast);
  normalized.reducedMotion = normalizeBoolean(normalized.reducedMotion, DEFAULT_USER_PREFERENCES.reducedMotion);
  normalized.dataSaver = normalizeBoolean(normalized.dataSaver, DEFAULT_USER_PREFERENCES.dataSaver);
  normalized.autoSync = normalizeBoolean(normalized.autoSync, DEFAULT_USER_PREFERENCES.autoSync);
  normalized.adminCompact = normalizeBoolean(normalized.adminCompact, DEFAULT_USER_PREFERENCES.adminCompact);
  normalized.adminMotion = normalizeBoolean(normalized.adminMotion, DEFAULT_USER_PREFERENCES.adminMotion);
  normalized.adminRefreshSeconds = normalizeRefreshSeconds(normalized.adminRefreshSeconds);
  normalized.pharmacyNotifyOrders = normalizeBoolean(normalized.pharmacyNotifyOrders, DEFAULT_USER_PREFERENCES.pharmacyNotifyOrders);
  normalized.pharmacyNotifyMessages = normalizeBoolean(normalized.pharmacyNotifyMessages, DEFAULT_USER_PREFERENCES.pharmacyNotifyMessages);
  normalized.pharmacyNotifyStock = normalizeBoolean(normalized.pharmacyNotifyStock, DEFAULT_USER_PREFERENCES.pharmacyNotifyStock);
  normalized.pharmacyNotifyExpiry = normalizeBoolean(normalized.pharmacyNotifyExpiry, DEFAULT_USER_PREFERENCES.pharmacyNotifyExpiry);
  normalized.pharmacyQuietHours = normalizeBoolean(normalized.pharmacyQuietHours, DEFAULT_USER_PREFERENCES.pharmacyQuietHours);
  const normalizeTime = (value, fallback) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""))
    ? String(value).slice(0, 5)
    : fallback;
  normalized.pharmacyQuietFrom = normalizeTime(normalized.pharmacyQuietFrom, "00:00");
  normalized.pharmacyQuietTo = normalizeTime(normalized.pharmacyQuietTo, "07:00");
  normalized.pharmacyNotificationPrefsInitialized = normalizeBoolean(normalized.pharmacyNotificationPrefsInitialized, DEFAULT_USER_PREFERENCES.pharmacyNotificationPrefsInitialized);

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

export function cacheUserPreferences(userId, value, { dispatch = false, source = "local" } = {}) {
  if (!userId || typeof window === "undefined" || getCurrentUser()?.id !== userId) {
    return false;
  }

  const normalized = normalizeUserPreferences(value);
  if (source !== "remote") markPreferenceChange(userId);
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

function preferenceResultRow(result) {
  let row = Array.isArray(result) && result.length === 1 ? result[0] : result;
  if (isObject(row) && (isObject(row.data) || (Array.isArray(row.data) && row.data.length === 1)) && !isObject(row.preferences) && !Object.prototype.hasOwnProperty.call(row, "language") && !Object.prototype.hasOwnProperty.call(row, "theme")) row = row.data;
  if (Array.isArray(row) && row.length === 1) row = row[0];
  if (!isObject(row)) return null;
  if (isObject(row.preferences) || Object.keys(DEFAULT_USER_PREFERENCES).some(key => Object.prototype.hasOwnProperty.call(row, key))) return row;
  return null;
}

function rowToPreferences(row, fallback = DEFAULT_USER_PREFERENCES) {
  const nested = isObject(row?.preferences) ? row.preferences : {};
  const next = { ...fallback, ...nested };
  // Accept both the existing row contract and flat preference results; ignore envelope metadata.
  for (const key of Object.keys(DEFAULT_USER_PREFERENCES)) {
    if (row?.[key] !== undefined && row[key] !== null) next[key] = row[key];
  }
  for (const [key, legacyKey] of Object.entries(LEGACY_FIELD_ALIASES)) {
    if (nested[key] === undefined && nested[legacyKey] !== undefined) next[key] = nested[legacyKey];
  }
  return normalizeUserPreferences(next);
}

export async function loadCurrentUserPreferences({ throwOnError = false } = {}) {
  const user = getCurrentUser();
  if (!user?.id) return { ...DEFAULT_USER_PREFERENCES };

  const cached = readCachedUserPreferences(user.id);
  const revision = preferenceRevision(user.id);
  try {
    await requirePreferencesIdentity(user.id);
    const { data, error } = await supabase
      .from("tibyan_user_preferences")
      .select("user_id, language, theme, preferences, updated_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    await requirePreferencesIdentity(user.id);
    if (preferenceRevision(user.id) !== revision) return readCachedUserPreferences(user.id);

    if (data) {
      return cacheUserPreferences(user.id, rowToPreferences(data, cached), { dispatch: true, source: "remote" }) || cached;
    }

    const legacy = readLegacyUserSettings(user.id);
    if (legacy) {
      try {
        return await saveCurrentUserPreferences(legacy, user.id);
      } catch (migrationError) {
        if (getCurrentUser()?.id !== user.id || migrationError?.message === "SESSION_CHANGED") throw new Error("SESSION_CHANGED");
        if (throwOnError) throw migrationError;
        return legacy;
      }
    }

    return cached;
  } catch (error) {
    if (getCurrentUser()?.id !== user.id || error?.message === "SESSION_CHANGED") throw new Error("SESSION_CHANGED");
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

export async function saveCurrentUserPreferences(value, expectedUserId = null) {
  const user = getCurrentUser();
  if (!user?.id) throw new Error("NO_SESSION");
  if (expectedUserId && user.id !== expectedUserId) throw new Error("SESSION_CHANGED");
  const revision = markPreferenceChange(user.id);
  await requirePreferencesIdentity(user.id);

  const normalized = normalizeUserPreferences(value);
  const { data, error } = await supabase.rpc("tibyan_update_my_preferences", {
    p_language: normalized.language,
    p_theme: normalized.theme,
    p_patch: toPreferencePatch(normalized),
  });

  if (error) throw error;
  await requirePreferencesIdentity(user.id);

  const row = preferenceResultRow(data);
  const saved = row ? rowToPreferences(row, normalized) : normalized;
  if (preferenceRevision(user.id) !== revision) return readCachedUserPreferences(user.id);
  const cached = cacheUserPreferences(user.id, saved, { dispatch: true, source: "remote" });
  return cached || saved;
}

export async function patchCurrentUserPreferences(patch, expectedUserId = null) {
  const user = getCurrentUser();
  if (!user?.id) throw new Error("NO_SESSION");
  if (expectedUserId && user.id !== expectedUserId) throw new Error("SESSION_CHANGED");
  const revision = markPreferenceChange(user.id);
  await requirePreferencesIdentity(user.id);
  if (!isObject(patch) || !Object.keys(patch).length || Object.keys(patch).some(key => !Object.prototype.hasOwnProperty.call(DEFAULT_USER_PREFERENCES, key))) {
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
    merged.pharmacyNotificationPrefsInitialized = true;
  }

  const { data, error } = await supabase.rpc("tibyan_update_my_preferences", {
    p_language: Object.prototype.hasOwnProperty.call(patch, "language") ? merged.language : null,
    p_theme: Object.prototype.hasOwnProperty.call(patch, "theme") ? merged.theme : null,
    p_patch: preferencePatch,
  });

  if (error) throw error;
  await requirePreferencesIdentity(user.id);

  const row = preferenceResultRow(data);
  const saved = row ? rowToPreferences(row, merged) : merged;
  if (preferenceRevision(user.id) !== revision) return readCachedUserPreferences(user.id);
  return cacheUserPreferences(user.id, saved, { dispatch: true, source: "remote" }) || saved;
}
