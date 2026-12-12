import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { EXAM_SUBJECTS, SUBJECTS } from '../constants/planner';
import type {
  ExamsData,
  ExamSubjectKey,
  Lesson,
  MistakeItem,
  SubjectKey,
  WeeklyBlock,
  WeeklyBlockKind,
} from '../types/planner';
import { addDays, formatDate, formatDuration, getSubjectInfo, todayISO } from '../utils/helpers';
import {
  buildSmartWindowPlan,
  computeFreeWindowsForDate,
  formatWindowEndHHMM,
  getBlockSlicesForWeekday,
  getLessonSlicesForDate,
  minutesToHHMM,
  timeToMinutes,
  weekdayIndexFromISO,
  type SmartSpreadMode,
  type SmartWindowSuggestion,
} from '../utils/smartSchedule';

interface CalendarViewProps {
  lessons: Lesson[];
  blocks: WeeklyBlock[];
  dailyCapacityMinutes: number;
  exams: ExamsData;
  mistakes: MistakeItem[];
  onMoveLessonToDate: (
    id: string,
    iso: string,
    status?: 'planned' | 'done',
    startTime?: string | null
  ) => void;
  onResizeLesson: (id: string, duration: number) => void;
  onOpenLessonDetail: (lesson: Lesson) => void;
  onOpenNewLesson: (iso: string, startTime?: string, duration?: number) => void;
  onOpenDayInPlanner: (iso: string) => void;
  onAddBlocks: (weekdays: number[], block: Omit<WeeklyBlock, 'id' | 'weekday'>) => void;
  onUpdateBlock: (id: string, patch: Partial<WeeklyBlock>) => void;
  onRemoveBlock: (id: string) => void;
  onSyncCapacity: (minutes: number) => void;
  onAddLesson: (data: Omit<Lesson, 'id' | 'status' | 'createdAt'>) => Lesson;
  onToggleLesson: (id: string) => void;
  onRemoveLesson: (id: string) => void;
  onShowToast?: (msg: string, opts?: { type?: 'info' | 'success' | 'warning' | 'error' }) => void;
}

type CalendarMode = 'day' | 'week' | 'month';

const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const WEEKDAYS_FULL = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
];
const MONTHS_NOM = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const KIND_LABELS: Record<WeeklyBlockKind, { label: string; dot: string }> = {
  school: { label: 'Школа', dot: '#64748b' },
  tutor: { label: 'Репетитор', dot: '#4f46e5' },
  course: { label: 'Курсы', dot: '#059669' },
  sport: { label: 'Спорт / секция', dot: '#d97706' },
  other: { label: 'Другое', dot: '#e11d48' },
};

const CAL_START_MIN = 0; // 00:00
const CAL_END_MIN = 24 * 60; // 24:00 (00:00 след. дня)
const HOUR_HEIGHT = 48; // px per hour (24h * 48px = 1152px)
const TOTAL_GRID_MIN = CAL_END_MIN - CAL_START_MIN;
const GRID_HEIGHT = (TOTAL_GRID_MIN / 60) * HOUR_HEIGHT;
const HOUR_MARKS = Array.from({ length: 24 }, (_, i) => i); // 0..23

function formatClockEnd(totalMin: number): string {
  if (totalMin >= CAL_END_MIN) return '00:00';
  return minutesToHHMM(totalMin);
}

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getMondayDate(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  copy.setDate(diff);
  return copy;
}

interface PositionedGridEvent {
  id: string;
  rawId: string;
  kind: 'block' | 'lesson';
  startMin: number;
  endMin: number;
  col: number;
  cols: number;
  isContinuation?: boolean;
  continuesToNextDay?: boolean;
  carriedOffsetMin?: number;
  fullEndTimeLabel?: string;
  block?: WeeklyBlock;
  lesson?: Lesson;
}

function layoutDayEvents(
  targetIso: string,
  allBlocks: WeeklyBlock[],
  allLessons: Lesson[]
): { timed: PositionedGridEvent[]; untimed: Lesson[] } {
  const untimed: Lesson[] = [];
  const raw: Omit<PositionedGridEvent, 'col' | 'cols'>[] = [];
  const wdIdx = weekdayIndexFromISO(targetIso);

  for (const bs of getBlockSlicesForWeekday(allBlocks, wdIdx)) {
    const b = bs.block;
    raw.push({
      id: bs.isContinuation ? `blk_${b.id}_cont` : `blk_${b.id}`,
      rawId: b.id,
      kind: 'block',
      startMin: bs.startMin,
      endMin: Math.max(bs.startMin + 15, bs.endMin),
      isContinuation: bs.isContinuation,
      continuesToNextDay: bs.continuesToNextDay,
      fullEndTimeLabel: formatClockEnd(bs.rawEndMin % CAL_END_MIN || CAL_END_MIN),
      block: b,
    });
  }

  for (const ls of getLessonSlicesForDate(allLessons, targetIso)) {
    const l = ls.lesson;
    raw.push({
      id: ls.isContinuation ? `les_${l.id}_cont_${targetIso}` : `les_${l.id}`,
      rawId: l.id,
      kind: 'lesson',
      startMin: ls.startMin,
      endMin: Math.max(ls.startMin + 15, ls.endMin),
      isContinuation: ls.isContinuation,
      continuesToNextDay: ls.continuesToNextDay,
      carriedOffsetMin: ls.carriedOffsetMin,
      fullEndTimeLabel: ls.fullEndTimeLabel,
      lesson: l,
    });
  }

  for (const l of allLessons) {
    if (l.date !== targetIso) continue;
    if (!l.startTime) {
      untimed.push(l);
      continue;
    }
    const parsedStart = timeToMinutes(l.startTime);
    if (isNaN(parsedStart) || parsedStart < CAL_START_MIN || parsedStart >= CAL_END_MIN) {
      untimed.push(l);
    }
  }

  raw.sort(
    (a, b) =>
      a.startMin - b.startMin ||
      b.endMin - b.startMin - (a.endMin - a.startMin) ||
      (a.kind === 'block' ? -1 : 1)
  );

  // Connected overlap clustering + greedy column assignment
  const result: PositionedGridEvent[] = [];
  let cluster: Omit<PositionedGridEvent, 'col' | 'cols'>[] = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (!cluster.length) return;
    const colEnds: number[] = [];
    const assigned: { ev: Omit<PositionedGridEvent, 'col' | 'cols'>; col: number }[] = [];

    for (const ev of cluster) {
      let placedCol = colEnds.findIndex((end) => end <= ev.startMin);
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(ev.endMin);
      } else {
        colEnds[placedCol] = ev.endMin;
      }
      assigned.push({ ev, col: placedCol });
    }

    const totalCols = Math.max(1, colEnds.length);
    for (const { ev, col } of assigned) {
      result.push({ ...ev, col, cols: totalCols });
    }
    cluster = [];
    clusterMaxEnd = -1;
  };

  for (const ev of raw) {
    if (cluster.length === 0 || ev.startMin < clusterMaxEnd) {
      cluster.push(ev);
      clusterMaxEnd = Math.max(clusterMaxEnd, ev.endMin);
    } else {
      flushCluster();
      cluster = [ev];
      clusterMaxEnd = ev.endMin;
    }
  }
  flushCluster();

  untimed.sort(
    (a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.createdAt - b.createdAt
  );

  return { timed: result, untimed };
}

