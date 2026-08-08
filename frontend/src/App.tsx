import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import RunReport from './pages/RunReport';
import ReportResults from './pages/ReportResults';
import RunHistory from './pages/RunHistory';
import ManageAccounts from './pages/ManageAccounts';

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();

  if (loading) return <p style={{ padding: 32 }}>Loading…</p>;
  if (!session) return <Login />;
  return <>{children}</>;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AuthGate>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<RunReport />} />
              <Route path="runs/:runId" element={<ReportResults />} />
              <Route path="history" element={<RunHistory />} />
              <Route path="accounts" element={<ManageAccounts />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </AuthGate>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
