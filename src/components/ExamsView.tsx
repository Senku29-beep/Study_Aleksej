import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXAM_DURATION_MINUTES,
  EXAM_SCHEMA,
  EXAM_SUBJECTS,
  EXAM_TASK_SPECS,
  primaryToSecondary,
  recommendedTaskMinutes,
  weightsTotal,
} from '../constants/planner';
import type { ExamAttempt, ExamsData, ExamSubjectKey, MistakeItem } from '../types/planner';
import {
  formatDate,
  formatDateLong,
  generateExamsCsv,
  generateId,
  playSound,
  todayISO,
} from '../utils/helpers';

interface ExamsViewProps {
  exams: ExamsData;
  mistakes?: MistakeItem[];
  soundEnabled?: boolean;
  onSaveAttempt: (subject: ExamSubjectKey, attempt: ExamAttempt, isEdit: boolean) => void;
  onDeleteAttempt: (subject: ExamSubjectKey, id: string) => void;
  onSetGoal: (subject: ExamSubjectKey, goal: number) => void;
  onAddMistake?: (data: Omit<MistakeItem, 'id' | 'reviewsCount' | 'mastered' | 'createdAt'>) => void;
  onScheduleWeakTask?: (
    subject: ExamSubjectKey,
    taskNum: number,
    specTitle: string,
    lostPoints: number
  ) => void;
  onShowToast?: (msg: string, opts?: { type?: 'info' | 'success' | 'warning' | 'error' }) => void;
}

const EXAM_TIMER_STORAGE_KEY = 'ege_exam_timer_v1';

interface StoredExamTimerState {
  activeTaskBySub: Record<ExamSubjectKey, number>;
  secondsBySub: Record<ExamSubjectKey, number[]>;
}

