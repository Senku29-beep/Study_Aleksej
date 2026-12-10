import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar as CalendarIcon,
  CheckSquare,
  Layers,
  ListChecks,
  RotateCw,
  Settings,
  Target,
  X,
} from 'lucide-react';
import { EGE_DATES, SUBJECTS } from '../constants/planner';
import type { Lesson, NavTab, SubjectKey, UserProfile } from '../types/planner';
import { calcStreak, todayISO } from '../utils/helpers';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  selectedSubjectFilter: SubjectKey | '';
  onSelectSubjectFilter: (subj: SubjectKey | '') => void;
  lessons: Lesson[];
  dueReviewCount: number;
  dueFlashcardsCount: number;
  profile: UserProfile;
  onOpenSettings: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_GROUPS: {
  title: string;
  items: { id: NavTab; label: string; icon: typeof CheckSquare }[];
}[] = [
  {
    title: 'Учёба',
    items: [
      { id: 'planner', label: 'Планер', icon: CheckSquare },
      { id: 'calendar', label: 'Календарь', icon: CalendarIcon },
      { id: 'review', label: 'Повторение', icon: RotateCw },
      { id: 'materials', label: 'Материалы', icon: BookOpen },
      { id: 'flashcards', label: 'Карточки', icon: Layers },
    ],
  },
  {
    title: 'ЕГЭ и вузы',
    items: [
      { id: 'exams', label: 'Пробники ЕГЭ', icon: Target },
      { id: 'codifier', label: 'Кодификатор', icon: ListChecks },
      { id: 'universities', label: 'Вузы', icon: Building2 },
      { id: 'stats', label: 'Статистика', icon: BarChart3 },
    ],
  },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  selectedSubjectFilter,
  onSelectSubjectFilter,
  lessons,
  dueReviewCount,
  dueFlashcardsCount,
  profile,
  onOpenSettings,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const today = todayISO();
  const todayDone = lessons.filter((l) => l.date === today && l.status === 'done').length;
  const overdueCount = lessons.filter((l) => l.status !== 'done' && l.date && l.date < today).length;
  const streak = calcStreak(lessons);
  const goalPct = Math.min(100, Math.round((todayDone / Math.max(1, profile.dailyGoal)) * 100));

  const sortedExams = [...EGE_DATES].sort((a, b) => a.timestamp - b.timestamp);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5 dark:bg-slate-900">
      <div className="space-y-6">
        {/* Brand */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white dark:bg-emerald-500">
              <CheckSquare className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100">
              Учёба
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Закрыть меню"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Nav */}
        <nav data-tour="sidebar-nav" className="space-y-4" aria-label="Разделы">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      onCloseMobile();
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'planner' && overdueCount > 0 && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {overdueCount}
                      </span>
                    )}
                    {item.id === 'review' && dueReviewCount > 0 && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {dueReviewCount}
                      </span>
                    )}
                    {item.id === 'flashcards' && dueFlashcardsCount > 0 && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {dueFlashcardsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Daily Goal Compact Meter */}
        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between px-2 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-400">Цель на сегодня</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {todayDone}/{profile.dailyGoal}
            </span>
          </div>
          <div className="mx-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-400"
              style={{ width: `${goalPct}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between px-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Серия дней</span>
            <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {streak} дн.
            </span>
          </div>
        </div>

        {/* Subject Quick Filters */}
        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between px-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Предметы</span>
            {selectedSubjectFilter && (
              <button
                type="button"
                onClick={() => onSelectSubjectFilter('')}
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Сброс
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {SUBJECTS.map((s) => {
              const count = lessons.filter(
                (l) => l.status !== 'done' && l.subjects.includes(s.key)
              ).length;
              const isSelected = selectedSubjectFilter === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    onSelectSubjectFilter(isSelected ? '' : s.key);
                    if (
                      activeTab !== 'planner' &&
                      activeTab !== 'review' &&
                      activeTab !== 'materials' &&
                      activeTab !== 'flashcards'
                    ) {
                      onSelectTab('planner');
                    }
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{s.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom: Compact EGE Countdown + Settings */}
      <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <div className="px-2">
          <div className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            До ЕГЭ 2027
          </div>
          <div className="space-y-1.5">
            {sortedExams.map((ex) => {
              const dist = ex.timestamp - now;
              const diffDays = dist <= 0 ? 0 : Math.floor(dist / (1000 * 60 * 60 * 24));
              return (
                <div
                  key={ex.key}
                  className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400"
                >
                  <span className="truncate pr-2">{ex.subject.split(' ')[0]}</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-200">
                    {dist <= 0 ? 'Прошёл' : `${diffDays} дн.`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          data-tour="sidebar-settings"
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Настройки и импорт</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 border-r border-slate-200 shadow-xl dark:border-slate-800">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
