import { useState } from 'react';
import { CheckCircle2, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'settings';
}

export function PWAInstallButton({ variant = 'topbar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (variant === 'topbar') {
    if (isInstalled || (!isInstallable && !isIOS)) return null;

    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (isInstallable) {
              void install();
            } else {
              setGuideOpen(true);
            }
          }}
          title="Установить как приложение"
          aria-label="Установить приложение"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden md:inline">Установить</span>
        </button>

        {guideOpen && <IOSInstallModal onClose={() => setGuideOpen(false)} />}
      </>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        {isInstalled ? (
          <div className="flex items-center gap-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Приложение уже установлено и работает в отдельном окне даже без сети.</span>
          </div>
        ) : isInstallable ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Установить на телефон или компьютер
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Откроется как отдельное приложение с иконкой на экране и доступом без интернета.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Установить приложение</span>
            </button>
          </div>
        ) : isIOS ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Установка на iPhone / iPad
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                В Safari нажмите «Поделиться» и выберите «На экран „Домой“».
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Smartphone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Показать шаги</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Установка как приложение (Android, iPhone, ПК)</span>
            </div>
            <p className="text-[11px]">
              Откройте сайт по отдельной ссылке (например, в новой вкладке или на GitHub Pages): на Android в Chrome выберите в меню{' '}
              <strong className="text-slate-700 dark:text-slate-200">«Установить приложение»</strong>, на iPhone в Safari —{' '}
              <strong className="text-slate-700 dark:text-slate-200">«Поделиться → На экран „Домой“»</strong>, на компьютере в Chrome/Edge — иконку установки в адресной строке.
            </p>
          </div>
        )}
      </div>

      {guideOpen && <IOSInstallModal onClose={() => setGuideOpen(false)} />}
    </>
  );
}

function IOSInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Установка на iPhone / iPad
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              1
            </span>
            <span>
              Откройте планер в браузере <strong className="text-slate-900 dark:text-slate-100">Safari</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              2
            </span>
            <span className="inline-flex flex-wrap items-center gap-1">
              Нажмите кнопку <Share className="inline h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />{' '}
              <strong className="text-slate-900 dark:text-slate-100">«Поделиться»</strong> на нижней панели.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              3
            </span>
            <span className="inline-flex flex-wrap items-center gap-1">
              Выберите <PlusSquare className="inline h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />{' '}
              <strong className="text-slate-900 dark:text-slate-100">«На экран „Домой“»</strong> и нажмите «Добавить».
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
        >
          Понятно
        </button>
      </div>
    </div>
  );
}
