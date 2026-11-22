interface LoadingSpinnerProps {
  message?: string;
}

export default function LoadingSpinner({ message = 'Memuat data...' }: LoadingSpinnerProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div className="w-8 h-8 border-2 border-zinc-200 border-t-zinc-700 rounded-full animate-spin" />
      <p className="text-sm text-zinc-500">{message}</p>
    </div>
  );
}
