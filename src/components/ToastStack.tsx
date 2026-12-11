import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import type { ToastItem } from '../types/planner';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-3 sm:bottom-6 sm:px-4"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'warning' || t.type === 'error'
              ? AlertTriangle
              : Info;
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-white shadow-lg sm:gap-3 sm:px-4 sm:py-3 dark:border-slate-700 dark:bg-slate-100 dark:text-slate-900"
          >
            <Icon className="h-4 w-4 shrink-0 text-emerald-400 dark:text-emerald-600" />
            <span className="flex-1 leading-snug">{t.message}</span>
            {t.onUndo && (
              <button
                type="button"
                onClick={() => {
                  t.onUndo?.();
                  onDismiss(t.id);
                }}
                className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/25 dark:bg-slate-900/10 dark:text-slate-900 dark:hover:bg-slate-900/20"
              >
                Вернуть
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Закрыть уведомление"
              className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:text-white dark:text-slate-500 dark:hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
