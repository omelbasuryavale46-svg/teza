import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import AppLayout from './layouts/AppLayout';
import DashboardPage from './pages/DashboardPage';
import MonitoringPage from './pages/MonitoringPage';
import DenahPage from './pages/DenahPage';
import RiwayatPage from './pages/RiwayatPage';
import StatistikPage from './pages/StatistikPage';
import PengaturanPage from './pages/PengaturanPage';

export default function App() {
  return (
    <BrowserRouter>
      <Toaster position="bottom-right" />
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/"           element={<DashboardPage />} />
          <Route path="/monitoring" element={<MonitoringPage />} />
          <Route path="/denah"      element={<DenahPage />} />
          <Route path="/riwayat"    element={<RiwayatPage />} />
          <Route path="/statistik"  element={<StatistikPage />} />
          <Route path="/pengaturan" element={<PengaturanPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
