import { lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { restoreSession } from './auth/authStore.js';

const AdminLoginPage = lazy(() => import("./pages/AdminLoginPage.js"));
const AdminLayout = lazy(() => import("./admin/AdminLayout.js"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard.js"));
const AdminFacilities = lazy(() => import("./facility/AdminFacilities.js"));

const ADMIN_ROLES = new Set(['admin', 'super_admin']);

function AdminOnly({ children }) {
  const [allowed, setAllowed] = useState(null);
  useEffect(() => {
    let active = true;
    restoreSession().then(user => {
      if (active) setAllowed(Boolean(user && ADMIN_ROLES.has(user.role)));
    }).catch(() => { if (active) setAllowed(false); });
    return () => { active = false; };
  }, []);
  if (allowed === null) return null;
  if (!allowed) return <Navigate to="/admin" replace />;
  return children;
}

export default function AdminRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/admin" replace />} />
      {/* مدخل الإدارة الرسمي؛ الرابط القديم يبقى للتوافق فقط. */}
      <Route path="/admin/login" element={<Navigate to="/admin" replace />} />
      <Route path="/admin">
        <Route index element={<AdminLoginPage />} />
        {/* جميع صفحات الإدارة الداخلية تتطلب جلسة إدارية. */}
        <Route element={<AdminOnly><AdminLayout /></AdminOnly>}>
          <Route path="dashboard" element={<AdminDashboard view="overview" />} />
          <Route path="users" element={<AdminDashboard view="users" />} />
          <Route path="providers" element={<AdminDashboard view="providers" />} />
          <Route path="pharmacies" element={<AdminDashboard view="pharmacies" />} />
          <Route path="facilities" element={<AdminFacilities />} />
          <Route path="consultations" element={<AdminDashboard view="consultations" />} />
          <Route path="operations" element={<AdminDashboard view="operations" />} />
          <Route path="settings" element={<AdminDashboard view="settings" />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
