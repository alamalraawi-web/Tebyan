import { createClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient.js';
import { IS_ADMIN_PORTAL, isPortalRoleAllowed, wrongPortalError } from '../lib/portalMode.js';

const SESSION_KEY = 'tebyan-session';
const LEGACY_USER_KEY = 'tebyan-user';
const LEGACY_PROFILE_KEY = 'tebyan-profile';
const PHONE_LOGIN_DOMAIN = 'login.tibyan.app';

const SPECIALTY_ALIASES = {
  'باطنية': 'الباطنة',
  'باطنيه': 'الباطنة',
  'الباطنية': 'الباطنة',
  'الباطنيه': 'الباطنة',
  'الباطنه': 'الباطنة',
  'قلبية': 'القلب',
  'قلب': 'القلب',
  'أطفال': 'الأطفال',
  'اطفال': 'الأطفال',
  'جلدية': 'الجلدية',
  'عظام': 'العظام',
  'نساء وتوليد': 'النساء والولادة',
  'نساء وولادة': 'النساء والولادة',
  'مختبر (تشخيص مخبري)': 'المختبرات الطبية',
  'مختبرات': 'المختبرات الطبية',
};

function canonicalSpecialtyName(value) {
  const text = String(value || '').trim();
  return Object.prototype.hasOwnProperty.call(SPECIALTY_ALIASES, text) ? SPECIALTY_ALIASES[text] : text;
}

async function repairDoctorSpecialty(userId, doctor) {
  if (!doctor || doctor.specialty_id || !doctor.specialty_text) return doctor;
  const canonical = canonicalSpecialtyName(doctor.specialty_text);
  if (!canonical) return doctor;
  const { data: specialty, error } = await supabase
    .from('medical_specialties')
    .select('id,name_ar')
    .eq('name_ar', canonical)
    .eq('is_active', true)
    .maybeSingle();
  if (error || !specialty?.id) return doctor;
  const updated = await supabase
    .from('doctor_profiles')
    .update({ specialty_id: specialty.id, specialty_text: specialty.name_ar })
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  return updated.error || !updated.data ? doctor : updated.data;
}

export function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function getSession() {
  const session = readJson(SESSION_KEY, null);
  return isPortalRoleAllowed(session?.user?.role) ? session : null;
}

export function getCurrentUser() {
  const session = getSession();
  return session?.user || null;
}

export function roleHome(role) {
  if (!isPortalRoleAllowed(role)) return IS_ADMIN_PORTAL ? '/admin' : '/login';
  if (role === 'admin' || role === 'super_admin') return '/admin/dashboard';
  if (role === 'doctor') return '/doctor/dashboard';
  if (role === 'pharmacist') return '/pharmacy/dashboard';
  if (role === 'clinic_owner') return '/clinic/dashboard';
  if (role === 'lab_owner') return '/laboratory/dashboard';
  return '/home';
}

// Keep Arabic, Persian, and Latin digits consistent across all account forms.
export function normalizeDigits(value) {
  return String(value ?? '').replace(/[٠-٩۰-۹]/g, (digit) =>
    String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632))
  );
}

// نوحّد صيغة الرقم حتى ينجح الدخول حتى لو كُتب بمسافات أو شرطات.
export function normalizePhone(value) {
  let digits = normalizeDigits(value).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

function assertPhone(phone) {
  if (phone.length < 7 || phone.length > 15) {
    throw new Error('INVALID_PHONE');
  }
}

function assertPin(pin) {
  if (!/^\d{6}$/.test(String(pin || ''))) {
    throw new Error('INVALID_PIN');
  }
}

// المعرّف الداخلي لا يظهر للمستخدم. الواجهة تعتمد رقم الجوال + رمز الدخول فقط.
function authEmailForPhone(phoneValue) {
  const phone = normalizePhone(phoneValue);
  assertPhone(phone);
  return `${phone}@${PHONE_LOGIN_DOMAIN}`;
}

function clearSensitiveDrafts(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(`tebyan-consultation-draft-v2:${userId}`);
  } catch {}
}

