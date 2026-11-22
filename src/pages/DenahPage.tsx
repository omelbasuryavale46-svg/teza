import { useState } from 'react';
import { DoorOpen, LogOut } from 'lucide-react';
import { useParkingData } from '../hooks/useParkingData';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import type { SlotStatus } from '../types/parking';
import { getStatusLabel } from '../utils/helpers';

type FilterType = SlotStatus | 'all';

const slotBg: Record<SlotStatus, string> = {
  kosong:  'bg-white border-emerald-300 hover:bg-emerald-50',
  terisi:  'bg-white border-red-300 hover:bg-red-50',
  unknown: 'bg-white border-gray-300 hover:bg-gray-50',
};

const slotText: Record<SlotStatus, string> = {
  kosong:  'text-emerald-700',
  terisi:  'text-red-700',
  unknown: 'text-gray-600',
};

const filterBtns: { label: string; value: FilterType }[] = [
  { label: 'Semua', value: 'all' },
  { label: 'Kosong', value: 'kosong' },
  { label: 'Terisi', value: 'terisi' },
  { label: 'Belum diketahui', value: 'unknown' },
];

export default function DenahPage() {
  const { slots, loading } = useParkingData();
  const [filter, setFilter] = useState<FilterType>('all');
  const [tooltip, setTooltip] = useState<{ id: number; zone: string; status: SlotStatus } | null>(null);

  if (loading && slots.length === 0) return <LoadingSpinner />;

  const zones = Array.from(new Set(slots.map((s) => s.nama_area)));

  const filtered = filter === 'all' ? slots : slots.filter((s) => s.status_terkini === filter);

  return (
    <div className="space-y-5">
      {/* Filter buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {filterBtns.map(({ label, value }) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              filter === value
                ? 'bg-zinc-900 border-zinc-900 text-white'
                : 'bg-white border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50'
            }`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-zinc-500">{filtered.length} slot ditampilkan</span>
      </div>

      {/* Layout container */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
        {/* Entrance */}
        <div className="flex items-center justify-center gap-2 py-2.5 bg-zinc-50 border-b border-zinc-200">
          <DoorOpen size={14} className="text-zinc-600" />
          <span className="text-xs font-semibold text-zinc-700 tracking-widest uppercase">Entrance</span>
        </div>

        {/* Zones */}
        <div className="p-4 space-y-6">
          {zones.map((zone) => {
            const zSlots = slots.filter((s) => s.nama_area === zone);
            const displaySlots = zSlots.map((s) => ({
              ...s,
              dimmed: filter !== 'all' && s.status_terkini !== filter,
            }));

            // Split into rows of 5
            const rows: typeof displaySlots[] = [];
            for (let i = 0; i < displaySlots.length; i += 5) {
              rows.push(displaySlots.slice(i, i + 5));
            }

            return (
              <div key={zone} className="relative">
                {/* Road divider */}
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest shrink-0">{zone}</span>
                  <div className="flex-1 h-px border-t border-dashed border-zinc-300" />
                </div>

                <div className="space-y-2">
                  {rows.map((row, ri) => (
                    <div key={ri} className="flex gap-2 flex-wrap">
                      {row.map((slot) => (
                        <div
                          key={slot.id_slot}
                          className="relative"
                          onMouseEnter={() => setTooltip({ id: slot.id_slot, zone: slot.nama_area, status: slot.status_terkini })}
                          onMouseLeave={() => setTooltip(null)}
                        >
                          <div
                            className={`
                              w-14 h-12 rounded border flex flex-col items-center justify-center
                              transition-all duration-150 cursor-pointer
                              ${slot.dimmed ? 'opacity-20' : slotBg[slot.status_terkini]}
                            `}
                          >
                            <span className={`text-[10px] font-bold font-mono leading-tight ${slot.dimmed ? 'text-zinc-400' : slotText[slot.status_terkini]}`}>
                              {slot.nomor_slot}
                            </span>
                          </div>

                          {/* Tooltip */}
                          {tooltip?.id === slot.id_slot && !slot.dimmed && (
                            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-20 pointer-events-none">
                              <div className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 shadow-lg text-center whitespace-nowrap">
                                <p className="text-xs font-bold text-zinc-900">{slot.nomor_slot}</p>
                                <p className={`text-[10px] font-medium ${slotText[slot.status_terkini]}`}>
                                  {getStatusLabel(slot.status_terkini)}
                                </p>
                              </div>
                              <div className="w-2 h-2 bg-white border-r border-b border-zinc-200 rotate-45 mx-auto -mt-1" />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Exit */}
        <div className="flex items-center justify-center gap-2 py-2.5 bg-zinc-50 border-t border-zinc-200">
          <LogOut size={14} className="text-zinc-500" />
          <span className="text-xs font-semibold text-zinc-500 tracking-widest uppercase">Exit</span>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4">
        {(['kosong', 'terisi', 'unknown'] as SlotStatus[]).map((s) => (
          <div key={s} className="flex items-center gap-2">
            <div className={`w-3 h-3 rounded-sm border ${slotBg[s].split(' ')[0]} ${slotBg[s].split(' ')[1]}`} />
            <span className="text-xs text-zinc-600">{getStatusLabel(s)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
