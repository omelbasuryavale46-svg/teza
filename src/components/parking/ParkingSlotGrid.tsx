import { useState } from 'react';
import { Car, HelpCircle, X } from 'lucide-react';
import type { ParkingSlot, SlotStatus } from '../../types/parking';
import { getStatusLabel, getStatusBgClass, getStatusTextClass } from '../../utils/helpers';
import StatusBadge from '../ui/StatusBadge';

interface ParkingSlotGridProps {
  slots:        ParkingSlot[];
  filterStatus?: SlotStatus | 'all';
}

function SlotDetail({ slot, onClose }: { slot: ParkingSlot; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white border border-zinc-200 rounded-2xl p-5 w-full max-w-xs shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <p className="text-base font-bold text-zinc-900">Detail Slot</p>
          <button
            onClick={onClose}
            className="p-1 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3">
          <Row label="Slot"       value={slot.nomor_slot} mono />
          <Row label="Status"     value={<StatusBadge status={slot.status_terkini} />} />
          <Row label="Area"       value={slot.nama_area} />
          <Row label="Diperbarui" value={slot.diperbarui_pada
            ? new Date(slot.diperbarui_pada).toLocaleString('id-ID')
            : '—'}
          />
          <Row label="Koordinat"  value={slot.koordinat_poligon ? 'Tersedia' : 'Belum ditandai'} />
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-xs text-zinc-500">{label}</span>
      <span className={`text-xs text-zinc-700 ${mono ? 'font-mono font-bold text-zinc-900' : ''}`}>
        {value}
      </span>
    </div>
  );
}

function SlotIcon({ status }: { status: SlotStatus }) {
  if (status === 'terisi')  return <Car       size={12} className="text-red-600" />;
  if (status === 'unknown') return <HelpCircle size={11} className="text-gray-400" />;
  return null;
}

export default function ParkingSlotGrid({ slots, filterStatus = 'all' }: ParkingSlotGridProps) {
  const [selected, setSelected] = useState<ParkingSlot | null>(null);

  const filtered = filterStatus === 'all'
    ? slots
    : slots.filter((s) => s.status_terkini === filterStatus);

  // Kelompokkan berdasarkan nama_area
  const areaNames = Array.from(new Set(filtered.map((s) => s.nama_area)));

  return (
    <>
      <div className="space-y-6">
        {areaNames.length === 0 && (
          <div className="text-center py-12 text-zinc-500 text-sm">
            Tidak ada slot yang cocok dengan filter.
          </div>
        )}

        {areaNames.map((area) => {
          const areaSlots = filtered.filter((s) => s.nama_area === area);
          return (
            <div key={area}>
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3">
                {area}
              </p>
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-10 lg:grid-cols-12 gap-2">
                {areaSlots.map((slot) => (
                  <button
                    key={slot.id_slot}
                    onClick={() => setSelected(slot)}
                    title={`${slot.nomor_slot} – ${getStatusLabel(slot.status_terkini)}`}
                    className={`
                      flex flex-col items-center justify-center gap-0.5
                      rounded-lg border h-14 text-center cursor-pointer
                      transition-all duration-150
                      ${getStatusBgClass(slot.status_terkini)}
                    `}
                  >
                    <SlotIcon status={slot.status_terkini} />
                    {slot.status_terkini === 'kosong' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    )}
                    <span className={`text-[10px] font-bold font-mono leading-tight ${getStatusTextClass(slot.status_terkini)}`}>
                      {slot.nomor_slot}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 mt-4 pt-4 border-t border-zinc-200">
        {(['kosong', 'terisi', 'unknown'] as SlotStatus[]).map((s) => (
          <div key={s} className="flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-sm border ${getStatusBgClass(s).split(' ')[0]} ${getStatusBgClass(s).split(' ')[1]}`} />
            <span className="text-[11px] text-zinc-500">{getStatusLabel(s)}</span>
          </div>
        ))}
      </div>

      {selected && <SlotDetail slot={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