function cacheUser(user) {
  const previousId = readJson(SESSION_KEY, null)?.user?.id;
  if (previousId && previousId !== user.id) {
    clearSensitiveDrafts(previousId);
    delete window.__TIBYAN_PROFILE__;
    delete window.__TIBYAN_SETTINGS__;
    try {
      localStorage.removeItem(LEGACY_USER_KEY);
      localStorage.removeItem(LEGACY_PROFILE_KEY);
      localStorage.removeItem("tibyan-app-settings-v1");
    } catch {}
  }
  const safeUser = {
    ...user,
    loggedIn: true,
  };

  // لا نخزن رمز الدخول / كلمة المرور نهائيًا.
  delete safeUser.password;
  delete safeUser.pin;

  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ user: safeUser, userId: safeUser.id, role: safeUser.role })
  );
  // Legacy global profile/settings keys are deliberately no longer written:
  // they can leak preferences between accounts on a shared device.
  try {
    localStorage.removeItem(LEGACY_USER_KEY);
    localStorage.removeItem(LEGACY_PROFILE_KEY);
    localStorage.removeItem("tibyan-app-settings-v1");
  } catch {}
  window.dispatchEvent(new Event('tibyan:auth-changed'));
  return safeUser;
}


async function cacheAuthenticatedUser(user) {
  if (!isPortalRoleAllowed(user?.role)) throw wrongPortalError();
  const {data,error}=await supabase.auth.getSession();
  if(error)throw error;
  if(data?.session?.user?.id!==user.id)throw new Error('SESSION_CHANGED');
  return cacheUser(user);
}

function clearCachedUser() {
  delete window.__TIBYAN_PROFILE__; delete window.__TIBYAN_SETTINGS__;
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(LEGACY_USER_KEY);
    localStorage.removeItem(LEGACY_PROFILE_KEY);
    localStorage.removeItem("tibyan-app-settings-v1");
  } catch {}
  window.dispatchEvent(new Event('tibyan:auth-changed'));
}

function normalizeAuthError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || error?.error_code || '').toLowerCase();

  if (
    code.includes('user_already_exists') ||
    message.includes('already registered') ||
    message.includes('already been registered') ||
    message.includes('user already registered')
  ) {
    return new Error('PHONE_EXISTS');
  }

  if (code.includes('invalid_credentials') || message.includes('invalid login credentials')) {
    return new Error('INVALID_CREDENTIALS');
  }

  if (code.includes('email_not_confirmed') || message.includes('email not confirmed')) {
    return new Error('AUTH_CONFIRMATION_REQUIRED');
  }

  if (code.includes('over_email_send_rate_limit') || message.includes('email rate limit')) {
    return new Error('AUTH_CONFIRMATION_REQUIRED');
  }

  if (code.includes('over_request_rate_limit') || message.includes('too many requests')) {
    return new Error('RATE_LIMIT');
  }

  return error || new Error('AUTH_ERROR');
}

