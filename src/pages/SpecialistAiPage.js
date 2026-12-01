import { lazy } from "react";
import { Link, useParams } from "react-router-dom";
import TibyanHeader from "../components/TibyanHeader";
import "./specialistAi.css";

// Compatibility router: existing URLs, navigation and App.js stay unchanged.
const GeneralAiPage = lazy(() => import("./GeneralAiPage.js"));
const NutritionAiPage = lazy(() => import("./NutritionAiPage.js"));
const PharmacyAiPage = lazy(() => import("./PharmacyAiPage.js"));
const SkinAiPage = lazy(() => import("./SkinAiPage.js"));
const EyeAiPage = lazy(() => import("./EyeAiPage.js"));
const ChildrenAiPage = lazy(() => import("./ChildrenAiPage.js"));

const ASSISTANT_PAGES = {
  general: GeneralAiPage,
  nutrition: NutritionAiPage,
  pharmacy: PharmacyAiPage,
  skin: SkinAiPage,
  eye: EyeAiPage,
  children: ChildrenAiPage,
};

export default function SpecialistAiPage() {
  const { specialty } = useParams();
  const Page = Object.prototype.hasOwnProperty.call(ASSISTANT_PAGES, specialty) ? ASSISTANT_PAGES[specialty] : null;

  if (Page) return <Page key={specialty} />;

  return (
    <>
      <TibyanHeader />
      <main className="specialist-ai-page" dir="rtl"><div className="specialist-ai-invalid"><h1>هذا المساعد غير متاح</h1><Link to="/home">العودة إلى الرئيسية</Link></div></main>
    </>
  );
}
