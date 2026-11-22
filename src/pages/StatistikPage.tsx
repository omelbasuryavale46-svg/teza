import { useState, useEffect } from 'react';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { Calendar } from 'lucide-react';
import { getAreas, getHistory } from '../services/parkingService';
import { useParkingData } from '../hooks/useParkingData';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import type { AreaParkir, HistoryEntry } from '../types/parking';

type DateRange = 'today' | '7days' | '30days';
const PAGE_LOADED_AT = Date.now();

const PIE_COLORS = ['#ef4444', '#22c55e', '#6b7280'];

const RANGE_LABELS: Record<DateRange, string> = {
  today:  '24 Jam Terakhir',
  '7days':  '7 Hari',
  '30days': '30 Hari',
};

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: { value: number; name: string; color: string }[]; label?: string }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-zinc-200 rounded-lg px-3 py-2 shadow-lg text-xs">
      <p className="text-zinc-500 mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }} className="font-medium">
          {p.name}: {p.value}
        </p>
      ))}
    </div>
  );
};

export default function StatistikPage() {
  const { stats, loading: statsLoading } = useParkingData();
  const [range, setRange] = useState<DateRange>('today');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [areas, setAreas] = useState<AreaParkir[]>([]);
  const [loadedRange, setLoadedRange] = useState<DateRange | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([getHistory(500), getAreas()])
      .then(([historyData, areaData]) => {
        if (!active) return;
        setHistory(historyData);
        setAreas(areaData);
        setLoadedRange(range);
      })
      .catch(() => {
        if (!active) return;
        setHistory([]);
        setAreas([]);
        setLoadedRange(range);
      })
      .finally(() => {
        if (active) setLoadedRange(range);
      });
    return () => { active = false; };
  }, [range]);

  const s = stats ?? { total_slot: 0, slot_kosong: 0, slot_terisi: 0, slot_unknown: 0, occupancy_rate: 0 };
  const pieData = [
    { name: 'Terisi', value: s.slot_terisi },
    { name: 'Kosong', value: s.slot_kosong },
    { name: 'Belum diketahui', value: s.slot_unknown },
  ].filter((d) => d.value > 0);
  const cutoff = PAGE_LOADED_AT - (range === 'today' ? 1 : range === '7days' ? 7 : 30) * 24 * 60 * 60 * 1000;
  const chartLoading = loadedRange !== range;
  const groupedChanges = new Map<string, number>();
  history
    .filter((entry) => new Date(entry.dicatat_pada).getTime() >= cutoff)
    .forEach((entry) => {
      const date = new Date(entry.dicatat_pada);
      const label = range === 'today'
        ? date.toLocaleTimeString('id-ID', { hour: '2-digit' }) + ':00'
        : date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
      groupedChanges.set(label, (groupedChanges.get(label) ?? 0) + 1);
    });
  const changeData = Array.from(groupedChanges, ([time, count]) => ({ time, count }));

  if (statsLoading && !stats) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      {/* Date range filter */}
      <div className="flex items-center gap-3">
        <Calendar size={15} className="text-zinc-500" />
        <div className="flex gap-1.5">
          {(Object.entries(RANGE_LABELS) as [DateRange, string][]).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setRange(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                range === val
                  ? 'bg-zinc-900 border-zinc-900 text-white'
                  : 'bg-white border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Charts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Occupancy Line Chart – spans 2 cols */}
        <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-4 shadow-sm">
          <p className="text-sm font-semibold text-zinc-900 mb-1">Perubahan Status — {RANGE_LABELS[range]}</p>
          <p className="text-xs text-zinc-500 mb-4">Jumlah perubahan status yang tersimpan</p>
          {chartLoading ? (
            <div className="h-48 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-zinc-200 border-t-zinc-700 rounded-full animate-spin" />
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={changeData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Perubahan"
                  stroke="#475569"
                  strokeWidth={2}
                  dot={{ fill: '#475569', strokeWidth: 0, r: 3 }}
                  activeDot={{ r: 5, fill: '#1f2937' }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Pie Chart */}
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-sm">
          <p className="text-sm font-semibold text-zinc-900 mb-1">Distribusi Parkir</p>
          <p className="text-xs text-zinc-500 mb-4">Kondisi saat ini</p>
          <ResponsiveContainer width="100%" height={150}>
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={40}
                outerRadius={65}
                paddingAngle={3}
                dataKey="value"
              >
                {pieData.map((_, index) => (
                  <Cell key={`cell-${index}`} fill={PIE_COLORS[index]} opacity={0.85} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-2 space-y-1.5">
            {pieData.map((d, i) => (
              <div key={d.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: PIE_COLORS[i] }} />
                  <span className="text-zinc-600">{d.name}</span>
                </div>
                <span className="text-zinc-800 font-medium">{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Zone Bar Chart */}
      <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-sm">
        <p className="text-sm font-semibold text-zinc-900 mb-1">Status Slot Per Area</p>
        <p className="text-xs text-zinc-500 mb-4">Ringkasan terkini dari database</p>
        {chartLoading ? (
          <div className="h-48 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-zinc-200 border-t-zinc-700 rounded-full animate-spin" />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={areas.map((area) => ({
              zone: area.nama_area,
              occupied: area.slot_terisi,
              available: area.slot_kosong,
              unknown: area.slot_unknown,
            }))} margin={{ top: 5, right: 10, left: -20, bottom: 0 }} barSize={14}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="zone" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#6b7280' }} />
              <Bar dataKey="occupied" name="Terisi" fill="#ef4444" radius={[3, 3, 0, 0]} opacity={0.85} />
              <Bar dataKey="available" name="Kosong" fill="#22c55e" radius={[3, 3, 0, 0]} opacity={0.85} />
              <Bar dataKey="unknown" name="Belum diketahui" fill="#6b7280" radius={[3, 3, 0, 0]} opacity={0.85} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