async function loadProfile(authUser) {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, role, full_name, phone, birth_date, gender, city, bio, avatar_path, cover_path, account_status, metadata')
    .eq('id', authUser.id)
    .single();

  if (error) throw error;

  const base = {
    id: authUser.id,
    email: profile.metadata?.contact_email || authUser.user_metadata?.contact_email || '',
    role: profile.role || 'patient',
    fullName: profile.full_name || '',
    phone: profile.phone ?? '',
    loginPhone: authUser.user_metadata?.phone || profile.phone || '',
    birthDate: profile.birth_date || null,
    gender: profile.gender || null,
    city: profile.city || null,
    bio: profile.bio || null,
    avatarPath: profile.avatar_path || null,
    coverPath: profile.cover_path || null,
    accountStatus: profile.account_status || 'active',
  };

  if (!isPortalRoleAllowed(base.role)) throw wrongPortalError();

  if (base.role === 'doctor') {
    const { data: doctorRow, error: doctorError } = await supabase
      .from('doctor_profiles')
      .select('*')
      .eq('user_id', authUser.id)
      .maybeSingle();
    if (doctorError) throw doctorError;
    const doctor = await repairDoctorSpecialty(authUser.id, doctorRow);
    return {
      ...base,
      specialtyId: doctor?.specialty_id || null,
      specialty: canonicalSpecialtyName(doctor?.specialty_text || ''),
      licenseNumber: doctor?.license_number || '',
      yearsExperience: doctor?.years_experience ?? null,
      clinicName: doctor?.clinic_name || doctor?.facility_name || '',
      facilityName: doctor?.facility_name || '',
      facilityAddress: doctor?.facility_address || '',
      city: doctor?.city || base.city,
      availability: doctor?.availability || 'available',
      consultationFee: Number(doctor?.consultation_fee || 0),
      currency: doctor?.currency || 'SAR',
      rating: Number(doctor?.rating || 0),
      reviewsCount: Number(doctor?.reviews_count || 0),
      waitMinutes: doctor?.wait_minutes ?? null,
      languages: doctor?.languages || ['العربية'],
      acceptsInstant: doctor?.accepts_instant ?? true,
      isVerified: doctor?.is_verified ?? false,
    };
  }

  if (base.role === 'pharmacist') {
    let { data: pharmacy, error: pharmacyError } = await supabase
      .from('pharmacies')
      .select('*')
      .eq('owner_user_id', authUser.id)
      .maybeSingle();
    if (pharmacyError) throw pharmacyError;
    if (!pharmacy) {
      const { data: staff, error: staffError } = await supabase
        .from('pharmacy_staff')
        .select('pharmacy_id')
        .eq('user_id', authUser.id)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();
      if (staffError) throw staffError;
      if (staff?.pharmacy_id) {
        const result = await supabase.from('pharmacies').select('*').eq('id', staff.pharmacy_id).single();
        if (result.error) throw result.error;
        pharmacy = result.data;
      }
    }
    return {
      ...base,
      pharmacyId: pharmacy?.id || null,
      labName: pharmacy?.name || '',
      labAddress: pharmacy?.address || '',
      pharmacyName: pharmacy?.name || '',
      pharmacyAddress: pharmacy?.address || '',
      licenseNumber: pharmacy?.license_number || '',
    };
  }

  if (base.role === 'patient' && base.accountStatus === 'active') {
    // Existing profile roles remain unchanged; the protected facility record is authoritative.
    const requested = authUser.user_metadata?.facility_kind;
    let { data: facility, error: facilityError } = await supabase.rpc('tibyan_my_facility');
    if (facilityError && (requested || !['PGRST202','42883'].includes(facilityError.code))) throw facilityError;
    if (!facility && ['clinic','lab'].includes(requested)) {
      const result = await supabase.rpc('tibyan_register_facility', {
        p_kind: requested, p_name: authUser.user_metadata?.facility_name,
        p_address: authUser.user_metadata?.facility_address, p_license: authUser.user_metadata?.facility_license,
      });
      if (result.error) throw result.error;
      facility = result.data;
    }
    if (facility) return {...base, role: facility.kind === 'clinic' ? 'clinic_owner' : 'lab_owner', facilityId: facility.id, facilityName: facility.name};
  }

  if (base.role === 'patient') {
    const { data: patient, error: patientError } = await supabase
      .from('patient_profiles')
      .select('*')
      .eq('user_id', authUser.id)
      .maybeSingle();
    if (patientError) throw patientError;
    return {
      ...base,
      bloodType: patient?.blood_type || '',
      allergies: patient?.allergies || '',
      chronicConditions: patient?.chronic_conditions || '',
      currentMedications: patient?.current_medications || '',
      emergencyContactName: patient?.emergency_contact_name || '',
      emergencyContactPhone: patient?.emergency_contact_phone || '',
      insuranceType: patient?.insurance_type || '',
      insuranceProvider: patient?.insurance_provider || '',
      insurancePolicyNumber: patient?.insurance_policy_number || '',
    };
  }

  return base;
}

// Reject an inappropriate portal session locally without signing the account out on other devices.
async function loadPortalProfile(authUser) {
  try {
    return await loadProfile(authUser);
  } catch (error) {
    if (error?.code === 'WRONG_PORTAL') {
      const current = await supabase.auth.getSession();
      if (current.data?.session?.user?.id === authUser.id) {
        try { await supabase.auth.signOut({ scope: 'local' }); }
        finally { clearCachedUser(); }
      }
    }
    throw error;
  }
}

