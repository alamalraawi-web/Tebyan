export const ORDER_STATUSES = {
  new: { label: 'جديد', tone: 'blue' },
  reviewing: { label: 'قيد المراجعة', tone: 'orange' },
  confirmed: { label: 'تم التأكيد', tone: 'cyan' },
  preparing: { label: 'جاري التجهيز', tone: 'purple' },
  ready: { label: 'جاهز', tone: 'green' },
  delivering: { label: 'قيد التوصيل', tone: 'teal' },
  completed: { label: 'مكتمل', tone: 'success' },
  cancelled: { label: 'ملغي', tone: 'danger' },
};

export const PRESCRIPTION_STATUSES = {
  pending: { label: 'بانتظار المراجعة', tone: 'orange' },
  reviewing: { label: 'قيد المراجعة', tone: 'blue' },
  approved: { label: 'معتمدة', tone: 'success' },
  clarification: { label: 'تحتاج توضيحًا', tone: 'purple' },
  rejected: { label: 'مرفوضة', tone: 'danger' },
};

export const CONSULTATION_STATUSES = {
  new: { label: 'جديدة', tone: 'blue' },
  urgent: { label: 'عاجلة', tone: 'danger' },
  waiting: { label: 'بانتظار الرد', tone: 'orange' },
  active: { label: 'قيد المتابعة', tone: 'cyan' },
  completed: { label: 'مكتملة', tone: 'success' },
  transferred: { label: 'محولة إلى طبيب', tone: 'purple' },
};

export const INVENTORY_STATUSES = {
  available: { label: 'متوفر', tone: 'success' },
  low: { label: 'كمية منخفضة', tone: 'orange' },
  out: { label: 'غير متوفر', tone: 'danger' },
  expiring: { label: 'قريب الانتهاء', tone: 'purple' },
  expired: { label: 'منتهي الصلاحية', tone: 'danger' },
};

export const PAYMENT_LABELS = {
  cash: 'الدفع عند الاستلام',
  card: 'بطاقة بنكية',
  wallet: 'محفظة إلكترونية',
  transfer: 'تحويل بنكي',
};

export const FULFILLMENT_LABELS = {
  delivery: 'توصيل',
  pickup: 'استلام من الصيدلية',
};

// لا توجد بيانات تجريبية في لوحة الصيدلية. جميع السجلات تأتي من Supabase.

export function formatCurrency(value) {
  const numeric = Number(value || 0);
  return `${new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 2 }).format(numeric)} ر.س`;
}

export function formatDate(value, options = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ar-SA', {
    year: options.year ?? 'numeric',
    month: options.month ?? 'short',
    day: options.day ?? 'numeric',
    ...options,
  }).format(date);
}

export function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ar-SA', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatDateTime(value) {
  return `${formatDate(value, { year: undefined })}، ${formatTime(value)}`;
}

export function orderTotal(order) {
  const subtotal = (order?.medicines || []).reduce(
    (sum, medicine) => sum + Number(medicine.price || 0) * Number(medicine.quantity || 0),
    0,
  );
  return Math.max(0, subtotal + Number(order?.deliveryFee || 0) - Number(order?.discount || 0));
}

export function getOrderStatus(status) {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUSES,status) ? ORDER_STATUSES[status] : {label:String(status||'غير محدد'),tone:'neutral'};
}

export function getPrescriptionStatus(status) {
  return Object.prototype.hasOwnProperty.call(PRESCRIPTION_STATUSES,status) ? PRESCRIPTION_STATUSES[status] : {label:String(status||'غير محدد'),tone:'neutral'};
}

export function getConsultationStatus(status) {
  return Object.prototype.hasOwnProperty.call(CONSULTATION_STATUSES,status) ? CONSULTATION_STATUSES[status] : {label:String(status||'غير محدد'),tone:'neutral'};
}

export function getInventoryStatus(status) {
  return Object.prototype.hasOwnProperty.call(INVENTORY_STATUSES,status) ? INVENTORY_STATUSES[status] : {label:String(status||'غير محدد'),tone:'neutral'};
}

export function createInitialPharmacyData(user = {}) {
  return {
    version: 2,
    pharmacyId: user.pharmacyId || null,
    profile: {
      pharmacistName: user.fullName || '',
      email: user.email || '',
      phone: user.phone || '',
      pharmacyName: user.pharmacyName || user.labName || '',
      pharmacyAddress: user.pharmacyAddress || user.labAddress || '',
    },
    orders: [],
    inventory: [],
    consultations: [],
    conversations: [],
    notifications: [],
    settings: {
      pharmacyName: user.pharmacyName || user.labName || '',
      pharmacyAddress: user.pharmacyAddress || user.labAddress || '',
      pharmacyPhone: user.phone || '',
      licenseNumber: user.licenseNumber || '',
      open: true,
      alwaysOpen: false,
      openingTime: '08:00',
      closingTime: '23:30',
      deliveryEnabled: true,
      pickupEnabled: true,
      deliveryFee: 0,
      minOrder: 0,
      preparationMinutes: 25,
      paymentCash: true,
      paymentCard: true,
      paymentWallet: true,
      paymentTransfer: true,
      notifyOrders: true,
      notifyMessages: true,
      notifyStock: true,
      notifyExpiry: true,
      quietHours: false,
      quietFrom: '00:00',
      quietTo: '07:00',
    },
    reportSeries: [],
    lastUpdatedAt: null,
  };
}

// Quoting CSV cells alone does not prevent spreadsheet formula execution.
export function csvCell(value) {
  const text=String(value??'');
  const safe=/^[\s\uFEFF]*[=+@-]/.test(text)?`'${text}`:text;
  return `"${safe.replaceAll('"','""')}"`;
}
