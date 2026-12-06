import { Link } from 'react-router-dom';
import { ArrowUpLeft, RefreshCw } from 'lucide-react';
import { useNotifications } from './Notifications.js';
import { useRemote } from './useRemote.js';
import { listFollowups } from './api.js';
import { dateLabel, followupHref, serviceTitle, statusLabel } from './model.js';
const DEFAULT=['order','consultation','appointment','search','nutrition'];
export default function FollowupPreview({kinds=DEFAULT,title='متابعة طلباتي واستشاراتي',pharmacyOnly=false}) {
  const {userId,items}=useNotifications(); const key=`${userId}:${kinds.join(',')}:${pharmacyOnly}`;
  const {data,loading,error,refresh}=useRemote(key,()=>userId?listFollowups(kinds,6):Promise.resolve([]));
  const rows=(data||[]).filter(r=>!pharmacyOnly||r.kind!=='consultation'||r.provider_type==='pharmacy').slice(0,5);
  return <section className="tf-panel tf-preview" dir="rtl"><header className="tf-heading"><div><span className="tf-kicker">لا تفقد أي رد عند العودة</span><h2>{title}</h2></div><div className="tf-actions"><button onClick={()=>void refresh()} aria-label="تحديث المتابعة"><RefreshCw size={17}/></button><Link to="/main/follow-up">كل طلباتي <ArrowUpLeft size={16}/></Link></div></header>
    {error&&<p className="tf-error" role="alert">{error}</p>}{loading&&<p role="status">جارٍ تحميل المتابعة…</p>}
    {!loading&&!error&&!rows.length&&<p className="tf-empty">ستظهر هنا طلباتك الحقيقية وحالاتها وردود مقدم الخدمة بعد الإرسال.</p>}
    <div className="tf-preview-grid">{rows.map(row=>{const unread=items.some(n=>!n.read_at&&n.data?.service_id===row.id);return <Link className="tf-card" key={`${row.kind}:${row.id}`} to={followupHref(row.kind,row.id)}><div><span className="tf-status">{statusLabel(row.status)}</span>{unread&&<b className="tf-new">رد أو تحديث جديد</b>}</div><strong data-tibyan-sensitive-preview="true">{serviceTitle(row.kind,row)}</strong><small>{row.code}</small><time>{dateLabel(row.updated_at||row.created_at)}</time><span className="tf-card-action">فتح المتابعة والردود ←</span></Link>;})}</div>
  </section>;
}
