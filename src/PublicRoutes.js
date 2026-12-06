import { lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { getCurrentUser, restoreSession, roleHome } from './auth/authStore.js';
import { readCachedUserPreferences } from './lib/userPreferences.js';

const PatientFollowupPage = lazy(() => import('./pages/PatientFollowupPage.js'));
const PharmacyReviewRequests = lazy(() => import('./pages/pharmacy/PharmacyReviewRequests.js'));
const DoctorNutrition = lazy(() => import('./pages/doctor/DoctorNutrition.js'));
const LoginPage = lazy(() => import("./pages/LoginPage.js"));
const SignupPage = lazy(() => import("./pages/SignupPage.js"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage.js"));
const HomePage = lazy(() => import("./pages/HomePage.js"));
const TibyanSettings = lazy(() => import("./components/TibyanSettings.js"));
const PharmacyPage = lazy(() => import("./pages/PharmacyPage.js"));
const NutritionPage = lazy(() => import("./pages/NutritionPage.js"));
const LabsPage = lazy(() => import("./pages/LabsPage.js"));
const ConsultationsPage = lazy(() => import("./pages/ConsultationsPage.js"));
const PlaceholderPage = lazy(() => import("./pages/PlaceholderPage.js"));
const PatientAppointmentsPage = lazy(() => import("./pages/PatientAppointmentsPage.js"));
const PatientMedicalRecordPage = lazy(() => import("./pages/PatientMedicalRecordPage.js"));
const PatientAiPage = lazy(() => import("./pages/PatientAiPage.js"));
const SpecialistAiPage = lazy(() => import("./pages/SpecialistAiPage.js"));
const PatientNotificationsPage = lazy(() => import("./pages/PatientNotificationsPage.js"));
const DoctorLayout = lazy(() => import("./doctor/DoctorLayout.js"));
const DoctorDashboard = lazy(() => import("./pages/doctor/DoctorDashboard.js"));
const DoctorConsultations = lazy(() => import("./pages/doctor/DoctorConsultations.js"));
const DoctorConsultationDetail = lazy(() => import("./pages/doctor/DoctorConsultationDetail.js"));
const DoctorPatients = lazy(() => import("./pages/doctor/DoctorPatients.js"));
const DoctorPatientDetail = lazy(() => import("./pages/doctor/DoctorPatientDetail.js"));
const DoctorAppointments = lazy(() => import("./pages/doctor/DoctorAppointments.js"));
const DoctorDiseases = lazy(() => import("./pages/doctor/DoctorDiseases.js"));
const DoctorMessages = lazy(() => import("./pages/doctor/DoctorMessages.js"));
const DoctorChat = lazy(() => import("./pages/doctor/DoctorChat.js"));
const DoctorNotifications = lazy(() => import("./pages/doctor/DoctorNotifications.js"));
const DoctorSettings = lazy(() => import("./pages/doctor/DoctorSettings.js"));
const PharmacyLayout = lazy(() => import("./pharmacy/PharmacyLayout.js"));
const PharmacyDashboard = lazy(() => import("./pages/pharmacy/PharmacyDashboard.js"));
const PharmacyOrders = lazy(() => import("./pages/pharmacy/PharmacyOrders.js"));
const PharmacyOrderDetail = lazy(() => import("./pages/pharmacy/PharmacyOrderDetail.js"));
const PharmacyPrescriptions = lazy(() => import("./pages/pharmacy/PharmacyPrescriptions.js"));
const PharmacyInventory = lazy(() => import("./pages/pharmacy/PharmacyInventory.js"));
const PharmacyConsultations = lazy(() => import("./pages/pharmacy/PharmacyConsultations.js"));
const PharmacyMessages = lazy(() => import("./pages/pharmacy/PharmacyMessages.js"));
const PharmacyNotifications = lazy(() => import("./pages/pharmacy/PharmacyNotifications.js"));
const PharmacyReports = lazy(() => import("./pages/pharmacy/PharmacyReports.js"));
const PharmacySettings = lazy(() => import("./pages/pharmacy/PharmacySettings.js"));
const ClinicDashboard = lazy(() => import("./facility/ClinicDashboard.js"));
const LaboratoryDashboard = lazy(() => import("./facility/LaboratoryDashboard.js"));
const FacilityDirectory = lazy(() => import("./facility/FacilityDirectory.js"));
const FacilityPatientBookings = lazy(() => import("./facility/FacilityDirectory.js").then(m => ({default:m.FacilityPatientBookings})));

/*
  تحميل ملفات الصفحات مسبقًا بعد استقرار الصفحة الأولى.
  هذا لا يغيّر الواجهات أو الأنيميشن، لكنه يجعل أول دخول لكل صفحة أسرع.
*/
if (typeof window !== "undefined") {
  const prefetchRoutes = () => {
    if (window.__TIBYAN_SETTINGS__?.dataSaver || readCachedUserPreferences().dataSaver) return;
    void import("./pages/HomePage.js").catch(() => undefined);
    void import("./components/TibyanSettings.js").catch(() => undefined);
    void import("./pages/PharmacyPage.js").catch(() => undefined);
    void import("./pages/NutritionPage.js").catch(() => undefined);
    void import("./pages/LabsPage.js").catch(() => undefined);
    void import("./pages/ConsultationsPage.js").catch(() => undefined);
    void import("./pages/PlaceholderPage.js").catch(() => undefined);
    void import("./pages/PatientAppointmentsPage.js").catch(() => undefined);
    void import("./pages/PatientMedicalRecordPage.js").catch(() => undefined);
    void import("./pages/PatientAiPage.js").catch(() => undefined);
    void import("./pages/PatientNotificationsPage.js").catch(() => undefined);
    void import("./doctor/DoctorLayout.js").catch(() => undefined);
    void import("./pages/doctor/DoctorDashboard.js").catch(() => undefined);
    void import("./pharmacy/PharmacyLayout.js").catch(() => undefined);
    void import("./pages/pharmacy/PharmacyDashboard.js").catch(() => undefined);
  };

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(prefetchRoutes, { timeout: 900 });
  } else {
    window.setTimeout(prefetchRoutes, 350);
  }
}

function PatientOnly({ children }) {
  const cachedUser = getCurrentUser();
  const [state, setState] = useState(() => ({ loading: true, user: cachedUser }));

  useEffect(() => {
    let active = true;
    restoreSession()
      .then((user) => { if (active) setState({ loading: false, user }); })
      .catch(() => { if (active) setState({ loading: false, user: null }); });
    return () => { active = false; };
  }, []);

  if (state.loading) return null;
  if (!state.user) return <Navigate to="/login" replace />;
  if (state.user.role !== "patient") return <Navigate to={roleHome(state.user.role)} replace />;
  return children;
}

function SessionStartRoute() {
  const [target, setTarget] = useState(null);

  useEffect(() => {
    let active = true;

    restoreSession()
      .then((user) => {
        if (!active) return;
        setTarget(user ? roleHome(user.role) : "/login");
      })
      .catch(() => {
        if (active) setTarget("/login");
      });

    return () => {
      active = false;
    };
  }, []);

  if (!target) return null;
  return <Navigate to={target} replace />;
}

export default function PublicRoutes() {
  return (
    <Routes>
      {/* أول تشغيل: إذا كانت الجلسة محفوظة يدخل مباشرة إلى واجهة الحساب */}
      <Route path="/" element={<SessionStartRoute />} />

      {/* صفحات الحساب دون الشريط الداخلي */}
      <Route
        path="/login"
        element={<LoginPage />}
      />

      <Route
        path="/signup"
        element={<SignupPage />}
      />

      <Route
        path="/register"
        element={
          <Navigate
            to="/signup"
            replace
          />
        }
      />

      {/* الصفحة الرئيسية بشريطها الخاص */}
      <Route
        path="/home"
        element={<PatientOnly><HomePage /></PatientOnly>}
      />

      {/* إعدادات تبيان - صفحة مستقلة */}
      <Route
        path="/main/settings"
        element={<PatientOnly><TibyanSettings /></PatientOnly>}
      />


      {/* منظومة الطبيب المتكاملة */}
      <Route path="/doctor" element={<DoctorLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DoctorDashboard />} />
        <Route path="consultations" element={<DoctorConsultations />} />
        <Route path="consultations/:id" element={<DoctorConsultationDetail />} />
        <Route path="patients" element={<DoctorPatients />} />
        <Route path="patients/:id" element={<DoctorPatientDetail />} />
        <Route path="appointments" element={<DoctorAppointments />} />
        <Route path="nutrition" element={<DoctorNutrition />} />
        <Route path="diseases" element={<DoctorDiseases />} />
        <Route path="messages" element={<DoctorMessages />} />
        <Route path="messages/:id" element={<DoctorChat />} />
        <Route path="notifications" element={<DoctorNotifications />} />
        <Route path="settings" element={<DoctorSettings />} />
      </Route>

      {/* المنشآت الصحية — حسابات مستقلة ومحميّة */}
      <Route path="/clinic" element={<Navigate to="/clinic/dashboard" replace />} />
      <Route path="/clinic/dashboard" element={<ClinicDashboard />} />
      <Route path="/laboratory" element={<Navigate to="/laboratory/dashboard" replace />} />
      <Route path="/laboratory/dashboard" element={<LaboratoryDashboard />} />
      <Route path="/main/facilities/:kind" element={<PatientOnly><FacilityDirectory /></PatientOnly>} />
      <Route path="/main/facility-bookings" element={<PatientOnly><FacilityPatientBookings /></PatientOnly>} />

      {/* الصيدلية */}
      <Route
        path="/main/pharmacy"
        element={<PatientOnly><PharmacyPage /></PatientOnly>}
      />

      {/* منظومة إدارة الصيدلية الخاصة بحساب الصيدلي */}
      <Route path="/pharmacy" element={<PharmacyLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<PharmacyDashboard />} />
        <Route path="orders" element={<PharmacyOrders />} />
        <Route path="orders/:id" element={<PharmacyOrderDetail />} />
        <Route path="prescriptions" element={<PharmacyPrescriptions />} />
        <Route path="review-requests" element={<PharmacyReviewRequests />} />
        <Route path="inventory" element={<PharmacyInventory />} />
        <Route path="consultations" element={<PharmacyConsultations />} />
        <Route path="messages" element={<PharmacyMessages />} />
        <Route path="messages/:id" element={<PharmacyMessages />} />
        <Route path="notifications" element={<PharmacyNotifications />} />
        <Route path="reports" element={<PharmacyReports />} />
        <Route path="settings" element={<PharmacySettings />} />
      </Route>

      <Route
        path="/saidalia"
        element={
          <Navigate
            to="/main/pharmacy"
            replace
          />
        }
      />

      {/* التغذية العلاجية */}
      <Route
        path="/main/scans"
        element={<PatientOnly><NutritionPage /></PatientOnly>}
      />

      <Route
        path="/nutrition"
        element={
          <Navigate
            to="/main/scans"
            replace
          />
        }
      />

      <Route
        path="/taghthia"
        element={
          <Navigate
            to="/main/scans"
            replace
          />
        }
      />

      {/* الفحوصات والمختبرات */}
      <Route path="/main/labs" element={<PatientOnly><LabsPage /></PatientOnly>} />

      <Route
        path="/labs"
        element={
          <Navigate
            to="/main/labs"
            replace
          />
        }
      />

      <Route
        path="/fahosat"
        element={
          <Navigate
            to="/main/labs"
            replace
          />
        }
      />

      {/* الاستشارات والمواعيد */}
      <Route
        path="/main/consultations"
        element={<PatientOnly><ConsultationsPage /></PatientOnly>}
      />

      <Route
        path="/consultations"
        element={
          <Navigate
            to="/main/consultations"
            replace
          />
        }
      />

      <Route
        path="/istisharat"
        element={
          <Navigate
            to="/main/consultations"
            replace
          />
        }
      />

      {/* المواعيد */}
      <Route path="/main/follow-up" element={<PatientOnly><PatientFollowupPage /></PatientOnly>} />
      <Route path="/main/follow-up/:kind/:id" element={<PatientOnly><PatientFollowupPage /></PatientOnly>} />
      <Route path="/main/appointments" element={<PatientOnly><PatientAppointmentsPage /></PatientOnly>} />

      <Route
        path="/appointments"
        element={
          <Navigate
            to="/main/appointments"
            replace
          />
        }
      />

      {/* الملف الصحي */}
      <Route path="/main/medical-record" element={<PatientOnly><PatientMedicalRecordPage /></PatientOnly>} />

      <Route
        path="/medical-record"
        element={
          <Navigate
            to="/main/medical-record"
            replace
          />
        }
      />

      {/* مساعدو الذكاء الاصطناعي المتخصصون، مستقلون عن مساعد تبيان */}
      <Route path="/main/specialist-ai/:specialty" element={<PatientOnly><SpecialistAiPage /></PatientOnly>} />

      {/* مساعد تبيان الذكي */}
      <Route path="/main/ai" element={<PatientOnly><PatientAiPage /></PatientOnly>} />

      <Route
        path="/ai"
        element={
          <Navigate
            to="/main/ai"
            replace
          />
        }
      />

      {/* الإشعارات */}
      <Route path="/main/notifications" element={<PatientOnly><PatientNotificationsPage /></PatientOnly>} />

      <Route
        path="/notifications"
        element={
          <Navigate
            to="/main/notifications"
            replace
          />
        }
      />


      {/* استعادة رمز الدخول - بدون بيانات أو رموز تجريبية */}
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<Navigate to="/forgot-password" replace />} />

      {/* أي رابط غير موجود */}
      <Route
        path="*"
        element={
          <Navigate
            to="/login"
            replace
          />
        }
      />
    </Routes>
  );
}