export async function createAccount(account) {
  if (IS_ADMIN_PORTAL || !isPortalRoleAllowed(account.role || 'patient')) throw wrongPortalError();
  const phone = normalizePhone(account.phone);
  const pin = normalizeDigits(account.pin ?? account.password ?? '').trim();
  const contactEmail = String(account.email || '').trim().toLowerCase();

  assertPhone(phone);
  assertPin(pin);
  if (!/^\S+@\S+\.\S+$/.test(contactEmail)) {
    throw new Error('INVALID_EMAIL');
  }

  // حساب المصادقة الداخلي يبقى مبنيًا على رقم الجوال حتى يستطيع المستخدم
  // تسجيل الدخول من أي جهاز برقم الجوال + الرمز. البريد الحقيقي محفوظ كبيانات حساب.
  const email = authEmailForPhone(phone);
  const newFacility = ['clinic_owner','lab_owner'].includes(account.role);
  const metadata = {
    role: newFacility ? 'patient' : (account.role || 'patient'),
    ...(newFacility ? { facility_kind: account.role === 'clinic_owner' ? 'clinic' : 'lab', facility_name: account.labName, facility_address: account.labAddress, facility_license: account.licenseNumber } : {}),
    fullName: account.fullName || '',
    full_name: account.fullName || '',
    phone,
    contact_email: contactEmail,
    birthDate: account.birthDate || null,
    birth_date: account.birthDate || null,
    gender: account.gender || null,
    specialty: account.specialty || null,
    labName: newFacility ? null : (account.labName || null),
    labAddress: newFacility ? null : (account.labAddress || null),
    pharmacyName: newFacility ? null : (account.labName || null),
    pharmacyAddress: newFacility ? null : (account.labAddress || null),
    bio: account.bio || null,
    documentName: account.documentName || null,
    login_method: 'phone_pin',
  };

  const { data, error } = await supabase.auth.signUp({
    email,
    password: pin,
    options: { data: metadata },
  });

  if (error) throw normalizeAuthError(error);
  if (!data?.user) throw new Error('AUTH_ERROR');

  // Supabase قد يعيد مستخدمًا بلا identities عند محاولة إنشاء نفس الحساب.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('PHONE_EXISTS');
  }

  // تبيان لا يستخدم تأكيد البريد. يجب تعطيل Confirm email في إعدادات Supabase.
  if (!data.session) {
    throw new Error('AUTH_CONFIRMATION_REQUIRED');
  }

  // نحفظ البريد الحقيقي أيضًا في profiles.metadata لتبقى بيانات الحساب متاحة للتطبيق.
  const { error: metadataError } = await supabase
    .from('profiles')
    .update({ metadata: { contact_email: contactEmail } })
    .eq('id', data.user.id);
  if (metadataError) {
    console.warn('تعذر حفظ البريد في profiles.metadata:', metadataError);
  }

  const user = await loadPortalProfile(data.user);
  if (user.accountStatus !== 'active') {
    await supabase.auth.signOut({ scope: 'local' });
    throw new Error('ACCOUNT_INACTIVE');
  }

  return await cacheAuthenticatedUser(user);
}

export async function login(phoneValue, pinValue) {
  const phone = normalizePhone(phoneValue);
  const pin = normalizeDigits(pinValue).trim();

  assertPhone(phone);
  assertPin(pin);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: authEmailForPhone(phone),
    password: pin,
  });

  if (error) throw normalizeAuthError(error);
  if (!data?.user) throw new Error('INVALID_CREDENTIALS');

  const user = await loadPortalProfile(data.user);

  if (user.accountStatus !== 'active') {
    await supabase.auth.signOut({ scope: 'local' });
    throw new Error('ACCOUNT_INACTIVE');
  }

  return await cacheAuthenticatedUser(user);
}

// تبقي جلسة Supabase المستخدم داخل التطبيق على نفس الجهاز/المتصفح.
export async function restoreSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.user) {
    clearCachedUser();
    return null;
  }

  try {
    const user = await loadPortalProfile(data.session.user);
    if (user.accountStatus !== 'active') {
      await supabase.auth.signOut({ scope: 'local' });
      clearCachedUser();
      return null;
    }
    return await cacheAuthenticatedUser(user);
  } catch (error) {
    if (error?.code !== 'WRONG_PORTAL') console.error('تعذر استعادة ملف المستخدم من Supabase:', error);
    const latest = await supabase.auth.getSession();
    if (!latest.data?.session?.user || latest.data.session.user.id === data.session.user.id) clearCachedUser();
    return null;
  }
}

