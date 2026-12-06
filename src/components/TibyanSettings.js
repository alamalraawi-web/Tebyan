import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import TibyanHeader, { TibyanLogo } from "./TibyanHeader";
import { getCurrentUser, logout as logoutAuth, normalizeDigits, updateCurrentUser } from "../auth/authStore.js";
import { supabase } from "../lib/supabaseClient.js";
import { businessDate } from "../lib/businessDate.js";
import {
  cacheUserPreferences,
  getUserPreferencesErrorMessage,
  loadCurrentUserPreferences,
  patchCurrentUserPreferences,
  readCachedUserPreferences,
  saveCurrentUserPreferences,
} from "../lib/userPreferences.js";
import { getProfileMediaUrl, getProfileMediaErrorMessage, uploadProfileMedia, removeProfileMedia } from "../lib/profileMedia.js";

const DEFAULT_PROFILE = {
  fullName: "",
  phone: "",
  email: "",
  city: "",
  birthDate: "",
  gender: "",
  avatar: "",
  cover: "",
};

const DEFAULT_SETTINGS = {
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
};

const LANGUAGES = [
  { code: "ar", name: "العربية", short: "AR", dir: "rtl" },
  { code: "en", name: "English", short: "EN", dir: "ltr" },
  { code: "fr", name: "Français", short: "FR", dir: "ltr" },
  { code: "es", name: "Español", short: "ES", dir: "ltr" },
  { code: "de", name: "Deutsch", short: "DE", dir: "ltr" },
  { code: "tr", name: "Türkçe", short: "TR", dir: "ltr" },
  { code: "zh", name: "中文（简体）", short: "中文", dir: "ltr" },
];

const LANGUAGE_STATUS = {
  ar: {
    preparing: "جارٍ تفعيل العربية...",
    ready: "تم تفعيل العربية.",
    partial: "تم تفعيل اللغة، لكن بعض النصوص قد تبقى بلغتها الأصلية.",
    unavailable: "تعذر تفعيل اللغة المطلوبة.",
  },
  en: {
    preparing: "Preparing on-device translation...",
    ready: "Translation is ready. Pages and new assistant replies will use the selected language.",
    partial: "The main translation is ready, but some English or Arabic text may remain untranslated.",
    unavailable: "This browser does not support full on-device translation. Some text may remain untranslated.",
  },
  fr: {
    preparing: "Préparation de la traduction sur l’appareil...",
    ready: "La traduction est prête. Les pages et les nouvelles réponses utiliseront cette langue.",
    partial: "La traduction principale est prête, mais certains textes peuvent rester dans leur langue d’origine.",
    unavailable: "Ce navigateur ne prend pas en charge la traduction locale complète. Certains textes peuvent rester non traduits.",
  },
  es: {
    preparing: "Preparando la traducción en el dispositivo...",
    ready: "La traducción está lista. Las páginas y las nuevas respuestas usarán el idioma seleccionado.",
    partial: "La traducción principal está lista, pero algunos textos pueden permanecer en su idioma original.",
    unavailable: "Este navegador no admite la traducción local completa. Algunos textos podrían quedar sin traducir.",
  },
  de: {
    preparing: "Geräteinterne Übersetzung wird vorbereitet...",
    ready: "Die Übersetzung ist bereit. Seiten und neue Assistentenantworten verwenden die ausgewählte Sprache.",
    partial: "Die Hauptübersetzung ist bereit, aber einige Texte können in ihrer Ursprungssprache bleiben.",
    unavailable: "Dieser Browser unterstützt keine vollständige lokale Übersetzung. Einige Texte bleiben möglicherweise unübersetzt.",
  },
  tr: {
    preparing: "Cihaz içi çeviri hazırlanıyor...",
    ready: "Çeviri hazır. Sayfalar ve yeni asistan yanıtları seçilen dili kullanacak.",
    partial: "Ana çeviri hazır, ancak bazı metinler kaynak dilinde kalabilir.",
    unavailable: "Bu tarayıcı tam cihaz içi çeviriyi desteklemiyor. Bazı metinler çevrilmeden kalabilir.",
  },
  zh: {
    preparing: "正在准备设备端翻译...",
    ready: "翻译已就绪。页面和新的助手回复将使用所选语言。",
    partial: "主要翻译已就绪，但部分文本可能仍保留原语言。",
    unavailable: "此浏览器不支持完整的本地翻译，部分文本可能无法翻译。",
  },
};

