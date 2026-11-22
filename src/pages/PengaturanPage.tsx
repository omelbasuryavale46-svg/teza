import { useState, useEffect } from 'react';
import { Save, Info, SlidersHorizontal } from 'lucide-react';
import { getSettings, saveSettings } from '../services/parkingService';
import type { SystemSettings } from '../types/parking';
import toast from 'react-hot-toast';
import LoadingSpinner from '../components/ui/LoadingSpinner';

export default function PengaturanPage() {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getSettings()
      .then(setSettings)
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Gagal memuat pengaturan.'))
      .finally(() => setLoading(false));
  }, []);

  const update = <K extends keyof SystemSettings>(key: K, value: SystemSettings[K]) => {
    setSettings((prev) => prev ? { ...prev, [key]: value } : prev);
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      await saveSettings(settings);
      toast.success('Pengaturan computer vision tersimpan');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (!settings) return <p role="alert" className="text-sm text-red-600">{error ?? 'Pengaturan tidak tersedia.'}</p>;

  const updateCV = <K extends keyof SystemSettings['cvSettings']>(key: K, value: SystemSettings['cvSettings'][K]) => {
    setSettings((prev) => prev ? {
      ...prev,
      cvSettings: { ...prev.cvSettings, [key]: value },
    } : prev);
  };

  return (
    <div className="space-y-5 max-w-xl">
      {/* System Info */}
      <Section title="System Information" icon={<Info size={16} className="text-zinc-600" />}>
        <Field label="Nama Sistem">
          <Input value={settings.systemName} onChange={(v) => update('systemName', v)} />
        </Field>
        <Field label="Lokasi">
          <Input value={settings.location} onChange={(v) => update('location', v)} />
        </Field>
        <Field label="Versi">
          <Input value={settings.version} onChange={(v) => update('version', v)} />
        </Field>
      </Section>

      <Section title="Parameter Computer Vision" icon={<SlidersHorizontal size={16} className="text-emerald-600" />}>
        <Field label="Confidence minimum">
          <NumberInput value={settings.cvSettings.confThreshold} onChange={(v) => updateCV('confThreshold', v)} min={0.05} max={1} step={0.05} />
        </Field>
        <Field label="Ambang irisan slot">
          <NumberInput value={settings.cvSettings.overlapThreshold} onChange={(v) => updateCV('overlapThreshold', v)} min={0.01} max={1} step={0.01} />
        </Field>
        <Field label="Interval frame">
          <NumberInput value={settings.cvSettings.nFrameSkip} onChange={(v) => updateCV('nFrameSkip', v)} min={1} max={300} />
        </Field>
        <Field label="Pemeriksaan konsisten">
          <NumberInput value={settings.cvSettings.kConsistency} onChange={(v) => updateCV('kConsistency', v)} min={1} max={30} />
        </Field>
        <Field label="Pembaruan dashboard (detik)">
          <NumberInput value={settings.cvSettings.pollingInterval} onChange={(v) => updateCV('pollingInterval', v)} min={1} max={30} />
        </Field>
      </Section>

      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}

      {/* Save */}
      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 px-5 py-2.5 bg-zinc-900 hover:bg-zinc-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors shadow-sm"
      >
        {saving ? (
          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
        ) : (
          <Save size={15} />
        )}
        {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
      </button>
    </div>
  );
}

// ——— Small sub-components ———

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-zinc-200">
        {icon}
        <p className="text-sm font-semibold text-zinc-900">{title}</p>
      </div>
      <div className="px-4 py-3 space-y-3">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <label className="text-xs text-zinc-600 shrink-0">{label}</label>
      <div className="flex-1 max-w-48">{children}</div>
    </div>
  );
}

function Input({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-lg text-xs text-zinc-800 focus:outline-none focus:border-zinc-400 transition-colors"
    />
  );
}

function NumberInput({ value, onChange, min, max, step = 1 }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-lg text-xs text-zinc-800 focus:outline-none focus:border-zinc-400 transition-colors"
    />
  );
}