export async function logout() {
  const userId = readJson(SESSION_KEY, null)?.user?.id;
  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch (cause) {
    // Preserve the real signed-in state if the provider could not sign out.
    // A cleared UI cache must never masquerade as an invalidated auth session.
    throw Object.assign(new Error('تعذر تسجيل الخروج. تحقق من الاتصال ثم أعد المحاولة.'), {
      code: 'LOGOUT_FAILED', cause,
    });
  }
  clearSensitiveDrafts(userId);
  const latestId = readJson(SESSION_KEY, null)?.user?.id;
  if (!latestId || latestId === userId) clearCachedUser();
}

function assertCurrentIdentity(expectedUserId) {
  if (!expectedUserId || getCurrentUser()?.id !== expectedUserId) {
    throw new Error('SESSION_CHANGED');
  }
}

async function assertAuthenticatedIdentity(expectedUserId) {
  assertCurrentIdentity(expectedUserId);
  const result = await supabase.auth.getSession();
  if (result.error) throw result.error;
  if (result.data?.session?.user?.id !== expectedUserId) throw new Error('SESSION_CHANGED');
  assertCurrentIdentity(expectedUserId);
  return result.data.session;
}

// Verify in a separate, memory-only auth client so unlocking does not replace
// the app session or emit a sign-in event that remounts the protected workspace.
async function withVerifiedCurrentUser(pinValue, expectedUserId, operation) {
  const current = getCurrentUser();
  const userId = expectedUserId || current?.id;
  assertCurrentIdentity(userId);
  const pin = normalizeDigits(pinValue).trim();
  assertPin(pin);
  await assertAuthenticatedIdentity(userId);
  const verifier = createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_ANON_KEY,
    { auth: {
      persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      storageKey: `tibyan-pin-verification-${globalThis.crypto.randomUUID()}`,
    } },
  );
  try {
    const { data, error } = await verifier.auth.signInWithPassword({
      email: authEmailForPhone(current.loginPhone || current.phone), password: pin,
    });
    if (error) {
      const normalized = normalizeAuthError(error);
      if (normalized?.message === 'INVALID_CREDENTIALS') throw new Error('INVALID_CURRENT_PIN');
      throw normalized;
    }
    if (data?.user?.id !== userId || !data?.session) throw new Error('INVALID_CURRENT_PIN');
    await assertAuthenticatedIdentity(userId);
    const result = operation ? await operation(verifier) : true;
    await assertAuthenticatedIdentity(userId);
    return result;
  } finally {
    // Revoke only this temporary verification session, never the app session.
    try { await verifier.auth.signOut({ scope: 'local' }); } catch {}
  }
}

export async function verifyCurrentUserPin(pin, expectedUserId = null) {
  return withVerifiedCurrentUser(pin, expectedUserId);
}

export async function changePin(currentPin, newPin) {
  const current = getCurrentUser();
  if (!current?.loginPhone && !current?.phone) throw new Error('NO_SESSION');
  const normalizedPin = normalizeDigits(newPin).trim();
  assertPin(normalizedPin);
  return withVerifiedCurrentUser(currentPin, current.id, async (verifier) => {
    const { error } = await verifier.auth.updateUser({ password: normalizedPin });
    if (error) throw normalizeAuthError(error);
    return true;
  });
}

// Bind delayed profile/image saves to the account that initiated the action.
export async function updateCurrentUser(changes, expectedUserId = null) {
  const current = getCurrentUser();
  if (!current) throw new Error('NO_SESSION');
  const userId = expectedUserId || current.id;
  await assertAuthenticatedIdentity(userId);
  const { error } = await supabase.rpc('tibyan_update_profile', { p_changes: changes });
  if (error) throw error;
  const session = await assertAuthenticatedIdentity(userId);
  const user = await loadPortalProfile(session.user);
  await assertAuthenticatedIdentity(userId);
  return cacheAuthenticatedUser(user);
}

export function migrateLegacyAccount() {
  return null;
}
