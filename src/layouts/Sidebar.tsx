import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Radio,
  Map,
  History,
  BarChart2,
  Settings,
  ParkingSquare,
  ChevronLeft,
  ChevronRight,
  User,
} from 'lucide-react';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

const navItems = [
  { to: '/',           icon: LayoutDashboard, label: 'Dashboard'       },
  { to: '/monitoring', icon: Radio,           label: 'Monitoring Slot' },
  { to: '/denah',      icon: Map,             label: 'Denah Parkir'    },
  { to: '/riwayat',    icon: History,         label: 'Riwayat'         },
  { to: '/statistik',  icon: BarChart2,       label: 'Statistik'       },
  { to: '/pengaturan', icon: Settings,        label: 'Pengaturan'      },
];

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const location = useLocation();

  return (
    <aside
      className={`
        hidden md:flex flex-col h-screen bg-white border-r border-zinc-200
        transition-all duration-300 ease-in-out shrink-0 shadow-sm
        ${collapsed ? 'w-16' : 'w-60'}
      `}
    >
      {/* Logo */}
      <div className={`flex items-center gap-3 px-4 py-5 border-b border-zinc-200 ${collapsed ? 'justify-center' : ''}`}>
        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-zinc-900 flex items-center justify-center">
          <ParkingSquare size={18} className="text-white" />
        </div>
        {!collapsed && (
          <div>
            <p className="text-sm font-bold text-zinc-900 leading-tight">Smart Parking</p>
            <p className="text-[10px] text-zinc-400 leading-tight">Pakuwon Mall Jogja</p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2 py-4 space-y-0.5 overflow-y-auto">
        {!collapsed && (
          <p className="text-[10px] uppercase tracking-widest text-zinc-400 px-3 pb-2 font-semibold">
            Main Menu
          </p>
        )}
        {navItems.map(({ to, icon: Icon, label }) => {
          const isActive = to === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(to);

          return (
            <NavLink
              key={to}
              to={to}
              title={collapsed ? label : undefined}
              className={`
                group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium
                transition-colors duration-150
                ${isActive
                  ? 'bg-zinc-100 text-zinc-900 border border-zinc-200'
                  : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 border border-transparent'
                }
                ${collapsed ? 'justify-center' : ''}
              `}
            >
              <Icon size={18} className="shrink-0" />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-zinc-200 p-3">
        {/* Profile */}
        <div className={`flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-100 cursor-pointer transition-colors ${collapsed ? 'justify-center' : ''}`}>
          <div className="w-7 h-7 rounded-full bg-zinc-200 border border-zinc-300 flex items-center justify-center shrink-0">
            <User size={13} className="text-zinc-600" />
          </div>
          {!collapsed && (
            <div>
              <p className="text-xs font-medium text-zinc-700 leading-tight">Admin PMJ</p>
              <p className="text-[10px] text-zinc-400 leading-tight">Administrator</p>
            </div>
          )}
        </div>
      </div>

      {/* Collapse Toggle */}
      <button
        onClick={onToggle}
        className="absolute top-1/2 -right-3 transform -translate-y-1/2 w-6 h-6 rounded-full bg-white border border-zinc-300 flex items-center justify-center hover:bg-zinc-50 transition-colors shadow-md"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <ChevronRight size={12} className="text-zinc-500" /> : <ChevronLeft size={12} className="text-zinc-500" />}
      </button>
    </aside>
  );
}
