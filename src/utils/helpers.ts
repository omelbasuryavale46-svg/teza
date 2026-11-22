// ============================================================
// Utility functions untuk label, warna, dan waktu status parkir.
// ============================================================

import type { SlotStatus } from '../types/parking';

export function getStatusColor(status: SlotStatus): string {
  switch (status) {
    case 'kosong':  return '#22c55e';
    case 'terisi':  return '#ef4444';
    case 'unknown': return '#6b7280';
  }
}

export function getStatusBg(status: SlotStatus): string {
  switch (status) {
    case 'kosong':  return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400';
    case 'terisi':  return 'bg-red-500/15 border-red-500/40 text-red-400';
    case 'unknown': return 'bg-gray-500/15 border-gray-500/40 text-gray-400';
  }
}

export function getStatusLabel(status: SlotStatus): string {
  switch (status) {
    case 'kosong':  return 'Kosong';
    case 'terisi':  return 'Terisi';
    case 'unknown': return 'Belum Diketahui';
  }
}

export function getStatusBgClass(status: SlotStatus): string {
  switch (status) {
    case 'kosong':  return 'bg-white border-emerald-300 hover:bg-emerald-50 hover:border-emerald-400';
    case 'terisi':  return 'bg-white border-red-300 hover:bg-red-50 hover:border-red-400';
    case 'unknown': return 'bg-white border-gray-300 hover:bg-gray-50 hover:border-gray-400';
  }
}

export function getStatusTextClass(status: SlotStatus): string {
  switch (status) {
    case 'kosong':  return 'text-emerald-700';
    case 'terisi':  return 'text-red-700';
    case 'unknown': return 'text-gray-500';
  }
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

export function formatProgress(frameCount: number, totalFrames: number): string {
  if (totalFrames <= 0) return '0%';
  return `${Math.min(100, Math.round((frameCount / totalFrames) * 100))}%`;
}
