import { useLocation } from 'react-router-dom';
import { RefreshCw, ChevronRight, Menu } from 'lucide-react';

interface TopbarProps {
  onRefresh: () => void;
  loading: boolean;
  onMobileMenuToggle: () => void;
}

const PAGE_META: Record<string, { title: string; breadcrumb: string[] }> = {
  '/':           { title: 'Dashboard',       breadcrumb: ['Smart Parking', 'Dashboard']       },
  '/monitoring': { title: 'Monitoring Slot', breadcrumb: ['Smart Parking', 'Monitoring Slot'] },
  '/denah':      { title: 'Denah Parkir',    breadcrumb: ['Smart Parking', 'Denah Parkir']    },
  '/riwayat':    { title: 'Riwayat',         breadcrumb: ['Smart Parking', 'Riwayat']         },
  '/statistik':  { title: 'Statistik',       breadcrumb: ['Smart Parking', 'Statistik']       },
  '/pengaturan': { title: 'Pengaturan',      breadcrumb: ['Smart Parking', 'Pengaturan']      },
};

export default function Topbar({ onRefresh, loading, onMobileMenuToggle }: TopbarProps) {
  const location = useLocation();
  const meta = PAGE_META[location.pathname] ?? PAGE_META['/'];

  const now = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between px-4 md:px-6 py-3 bg-white/95 backdrop-blur-sm border-b border-zinc-200 shadow-sm">
      {/* Left */}
      <div className="flex items-center gap-3">
        {/* Mobile hamburger */}
        <button
          onClick={onMobileMenuToggle}
          className="md:hidden p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>

        <div>
          <h1 className="text-base font-semibold text-zinc-900 leading-tight">{meta.title}</h1>
          <nav className="flex items-center gap-1 text-[11px] text-zinc-400">
            {meta.breadcrumb.map((crumb, i) => (
              <span key={crumb} className="flex items-center gap-1">
                {i > 0 && <ChevronRight size={10} />}
                <span className={i === meta.breadcrumb.length - 1 ? 'text-zinc-700 font-medium' : ''}>{crumb}</span>
              </span>
            ))}
          </nav>
        </div>
      </div>

      {/* Right */}
      <div className="flex items-center gap-2">
        {/* Current time */}
        <span className="hidden sm:block text-xs text-zinc-400 font-mono mr-2">{now}</span>

        {/* Refresh */}
        <button
          onClick={onRefresh}
          disabled={loading}
          className="p-2 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors disabled:opacity-50"
          title="Refresh data"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>

      </div>
    </header>
  );
}