const TEXT = {
  ar: {
    settings: "إعدادات تبيان",
    settingsSubtitle: "تجربة شخصية، آمنة ومريحة",
    profile: "الملف الشخصي",
    profileSub: "الاسم والصورة وبيانات الحساب",
    profileCover: "خلفية الحساب",
    profileAvatar: "الصورة الشخصية",
    changeCover: "تغيير الخلفية",
    changeAvatar: "تغيير الصورة",
    removeCover: "إزالة الخلفية",
    removeAvatar: "إزالة الصورة",
    fullName: "الاسم الكامل",
    phone: "رقم الهاتف",
    email: "البريد الإلكتروني",
    city: "المدينة",
    birthDate: "تاريخ الميلاد",
    gender: "الجنس",
    genderSelect: "اختر الجنس",
    male: "ذكر",
    female: "أنثى",
    profileNamePlaceholder: "اكتب الاسم الكامل",
    phonePlaceholder: "مثال: 777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "المدينة",
    profileHint: "تُحفظ تغييرات الملف الشخصي تلقائيًا في حسابك على تبيان.",
    imageError: "تعذر قراءة الصورة. جرّب صورة أخرى.",
    language: "اللغة",
    languageSub: "اختر لغة واجهة تبيان",
    appearance: "المظهر",
    appearanceSub: "الوضع النهاري والليلي",
    notifications: "الإشعارات",
    notificationsSub: "تحكم بالتنبيهات المهمة",
    privacy: "الخصوصية والأمان",
    privacySub: "حماية بياناتك ومحتواك",
    accessibility: "إمكانية الوصول",
    accessibilitySub: "تجربة أوضح وأسهل للاستخدام",
    data: "البيانات والتخزين",
    dataSub: "المزامنة واستهلاك البيانات",
    about: "حول تبيان",
    aboutSub: "معلومات التطبيق والإصدار",
    logout: "تسجيل الخروج",
    back: "رجوع",
    selectLanguage: "اختر اللغة",
    themeLight: "نهاري",
    themeDark: "ليلي",
    themeSystem: "تلقائي",
    themeHint: "الوضع التلقائي يتبع إعداد الجهاز.",
    notificationsEnabled: "الإشعارات داخل تبيان",
    appointmentReminders: "تذكير المواعيد والاستشارات",
    reportNotifications: "تنبيهات جاهزية التقارير",
    pharmacyNotifications: "تنبيهات الصيدلية والطلبات",
    lockOnBackground: "حماية التطبيق عند تركه",
    hideSensitivePreview: "إخفاء المعاينات الحساسة",
    privacyHint: "تُحفظ تفضيلات الخصوصية في حسابك وتُطبّق على بقية مكونات تبيان.",
    largeText: "تكبير النصوص",
    highContrast: "تباين أوضح",
    reducedMotion: "تقليل الحركة والمؤثرات",
    dataSaver: "توفير استهلاك البيانات",
    autoSync: "المزامنة التلقائية",
    resetSettings: "إعادة الإعدادات الافتراضية",
    dataHint: "إعادة الإعدادات لا تحذف الحساب أو التقارير أو المحادثة الحالية.",
    appName: "تبيان",
    appTagline: "صحتك أوضح",
    version: "الإصدار",
    versionValue: "1.0.0",
    aboutBody: "تبيان تجربة صحية رقمية موحدة تجمع خدماتك في واجهة واضحة وآمنة.",
    saved: "تم حفظ التغييرات.",
    saving: "جارٍ حفظ التغييرات…",
    close: "إغلاق الإعدادات",
    open: "فتح إعدادات تبيان",
  },
  en: {
    settings: "Tibyan Settings", settingsSubtitle: "Personal, secure and comfortable",
    profile: "Profile",
    profileSub: "Name, photo and account details",
    profileCover: "Account cover",
    profileAvatar: "Profile photo",
    changeCover: "Change cover",
    changeAvatar: "Change photo",
    removeCover: "Remove cover",
    removeAvatar: "Remove photo",
    fullName: "Full name",
    phone: "Phone number",
    email: "Email",
    city: "City",
    birthDate: "Date of birth",
    gender: "Gender",
    genderSelect: "Select gender",
    male: "Male",
    female: "Female",
    profileNamePlaceholder: "Enter full name",
    phonePlaceholder: "Example: 777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "City",
    profileHint: "Profile changes are saved automatically to your Tibyan account.",
    imageError: "Could not read the image. Try another image.",
    language: "Language", languageSub: "Choose Tibyan interface language",
    appearance: "Appearance", appearanceSub: "Light and dark mode",
    notifications: "Notifications", notificationsSub: "Control important alerts",
    privacy: "Privacy & Security", privacySub: "Protect your data and content",
    accessibility: "Accessibility", accessibilitySub: "A clearer, easier experience",
    data: "Data & Storage", dataSub: "Sync and data usage",
    about: "About Tibyan", aboutSub: "App and version information",
    logout: "Sign out", back: "Back", selectLanguage: "Choose language",
    themeLight: "Light", themeDark: "Dark", themeSystem: "Automatic", themeHint: "Automatic mode follows your device setting.",
    notificationsEnabled: "Tibyan notifications", appointmentReminders: "Appointments & consultations reminders",
    reportNotifications: "Report-ready alerts", pharmacyNotifications: "Pharmacy & order alerts",
    lockOnBackground: "Protect app when inactive", hideSensitivePreview: "Hide sensitive previews",
    privacyHint: "Privacy preferences are saved to your account and applied across Tibyan.",
    largeText: "Larger text", highContrast: "Higher contrast", reducedMotion: "Reduce motion & effects",
    dataSaver: "Data saver", autoSync: "Automatic sync", resetSettings: "Restore default settings",
    dataHint: "Restoring settings does not delete your account, reports or current conversation.",
    appName: "Tibyan", appTagline: "Your health, clearer", version: "Version", versionValue: "1.0.0",
    aboutBody: "Tibyan is a unified digital health experience that brings your services together in a clear and secure interface.",
    saving: "Saving changes…", saved: "Saved automatically", close: "Close settings", open: "Open Tibyan settings",
  },
  fr: {
    settings: "Paramètres Tibyan", settingsSubtitle: "Personnel, sûr et confortable",
    profile: "Profil",
    profileSub: "Nom, photo et informations du compte",
    profileCover: "Couverture du compte",
    profileAvatar: "Photo de profil",
    changeCover: "Changer la couverture",
    changeAvatar: "Changer la photo",
    removeCover: "Supprimer la couverture",
    removeAvatar: "Supprimer la photo",
    fullName: "Nom complet",
    phone: "Téléphone",
    email: "E-mail",
    city: "Ville",
    birthDate: "Date de naissance",
    gender: "Genre",
    genderSelect: "Choisir le genre",
    male: "Homme",
    female: "Femme",
    profileNamePlaceholder: "Saisissez le nom complet",
    phonePlaceholder: "Exemple : 777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "Ville",
    profileHint: "Les modifications du profil sont enregistrées automatiquement dans votre compte Tibyan.",
    imageError: "Impossible de lire l’image. Essayez-en une autre.",
    language: "Langue", languageSub: "Choisissez la langue de l’interface Tibyan",
    appearance: "Apparence", appearanceSub: "Mode clair et sombre",
    notifications: "Notifications", notificationsSub: "Gérez les alertes importantes",
    privacy: "Confidentialité et sécurité", privacySub: "Protégez vos données et votre contenu",
    accessibility: "Accessibilité", accessibilitySub: "Une expérience plus claire et simple",
    data: "Données et stockage", dataSub: "Synchronisation et consommation",
    about: "À propos de Tibyan", aboutSub: "Informations sur l’application",
    logout: "Se déconnecter", back: "Retour", selectLanguage: "Choisir la langue",
    themeLight: "Clair", themeDark: "Sombre", themeSystem: "Automatique", themeHint: "Le mode automatique suit votre appareil.",
    notificationsEnabled: "Notifications Tibyan", appointmentReminders: "Rappels des rendez-vous",
    reportNotifications: "Alertes de rapports prêts", pharmacyNotifications: "Alertes pharmacie et commandes",
    lockOnBackground: "Protéger l’application en arrière-plan", hideSensitivePreview: "Masquer les aperçus sensibles",
    privacyHint: "Les préférences de confidentialité sont enregistrées dans votre compte Tibyan.",
    largeText: "Texte plus grand", highContrast: "Contraste renforcé", reducedMotion: "Réduire les animations",
    dataSaver: "Économie de données", autoSync: "Synchronisation automatique", resetSettings: "Réinitialiser les paramètres",
    dataHint: "La réinitialisation ne supprime pas votre compte, vos rapports ou la conversation actuelle.",
    appName: "Tibyan", appTagline: "Votre santé, plus claire", version: "Version", versionValue: "1.0.0",
    aboutBody: "Tibyan réunit vos services de santé dans une expérience numérique claire et sécurisée.",
    saving: "Enregistrement…", saved: "Enregistré automatiquement", close: "Fermer les paramètres", open: "Ouvrir les paramètres Tibyan",
  },
  es: {
    settings: "Ajustes de Tibyan", settingsSubtitle: "Personal, seguro y cómodo",
    profile: "Perfil",
    profileSub: "Nombre, foto y datos de la cuenta",
    profileCover: "Portada de la cuenta",
    profileAvatar: "Foto de perfil",
    changeCover: "Cambiar portada",
    changeAvatar: "Cambiar foto",
    removeCover: "Eliminar portada",
    removeAvatar: "Eliminar foto",
    fullName: "Nombre completo",
    phone: "Teléfono",
    email: "Correo electrónico",
    city: "Ciudad",
    birthDate: "Fecha de nacimiento",
    gender: "Género",
    genderSelect: "Seleccionar género",
    male: "Masculino",
    female: "Femenino",
    profileNamePlaceholder: "Escribe el nombre completo",
    phonePlaceholder: "Ejemplo: 777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "Ciudad",
    profileHint: "Los cambios del perfil se guardan automáticamente en tu cuenta de Tibyan.",
    imageError: "No se pudo leer la imagen. Prueba con otra.",
    language: "Idioma", languageSub: "Elige el idioma de la interfaz",
    appearance: "Apariencia", appearanceSub: "Modo claro y oscuro",
    notifications: "Notificaciones", notificationsSub: "Controla las alertas importantes",
    privacy: "Privacidad y seguridad", privacySub: "Protege tus datos y contenido",
    accessibility: "Accesibilidad", accessibilitySub: "Una experiencia más clara y sencilla",
    data: "Datos y almacenamiento", dataSub: "Sincronización y uso de datos",
    about: "Acerca de Tibyan", aboutSub: "Información de la aplicación",
    logout: "Cerrar sesión", back: "Atrás", selectLanguage: "Elegir idioma",
    themeLight: "Claro", themeDark: "Oscuro", themeSystem: "Automático", themeHint: "El modo automático sigue la configuración del dispositivo.",
    notificationsEnabled: "Notificaciones de Tibyan", appointmentReminders: "Recordatorios de citas",
    reportNotifications: "Avisos de informes listos", pharmacyNotifications: "Avisos de farmacia y pedidos",
    lockOnBackground: "Proteger la app al dejarla", hideSensitivePreview: "Ocultar vistas sensibles",
    privacyHint: "Las preferencias de privacidad se guardan en tu cuenta de Tibyan.",
    largeText: "Texto más grande", highContrast: "Mayor contraste", reducedMotion: "Reducir movimiento",
    dataSaver: "Ahorro de datos", autoSync: "Sincronización automática", resetSettings: "Restablecer ajustes",
    dataHint: "Restablecer los ajustes no elimina tu cuenta, informes ni la conversación actual.",
    appName: "Tibyan", appTagline: "Tu salud, más clara", version: "Versión", versionValue: "1.0.0",
    aboutBody: "Tibyan reúne tus servicios de salud en una experiencia digital clara y segura.",
    saving: "Guardando cambios…", saved: "Guardado automáticamente", close: "Cerrar ajustes", open: "Abrir ajustes de Tibyan",
  },
  de: {
    settings: "Tibyan Einstellungen", settingsSubtitle: "Persönlich, sicher und komfortabel",
    profile: "Profil",
    profileSub: "Name, Foto und Kontodaten",
    profileCover: "Kontohintergrund",
    profileAvatar: "Profilbild",
    changeCover: "Hintergrund ändern",
    changeAvatar: "Foto ändern",
    removeCover: "Hintergrund entfernen",
    removeAvatar: "Foto entfernen",
    fullName: "Vollständiger Name",
    phone: "Telefonnummer",
    email: "E-Mail",
    city: "Stadt",
    birthDate: "Geburtsdatum",
    gender: "Geschlecht",
    genderSelect: "Geschlecht auswählen",
    male: "Männlich",
    female: "Weiblich",
    profileNamePlaceholder: "Vollständigen Namen eingeben",
    phonePlaceholder: "Beispiel: 777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "Stadt",
    profileHint: "Profiländerungen werden automatisch in deinem Tibyan-Konto gespeichert.",
    imageError: "Bild konnte nicht gelesen werden. Bitte ein anderes Bild wählen.",
    language: "Sprache", languageSub: "Sprache der Tibyan-Oberfläche wählen",
    appearance: "Darstellung", appearanceSub: "Heller und dunkler Modus",
    notifications: "Benachrichtigungen", notificationsSub: "Wichtige Hinweise steuern",
    privacy: "Datenschutz & Sicherheit", privacySub: "Daten und Inhalte schützen",
    accessibility: "Barrierefreiheit", accessibilitySub: "Klarer und einfacher bedienen",
    data: "Daten & Speicher", dataSub: "Synchronisierung und Datenverbrauch",
    about: "Über Tibyan", aboutSub: "App- und Versionsinformationen",
    logout: "Abmelden", back: "Zurück", selectLanguage: "Sprache wählen",
    themeLight: "Hell", themeDark: "Dunkel", themeSystem: "Automatisch", themeHint: "Automatisch folgt den Geräteeinstellungen.",
    notificationsEnabled: "Tibyan-Benachrichtigungen", appointmentReminders: "Termin-Erinnerungen",
    reportNotifications: "Hinweise bei fertigen Berichten", pharmacyNotifications: "Apotheken- und Bestellhinweise",
    lockOnBackground: "App bei Inaktivität schützen", hideSensitivePreview: "Sensible Vorschauen ausblenden",
    privacyHint: "Datenschutzeinstellungen werden in deinem Tibyan-Konto gespeichert.",
    largeText: "Größere Schrift", highContrast: "Höherer Kontrast", reducedMotion: "Bewegung reduzieren",
    dataSaver: "Datensparmodus", autoSync: "Automatische Synchronisierung", resetSettings: "Standardeinstellungen wiederherstellen",
    dataHint: "Das Zurücksetzen löscht weder Konto noch Berichte oder die aktuelle Unterhaltung.",
    appName: "Tibyan", appTagline: "Gesundheit klarer", version: "Version", versionValue: "1.0.0",
    aboutBody: "Tibyan bündelt Ihre Gesundheitsdienste in einer klaren und sicheren digitalen Umgebung.",
    saving: "Änderungen werden gespeichert…", saved: "Automatisch gespeichert", close: "Einstellungen schließen", open: "Tibyan Einstellungen öffnen",
  },
  tr: {
    settings: "Tibyan Ayarları", settingsSubtitle: "Kişisel, güvenli ve rahat",
    profile: "Profil",
    profileSub: "Ad, fotoğraf ve hesap bilgileri",
    profileCover: "Hesap arka planı",
    profileAvatar: "Profil fotoğrafı",
    changeCover: "Arka planı değiştir",
    changeAvatar: "Fotoğrafı değiştir",
    removeCover: "Arka planı kaldır",
    removeAvatar: "Fotoğrafı kaldır",
    fullName: "Ad soyad",
    phone: "Telefon numarası",
    email: "E-posta",
    city: "Şehir",
    birthDate: "Doğum tarihi",
    gender: "Cinsiyet",
    genderSelect: "Cinsiyet seçin",
    male: "Erkek",
    female: "Kadın",
    profileNamePlaceholder: "Ad soyad yazın",
    phonePlaceholder: "Örnek: 777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "Şehir",
    profileHint: "Profil değişiklikleri Tibyan hesabınıza otomatik olarak kaydedilir.",
    imageError: "Görsel okunamadı. Başka bir görsel deneyin.",
    language: "Dil", languageSub: "Tibyan arayüz dilini seçin",
    appearance: "Görünüm", appearanceSub: "Açık ve koyu mod",
    notifications: "Bildirimler", notificationsSub: "Önemli uyarıları yönetin",
    privacy: "Gizlilik ve Güvenlik", privacySub: "Veri ve içeriğinizi koruyun",
    accessibility: "Erişilebilirlik", accessibilitySub: "Daha net ve kolay kullanım",
    data: "Veri ve Depolama", dataSub: "Senkronizasyon ve veri kullanımı",
    about: "Tibyan Hakkında", aboutSub: "Uygulama ve sürüm bilgileri",
    logout: "Çıkış yap", back: "Geri", selectLanguage: "Dil seçin",
    themeLight: "Açık", themeDark: "Koyu", themeSystem: "Otomatik", themeHint: "Otomatik mod cihaz ayarını izler.",
    notificationsEnabled: "Tibyan bildirimleri", appointmentReminders: "Randevu hatırlatmaları",
    reportNotifications: "Rapor hazır bildirimleri", pharmacyNotifications: "Eczane ve sipariş bildirimleri",
    lockOnBackground: "Uygulamadan ayrılınca koru", hideSensitivePreview: "Hassas önizlemeleri gizle",
    privacyHint: "Gizlilik tercihleri Tibyan hesabınıza kaydedilir.",
    largeText: "Büyük metin", highContrast: "Yüksek kontrast", reducedMotion: "Hareketi azalt",
    dataSaver: "Veri tasarrufu", autoSync: "Otomatik senkronizasyon", resetSettings: "Varsayılan ayarlara dön",
    dataHint: "Ayarları sıfırlamak hesabınızı, raporlarınızı veya mevcut konuşmayı silmez.",
    appName: "Tibyan", appTagline: "Sağlığınız daha net", version: "Sürüm", versionValue: "1.0.0",
    aboutBody: "Tibyan sağlık hizmetlerinizi açık ve güvenli bir dijital deneyimde birleştirir.",
    saving: "Değişiklikler kaydediliyor…", saved: "Otomatik kaydedilir", close: "Ayarları kapat", open: "Tibyan ayarlarını aç",
  },
  zh: {
    settings: "Tibyan 设置", settingsSubtitle: "个性、安全、舒适",
    profile: "个人资料",
    profileSub: "姓名、头像和账户信息",
    profileCover: "账户背景",
    profileAvatar: "个人头像",
    changeCover: "更换背景",
    changeAvatar: "更换头像",
    removeCover: "移除背景",
    removeAvatar: "移除头像",
    fullName: "姓名",
    phone: "手机号码",
    email: "电子邮箱",
    city: "城市",
    birthDate: "出生日期",
    gender: "性别",
    genderSelect: "选择性别",
    male: "男",
    female: "女",
    profileNamePlaceholder: "输入姓名",
    phonePlaceholder: "示例：777000000",
    emailPlaceholder: "name@example.com",
    cityPlaceholder: "城市",
    profileHint: "个人资料更改会自动保存到您的 Tibyan 帐户。",
    imageError: "无法读取图片，请尝试其他图片。",
    language: "语言", languageSub: "选择 Tibyan 界面语言",
    appearance: "外观", appearanceSub: "浅色与深色模式",
    notifications: "通知", notificationsSub: "管理重要提醒",
    privacy: "隐私与安全", privacySub: "保护您的数据和内容",
    accessibility: "辅助功能", accessibilitySub: "更清晰、更易用的体验",
    data: "数据与存储", dataSub: "同步与流量使用",
    about: "关于 Tibyan", aboutSub: "应用与版本信息",
    logout: "退出登录", back: "返回", selectLanguage: "选择语言",
    themeLight: "浅色", themeDark: "深色", themeSystem: "自动", themeHint: "自动模式会跟随设备设置。",
    notificationsEnabled: "Tibyan 通知", appointmentReminders: "预约与咨询提醒",
    reportNotifications: "报告就绪提醒", pharmacyNotifications: "药房与订单提醒",
    lockOnBackground: "离开应用时保护", hideSensitivePreview: "隐藏敏感预览",
    privacyHint: "隐私偏好会保存到您的 Tibyan 帐户，并应用于各个组件。",
    largeText: "放大文字", highContrast: "增强对比度", reducedMotion: "减少动画效果",
    dataSaver: "省流模式", autoSync: "自动同步", resetSettings: "恢复默认设置",
    dataHint: "恢复设置不会删除您的账户、报告或当前对话。",
    appName: "Tibyan", appTagline: "健康更清晰", version: "版本", versionValue: "1.0.0",
    aboutBody: "Tibyan 将您的健康服务整合到清晰、安全的数字体验中。",
    saving: "正在保存更改…", saved: "自动保存", close: "关闭设置", open: "打开 Tibyan 设置",
  },
};

