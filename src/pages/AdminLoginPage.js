import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, LockKeyhole, Phone, ShieldCheck, Sparkles, AlertCircle, Loader2 } from "lucide-react";
import { login, logout, restoreSession, normalizeDigits } from "../auth/authStore.js";
import TibyanBrandLogo from "../components/TibyanBrandLogo.js";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    restoreSession().then((user) => {
      if (!active) return;
      if (user && ADMIN_ROLES.has(user.role)) {
        navigate("/admin/dashboard", { replace: true });
      } else {
        setChecking(false);
      }
    }).catch(() => {
      if (active) setChecking(false);
    });
    return () => { active = false; };
  }, [navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice("");
    if (!phone.trim() || !/^\d{6}$/.test(pin)) {
      setNotice("أدخل رقم الجوال ورمز الدخول المكوّن من 6 أرقام.");
      return;
    }
    setBusy(true);
    try {
      const user = await login(phone, pin);
      if (!ADMIN_ROLES.has(user.role)) {
        await logout();
        setNotice("هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.");
        return;
      }
      navigate("/admin/dashboard", { replace: true });
    } catch (error) {
      const messages = {
        INVALID_CREDENTIALS: "رقم الجوال أو رمز الدخول غير صحيح.",
        INVALID_PHONE: "أدخل رقم جوال صحيحًا.",
        INVALID_PIN: "رمز الدخول يجب أن يتكوّن من 6 أرقام.",
        ACCOUNT_INACTIVE: "هذا الحساب غير نشط حاليًا.",
        RATE_LIMIT: "تمت محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.",
      };
      setNotice(messages[error?.message] || error?.message || "تعذر تسجيل الدخول. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main dir="rtl" style={styles.page}>
      <div style={styles.glowOne} />
      <div style={styles.glowTwo} />
      <section className="admin-login-card" style={styles.card}>
        <div style={styles.logo}><TibyanBrandLogo /></div>
        <div style={styles.brand}>تبيان</div>
        <div style={styles.tag}><Sparkles size={14} /> النظام الصحي الذكي المتكامل</div>
        <div style={styles.adminIcon}><ShieldCheck size={27} /></div>
        <h1 style={styles.title}>دخول الإدارة</h1>
        <p style={styles.description}>هذه بوابة مستقلة وآمنة للوصول إلى لوحة إدارة تبيان.</p>
        {notice && <div role="alert" style={styles.notice}><AlertCircle size={18} />{notice}</div>}
        <form onSubmit={handleSubmit} style={styles.form}>
          <label htmlFor="admin-login-phone" style={styles.label}>رقم الجوال</label>
          <div style={styles.field}>
            <Phone size={19} color="#6d879d" />
            <input id="admin-login-phone" className="admin-login-input" style={styles.input} type="tel" dir="ltr" inputMode="tel" autoComplete="username" placeholder="05xxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy || checking} required />
          </div>
          <label htmlFor="admin-login-pin" style={styles.label}>رمز دخول الإدارة</label>
          <div style={styles.field}>
            <LockKeyhole size={19} color="#6d879d" />
            <input id="admin-login-pin" className="admin-login-input" style={styles.input} type="password" dir="ltr" inputMode="numeric" autoComplete="current-password" maxLength={6} placeholder="••••••" value={pin} onChange={(e) => setPin(normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 6))} disabled={busy || checking} required />
          </div>
          <button type="submit" disabled={busy || checking} style={{...styles.submit, opacity: busy || checking ? .7 : 1}}>
            {busy || checking ? <Loader2 size={19} style={{animation:"adminLoginSpin 1s linear infinite"}} /> : <>دخول لوحة التحكم <ArrowLeft size={19} /></>}
          </button>
        </form>
        <div style={styles.footer}><LockKeyhole size={13} /> مخصصة لحسابات مسؤول الإدارة ومدير النظام فقط</div>
      </section>
      <style>{`
        @keyframes adminLoginSpin { to { transform: rotate(360deg); } }
        .admin-login-input:focus-visible { outline: 3px solid #61bbef !important; outline-offset: 3px; border-radius: 5px; }
        @media (max-width: 480px) { .admin-login-card { padding: 28px 22px !important; } }
      `}</style>
    </main>
  );
}

const styles = {
  page: { minHeight: "100vh", width: "100%", position: "relative", overflow: "hidden", display: "grid", placeItems: "center", padding: "28px 16px", background: "linear-gradient(145deg,#f3f8fc 0%,#edf5fa 48%,#f8fbfd 100%)", fontFamily: "inherit", boxSizing: "border-box" },
  glowOne: { position: "absolute", width: 360, height: 360, borderRadius: "50%", background: "rgba(21,143,178,.10)", filter: "blur(75px)", top: "-150px", right: "-100px", pointerEvents: "none" },
  glowTwo: { position: "absolute", width: 330, height: 330, borderRadius: "50%", background: "rgba(33,112,190,.09)", filter: "blur(80px)", bottom: "-160px", left: "-90px", pointerEvents: "none" },
  card: { position: "relative", width: "100%", maxWidth: 440, boxSizing: "border-box", padding: "36px 38px 28px", border: "1px solid rgba(210,225,236,.9)", borderRadius: 25, background: "rgba(255,255,255,.94)", boxShadow: "0 24px 70px rgba(35,75,105,.12)", textAlign: "center", backdropFilter: "blur(12px)" },
  logo: { width: 86, height: 86, margin: "0 auto 10px", display: "grid", placeItems: "center" },
  brand: { color: "#153e5b", fontSize: 27, fontWeight: 850, letterSpacing: "-.5px" },
  tag: { display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, padding: "7px 12px", borderRadius: 30, color: "#31738f", background: "#edf7fa", fontSize: 11, fontWeight: 700 },
  adminIcon: { width: 56, height: 56, display: "grid", placeItems: "center", margin: "26px auto 12px", borderRadius: 18, color: "#087e9d", background: "linear-gradient(145deg,#e8f8fb,#eaf1fb)" },
  title: { margin: "0 0 8px", color: "#173b55", fontSize: 23, fontWeight: 800 },
  description: { margin: "0 auto 24px", color: "#71869a", fontSize: 13, lineHeight: 1.8 },
  notice: { display: "flex", alignItems: "center", gap: 9, padding: "11px 13px", marginBottom: 16, borderRadius: 12, color: "#a33d3d", background: "#fff1f0", fontSize: 12, textAlign: "right", lineHeight: 1.7 },
  form: { display: "grid", gap: 10, textAlign: "right" },
  label: { marginTop: 5, color: "#36566e", fontSize: 13, fontWeight: 700 },
  field: { minHeight: 52, display: "flex", alignItems: "center", gap: 11, padding: "0 14px", border: "1px solid #dce7ef", borderRadius: 13, background: "#fbfdff" },
  input: { width: "100%", minWidth: 0, border: 0, outline: 0, background: "transparent", color: "#173b55", fontSize: 15, padding: "12px 0", fontFamily: "inherit" },
  submit: { minHeight: 52, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 12, border: 0, borderRadius: 13, color: "#fff", background: "linear-gradient(110deg,#087e9d,#176eb2)", boxShadow: "0 9px 22px rgba(13,117,159,.2)", fontFamily: "inherit", fontSize: 14, fontWeight: 800, cursor: "pointer" },
  footer: { display: "flex", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 23, color: "#8295a5", fontSize: 10 },
};
