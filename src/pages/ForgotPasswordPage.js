import { useNavigate } from "react-router-dom";
import TibyanHeader from "../components/TibyanHeader.js";

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  return <><TibyanHeader/><main dir="rtl" style={{minHeight:"calc(100vh - 74px)",display:"grid",placeItems:"center",padding:20,background:"#f4f9fc",fontFamily:'"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif'}}><section style={{width:"min(560px,100%)",padding:28,borderRadius:24,background:"#fff",boxShadow:"0 18px 54px rgba(3,77,132,.1)",textAlign:"center"}}><h1 style={{margin:0,color:"#075b96"}}>استعادة رمز الدخول</h1><p style={{color:"#698797",lineHeight:1.9}}>إذا نسيت رمز الدخول، تواصل مع إدارة تبيان عبر وسيلة الدعم المعتمدة لديك لطلب استعادة الوصول بعد التحقق من هويتك. الاستعادة التلقائية غير متاحة حاليًا. لا تشارك رمز الدخول مع أي شخص، ولا ترسل وثائقك عبر وسائل غير موثوقة.</p><button type="button" onClick={()=>navigate("/login",{replace:true})} style={{minHeight:46,padding:"0 18px",border:0,borderRadius:14,background:"linear-gradient(135deg,#0876d9,#0aa9ba)",color:"#fff",font:"inherit",fontWeight:900,cursor:"pointer"}}>العودة لتسجيل الدخول</button></section></main></>;
}