function loadStoredExamTimer(): StoredExamTimerState {
  const fallback: StoredExamTimerState = {
    activeTaskBySub: { russian: 0, math: 0, physics: 0, informatics: 0 },
    secondsBySub: {
      russian: EXAM_SCHEMA.russian.taskWeights.map(() => 0),
      math: EXAM_SCHEMA.math.taskWeights.map(() => 0),
      physics: EXAM_SCHEMA.physics.taskWeights.map(() => 0),
      informatics: EXAM_SCHEMA.informatics.taskWeights.map(() => 0),
    },
  };
  try {
    const raw = localStorage.getItem(EXAM_TIMER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredExamTimerState>;
    (['russian', 'math', 'physics', 'informatics'] as ExamSubjectKey[]).forEach((k) => {
      const len = EXAM_SCHEMA[k].taskWeights.length;
      if (parsed.activeTaskBySub && typeof parsed.activeTaskBySub[k] === 'number') {
        fallback.activeTaskBySub[k] = Math.min(len - 1, Math.max(0, parsed.activeTaskBySub[k]!));
      }
      if (parsed.secondsBySub && Array.isArray(parsed.secondsBySub[k]) && parsed.secondsBySub[k]!.length === len) {
        fallback.secondsBySub[k] = parsed.secondsBySub[k]!.map((n) => Math.max(0, Number(n) || 0));
      }
    });
    return fallback;
  } catch {
    return fallback;
  }
}

interface ExamPartMeta {
  title: string;
  shortTitle: string;
  start: number;
  end: number;
}

const EXAM_PARTS: Record<ExamSubjectKey, ExamPartMeta[]> = {
  russian: [
    { title: 'Часть 1 · Тестовые задания (№1–26)', shortTitle: 'Ч1', start: 0, end: 26 },
    { title: 'Часть 2 · Сочинение (№27)', shortTitle: 'Ч2', start: 26, end: 27 },
  ],
  math: [
    { title: 'Часть 1 · Краткий ответ (№1–12)', shortTitle: 'Ч1', start: 0, end: 12 },
    { title: 'Часть 2 · Развёрнутый ответ (№13–19)', shortTitle: 'Ч2', start: 12, end: 19 },
  ],
  physics: [
    { title: 'Часть 1 · Краткий ответ (№1–20)', shortTitle: 'Ч1', start: 0, end: 20 },
    { title: 'Часть 2 · Развёрнутый ответ (№21–26)', shortTitle: 'Ч2', start: 20, end: 26 },
  ],
  informatics: [
    { title: 'Задания №1–25 (1 балл)', shortTitle: 'Ч1', start: 0, end: 25 },
    { title: 'Задания №26–27 (2 балла)', shortTitle: 'Ч2', start: 25, end: 27 },
  ],
};

function partTotals(scores: number[], weights: number[], part: ExamPartMeta) {
  let got = 0;
  let max = 0;
  for (let i = part.start; i < part.end; i++) {
    got += scores[i] ?? 0;
    max += weights[i] ?? 0;
  }
  return { got, max };
}

function formatClockSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ExamsView({
  exams,
  mistakes = [],
  soundEnabled = true,
  onSaveAttempt,
  onDeleteAttempt,
  onSetGoal,
  onAddMistake,
  onScheduleWeakTask,
  onShowToast,
}: ExamsViewProps) {
  const [subject, setSubject] = useState<ExamSubjectKey>('russian');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(todayISO());
  const [formMode, setFormMode] = useState<'result' | 'planned'>('result');
  const [entryMode, setEntryMode] = useState<'tasks' | 'total'>('tasks');
  const [taskEntryTab, setTaskEntryTab] = useState<'scores' | 'timing'>('scores');
  const [formScores, setFormScores] = useState<number[]>([]);
  const [formTaskMinutes, setFormTaskMinutes] = useState<number[]>([]);
  const [formManualPrimary, setFormManualPrimary] = useState<number>(0);
  const [formTotalMinutes, setFormTotalMinutes] = useState<number>(0);
  const [formNote, setFormNote] = useState('');

  const [chartMetric, setChartMetric] = useState<'secondary' | 'primary'>('secondary');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);
  const [tasksViewMode, setTasksViewMode] = useState<'weak' | 'all' | 'overview' | 'timing'>('weak');
  const [selectedTaskIdx, setSelectedTaskIdx] = useState<number | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('90');
  const [miniCalDate, setMiniCalDate] = useState(() => new Date());
  const [activeSpecIdx, setActiveSpecIdx] = useState<number | null>(null);

  // Live «Таймер-экзамен КИМ» state (persisted per subject in localStorage)
  const initialTimer = useMemo(() => loadStoredExamTimer(), []);
  const [kimOpen, setKimOpen] = useState(false);
  const [examFullscreen, setExamFullscreen] = useState(false);
  const [kimRunning, setKimRunning] = useState(false);
  const [kimActiveTaskBySub, setKimActiveTaskBySub] = useState<Record<ExamSubjectKey, number>>(
    initialTimer.activeTaskBySub
  );
  const [kimSecondsBySub, setKimSecondsBySub] = useState<Record<ExamSubjectKey, number[]>>(
    initialTimer.secondsBySub
  );
  const kimLastTickRef = useRef<number | null>(null);
  const alertedMilestonesRef = useRef<Set<string>>(new Set());

  const subjectMeta = EXAM_SUBJECTS.find((s) => s.key === subject)!;
  const schema = EXAM_SCHEMA[subject];
  const taskSpecs = EXAM_TASK_SPECS[subject];
  const parts = EXAM_PARTS[subject];
  const maxPrimary = weightsTotal(subject);
  const examBudgetMinutes = EXAM_DURATION_MINUTES[subject];

  const kimTaskSeconds = kimSecondsBySub[subject] || schema.taskWeights.map(() => 0);
  const kimActiveIdx = Math.min(
    schema.taskWeights.length - 1,
    Math.max(0, kimActiveTaskBySub[subject] ?? 0)
  );
  const kimTotalSeconds = useMemo(
    () => kimTaskSeconds.reduce((s, v) => s + v, 0),
    [kimTaskSeconds]
  );

  // Lock body scroll & close fullscreen exam screen on Escape
  useEffect(() => {
    if (!examFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExamFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [examFullscreen]);

  // Persist exam timer seconds & active task
  useEffect(() => {
    try {
      localStorage.setItem(
        EXAM_TIMER_STORAGE_KEY,
        JSON.stringify({ activeTaskBySub: kimActiveTaskBySub, secondsBySub: kimSecondsBySub })
      );
    } catch {
      // ignore storage errors
    }
  }, [kimActiveTaskBySub, kimSecondsBySub]);

  // Sound cues at 30 min left, 5 min left, and finish
  useEffect(() => {
    if (!kimRunning) return;
    const budgetSec = examBudgetMinutes * 60;
    const rem = budgetSec - kimTotalSeconds;
    const checkMilestone = (key: string, trigger: boolean, tone: 'tick' | 'success') => {
      const fullKey = `${subject}:${key}`;
      if (trigger && !alertedMilestonesRef.current.has(fullKey)) {
        alertedMilestonesRef.current.add(fullKey);
        playSound(tone, soundEnabled);
      }
    };
    checkMilestone('30m', rem <= 30 * 60 && rem > 29 * 60, 'tick');
    checkMilestone('5m', rem <= 5 * 60 && rem > 4 * 60, 'tick');
    checkMilestone('0m', rem <= 0, 'success');
  }, [kimRunning, kimTotalSeconds, examBudgetMinutes, subject, soundEnabled]);

  useEffect(() => {
    if (!kimRunning) {
      kimLastTickRef.current = null;
      return;
    }
    kimLastTickRef.current = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const prev = kimLastTickRef.current ?? now;
      const elapsedSec = Math.floor((now - prev) / 1000);
      if (elapsedSec > 0) {
        kimLastTickRef.current = prev + elapsedSec * 1000;
        setKimSecondsBySub((curr) => {
          const arr = (curr[subject] || schema.taskWeights.map(() => 0)).slice();
          arr[kimActiveIdx] = (arr[kimActiveIdx] || 0) + elapsedSec;
          return { ...curr, [subject]: arr };
        });
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [kimRunning, subject, kimActiveIdx, schema.taskWeights]);

  const subjectData = exams[subject] || { attempts: [], goal: null };
  const allAttempts = subjectData.attempts || [];
  const completed = useMemo(
    () => allAttempts.filter((a) => !a.planned).sort((a, b) => a.date.localeCompare(b.date)),
    [allAttempts]
  );
  const planned = useMemo(
    () => allAttempts.filter((a) => a.planned).sort((a, b) => a.date.localeCompare(b.date)),
    [allAttempts]
  );
  const listItems = useMemo(
    () =>
      [...planned, ...completed].sort((a, b) => {
        if (a.planned !== b.planned) return a.planned ? -1 : 1;
        return b.date.localeCompare(a.date);
      }),
    [planned, completed]
  );

  const latest = completed[completed.length - 1] || null;
  const firstAttempt = completed[0] || null;
  const bestAttempt = useMemo(() => {
    if (!completed.length) return null;
    return completed.reduce((best, cur) =>
      cur.secondary > best.secondary ||
      (cur.secondary === best.secondary && cur.primary > best.primary)
        ? cur
        : best
    );
  }, [completed]);
  const avgScore = completed.length
    ? Math.round(completed.reduce((s, a) => s + a.secondary, 0) / completed.length)
    : null;
  const totalGrowth =
    completed.length >= 2 && firstAttempt && latest
      ? (chartMetric === 'secondary'
          ? latest.secondary - firstAttempt.secondary
          : latest.primary - firstAttempt.primary)
      : null;
  const goal = subjectData.goal;

  // Task-by-task accuracy stats across №1–N (always built so Matrix №1–N works even before detailed mocks)
  const taskStats = useMemo(() => {
    const detailed = completed.filter(
      (a) => a.taskScores && a.taskScores.length === schema.taskWeights.length
    );
    const activeMistakes = mistakes.filter((m) => !m.mastered && m.subject === subject);

    return schema.taskWeights.map((max, idx) => {
      const taskNum = idx + 1;
      let earnedSum = 0;
      let fullCount = 0;
      let missCount = 0;
      const recentResults: ('full' | 'partial' | 'zero')[] = [];

      detailed.forEach((a) => {
        const val = a.taskScores[idx] ?? 0;
        earnedSum += val;
        if (val >= max) {
          fullCount++;
          recentResults.push('full');
        } else {
          missCount++;
          recentResults.push(val > 0 ? 'partial' : 'zero');
        }
      });

      const maxPossible = detailed.length * max;
      const lostPoints = maxPossible - earnedSum;
      const avgPct = detailed.length > 0 ? Math.round((earnedSum / maxPossible) * 100) : null;
      const linkedMistakesCount = activeMistakes.filter(
        (m) => m.taskNum && parseInt(m.taskNum.replace(/[^\d]/g, ''), 10) === taskNum
      ).length;

      return {
        index: idx,
        taskNum,
        max,
        avgPct,
        fullCount,
        missCount,
        lostPoints,
        totalAttempts: detailed.length,
        recentResults: recentResults.slice(-5),
        linkedMistakesCount,
      };
    });
  }, [completed, schema, mistakes, subject]);

  const detailedAttemptsCount = useMemo(
    () =>
      completed.filter(
        (a) => a.taskScores && a.taskScores.length === schema.taskWeights.length
      ).length,
    [completed, schema.taskWeights.length]
  );

  const weakTasksRanked = useMemo(
    () =>
      taskStats
        .filter((t) => t.missCount > 0 || t.linkedMistakesCount > 0)
        .sort(
          (a, b) =>
            b.lostPoints - a.lostPoints ||
            b.linkedMistakesCount - a.linkedMistakesCount ||
            (a.avgPct ?? 100) - (b.avgPct ?? 100) ||
            a.taskNum - b.taskNum
        ),
    [taskStats]
  );

  // Cross-subject weak task tracker summary (№1–27 across all 4 subjects)
  const crossSubjectOverview = useMemo(() => {
    return EXAM_SUBJECTS.map((es) => {
      const sch = EXAM_SCHEMA[es.key];
      const specs = EXAM_TASK_SPECS[es.key];
      const det = (exams[es.key]?.attempts || []).filter(
        (a) => !a.planned && Array.isArray(a.taskScores) && a.taskScores.length === sch.taskWeights.length
      );
      const subMistakes = mistakes.filter((m) => !m.mastered && m.subject === es.key);

      const cells = sch.taskWeights.map((max, idx) => {
        const taskNum = idx + 1;
        let earned = 0;
        let misses = 0;
        det.forEach((a) => {
          const val = a.taskScores[idx] ?? 0;
          earned += val;
          if (val < max) misses++;
        });
        const mCount = subMistakes.filter(
          (m) => m.taskNum && parseInt(m.taskNum.replace(/[^\d]/g, ''), 10) === taskNum
        ).length;
        const pct = det.length > 0 ? Math.round((earned / (det.length * max)) * 100) : null;
        return {
          taskNum,
          max,
          misses,
          lost: det.length * max - earned,
          pct,
          mCount,
          title: specs[idx]?.title || `Задание №${taskNum}`,
        };
      });

      const weakCells = cells
        .filter((c) => c.misses > 0 || c.mCount > 0)
        .sort((a, b) => b.lost - a.lost || b.mCount - a.mCount);

      return {
        ...es,
        attemptsCount: det.length,
        cells,
        weakCells,
      };
    });
  }, [exams, mistakes]);

  // Per-task & total timing stats («Хронометраж КИМ»)
  const timingSummary = useMemo(() => {
    const withTaskMin = completed.filter(
      (a) => Array.isArray(a.taskMinutes) && a.taskMinutes.length === schema.taskWeights.length
    );
    const withTotalMin = completed.filter((a) => (a.totalMinutes ?? 0) > 0);
    const avgTotalMin = withTotalMin.length
      ? Math.round(
          withTotalMin.reduce((s, a) => s + (a.totalMinutes ?? 0), 0) / withTotalMin.length
        )
      : null;

    if (!withTaskMin.length) {
      return {
        detailedCount: 0,
        totalCount: withTotalMin.length,
        avgTotalMin,
        partAvgs: [] as { shortTitle: string; title: string; avgMin: number; recMin: number }[],
        tasks: [] as {
          index: number;
          taskNum: number;
          avgMin: number;
          recMin: number;
          ratio: number;
          avgPct: number | null;
        }[],
      };
    }

    const tasks = schema.taskWeights.map((_, idx) => {
      const sumMin = withTaskMin.reduce((s, a) => s + (a.taskMinutes?.[idx] ?? 0), 0);
      const avgMin = Math.round((sumMin / withTaskMin.length) * 10) / 10;
      const recMin = recommendedTaskMinutes(subject, idx);
      const stat = taskStats[idx];
      return {
        index: idx,
        taskNum: idx + 1,
        avgMin,
        recMin,
        ratio: recMin > 0 ? avgMin / recMin : 1,
        avgPct: stat ? stat.avgPct : null,
      };
    });

    const partAvgs = parts.map((part) => {
      let avgMin = 0;
      let recMin = 0;
      for (let i = part.start; i < part.end; i++) {
        avgMin += tasks[i]?.avgMin ?? 0;
        recMin += tasks[i]?.recMin ?? 0;
      }
      return {
        shortTitle: part.shortTitle,
        title: part.title,
        avgMin: Math.round(avgMin),
        recMin: Math.round(recMin),
      };
    });

    return {
      detailedCount: withTaskMin.length,
      totalCount: withTotalMin.length,
      avgTotalMin,
      partAvgs,
      tasks,
    };
  }, [completed, schema.taskWeights, subject, taskStats, parts]);

  const timingRanked = useMemo(
    () =>
      timingSummary.tasks
        .filter((t) => t.avgMin > 0)
        .sort((a, b) => b.ratio - a.ratio || b.avgMin - a.avgMin),
    [timingSummary.tasks]
  );

  const openModal = (
    attempt?: ExamAttempt,
    prefillDate?: string,
    overrideTaskMinutes?: number[]
  ) => {
    setTaskEntryTab('scores');
    if (attempt) {
      const hasTaskScores =
        Array.isArray(attempt.taskScores) && attempt.taskScores.length === schema.taskWeights.length;
      const hasTaskMinutes =
        Array.isArray(attempt.taskMinutes) &&
        attempt.taskMinutes.length === schema.taskWeights.length;
      const initTaskMin = hasTaskMinutes
        ? attempt.taskMinutes!.slice()
        : schema.taskWeights.map(() => 0);
      const sumMin = initTaskMin.reduce((s, v) => s + (v || 0), 0);
      setEditingId(attempt.id);
      setFormDate(attempt.date);
      setFormMode(attempt.planned ? 'planned' : 'result');
      setEntryMode(hasTaskScores || attempt.planned ? 'tasks' : 'total');
      setFormScores(
        hasTaskScores ? attempt.taskScores.slice() : schema.taskWeights.map(() => 0)
      );
      setFormTaskMinutes(initTaskMin);
      setFormManualPrimary(attempt.primary || 0);
      setFormTotalMinutes(attempt.totalMinutes ?? sumMin);
      setFormNote(attempt.note || '');
    } else {
      const targetDate = prefillDate || todayISO();
      const initTaskMin =
        overrideTaskMinutes && overrideTaskMinutes.length === schema.taskWeights.length
          ? overrideTaskMinutes.slice()
          : schema.taskWeights.map(() => 0);
      const sumMin = initTaskMin.reduce((s, v) => s + (v || 0), 0);
      setEditingId(null);
      setFormDate(targetDate);
      setFormMode(targetDate > todayISO() ? 'planned' : 'result');
      setEntryMode('tasks');
      setFormScores(schema.taskWeights.map(() => 0));
      setFormTaskMinutes(initTaskMin);
      setFormManualPrimary(0);
      setFormTotalMinutes(sumMin);
      setFormNote('');
    }
    setModalOpen(true);
  };

  const finishKimToAttempt = () => {
    setKimRunning(false);
    setExamFullscreen(false);
    const roundedMinutes = kimTaskSeconds.map((sec) => {
      if (sec <= 0) return 0;
      if (sec < 15) return 0;
      return Math.max(1, Math.round(sec / 60));
    });
    openModal(undefined, todayISO(), roundedMinutes);
  };

  const modalTasksPrimary = formScores.reduce((s, v) => s + (v || 0), 0);
  const modalTasksMinutes = formTaskMinutes.reduce((s, v) => s + (v || 0), 0);
  const modalPrimary =
    entryMode === 'tasks'
      ? modalTasksPrimary
      : Math.max(0, Math.min(maxPrimary, formManualPrimary));
  const modalTotalMinutes =
    entryMode === 'tasks' ? modalTasksMinutes : Math.max(0, formTotalMinutes);
  const modalSecondary = primaryToSecondary(subject, modalPrimary);

  const handleSave = () => {
    if (!formDate) return;
    const isResult = formMode === 'result';
    const primary = isResult ? modalPrimary : 0;
    const secondary = isResult ? modalSecondary : 0;
    const taskScores = isResult && entryMode === 'tasks' ? formScores.slice() : [];
    const hasTaskMin =
      isResult && entryMode === 'tasks' && formTaskMinutes.some((m) => (m || 0) > 0);
    const totalMin = isResult && modalTotalMinutes > 0 ? modalTotalMinutes : undefined;

    const attempt: ExamAttempt = {
      id: editingId || generateId('ex'),
      date: formDate,
      note: formNote.trim(),
      planned: !isResult,
      taskScores,
      primary,
      secondary,
      ...(hasTaskMin ? { taskMinutes: formTaskMinutes.slice() } : {}),
      ...(totalMin !== undefined ? { totalMinutes: totalMin } : {}),
    };
    onSaveAttempt(subject, attempt, Boolean(editingId));
    setModalOpen(false);
  };

  const setPartScores = (part: ExamPartMeta, mode: 'max' | 'zero') => {
    setFormScores((prev) =>
      prev.map((val, idx) => {
        if (idx < part.start || idx >= part.end) return val;
        return mode === 'max' ? schema.taskWeights[idx] : 0;
      })
    );
  };

  const nextSecondaryHint = useMemo(() => {
    if (modalPrimary >= maxPrimary) return null;
    for (let p = modalPrimary + 1; p <= maxPrimary; p++) {
      const nextSec = primaryToSecondary(subject, p);
      if (nextSec > modalSecondary) {
        return { deltaPrimary: p - modalPrimary, nextSecondary: nextSec };
      }
    }
    return null;
  }, [modalPrimary, maxPrimary, subject, modalSecondary]);

  // Mini Calendar for Exam dates
  const today = todayISO();
  const mcYear = miniCalDate.getFullYear();
  const mcMonth = miniCalDate.getMonth();
  const monthsRu = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
  ];
  const mcCells = useMemo(() => {
    const first = new Date(mcYear, mcMonth, 1);
    const startWeekday = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(mcYear, mcMonth + 1, 0).getDate();
    const cells: { day: number | null; iso?: string }[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${mcYear}-${String(mcMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null });
    return cells;
  }, [mcYear, mcMonth]);

  // Chart calculations (supports both Secondary 0..100 and Primary 0..maxPrimary)
  const chartWidth = 640;
  const chartHeight = 230;
  const padL = 36;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const innerW = chartWidth - padL - padR;
  const innerH = chartHeight - padT - padB;
  const yMax = chartMetric === 'secondary' ? 100 : maxPrimary;
  const yTicks =
    chartMetric === 'secondary'
      ? [0, 25, 50, 75, 100]
      : [0, Math.round(maxPrimary * 0.25), Math.round(maxPrimary * 0.5), Math.round(maxPrimary * 0.75), maxPrimary];
  const yScale = (v: number) => padT + innerH * (1 - v / Math.max(1, yMax));

  const datesMs = completed.map((a) => new Date(a.date + 'T00:00:00').getTime());
  const minX = datesMs.length ? Math.min(...datesMs) : 0;
  const maxX = datesMs.length ? Math.max(...datesMs) : 1;
  const xSpan = maxX - minX || 1;
  const xScale = (t: number) =>
    padL + (maxX === minX ? innerW / 2 : ((t - minX) / xSpan) * innerW);

  const chartPoints = completed.map((a, idx) => {
    const val = chartMetric === 'secondary' ? a.secondary : a.primary;
    const prevVal =
      idx > 0
        ? chartMetric === 'secondary'
          ? completed[idx - 1].secondary
          : completed[idx - 1].primary
        : null;
    return {
      x: xScale(new Date(a.date + 'T00:00:00').getTime()),
      y: yScale(val),
      val,
      delta: prevVal !== null ? val - prevVal : null,
      attempt: a,
    };
  });

  const areaPath =
    chartPoints.length > 1
      ? `M ${chartPoints[0].x},${yScale(0)} ` +
        chartPoints.map((p) => `L ${p.x},${p.y}`).join(' ') +
        ` L ${chartPoints[chartPoints.length - 1].x},${yScale(0)} Z`
      : '';

  const saveGoalInline = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(goalInput, 10);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
      onSetGoal(subject, parsed);
    }
    setEditingGoal(false);
  };

  return (
    <div className="space-y-6">
      {/* Header & Subject Tabs */}
      <div data-tour="exams-header" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          {EXAM_SUBJECTS.map((s) => {
            const subAttempts = (exams[s.key]?.attempts || []).filter((a) => !a.planned);
            const subLatest = subAttempts.sort((a, b) => a.date.localeCompare(b.date))[
              subAttempts.length - 1
            ];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => {
                  setKimRunning(false);
                  setSubject(s.key);
                  setExpandedAttemptId(null);
                  setEditingGoal(false);
                  setHoveredIdx(null);
                }}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  subject === s.key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.label}</span>
                {subLatest && (
                  <span className="font-mono text-[11px] tabular-nums opacity-65">
                    {subLatest.secondary}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setKimOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
              kimOpen || kimRunning
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Timer className={`h-4 w-4 ${kimRunning ? 'animate-pulse text-emerald-600 dark:text-emerald-400' : ''}`} />
            <span>Таймер-экзамен</span>
            {(kimRunning || kimTotalSeconds > 0) && (
              <span className="font-mono text-xs tabular-nums">
                · {formatClockSeconds(Math.max(0, examBudgetMinutes * 60 - kimTotalSeconds))}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-emerald-700 active:scale-[0.98] whitespace-nowrap dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            <span>Новый пробник</span>
          </button>
        </div>
      </div>

      {/* Live Таймер-экзамен & Хронометраж КИМ Panel */}
      {kimOpen && (
        <section className="animate-panel-enter rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          {(() => {
            const budgetSec = examBudgetMinutes * 60;
            const remainingSec = budgetSec - kimTotalSeconds;
            const isOverBudget = remainingSec < 0;
            const isWarningZone = !isOverBudget && remainingSec <= 30 * 60;
            const isUrgentZone = !isOverBudget && remainingSec <= 5 * 60;
            const progressPct = Math.min(100, Math.round((kimTotalSeconds / budgetSec) * 100));
            const activeSpec = taskSpecs[kimActiveIdx];
            const activeRecMin = recommendedTaskMinutes(subject, kimActiveIdx);
            const activeSec = kimTaskSeconds[kimActiveIdx] || 0;
            const activeOver = activeSec > activeRecMin * 60;
            const touchedTasks = kimTaskSeconds.filter((s) => s > 0).length;

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        Таймер-экзамен ЕГЭ · {subjectMeta.label}
                      </h3>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        регламент {Math.floor(examBudgetMinutes / 60)}ч {examBudgetMinutes % 60}м ({examBudgetMinutes} мин)
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Обратный отсчёт как на реальном ЕГЭ + учёт времени по №1–{schema.taskWeights.length}. Прогресс сохраняется автоматически.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">
                        {isOverBudget ? 'Сверх регламента' : 'Осталось на экзамен'}
                      </div>
                      <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
                        <span
                          className={`text-2xl font-extrabold ${
                            isOverBudget || isUrgentZone
                              ? 'text-rose-600 dark:text-rose-400'
                              : isWarningZone
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isOverBudget ? '+' : ''}
                          {formatClockSeconds(Math.abs(remainingSec))}
                        </span>
                        <span className="text-xs text-slate-400">
                          прошло {formatClockSeconds(kimTotalSeconds)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExamFullscreen(true)}
                      title="Развернуть режим экзамена на весь экран"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Экран экзамена</span>
                    </button>
                  </div>
                </div>

                {/* Exam Countdown Bar */}
                <div className="space-y-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                        isOverBudget || isUrgentZone
                          ? 'bg-rose-500'
                          : isWarningZone
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>Затронуто заданий: {touchedTasks}/{schema.taskWeights.length}</span>
                    <span>{progressPct}% регламента</span>
                  </div>
                </div>

                {/* Active Task Control Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        Задание №{kimActiveIdx + 1}
                      </span>
                      {activeSpec && (
                        <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                          {activeSpec.title}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        На задании:{' '}
                        <strong
                          className={`font-mono tabular-nums ${
                            activeOver
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {formatClockSeconds(activeSec)}
                        </strong>
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        ориентир ~{activeRecMin} мин
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setKimRunning((r) => !r)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.98] ${
                        kimRunning
                          ? 'bg-amber-500 text-white hover:bg-amber-600 dark:text-slate-950'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950'
                      }`}
                    >
                      {kimRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{kimRunning ? 'Пауза' : 'Старт экзамена'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setKimActiveTaskBySub((prev) => ({
                          ...prev,
                          [subject]: Math.min(schema.taskWeights.length - 1, kimActiveIdx + 1),
                        }))
                      }
                      disabled={kimActiveIdx >= schema.taskWeights.length - 1}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      След. № →
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setKimRunning(false);
                        setKimSecondsBySub((prev) => ({
                          ...prev,
                          [subject]: schema.taskWeights.map(() => 0),
                        }));
                        setKimActiveTaskBySub((prev) => ({ ...prev, [subject]: 0 }));
                        alertedMilestonesRef.current.clear();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Сброс</span>
                    </button>

                    <button
                      type="button"
                      onClick={finishKimToAttempt}
                      disabled={kimTotalSeconds === 0}
                      className="rounded-lg border border-emerald-500/50 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                    >
                      Завершить и записать баллы
                    </button>
                  </div>
                </div>

                {/* Sequential Task Timer Grid */}
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 md:grid-cols-10">
                  {schema.taskWeights.map((_, idx) => {
                    const sec = kimTaskSeconds[idx] || 0;
                    const recMin = recommendedTaskMinutes(subject, idx);
                    const isActive = idx === kimActiveIdx;
                    const isOver = sec > recMin * 60;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setKimActiveTaskBySub((prev) => ({ ...prev, [subject]: idx }))
                        }
                        title={
                          taskSpecs[idx]
                            ? `№${idx + 1} · ${taskSpecs[idx].title} (ориентир ~${recMin} мин)`
                            : `№${idx + 1} (~${recMin} мин)`
                        }
                        className={`flex flex-col items-start rounded-lg border px-2 py-1.5 text-left transition-colors ${
                          isActive
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-200'
                            : isOver
                              ? 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300'
                              : sec > 0
                                ? 'border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
                                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                        }`}
                      >
                        <span className="font-mono text-[10px] font-semibold opacity-75">
                          №{idx + 1}
                        </span>
                        <span className="mt-0.5 font-mono text-[11px] font-bold tabular-nums">
                          {sec > 0 ? formatClockSeconds(sec) : `~${recMin}м`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* Fullscreen «Экран экзамена» mode rendered directly into body without sidebar */}
      {examFullscreen &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex flex-col justify-between overflow-y-auto bg-slate-950 p-4 text-slate-100 sm:p-10">
          {(() => {
            const budgetSec = examBudgetMinutes * 60;
            const remainingSec = budgetSec - kimTotalSeconds;
            const isOver = remainingSec < 0;
            const activeSpec = taskSpecs[kimActiveIdx];
            const activeRecMin = recommendedTaskMinutes(subject, kimActiveIdx);
            const activeSec = kimTaskSeconds[kimActiveIdx] || 0;
            const pct = Math.min(100, Math.round((kimTotalSeconds / budgetSec) * 100));

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: subjectMeta.color }}
                    />
                    <div>
                      <div className="font-display text-base font-bold">
                        Экзамен ЕГЭ · {subjectMeta.label}
                      </div>
                      <div className="font-mono text-xs text-slate-400">
                        Регламент {examBudgetMinutes} мин · ФИПИ 2027
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExamFullscreen(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Minimize2 className="h-4 w-4" />
                    <span>Свернуть</span>
                  </button>
                </div>

                <div className="mx-auto my-auto flex w-full max-w-3xl flex-col items-center space-y-6 text-center">
                  <div className="space-y-2">
                    <div className="font-mono text-xs uppercase tracking-widest text-slate-400">
                      {isOver ? 'Превышение регламента' : 'До конца экзамена'}
                    </div>
                    <div
                      className={`font-mono text-5xl font-extrabold tracking-tight tabular-nums sm:text-7xl ${
                        isOver
                          ? 'text-rose-400'
                          : remainingSec <= 30 * 60
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {isOver ? '+' : ''}
                      {formatClockSeconds(Math.abs(remainingSec))}
                    </div>
                    <div className="font-mono text-xs text-slate-400 tabular-nums">
                      Прошло {formatClockSeconds(kimTotalSeconds)} ({pct}%)
                    </div>
                  </div>

                  <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
                    <div className="font-mono text-xs font-bold text-emerald-400">
                      ЗАДАНИЕ №{kimActiveIdx + 1} · {formatClockSeconds(activeSec)} (норма ~{activeRecMin}м)
                    </div>
                    <div className="mt-1 text-base font-semibold text-white">
                      {activeSpec ? activeSpec.title : `Задание №${kimActiveIdx + 1}`}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setKimActiveTaskBySub((prev) => ({
                            ...prev,
                            [subject]: Math.max(0, kimActiveIdx - 1),
                          }))
                        }
                        disabled={kimActiveIdx === 0}
                        className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                      >
                        ← Пред. №
                      </button>
                      <button
                        type="button"
                        onClick={() => setKimRunning((r) => !r)}
                        className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold ${
                          kimRunning
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                      >
                        {kimRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        <span>{kimRunning ? 'Пауза' : 'Старт'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setKimActiveTaskBySub((prev) => ({
                            ...prev,
                            [subject]: Math.min(schema.taskWeights.length - 1, kimActiveIdx + 1),
                          }))
                        }
                        disabled={kimActiveIdx >= schema.taskWeights.length - 1}
                        className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                      >
                        След. № →
                      </button>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap justify-center gap-1.5">
                    {schema.taskWeights.map((_, idx) => {
                      const sec = kimTaskSeconds[idx] || 0;
                      const isCur = idx === kimActiveIdx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setKimActiveTaskBySub((prev) => ({ ...prev, [subject]: idx }))
                          }
                          className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                            isCur
                              ? 'border-emerald-400 bg-emerald-500/20 font-bold text-emerald-300'
                              : sec > 0
                                ? 'border-slate-700 bg-slate-800 text-slate-200'
                                : 'border-slate-800 bg-slate-900/60 text-slate-500 hover:border-slate-700'
                          }`}
                        >
                          №{idx + 1}
                          {sec > 0 ? ` · ${Math.ceil(sec / 60)}м` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={finishKimToAttempt}
                    disabled={kimTotalSeconds === 0}
                    className="rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    Сдать работу и записать баллы
                  </button>
                </div>
              </>
            );
          })()}
          </div>,
          document.body
        )}

      {completed.length === 0 && planned.length === 0 ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Нет пробников по предмету «{subjectMeta.label}»
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Запишите первый результат или запустите «Таймер-экзамен» сверху — появится график роста и статистика ошибок по каждому заданию №1–{schema.taskWeights.length}.
            </p>
            <button
              type="button"
              onClick={() => openModal()}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              <Plus className="h-4 w-4" />
              <span>Записать пробник</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
          {/* Left Column: Growth Chart + Tasks to Improve + History */}
          <div className="min-w-0 space-y-5">
            {completed.length > 0 ? (
              <section className="winter-top-block rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        График роста баллов
                      </h3>
                      {totalGrowth !== null && (
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            totalGrowth > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : totalGrowth < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {totalGrowth > 0 ? `+${totalGrowth}` : totalGrowth} б. с первого пробника
                        </span>
                      )}
                      {completed.length === 1 && (
                        <span className="text-xs text-slate-400">
                          Добавьте второй пробник для линии роста
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => setChartMetric('secondary')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        chartMetric === 'secondary'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      Вторичные (100)
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric('primary')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        chartMetric === 'primary'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      Первичные ({maxPrimary})
                    </button>
                  </div>
                </div>

                <div className="relative h-56 w-full">
                  <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="h-full w-full overflow-visible">
                    <defs>
                      <linearGradient id={`examChartFill-${subject}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={subjectMeta.color} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={subjectMeta.color} stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    {yTicks.map((v) => {
                      const y = yScale(v);
                      return (
                        <g key={v}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={chartWidth - padR}
                            y2={y}
                            stroke="currentColor"
                            className="text-slate-200 dark:text-slate-800"
                            strokeDasharray={v === 0 ? undefined : '4,4'}
                          />
                          <text
                            x={padL - 8}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-slate-400 font-mono text-[10px]"
                          >
                            {v}
                          </text>
                        </g>
                      );
                    })}

                    {chartMetric === 'secondary' && goal !== null && (
                      <g>
                        <line
                          x1={padL}
                          y1={yScale(goal)}
                          x2={chartWidth - padR}
                          y2={yScale(goal)}
                          stroke={subjectMeta.color}
                          strokeWidth="1.5"
                          strokeDasharray="6,4"
                        />
                        <text
                          x={chartWidth - padR}
                          y={yScale(goal) - 6}
                          textAnchor="end"
                          fill={subjectMeta.color}
                          className="font-mono text-[10px] font-bold"
                        >
                          Цель {goal}
                        </text>
                      </g>
                    )}

                    {areaPath && (
                      <path d={areaPath} fill={`url(#examChartFill-${subject})`} />
                    )}

                    {chartPoints.length > 1 && (
                      <polyline
                        fill="none"
                        stroke={subjectMeta.color}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={chartPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                      />
                    )}

                    {chartPoints.map((p, idx) => (
                      <g
                        key={p.attempt.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => openModal(p.attempt)}
                      >
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={hoveredIdx === idx ? 7 : 5}
                          fill={subjectMeta.color}
                          stroke="white"
                          strokeWidth="2"
                        />
                        {(idx % Math.max(1, Math.ceil(chartPoints.length / 6)) === 0 ||
                          idx === chartPoints.length - 1) && (
                          <text
                            x={p.x}
                            y={chartHeight - 10}
                            textAnchor="middle"
                            className="fill-slate-400 font-mono text-[10px]"
                          >
                            {formatDate(p.attempt.date)}
                          </text>
                        )}
                      </g>
                    ))}
                  </svg>

                  {hoveredIdx !== null && chartPoints[hoveredIdx] && (
                    <div className="pointer-events-none absolute top-2 right-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-800">
                      <div className="flex items-baseline gap-2 font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        <span>
                          {chartMetric === 'secondary'
                            ? `${chartPoints[hoveredIdx].attempt.secondary} б.`
                            : `${chartPoints[hoveredIdx].attempt.primary}/${maxPrimary} перв.`}
                        </span>
                        {chartPoints[hoveredIdx].delta !== null && chartPoints[hoveredIdx].delta !== 0 && (
                          <span
                            className={
                              chartPoints[hoveredIdx].delta! > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {chartPoints[hoveredIdx].delta! > 0
                              ? `+${chartPoints[hoveredIdx].delta}`
                              : chartPoints[hoveredIdx].delta}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {formatDateLong(chartPoints[hoveredIdx].attempt.date)} ·{' '}
                        <span className="font-mono tabular-nums">
                          {chartPoints[hoveredIdx].attempt.secondary}/100 ({chartPoints[hoveredIdx].attempt.primary}/{maxPrimary})
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Запланировано пробников: {planned.length}. График роста появится после первого внесённого результата.
              </div>
            )}

            {/* Трекер заданий №1–27 по ошибкам + Хронометраж */}
            <section
              data-tour="exams-tracker"
              className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tasksViewMode === 'timing'
                      ? 'Хронометраж КИМ по заданиям'
                      : tasksViewMode === 'overview'
                        ? 'Трекер ошибок №1–27 · все 4 предмета'
                        : `Трекер заданий №1–${schema.taskWeights.length} по ошибкам`}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {tasksViewMode === 'timing'
                      ? timingSummary.detailedCount > 0
                        ? `По ${timingSummary.detailedCount} пробникам с разбивкой · регламент ${examBudgetMinutes} мин`
                        : timingSummary.avgTotalMin !== null
                          ? `Среднее время на вариант: ${timingSummary.avgTotalMin} из ${examBudgetMinutes} мин`
                          : 'Укажите время при записи пробника или через таймер-экзамен'
                      : tasksViewMode === 'overview'
                        ? 'Проблемные номера по каждому предмету ЕГЭ — нажми на предмет для детальной отработки'
                        : detailedAttemptsCount === 0
                          ? `ФИПИ-матрица №1–${schema.taskWeights.length} · запишите подробный пробник или выберите номер для отработки`
                          : weakTasksRanked.length > 0
                            ? `Заданий с ошибками: ${weakTasksRanked.length} из ${taskStats.length} · отсортировано по потере баллов`
                            : 'Во всех подробных пробниках задания решены без потерь'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setTasksViewMode('weak')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      tasksViewMode === 'weak'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Ошибки ({weakTasksRanked.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTasksViewMode('all')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      tasksViewMode === 'all'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    №1–{schema.taskWeights.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTasksViewMode('overview')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      tasksViewMode === 'overview'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Все предметы
                  </button>
                  <button
                    type="button"
                    onClick={() => setTasksViewMode('timing')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      tasksViewMode === 'timing'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    <span>Время</span>
                  </button>
                </div>
              </div>

              {tasksViewMode === 'timing' ? (
                timingSummary.detailedCount === 0 ? (
                  <div className="space-y-3">
                    {timingSummary.avgTotalMin !== null && (
                      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                        <span className="text-slate-600 dark:text-slate-300">
                          Среднее время на вариант ({timingSummary.totalCount})
                        </span>
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {timingSummary.avgTotalMin} / {examBudgetMinutes} мин
                        </span>
                      </div>
                    )}
                    <div className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      Запустите «Таймер-экзамен» сверху или укажите минуты на вкладке «Время» при записи пробника — здесь появится разбор темпа по каждому заданию.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Среднее на вариант
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {timingSummary.avgTotalMin ?? 0} / {examBudgetMinutes} мин
                        </div>
                      </div>
                      {timingSummary.partAvgs.map((pa) => (
                        <div
                          key={pa.shortTitle}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                        >
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {pa.shortTitle} · норма ~{pa.recMin} мин
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                              pa.avgMin > pa.recMin * 1.15
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {pa.avgMin} мин
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {timingRanked.slice(0, 8).map((t) => {
                        const spec = taskSpecs[t.index];
                        const isSlow = t.ratio > 1.25;
                        const pctBar = Math.min(100, Math.round(t.ratio * 60));
                        return (
                          <div
                            key={t.taskNum}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                  №{t.taskNum}
                                </span>
                                {spec && (
                                  <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                    {spec.title}
                                  </span>
                                )}
                                {t.avgPct !== null && (
                                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                    · точность {t.avgPct}%
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                в среднем{' '}
                                <strong
                                  className={`font-mono tabular-nums ${
                                    isSlow
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  {t.avgMin} мин
                                </strong>{' '}
                                · ориентир ~{t.recMin} мин
                                {isSlow && ' · перерасход времени'}
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className={`h-full rounded-full transition-[width] duration-500 ${
                                    isSlow ? 'bg-amber-500' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${pctBar}%` }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                                {t.avgMin}м
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              ) : tasksViewMode === 'overview' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {crossSubjectOverview.map((ov) => (
                    <div
                      key={ov.key}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        ov.key === subject
                          ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-500/40 dark:bg-emerald-500/5'
                          : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSubject(ov.key);
                            setSelectedTaskIdx(null);
                            setTasksViewMode('all');
                          }}
                          className="flex items-center gap-2 text-left text-xs font-bold text-slate-900 hover:text-emerald-600 dark:text-slate-100 dark:hover:text-emerald-400"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: ov.color }}
                          />
                          <span>{ov.label}</span>
                        </button>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          {ov.weakCells.length > 0
                            ? `${ov.weakCells.length} пробл.`
                            : ov.attemptsCount > 0
                              ? 'без ошибок'
                              : `№1–${ov.cells.length}`}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {ov.cells.map((cell) => {
                          const tone =
                            cell.misses > 0 || cell.mCount > 0
                              ? (cell.pct ?? 0) < 50 || cell.mCount > 0
                                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                                : 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                              : cell.pct !== null
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                                : 'border-slate-200 bg-white text-slate-400 dark:border-slate-800 dark:bg-slate-900';
                          return (
                            <button
                              key={cell.taskNum}
                              type="button"
                              onClick={() => {
                                setSubject(ov.key);
                                setTasksViewMode('all');
                                setSelectedTaskIdx(cell.taskNum - 1);
                              }}
                              title={`${ov.short} №${cell.taskNum}: ${cell.title}${cell.pct !== null ? ` (${cell.pct}%)` : ''}`}
                              className={`flex h-6 min-w-[26px] items-center justify-center rounded border px-1 font-mono text-[10px] font-bold tabular-nums transition-transform hover:scale-105 ${tone}`}
                            >
                              {cell.taskNum}
                            </button>
                          );
                        })}
                      </div>

                      {ov.weakCells.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <AlertTriangle className="h-3 w-3 text-amber-500" />
                          <span>
                            Топ ошибок:{' '}
                            {ov.weakCells
                              .slice(0, 4)
                              .map((c) => `№${c.taskNum}${c.lost > 0 ? ` (−${c.lost})` : ''}`)
                              .join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : tasksViewMode === 'weak' ? (
                detailedAttemptsCount === 0 && weakTasksRanked.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Запишите хотя бы один пробник с баллами по заданиям — или переключитесь на «№1–{schema.taskWeights.length}», чтобы выбрать нужное задание вручную.
                  </div>
                ) : weakTasksRanked.length === 0 ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    Потерь баллов и активных ошибок нет — все задания выполнены на 100%.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {weakTasksRanked.slice(0, 12).map((t) => {
                      const spec = taskSpecs[t.index];
                      const pct = t.avgPct ?? 0;
                      const barColor =
                        pct < 40
                          ? 'bg-rose-500'
                          : pct < 75
                            ? 'bg-amber-500'
                            : 'bg-emerald-500';
                      return (
                        <div
                          key={t.taskNum}
                          className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                №{t.taskNum}
                              </span>
                              {spec && (
                                <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                  {spec.title}
                                </span>
                              )}
                              {spec && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  {spec.codes} · {spec.level}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                              {t.totalAttempts > 0 && (
                                <span>
                                  ошибки в{' '}
                                  <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                                    {t.missCount}/{t.totalAttempts}
                                  </strong>{' '}
                                  · потеряно{' '}
                                  <strong className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                    {t.lostPoints}
                                  </strong>{' '}
                                  б.
                                </span>
                              )}
                              {t.linkedMistakesCount > 0 && (
                                <span className="font-medium text-amber-600 dark:text-amber-400">
                                  журнал: {t.linkedMistakesCount}
                                </span>
                              )}
                              {t.recentResults.length > 0 && (
                                <span className="inline-flex items-center gap-0.5" title="Последние пробники">
                                  {t.recentResults.map((res, rIdx) => (
                                    <span
                                      key={rIdx}
                                      className={`h-2 w-2 rounded-full ${
                                        res === 'full'
                                          ? 'bg-emerald-500'
                                          : res === 'partial'
                                            ? 'bg-amber-500'
                                            : 'bg-rose-500'
                                      }`}
                                    />
                                  ))}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {t.avgPct !== null && (
                              <div className="flex items-center gap-2 mr-1">
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                  <div
                                    className={`h-full rounded-full transition-[width] duration-500 ${barColor}`}
                                    style={{ width: `${t.avgPct}%` }}
                                  />
                                </div>
                                <span className="w-9 text-right font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                                  {t.avgPct}%
                                </span>
                              </div>
                            )}

                            {onAddMistake && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAddMistake({
                                    subject,
                                    taskNum: String(t.taskNum),
                                    title: spec ? `№${t.taskNum}: ${spec.title}` : `Задание №${t.taskNum}`,
                                    note: t.lostPoints > 0 ? `Потеряно ${t.lostPoints} перв. б. в пробниках` : '',
                                    nextReviewDate: today,
                                    intervalDays: 1,
                                  })
                                }
                                title="Добавить в журнал повторения ошибок"
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                + В ошибки
                              </button>
                            )}
                            {onScheduleWeakTask && (
                              <button
                                type="button"
                                onClick={() =>
                                  onScheduleWeakTask(
                                    subject,
                                    t.taskNum,
                                    spec?.title || `Задание №${t.taskNum}`,
                                    t.lostPoints
                                  )
                                }
                                title="Поставить отработку в планер"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                              >
                                <CalendarPlus className="h-3 w-3" />
                                <span>В план</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-9">
                    {taskStats.map((t) => {
                      const spec = taskSpecs[t.index];
                      const isSelected = selectedTaskIdx === t.index;
                      const toneClass =
                        t.avgPct === null
                          ? t.linkedMistakesCount > 0
                            ? 'border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                            : 'border-slate-200 bg-slate-50/70 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                          : t.avgPct >= 85 && t.linkedMistakesCount === 0
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                            : t.avgPct >= 50
                              ? 'border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                              : 'border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300';
                      return (
                        <button
                          key={t.taskNum}
                          type="button"
                          onClick={() =>
                            setSelectedTaskIdx((cur) => (cur === t.index ? null : t.index))
                          }
                          title={`Задание №${t.taskNum}${spec ? ` · ${spec.title} (код ${spec.codes}, ур. ${spec.level})` : ''} (макс. ${t.max} б.)`}
                          className={`flex flex-col justify-between rounded-lg border px-2 py-1.5 text-left transition-all hover:scale-[1.03] ${toneClass} ${
                            isSelected ? 'ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-slate-900' : ''
                          }`}
                        >
                          <div className="flex w-full items-center justify-between font-mono text-[10px] opacity-80">
                            <span>№{t.taskNum}</span>
                            <span>{t.max}б</span>
                          </div>
                          <div className="mt-1 flex items-center justify-between font-mono text-xs font-bold tabular-nums">
                            <span>{t.avgPct !== null ? `${t.avgPct}%` : '—'}</span>
                            {t.linkedMistakesCount > 0 && (
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Task №1–N Inspector */}
                  {selectedTaskIdx !== null && taskStats[selectedTaskIdx] && (() => {
                    const st = taskStats[selectedTaskIdx];
                    const spec = taskSpecs[selectedTaskIdx];
                    const recMin = recommendedTaskMinutes(subject, selectedTaskIdx);
                    return (
                      <div className="animate-panel-enter rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100">
                                Задание №{st.taskNum}
                              </span>
                              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                                {spec?.title || `Задание №${st.taskNum}`}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                              {spec && (
                                <span className="font-mono">
                                  код {spec.codes} · уровень {spec.level}
                                </span>
                              )}
                              <span>макс. {st.max} б. · норма ~{recMin} мин</span>
                              {st.totalAttempts > 0 && (
                                <span>
                                  ошибок: <strong className="font-mono">{st.missCount}/{st.totalAttempts}</strong> · потеряно{' '}
                                  <strong className="font-mono text-rose-600 dark:text-rose-400">{st.lostPoints} б.</strong>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {onAddMistake && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAddMistake({
                                    subject,
                                    taskNum: String(st.taskNum),
                                    title: spec ? `№${st.taskNum}: ${spec.title}` : `Задание №${st.taskNum}`,
                                    note: st.lostPoints > 0 ? `Потеряно ${st.lostPoints} перв. б.` : '',
                                    nextReviewDate: today,
                                    intervalDays: 1,
                                  })
                                }
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                + В журнал ошибок
                              </button>
                            )}
                            {onScheduleWeakTask && (
                              <button
                                type="button"
                                onClick={() =>
                                  onScheduleWeakTask(
                                    subject,
                                    st.taskNum,
                                    spec?.title || `Задание №${st.taskNum}`,
                                    st.lostPoints
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                                <span>Отработать в планере</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </section>

            {/* Attempts History */}
            <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  История пробников · {subjectMeta.label}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const csv = generateExamsCsv(exams);
                      const fallbackDownload = () => {
                        const blob = new Blob(['\ufeff' + csv], {
                          type: 'text/csv;charset=utf-8;',
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `ege-2027-exams-${todayISO()}.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                        onShowToast?.('CSV с пробниками скачан', { type: 'success' });
                      };
                      if (navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(csv).then(
                          () => {
                            onShowToast?.(
                              'Строки пробников (CSV) скопированы — вставьте в Google Таблицу',
                              { type: 'success' }
                            );
                          },
                          fallbackDownload
                        );
                      } else {
                        fallbackDownload();
                      }
                    }}
                    title="Скопировать все пробники в формате CSV для Google Таблицы"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>CSV в таблицу</span>
                  </button>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {listItems.length}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {listItems.map((a) => {
                  const idxInComp = completed.findIndex((c) => c.id === a.id);
                  const prev = idxInComp > 0 ? completed[idxInComp - 1] : null;
                  const delta = prev && !a.planned ? a.secondary - prev.secondary : null;
                  const hasDetailed = !a.planned && a.taskScores.length === schema.taskWeights.length;
                  const isExpanded = expandedAttemptId === a.id;
                  const isBest = bestAttempt && a.id === bestAttempt.id && completed.length > 1;

                  const partSummaries = hasDetailed
                    ? parts.map((p) => ({
                        label: p.shortTitle,
                        ...partTotals(a.taskScores, schema.taskWeights, p),
                      }))
                    : [];

                  return (
                    <div key={a.id} className="transition-colors hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 sm:px-5 sm:py-3.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold capitalize text-slate-900 dark:text-slate-100">
                              {formatDateLong(a.date)}
                            </span>
                            {(a.source === 'sheet' || a.id.startsWith('sheet-ex-')) && (
                              <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
                                · из таблицы
                              </span>
                            )}
                            {isBest && (
                              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                · лучший
                              </span>
                            )}
                            {hasDetailed ? (
                              <span className="font-mono text-xs tabular-nums text-slate-400">
                                {partSummaries.map((ps) => `${ps.label}: ${ps.got}/${ps.max}`).join(' · ')}
                              </span>
                            ) : (
                              !a.planned && (
                                <span className="text-xs text-slate-400">общий балл</span>
                              )
                            )}
                            {!a.planned && (a.totalMinutes ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-400">
                                · <Clock className="h-3 w-3" /> {a.totalMinutes} мин
                              </span>
                            )}
                          </div>
                          {a.note && (
                            <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {a.note}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {a.planned ? (
                            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                              Запланирован
                            </span>
                          ) : (
                            <div className="flex items-baseline gap-2.5">
                              {delta !== null && delta !== 0 && (
                                <span
                                  className={`font-mono text-xs font-semibold tabular-nums ${
                                    delta > 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {delta > 0 ? `+${delta}` : delta}
                                </span>
                              )}
                              <span className="font-mono text-xs text-slate-400 tabular-nums">
                                {a.primary}/{maxPrimary} перв.
                              </span>
                              <span className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                                {a.secondary}
                              </span>
                            </div>
                          )}

                          <div className="flex items-center gap-1">
                            {hasDetailed && (
                              <button
                                type="button"
                                onClick={() => setExpandedAttemptId(isExpanded ? null : a.id)}
                                title="Разбор по заданиям"
                                aria-label="Разбор по заданиям"
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openModal(a)}
                              title="Редактировать"
                              aria-label="Редактировать пробник"
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Expandable Sequential Task Breakdown */}
                      {isExpanded && hasDetailed && (
                        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800/80 dark:bg-slate-950/60">
                          <div className="space-y-3">
                            {parts.map((part) => {
                              const tot = partTotals(a.taskScores, schema.taskWeights, part);
                              return (
                                <div key={part.title}>
                                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    <span>{part.title}</span>
                                    <span className="font-mono tabular-nums">
                                      {tot.got} / {tot.max}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {a.taskScores.slice(part.start, part.end).map((val, offset) => {
                                      const ti = part.start + offset;
                                      const max = schema.taskWeights[ti] ?? 1;
                                      const spec = taskSpecs[ti];
                                      const tMin = a.taskMinutes?.[ti] ?? 0;
                                      const cellTone =
                                        val >= max
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                                          : val > 0
                                            ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                                            : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300';
                                      return (
                                        <span
                                          key={ti}
                                          title={
                                            spec
                                              ? `№${spec.taskNum} · ${spec.title} (код ${spec.codes})${tMin > 0 ? ` · ${tMin} мин` : ''}`
                                              : undefined
                                          }
                                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${cellTone}`}
                                        >
                                          <span className="opacity-65">{ti + 1}:</span>
                                          <strong>{val}</strong>
                                          {max > 1 && <span className="opacity-60">/{max}</span>}
                                          {tMin > 0 && <span className="opacity-60">·{tMin}м</span>}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Rail: Readiness + Best Attempt + Mini Calendar */}
          <aside className="space-y-4 lg:sticky lg:top-20">
            <section className="winter-top-block rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Готовность к экзамену
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Последний пробник</div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="font-mono text-4xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                      {latest ? latest.secondary : '—'}
                    </span>
                    {goal !== null && latest && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          latest.secondary >= goal
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {latest.secondary >= goal
                          ? `+${latest.secondary - goal} к цели`
                          : `${goal - latest.secondary} до цели`}
                      </span>
                    )}
                  </div>
                </div>

                {bestAttempt && (
                  <div className="border-t border-slate-200 pt-3.5 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Лучший пробник</span>
                      <span className="font-mono tabular-nums">{formatDate(bestAttempt.date)}</span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="font-mono text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {bestAttempt.secondary}
                      </span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {bestAttempt.primary}/{maxPrimary} перв. · сред. {avgScore}
                      </span>
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-200 pt-3.5 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Целевой балл</span>
                    {!editingGoal && (
                      <button
                        type="button"
                        onClick={() => {
                          setGoalInput(String(goal ?? 90));
                          setEditingGoal(true);
                        }}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Изменить</span>
                      </button>
                    )}
                  </div>

                  {editingGoal ? (
                    <form onSubmit={saveGoalInline} className="mt-2 flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        autoFocus
                        value={goalInput}
                        onChange={(e) => setGoalInput(e.target.value)}
                        className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                      >
                        ОК
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGoal(false)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400"
                      >
                        Отмена
                      </button>
                    </form>
                  ) : (
                    <div className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                      {goal ?? '—'}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Exams Mini Calendar */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMiniCalDate(new Date(mcYear, mcMonth - 1, 1))}
                  aria-label="Предыдущий месяц"
                  className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {monthsRu[mcMonth]} {mcYear}
                </div>
                <button
                  type="button"
                  onClick={() => setMiniCalDate(new Date(mcYear, mcMonth + 1, 1))}
                  aria-label="Следующий месяц"
                  className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold text-slate-400">
                {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-0.5">
                {mcCells.map((c, idx) => {
                  if (!c.day || !c.iso) return <div key={idx} className="aspect-square" />;
                  const isToday = c.iso === today;
                  const dayAttempts = allAttempts.filter((a) => a.date === c.iso);
                  const hasPlanned = dayAttempts.some((a) => a.planned);
                  const hasPast = dayAttempts.some((a) => !a.planned);
                  return (
                    <button
                      key={c.iso}
                      type="button"
                      onClick={() => {
                        if (dayAttempts.length > 0) openModal(dayAttempts[0]);
                        else openModal(undefined, c.iso);
                      }}
                      className={`relative flex aspect-square items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors ${
                        isToday
                          ? 'bg-emerald-600 font-bold text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{c.day}</span>
                      {(hasPast || hasPlanned) && (
                        <span className="absolute bottom-1 flex gap-0.5">
                          {hasPast && (
                            <span
                              className={`h-1 w-1 rounded-full ${
                                isToday ? 'bg-white' : 'bg-slate-600 dark:bg-slate-300'
                              }`}
                            />
                          )}
                          {hasPlanned && <span className="h-1 w-1 rounded-full bg-indigo-500" />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex gap-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-600 dark:bg-slate-300" />
                  <span>пройден</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                  <span>запланирован</span>
                </span>
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* Score Recording Modal (Strictly Sequential Order №1 -> №N) */}
      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
          <div className="animate-modal-enter flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <h3 className="font-display truncate text-base font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Редактировать пробник' : 'Запись пробника'} · {subjectMeta.label}{' '}
                <span className="font-mono text-xs font-normal text-slate-400">
                  (ФИПИ 2027)
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Закрыть"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              {/* Date + Result/Planned */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Дата
                  </label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setFormMode('result')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      formMode === 'result'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500'
                    }`}
                  >
                    Результат
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormMode('planned')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      formMode === 'planned'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500'
                    }`}
                  >
                    Запланировать
                  </button>
                </div>
              </div>

              {formMode === 'result' ? (
                <>
                  {/* Entry Mode Toggle + Quick Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                      <button
                        type="button"
                        onClick={() => setEntryMode('tasks')}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                          entryMode === 'tasks'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-500'
                        }`}
                      >
                        По заданиям (№1–{schema.taskWeights.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormManualPrimary(modalTasksPrimary || formManualPrimary);
                          setEntryMode('total');
                        }}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                          entryMode === 'total'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-500'
                        }`}
                      >
                        Только общий балл
                      </button>
                    </div>

                    {entryMode === 'tasks' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                          <button
                            type="button"
                            onClick={() => setTaskEntryTab('scores')}
                            className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                              taskEntryTab === 'scores'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                                : 'text-slate-500'
                            }`}
                          >
                            Баллы
                          </button>
                          <button
                            type="button"
                            onClick={() => setTaskEntryTab('timing')}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                              taskEntryTab === 'timing'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                                : 'text-slate-500'
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            <span>Время</span>
                            {modalTasksMinutes > 0 && (
                              <span className="font-mono text-[11px] tabular-nums opacity-70">
                                {modalTasksMinutes}м
                              </span>
                            )}
                          </button>
                        </div>

                        {taskEntryTab === 'scores' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setFormScores(schema.taskWeights.slice())}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Максимум</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setFormScores(schema.taskWeights.map(() => 0))}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Сброс</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setFormTaskMinutes(schema.taskWeights.map(() => 0))}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Очистить время</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {entryMode === 'tasks' && taskEntryTab === 'timing' ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                        <span>
                          Укажите минуты на задания по порядку · всего{' '}
                          <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {modalTasksMinutes}
                          </strong>{' '}
                          из {examBudgetMinutes} мин
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormTaskMinutes(
                              schema.taskWeights.map((_, i) => recommendedTaskMinutes(subject, i))
                            )
                          }
                          className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          Заполнить по норме
                        </button>
                      </div>

                      {parts.map((part) => {
                        let partMin = 0;
                        for (let i = part.start; i < part.end; i++) {
                          partMin += formTaskMinutes[i] || 0;
                        }
                        return (
                          <div key={part.title} className="space-y-2.5">
                            <div className="flex items-baseline justify-between">
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                {part.title}
                              </span>
                              <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                {partMin} мин
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                              {schema.taskWeights
                                .slice(part.start, part.end)
                                .map((_, offset) => {
                                  const idx = part.start + offset;
                                  const minVal = formTaskMinutes[idx] || 0;
                                  const recMin = recommendedTaskMinutes(subject, idx);
                                  const over = minVal > recMin * 1.25;
                                  return (
                                    <div
                                      key={idx}
                                      title={
                                        taskSpecs[idx]
                                          ? `№${idx + 1}: ${taskSpecs[idx].title} (норма ~${recMin} мин)`
                                          : undefined
                                      }
                                      className={`flex flex-col justify-between rounded-xl border px-2.5 py-2 ${
                                        over
                                          ? 'border-amber-400/70 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-500/10'
                                          : minVal > 0
                                            ? 'border-emerald-400/60 bg-emerald-50/40 dark:border-emerald-500/40 dark:bg-emerald-500/10'
                                            : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                                      }`}
                                    >
                                      <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
                                        <span className="font-bold text-slate-700 dark:text-slate-200">
                                          №{idx + 1}
                                        </span>
                                        <span className="text-slate-400">~{recMin}м</span>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setFormTaskMinutes((prev) =>
                                              prev.map((x, i) =>
                                                i === idx ? Math.max(0, x - 1) : x
                                              )
                                            )
                                          }
                                          aria-label="Уменьшить минуты"
                                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
                                        >
                                          <Minus className="h-3 w-3" />
                                        </button>
                                        <input
                                          type="number"
                                          min={0}
                                          max={240}
                                          value={minVal}
                                          onFocus={(e) => e.target.select()}
                                          onChange={(e) => {
                                            let n = parseInt(e.target.value, 10);
                                            if (isNaN(n) || n < 0) n = 0;
                                            if (n > 240) n = 240;
                                            setFormTaskMinutes((prev) =>
                                              prev.map((x, i) => (i === idx ? n : x))
                                            );
                                          }}
                                          className="h-6 w-full min-w-0 rounded-md border border-slate-200 bg-white text-center font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setFormTaskMinutes((prev) =>
                                              prev.map((x, i) =>
                                                i === idx ? Math.min(240, x + 1) : x
                                              )
                                            )
                                          }
                                          aria-label="Увеличить минуты"
                                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
                                        >
                                          <Plus className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : entryMode === 'tasks' ? (
                    <div className="space-y-5">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                        {activeSpecIdx !== null && taskSpecs[activeSpecIdx] ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              <strong className="font-mono">№{taskSpecs[activeSpecIdx].taskNum}</strong> ·{' '}
                              {taskSpecs[activeSpecIdx].title}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              код {taskSpecs[activeSpecIdx].codes} · ур. {taskSpecs[activeSpecIdx].level} · макс. {taskSpecs[activeSpecIdx].maxPoints} б.
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">
                            Наведи на любое задание, чтобы увидеть тему по спецификации ФИПИ ЕГЭ 2027
                          </span>
                        )}
                      </div>

                      {parts.map((part) => {
                        const totals = partTotals(formScores, schema.taskWeights, part);

                        return (
                          <div key={part.title} className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-baseline gap-2.5">
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                  {part.title}
                                </span>
                                <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                  {totals.got} / {totals.max} перв.
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => setPartScores(part, 'max')}
                                  className="font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                                >
                                  Всё верно
                                </button>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <button
                                  type="button"
                                  onClick={() => setPartScores(part, 'zero')}
                                  className="font-medium text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  Очистить
                                </button>
                              </div>
                            </div>

                            {/* Strictly Sequential Task Flow (№1, №2, №3, ...) */}
                            <div className="flex flex-wrap gap-2">
                              {schema.taskWeights
                                .slice(part.start, part.end)
                                .map((max, offset) => {
                                  const idx = part.start + offset;
                                  const val = formScores[idx] || 0;
                                  const spec = taskSpecs[idx];
                                  const specTooltip = spec
                                    ? `№${spec.taskNum}: ${spec.title} (код ${spec.codes}, ур. ${spec.level})`
                                    : undefined;

                                  // 1-Point Task: single-click toggle card in exact sequential position
                                  if (max === 1) {
                                    const isFull = val >= 1;
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        title={specTooltip}
                                        onMouseEnter={() => setActiveSpecIdx(idx)}
                                        onFocus={() => setActiveSpecIdx(idx)}
                                        onClick={() =>
                                          setFormScores((prev) =>
                                            prev.map((x, i) => (i === idx ? (isFull ? 0 : 1) : x))
                                          )
                                        }
                                        className={`flex w-[calc(25%-0.375rem)] min-w-[60px] flex-col items-center justify-center rounded-xl border py-2 transition-colors sm:w-[74px] ${
                                          isFull
                                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                                            : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:border-slate-700'
                                        }`}
                                      >
                                        <span className="font-mono text-[10px] font-semibold opacity-70">
                                          №{idx + 1}
                                        </span>
                                        <span className="mt-0.5 font-mono text-sm font-extrabold tabular-nums">
                                          {isFull ? '1' : '0'}
                                        </span>
                                      </button>
                                    );
                                  }

                                  // 2..4-Point Task: inline segmented score picker in exact sequential position
                                  if (max <= 4) {
                                    const opts = Array.from({ length: max + 1 }, (_, n) => n);
                                    const borderTone =
                                      val >= max
                                        ? 'border-emerald-400/70 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-500/10'
                                        : val > 0
                                          ? 'border-amber-400/70 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-500/10'
                                          : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950';
                                    return (
                                      <div
                                        key={idx}
                                        title={specTooltip}
                                        onMouseEnter={() => setActiveSpecIdx(idx)}
                                        className={`flex flex-col justify-between rounded-xl border px-2.5 py-2 ${borderTone}`}
                                      >
                                        <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px]">
                                          <span className="font-bold text-slate-700 dark:text-slate-200">
                                            №{idx + 1}
                                          </span>
                                          <span className="text-slate-400 tabular-nums">
                                            {val}/{max}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                          {opts.map((scoreOpt) => {
                                            const selected = val === scoreOpt;
                                            const activeColor =
                                              scoreOpt === max
                                                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                                                : scoreOpt > 0
                                                  ? 'border-amber-500 bg-amber-500 text-white dark:text-slate-950'
                                                  : 'border-slate-400 bg-slate-700 text-white dark:border-slate-500 dark:bg-slate-600';
                                            return (
                                              <button
                                                key={scoreOpt}
                                                type="button"
                                                onFocus={() => setActiveSpecIdx(idx)}
                                                onClick={() =>
                                                  setFormScores((prev) =>
                                                    prev.map((x, i) => (i === idx ? scoreOpt : x))
                                                  )
                                                }
                                                className={`flex h-7 w-7 items-center justify-center rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors ${
                                                  selected
                                                    ? activeColor
                                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800'
                                                }`}
                                              >
                                                {scoreOpt}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    );
                                  }

                                  // High-Weight Task (e.g., Russian №27 Essay max 22)
                                  const presets = [0, 12, 16, 19, max];
                                  return (
                                    <div
                                      key={idx}
                                      title={specTooltip}
                                      onMouseEnter={() => setActiveSpecIdx(idx)}
                                      className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950"
                                    >
                                      <div>
                                        <div className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                                          №{idx + 1} · {spec ? spec.title : 'Сочинение'}
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400">
                                          Максимум {max} первичных баллов{spec ? ` · код ${spec.codes}` : ''}
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        <div className="hidden items-center gap-1 sm:flex">
                                          {presets.map((p) => (
                                            <button
                                              key={p}
                                              type="button"
                                              onClick={() =>
                                                setFormScores((prev) =>
                                                  prev.map((x, i) => (i === idx ? p : x))
                                                )
                                              }
                                              className={`rounded-md border px-2 py-1 font-mono text-xs font-semibold tabular-nums ${
                                                val === p
                                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                                              }`}
                                            >
                                              {p}
                                            </button>
                                          ))}
                                        </div>

                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setFormScores((prev) =>
                                                prev.map((x, i) =>
                                                  i === idx ? Math.max(0, x - 1) : x
                                                )
                                              )
                                            }
                                            aria-label="Уменьшить балл"
                                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                                          >
                                            <Minus className="h-3.5 w-3.5" />
                                          </button>
                                          <input
                                            type="number"
                                            min={0}
                                            max={max}
                                            value={val}
                                            onFocus={(e) => e.target.select()}
                                            onChange={(e) => {
                                              let n = parseInt(e.target.value, 10);
                                              if (isNaN(n) || n < 0) n = 0;
                                              if (n > max) n = max;
                                              setFormScores((prev) =>
                                                prev.map((x, i) => (i === idx ? n : x))
                                              );
                                            }}
                                            className="h-9 w-16 rounded-lg border border-slate-200 bg-white text-center font-mono text-base font-extrabold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setFormScores((prev) =>
                                                prev.map((x, i) =>
                                                  i === idx ? Math.min(max, x + 1) : x
                                                )
                                              )
                                            }
                                            aria-label="Увеличить балл"
                                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                                          >
                                            <Plus className="h-3.5 w-3.5" />
                                          </button>
                                          <span className="ml-1 font-mono text-xs text-slate-400 tabular-nums">
                                            / {max}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <label className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                            Общий первичный балл
                          </label>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Быстрый ввод, если не нужно отмечать каждое задание.
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setFormManualPrimary((v) => Math.max(0, v - 1))}
                            aria-label="Уменьшить первичный балл"
                            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={maxPrimary}
                            value={modalPrimary}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              let n = parseInt(e.target.value, 10);
                              if (isNaN(n) || n < 0) n = 0;
                              if (n > maxPrimary) n = maxPrimary;
                              setFormManualPrimary(n);
                            }}
                            className="h-10 w-20 rounded-xl border border-slate-200 bg-white text-center font-mono text-xl font-extrabold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFormManualPrimary((v) => Math.min(maxPrimary, v + 1))
                            }
                            aria-label="Увеличить первичный балл"
                            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                          <span className="ml-1 font-mono text-sm text-slate-400 tabular-nums">
                            / {maxPrimary}
                          </span>
                        </div>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={maxPrimary}
                        value={modalPrimary}
                        onChange={(e) => setFormManualPrimary(parseInt(e.target.value, 10) || 0)}
                        className="w-full accent-emerald-600"
                      />

                      {nextSecondaryHint && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Ещё{' '}
                          <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            +{nextSecondaryHint.deltaPrimary}
                          </strong>{' '}
                          перв. →{' '}
                          <strong className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {nextSecondaryHint.nextSecondary}
                          </strong>{' '}
                          вторичных
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          Время на весь вариант (опционально)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={360}
                            value={formTotalMinutes || ''}
                            placeholder="0"
                            onChange={(e) => {
                              let n = parseInt(e.target.value, 10);
                              if (isNaN(n) || n < 0) n = 0;
                              if (n > 360) n = 360;
                              setFormTotalMinutes(n);
                            }}
                            className="h-8 w-20 rounded-lg border border-slate-200 bg-white text-center font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <span className="font-mono text-xs text-slate-400 tabular-nums">
                            / {examBudgetMinutes} мин
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                  Запланированный пробник появится в календаре и списке. Когда напишете вариант, откройте его и переключите на «Результат».
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Заметка
                </label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Например: вариант СтатГрад, ошибся в знаке в №15…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4 dark:border-slate-800 dark:bg-slate-950/60">
              {formMode === 'result' ? (
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Первичный: </span>
                    <span className="font-mono text-base font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                      {modalPrimary}
                    </span>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      /{maxPrimary}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Вторичный: </span>
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {modalSecondary}
                    </span>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">/100</span>
                  </div>
                  {modalTotalMinutes > 0 && (
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">Время: </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {modalTotalMinutes}
                      </span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        /{examBudgetMinutes}м
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  Планирование даты пробника
                </div>
              )}

              <div className="flex items-center gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAttempt(subject, editingId);
                      setModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Удалить</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
          </div>,
          document.body
        )}
    </div>
  );
}
