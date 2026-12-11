import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Pencil,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EGE_DATES, GROUP_META, STORAGE_KEYS, SUBJECTS } from '../constants/planner';
import type { Lesson, LessonGroupKey, SubjectKey, UserProfile } from '../types/planner';
import {
  addDays,
  calcStreak,
  fileTypeLabel,
  formatDate,
  formatDateLong,
  formatDuration,
  getGreeting,
  getPlatformInfo,
  getQuoteOfDay,
  getSubjectInfo,
  groupFor,
  isHttpUrl,
  subtaskProgress,
  sumDuration,
  todayISO,
} from '../utils/helpers';

interface PlannerViewProps {
  lessons: Lesson[];
  profile: UserProfile;
  subjectFilter: SubjectKey | '';
  dayFilter: string | null;
  onDayFilterChange: (iso: string | null) => void;
  onSubjectFilterChange: (s: SubjectKey | '') => void;
  onToggleLesson: (id: string) => void;
  onToggleSubtask: (lessonId: string, idx: number) => void;
  onPostponeLesson: (id: string) => void;
  onDuplicateLesson: (id: string) => void;
  onRemoveLesson: (id: string) => void;
  onReorderLessons: (srcId: string, dstId: string) => void;
  onOpenNewLesson: (presetDate?: string) => void;
  onEditLesson: (lesson: Lesson) => void;
  onOpenLessonDetail: (lesson: Lesson) => void;
  onQuickAdd: (title: string, date?: string) => void;
  onPostponeAllOverdue: () => void;
  onDistributeOverdue: () => void;
  onDeleteAllDone: () => void;
  onDeleteAllLessons: () => void;
  onClearDemo: () => void;
  onStartFocusForLesson: (lesson: Lesson) => void;
  onExportExcel: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onImportExcelFile: (file: File) => void;
  onUpdateDailyGoal: (goal: number) => void;
  onOpenCalendar: () => void;
}

function formatDayWord(days: number): string {
  if (days % 10 === 1 && days % 100 !== 11) return 'день';
  if ([2, 3, 4].includes(days % 10) && ![12, 13, 14].includes(days % 100)) return 'дня';
  return 'дней';
}

