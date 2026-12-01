// The admin site must be served at its own origin (separate port/domain).
// This client check is UX isolation; server-side RLS/RPC policies remain authoritative.
export const IS_ADMIN_PORTAL = import.meta.env.MODE === 'admin';
const ADMIN_ROLES = new Set(['admin', 'super_admin']);
const PUBLIC_ROLES = new Set(['patient', 'doctor', 'pharmacist', 'clinic_owner', 'lab_owner']);

export function isPortalRoleAllowed(role) {
  return (IS_ADMIN_PORTAL ? ADMIN_ROLES : PUBLIC_ROLES).has(role);
}

export function wrongPortalError() {
  const message = IS_ADMIN_PORTAL
    ? 'هذه البوابة مخصصة لحسابات إدارة تبيان فقط.'
    : 'هذا الحساب غير مخصص للتطبيق العام. استخدم بوابة الحساب المناسبة.';
  return Object.assign(new Error(message), { code: 'WRONG_PORTAL' });
}