export function CalendarView({
  lessons,
  blocks,
  dailyCapacityMinutes,
  exams,
  mistakes,
  onMoveLessonToDate,
  onResizeLesson,
  onOpenLessonDetail,
  onOpenNewLesson,
  onOpenDayInPlanner,
  onAddBlocks,
  onUpdateBlock,
  onRemoveBlock,
  onSyncCapacity,
  onAddLesson,
  onToggleLesson,
  onRemoveLesson,
  onShowToast,
}: CalendarViewProps) {
  const [viewMode, setViewMode] = useState<CalendarMode>('week');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [showWindows, setShowWindows] = useState(true);
  const [smartOpen, setSmartOpen] = useState(false);
  const [blockFormOpen, setBlockFormOpen] = useState(false);

  // Weekly block form state
  const [blockTitle, setBlockTitle] = useState('');
  const [blockKind, setBlockKind] = useState<WeeklyBlockKind>('tutor');
  const [blockSubject, setBlockSubject] = useState<SubjectKey | ''>('');
  const [blockStartTime, setBlockStartTime] = useState('16:00');
  const [blockEndTime, setBlockEndTime] = useState('17:30');
  const [selectedDays, setSelectedDays] = useState<number[]>([0]);

  // Smart scheduler filter & spread mode
  const [smartSubjectFilter, setSmartSubjectFilter] = useState<ExamSubjectKey | ''>('');
  const [spreadMode, setSpreadMode] = useState<SmartSpreadMode>(() => {
    try {
      return localStorage.getItem('ege_smart_spread_v1') === 'compact' ? 'compact' : 'even';
    } catch {
      return 'even';
    }
  });

  // Drag & drop state
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [dropSlot, setDropSlot] = useState<{ iso: string; startMin: number } | null>(null);

  // Resize & drag-create state (Google Calendar style)
  const [resizing, setResizing] = useState<{
    evId: string;
    kind: 'lesson' | 'block';
    id: string;
    startMin: number;
    endMin: number;
  } | null>(null);
  const [creatingRange, setCreatingRange] = useState<{
    iso: string;
    startMin: number;
    endMin: number;
  } | null>(null);

  const suppressClickUntilRef = useRef(0);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const gridBodyRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);

  // Live clock line
  const [nowClockMin, setNowClockMin] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      const n = new Date();
      setNowClockMin(n.getHours() * 60 + n.getMinutes());
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  // Scroll hourly grid to ~07:30 on first open / switch from month view
  useEffect(() => {
    if (viewMode === 'month') {
      didInitialScrollRef.current = false;
      return;
    }
    if (!didInitialScrollRef.current && gridScrollRef.current) {
      gridScrollRef.current.scrollTop = Math.round(7.5 * HOUR_HEIGHT);
      didInitialScrollRef.current = true;
    }
  }, [viewMode]);

  const today = todayISO();
  const cursorIso = toISO(cursorDate);
  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();

  const handleSpreadModeChange = (mode: SmartSpreadMode) => {
    setSpreadMode(mode);
    try {
      localStorage.setItem('ege_smart_spread_v1', mode);
    } catch {
      // ignore storage errors
    }
  };

  // Displayed days for Week / Day time-grid
  const visibleDays = useMemo(() => {
    const winOpts = { todayIso: today, nowMin: nowClockMin };
    if (viewMode === 'day') {
      const wdIdx = weekdayIndexFromISO(cursorIso);
      const dayBlocks = blocks
        .filter((b) => b.weekday === wdIdx)
        .slice()
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      const dayLessons = lessons.filter((l) => l.date === cursorIso);
      const freeWindows = computeFreeWindowsForDate(cursorIso, blocks, lessons, 45, winOpts);
      const layout = layoutDayEvents(cursorIso, blocks, lessons);
      return [
        {
          idx: wdIdx,
          weekday: WEEKDAYS_SHORT[wdIdx],
          weekdayFull: WEEKDAYS_FULL[wdIdx],
          dayNum: cursorDate.getDate(),
          iso: cursorIso,
          blocks: dayBlocks,
          lessons: dayLessons,
          freeWindows,
          ...layout,
        },
      ];
    }

    const monday = getMondayDate(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      const iso = toISO(d);
      const dayBlocks = blocks
        .filter((b) => b.weekday === i)
        .slice()
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      const dayLessons = lessons.filter((l) => l.date === iso);
      const freeWindows = computeFreeWindowsForDate(iso, blocks, lessons, 45, winOpts);
      const layout = layoutDayEvents(iso, blocks, lessons);
      return {
        idx: i,
        weekday: WEEKDAYS_SHORT[i],
        weekdayFull: WEEKDAYS_FULL[i],
        dayNum: d.getDate(),
        iso,
        blocks: dayBlocks,
        lessons: dayLessons,
        freeWindows,
        ...layout,
      };
    });
  }, [viewMode, cursorDate, cursorIso, blocks, lessons, today, nowClockMin]);

  // Weekly capacity stats
  const weekStats = useMemo(() => {
    const mondayIso = toISO(getMondayDate(cursorDate));
    const winOpts = { todayIso: today, nowMin: nowClockMin };
    let totalWeeklyFreeMin = 0;
    let totalWeeklyBusyMin = 0;
    let totalBaseFreeMin = 0;
    let totalDaytimeBaseFreeMin = 0;
    const activeLessons = lessons.filter((l) => l.status !== 'done');

    for (let i = 0; i < 7; i++) {
      const iso = addDays(mondayIso, i);
      const freeWindows = computeFreeWindowsForDate(iso, blocks, lessons, 45, winOpts);
      totalWeeklyFreeMin += freeWindows.reduce((acc, w) => acc + w.durationMin, 0);

      const blockSlices = getBlockSlicesForWeekday(blocks, i);
      const blocksMin = blockSlices.reduce((acc, bs) => acc + Math.max(0, bs.endMin - bs.startMin), 0);
      const timedSliceMin = getLessonSlicesForDate(activeLessons, iso).reduce(
        (acc, ls) => acc + Math.max(0, ls.endMin - ls.startMin),
        0
      );
      const untimedPlannedMin = activeLessons
        .filter((l) => l.date === iso && !l.startTime)
        .reduce((acc, l) => acc + (Number(l.duration) || 40), 0);
      totalWeeklyBusyMin += blocksMin + timedSliceMin + untimedPlannedMin;

      const baseFree = computeFreeWindowsForDate(iso, blocks, [], 45, { includePast: true });
      totalBaseFreeMin += baseFree.reduce((acc, w) => acc + w.durationMin, 0);
      // Suggested study capacity keeps realistic waking hours (08:00–22:30)
      const daytimeFreeMin = baseFree.reduce((acc, w) => {
        const ovStart = Math.max(8 * 60, w.startMin);
        const ovEnd = Math.min(22 * 60 + 30, w.endMin);
        return acc + Math.max(0, ovEnd - ovStart);
      }, 0);
      totalDaytimeBaseFreeMin += daytimeFreeMin;
    }

    const avgDailyBaseFreeMin = Math.round(totalBaseFreeMin / 7);
    const avgDailyDaytimeFreeMin = Math.round(totalDaytimeBaseFreeMin / 7);
    const suggestedDailyCap = Math.max(
      60,
      Math.min(360, Math.round((avgDailyDaytimeFreeMin * 0.55) / 15) * 15)
    );
    return {
      mondayIso,
      sundayIso: addDays(mondayIso, 6),
      totalWeeklyFreeMin,
      totalWeeklyBusyMin,
      avgDailyBaseFreeMin,
      suggestedDailyCap,
    };
  }, [cursorDate, blocks, lessons, today, nowClockMin]);

  // Month cells
  const monthCells = useMemo(() => {
    const winOpts = { todayIso: today, nowMin: nowClockMin };
    const first = new Date(year, month, 1);
    const startWeekday = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrev = new Date(year, month, 0).getDate();
    const cells: {
      day: number;
      iso: string;
      other: boolean;
      items: { key: string; lesson: Lesson; timeBadge?: string; isContinuation?: boolean }[];
      blocksCount: number;
      freeMin: number;
    }[] = [];

    const sortLessons = (list: Lesson[]) =>
      list
        .slice()
        .sort(
          (a, b) =>
            Number(a.status === 'done') - Number(b.status === 'done') ||
            (a.startTime || '99:99').localeCompare(b.startTime || '99:99')
        );

    const buildMeta = (iso: string, other: boolean) => {
      if (other) return { items: [], blocksCount: 0, freeMin: 0 };
      const wd = weekdayIndexFromISO(iso);
      const dayLessons = sortLessons(lessons.filter((l) => l.date === iso));
      const carryoverSlices = getLessonSlicesForDate(lessons, iso).filter((s) => s.isContinuation);
      const items = [
        ...carryoverSlices.map((s) => ({
          key: `carry_${s.lesson.id}_${iso}`,
          lesson: s.lesson,
          timeBadge: `↪00:00–${formatClockEnd(s.endMin)}`,
          isContinuation: true,
        })),
        ...dayLessons.map((l) => ({
          key: l.id,
          lesson: l,
          timeBadge: l.startTime,
          isContinuation: false,
        })),
      ];
      const freeWin = computeFreeWindowsForDate(iso, blocks, lessons, 45, winOpts);
      return {
        items,
        blocksCount: getBlockSlicesForWeekday(blocks, wd).length,
        freeMin: freeWin.reduce((acc, w) => acc + w.durationMin, 0),
      };
    };

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = daysInPrev - i;
      const prevDate = new Date(year, month - 1, d);
      const iso = toISO(prevDate);
      cells.push({ day: d, iso, other: true, ...buildMeta(iso, true) });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso, other: false, ...buildMeta(iso, false) });
    }
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      const nd = new Date(year, month + 1, nextDay);
      const iso = toISO(nd);
      cells.push({ day: nextDay++, iso, other: true, ...buildMeta(iso, true) });
    }
    return cells;
  }, [year, month, lessons, blocks, today, nowClockMin]);

  // Smart window plan
  const smartPlan = useMemo(
    () =>
      buildSmartWindowPlan({
        blocks,
        lessons,
        exams,
        mistakes,
        dailyCapacityMinutes,
        startDateIso: today,
        nowMin: nowClockMin,
        subjectFilter: smartSubjectFilter,
        spreadMode,
      }),
    [
      blocks,
      lessons,
      exams,
      mistakes,
      dailyCapacityMinutes,
      today,
      nowClockMin,
      smartSubjectFilter,
      spreadMode,
    ]
  );

  const hasAnyWeakData = EXAM_SUBJECTS.some(
    (sm) => smartPlan.weakBySubject[sm.key].length > 0
  );

  const handlePrev = () => {
    const next = new Date(cursorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() - 1);
    else if (viewMode === 'week') next.setDate(next.getDate() - 7);
    else next.setDate(next.getDate() - 1);
    setCursorDate(next);
  };

  const handleNext = () => {
    const next = new Date(cursorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() + 1);
    else if (viewMode === 'week') next.setDate(next.getDate() + 7);
    else next.setDate(next.getDate() + 1);
    setCursorDate(next);
  };

  const headerTitle =
    viewMode === 'month'
      ? `${MONTHS_NOM[month]} ${year}`
      : viewMode === 'week'
        ? `${formatDate(weekStats.mondayIso)} — ${formatDate(weekStats.sundayIso)}`
        : `${WEEKDAYS_FULL[weekdayIndexFromISO(cursorIso)]}, ${formatDate(cursorIso)}`;

  const toggleBlockDay = (idx: number) => {
    setSelectedDays((prev) =>
      prev.includes(idx) ? (prev.length > 1 ? prev.filter((d) => d !== idx) : prev) : [...prev, idx]
    );
  };

  const handleBlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = blockTitle.trim();
    if (!trimmed || timeToMinutes(blockEndTime) === timeToMinutes(blockStartTime)) return;
    onAddBlocks(selectedDays, {
      title: trimmed,
      startTime: blockStartTime,
      endTime: blockEndTime,
      kind: blockKind,
      subject: blockSubject || undefined,
    });
    setBlockTitle('');
    setBlockFormOpen(false);
  };

  const applySuggestion = (s: SmartWindowSuggestion, silent = false) => {
    if (s.kind === 'overdue_lesson' && s.existingLessonId) {
      onMoveLessonToDate(s.existingLessonId, s.date, undefined, s.startTime);
    } else {
      onAddLesson({
        title: s.title,
        date: s.date,
        startTime: s.startTime,
        duration: s.durationMin,
        subjects: [s.subject],
        priority: s.priority,
        notes: s.notes,
        subtasks: [],
        files: [],
      });
    }
    if (!silent) {
      setCursorDate(new Date(s.date + 'T00:00:00'));
      if (onShowToast && s.kind === 'weak_task') {
        onShowToast(`Поставлено в календарь: ${s.dateLabel} · ${s.startTime} (${s.subjectShort})`, {
          type: 'success',
        });
      }
    }
  };

  const applyAllSuggestions = () => {
    if (!smartPlan.suggestions.length) return;
    smartPlan.suggestions.forEach((s) => applySuggestion(s, true));
    const firstDate = smartPlan.suggestions[0]?.date;
    if (firstDate && (firstDate < weekStats.mondayIso || firstDate > weekStats.sundayIso)) {
      setCursorDate(new Date(firstDate + 'T00:00:00'));
    }
    onShowToast?.(
      `Добавлено в календарь и планер: ${smartPlan.suggestions.length}`,
      { type: 'success' }
    );
  };

  const snapMinutesFromClientY = (clientY: number, containerTop: number, step = 15): number => {
    const y = Math.max(0, Math.min(GRID_HEIGHT, clientY - containerTop));
    const rawMin = CAL_START_MIN + (y / HOUR_HEIGHT) * 60;
    return Math.round(rawMin / step) * step;
  };

  const startResizeEvent = (
    e: React.PointerEvent,
    evId: string,
    kind: 'lesson' | 'block',
    rawId: string,
    startMin: number,
    initialEndMin: number,
    carriedOffsetMin = 0
  ) => {
    e.stopPropagation();
    e.preventDefault();

    let latestEnd = Math.max(startMin + 15, initialEndMin);
    setResizing({ evId, kind, id: rawId, startMin, endMin: latestEnd });

    const onMove = (ev: PointerEvent) => {
      const gridRect = gridBodyRef.current?.getBoundingClientRect();
      if (!gridRect) return;
      const snapped = snapMinutesFromClientY(ev.clientY, gridRect.top, 15);
      latestEnd = Math.max(startMin + 15, Math.min(CAL_END_MIN, snapped));
      setResizing((cur) => (cur ? { ...cur, endMin: latestEnd } : null));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setResizing(null);
      suppressClickUntilRef.current = Date.now() + 250;

      if (kind === 'lesson') {
        const newDuration =
          carriedOffsetMin > 0
            ? Math.max(15, carriedOffsetMin + latestEnd)
            : Math.max(15, latestEnd - startMin);
        onResizeLesson(rawId, newDuration);
        onShowToast?.(`Длительность: ${formatDuration(newDuration)}`, { type: 'info' });
      } else {
        onUpdateBlock(rawId, { endTime: formatClockEnd(latestEnd) });
        onShowToast?.(`Время обновлено до ${formatClockEnd(latestEnd)}`, { type: 'info' });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startDragCreateSlot = (e: React.PointerEvent, iso: string) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-cal-event]')) return;
    const gridRect = gridBodyRef.current?.getBoundingClientRect();
    if (!gridRect) return;

    const startClientY = e.clientY;
    const anchorMin = Math.max(
      CAL_START_MIN,
      Math.min(CAL_END_MIN - 15, snapMinutesFromClientY(e.clientY, gridRect.top, 15))
    );
    let didDrag = false;
    let rangeStart = anchorMin;
    let rangeEnd = Math.min(CAL_END_MIN, anchorMin + 45);

    const onMove = (ev: PointerEvent) => {
      if (!didDrag && Math.abs(ev.clientY - startClientY) < 10) return;
      didDrag = true;
      const liveRect = gridBodyRef.current?.getBoundingClientRect();
      if (!liveRect) return;
      const curMin = Math.max(
        CAL_START_MIN,
        Math.min(CAL_END_MIN, snapMinutesFromClientY(ev.clientY, liveRect.top, 15))
      );
      rangeStart = Math.min(anchorMin, curMin);
      rangeEnd = Math.max(rangeStart + 30, Math.max(anchorMin, curMin));
      setCreatingRange({ iso, startMin: rangeStart, endMin: rangeEnd });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setCreatingRange(null);

      if (Date.now() < suppressClickUntilRef.current) return;
      if (didDrag) {
        onOpenNewLesson(iso, minutesToHHMM(rangeStart), Math.max(15, rangeEnd - rangeStart));
      } else {
        const click30 = Math.max(
          CAL_START_MIN,
          Math.min(CAL_END_MIN - 30, Math.floor(anchorMin / 30) * 30)
        );
        onOpenNewLesson(iso, minutesToHHMM(click30));
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const hasAnyUntimed = visibleDays.some((d) => d.untimed.length > 0);
  const showAllDayRow = hasAnyUntimed || dragId !== null;
  const showNowLine = nowClockMin >= CAL_START_MIN && nowClockMin <= CAL_END_MIN;
  const nowLineTop = ((nowClockMin - CAL_START_MIN) / 60) * HOUR_HEIGHT;

  return (
    <div className="space-y-4">
      {/* Unified Google Calendar Toolbar */}
      <div className="winter-top-block flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Сегодня
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Назад"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Вперёд"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-slate-100">
            {headerTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
            {(
              [
                { id: 'day', label: 'День' },
                { id: 'week', label: 'Неделя' },
                { id: 'month', label: 'Месяц' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === opt.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {viewMode !== 'month' && (
            <button
              type="button"
              onClick={() => setShowWindows((v) => !v)}
              title="Подсвечивать свободные окна на сетке часов"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                showWindows
                  ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Окна</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSmartOpen((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              smartOpen
                ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Подбор</span>
            {smartPlan.suggestions.length > 0 && (
              <span className="font-mono text-[11px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {smartPlan.suggestions.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setBlockFormOpen((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              blockFormOpen
                ? 'border-slate-400 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Регулярное</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenNewLesson(cursorIso)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Урок</span>
          </button>
        </div>
      </div>

      {/* Compact Weekly Capacity Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Осталось окон</div>
          <div className="font-mono text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatDuration(weekStats.totalWeeklyFreeMin) || '0м'}
          </div>
        </div>
        <div className="px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Занято (школа + уроки)</div>
          <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatDuration(weekStats.totalWeeklyBusyMin) || '0м'}
          </div>
        </div>
        <div className="px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Свободно/день (ср.)</div>
          <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatDuration(weekStats.avgDailyBaseFreeMin)}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Лимит дня</div>
            <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {formatDuration(dailyCapacityMinutes)}
            </div>
          </div>
          {dailyCapacityMinutes !== weekStats.suggestedDailyCap && (
            <button
              type="button"
              onClick={() => onSyncCapacity(weekStats.suggestedDailyCap)}
              title={`Обновить лимит до рекомендуемых ${formatDuration(weekStats.suggestedDailyCap)}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              <span className="font-mono tabular-nums">{formatDuration(weekStats.suggestedDailyCap)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Add Recurring Weekly Block Form */}
      {blockFormOpen && (
        <form
          onSubmit={handleBlockSubmit}
          className="animate-panel-enter space-y-4 rounded-xl border border-emerald-200 bg-white p-4 sm:p-5 dark:border-emerald-500/30 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Новое регулярное занятие (повторяется каждую неделю)
            </h3>
            <button
              type="button"
              onClick={() => setBlockFormOpen(false)}
              aria-label="Закрыть форму"
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              value={blockTitle}
              onChange={(e) => setBlockTitle(e.target.value)}
              placeholder="Название (например, Школа или Репетитор)"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <select
              value={blockKind}
              onChange={(e) => setBlockKind(e.target.value as WeeklyBlockKind)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {(Object.keys(KIND_LABELS) as WeeklyBlockKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k].label}
                </option>
              ))}
            </select>
            <select
              value={blockSubject}
              onChange={(e) => setBlockSubject(e.target.value as SubjectKey | '')}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">Без предмета</option>
              {SUBJECTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {WEEKDAYS_SHORT.map((wd, idx) => {
                const active = selectedDays.includes(idx);
                return (
                  <button
                    key={wd}
                    type="button"
                    onClick={() => toggleBlockDay(idx)}
                    className={`h-8 w-9 rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400'
                    }`}
                  >
                    {wd}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSelectedDays([0, 1, 2, 3, 4])}
                className="ml-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Пн–Пт
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                required
                value={blockStartTime}
                onChange={(e) => setBlockStartTime(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:[color-scheme:dark]"
              />
              <span className="text-xs text-slate-400">—</span>
              <input
                type="time"
                required
                value={blockEndTime}
                onChange={(e) => setBlockEndTime(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:[color-scheme:dark]"
              />
              {timeToMinutes(blockEndTime) < timeToMinutes(blockStartTime) && (
                <span className="font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {blockEndTime === '00:00' ? 'до 00:00' : `→ след. день (${blockEndTime})`}
                </span>
              )}
              <button
                type="submit"
                className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                Сохранить
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Smart Window Picker */}
      <section
        data-tour="calendar-smart"
        className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => setSmartOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Умный подбор окон под проблемные задания
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {smartPlan.suggestions.length > 0
                    ? `${smartPlan.suggestions.length} в окна на ${smartPlan.daysUsedCount} дн.`
                    : 'нет новых'}
                </span>
              </div>
              {!smartOpen && (
                <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {smartPlan.suggestions.length > 0
                    ? `Следующее: ${smartPlan.suggestions[0].dateLabel} ${smartPlan.suggestions[0].startTime} · ${smartPlan.suggestions[0].title}`
                    : 'Анализирует слабые задания КИМ из пробников и журнала ошибок'}
                </div>
              )}
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {smartOpen && (
              <div
                className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
                title="Режим распределения занятий по дням"
              >
                {(
                  [
                    { id: 'even', label: 'Равномерно' },
                    { id: 'compact', label: 'Плотнее' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSpreadModeChange(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      spreadMode === opt.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {smartPlan.suggestions.length > 1 && (
              <button
                type="button"
                onClick={applyAllSuggestions}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-all hover:bg-emerald-700 active:scale-[0.98] dark:bg-emerald-500 dark:text-slate-950"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Расставить все ({smartPlan.suggestions.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSmartOpen((v) => !v)}
              aria-label={smartOpen ? 'Свернуть умный подбор' : 'Развернуть умный подбор'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {smartOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {smartOpen && (
          <div className="animate-panel-enter border-t border-slate-100 p-4 pt-3 dark:border-slate-800">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {EXAM_SUBJECTS.map((sm) => {
                const subWeak = smartPlan.weakBySubject[sm.key];
                const isActiveFilter = smartSubjectFilter === sm.key;
                return (
                  <button
                    key={sm.key}
                    type="button"
                    onClick={() =>
                      setSmartSubjectFilter((cur) => (cur === sm.key ? '' : sm.key))
                    }
                    className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                      isActiveFilter
                        ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500/60 dark:bg-emerald-500/10'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: sm.color }}
                        />
                        <span className="truncate">{sm.label}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {subWeak.length}
                      </span>
                    </div>
                    <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {subWeak.length > 0 ? (
                        <span>
                          Проблемы:{' '}
                          <strong className="font-mono text-slate-700 dark:text-slate-200">
                            {subWeak
                              .slice(0, 4)
                              .map((w) => (w.taskNum ? `№${w.taskNum}` : 'ошибки'))
                              .join(', ')}
                          </strong>
                        </span>
                      ) : (
                        <span>Нет зафиксированных ошибок</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              {smartPlan.suggestions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {hasAnyWeakData
                    ? 'Все приоритетные ошибки уже поставлены в календарь или свободных окон на выбранный лимит дня больше нет.'
                    : 'Запишите подробный пробник в «Пробники ЕГЭ» или добавьте темы в «Повторение» — здесь появятся тренировки под свободные окна.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {smartPlan.suggestions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            {s.dateLabel} ({s.weekdayShort}) · {s.startTime}–{s.endTime}
                          </span>
                          <span
                            className="font-mono text-[11px] font-bold uppercase"
                            style={{ color: s.subjectColor }}
                          >
                            {s.subjectShort}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {s.title}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Окно {s.windowRange}</span>
                          <span>·</span>
                          <span>{s.durationMin} мин</span>
                          <span>·</span>
                          <span className="text-rose-600 dark:text-rose-400">{s.reason}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => applySuggestion(s)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{s.kind === 'overdue_lesson' ? 'Перенести в окно' : 'Поставить'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Main Calendar Canvas */}
      <section data-tour="calendar-board">
        {viewMode === 'month' ? (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              {WEEKDAYS_SHORT.map((w) => (
                <div key={w} className="py-2.5">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
              {monthCells.map((c) => {
                const isToday = c.iso === today;
                return (
                  <div
                    key={c.iso}
                    onDragOver={(e) => {
                      if (c.other) return;
                      e.preventDefault();
                      setDropDay(c.iso);
                    }}
                    onDragLeave={() => {
                      if (dropDay === c.iso) setDropDay(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const activeId = dragId || e.dataTransfer?.getData('text/plain') || '';
                      if (!c.other && activeId) {
                        onMoveLessonToDate(activeId, c.iso);
                      }
                      setDragId(null);
                      setDropDay(null);
                    }}
                    onClick={() => {
                      if (!c.other) {
                        setCursorDate(new Date(c.iso + 'T00:00:00'));
                        setViewMode('day');
                      }
                    }}
                    className={`group flex min-h-[76px] min-w-0 flex-col justify-between overflow-hidden p-1 transition-colors sm:min-h-[118px] sm:p-2 ${
                      c.other
                        ? 'bg-slate-50/50 text-slate-400 dark:bg-slate-950/50 dark:text-slate-600'
                        : isToday
                          ? 'cursor-pointer bg-emerald-50/45 dark:bg-emerald-500/10'
                          : dropDay === c.iso
                            ? 'cursor-pointer bg-emerald-50 dark:bg-emerald-500/15'
                            : 'cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div>
                      <div className="mb-1 flex items-center justify-between sm:mb-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!c.other) onOpenDayInPlanner(c.iso);
                          }}
                          title="Открыть день в планере"
                          className={`font-mono text-xs tabular-nums ${
                            isToday
                              ? 'flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 font-bold text-white dark:bg-emerald-500 dark:text-slate-950'
                              : 'font-semibold hover:text-emerald-600 dark:hover:text-emerald-400'
                          }`}
                        >
                          {c.day}
                        </button>
                        {!c.other && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNewLesson(c.iso);
                            }}
                            aria-label="Добавить урок на этот день"
                            className="rounded p-0.5 text-slate-400 opacity-75 transition-opacity hover:bg-slate-200 hover:text-slate-700 sm:opacity-0 sm:group-hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        {c.items.slice(0, 3).map((item) => {
                          const l = item.lesson;
                          const subj = l.subjects[0] ? getSubjectInfo(l.subjects[0]) : null;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              draggable={!item.isContinuation}
                              title={
                                item.isContinuation
                                  ? `Продолжение со вчера: ${l.title}`
                                  : l.title
                              }
                              onDragStart={(e) => {
                                if (!item.isContinuation) {
                                  e.dataTransfer?.setData('text/plain', l.id);
                                  setDragId(l.id);
                                }
                              }}
                              onDragEnd={() => {
                                setDragId(null);
                                setDropDay(null);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenLessonDetail(l);
                              }}
                              className={`flex w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-md border bg-white px-1.5 py-1 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-50/70 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800/50 ${
                                item.isContinuation
                                  ? 'border-dashed border-emerald-400/70 dark:border-emerald-500/40'
                                  : 'border-slate-200 dark:border-slate-800'
                              } ${
                                l.status === 'done' ? 'opacity-50 line-through' : ''
                              }`}
                            >
                              {item.timeBadge && (
                                <span className="shrink-0 font-mono text-[9px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {item.timeBadge}
                                </span>
                              )}
                              {subj && (
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: subj.color }}
                                />
                              )}
                              <span className="min-w-0 flex-1 truncate">{l.title}</span>
                            </button>
                          );
                        })}
                        {c.items.length > 3 && (
                          <div className="px-1 font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            ещё {c.items.length - 3}
                          </div>
                        )}
                      </div>
                    </div>

                    {!c.other && (
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                        {c.blocksCount > 0 ? (
                          <span className="truncate font-mono tabular-nums">
                            занят.: {c.blocksCount}
                          </span>
                        ) : (
                          <span />
                        )}
                        {c.freeMin > 0 && (
                          <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatDuration(c.freeMin)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Google-Calendar 24-Hour Time Grid (00:00 – 23:59) */
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div ref={gridScrollRef} className="max-h-[70dvh] overflow-x-auto overflow-y-auto sm:max-h-[680px]">
              <div className={viewMode === 'week' ? 'min-w-[620px] sm:min-w-[820px]' : 'min-w-0'}>
                {/* Sticky Opaque Day Headers + Untimed Tray (z-30, never overlapped by scrolled grid) */}
                <div className="sticky top-0 z-30 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <div
                    className={`grid ${
                      viewMode === 'week'
                        ? 'grid-cols-[46px_repeat(7,minmax(0,1fr))] sm:grid-cols-[56px_repeat(7,minmax(0,1fr))]'
                        : 'grid-cols-[46px_minmax(0,1fr)] sm:grid-cols-[56px_minmax(0,1fr)]'
                    }`}
                  >
                    <div className="flex flex-col items-center justify-center border-r border-slate-200 px-1 py-2 font-mono text-[10px] text-slate-400 dark:border-slate-800">
                      <span>МСК</span>
                    </div>

                    {visibleDays.map((day) => {
                      const isToday = day.iso === today;
                      const freeTotal = day.freeWindows.reduce((a, w) => a + w.durationMin, 0);
                      return (
                        <div
                          key={day.iso}
                          className={`group relative flex flex-col items-center justify-center border-r border-slate-200 px-2 py-2.5 last:border-r-0 dark:border-slate-800 ${
                            isToday ? 'bg-emerald-50/60 dark:bg-emerald-950/35' : ''
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[11px] font-semibold uppercase ${
                                isToday ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                              }`}
                            >
                              {day.weekday}
                            </span>
                            {freeTotal > 0 && (
                              <span className="font-mono text-[10px] tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatDuration(freeTotal)}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (viewMode === 'week') {
                                  setCursorDate(new Date(day.iso + 'T00:00:00'));
                                  setViewMode('day');
                                } else {
                                  onOpenDayInPlanner(day.iso);
                                }
                              }}
                              title={
                                viewMode === 'week'
                                  ? 'Открыть день крупно'
                                  : 'Открыть этот день в планере'
                              }
                              className={`flex h-8 w-8 items-center justify-center rounded-full font-mono text-sm font-bold tabular-nums transition-colors ${
                                isToday
                                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                                  : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {day.dayNum}
                            </button>

                            {viewMode === 'day' && (
                              <button
                                type="button"
                                onClick={() => onOpenDayInPlanner(day.iso)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>В планер</span>
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenNewLesson(day.iso)}
                            aria-label={`Добавить урок на ${day.dayNum}`}
                            className="absolute top-2 right-1.5 rounded p-1 text-slate-400 opacity-75 transition-opacity hover:bg-slate-100 hover:text-slate-700 sm:right-2 sm:opacity-0 sm:group-hover:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* All-Day / Untimed Lessons Tray */}
                  {showAllDayRow && (
                    <div
                      className={`grid border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 ${
                        viewMode === 'week'
                          ? 'grid-cols-[46px_repeat(7,minmax(0,1fr))] sm:grid-cols-[56px_repeat(7,minmax(0,1fr))]'
                          : 'grid-cols-[46px_minmax(0,1fr)] sm:grid-cols-[56px_minmax(0,1fr)]'
                      }`}
                    >
                      <div className="flex items-center justify-center border-r border-slate-200 px-1 py-1.5 text-center text-[9px] font-medium leading-tight text-slate-400 dark:border-slate-800">
                        Без врем.
                      </div>
                      {visibleDays.map((day) => {
                        const isAllDayDrop = dropDay === `all_${day.iso}`;
                        return (
                          <div
                            key={`all_${day.iso}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDropDay(`all_${day.iso}`);
                              setDropSlot(null);
                            }}
                            onDragLeave={() => {
                              if (dropDay === `all_${day.iso}`) setDropDay(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const activeId = dragId || e.dataTransfer?.getData('text/plain') || '';
                              if (activeId) {
                                onMoveLessonToDate(activeId, day.iso, undefined, null);
                              }
                              setDragId(null);
                              setDropDay(null);
                              setDropSlot(null);
                            }}
                            className={`min-h-[30px] space-y-1 border-r border-slate-200 p-1 last:border-r-0 transition-colors dark:border-slate-800 ${
                              isAllDayDrop ? 'bg-emerald-50 dark:bg-emerald-500/15' : ''
                            }`}
                          >
                            {day.untimed.map((l) => {
                              const subj = l.subjects[0] ? getSubjectInfo(l.subjects[0]) : null;
                              const isDone = l.status === 'done';
                              return (
                                <div
                                  key={l.id}
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer?.setData('text/plain', l.id);
                                    setDragId(l.id);
                                  }}
                                  onDragEnd={() => {
                                    setDragId(null);
                                    setDropDay(null);
                                    setDropSlot(null);
                                  }}
                                  className={`group flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors ${
                                    isDone
                                      ? 'border-slate-200 bg-slate-100 opacity-55 dark:border-slate-800 dark:bg-slate-900'
                                      : 'border-emerald-200 bg-white dark:border-emerald-500/30 dark:bg-slate-900'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onToggleLesson(l.id)}
                                    aria-label={isDone ? 'Вернуть в план' : 'Выполнено'}
                                    className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-xs border ${
                                      isDone
                                        ? 'border-emerald-500 bg-emerald-500 text-white'
                                        : 'border-slate-300 dark:border-slate-600'
                                    }`}
                                  >
                                    {isDone && <Check className="h-2 w-2 stroke-[3]" />}
                                  </button>
                                  {subj && (
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: subj.color }}
                                    />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onOpenLessonDetail(l)}
                                    className={`min-w-0 flex-1 truncate text-left font-medium text-slate-800 dark:text-slate-100 ${
                                      isDone ? 'line-through' : ''
                                    }`}
                                  >
                                    {l.title}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Isolated Hourly Grid Body (00:00 – 00:00 след. дня, z-0 prevents bleeding over sticky header) */}
                <div
                  ref={gridBodyRef}
                  className={`relative isolate z-0 grid select-none ${
                    viewMode === 'week'
                      ? 'grid-cols-[46px_repeat(7,minmax(0,1fr))] sm:grid-cols-[56px_repeat(7,minmax(0,1fr))]'
                      : 'grid-cols-[46px_minmax(0,1fr)] sm:grid-cols-[56px_minmax(0,1fr)]'
                  }`}
                  style={{ height: GRID_HEIGHT }}
                >
                  {/* Left Time Gutter */}
                  <div className="relative border-r border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-950/30">
                    {HOUR_MARKS.map((h) => {
                      const top = h * HOUR_HEIGHT;
                      return (
                        <div
                          key={h}
                          style={{ top: h === 0 ? 3 : top }}
                          className={`absolute right-1.5 font-mono text-[10px] font-medium tabular-nums text-slate-400 sm:right-2 ${
                            h === 0 ? '' : '-translate-y-1/2'
                          }`}
                        >
                          {String(h).padStart(2, '0')}:00
                        </div>
                      );
                    })}
                    <div
                      title="00:00 следующего дня"
                      className="absolute right-1.5 bottom-1 font-mono text-[9px] font-medium tabular-nums text-slate-400/80 sm:right-2"
                    >
                      00:00
                    </div>
                  </div>

                  {/* Day Columns */}
                  {visibleDays.map((day) => {
                    const isToday = day.iso === today;
                    const activeDrop = dropSlot?.iso === day.iso ? dropSlot : null;
                    const activeCreate = creatingRange?.iso === day.iso ? creatingRange : null;

                    return (
                      <div
                        key={day.iso}
                        onPointerDown={(e) => startDragCreateSlot(e, day.iso)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          const gridRect = gridBodyRef.current?.getBoundingClientRect();
                          if (!gridRect) return;
                          const snapped = Math.max(
                            CAL_START_MIN,
                            Math.min(
                              CAL_END_MIN - 30,
                              snapMinutesFromClientY(e.clientY, gridRect.top, 30)
                            )
                          );
                          setDropDay(null);
                          setDropSlot((prev) =>
                            prev && prev.iso === day.iso && prev.startMin === snapped
                              ? prev
                              : { iso: day.iso, startMin: snapped }
                          );
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            if (dropSlot?.iso === day.iso) setDropSlot(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const activeId = dragId || e.dataTransfer?.getData('text/plain') || '';
                          if (activeId) {
                            const gridRect = gridBodyRef.current?.getBoundingClientRect();
                            if (gridRect) {
                              const snapped = Math.max(
                                CAL_START_MIN,
                                Math.min(
                                  CAL_END_MIN - 30,
                                  snapMinutesFromClientY(e.clientY, gridRect.top, 30)
                                )
                              );
                              onMoveLessonToDate(
                                activeId,
                                day.iso,
                                undefined,
                                minutesToHHMM(snapped)
                              );
                            }
                          }
                          setDragId(null);
                          setDropDay(null);
                          setDropSlot(null);
                        }}
                        className={`relative cursor-pointer border-r border-slate-200 last:border-r-0 dark:border-slate-800 ${
                          isToday ? 'bg-emerald-50/15 dark:bg-emerald-500/[0.02]' : ''
                        }`}
                      >
                        {/* Horizontal Hour & Half-Hour Hairlines */}
                        {HOUR_MARKS.map((h) => {
                          const top = h * HOUR_HEIGHT;
                          return (
                            <div
                              key={h}
                              style={{ top }}
                              className={`pointer-events-none absolute right-0 left-0 ${
                                h === 0
                                  ? ''
                                  : 'border-t border-slate-100 dark:border-slate-800/80'
                              }`}
                            >
                              <div
                                style={{ top: HOUR_HEIGHT / 2 }}
                                className="absolute right-0 left-0 border-t border-dotted border-slate-100/80 dark:border-slate-800/40"
                              />
                            </div>
                          );
                        })}

                        {/* Subtle night shading (00:00–07:00) for Google-Calendar orientation */}
                        <div
                          style={{ top: 0, height: 7 * HOUR_HEIGHT }}
                          className="pointer-events-none absolute right-0 left-0 bg-slate-100/35 dark:bg-slate-950/35"
                        />

                        {/* Optional Free Windows Layer */}
                        {showWindows &&
                          day.freeWindows.map((w, idx) => {
                            const top = (w.startMin / 60) * HOUR_HEIGHT;
                            const height = Math.max(
                              20,
                              ((w.endMin - w.startMin) / 60) * HOUR_HEIGHT - 2
                            );
                            return (
                              <button
                                key={`win_${idx}`}
                                type="button"
                                data-cal-event
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (Date.now() < suppressClickUntilRef.current) return;
                                  onOpenNewLesson(day.iso, minutesToHHMM(w.startMin));
                                }}
                                style={{ top: top + 1, height }}
                                title={`Свободное окно ${minutesToHHMM(w.startMin)}–${formatWindowEndHHMM(w.endMin)} · нажмите, чтобы поставить урок`}
                                className="absolute right-1 left-1 z-0 flex flex-col justify-between overflow-hidden rounded-lg border border-dashed border-emerald-400/45 bg-emerald-500/[0.04] px-2 py-1 text-left transition-colors hover:border-emerald-500/70 hover:bg-emerald-500/[0.09] dark:border-emerald-500/30 dark:bg-emerald-500/[0.04] dark:hover:bg-emerald-500/[0.1]"
                              >
                                <span className="flex items-center justify-between gap-1 font-mono text-[10px] font-medium tabular-nums text-emerald-700/80 dark:text-emerald-300/80">
                                  <span className="truncate">
                                    Окно {minutesToHHMM(w.startMin)}–{formatWindowEndHHMM(w.endMin)}
                                  </span>
                                  <span className="shrink-0 font-semibold">
                                    {formatDuration(w.durationMin)}
                                  </span>
                                </span>
                              </button>
                            );
                          })}

                        {/* Drag-to-Create Range Preview */}
                        {activeCreate && (
                          <div
                            style={{
                              top: (activeCreate.startMin / 60) * HOUR_HEIGHT,
                              height: Math.max(
                                18,
                                ((activeCreate.endMin - activeCreate.startMin) / 60) * HOUR_HEIGHT
                              ),
                            }}
                            className="pointer-events-none absolute right-1 left-1 z-20 flex flex-col justify-between rounded-lg border border-emerald-500 bg-emerald-500/20 px-2 py-1 font-mono text-[11px] font-bold tabular-nums text-emerald-800 dark:text-emerald-200"
                          >
                            <span>
                              {minutesToHHMM(activeCreate.startMin)}–
                              {formatClockEnd(activeCreate.endMin)}
                            </span>
                            <span className="text-[10px] font-semibold">
                              {formatDuration(activeCreate.endMin - activeCreate.startMin)}
                            </span>
                          </div>
                        )}

                        {/* Drag-and-Drop Slot Preview */}
                        {activeDrop && (
                          <div
                            style={{
                              top: (activeDrop.startMin / 60) * HOUR_HEIGHT,
                              height: (45 / 60) * HOUR_HEIGHT,
                            }}
                            className="pointer-events-none absolute right-1 left-1 z-20 flex items-center rounded-lg border-2 border-dashed border-emerald-500 bg-emerald-500/15 px-2 font-mono text-[11px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300"
                          >
                            {minutesToHHMM(activeDrop.startMin)}
                          </div>
                        )}

                        {/* Timed Events (Recurring Weekly Blocks + Scheduled Lessons) */}
                        {day.timed.map((ev) => {
                          const isBeingResized = Boolean(resizing && resizing.evId === ev.id);
                          const effectiveEndMin = isBeingResized && resizing ? resizing.endMin : ev.endMin;
                          const top = (ev.startMin / 60) * HOUR_HEIGHT;
                          const height = Math.max(
                            22,
                            ((effectiveEndMin - ev.startMin) / 60) * HOUR_HEIGHT - 2
                          );
                          const leftPct = (ev.col / ev.cols) * 100;
                          const widthPct = (1 / ev.cols) * 100;
                          const compact = height < 42;
                          const durMin = effectiveEndMin - ev.startMin;
                          const timeRangeStr = `${ev.isContinuation ? '↪ ' : ''}${minutesToHHMM(ev.startMin)}–${formatClockEnd(effectiveEndMin)}${ev.continuesToNextDay && !isBeingResized ? ' →' : ''}`;
                          const seamClass = `${ev.isContinuation ? 'rounded-t-none border-t-dashed' : ''} ${
                            ev.continuesToNextDay ? 'rounded-b-none border-b-dashed' : ''
                          }`;

                          if (ev.kind === 'block' && ev.block) {
                            const b = ev.block;
                            const subj = getSubjectInfo(b.subject);
                            const dotColor = subj ? subj.color : KIND_LABELS[b.kind].dot;
                            return (
                              <div
                                key={ev.id}
                                data-cal-event
                                style={{
                                  top: top + 1,
                                  height,
                                  left: `calc(${leftPct}% + 3px)`,
                                  width: `calc(${widthPct}% - 6px)`,
                                }}
                                onClick={(e) => e.stopPropagation()}
                                title={
                                  ev.isContinuation
                                    ? `Продолжение со вчера (${b.startTime}–${b.endTime}) · ${b.title}`
                                    : ev.continuesToNextDay
                                      ? `${b.startTime}–${b.endTime} (переход за 00:00) · ${b.title}`
                                      : `${b.startTime}–${b.endTime} · ${b.title}`
                                }
                                className={`group/ev absolute z-10 flex flex-col overflow-hidden rounded-lg border px-2 py-1 text-left transition-colors ${seamClass} ${
                                  isBeingResized
                                    ? 'border-emerald-500 bg-slate-100 ring-1 ring-emerald-500/40 dark:bg-slate-800'
                                    : 'border-slate-200/90 bg-slate-100/95 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/95 dark:hover:border-slate-600'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <div className="flex min-w-0 items-center gap-1">
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: dotColor }}
                                    />
                                    <span className="truncate font-mono text-[10px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                      {timeRangeStr}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onRemoveBlock(b.id)}
                                    aria-label="Удалить регулярное занятие"
                                    className="rounded p-0.5 text-slate-400 opacity-75 transition-opacity hover:text-rose-600 sm:opacity-0 sm:group-hover/ev:opacity-100 dark:hover:text-rose-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                                <div className="mt-0.5 truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                                  {b.title}
                                </div>
                                {!compact && (
                                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                    {isBeingResized
                                      ? formatDuration(durMin)
                                      : ev.continuesToNextDay
                                        ? `до ${b.endTime} след. дня`
                                        : ev.isContinuation
                                          ? `продолж. (с ${b.startTime})`
                                          : subj
                                            ? subj.label
                                            : KIND_LABELS[b.kind].label}
                                  </div>
                                )}

                                {/* Bottom Edge Resize Handle */}
                                {(!ev.continuesToNextDay || ev.isContinuation) && (
                                  <div
                                    onPointerDown={(e) =>
                                      startResizeEvent(
                                        e,
                                        ev.id,
                                        'block',
                                        b.id,
                                        ev.startMin,
                                        effectiveEndMin
                                      )
                                    }
                                    title="Потяните вниз или вверх, чтобы изменить длительность"
                                    className="absolute right-0 bottom-0 left-0 flex h-2.5 cursor-ns-resize items-center justify-center"
                                  >
                                    <span className="h-0.5 w-6 rounded-full bg-slate-400/60 opacity-70 transition-opacity sm:opacity-0 sm:group-hover/ev:opacity-100" />
                                  </div>
                                )}
                              </div>
                            );
                          }

                          if (ev.kind === 'lesson' && ev.lesson) {
                            const l = ev.lesson;
                            const subj = l.subjects[0] ? getSubjectInfo(l.subjects[0]) : null;
                            const color = subj ? subj.color : '#10b981';
                            const isDone = l.status === 'done';
                            return (
                              <div
                                key={ev.id}
                                data-cal-event
                                draggable={!resizing && !ev.isContinuation}
                                onDragStart={(e) => {
                                  if (resizing || ev.isContinuation) {
                                    e.preventDefault();
                                    return;
                                  }
                                  e.stopPropagation();
                                  e.dataTransfer?.setData('text/plain', l.id);
                                  setDragId(l.id);
                                }}
                                onDragEnd={() => {
                                  setDragId(null);
                                  setDropDay(null);
                                  setDropSlot(null);
                                }}
                                style={{
                                  top: top + 1,
                                  height,
                                  left: `calc(${leftPct}% + 3px)`,
                                  width: `calc(${widthPct}% - 6px)`,
                                  backgroundColor: isDone ? undefined : `${color}16`,
                                  borderColor: isBeingResized
                                    ? '#10b981'
                                    : isDone
                                      ? undefined
                                      : `${color}50`,
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (Date.now() < suppressClickUntilRef.current) return;
                                  onOpenLessonDetail(l);
                                }}
                                title={
                                  ev.isContinuation
                                    ? `Продолжение с ${l.startTime} (до ${ev.fullEndTimeLabel}) · ${l.title}`
                                    : ev.continuesToNextDay
                                      ? `${l.startTime}–${ev.fullEndTimeLabel} (+след. день) · ${l.title}`
                                      : `${minutesToHHMM(ev.startMin)}–${formatClockEnd(effectiveEndMin)} · ${l.title}`
                                }
                                className={`group/ev absolute z-10 flex flex-col overflow-hidden rounded-lg border px-2 py-1 text-left transition-colors ${seamClass} ${
                                  ev.isContinuation ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                                } ${
                                  isBeingResized ? 'ring-1 ring-emerald-500/50' : ''
                                } ${
                                  isDone
                                    ? 'border-slate-200 bg-slate-100/80 opacity-55 dark:border-slate-800 dark:bg-slate-900'
                                    : 'bg-white/95 hover:brightness-[0.98] dark:bg-slate-900/95 dark:hover:brightness-110'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <div className="flex min-w-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleLesson(l.id);
                                      }}
                                      aria-label={isDone ? 'Вернуть в план' : 'Выполнено'}
                                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-xs border transition-colors ${
                                        isDone
                                          ? 'border-emerald-500 bg-emerald-500 text-white'
                                          : 'border-slate-300 bg-white hover:border-emerald-500 dark:border-slate-600 dark:bg-slate-900'
                                      }`}
                                    >
                                      {isDone && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                                    </button>
                                    <span className="truncate font-mono text-[10px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                                      {timeRangeStr}
                                    </span>
                                    {subj && !isBeingResized && (
                                      <span
                                        className="hidden shrink-0 font-mono text-[9px] font-bold uppercase sm:inline"
                                        style={{ color: subj.color }}
                                      >
                                        {subj.short}
                                      </span>
                                    )}
                                    {isBeingResized && (
                                      <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                                        {formatDuration((ev.carriedOffsetMin || 0) + durMin)}
                                      </span>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveLesson(l.id);
                                    }}
                                    aria-label="Удалить урок"
                                    className="rounded p-0.5 text-slate-400 opacity-75 transition-opacity hover:text-rose-600 sm:opacity-0 sm:group-hover/ev:opacity-100 dark:hover:text-rose-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>

                                <div
                                  className={`mt-0.5 min-w-0 truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100 ${
                                    isDone ? 'line-through' : ''
                                  }`}
                                >
                                  {l.title}
                                </div>

                                {!compact && (ev.continuesToNextDay || ev.isContinuation) && (
                                  <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                    {ev.continuesToNextDay
                                      ? `до ${ev.fullEndTimeLabel} след. дня`
                                      : `продолж. (с ${l.startTime})`}
                                  </div>
                                )}

                                {/* Bottom Edge Resize Handle */}
                                <div
                                  onPointerDown={(e) =>
                                    startResizeEvent(
                                      e,
                                      ev.id,
                                      'lesson',
                                      l.id,
                                      ev.startMin,
                                      effectiveEndMin,
                                      ev.carriedOffsetMin || 0
                                    )
                                  }
                                  title="Потяните вниз или вверх, чтобы изменить длительность"
                                  className="absolute right-0 bottom-0 left-0 flex h-2.5 cursor-ns-resize items-center justify-center"
                                >
                                  <span className="h-0.5 w-6 rounded-full bg-slate-400/70 opacity-70 transition-opacity sm:opacity-0 sm:group-hover/ev:opacity-100" />
                                </div>
                              </div>
                            );
                          }

                          return null;
                        })}

                        {/* Live Current Time Indicator on Today */}
                        {isToday && showNowLine && (
                          <div
                            style={{ top: nowLineTop }}
                            className="pointer-events-none absolute right-0 left-0 z-20 flex items-center"
                          >
                            <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                            <span className="h-[1.5px] flex-1 bg-rose-500" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
