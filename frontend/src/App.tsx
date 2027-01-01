import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { TelecareProvider, useTelecare } from './context/TelecareContext';
import { DoctorCasesPage } from './pages/doctor/DoctorCasesPage';
import { DoctorOverviewPage } from './pages/doctor/DoctorOverviewPage';
import { ForbiddenPage } from './pages/ForbiddenPage';
import { LoginPage } from './pages/LoginPage';
import { NurseAlertsPage } from './pages/nurse/NurseAlertsPage';
import { NurseMonitorPage } from './pages/nurse/NurseMonitorPage';
import { NurseOverviewPage } from './pages/nurse/NurseOverviewPage';
import { HistoryPage } from './pages/shared/HistoryPage';
import { OrdersPage } from './pages/shared/OrdersPage';
import { PatientProfilePage } from './pages/shared/PatientProfilePage';
import type { UserRole } from './types/telecare';

function RoleGuard({ allowedRole, children }: { allowedRole: UserRole; children: ReactNode }) {
  const { session, currentUser, authReady } = useTelecare();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center text-sm text-[#475569]">
        Đang tải phiên làm việc...
      </div>
    );
  }

  if (!session || !currentUser) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AppShell>{currentUser.role === allowedRole ? children : <ForbiddenPage />}</AppShell>
  );
}

function DefaultRedirect() {
  const { session, currentUser, authReady } = useTelecare();
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center text-sm text-[#475569]">
        Đang tải phiên làm việc...
      </div>
    );
  }
  if (!session || !currentUser) {
    return <Navigate to="/login" replace />;
  }
  return (
    <Navigate
      to={currentUser.role === 'DOCTOR' ? '/doctor/cases' : '/nurse/monitor'}
      replace
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <TelecareProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* NURSE ROUTES (exact 6 sidebar destinations) */}
          <Route
            path="/nurse/overview"
            element={
              <RoleGuard allowedRole="NURSE">
                <NurseOverviewPage />
              </RoleGuard>
            }
          />
          <Route
            path="/nurse/monitor"
            element={
              <RoleGuard allowedRole="NURSE">
                <NurseMonitorPage />
              </RoleGuard>
            }
          />
          <Route
            path="/nurse/alerts"
            element={
              <RoleGuard allowedRole="NURSE">
                <NurseAlertsPage />
              </RoleGuard>
            }
          />
          <Route
            path="/nurse/patients/:id"
            element={
              <RoleGuard allowedRole="NURSE">
                <PatientProfilePage />
              </RoleGuard>
            }
          />
          <Route
            path="/nurse/history"
            element={
              <RoleGuard allowedRole="NURSE">
                <HistoryPage />
              </RoleGuard>
            }
          />
          <Route
            path="/nurse/orders"
            element={
              <RoleGuard allowedRole="NURSE">
                <OrdersPage />
              </RoleGuard>
            }
          />
          <Route
            path="/nurse/*"
            element={
              <RoleGuard allowedRole="NURSE">
                <Navigate to="/nurse/monitor" replace />
              </RoleGuard>
            }
          />

          {/* DOCTOR ROUTES (exact 5 sidebar destinations + /doctor/cases/:id) */}
          <Route
            path="/doctor/overview"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <DoctorOverviewPage />
              </RoleGuard>
            }
          />
          <Route
            path="/doctor/cases"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <DoctorCasesPage />
              </RoleGuard>
            }
          />
          <Route
            path="/doctor/cases/:id"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <DoctorCasesPage />
              </RoleGuard>
            }
          />
          <Route
            path="/doctor/patients/:id"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <PatientProfilePage />
              </RoleGuard>
            }
          />
          <Route
            path="/doctor/orders"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <OrdersPage />
              </RoleGuard>
            }
          />
          <Route
            path="/doctor/history"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <HistoryPage />
              </RoleGuard>
            }
          />
          <Route
            path="/doctor/*"
            element={
              <RoleGuard allowedRole="DOCTOR">
                <Navigate to="/doctor/cases" replace />
              </RoleGuard>
            }
          />

          <Route path="*" element={<DefaultRedirect />} />
        </Routes>
      </TelecareProvider>
    </BrowserRouter>
  );
}
