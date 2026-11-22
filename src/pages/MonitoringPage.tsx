import { useState, useMemo } from 'react';
import { Search, Filter, SortAsc, SortDesc, ParkingSquare, Car, CheckCircle2, HelpCircle, Gauge } from 'lucide-react';
import { useParkingData } from '../hooks/useParkingData';
import StatusBadge from '../components/ui/StatusBadge';
import StatCard from '../components/ui/StatCard';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import type { SlotStatus, ParkingSlot } from '../types/parking';

type SortKey = 'nomor_slot' | 'nama_area' | 'status_terkini' | 'diperbarui_pada';
type SortDir = 'asc' | 'desc';

export default function MonitoringPage() {
  const { slots, stats, loading } = useParkingData();

  const [search,       setSearch]       = useState('');
  const [filterArea,   setFilterArea]   = useState('all');
  const [filterStatus, setFilterStatus] = useState<SlotStatus | 'all'>('all');
  const [sortKey,      setSortKey]      = useState<SortKey>('nomor_slot');
  const [sortDir,      setSortDir]      = useState<SortDir>('asc');

  const areas = useMemo(() => Array.from(new Set(slots.map((s) => s.nama_area))), [slots]);

  const filtered = useMemo(() => {
    return slots
      .filter((s) => {
        const q         = search.toLowerCase();
        const matchSearch = s.nomor_slot.toLowerCase().includes(q) || s.nama_area.toLowerCase().includes(q);
        const matchArea   = filterArea   === 'all' || s.nama_area     === filterArea;
        const matchStatus = filterStatus === 'all' || s.status_terkini === filterStatus;
        return matchSearch && matchArea && matchStatus;
      })
      .sort((a: ParkingSlot, b: ParkingSlot) => {
        const aVal = (a[sortKey as keyof ParkingSlot] ?? '') as string;
        const bVal = (b[sortKey as keyof ParkingSlot] ?? '') as string;
        const cmp  = String(aVal).localeCompare(String(bVal));
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [slots, search, filterArea, filterStatus, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const SortIcon = ({ colKey }: { colKey: SortKey }) => {
    if (sortKey !== colKey) return <SortAsc size={12} className="text-zinc-400" />;
    return sortDir === 'asc'
      ? <SortAsc  size={12} className="text-zinc-700" />
      : <SortDesc size={12} className="text-zinc-700" />;
  };

  const s = stats ?? { total_slot: 0, slot_kosong: 0, slot_terisi: 0, slot_unknown: 0, occupancy_rate: 0 };

  if (loading && slots.length === 0) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard title="Total Slot"     value={s.total_slot}     icon={<ParkingSquare size={16} />} accent="blue"    />
        <StatCard title="Terisi"         value={s.slot_terisi}    icon={<Car           size={16} />} accent="red"     />
        <StatCard title="Kosong"         value={s.slot_kosong}    icon={<CheckCircle2  size={16} />} accent="emerald" />
        <StatCard title="Belum Diketahui" value={s.slot_unknown}  icon={<HelpCircle   size={16} />} accent="amber"   />
        <StatCard title="Occupancy"      value={`${s.occupancy_rate}%`} icon={<Gauge  size={16} />} accent={s.occupancy_rate >= 80 ? 'amber' : 'blue'} />
      </div>

      {/* Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-zinc-200">
          <div className="relative flex-1 min-w-48">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Cari slot atau area..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-white border border-zinc-200 rounded-lg text-xs text-zinc-800 placeholder-zinc-400 focus:outline-none focus:border-zinc-400 transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Filter size={13} className="text-zinc-500" />
            <select
              value={filterArea}
              onChange={(e) => setFilterArea(e.target.value)}
              className="bg-white border border-zinc-200 rounded-lg text-xs text-zinc-700 px-2.5 py-2 focus:outline-none focus:border-zinc-400 transition-colors"
            >
              <option value="all">Semua Area</option>
              {areas.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as SlotStatus | 'all')}
              className="bg-white border border-zinc-200 rounded-lg text-xs text-zinc-700 px-2.5 py-2 focus:outline-none focus:border-zinc-400 transition-colors"
            >
              <option value="all">Semua Status</option>
              <option value="kosong">Kosong</option>
              <option value="terisi">Terisi</option>
              <option value="unknown">Belum Diketahui</option>
            </select>
          </div>

          <span className="text-[11px] text-zinc-500 ml-auto shrink-0">{filtered.length} slot</span>
        </div>

        {/* Table content */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-200">
                {([
                  ['nomor_slot',     'Slot'],
                  ['nama_area',      'Area'],
                  ['status_terkini', 'Status'],
                  ['diperbarui_pada','Diperbarui'],
                ] as [SortKey, string][]).map(([col, label]) => (
                  <th key={col} className="px-4 py-2.5 text-left">
                    <button
                      onClick={() => handleSort(col)}
                      className="flex items-center gap-1.5 text-zinc-500 hover:text-zinc-900 transition-colors font-medium uppercase tracking-wide text-[10px]"
                    >
                      {label}
                      <SortIcon colKey={col} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                    Tidak ada data yang cocok.
                  </td>
                </tr>
              )}
              {filtered.map((slot) => (
                <tr key={slot.id_slot} className="hover:bg-zinc-50 transition-colors">
                  <td className="px-4 py-2.5 font-mono font-bold text-zinc-900">{slot.nomor_slot}</td>
                  <td className="px-4 py-2.5 text-zinc-600 truncate max-w-[180px]">{slot.nama_area}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={slot.status_terkini} size="sm" />
                  </td>
                  <td className="px-4 py-2.5 font-mono text-zinc-500">
                    {slot.diperbarui_pada
                      ? new Date(slot.diperbarui_pada).toLocaleTimeString('id-ID')
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
