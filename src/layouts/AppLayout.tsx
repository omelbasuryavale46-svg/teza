import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { X, LayoutDashboard, Radio, Map, History, BarChart2, Settings, ParkingSquare, User } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import { useParkingData } from '../hooks/useParkingData';

const mobileNav = [
  { to: '/',           icon: LayoutDashboard, label: 'Dashboard'       },
  { to: '/monitoring', icon: Radio,           label: 'Monitoring'      },
  { to: '/denah',      icon: Map,             label: 'Denah'           },
  { to: '/riwayat',    icon: History,         label: 'Riwayat'         },
  { to: '/statistik',  icon: BarChart2,       label: 'Statistik'       },
  { to: '/pengaturan', icon: Settings,        label: 'Pengaturan'      },
];

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { loading, refresh } = useParkingData();
  const location = useLocation();

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <div className="relative">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={`
          md:hidden fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-zinc-200 shadow-xl
          transform transition-transform duration-300 ease-in-out
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          flex flex-col
        `}
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-zinc-200">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-zinc-900 flex items-center justify-center">
              <ParkingSquare size={15} className="text-white" />
            </div>
            <div>
              <p className="text-sm font-bold text-white leading-tight">Smart Parking</p>
              <p className="text-[10px] text-zinc-500">Pakuwon Mall Jogja</p>
            </div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="p-1.5 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors">
            <X size={16} />
          </button>
        </div>

        <nav className="flex-1 px-2 py-4 space-y-0.5 overflow-y-auto">
          {mobileNav.map(({ to, icon: Icon, label }) => {
            const isActive = to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
            return (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-zinc-100 text-zinc-900 border border-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 border border-transparent'
                }`}
              >
                <Icon size={18} />
                <span>{label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-zinc-200 p-3">
          <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg">
            <div className="w-7 h-7 rounded-full bg-zinc-100 border border-zinc-200 flex items-center justify-center">
              <User size={13} className="text-zinc-600" />
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-700">Admin PMJ</p>
              <p className="text-[10px] text-zinc-500">Administrator</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Topbar
          onRefresh={refresh}
          loading={loading}
          onMobileMenuToggle={() => setMobileOpen(true)}
        />
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
