import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORAGE_KEYS } from '../constants/planner';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Непредвиденная ошибка интерфейса',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Planner render error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetCache = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.MATERIALS);
      localStorage.removeItem(STORAGE_KEYS.MATERIAL_FOLDERS);
      localStorage.removeItem(STORAGE_KEYS.LESSONS);
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900">
            <h1 className="font-display text-lg font-bold">Произошёл сбой при отображении</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Попробуйте перезагрузить страницу. Если экран остаётся пустым после загрузки больших материалов, очистите локальный кэш.
            </p>
            {this.state.message && (
              <div className="rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                {this.state.message}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Перезагрузить
              </button>
              <button
                type="button"
                onClick={this.handleResetCache}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Очистить кэш материалов и уроков
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
