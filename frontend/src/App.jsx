import { MotionConfig } from "framer-motion";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { BrowserRouter, Navigate, Route, Routes } from "./utils/router";

import LandingPage from "./pages/LandingPage";
import PitchShowcasePage from "./pages/PitchShowcasePage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import MobileResumeUploadPage from "./pages/MobileResumeUploadPage";
import MobileReportPage from "./pages/MobileReportPage";
import StudentDashboardPage from "./pages/StudentDashboardPage";
import ResumeAnalyserPage from "./pages/ResumeAnalyserPage";
import JobRoleSelectionPage from "./pages/JobRoleSelectionPage";
import InterviewConfigPage from "./pages/InterviewConfigPage";
import LiveInterviewRoomPage from "./pages/LiveInterviewRoomPage";
import CodingInterviewPage from "./pages/CodingInterviewPage";
import InterviewReportPage from "./pages/InterviewReportPage";
import InterviewHistoryPage from "./pages/InterviewHistoryPage";
import ImprovementPlanPage from "./pages/ImprovementPlanPage";
import QuestionBankPage from "./pages/QuestionBankPage";
import CompanyPreparationPage from "./pages/CompanyPreparationPage";
import StudentProfilePage from "./pages/StudentProfilePage";
import SettingsPage from "./pages/SettingsPage";
import PlacementOfficerDashboardPage from "./pages/PlacementOfficerDashboardPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";

function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#090B0E] flex items-center justify-center text-sm font-semibold text-[#C8FF32]">
        Initializing PLACEMENT AI...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/pitch" element={<PitchShowcasePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/mobile-upload" element={<MobileResumeUploadPage />} />
            <Route path="/mobile-report" element={<MobileReportPage />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <StudentDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/resume"
              element={
                <ProtectedRoute>
                  <ResumeAnalyserPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/job-roles"
              element={
                <ProtectedRoute>
                  <JobRoleSelectionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/interview/setup"
              element={
                <ProtectedRoute>
                  <InterviewConfigPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/interview/live"
              element={
                <ProtectedRoute>
                  <LiveInterviewRoomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/interview/live/:sessionId"
              element={
                <ProtectedRoute>
                  <LiveInterviewRoomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coding"
              element={
                <ProtectedRoute>
                  <CodingInterviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/performance"
              element={
                <ProtectedRoute>
                  <InterviewReportPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports/:sessionId"
              element={
                <ProtectedRoute>
                  <InterviewReportPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/history"
              element={
                <ProtectedRoute>
                  <InterviewHistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/improvement-plan"
              element={
                <ProtectedRoute>
                  <ImprovementPlanPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/questions"
              element={
                <ProtectedRoute>
                  <QuestionBankPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/companies"
              element={
                <ProtectedRoute>
                  <CompanyPreparationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <StudentProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/placement-officer"
              element={
                <ProtectedRoute allowedRoles={["officer", "admin"]}>
                  <PlacementOfficerDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <AdminDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  );
}