function loadSettings() {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  return { ...DEFAULT_SETTINGS, ...readCachedUserPreferences() };
}

function loadProfile() {
  // Profile details are loaded from Supabase; do not persist personal profile
  // fields in browser-wide or per-device localStorage.
  return { ...DEFAULT_PROFILE };
}

function profileSaveError(error) {
  if (error?.code === "PROFILE_VALIDATION") return error.message;
  if (error?.message === "SESSION_CHANGED" || error?.code === "SESSION_CHANGED" || error?.message === "NO_SESSION") return "تغيّرت جلسة الحساب. أعد فتح الإعدادات بعد تسجيل الدخول.";
  if (error?.code === "PROFILE_SAVE_UNCONFIRMED") return "تعذر تأكيد حفظ التغيير في حسابك. لم تُستبدل البيانات المعروضة؛ أعد المحاولة أو تواصل مع إدارة تبيان.";
  return "تعذر حفظ بيانات الحساب. تحقق من القيم والاتصال ثم أعد المحاولة؛ ما زالت تعديلاتك ظاهرة هنا.";
}

function profileChanges(profile) {
  const invalid = (message) => { const error = new Error(message); error.code = "PROFILE_VALIDATION"; throw error; };
  const fullName = String(profile.fullName || "").trim();
  const phone = normalizeDigits(String(profile.phone || "")).replace(/[\s()\-]/g, "");
  const city = String(profile.city || "").trim();
  const birthDate = String(profile.birthDate || "");
  const gender = String(profile.gender || "");
  if (!fullName || fullName.length > 120) invalid("اكتب الاسم كاملًا، بما لا يتجاوز 120 حرفًا.");
  if (phone && !/^\+?\d{7,15}$/.test(phone)) invalid("اكتب رقم هاتف صالحًا من 7 إلى 15 رقمًا، أو اترك الحقل فارغًا.");
  if (city.length > 120) invalid("اسم المدينة أطول من المسموح. استخدم 120 حرفًا أو أقل.");
  if (birthDate && (businessDate(birthDate) !== birthDate || birthDate > businessDate())) invalid("اختر تاريخ ميلاد صحيحًا لا يقع في المستقبل.");
  if (!["", "male", "female"].includes(gender)) invalid("اختر قيمة صحيحة لحقل الجنس.");
  return { fullName, phone, city, birthDate: birthDate || null, gender };
}

function mediaCommitError(code = "PROFILE_MEDIA_SAVE_UNCONFIRMED") {
  const error = new Error(code);
  error.code = code;
  return error;
}

function UserIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><circle cx="12" cy="7" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>; }
function CameraIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><path d="M4 8h3l1.5-2h7L17 8h3v10H4V8Z"/><circle cx="12" cy="13" r="3.5"/></svg>; }

function SettingsIcon(props) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.56V21h-4v-.08A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.87.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.64 15 1.7 1.7 0 0 0 3.08 14H3v-4h.08A1.7 1.7 0 0 0 4.64 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.64 1.7 1.7 0 0 0 10 3.08V3h4v.08A1.7 1.7 0 0 0 15 4.64a1.7 1.7 0 0 0 1.87-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.36 9 1.7 1.7 0 0 0 20.92 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"/></svg>;
}
function GlobeIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}><circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3c2.3 2.4 3.4 5.4 3.4 9S14.3 18.6 12 21M12 3C9.7 5.4 8.6 8.4 8.6 12s1.1 6.6 3.4 9"/></svg>; }
function AppearanceIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z"/><path d="M16.5 3.5v3M15 5h3"/></svg>; }
function BellIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>; }
function ShieldIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}><path d="M12 3 20 6v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg>; }
function AccessibilityIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}><circle cx="12" cy="4" r="2"/><path d="M5 8h14M12 8v5M8 21l4-8 4 8M8 11l-3 5M16 11l3 5"/></svg>; }
function DataIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>; }
function InfoIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><circle cx="12" cy="12" r="9"/><path d="M12 10v6M12 7h.01"/></svg>; }
function LogoutIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" {...props}><path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5"/></svg>; }
function CloseIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}><path d="m6 6 12 12M18 6 6 18"/></svg>; }
function ArrowIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}><path d="M19 12H5M11 18l-6-6 6-6"/></svg>; }
function ChevronIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}><path d="m9 18 6-6-6-6"/></svg>; }
function CheckIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" {...props}><path d="m5 12 4 4L19 6"/></svg>; }
function SunIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/></svg>; }
function MoonIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><path d="M20.4 14.3A8.4 8.4 0 0 1 9.7 3.6 8.5 8.5 0 1 0 20.4 14.3Z"/></svg>; }
function DeviceIcon(props) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}><rect x="4" y="4" width="16" height="12" rx="2"/><path d="M9 20h6M12 16v4"/></svg>; }

