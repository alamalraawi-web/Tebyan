// Device-only chat history. No database or network calls from this module.
import { useEffect, useState } from "react";
import { getCurrentUser } from "../auth/authStore.js";

export const AI_HISTORY_TTL = 24 * 60 * 60 * 1000;
const PREFIX = "tibyan-ai-local-v1:";
const EVENT = "tibyan:ai-local-history";
const kinds = new Set(["tibyan", "general", "nutrition", "pharmacy", "eye", "children"]);
const cache = new Map();
const uid = () => String(getCurrentUser()?.id || "");
const userPrefix = (id) => PREFIX + encodeURIComponent(id) + ":";
function keyFor(kind, id = uid()) { return id && kinds.has(kind) ? userPrefix(id) + kind : ""; }
const valid = (record, now = Date.now()) => Boolean(record && typeof record.id === "string" &&
  Number.isFinite(record.createdAt) && record.createdAt <= now && now < record.createdAt + AI_HISTORY_TTL && Array.isArray(record.messages));
function announce() { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT)); }
function remove(key) {
  if (!key) return;
  cache.delete(key);
  try { window.localStorage.removeItem(key); } catch { /* storage unavailable */ }
}
function diskMessages(messages) {
  return messages.filter(m => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string").map(m => {
    const attachments = Array.isArray(m.attachments) ? m.attachments
      .filter(file => file && typeof file.name === "string" && typeof file.mimeType === "string")
      .slice(0, 5).map(({ name, mimeType }) => ({ name, mimeType })) : [];
    return {
      role: m.role, content: m.content, createdAt: m.createdAt,
      // Retain attachment labels only; binary files live in the open browser tab, never on disk.
      ...(attachments.length ? { attachments } : {}),
    };
  });
}
function readKey(key) {
  if (!key || typeof window === "undefined") return null;
  let raw;
  const saved = cache.get(key);
  try { raw = window.localStorage.getItem(key); } catch { raw = undefined; }
  let record = null;
  if (saved && (raw === saved.raw || (saved.memoryOnly && !raw) || raw === undefined)) record = saved.record;
  else if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (valid(parsed)) record = { ...parsed, messages: diskMessages(parsed.messages) };
    } catch { /* Invalid storage cannot break the chat interface. */ }
  }
  if (!valid(record)) { if (raw || saved) remove(key); return null; }
  if (!saved || record !== saved.record) cache.set(key, { record, raw });
  return record;
}
function writeKey(key, record) {
  if (!key || !valid(record)) return false;
  const raw = JSON.stringify({ ...record, messages: diskMessages(record.messages) });
  try { window.localStorage.setItem(key, raw); cache.set(key, { record, raw }); }
  catch { try { window.localStorage.removeItem(key); } catch { /* unavailable */ }
    cache.set(key, { record, raw: null, memoryOnly: true }); }
  scheduleSweep(); announce(); return true;
}
function allKeys() {
  const keys = new Set(cache.keys());
  try { for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i); if (key?.startsWith(PREFIX)) keys.add(key);
  } } catch { /* memory fallback */ }
  return keys;
}
let expiryTimer;
function scheduleSweep() {
  if (typeof window === "undefined") return;
  window.clearTimeout(expiryTimer);
  let next = Infinity;
  for (const key of allKeys()) {
    const record = readKey(key);
    if (record) next = Math.min(next, record.createdAt + AI_HISTORY_TTL);
  }
  if (Number.isFinite(next)) expiryTimer = window.setTimeout(sweep, Math.max(0, next - Date.now()));
}
function sweep() { scheduleSweep(); announce(); }
let previousUser = "";
if (typeof window !== "undefined") {
  previousUser = uid();
  window.addEventListener("tibyan:auth-changed", () => {
    const next = uid();
    // Clear chat histories on logout or account switch; no other app storage is touched.
    if (previousUser && previousUser !== next) for (const key of allKeys()) {
      if (key.startsWith(userPrefix(previousUser))) remove(key);
    }
    previousUser = next; sweep();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(PREFIX)) {
      if (event.key === null) cache.clear();
      else if (event.newValue === null) cache.delete(event.key);
      sweep();
    } else if (uid() !== previousUser) {
      const next = uid();
      if (previousUser) for (const key of allKeys()) if (key.startsWith(userPrefix(previousUser))) remove(key);
      previousUser = next; sweep();
    }
  });
  window.addEventListener("focus", sweep);
  window.addEventListener("pageshow", sweep);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sweep(); });
  scheduleSweep();
}
export function readAiHistory(kind) { return readKey(keyFor(kind)); }
export function useAiHistory(kind) {
  const [snapshot, setSnapshot] = useState(() => ({ key: keyFor(kind), record: readAiHistory(kind) }));
  useEffect(() => {
    const refresh = () => {
      const key = keyFor(kind), record = readKey(key);
      setSnapshot(old => old.key === key && old.record === record ? old : { key, record });
    };
    window.addEventListener(EVENT, refresh); refresh();
    return () => window.removeEventListener(EVENT, refresh);
  }, [kind]);
  return snapshot.key === keyFor(kind) ? snapshot.record : null;
}
export function beginAiTurn(kind, update) {
  const key = keyFor(kind);
  if (!key) throw new Error("يجب تسجيل الدخول لاستخدام المساعد.");
  const old = readKey(key), now = Date.now();
  const turnId = globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random()}`;
  const record = { id: old?.id || turnId, activeTurnId: turnId,
    createdAt: old?.createdAt ?? now, updatedAt: now,
    messages: update(old?.messages || []).map(m => ({ ...m, createdAt: m.createdAt ?? now })) };
  if (!writeKey(key, record)) throw new Error("انتهت صلاحية المحادثة. ابدأ محادثة جديدة.");
  return { key, kind, id: record.id, turnId, messages: record.messages };
}
export function isAiTurnCurrent(turn) {
  if (!turn || keyFor(turn.kind) !== turn.key) return false;
  const record = readKey(turn.key);
  return Boolean(record && record.id === turn.id && record.activeTurnId === turn.turnId);
}
export function appendAiReply(turn, content) {
  if (!isAiTurnCurrent(turn)) return false;
  const record = readKey(turn.key), now = Date.now();
  if (!record || !valid(record, now)) return false;
  return writeKey(turn.key, { ...record, activeTurnId: null, updatedAt: now, messages: [...record.messages, { role: "assistant", content, createdAt: now }] });
}
export function clearAiHistory(kind) { remove(keyFor(kind)); sweep(); }
