import { Navigate } from "react-router-dom";
// The trained skin model is implemented in LabsPage; do not call Gemini from this route.
export default function SkinAiPage() {
  return <Navigate to="/main/labs" replace />;
}
