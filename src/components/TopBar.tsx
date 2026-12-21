import {
  Clock,
  HelpCircle,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Snowflake,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FocusState, NavTab } from '../types/planner';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: NavTab;
  theme: 'light' | 'dark';
  winterMode: boolean;
  soundEnabled: boolean;
  isSyncing: boolean;
  focus: FocusState;
  onToggleTheme: () => void;
  onToggleWinter: () => void;
  onToggleSound: () => void;
  onSyncSheets: () => void;
  onToggleFocus: () => void;
  onOpenCommandPalette: () => void;
  onOpenNewLesson: () => void;
  onOpenMobileMenu: () => void;
  onOpenTour: () => void;
}

const TAB_LABELS: Record<NavTab, string> = {
  planner: 'Планер',
  calendar: 'Календарь',
  review: 'Повторение',
  materials: 'Материалы и шпаргалки',
  exams: 'Пробники ЕГЭ',
  codifier: 'Кодификатор ЕГЭ',
  universities: 'Калькулятор вузов',
  stats: 'Статистика',
};

export function TopBar({
  activeTab,
  theme,
  winterMode,
  soundEnabled,
  isSyncing,
  focus,
  onToggleTheme,
  onToggleWinter,
  onToggleSound,
  onSyncSheets,
  onToggleFocus,
  onOpenCommandPalette,
  onOpenNewLesson,
  onOpenMobileMenu,
  onOpenTour,
}: TopBarProps) {
  const focusMin = Math.floor(focus.remaining / 60);
  const focusSec = focus.remaining % 60;
  const focusText = `${String(focusMin).padStart(2, '0')}:${String(focusSec).padStart(2, '0')}`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex h-14 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:gap-8">
        {/* Zone 1: Mobile Menu + Breadcrumb */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Открыть меню"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex min-w-0 items-center gap-2 text-sm whitespace-nowrap">
            <span className="hidden text-slate-400 sm:inline dark:text-slate-500">Учёба</span>
            <span className="hidden text-slate-300 sm:inline dark:text-slate-700">/</span>
            <h1 className="font-display truncate text-sm font-bold text-slate-900 sm:text-base dark:text-slate-100">
              {TAB_LABELS[activeTab]}
            </h1>
          </div>
        </div>

        {/* Zone 2: Command Palette Search Trigger */}
        <div data-tour="cmd-search" className="hidden max-w-md flex-1 md:block">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Поиск урока или команда…</span>
            </span>
            <kbd className="ml-2 shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-400 dark:border-slate-700 dark:bg-slate-900">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Zone 3: Utility Controls + Primary CTA */}
        <div data-tour="topbar-tools" className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Поиск"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 md:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleFocus}
            title="Таймер фокуса"
            className={`flex h-10 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:h-9 sm:px-2.5 ${
              focus.running
                ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className={`font-mono tabular-nums ${focus.running ? 'inline' : 'hidden sm:inline'}`}>
              {focus.running ? focusText : 'Фокус'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSyncSheets}
            disabled={isSyncing}
            title="Обновить уроки из Google Таблиц"
            aria-label="Синхронизация с Google Таблицами"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Выключить звуки' : 'Включить звуки'}
            aria-label="Переключить звук"
            className={`hidden h-9 w-9 items-center justify-center rounded-lg transition-colors sm:flex ${
              soundEnabled
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleWinter}
            aria-pressed={winterMode}
            title={winterMode ? 'Выключить зимнюю тему' : 'Включить новогоднюю зимнюю тему'}
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              winterMode
                ? 'border-sky-400/60 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Snowflake className={`h-3.5 w-3.5 shrink-0 ${winterMode ? 'text-sky-500 dark:text-sky-300' : ''}`} />
            <span className="hidden sm:inline">Зима</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            aria-label="Сменить тему"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenTour}
            title="Обучение / обзор функций"
            aria-label="Обучение"
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <PWAInstallButton variant="topbar" />

          <button
            type="button"
            onClick={onOpenNewLesson}
            aria-label="Добавить урок"
            className="flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0 sm:h-9 sm:px-3.5 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Урок</span>
          </button>
        </div>
      </div>
    </header>
  );
}