function SettingSwitch({ checked, disabled = false, onChange, label, description }) {
  return (
    <div className={`tibyan-setting-switch-row ${disabled ? "disabled" : ""}`}>
      <div className="tibyan-setting-switch-copy">
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </div>
      <button
        type="button"
        className={`tibyan-switch ${checked ? "on" : ""}`}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}

function IconTile({ tone, children }) {
  return <span className={`tibyan-settings-icon3d ${tone}`}>{children}</span>;
}

export default function TibyanSettings({ showHeader = true, homePath = "/home" }) {
  const navigate = useNavigate();
  const [activePanel, setActivePanel] = useState(null);
  const [profileMessage, setProfileMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [settings, setSettings] = useState(loadSettings);
  const [profile, setProfile] = useState(loadProfile);
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const [accountLoadError, setAccountLoadError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [mediaBusy, setMediaBusy] = useState({ avatar: false, cover: false });
  const [mediaErrors, setMediaErrors] = useState({ avatar: "", cover: "" });
  const [mediaDisplayFailed, setMediaDisplayFailed] = useState({ avatar: false, cover: false });
  const [languageStatus, setLanguageStatus] = useState("");
  const [languageProgress, setLanguageProgress] = useState(0);
  const mountedRef = useRef(true);
  const accountRef = useRef(getCurrentUser()?.id || "");
  const profileReadyRef = useRef(false);
  const loadAccountRef = useRef(null);
  const logoutRef = useRef(false);
  const retryRef = useRef(false);
  const mediaBusyRef = useRef({ avatar: false, cover: false });
  const mediaRetryRef = useRef({ avatar: null, cover: null });
  const mediaRefreshRef = useRef({ avatar: 0, cover: 0 });
  const languageRequestRef = useRef(0);
  const profileDraftRef = useRef({ ...DEFAULT_PROFILE });
  const pendingProfileRef = useRef(null);
  const profileFlightRef = useRef(null);
  const accountSaveStatesRef = useRef(new Map());
  const settingsPendingRef = useRef(null);
  const settingsErrorRef = useRef(null);
  const profileTimerRef = useRef(null);
  const profileVersionRef = useRef(0);
  const settingsVersionRef = useRef(0);
  const settingsSnapshotRef = useRef(settings);
  const saveQueueRef = useRef(Promise.resolve());
  const settingsQueueRef = useRef(Promise.resolve());
  const pendingWritesRef = useRef(0);
  const imageVersionRef = useRef({ avatar: 0, cover: 0 });

  const sameAccount = (userId) => Boolean(userId && getCurrentUser()?.id === userId);
  const showMessage = (message, isError = false) => {
    if (!mountedRef.current) return;
    setMessageIsError(isError);
    setProfileMessage(message);
  };
  const setProfileSnapshot = (next) => {
    profileDraftRef.current = next;
    if (mountedRef.current) setProfile(next);
  };
  const enqueueAccountSave = (userId, action, scope = "profile") => {
    pendingWritesRef.current += 1;
    const entry = { userId, status: "pending", error: null, promise: null };
    const task = saveQueueRef.current.catch(() => {}).then(async () => {
      if (!sameAccount(userId)) throw new Error("SESSION_CHANGED");
      return action();
    }).then((result) => {
      entry.status = "fulfilled";
      return result;
    }, (error) => {
      entry.status = "rejected";
      entry.error = error;
      throw error;
    }).finally(() => { pendingWritesRef.current -= 1; });
    entry.promise = task;
    accountSaveStatesRef.current.set(scope, entry);
    // Keep the serialization chain usable while retaining the raw outcome for logout.
    saveQueueRef.current = task.catch(() => {});
    return task;
  };

  const publishSettings = (nextSettings, persist = true, patch = null) => {
    const userId = getCurrentUser()?.id;
    if (!userId) { showMessage("يجب تسجيل الدخول لحفظ تفضيلات الحساب.", true); return Promise.resolve(); }
    settingsSnapshotRef.current = nextSettings;
    cacheUserPreferences(userId, nextSettings, { dispatch: true });
    if (!persist) return Promise.resolve(nextSettings);
    const version = ++settingsVersionRef.current;
    const entry = { userId, version, settings: nextSettings, status: "pending", promise: null };
    settingsPendingRef.current = entry;
    showMessage((TEXT[nextSettings.language] || TEXT.ar).saving);
    const task = settingsQueueRef.current.catch(() => {}).then(async () => {
      if (!sameAccount(userId)) throw new Error("SESSION_CHANGED");
      // A failed earlier patch is included in the newest complete draft on retry.
      entry.fullSave = !patch || settingsErrorRef.current?.userId === userId;
      return entry.fullSave ? saveCurrentUserPreferences(nextSettings, userId) : patchCurrentUserPreferences(patch, userId);
    }).then((saved) => {
      entry.status = "fulfilled";
      if (!sameAccount(userId)) return saved;
      if (entry.fullSave) settingsErrorRef.current = null;
      if (version === settingsVersionRef.current) {
        if (settingsPendingRef.current === entry) settingsPendingRef.current = null;
        settingsSnapshotRef.current = saved;
        if (mountedRef.current) setSettings(saved);
        showMessage((TEXT[saved.language] || TEXT.ar).saved);
      } else {
        cacheUserPreferences(userId, settingsSnapshotRef.current, { dispatch: true });
      }
      return saved;
    }, (error) => {
      entry.status = "rejected";
      if (sameAccount(userId)) {
        settingsErrorRef.current = { userId, error };
        showMessage(getUserPreferencesErrorMessage(error), true);
      }
      throw error;
    });
    entry.promise = task;
    settingsQueueRef.current = task.catch(() => {});
    return task;
  };

  const flushSettingsSave = (userId) => {
    const pending = settingsPendingRef.current;
    if (!pending || pending.userId !== userId) return Promise.resolve();
    if (!sameAccount(userId)) return Promise.reject(new Error("SESSION_CHANGED"));
    if (pending.status === "pending") return pending.promise;
    return publishSettings(pending.settings, true);
  };

  const publishProfile = async (nextProfile, persist = true, expectedUserId = getCurrentUser()?.id) => {
    if (!sameAccount(expectedUserId)) throw new Error("SESSION_CHANGED");
    let confirmedProfile = nextProfile;
    if (persist) {
      const changes = profileChanges(nextProfile);
      const savedUser = await updateCurrentUser(changes, expectedUserId);
      if (Object.keys(changes).some(key => String(savedUser?.[key] ?? "") !== String(changes[key] ?? ""))) throw mediaCommitError("PROFILE_SAVE_UNCONFIRMED");
      confirmedProfile = { ...nextProfile, ...changes, birthDate: changes.birthDate || "" };
    }
    if (!sameAccount(expectedUserId)) throw new Error("SESSION_CHANGED");
    // Never publish an older text snapshot over a newer edit made while saving.
    const visibleProfile = persist && pendingProfileRef.current?.profile !== nextProfile ? profileDraftRef.current : confirmedProfile;
    const storedProfile = { ...visibleProfile, name: visibleProfile.fullName };
    window.__TIBYAN_PROFILE__ = storedProfile;
    window.dispatchEvent(new CustomEvent("tibyan:profile-changed", { detail: storedProfile }));
    return confirmedProfile;
  };

  const flushProfileSave = () => {
    window.clearTimeout(profileTimerRef.current);
    profileTimerRef.current = null;
    const pending = pendingProfileRef.current;
    if (!pending) return Promise.resolve();
    if (!sameAccount(pending.userId)) return Promise.reject(new Error("SESSION_CHANGED"));
    if (profileFlightRef.current?.pending === pending) return profileFlightRef.current.promise;
    showMessage((TEXT[settingsSnapshotRef.current.language] || TEXT.ar).saving);
    const promise = enqueueAccountSave(pending.userId, () => publishProfile(pending.profile, true, pending.userId))
      .then((saved) => {
        // Do not discard a newer edit made while this draft was being saved.
        if (pendingProfileRef.current === pending) {
          pendingProfileRef.current = null;
          if (sameAccount(pending.userId)) setProfileSnapshot({ ...profileDraftRef.current, ...saved, avatar: profileDraftRef.current.avatar, cover: profileDraftRef.current.cover });
        }
        if (sameAccount(pending.userId) && pending.version === profileVersionRef.current) showMessage((TEXT[settingsSnapshotRef.current.language] || TEXT.ar).saved);
      })
      .catch((error) => {
        // The latest draft remains available for retry instead of being lost on failure.
        if (sameAccount(pending.userId)) showMessage(profileSaveError(error), true);
        throw error;
      })
      .finally(() => {
        if (profileFlightRef.current?.promise === promise) profileFlightRef.current = null;
      });
    profileFlightRef.current = { pending, promise };
    return promise;
  };

  const refreshProfileMedia = async (key, expectedUserId = accountRef.current) => {
    const pathKey = key === "cover" ? "coverPath" : "avatarPath";
    const path = profileDraftRef.current[pathKey];
    if (!path || !sameAccount(expectedUserId) || mediaBusyRef.current[key] || logoutRef.current) return;
    const version = imageVersionRef.current[key];
    const request = ++mediaRefreshRef.current[key];
    const isCurrent = () => mountedRef.current && sameAccount(expectedUserId) && imageVersionRef.current[key] === version && mediaRefreshRef.current[key] === request && profileDraftRef.current[pathKey] === path && !mediaBusyRef.current[key];
    try {
      const url = await getProfileMediaUrl(path, { userId: expectedUserId });
      if (!isCurrent()) return;
      const next = { ...profileDraftRef.current, [key]: url };
      setProfileSnapshot(next);
      if (pendingProfileRef.current) pendingProfileRef.current.profile = next;
      setMediaDisplayFailed(previous => ({ ...previous, [key]: false }));
      if (!mediaRetryRef.current[key] || mediaRetryRef.current[key].type === "refresh") {
        mediaRetryRef.current[key] = null;
        setMediaErrors(previous => ({ ...previous, [key]: "" }));
      }
      await publishProfile(next, false, expectedUserId);
    } catch (error) {
      if (!isCurrent() || (mediaRetryRef.current[key] && mediaRetryRef.current[key].type !== "refresh")) return;
      mediaRetryRef.current[key] = { type: "refresh", userId: expectedUserId };
      setMediaErrors(previous => ({ ...previous, [key]: getProfileMediaErrorMessage(error) }));
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    let requestId = 0;

    async function loadAccount() {
      const user = getCurrentUser();
      const userId = user?.id || "";
      const changedAccount = accountRef.current !== userId;
      accountRef.current = userId;
      if (changedAccount) {
        window.clearTimeout(profileTimerRef.current);
        pendingProfileRef.current = null;
        profileFlightRef.current = null;
        accountSaveStatesRef.current.clear();
        settingsPendingRef.current = null;
        settingsErrorRef.current = null;
        profileVersionRef.current += 1;
        settingsVersionRef.current += 1;
        imageVersionRef.current.avatar += 1;
        imageVersionRef.current.cover += 1;
        languageRequestRef.current += 1;
        profileReadyRef.current = false;
        mediaRetryRef.current = { avatar: null, cover: null };
        mediaBusyRef.current = { avatar: false, cover: false };
        setProfileReady(false);
        setMediaBusy({ avatar: false, cover: false });
        setMediaErrors({ avatar: "", cover: "" });
        setMediaDisplayFailed({ avatar: false, cover: false });
        setLanguageStatus("");
        setProfileSnapshot({ ...DEFAULT_PROFILE });
      }
      const currentRequest = ++requestId;
      const profileVersion = profileVersionRef.current;
      const settingsVersion = settingsVersionRef.current;
      const isCurrent = () => !cancelled && currentRequest === requestId && sameAccount(userId);
      setLoadingAccount(true);
      setAccountLoadError("");
      if (!pendingProfileRef.current && !settingsPendingRef.current) showMessage("");
      if (!settingsPendingRef.current) {
        const cached = readCachedUserPreferences(userId);
        settingsSnapshotRef.current = cached;
        setSettings(cached);
      }
      if (!userId) { if (!cancelled) setLoadingAccount(false); return; }

      try {
        const [preferencesResult, profileResult] = await Promise.allSettled([
          loadCurrentUserPreferences({ throwOnError: true }),
          supabase.from("profiles").select("id,full_name,phone,birth_date,gender,city,avatar_path,cover_path,metadata").eq("id", userId).single(),
        ]);
        if (!isCurrent()) return;
        const messages = [];
        if (preferencesResult.status === "fulfilled") {
          if (settingsVersion === settingsVersionRef.current && !settingsPendingRef.current) {
            const nextSettings = preferencesResult.value;
            setSettings(nextSettings);
            void publishSettings(nextSettings, false);
          }
        } else messages.push("تعذر تحميل تفضيلات الحساب. قد تكون القيم المعروضة آخر نسخة محفوظة على هذا الجهاز.");

        const profileRow = profileResult.status === "fulfilled" && !profileResult.value.error ? profileResult.value.data : null;
        if (!profileRow || profileRow.id !== userId) {
          messages.push("تعذر تحميل بيانات الملف الشخصي. أعد المحاولة قبل تعديلها.");
        } else if (profileVersion === profileVersionRef.current && !pendingProfileRef.current) {
          const previous = profileDraftRef.current;
          const avatarPath = profileRow.avatar_path ?? "";
          const coverPath = profileRow.cover_path ?? "";
          const nextProfile = {
            ...DEFAULT_PROFILE,
            fullName: profileRow.full_name ?? "", phone: profileRow.phone ?? "",
            email: profileRow.metadata?.contact_email ?? user.email ?? "",
            city: profileRow.city ?? "", birthDate: profileRow.birth_date ?? "", gender: profileRow.gender ?? "",
            avatarPath, coverPath,
            avatar: previous.avatarPath === avatarPath ? previous.avatar : "",
            cover: previous.coverPath === coverPath ? previous.cover : "",
          };
          setProfileSnapshot(nextProfile);
          profileReadyRef.current = true;
          setProfileReady(true);
          await publishProfile(nextProfile, false, userId);
          void refreshProfileMedia("avatar", userId);
          void refreshProfileMedia("cover", userId);
        }
        if (isCurrent()) setAccountLoadError(messages.join(" "));
      } catch {
        if (isCurrent()) setAccountLoadError("تعذر تحميل بيانات الحساب. تحقق من الاتصال ثم أعد المحاولة.");
      } finally {
        if (!cancelled && currentRequest === requestId) setLoadingAccount(false);
      }
    }
    loadAccountRef.current = loadAccount;
    const onAuthChanged = () => {
      const changedAccount = accountRef.current !== (getCurrentUser()?.id || "");
      if (changedAccount || (!pendingProfileRef.current && !pendingWritesRef.current && !settingsPendingRef.current && !logoutRef.current)) void loadAccount();
    };
    const onStorage = (event) => { if (!event.key || event.key === "tebyan-session") onAuthChanged(); };
    const onPageHide = () => { void flushProfileSave().catch(() => {}); };
    const refreshMedia = () => { if (document.visibilityState !== "hidden") { void refreshProfileMedia("avatar"); void refreshProfileMedia("cover"); } };
    const mediaTimer = window.setInterval(refreshMedia, 55 * 60 * 1000);
    window.addEventListener("tibyan:auth-changed", onAuthChanged);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("focus", refreshMedia);
    void loadAccount();
    return () => {
      cancelled = true;
      requestId += 1;
      mountedRef.current = false;
      languageRequestRef.current += 1;
      mediaRetryRef.current = { avatar: null, cover: null };
      loadAccountRef.current = null;
      // Route changes must not discard the final edit waiting in the debounce timer.
      void flushProfileSave().catch(() => {});
      window.clearInterval(mediaTimer);
      window.removeEventListener("tibyan:auth-changed", onAuthChanged);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("focus", refreshMedia);
    };
  }, []);

  const updateSetting = (key, value) => {
    if (logoutRef.current || !sameAccount(accountRef.current)) return;
    const next = { ...settingsSnapshotRef.current, [key]: value };
    setSettings(next);
    void publishSettings(next, true, { [key]: value }).catch(() => {});
  };

  const updateProfile = (key, value) => {
    const userId = getCurrentUser()?.id;
    if (logoutRef.current || loadingAccount || !profileReadyRef.current || !sameAccount(userId) || accountRef.current !== userId) return;
    const next = { ...profileDraftRef.current, [key]: value };
    const version = ++profileVersionRef.current;
    setProfileSnapshot(next);
    pendingProfileRef.current = { profile: next, userId, version };
    showMessage((TEXT[settingsSnapshotRef.current.language] || TEXT.ar).saving);
    window.clearTimeout(profileTimerRef.current);
    profileTimerRef.current = window.setTimeout(() => { void flushProfileSave().catch(() => {}); }, 700);
  };

  const langMeta = LANGUAGES.find((item) => item.code === settings.language) || LANGUAGES[0];
  const t = TEXT[settings.language] || TEXT.ar;

  const updateProfileImage = async (key, file) => {
    const userId = getCurrentUser()?.id;
    if (!file || !userId || loadingAccount || !profileReadyRef.current || logoutRef.current || mediaBusyRef.current[key]) return;
    const version = ++imageVersionRef.current[key];
    const pathKey = key === "cover" ? "coverPath" : "avatarPath";
    const isCurrent = () => mountedRef.current && sameAccount(userId) && imageVersionRef.current[key] === version;
    mediaBusyRef.current[key] = true;
    mediaRetryRef.current[key] = { type: "upload", file, userId };
    setMediaBusy(previous => ({ ...previous, [key]: true }));
    setMediaErrors(previous => ({ ...previous, [key]: "" }));
    try {
      showMessage(t.saving);
      await enqueueAccountSave(userId, async () => {
        if (!isCurrent()) return;
        const { path, url } = await uploadProfileMedia(file, { userId, kind: key });
        if (!isCurrent()) return;
        const savedUser = await updateCurrentUser({ [pathKey]: path }, userId);
        if (!isCurrent()) return;
        if (String(savedUser?.[pathKey] || "") !== path) throw mediaCommitError();
        const next = { ...profileDraftRef.current, [key]: url, [pathKey]: path };
        profileVersionRef.current += 1;
        setProfileSnapshot(next);
        if (pendingProfileRef.current) pendingProfileRef.current.profile = next;
        setMediaDisplayFailed(previous => ({ ...previous, [key]: false }));
        await publishProfile(next, false, userId);
        mediaRetryRef.current[key] = null;
        showMessage(t.saved);
      }, pathKey);
    } catch (error) {
      if (isCurrent()) {
        const message = error?.code === "PROFILE_SAVE_UNCONFIRMED" ? profileSaveError(error) : getProfileMediaErrorMessage(error);
        setMediaErrors(previous => ({ ...previous, [key]: message }));
        showMessage(message, true);
      }
    } finally {
      if (isCurrent()) {
        mediaBusyRef.current[key] = false;
        setMediaBusy(previous => ({ ...previous, [key]: false }));
      }
    }
    // Keep previous and uploaded objects after replacement or ambiguous errors.
  };

  const removeProfileImage = async (key, cleanupPath = null) => {
    const userId = getCurrentUser()?.id;
    if (!userId || loadingAccount || !profileReadyRef.current || logoutRef.current || mediaBusyRef.current[key]) return;
    const version = ++imageVersionRef.current[key];
    const pathKey = key === "cover" ? "coverPath" : "avatarPath";
    const existingPath = cleanupPath || profileDraftRef.current[pathKey];
    const isCurrent = () => mountedRef.current && sameAccount(userId) && imageVersionRef.current[key] === version;
    mediaBusyRef.current[key] = true;
    mediaRetryRef.current[key] = { type: "remove", userId, path: cleanupPath };
    setMediaBusy(previous => ({ ...previous, [key]: true }));
    setMediaErrors(previous => ({ ...previous, [key]: "" }));
    try {
      showMessage(t.saving);
      await enqueueAccountSave(userId, async () => {
        if (!isCurrent()) return;
        if (!cleanupPath) {
          // Confirm the profile no longer references this image before deleting storage.
          const savedUser = await updateCurrentUser({ [pathKey]: "" }, userId);
          if (!isCurrent()) return;
          if (String(savedUser?.[pathKey] || "") !== "") throw mediaCommitError();
          const next = { ...profileDraftRef.current, [key]: "", [pathKey]: "" };
          profileVersionRef.current += 1;
          setProfileSnapshot(next);
          if (pendingProfileRef.current) pendingProfileRef.current.profile = next;
          setMediaDisplayFailed(previous => ({ ...previous, [key]: false }));
          await publishProfile(next, false, userId);
          mediaRetryRef.current[key] = { type: "remove", userId, path: existingPath };
        }
        const currentUser = getCurrentUser();
        // A file still used by the other profile image must remain available.
        const stillReferenced = currentUser?.avatarPath === existingPath || currentUser?.coverPath === existingPath;
        if (existingPath && !stillReferenced) await removeProfileMedia(existingPath, { userId });
        if (!isCurrent()) return;
        mediaRetryRef.current[key] = null;
        showMessage(t.saved);
      }, pathKey);
    } catch (error) {
      if (isCurrent()) {
        const detail = getProfileMediaErrorMessage(error);
        const unlinked = Boolean(mediaRetryRef.current[key]?.path) && !profileDraftRef.current[pathKey];
        const message = unlinked ? "أُزيلت الصورة من ملفك الشخصي، لكن تعذر تأكيد حذف ملفها المخزّن. " + detail : detail;
        setMediaErrors(previous => ({ ...previous, [key]: message }));
        showMessage(message, true);
      }
    } finally {
      if (isCurrent()) {
        mediaBusyRef.current[key] = false;
        setMediaBusy(previous => ({ ...previous, [key]: false }));
      }
    }
  };

  const retryMedia = (key) => {
    const pending = mediaRetryRef.current[key];
    if (!pending || !sameAccount(pending.userId) || logoutRef.current) return;
    if (pending.type === "upload") void updateProfileImage(key, pending.file);
    else if (pending.type === "remove") void removeProfileImage(key, pending.path);
    else void refreshProfileMedia(key, pending.userId);
  };

  const onMediaDisplayError = (key, url) => {
    const userId = accountRef.current;
    if (!sameAccount(userId) || profileDraftRef.current[key] !== url || mediaBusyRef.current[key]) return;
    setMediaDisplayFailed(previous => ({ ...previous, [key]: true }));
    if (mediaRetryRef.current[key] && mediaRetryRef.current[key].type !== "refresh") return;
    mediaRetryRef.current[key] = { type: "refresh", userId };
    setMediaErrors(previous => ({ ...previous, [key]: "تعذر عرض الصورة المحفوظة. أعد تحميلها أو اختر صورة أخرى." }));
  };

  const retryPendingChanges = async () => {
    if (retryRef.current || logoutRef.current) return;
    const userId = accountRef.current;
    if (!sameAccount(userId)) return;
    retryRef.current = true;
    setRetrying(true);
    try {
      await flushProfileSave();
      await flushSettingsSave(userId);
      if (accountLoadError && sameAccount(userId)) await loadAccountRef.current?.();
    } catch (error) {
      if (sameAccount(userId)) showMessage(settingsErrorRef.current?.error === error ? getUserPreferencesErrorMessage(error) : profileSaveError(error), true);
    } finally { retryRef.current = false; if (mountedRef.current) setRetrying(false); }
  };

  const resetSettings = () => {
    if (logoutRef.current) return;
    const next = { ...settingsSnapshotRef.current, ...DEFAULT_SETTINGS };
    setSettings(next);
    void publishSettings(next, true, DEFAULT_SETTINGS).catch(() => {});
    setActivePanel(null);
  };

  const logout = async () => {
    if (logoutRef.current || retryRef.current) return;
    const userId = getCurrentUser()?.id;
    logoutRef.current = true;
    setLoggingOut(true);
    try {
      await flushProfileSave();
      await flushSettingsSave(userId);
      await Promise.all([saveQueueRef.current, settingsQueueRef.current]);
      // Serialization chains catch errors; the latest raw result for each field does not.
      await Promise.all(Array.from(accountSaveStatesRef.current.values())
        .filter(entry => entry.userId === userId).map(entry => entry.promise));
      if (settingsErrorRef.current?.userId === userId) throw settingsErrorRef.current.error;
      if (!sameAccount(userId)) throw new Error("SESSION_CHANGED");
      await logoutAuth();
      try { localStorage.removeItem("tebyan-profile"); } catch { /* Storage may be disabled. */ }
      navigate("/login", { replace: true });
    } catch (error) {
      if (sameAccount(userId)) showMessage(error?.code === "LOGOUT_FAILED" ? "تعذر تسجيل الخروج. تحقق من الاتصال وحاول مجددًا." : "لم يكتمل تسجيل الخروج لأن بعض التغييرات لم تُحفظ. راجع رسالة الخطأ وأعد المحاولة.", true);
    } finally { logoutRef.current = false; if (mountedRef.current) setLoggingOut(false); }
  };

  const changeLanguage = async (languageCode) => {
    if (logoutRef.current || !sameAccount(accountRef.current)) return;
    const userId = accountRef.current;
    const request = ++languageRequestRef.current;
    const isCurrent = () => mountedRef.current && sameAccount(userId) && request === languageRequestRef.current;
    const status = LANGUAGE_STATUS[languageCode] || LANGUAGE_STATUS.ar;
    setLanguageStatus(status.preparing);
    setLanguageProgress(0);
    if (languageCode !== settingsSnapshotRef.current.language) updateSetting("language", languageCode);
    if (typeof document !== "undefined") {
      const selectedLanguage = LANGUAGES.find((item) => item.code === languageCode);
      document.documentElement.lang = languageCode;
      document.documentElement.dir = selectedLanguage?.dir || "rtl";
    }
    try {
      const prepareLanguage = window.__TIBYAN_PREPARE_LANGUAGE__;
      if (typeof prepareLanguage !== "function") {
        if (isCurrent()) setLanguageStatus(languageCode === "ar" ? status.ready : status.unavailable);
        return;
      }
      const result = await prepareLanguage(languageCode, (progress) => {
        if (isCurrent()) setLanguageProgress(Math.round(Math.max(0, Math.min(1, Number(progress) || 0)) * 100));
      });
      if (isCurrent()) {
        setLanguageProgress(100);
        setLanguageStatus(!result?.ok ? status.unavailable : result.partial ? status.partial : status.ready);
      }
    } catch { if (isCurrent()) setLanguageStatus(status.unavailable); }
  };

  const settingItems = [
    { id: "profile", label: t.profile, sub: t.profileSub, Icon: UserIcon, tone: "profile" },
    { id: "language", label: t.language, sub: t.languageSub, Icon: GlobeIcon, tone: "blue" },
    { id: "appearance", label: t.appearance, sub: t.appearanceSub, Icon: AppearanceIcon, tone: "violet" },
    { id: "notifications", label: t.notifications, sub: t.notificationsSub, Icon: BellIcon, tone: "amber" },
    { id: "privacy", label: t.privacy, sub: t.privacySub, Icon: ShieldIcon, tone: "emerald" },
    { id: "accessibility", label: t.accessibility, sub: t.accessibilitySub, Icon: AccessibilityIcon, tone: "cyan" },
    { id: "data", label: t.data, sub: t.dataSub, Icon: DataIcon, tone: "rose" },
    { id: "about", label: t.about, sub: t.aboutSub, Icon: InfoIcon, tone: "slate" },
  ];

  const renderPanelContent = (panelId) => {
    if (panelId === "profile") {
      return (
        <div className="tibyan-profile-settings">
          <div
            className={`tibyan-profile-preview ${profile.cover && !mediaDisplayFailed.cover ? "has-cover" : ""}`}
            style={profile.cover && !mediaDisplayFailed.cover ? { backgroundImage: `linear-gradient(90deg,rgba(5,65,118,.16),rgba(5,65,118,.04)),url("${profile.cover}")` } : undefined}
          >
            {profile.cover && <img src={profile.cover} alt="" hidden onError={() => onMediaDisplayError("cover", profile.cover)} />}
            <span className="tibyan-profile-avatar">
              {profile.avatar && !mediaDisplayFailed.avatar ? <img src={profile.avatar} alt={t.profileAvatar} onError={() => onMediaDisplayError("avatar", profile.avatar)} /> : <UserIcon />}
            </span>
            <div className="tibyan-profile-preview-copy">
              <strong>{profile.fullName || t.profile}</strong>
              <small>{profile.phone || profile.email || t.profileSub}</small>
            </div>
          </div>

          <div className="tibyan-profile-media-actions">
            <div>
              <small>{t.profileCover}</small>
              <div>
                <label className="tibyan-profile-media-button">
                  <CameraIcon /> {t.changeCover}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp" disabled={loadingAccount || !profileReady || loggingOut || mediaBusy.cover} onChange={(event) => { void updateProfileImage("cover", event.target.files?.[0]); event.target.value = ""; }} />
                </label>
                {profile.coverPath && <button type="button" disabled={loadingAccount || !profileReady || loggingOut || mediaBusy.cover} onClick={() => void removeProfileImage("cover")}>{t.removeCover}</button>}
              </div>
              {mediaBusy.cover && <small role="status">{t.saving}</small>}
              {mediaErrors.cover && <p className="tibyan-profile-media-error" role="alert">{mediaErrors.cover} <button type="button" disabled={mediaBusy.cover || loggingOut} onClick={() => retryMedia("cover")}>إعادة المحاولة</button></p>}
            </div>

            <div>
              <small>{t.profileAvatar}</small>
              <div>
                <label className="tibyan-profile-media-button">
                  <CameraIcon /> {t.changeAvatar}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp" disabled={loadingAccount || !profileReady || loggingOut || mediaBusy.avatar} onChange={(event) => { void updateProfileImage("avatar", event.target.files?.[0]); event.target.value = ""; }} />
                </label>
                {profile.avatarPath && <button type="button" disabled={loadingAccount || !profileReady || loggingOut || mediaBusy.avatar} onClick={() => void removeProfileImage("avatar")}>{t.removeAvatar}</button>}
              </div>
              {mediaBusy.avatar && <small role="status">{t.saving}</small>}
              {mediaErrors.avatar && <p className="tibyan-profile-media-error" role="alert">{mediaErrors.avatar} <button type="button" disabled={mediaBusy.avatar || loggingOut} onClick={() => retryMedia("avatar")}>إعادة المحاولة</button></p>}
            </div>
          </div>

          <div className="tibyan-profile-form-grid">
            <label className="tibyan-profile-field">
              <span>{t.fullName}</span>
              <input value={profile.fullName} maxLength={120} disabled={loadingAccount || !profileReady || loggingOut} onChange={(event) => updateProfile("fullName", event.target.value)} placeholder={t.profileNamePlaceholder} autoComplete="name" />
            </label>
            <label className="tibyan-profile-field">
              <span>{t.phone}</span>
              <input value={profile.phone} maxLength={32} disabled={loadingAccount || !profileReady || loggingOut} onChange={(event) => updateProfile("phone", normalizeDigits(event.target.value))} placeholder={t.phonePlaceholder} inputMode="tel" autoComplete="tel" />
            </label>
            <label className="tibyan-profile-field">
              <span>{t.email}</span>
              <input type="email" value={profile.email} readOnly placeholder={t.emailPlaceholder} autoComplete="email" />
            </label>
            <label className="tibyan-profile-field">
              <span>{t.city}</span>
              <input value={profile.city} maxLength={120} disabled={loadingAccount || !profileReady || loggingOut} onChange={(event) => updateProfile("city", event.target.value)} placeholder={t.cityPlaceholder} autoComplete="address-level2" />
            </label>
            <label className="tibyan-profile-field">
              <span>{t.birthDate}</span>
              <input type="date" max={businessDate()} value={profile.birthDate} disabled={loadingAccount || !profileReady || loggingOut} onChange={(event) => updateProfile("birthDate", event.target.value)} />
            </label>
            <label className="tibyan-profile-field">
              <span>{t.gender}</span>
              <select disabled={loadingAccount || !profileReady || loggingOut} value={profile.gender} onChange={(event) => updateProfile("gender", event.target.value)}>
                <option value="">{t.genderSelect}</option>
                <option value="male">{t.male}</option>
                <option value="female">{t.female}</option>
              </select>
            </label>
          </div>

          <p className={`tibyan-profile-hint ${profileMessage === t.imageError ? "error" : ""}`}>
            {loadingAccount ? "جاري تحميل بيانات الحساب…" : !profileReady ? "أعد تحميل بيانات الحساب لبدء التعديل." : t.profileHint}
          </p>
        </div>
      );
    }

    if (panelId === "language") {
      return (
        <>
          <div className="tibyan-language-list">
            {LANGUAGES.map((language) => (
              <button
                key={language.code}
                type="button"
                className={`tibyan-language-option ${settings.language === language.code ? "active" : ""}`}
                disabled={loggingOut}
                aria-pressed={settings.language === language.code}
                onClick={() => void changeLanguage(language.code)}
              >
                <span className="tibyan-language-badge">{language.short}</span>
                <strong>{language.name}</strong>
                <span className="tibyan-language-check">
                  {settings.language === language.code && <CheckIcon />}
                </span>
              </button>
            ))}
          </div>
          {languageStatus && (
            <p className="tibyan-settings-hint" role="status" aria-live="polite">
              {languageStatus}
              {languageProgress > 0 && languageProgress < 100 ? ` ${languageProgress}%` : ""}
            </p>
          )}
        </>
      );
    }

    if (panelId === "appearance") {
      const themes = [["light", t.themeLight, SunIcon], ["dark", t.themeDark, MoonIcon], ["system", t.themeSystem, DeviceIcon]];
      return (
        <>
          <div className="tibyan-theme-grid">
            {themes.map(([value, label, ThemeIcon]) => (
              <button key={value} type="button" disabled={loggingOut} aria-pressed={settings.theme === value} className={`tibyan-theme-card ${settings.theme === value ? "active" : ""}`} onClick={() => updateSetting("theme", value)}>
                <span><ThemeIcon /></span><strong>{label}</strong>{settings.theme === value && <i><CheckIcon /></i>}
              </button>
            ))}
          </div>
          <p className="tibyan-settings-hint">{t.themeHint}</p>
        </>
      );
    }

    if (panelId === "notifications") {
      return (
        <div className="tibyan-settings-switches">
          <SettingSwitch label={t.notificationsEnabled} checked={settings.notificationsEnabled} disabled={loggingOut} onChange={(v) => updateSetting("notificationsEnabled", v)} />
          <SettingSwitch label={t.appointmentReminders} checked={settings.appointmentReminders} disabled={loggingOut || !settings.notificationsEnabled} onChange={(v) => updateSetting("appointmentReminders", v)} />
          <SettingSwitch label={t.reportNotifications} checked={settings.reportNotifications} disabled={loggingOut || !settings.notificationsEnabled} onChange={(v) => updateSetting("reportNotifications", v)} />
          <SettingSwitch label={t.pharmacyNotifications} checked={settings.pharmacyNotifications} disabled={loggingOut || !settings.notificationsEnabled} onChange={(v) => updateSetting("pharmacyNotifications", v)} />
        </div>
      );
    }

    if (panelId === "privacy") {
      return (
        <>
          <div className="tibyan-settings-switches">
            <SettingSwitch label={t.lockOnBackground} checked={settings.lockOnBackground} disabled={loggingOut} onChange={(v) => updateSetting("lockOnBackground", v)} />
            <SettingSwitch label={t.hideSensitivePreview} checked={settings.hideSensitivePreview} disabled={loggingOut} onChange={(v) => updateSetting("hideSensitivePreview", v)} />
          </div>
          <p className="tibyan-settings-hint">{t.privacyHint}</p>
        </>
      );
    }

    if (panelId === "accessibility") {
      return (
        <div className="tibyan-settings-switches">
          <SettingSwitch label={t.largeText} checked={settings.largeText} disabled={loggingOut} onChange={(v) => updateSetting("largeText", v)} />
          <SettingSwitch label={t.highContrast} checked={settings.highContrast} disabled={loggingOut} onChange={(v) => updateSetting("highContrast", v)} />
          <SettingSwitch label={t.reducedMotion} checked={settings.reducedMotion} disabled={loggingOut} onChange={(v) => updateSetting("reducedMotion", v)} />
        </div>
      );
    }

    if (panelId === "data") {
      return (
        <>
          <div className="tibyan-settings-switches">
            <SettingSwitch label={t.dataSaver} checked={settings.dataSaver} disabled={loggingOut} onChange={(v) => updateSetting("dataSaver", v)} />
            <SettingSwitch label={t.autoSync} checked={settings.autoSync} disabled={loggingOut} onChange={(v) => updateSetting("autoSync", v)} />
          </div>
          <button type="button" className="tibyan-reset-settings" disabled={loggingOut} onClick={resetSettings}>{t.resetSettings}</button>
          <p className="tibyan-settings-hint">{t.dataHint}</p>
        </>
      );
    }

    if (panelId === "about") {
      return (
        <>
          <div className="tibyan-about-card">
            <span className="tibyan-about-logo"><TibyanLogo /></span>
            <div><strong>{t.appName}</strong><small>{t.appTagline}</small></div>
          </div>
          <p className="tibyan-about-copy">{t.aboutBody}</p>
          <div className="tibyan-about-version"><span>{t.version}</span><strong>{t.versionValue}</strong></div>
        </>
      );
    }

    return null;
  };

  const renderPanel = () => (
    <>
      <section className="tibyan-settings-hero">
        <div className="tibyan-settings-hero-icon"><SettingsIcon /></div>
        <div className="tibyan-settings-hero-copy"><strong>{t.settings}</strong><small>{t.settingsSubtitle}</small></div>
        <button type="button" className="tibyan-page-back" onClick={() => navigate(homePath)} aria-label={t.back}><ArrowIcon /></button>
      </section>

      {accountLoadError && <p className="tibyan-settings-feedback error" role="alert">{accountLoadError} <button type="button" disabled={loadingAccount || retrying || loggingOut} onClick={() => void retryPendingChanges()}>إعادة تحميل البيانات</button></p>}
      {profileMessage && <p className={`tibyan-settings-feedback ${messageIsError ? "error" : ""}`} role={messageIsError ? "alert" : "status"} aria-live="polite">{profileMessage}{messageIsError && (pendingProfileRef.current || settingsPendingRef.current) && <button type="button" disabled={retrying || loggingOut} onClick={() => void retryPendingChanges()}>إعادة الحفظ</button>}</p>}

      <section className="tibyan-settings-grid" aria-label={t.settings}>
        {settingItems.map(({ id, label, sub, Icon, tone }) => {
          const isOpen = activePanel === id;
          return (
            <div key={id} className={`tibyan-settings-accordion ${id === "profile" ? "profile" : ""} ${isOpen ? "open" : ""}`}>
              <button
                type="button"
                className={`tibyan-settings-item ${isOpen ? "open" : ""}`}
                onClick={() => setActivePanel((current) => current === id ? null : id)}
                aria-expanded={isOpen}
                aria-controls={`tibyan-settings-panel-${id}`}
              >
                <IconTile tone={tone}><Icon /></IconTile>
                <span className="tibyan-settings-item-copy"><strong>{label}</strong><small>{sub}</small></span>
                <ChevronIcon className="tibyan-settings-chevron" />
              </button>

              <div
                id={`tibyan-settings-panel-${id}`}
                className={`tibyan-settings-dropdown ${isOpen ? "open" : ""}`}
              >
                {isOpen && (
                  <div className="tibyan-settings-dropdown-inner">
                    {renderPanelContent(id)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <button type="button" className="tibyan-settings-logout" disabled={loggingOut || retrying} aria-busy={loggingOut} onClick={logout}>
        <IconTile tone="danger"><LogoutIcon /></IconTile>
        <span><strong>{t.logout}</strong></span>
        <ChevronIcon />
      </button>
    </>
  );

  return (
    <div className="tibyan-settings-page-shell" dir={langMeta.dir}>
      {showHeader && <TibyanHeader homePath={homePath} settingsPath="/main/settings" />}
      <main className="tibyan-settings-page">
        <div className="tibyan-settings-orb orb-one" aria-hidden="true" />
        <div className="tibyan-settings-orb orb-two" aria-hidden="true" />
        <div className="tibyan-settings-container">{renderPanel()}</div>
      </main>
      <style>{SETTINGS_STYLES}</style>
    </div>
  );
}

function PanelHeader({ title, subtitle, onBack, backLabel }) {
  return (
    <div className="tibyan-settings-subhead">
      <button type="button" className="tibyan-settings-back" onClick={onBack} aria-label={backLabel}><ArrowIcon /></button>
      <div><strong>{title}</strong><small>{subtitle}</small></div>
    </div>
  );
}

const SETTINGS_STYLES = `
  .tibyan-settings-feedback{margin:0;padding:10px 14px;border-radius:12px;background:#eef8fb;color:#176586;font-size:13px;line-height:1.7}.tibyan-settings-feedback.error{background:#fff1f1;color:#a72f3e}
  .tibyan-settings-feedback button,.tibyan-profile-media-error button{margin-inline-start:8px;padding:4px 9px;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer}
  .tibyan-profile-media-error{margin:8px 0 0;color:#a72f3e;font-size:12px;line-height:1.7}
  .tibyan-settings-page-shell button:disabled,.tibyan-profile-media-button:has(input:disabled){opacity:.6;cursor:wait}
  .tibyan-settings-page-shell,.tibyan-settings-page-shell *{box-sizing:border-box}
  .tibyan-settings-page-shell{min-height:100vh;font-family:var(--font-tibyan,"IBM Plex Sans Arabic"),Tahoma,Arial,sans-serif}
  .tibyan-settings-page{position:relative;min-height:calc(100vh - 76px);overflow:hidden;padding:30px 18px 56px;background:linear-gradient(180deg,#f7fbfe 0%,#eef5f9 100%);color:#315f7a}
  .tibyan-settings-container{position:relative;z-index:2;width:min(900px,100%);margin:0 auto;display:grid;gap:16px}
  .tibyan-settings-orb{position:absolute;border-radius:50%;filter:blur(1px);pointer-events:none;opacity:.42}
  .tibyan-settings-orb.orb-one{width:330px;height:330px;top:-110px;right:-90px;background:radial-gradient(circle at 35% 35%,rgba(48,207,205,.32),rgba(8,118,217,.05) 62%,transparent 70%)}
  .tibyan-settings-orb.orb-two{width:420px;height:420px;bottom:-210px;left:-170px;background:radial-gradient(circle at 45% 45%,rgba(8,118,217,.17),rgba(53,200,111,.04) 60%,transparent 72%)}

  .tibyan-settings-hero{position:relative;display:grid;grid-template-columns:64px minmax(0,1fr) 46px;align-items:center;gap:14px;padding:18px;border:1px solid rgba(8,118,217,.10);border-radius:26px;background:rgba(255,255,255,.90);box-shadow:0 20px 55px rgba(3,77,132,.10);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
  .tibyan-page-back{width:44px;height:44px;display:grid;place-items:center;border:1px solid rgba(8,118,217,.10);border-radius:14px;background:#f7fcff;color:#0876d9;box-shadow:0 8px 20px rgba(3,77,132,.07)}
  .tibyan-page-back svg{width:19px;height:19px}
  [dir="ltr"] .tibyan-page-back svg{transform:scaleX(-1)}
  .tibyan-settings-hero-icon{width:64px;height:64px;display:grid;place-items:center;color:#0876d9;background:transparent;box-shadow:none;transform:none}
  .tibyan-settings-hero-icon svg{width:34px;height:34px;filter:none}
  .tibyan-settings-hero-copy strong,.tibyan-settings-hero-copy small{display:block}.tibyan-settings-hero-copy strong{color:#075b96;font-size:24px;font-weight:950}.tibyan-settings-hero-copy small{margin-top:5px;color:#7191a2;font-size:11px;font-weight:750}

  .tibyan-settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
  .tibyan-settings-accordion{min-width:0;display:grid;gap:0}
  .tibyan-settings-item,.tibyan-settings-logout{width:100%;display:grid;grid-template-columns:56px minmax(0,1fr) 20px;align-items:center;gap:12px;padding:12px;border:1px solid rgba(7,92,145,.08);border-radius:20px;background:rgba(255,255,255,.88);color:#315f7a;text-align:start;box-shadow:0 11px 26px rgba(3,77,132,.055);transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease,background .18s ease,border-radius .18s ease}
  .tibyan-settings-item:hover{transform:translateY(-2px);border-color:rgba(8,118,217,.16);background:#fff;box-shadow:0 16px 34px rgba(3,77,132,.09)}
  .tibyan-settings-accordion.open .tibyan-settings-item{border-radius:20px 20px 14px 14px;border-color:rgba(8,118,217,.16);background:#fff}
  .tibyan-settings-item-copy{min-width:0}.tibyan-settings-item-copy strong,.tibyan-settings-item-copy small{display:block}.tibyan-settings-item-copy strong{font-size:13px;font-weight:900;color:#244f69}.tibyan-settings-item-copy small{margin-top:3px;color:#8aa0ad;font-size:9.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .tibyan-settings-chevron{width:16px;height:16px;color:#a0b3be;transform:scaleX(-1);transition:transform .2s ease,color .2s ease}[dir="ltr"] .tibyan-settings-chevron{transform:none}
  .tibyan-settings-accordion.open .tibyan-settings-chevron{transform:rotate(90deg);color:#0876d9}[dir="ltr"] .tibyan-settings-accordion.open .tibyan-settings-chevron{transform:rotate(90deg)}
  .tibyan-settings-dropdown{display:none}
  .tibyan-settings-dropdown.open{display:block}
  .tibyan-settings-dropdown-inner{display:grid;gap:12px;margin-top:7px;padding:12px;border:1px solid rgba(8,118,217,.09);border-radius:14px 14px 20px 20px;background:rgba(255,255,255,.92);box-shadow:0 13px 30px rgba(3,77,132,.065)}

  .tibyan-settings-accordion.profile.open{grid-column:1/-1}
  .tibyan-profile-settings{display:grid;gap:13px}
  .tibyan-profile-preview{position:relative;min-height:172px;display:flex;align-items:flex-end;gap:13px;padding:18px;overflow:hidden;border:1px solid rgba(8,118,217,.10);border-radius:19px;background:radial-gradient(circle at 15% 10%,rgba(46,207,205,.26),transparent 32%),linear-gradient(135deg,#0a78d1 0%,#0a9eb5 58%,#35c86f 130%);background-size:cover;background-position:center;color:#fff}
  .tibyan-profile-preview::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 22%,rgba(3,38,68,.52) 100%);pointer-events:none}
  .tibyan-profile-avatar{position:relative;z-index:2;width:78px;height:78px;flex:0 0 78px;display:grid;place-items:center;overflow:hidden;border:4px solid rgba(255,255,255,.94);border-radius:50%;background:#f6fbfe;color:#0876d9;box-shadow:0 10px 24px rgba(1,40,70,.22)}
  .tibyan-profile-avatar img{width:100%;height:100%;display:block;object-fit:cover}
  .tibyan-profile-avatar svg{width:34px;height:34px}
  .tibyan-profile-preview-copy{position:relative;z-index:2;min-width:0;padding-bottom:5px}
  .tibyan-profile-preview-copy strong,.tibyan-profile-preview-copy small{display:block}
  .tibyan-profile-preview-copy strong{font-size:20px;font-weight:950;text-shadow:0 2px 8px rgba(0,40,75,.25)}
  .tibyan-profile-preview-copy small{margin-top:3px;font-size:10px;font-weight:750;opacity:.92}
  .tibyan-profile-media-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
  .tibyan-profile-media-actions>div{display:grid;gap:7px;padding:11px;border:1px solid rgba(7,92,145,.08);border-radius:15px;background:#fff}
  .tibyan-profile-media-actions small{color:#7895a5;font-size:9px;font-weight:850}
  .tibyan-profile-media-actions>div>div{display:flex;flex-wrap:wrap;gap:7px}
  .tibyan-profile-media-button,.tibyan-profile-media-actions button{min-height:38px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:7px 10px;border-radius:11px;font-size:9px;font-weight:900}
  .tibyan-profile-media-button{border:0;background:linear-gradient(145deg,#0876d9,#0aa9ba);color:#fff;cursor:pointer}
  .tibyan-profile-media-button input{display:none}
  .tibyan-profile-media-button svg{width:15px;height:15px}
  .tibyan-profile-media-actions button{border:1px solid rgba(217,54,69,.10);background:#fff7f7;color:#c84150}
  .tibyan-profile-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .tibyan-profile-field{display:grid;gap:6px;min-width:0}
  .tibyan-profile-field>span{color:#315f7a;font-size:10px;font-weight:900}
  .tibyan-profile-field input,.tibyan-profile-field select{width:100%;min-width:0;min-height:44px;padding:9px 11px;border:1px solid rgba(7,92,145,.12);border-radius:12px;outline:0;background:#f9fcfe;color:#315f7a;font:inherit;font-size:11px}
  .tibyan-profile-field input:focus,.tibyan-profile-field select:focus{border-color:#0aa9ba;box-shadow:0 0 0 3px rgba(10,169,186,.08);background:#fff}
  .tibyan-profile-hint{margin:0;padding:10px 11px;border-radius:12px;background:#eff8fb;color:#678797;font-size:9px;font-weight:750;line-height:1.7}
  .tibyan-profile-hint.error{background:#fff3f3;color:#b6424e}

  .tibyan-settings-icon3d{position:relative;width:54px;height:54px;display:grid;place-items:center;background:transparent;box-shadow:none;transform:none;overflow:visible}
  .tibyan-settings-icon3d::before,.tibyan-settings-icon3d::after{display:none}
  .tibyan-settings-icon3d svg{position:relative;z-index:2;width:29px;height:29px;filter:none}
  .tibyan-settings-icon3d.profile{color:#0a8f9d}.tibyan-settings-icon3d.blue{color:#0876d9}.tibyan-settings-icon3d.violet{color:#7558df}.tibyan-settings-icon3d.amber{color:#e8931d}.tibyan-settings-icon3d.emerald{color:#12a987}.tibyan-settings-icon3d.cyan{color:#0798bf}.tibyan-settings-icon3d.rose{color:#df4d79}.tibyan-settings-icon3d.slate{color:#55778b}.tibyan-settings-icon3d.danger{color:#d93645}

  .tibyan-settings-logout{grid-template-columns:56px minmax(0,1fr) 20px;border-color:rgba(217,54,69,.10);background:rgba(255,248,248,.92);color:#d93645}.tibyan-settings-logout strong{font-size:13px;font-weight:900}.tibyan-settings-logout>svg{width:16px;height:16px;opacity:.55;transform:scaleX(-1)}[dir="ltr"] .tibyan-settings-logout>svg{transform:none}

  .tibyan-settings-detail-card{display:grid;gap:14px;padding:16px;border:1px solid rgba(8,118,217,.09);border-radius:26px;background:rgba(255,255,255,.90);box-shadow:0 20px 55px rgba(3,77,132,.09);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
  .tibyan-settings-subhead{display:grid;grid-template-columns:46px minmax(0,1fr);align-items:center;gap:11px;padding:2px 2px 12px;border-bottom:1px solid rgba(7,92,145,.08)}.tibyan-settings-back{width:44px;height:44px;display:grid;place-items:center;padding:0;border:1px solid rgba(8,118,217,.10);border-radius:14px;background:#f7fcff;color:#0876d9;box-shadow:0 8px 18px rgba(3,77,132,.06)}.tibyan-settings-back svg{width:19px;height:19px}[dir="ltr"] .tibyan-settings-back svg{transform:scaleX(-1)}.tibyan-settings-subhead strong,.tibyan-settings-subhead small{display:block}.tibyan-settings-subhead strong{color:#24526d;font-size:17px;font-weight:950}.tibyan-settings-subhead small{margin-top:3px;color:#8aa2af;font-size:10px;font-weight:700}

  .tibyan-language-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.tibyan-language-option{width:100%;min-height:62px;display:grid;grid-template-columns:46px minmax(0,1fr) 26px;align-items:center;gap:10px;padding:8px 10px;border:1px solid rgba(7,92,145,.08);border-radius:17px;background:#fff;color:#315f7a;text-align:start;transition:.18s ease}.tibyan-language-option:hover{transform:translateY(-1px);box-shadow:0 9px 20px rgba(3,77,132,.06)}.tibyan-language-option.active{border-color:rgba(8,118,217,.25);background:linear-gradient(145deg,#f3fbff,#effffd);box-shadow:0 0 0 3px rgba(8,118,217,.06)}.tibyan-language-badge{width:44px;height:40px;display:grid;place-items:center;border-radius:12px;background:linear-gradient(145deg,#eef8ff,#eafffa);color:#0876d9;font-size:10px;font-weight:950}.tibyan-language-option strong{font-size:12px;font-weight:900}.tibyan-language-check{width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:#edf9f3;color:#25a05e}.tibyan-language-check:empty{background:transparent}.tibyan-language-check svg{width:14px;height:14px}

  .tibyan-theme-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.tibyan-theme-card{position:relative;min-height:112px;display:grid;place-items:center;align-content:center;gap:8px;padding:10px;border:1px solid rgba(7,92,145,.09);border-radius:19px;background:#fff;color:#497084;transition:.18s ease}.tibyan-theme-card>span{width:48px;height:48px;display:grid;place-items:center;border-radius:16px;background:linear-gradient(145deg,#edf8ff,#effff9);color:#0876d9}.tibyan-theme-card>span svg{width:24px;height:24px}.tibyan-theme-card strong{font-size:11px;font-weight:900}.tibyan-theme-card i{position:absolute;top:8px;inset-inline-end:8px;width:20px;height:20px;display:grid;place-items:center;border-radius:50%;background:#35c86f;color:#fff}.tibyan-theme-card i svg{width:12px;height:12px}.tibyan-theme-card.active{border-color:rgba(8,118,217,.28);box-shadow:0 0 0 3px rgba(8,118,217,.06),0 10px 25px rgba(3,77,132,.06)}
  .tibyan-settings-hint{margin:0;padding:11px 12px;border-radius:14px;background:rgba(8,118,217,.05);color:#7895a5;font-size:9.5px;font-weight:700;line-height:1.8}
  .tibyan-settings-switches{display:grid;gap:8px}.tibyan-setting-switch-row{min-height:66px;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:10px 12px;border:1px solid rgba(7,92,145,.08);border-radius:17px;background:#fff}.tibyan-setting-switch-row.disabled{opacity:.45}.tibyan-setting-switch-copy{min-width:0}.tibyan-setting-switch-copy strong,.tibyan-setting-switch-copy small{display:block}.tibyan-setting-switch-copy strong{color:#315f7a;font-size:12px;font-weight:900}.tibyan-setting-switch-copy small{margin-top:2px;color:#8aa2af;font-size:9px;font-weight:700}
  .tibyan-switch{position:relative;width:48px;height:28px;flex:0 0 48px;padding:0;border:0;border-radius:999px;background:#dbe7ed;box-shadow:inset 0 2px 5px rgba(44,82,105,.11);transition:.2s ease}.tibyan-switch span{position:absolute;top:3px;inset-inline-start:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 2px 6px rgba(37,75,98,.2);transition:.2s ease}.tibyan-switch.on{background:linear-gradient(90deg,#0876d9,#0bb4ad)}.tibyan-switch.on span{inset-inline-start:23px}.tibyan-switch:disabled{cursor:not-allowed}
  .tibyan-reset-settings{width:100%;min-height:46px;padding:9px 12px;border:1px solid rgba(217,54,69,.11);border-radius:14px;background:#fff7f7;color:#c84150;font-size:11px;font-weight:900}.tibyan-reset-settings:hover{background:#fff0f0}
  .tibyan-about-card{display:flex;align-items:center;gap:14px;padding:14px;border:1px solid rgba(8,118,217,.09);border-radius:20px;background:linear-gradient(145deg,#fff,#f0fbff)}.tibyan-about-logo{width:78px;height:78px;flex:0 0 78px;display:block}.tibyan-about-logo svg{width:100%;height:100%;overflow:visible}.tibyan-about-card strong,.tibyan-about-card small{display:block}.tibyan-about-card strong{color:#075dab;font-size:20px;font-weight:950}.tibyan-about-card small{margin-top:3px;color:#59a0ae;font-size:10px;font-weight:800}.tibyan-about-copy{margin:0;padding:4px 6px;color:#648696;font-size:10.5px;font-weight:700;line-height:1.9}.tibyan-about-version{display:flex;align-items:center;justify-content:space-between;padding:12px 13px;border-radius:14px;background:#fff;color:#7593a2;font-size:10px;font-weight:800}.tibyan-about-version strong{color:#315f7a}

  html[data-tibyan-theme="dark"] body{background-color:#071521;color:#e8f3f7}html[data-tibyan-theme="dark"] .tibyan-settings-page{background:linear-gradient(180deg,#071521,#0a1d2b);color:#d7eef7}html[data-tibyan-theme="dark"] .tibyan-settings-hero,html[data-tibyan-theme="dark"] .tibyan-settings-item,html[data-tibyan-theme="dark"] .tibyan-settings-logout,html[data-tibyan-theme="dark"] .tibyan-settings-detail-card,html[data-tibyan-theme="dark"] .tibyan-settings-dropdown-inner,html[data-tibyan-theme="dark"] .tibyan-language-option,html[data-tibyan-theme="dark"] .tibyan-theme-card,html[data-tibyan-theme="dark"] .tibyan-setting-switch-row,html[data-tibyan-theme="dark"] .tibyan-about-card,html[data-tibyan-theme="dark"] .tibyan-about-version,html[data-tibyan-theme="dark"] .tibyan-settings-back,html[data-tibyan-theme="dark"] .tibyan-page-back{background:#102b3c;border-color:rgba(129,216,236,.09)}html[data-tibyan-theme="dark"] .tibyan-settings-hero-copy strong,html[data-tibyan-theme="dark"] .tibyan-settings-item-copy strong,html[data-tibyan-theme="dark"] .tibyan-setting-switch-copy strong,html[data-tibyan-theme="dark"] .tibyan-settings-subhead strong,html[data-tibyan-theme="dark"] .tibyan-about-version strong{color:#d7eef7}html[data-tibyan-theme="dark"] .tibyan-settings-hero-copy small,html[data-tibyan-theme="dark"] .tibyan-settings-item-copy small,html[data-tibyan-theme="dark"] .tibyan-setting-switch-copy small,html[data-tibyan-theme="dark"] .tibyan-settings-subhead small,html[data-tibyan-theme="dark"] .tibyan-settings-hint,html[data-tibyan-theme="dark"] .tibyan-about-copy,html[data-tibyan-theme="dark"] .tibyan-about-version{color:#84a9b8}html[data-tibyan-theme="dark"] .tibyan-language-option,html[data-tibyan-theme="dark"] .tibyan-theme-card{color:#c8e1ea}html[data-tibyan-theme="dark"] .tibyan-profile-media-actions>div,html[data-tibyan-theme="dark"] .tibyan-profile-field input,html[data-tibyan-theme="dark"] .tibyan-profile-field select{background:#102b3c;border-color:rgba(129,216,236,.09);color:#d7eef7}html[data-tibyan-theme="dark"] .tibyan-profile-field>span{color:#d7eef7}html[data-tibyan-theme="dark"] .tibyan-profile-hint{background:#0b2230;color:#84a9b8}
  html.tibyan-text-large body{font-size:112%}html.tibyan-high-contrast body{filter:contrast(1.08) saturate(1.04)}html.tibyan-reduced-motion *,html.tibyan-reduced-motion *::before,html.tibyan-reduced-motion *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}

  @media(max-width:760px){.tibyan-profile-media-actions,.tibyan-profile-form-grid{grid-template-columns:1fr}.tibyan-profile-preview{min-height:150px;padding:14px}.tibyan-profile-avatar{width:68px;height:68px;flex-basis:68px}.tibyan-profile-preview-copy strong{font-size:17px}}
  @media(max-width:760px){.tibyan-settings-page{min-height:calc(100vh - 70px);padding:18px 10px 34px}.tibyan-settings-container{gap:10px}.tibyan-settings-hero{grid-template-columns:52px minmax(0,1fr) 42px;gap:10px;padding:12px;border-radius:21px}.tibyan-settings-hero-icon{width:52px;height:52px}.tibyan-settings-hero-icon svg{width:29px;height:29px}.tibyan-settings-hero-copy strong{font-size:18px}.tibyan-settings-hero-copy small{font-size:9px}.tibyan-settings-grid{grid-template-columns:1fr;gap:8px}.tibyan-settings-item,.tibyan-settings-logout{grid-template-columns:50px minmax(0,1fr) 18px;gap:10px;padding:9px;border-radius:17px}.tibyan-settings-icon3d{width:48px;height:48px;border-radius:16px}.tibyan-settings-icon3d svg{width:27px;height:27px}.tibyan-settings-detail-card{padding:11px;border-radius:21px}.tibyan-language-list{grid-template-columns:1fr}.tibyan-theme-grid{gap:7px}.tibyan-theme-card{min-height:96px}.tibyan-settings-subhead strong{font-size:14px}}
  @media(max-width:390px){.tibyan-settings-hero{grid-template-columns:48px minmax(0,1fr) 40px;gap:8px}.tibyan-page-back{width:40px;height:40px}.tibyan-settings-hero-icon{width:48px;height:48px}.tibyan-settings-hero-copy strong{font-size:16px}.tibyan-theme-grid{grid-template-columns:1fr}.tibyan-theme-card{min-height:76px;grid-template-columns:42px 1fr auto;justify-items:start;align-content:center}.tibyan-theme-card>span{width:42px;height:42px}.tibyan-settings-item-copy small{font-size:8.5px}}
`;