export function PlannerView({
  lessons,
  profile,
  subjectFilter,
  dayFilter,
  onDayFilterChange,
  onSubjectFilterChange,
  onToggleLesson,
  onToggleSubtask,
  onPostponeLesson,
  onDuplicateLesson,
  onRemoveLesson,
  onReorderLessons,
  onOpenNewLesson,
  onEditLesson,
  onOpenLessonDetail,
  onQuickAdd,
  onPostponeAllOverdue,
  onDistributeOverdue,
  onDeleteAllDone,
  onDeleteAllLessons,
  onClearDemo,
  onStartFocusForLesson,
  onExportExcel,
  onExportJson,
  onImportJsonFile,
  onImportExcelFile,
  onUpdateDailyGoal,
  onOpenCalendar,
}: PlannerViewProps) {
  const [quickTitle, setQuickTitle] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'planned' | 'all' | 'done'>('active');
  const [platformFilter, setPlatformFilter] = useState('');
  const [showAllHorizon, setShowAllHorizon] = useState(false);
  const [selectedMiniDay, setSelectedMiniDay] = useState<string | null>(null);
  const [calMonthDate, setCalMonthDate] = useState(() => new Date());
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [showEgeStrip, setShowEgeStrip] = useState(true);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [quoteDismissed, setQuoteDismissed] = useState(
    () => localStorage.getItem(STORAGE_KEYS.QUOTE_HIDDEN) === todayISO()
  );
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(profile.dailyGoal || 3));
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const jsonFileRef = useRef<HTMLInputElement>(null);
  const excelFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showEgeStrip) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [showEgeStrip]);

  const today = todayISO();
  const quote = getQuoteOfDay();

  // Metrics
  const totalCount = lessons.length;
  const doneCount = lessons.filter((l) => l.status === 'done').length;
  const progressPct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
  const streak = calcStreak(lessons);
  const doneHours = Math.round(sumDuration(lessons.filter((l) => l.status === 'done')) / 60);
  const overdueLessons = lessons.filter((l) => l.status !== 'done' && l.date && l.date < today);
  const todayLessons = lessons.filter((l) => l.date === today);
  const todayDone = todayLessons.filter((l) => l.status === 'done').length;
  const todayPlannedMinutes = sumDuration(todayLessons.filter((l) => l.status !== 'done'));
  const todayDoneMinutes = sumDuration(todayLessons.filter((l) => l.status === 'done'));
  const hasDemo = lessons.some((l) => l.isDemo);

  const sortedEge = useMemo(() => [...EGE_DATES].sort((a, b) => a.timestamp - b.timestamp), []);

  const platforms = useMemo(
    () => [...new Set(lessons.map((l) => l.platform).filter(Boolean) as string[])].sort(),
    [lessons]
  );

  const horizonEnd = addDays(today, 2);
  const isHorizonActive = !dayFilter && !search.trim() && !showAllHorizon && statusFilter !== 'done';

  const { visibleLessons, hiddenFutureCount } = useMemo(() => {
    const q = search.trim().toLowerCase();
    let hiddenFuture = 0;

    const filtered = lessons.filter((l) => {
      if (dayFilter && l.date !== dayFilter) return false;
      if (statusFilter === 'active' && l.status === 'done') return false;
      if (statusFilter === 'planned' && l.status !== 'planned') return false;
      if (statusFilter === 'done' && l.status !== 'done') return false;
      if (platformFilter && l.platform !== platformFilter) return false;
      if (subjectFilter && !l.subjects.includes(subjectFilter)) return false;
      if (q) {
        const subjNames = l.subjects.map((k) => getSubjectInfo(k)?.label || '').join(' ');
        const subTasks = l.subtasks.map((s) => s.text).join(' ');
        const fileNames = l.files.map((f) => `${f.name} ${f.url}`).join(' ');
        const hay = `${l.title} ${l.platform || ''} ${subjNames} ${subTasks} ${fileNames} ${l.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (isHorizonActive && l.date) {
        if (l.status !== 'done' && l.date > horizonEnd) {
          hiddenFuture += 1;
          return false;
        }
        if (l.status === 'done' && (l.date < today || l.date > horizonEnd)) {
          return false;
        }
      }
      return true;
    });

    return { visibleLessons: filtered, hiddenFutureCount: hiddenFuture };
  }, [
    lessons,
    dayFilter,
    statusFilter,
    platformFilter,
    subjectFilter,
    search,
    isHorizonActive,
    horizonEnd,
    today,
  ]);

  const groupedLessons = useMemo(() => {
    const map: Partial<Record<LessonGroupKey, Lesson[]>> = {};
    visibleLessons.forEach((l) => {
      const g = groupFor(l);
      if (!map[g]) map[g] = [];
      map[g]!.push(l);
    });
    const keys = (Object.keys(map) as LessonGroupKey[]).sort(
      (a, b) => GROUP_META[a].order - GROUP_META[b].order
    );
    const prioOrder = { high: 0, medium: 1, low: 2 };
    return keys.map((k) => {
      let items = map[k]!.slice().sort((a, b) => {
        const pa = prioOrder[a.priority || 'medium'];
        const pb = prioOrder[b.priority || 'medium'];
        if (pa !== pb) return pa - pb;
        if (a.date && b.date) return a.date.localeCompare(b.date);
        if (a.date) return -1;
        if (b.date) return 1;
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
      if (k === 'done' && items.length > 40) items = items.slice(0, 40);
      const title =
        k === 'week' && isHorizonActive ? `Послезавтра (${formatDate(horizonEnd)})` : GROUP_META[k].title;
      return { key: k, meta: { ...GROUP_META[k], title }, items, durationSum: sumDuration(items) };
    });
  }, [visibleLessons, isHorizonActive, horizonEnd]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    onQuickAdd(trimmed, dayFilter || today);
    setQuickTitle('');
  };

  // Mini calendar computations
  const calYear = calMonthDate.getFullYear();
  const calMonth = calMonthDate.getMonth();
  const calCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startWeekday = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { day: number | null; iso?: string; lessons?: Lesson[] }[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso, lessons: lessons.filter((l) => l.date === iso) });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null });
    return cells;
  }, [calYear, calMonth, lessons]);

  // Day details panel
  const inspectorDate = selectedMiniDay || addDays(today, 1);
  const inspectorLessons = lessons.filter((l) => l.date === inspectorDate);
  const showInspector = Boolean(selectedMiniDay) || inspectorLessons.some((l) => l.status !== 'done');

  // Heatmap 20 weeks
  const heatmapWeeks = useMemo(() => {
    const byDay: Record<string, number> = {};
    lessons.forEach((l) => {
      if (l.status === 'done' && l.completedAt) {
        const d = l.completedAt.slice(0, 10);
        byDay[d] = (byDay[d] || 0) + 1;
      }
    });
    const max = Math.max(1, ...Object.values(byDay));
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - 19 * 7 - ((start.getDay() + 6) % 7));
    const weeks: { iso: string; count: number; level: number; empty?: boolean }[][] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const week: { iso: string; count: number; level: number; empty?: boolean }[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(cursor);
        d.setDate(d.getDate() + i);
        if (d > end) {
          week.push({ iso: '', count: 0, level: 0, empty: true });
        } else {
          const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const count = byDay[iso] || 0;
          const ratio = count / max;
          const level = count === 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 0.75 ? 3 : 4;
          week.push({ iso, count, level });
        }
      }
      weeks.push(week);
      cursor.setDate(cursor.getDate() + 7);
    }
    return weeks;
  }, [lessons]);

  const monthsRu = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
  ];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px] xl:items-start">
      {/* Main Column */}
      <div className="min-w-0 space-y-6">
        {/* Clean Workspace Hero Header */}
        <section
          data-tour="hero"
          className="winter-top-block rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium capitalize text-slate-500 dark:text-slate-400">
                {new Date().toLocaleDateString('ru-RU', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
                {' · '}
                <span className="font-mono tabular-nums">
                  сегодня сделано {todayDoneMinutes ? formatDuration(todayDoneMinutes) : '0м'}
                </span>
              </div>
              <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 text-balance sm:text-2xl dark:text-slate-100">
                {getGreeting()}
              </h2>
              {!quoteDismissed && (
                <div className="flex items-start gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
                  <p className="max-w-2xl leading-relaxed">
                    «{quote.text}» — <span className="font-medium text-slate-700 dark:text-slate-300">{quote.author}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.setItem(STORAGE_KEYS.QUOTE_HIDDEN, today);
                      setQuoteDismissed(true);
                    }}
                    aria-label="Скрыть цитату"
                    className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2.5 self-start rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Цель дня</div>
                {editingGoal ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = parseInt(goalDraft, 10);
                      if (!isNaN(parsed) && parsed > 0 && parsed <= 50) {
                        onUpdateDailyGoal(parsed);
                      }
                      setEditingGoal(false);
                    }}
                    className="mt-0.5 flex items-center gap-1"
                  >
                    <input
                      type="number"
                      min={1}
                      max={50}
                      autoFocus
                      value={goalDraft}
                      onChange={(e) => setGoalDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingGoal(false);
                      }}
                      aria-label="Уроков в день"
                      className="h-7 w-14 rounded border border-emerald-500 bg-white px-2 font-mono text-sm font-bold text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      aria-label="Сохранить цель дня"
                      className="flex h-7 w-7 items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingGoal(false)}
                      aria-label="Отмена"
                      className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {todayDone} / {profile.dailyGoal}
                  </div>
                )}
              </div>
              {!editingGoal && (
                <button
                  type="button"
                  onClick={() => {
                    setGoalDraft(String(profile.dailyGoal || 3));
                    setEditingGoal(true);
                  }}
                  aria-label="Изменить цель дня"
                  className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 4-column KPI Strip */}
          <div
            data-tour="stats"
            className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-4 dark:border-slate-800"
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Общий прогресс</div>
              <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {progressPct}%
              </div>
              <div className="text-xs text-slate-400 tabular-nums dark:text-slate-500">
                {doneCount} из {totalCount} уроков
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Серия</div>
              <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {streak} дн.
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-500">подряд без пропусков</div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Нагрузка сегодня</div>
              <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {todayPlannedMinutes ? formatDuration(todayPlannedMinutes) : '0м'}
              </div>
              <div className="text-xs text-slate-400 tabular-nums dark:text-slate-500">
                лимит {formatDuration(profile.dailyCapacityMinutes || 180)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">За всё время</div>
              <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {doneHours} ч
              </div>
              <div
                className={`text-xs ${
                  overdueLessons.length > 0
                    ? 'font-medium text-rose-600 dark:text-rose-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {overdueLessons.length > 0
                  ? `${overdueLessons.length} просрочено`
                  : 'просрочек нет'}
              </div>
            </div>
          </div>

          {/* Live EGE 2027 Countdown Strip (Restored from original Hero) */}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowEgeStrip((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
              >
                <span>Отсчёт до ЕГЭ 2027</span>
                {showEgeStrip ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Начало в 10:00 по местному времени
              </span>
            </div>

            {showEgeStrip && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {sortedEge.map((ex) => {
                  const dist = ex.timestamp - nowTs;
                  const passed = dist <= 0;
                  const days = passed ? 0 : Math.floor(dist / (1000 * 60 * 60 * 24));
                  const hrs = passed ? 0 : Math.floor((dist % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                  const mins = passed ? 0 : Math.floor((dist % (1000 * 60 * 60)) / (1000 * 60));
                  const secs = passed ? 0 : Math.floor((dist % (1000 * 60)) / 1000);
                  const hms = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                  return (
                    <div
                      key={ex.key}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/70"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {ex.subject}
                        </span>
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: ex.color }}
                        />
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{ex.shortDate}</div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {passed ? 'Прошёл' : `${days} ${formatDayWord(days)}`}
                        </span>
                        {!passed && (
                          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            {hms}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Demo notice */}
        {hasDemo && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-sm dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <div className="text-slate-700 dark:text-slate-200">
              <span className="font-semibold">Демо-уроки для старта.</span>{' '}
              <span className="text-slate-500 dark:text-slate-400">
                Можно отметить выполненными, изменить или убрать одной кнопкой.
              </span>
            </div>
            <button
              type="button"
              onClick={onClearDemo}
              className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
            >
              Убрать демо
            </button>
          </div>
        )}

        {/* Quick Add Bar */}
        <form data-tour="quick-add" onSubmit={handleQuickSubmit} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={
              dayFilter
                ? `Быстро добавить урок на ${formatDate(dayFilter)}… (Enter)`
                : 'Быстро добавить урок на сегодня… (Enter)'
            }
            className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              Добавить
            </button>
            <button
              type="button"
              onClick={() => onOpenNewLesson(dayFilter || today)}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Расширенное</span>
            </button>
          </div>
        </form>

        {/* Filters & Import/Export Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 w-full flex-1 sm:min-w-[180px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по названию, предмету, заметкам…"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                { id: 'active', label: 'Активные' },
                { id: 'planned', label: 'План' },
                { id: 'all', label: 'Все' },
                { id: 'done', label: 'Сделано' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {platforms.length > 0 && (
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="">Все платформы</option>
              {platforms.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}

          <select
            value={subjectFilter}
            onChange={(e) => onSubjectFilterChange(e.target.value as SubjectKey | '')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="">Все предметы</option>
            {SUBJECTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onExportExcel}
              title="Скачать Excel (.xlsx)"
              aria-label="Скачать Excel"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-slate-800 dark:bg-slate-900 dark:text-emerald-400 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExportJson}
              title="Экспорт JSON"
              aria-label="Экспорт JSON"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => jsonFileRef.current?.click()}
              title="Импорт JSON"
              aria-label="Импорт JSON"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => excelFileRef.current?.click()}
              title="Импорт из Excel / CSV"
              aria-label="Импорт Excel"
              className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">XLS</span>
            </button>
            <input
              ref={jsonFileRef}
              type="file"
              accept=".json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportJsonFile(file);
                e.target.value = '';
              }}
            />
            <input
              ref={excelFileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportExcelFile(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Active Day Filter Notice */}
        {dayFilter && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <span>Показаны уроки на {formatDateLong(dayFilter)}</span>
            <button
              type="button"
              onClick={() => {
                onDayFilterChange(null);
                setSelectedMiniDay(null);
              }}
              className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300"
            >
              Показать все
            </button>
          </div>
        )}

        {/* Smart Bulk Actions Bar */}
        {(overdueLessons.length > 0 || doneCount > 0 || lessons.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2">
              {overdueLessons.length > 0 && (
                <>
                  <span className="font-medium text-rose-600 tabular-nums dark:text-rose-400">
                    Просрочено: {overdueLessons.length}
                  </span>
                  <button
                    type="button"
                    onClick={onPostponeAllOverdue}
                    className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Всё на сегодня
                  </button>
                  <button
                    type="button"
                    onClick={onDistributeOverdue}
                    className="flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Распределить по дням</span>
                  </button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {doneCount > 0 && (
                <button
                  type="button"
                  onClick={onDeleteAllDone}
                  className="rounded-md px-2.5 py-1 font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  Удалить сделанные ({doneCount})
                </button>
              )}
              {lessons.length > 0 && !confirmDeleteAll && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="rounded-md px-2.5 py-1 font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                >
                  Удалить все ({lessons.length})
                </button>
              )}
              {lessons.length > 0 && confirmDeleteAll && (
                <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/80 px-2 py-1 dark:border-rose-500/30 dark:bg-rose-500/10">
                  <span className="font-medium text-rose-700 dark:text-rose-300">
                    Удалить все {lessons.length}?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAllLessons();
                      setConfirmDeleteAll(false);
                    }}
                    className="rounded bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-700"
                  >
                    Да
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Нет
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Grouped Lesson List */}
        {groupedLessons.length === 0 ? (
          <div
            data-tour="lessons"
            className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {dayFilter
                ? 'На этот день уроков нет'
                : lessons.length === 0
                  ? 'Учебный план пока пуст'
                  : isHorizonActive && hiddenFutureCount > 0
                    ? 'На ближайшие 3 дня дел нет'
                    : 'Ничего не найдено'}
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {dayFilter
                ? 'Добавь новый урок или сбрось фильтр по дате.'
                : lessons.length === 0
                  ? 'Добавь первый урок сверху или загрузи данные из Google Таблиц / Excel.'
                  : isHorizonActive && hiddenFutureCount > 0
                    ? `Ещё ${hiddenFutureCount} запланировано дальше по датам — они находятся в календаре.`
                    : 'Попробуй изменить строку поиска или фильтры.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => onOpenNewLesson(dayFilter || today)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Plus className="h-4 w-4" />
                <span>Добавить урок</span>
              </button>
              {isHorizonActive && hiddenFutureCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Открыть календарь
                </button>
              )}
              {dayFilter && (
                <button
                  type="button"
                  onClick={() => onDayFilterChange(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Показать все
                </button>
              )}
            </div>
          </div>
        ) : (
          <div data-tour="lessons" className="space-y-6">
            {groupedLessons.map((group) => (
              <section key={group.key} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <h3
                      className={`font-display text-sm font-bold ${
                        group.key === 'overdue'
                          ? 'text-rose-600 dark:text-rose-400'
                          : group.key === 'today'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {group.meta.title}
                    </h3>
                    <span className="font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                      {group.items.length}
                      {group.durationSum > 0 ? ` · ${formatDuration(group.durationSum)}` : ''}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {group.items.map((l) => {
                    const isDone = l.status === 'done';
                    const plat = getPlatformInfo(l.platform);
                    const subProg = subtaskProgress(l);
                    const subjectLabels = l.subjects
                      .map((k) => getSubjectInfo(k))
                      .filter(Boolean);
                    const primarySubject = subjectLabels[0] || null;

                    return (
                      <div
                        key={l.id}
                        draggable
                        onDragStart={(e) => {
                          setDragId(l.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setDragOverId(null);
                        }}
                        onDragOver={(e) => {
                          if (!dragId || dragId === l.id) return;
                          e.preventDefault();
                          setDragOverId(l.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverId === l.id) setDragOverId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragId && dragId !== l.id) {
                            onReorderLessons(dragId, l.id);
                          }
                          setDragId(null);
                          setDragOverId(null);
                        }}
                        style={{
                          '--subj-color': primarySubject ? primarySubject.color : '#94a3b8',
                        } as CSSProperties}
                        className={`subject-hover-card group relative flex items-start gap-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/40 ${
                          dragId === l.id ? 'opacity-50' : ''
                        } ${dragOverId === l.id ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-500/10' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleLesson(l.id)}
                          aria-label={isDone ? 'Вернуть в план' : 'Отметить выполненным'}
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isDone
                              ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                              : 'border-slate-300 bg-white hover:border-emerald-500 dark:border-slate-600 dark:bg-slate-900'
                          }`}
                        >
                          {isDone && <Check className="h-3 w-3 stroke-[3]" />}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => onOpenLessonDetail(l)}
                              className={`text-left text-sm font-semibold leading-snug transition-colors hover:text-emerald-700 dark:hover:text-emerald-400 ${
                                isDone
                                  ? 'text-slate-400 line-through dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {l.title}
                            </button>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            {l.priority === 'high' && !isDone && (
                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                Важно
                              </span>
                            )}
                            {subjectLabels.map((s) => (
                              <span
                                key={s!.key}
                                className="inline-flex items-center gap-1.5 font-semibold"
                                style={{ color: s!.color }}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: s!.color }}
                                />
                                <span>{s!.label}</span>
                              </span>
                            ))}
                            {l.platform && (
                              <span className="inline-flex items-center gap-1.5">
                                {plat && (
                                  <span
                                    className={`inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold ${plat.badgeBg}`}
                                  >
                                    {plat.label}
                                  </span>
                                )}
                                <span>{l.platform}</span>
                              </span>
                            )}
                            {l.duration && (
                              <span className="font-mono tabular-nums">
                                {formatDuration(l.duration)}
                              </span>
                            )}
                            {l.date && (
                              <span className="font-mono tabular-nums">
                                {formatDate(l.date)}
                                {l.startTime ? ` · ${l.startTime}` : ''}
                              </span>
                            )}
                            {!l.date && l.startTime && (
                              <span className="font-mono tabular-nums">{l.startTime}</span>
                            )}
                            {l.isDemo && (
                              <span className="text-indigo-600 dark:text-indigo-400">демо</span>
                            )}
                            {l.link && isHttpUrl(l.link) && (
                              <a
                                href={l.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                              >
                                <span>Видео</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>

                          {l.notes && (
                            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {l.notes}
                            </p>
                          )}

                          {l.subtasks.length > 0 && (
                            <div className="mt-2.5 space-y-1.5 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950/60">
                              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                <span className="font-mono tabular-nums">
                                  {subProg.done}/{subProg.total}
                                </span>
                                <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                  <div
                                    className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                                    style={{ width: `${subProg.pct}%` }}
                                  />
                                </div>
                                <span className="font-mono tabular-nums">{subProg.pct}%</span>
                              </div>
                              <div className="space-y-1">
                                {l.subtasks.map((st, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => onToggleSubtask(l.id, idx)}
                                    className="flex w-full items-start gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-white dark:hover:bg-slate-900"
                                  >
                                    <span
                                      className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                                        st.done
                                          ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                                          : 'border-slate-300 dark:border-slate-600'
                                      }`}
                                    >
                                      {st.done && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                                    </span>
                                    <span
                                      className={
                                        st.done
                                          ? 'text-slate-400 line-through dark:text-slate-500'
                                          : 'text-slate-700 dark:text-slate-300'
                                      }
                                    >
                                      {st.text}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {l.files.some((f) => isHttpUrl(f.url)) && (
                            <div className="mt-2 flex flex-wrap gap-3 text-xs">
                              {l.files
                                .filter((f) => isHttpUrl(f.url))
                                .map((f, idx) => (
                                  <a
                                    key={idx}
                                    href={f.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                                  >
                                    <span className="font-mono text-[10px] text-slate-400">
                                      [{fileTypeLabel(f.type)}]
                                    </span>
                                    <span className="max-w-[200px] truncate">{f.name}</span>
                                    <ArrowRight className="h-3 w-3" />
                                  </a>
                                ))}
                            </div>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                          {!isDone && (
                            <button
                              type="button"
                              onClick={() => onStartFocusForLesson(l)}
                              title="Запустить фокус для урока"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!isDone && (
                            <button
                              type="button"
                              onClick={() => onPostponeLesson(l.id)}
                              title="Отложить на завтра"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/10 dark:hover:text-amber-400"
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDuplicateLesson(l.id)}
                            title="Дублировать"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditLesson(l)}
                            title="Редактировать"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveLesson(l.id)}
                            title="Удалить"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {/* 3-Day Horizon Notice */}
            {(isHorizonActive || showAllHorizon) && !dayFilter && !search.trim() && statusFilter !== 'done' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <div>
                  {isHorizonActive ? (
                    <>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Горизонт: ближайшие 3 дня
                      </span>
                      {hiddenFutureCount > 0 ? (
                        <span className="ml-1.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          · ещё {hiddenFutureCount} позже в календаре
                        </span>
                      ) : (
                        <span className="ml-1.5 text-slate-400 dark:text-slate-500">
                          · будущих дел после {formatDate(horizonEnd)} нет
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Показаны все будущие уроки без ограничения в 3 дня
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenCalendar}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Открыть календарь
                  </button>
                  {(hiddenFutureCount > 0 || showAllHorizon) && (
                    <button
                      type="button"
                      onClick={() => setShowAllHorizon((v) => !v)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {showAllHorizon ? 'Оставить 3 дня' : `Показать все (+${hiddenFutureCount})`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Inspector Rail */}
      <div className="space-y-4 xl:sticky xl:top-20">
        {/* Mini Calendar */}
        <section className="winter-top-block rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCalMonthDate(new Date(calYear, calMonth - 1, 1))}
              aria-label="Предыдущий месяц"
              className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {monthsRu[calMonth]} {calYear}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCalMonthDate(new Date())}
                className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Сег.
              </button>
              <button
                type="button"
                onClick={() => setCalMonthDate(new Date(calYear, calMonth + 1, 1))}
                aria-label="Следующий месяц"
                className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold text-slate-400">
            {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {calCells.map((c, i) => {
              if (!c.day || !c.iso) {
                return <div key={i} className="aspect-square" />;
              }
              const isToday = c.iso === today;
              const isSelected = c.iso === selectedMiniDay;
              const dayItems = c.lessons || [];
              const hasOverdue = dayItems.some((l) => l.status !== 'done' && l.date && l.date < today);
              const hasPlanned = dayItems.some((l) => l.status !== 'done' && (!l.date || l.date >= today));
              const hasDone = dayItems.some((l) => l.status === 'done');

              return (
                <button
                  key={c.iso}
                  type="button"
                  onClick={() => setSelectedMiniDay(isSelected ? null : c.iso!)}
                  className={`relative flex aspect-square flex-col items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors ${
                    isToday
                      ? 'bg-emerald-600 font-bold text-white dark:bg-emerald-500 dark:text-slate-950'
                      : isSelected
                        ? 'bg-slate-100 font-bold text-slate-900 ring-1 ring-emerald-500 dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{c.day}</span>
                  {(hasOverdue || hasPlanned || hasDone) && (
                    <span className="absolute bottom-1 flex gap-0.5">
                      {hasPlanned && (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            isToday ? 'bg-white' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                      {hasOverdue && <span className="h-1 w-1 rounded-full bg-rose-500" />}
                      {hasDone && !hasPlanned && !hasOverdue && (
                        <span className="h-1 w-1 rounded-full bg-slate-400" />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>план</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              <span>просрочка</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
              <span>сделано</span>
            </span>
          </div>
        </section>

        {/* Selected Day or Tomorrow Agenda */}
        {showInspector && (
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold capitalize text-slate-900 dark:text-slate-100">
                {selectedMiniDay ? formatDateLong(inspectorDate) : 'План на завтра'}
              </h3>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {inspectorLessons.length}
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {inspectorLessons.length === 0 ? (
                <p className="py-2 text-xs text-slate-400">На этот день уроков пока нет.</p>
              ) : (
                inspectorLessons.map((l) => {
                  const prog = subtaskProgress(l);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => onOpenLessonDetail(l)}
                      className="flex w-full items-start gap-2 rounded-lg p-1.5 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                          l.status === 'done'
                            ? 'bg-slate-400'
                            : l.date && l.date < today
                              ? 'bg-rose-500'
                              : 'bg-emerald-500'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`leading-snug ${
                            l.status === 'done'
                              ? 'text-slate-400 line-through'
                              : 'font-medium text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {l.title}
                        </div>
                        {(l.duration || l.subtasks.length > 0 || l.files.length > 0) && (
                          <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-slate-400">
                            {l.duration && <span>{formatDuration(l.duration)}</span>}
                            {l.subtasks.length > 0 && (
                              <span className="font-mono tabular-nums">
                                подзадачи {prog.done}/{prog.total}
                              </span>
                            )}
                            {l.files.length > 0 && (
                              <span className="text-indigo-500">
                                файлов: {l.files.length}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => onOpenNewLesson(inspectorDate)}
                className="flex-1 rounded-lg border border-dashed border-emerald-400 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
              >
                + Добавить
              </button>
              {selectedMiniDay && (
                <button
                  type="button"
                  onClick={() => onDayFilterChange(selectedMiniDay)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  В списке
                </button>
              )}
            </div>
          </section>
        )}

        {/* Activity Heatmap */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                Активность за 20 недель
              </h3>
              <p className="text-[11px] text-slate-400">Темнее — больше выполненных уроков</p>
            </div>
          </div>
          <div className="flex gap-1 overflow-x-auto pb-1">
            {heatmapWeeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-1">
                {week.map((day, di) =>
                  day.empty ? (
                    <div key={di} className="h-2.5 w-2.5" />
                  ) : (
                    <div
                      key={day.iso}
                      title={`${day.iso}: ${day.count} ур.`}
                      className={`h-2.5 w-2.5 rounded-[2px] ${
                        day.level === 0
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : day.level === 1
                            ? 'bg-emerald-200 dark:bg-emerald-900'
                            : day.level === 2
                              ? 'bg-emerald-400 dark:bg-emerald-700'
                              : day.level === 3
                                ? 'bg-emerald-500 dark:bg-emerald-500'
                                : 'bg-emerald-700 dark:bg-emerald-400'
                      }`}
                    />
                  )
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
