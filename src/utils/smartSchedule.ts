import { EXAM_SCHEMA, EXAM_SUBJECTS, EXAM_TASK_SPECS, recommendedTaskMinutes } from '../constants/planner';
import type {
  ExamsData,
  ExamSubjectKey,
  Lesson,
  MistakeItem,
  SubjectKey,
  WeeklyBlock,
} from '../types/planner';
import { addDays, formatDate, todayISO } from './helpers';

export const SCHEDULE_DAY_START_MIN = 0; // 00:00
export const SCHEDULE_DAY_END_MIN = 24 * 60; // 00:00 следующего дня
export const SCHEDULE_MIN_WINDOW = 35;

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToHHMM(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatWindowEndHHMM(totalMin: number): string {
  if (totalMin >= SCHEDULE_DAY_END_MIN) return '00:00';
  return minutesToHHMM(totalMin);
}

export function weekdayIndexFromISO(iso: string): number {
  const d = new Date(iso + 'T00:00:00');
  return (d.getDay() + 6) % 7;
}

export function isoDaysDiff(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export interface BlockDaySlice {
  block: WeeklyBlock;
  startMin: number;
  endMin: number;
  isContinuation: boolean;
  continuesToNextDay: boolean;
  rawStartMin: number;
  rawEndMin: number;
}

export function getBlockSlicesForWeekday(
  allBlocks: WeeklyBlock[],
  weekday: number
): BlockDaySlice[] {
  const targetWd = ((weekday % 7) + 7) % 7;
  const prevWd = (targetWd + 6) % 7;
  const slices: BlockDaySlice[] = [];

  for (const b of allBlocks) {
    const rawStart = Math.max(SCHEDULE_DAY_START_MIN, timeToMinutes(b.startTime));
    const parsedEnd = timeToMinutes(b.endTime);
    const wrapsMidnight = parsedEnd > 0 && parsedEnd < rawStart;
    const rawEnd =
      parsedEnd === 0 && rawStart > 0
        ? SCHEDULE_DAY_END_MIN
        : wrapsMidnight
          ? SCHEDULE_DAY_END_MIN + parsedEnd
          : Math.min(SCHEDULE_DAY_END_MIN, parsedEnd);

    if (b.weekday === targetWd) {
      const e = Math.min(SCHEDULE_DAY_END_MIN, rawEnd);
      if (e > rawStart) {
        slices.push({
          block: b,
          startMin: rawStart,
          endMin: e,
          isContinuation: false,
          continuesToNextDay: wrapsMidnight,
          rawStartMin: rawStart,
          rawEndMin: rawEnd,
        });
      }
    }

    if (b.weekday === prevWd && wrapsMidnight) {
      const spillEnd = Math.min(SCHEDULE_DAY_END_MIN, parsedEnd);
      if (spillEnd > 0) {
        slices.push({
          block: b,
          startMin: 0,
          endMin: spillEnd,
          isContinuation: true,
          continuesToNextDay: false,
          rawStartMin: rawStart,
          rawEndMin: rawEnd,
        });
      }
    }
  }

  return slices;
}

export interface LessonDaySlice {
  lesson: Lesson;
  startMin: number;
  endMin: number;
  isContinuation: boolean;
  continuesToNextDay: boolean;
  carriedOffsetMin: number;
  totalDurationMin: number;
  fullEndTimeLabel: string;
}

export function getLessonSlicesForDate(
  allLessons: Lesson[],
  targetIso: string
): LessonDaySlice[] {
  const slices: LessonDaySlice[] = [];

  for (const l of allLessons) {
    if (!l.date || !l.startTime) continue;
    const diff = isoDaysDiff(l.date, targetIso);
    if (diff < 0 || diff > 7) continue;

    const parsedStart = timeToMinutes(l.startTime);
    if (isNaN(parsedStart) || parsedStart < SCHEDULE_DAY_START_MIN || parsedStart >= SCHEDULE_DAY_END_MIN) {
      continue;
    }

    const totalDur = Math.max(15, Number(l.duration) || 40);
    const absEnd = parsedStart + totalDur;
    const shiftedStart = parsedStart - diff * SCHEDULE_DAY_END_MIN;
    const shiftedEnd = absEnd - diff * SCHEDULE_DAY_END_MIN;

    if (shiftedEnd <= 0 || shiftedStart >= SCHEDULE_DAY_END_MIN) continue;

    const sliceStart = Math.max(0, shiftedStart);
    const sliceEnd = Math.min(SCHEDULE_DAY_END_MIN, shiftedEnd);
    if (sliceEnd <= sliceStart) continue;

    const endMod = absEnd % SCHEDULE_DAY_END_MIN;
    const fullEndTimeLabel = absEnd === SCHEDULE_DAY_END_MIN ? '00:00' : minutesToHHMM(endMod);

    slices.push({
      lesson: l,
      startMin: sliceStart,
      endMin: sliceEnd,
      isContinuation: diff > 0,
      continuesToNextDay: shiftedEnd > SCHEDULE_DAY_END_MIN,
      carriedOffsetMin: Math.max(0, diff * SCHEDULE_DAY_END_MIN - parsedStart),
      totalDurationMin: totalDur,
      fullEndTimeLabel,
    });
  }

  return slices;
}

export interface FreeWindowInterval {
  startMin: number;
  endMin: number;
  durationMin: number;
}

function buildFreeWindowsFromBusyIntervals(
  intervals: { s: number; e: number }[],
  minWindowMin: number
): FreeWindowInterval[] {
  intervals.sort((a, b) => a.s - b.s);

  const merged: { s: number; e: number }[] = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (!last || iv.s > last.e) {
      merged.push({ ...iv });
    } else {
      last.e = Math.max(last.e, iv.e);
    }
  }

  const windows: FreeWindowInterval[] = [];
  let cursor = SCHEDULE_DAY_START_MIN;
  for (const busy of merged) {
    if (busy.s - cursor >= minWindowMin) {
      windows.push({ startMin: cursor, endMin: busy.s, durationMin: busy.s - cursor });
    }
    cursor = Math.max(cursor, busy.e);
  }
  if (SCHEDULE_DAY_END_MIN - cursor >= minWindowMin) {
    windows.push({
      startMin: cursor,
      endMin: SCHEDULE_DAY_END_MIN,
      durationMin: SCHEDULE_DAY_END_MIN - cursor,
    });
  }
  return windows;
}

export interface FreeWindowsOptions {
  includePast?: boolean;
  todayIso?: string;
  nowMin?: number;
}

/**
 * Computes free intervals for a specific ISO date considering both same-day
 * items, any blocks/lessons carrying over past 00:00 from previous days, and
 * (by default) already-elapsed time so past/completed slots never reopen as free windows.
 */
export function computeFreeWindowsForDate(
  targetIso: string,
  allBlocks: WeeklyBlock[],
  allLessons: Lesson[] = [],
  minWindowMin = 45,
  options?: FreeWindowsOptions
): FreeWindowInterval[] {
  const intervals: { s: number; e: number }[] = [];

  if (!options?.includePast) {
    const now = new Date();
    const today = options?.todayIso ?? todayISO();
    if (targetIso < today) {
      return [];
    }
    if (targetIso === today) {
      const nowMin = options?.nowMin ?? now.getHours() * 60 + now.getMinutes();
      const clampedNow = Math.max(SCHEDULE_DAY_START_MIN, Math.min(SCHEDULE_DAY_END_MIN, nowMin));
      if (clampedNow >= SCHEDULE_DAY_END_MIN) {
        return [];
      }
      if (clampedNow > SCHEDULE_DAY_START_MIN) {
        intervals.push({ s: SCHEDULE_DAY_START_MIN, e: clampedNow });
      }
    }
  }

  const wd = weekdayIndexFromISO(targetIso);

  for (const bs of getBlockSlicesForWeekday(allBlocks, wd)) {
    intervals.push({ s: bs.startMin, e: bs.endMin });
  }

  for (const ls of getLessonSlicesForDate(allLessons, targetIso)) {
    if (ls.lesson.status === 'done') continue;
    intervals.push({ s: ls.startMin, e: ls.endMin });
  }

  return buildFreeWindowsFromBusyIntervals(intervals, minWindowMin);
}

/**
 * Computes free intervals for a weekday considering static weekly blocks
 * and optionally already scheduled lessons on a specific date.
 */
export function computeFreeWindowsForDay(
  dayBlocks: WeeklyBlock[],
  dayLessons: Lesson[] = [],
  minWindowMin = 45
): FreeWindowInterval[] {
  const intervals: { s: number; e: number }[] = [];

  for (const b of dayBlocks) {
    const rawStart = timeToMinutes(b.startTime);
    let rawEnd = timeToMinutes(b.endTime);
    if (rawEnd < rawStart) rawEnd = SCHEDULE_DAY_END_MIN;
    const s = Math.max(SCHEDULE_DAY_START_MIN, rawStart);
    const e = Math.min(SCHEDULE_DAY_END_MIN, rawEnd);
    if (e > s) intervals.push({ s, e });
  }

  for (const l of dayLessons) {
    if (l.status === 'done' || !l.startTime) continue;
    const s = Math.max(SCHEDULE_DAY_START_MIN, timeToMinutes(l.startTime));
    const dur = Math.max(15, Number(l.duration) || 40);
    const e = Math.min(SCHEDULE_DAY_END_MIN, s + dur);
    if (e > s) intervals.push({ s, e });
  }

  return buildFreeWindowsFromBusyIntervals(intervals, minWindowMin);
}

export interface WeakTaskFocus {
  subject: ExamSubjectKey;
  subjectLabel: string;
  subjectShort: string;
  subjectColor: string;
  taskNum: number | null;
  title: string;
  lostPoints: number;
  missCount: number;
  totalAttempts: number;
  avgPct: number | null;
  activeMistakesCount: number;
  urgencyScore: number;
  recommendedMinutes: number;
  reason: string;
  suggestedLessonTitle: string;
}

export function extractWeakTasksBySubject(
  exams: ExamsData,
  mistakes: MistakeItem[]
): Record<ExamSubjectKey, WeakTaskFocus[]> {
  const result: Record<ExamSubjectKey, WeakTaskFocus[]> = {
    russian: [],
    math: [],
    physics: [],
    informatics: [],
  };

  for (const subjMeta of EXAM_SUBJECTS) {
    const sub = subjMeta.key;
    const schema = EXAM_SCHEMA[sub];
    const specs = EXAM_TASK_SPECS[sub];
    const attempts = (exams[sub]?.attempts || []).filter(
      (a) => !a.planned && Array.isArray(a.taskScores) && a.taskScores.length === schema.taskWeights.length
    );

    const activeMistakes = mistakes.filter((m) => !m.mastered && m.subject === sub);
    const mistakesByTask = new Map<number, MistakeItem[]>();
    const generalMistakes: MistakeItem[] = [];

    for (const m of activeMistakes) {
      const parsed = m.taskNum ? parseInt(m.taskNum.replace(/[^\d]/g, ''), 10) : NaN;
      if (!isNaN(parsed) && parsed >= 1 && parsed <= schema.taskWeights.length) {
        const list = mistakesByTask.get(parsed) || [];
        list.push(m);
        mistakesByTask.set(parsed, list);
      } else {
        generalMistakes.push(m);
      }
    }

    const items: WeakTaskFocus[] = [];

    schema.taskWeights.forEach((max, idx) => {
      const taskNum = idx + 1;
      let earnedSum = 0;
      let missCount = 0;
      let lastWrong = false;

      if (attempts.length > 0) {
        const sortedAttempts = attempts.slice().sort((a, b) => a.date.localeCompare(b.date));
        sortedAttempts.forEach((a, ai) => {
          const v = a.taskScores[idx] ?? 0;
          earnedSum += v;
          if (v < max) missCount++;
          if (ai === sortedAttempts.length - 1 && v < max) lastWrong = true;
        });
      }

      const maxPossible = attempts.length * max;
      const lostPoints = maxPossible - earnedSum;
      const avgPct = attempts.length > 0 ? Math.round((earnedSum / maxPossible) * 100) : null;
      const linkedMistakes = mistakesByTask.get(taskNum) || [];

      if (missCount > 0 || linkedMistakes.length > 0) {
        const spec = specs[idx];
        const urgencyScore =
          lostPoints * 3 +
          missCount * 2 +
          (lastWrong ? 3 : 0) +
          linkedMistakes.length * 4;
        const recTaskMin = recommendedTaskMinutes(sub, idx);
        const drillMinutes = Math.min(60, Math.max(35, Math.round((recTaskMin * 2.5) / 5) * 5));

        const reasons: string[] = [];
        if (missCount > 0) {
          reasons.push(`ошибки в ${missCount}/${attempts.length} (−${lostPoints} б.)`);
        }
        if (linkedMistakes.length > 0) {
          reasons.push(`журнал ошибок: ${linkedMistakes.length}`);
        }

        const cleanTitle = spec ? spec.title : `Задание №${taskNum}`;
        items.push({
          subject: sub,
          subjectLabel: subjMeta.label,
          subjectShort: subjMeta.short,
          subjectColor: subjMeta.color,
          taskNum,
          title: cleanTitle,
          lostPoints,
          missCount,
          totalAttempts: attempts.length,
          avgPct,
          activeMistakesCount: linkedMistakes.length,
          urgencyScore,
          recommendedMinutes: drillMinutes,
          reason: reasons.join(' · '),
          suggestedLessonTitle: `Отработка №${taskNum} (${subjMeta.short}): ${cleanTitle}`,
        });
      }
    });

    if (generalMistakes.length > 0) {
      items.push({
        subject: sub,
        subjectLabel: subjMeta.label,
        subjectShort: subjMeta.short,
        subjectColor: subjMeta.color,
        taskNum: null,
        title: generalMistakes[0].title,
        lostPoints: 0,
        missCount: 0,
        totalAttempts: attempts.length,
        avgPct: null,
        activeMistakesCount: generalMistakes.length,
        urgencyScore: generalMistakes.length * 4,
        recommendedMinutes: 40,
        reason: `ошибок в журнале: ${generalMistakes.length}`,
        suggestedLessonTitle: `Разбор ошибок (${subjMeta.short}): ${generalMistakes[0].title}`,
      });
    }

    items.sort((a, b) => b.urgencyScore - a.urgencyScore || (a.taskNum ?? 99) - (b.taskNum ?? 99));
    result[sub] = items;
  }

  return result;
}

export interface SmartWindowSuggestion {
  id: string;
  kind: 'weak_task' | 'overdue_lesson';
  subject: SubjectKey;
  subjectLabel: string;
  subjectShort: string;
  subjectColor: string;
  taskNum: number | null;
  date: string;
  dateLabel: string;
  weekdayShort: string;
  startTime: string;
  endTime: string;
  windowRange: string;
  durationMin: number;
  title: string;
  reason: string;
  notes: string;
  priority: 'high' | 'medium';
  existingLessonId?: string;
}

const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export type SmartSpreadMode = 'even' | 'compact';

export function buildSmartWindowPlan(params: {
  blocks: WeeklyBlock[];
  lessons: Lesson[];
  exams: ExamsData;
  mistakes: MistakeItem[];
  dailyCapacityMinutes: number;
  startDateIso?: string;
  nowMin?: number;
  subjectFilter?: ExamSubjectKey | '';
  spreadMode?: SmartSpreadMode;
}): {
  weakBySubject: Record<ExamSubjectKey, WeakTaskFocus[]>;
  suggestions: SmartWindowSuggestion[];
  totalMatchedMinutes: number;
  spreadMode: SmartSpreadMode;
  daysUsedCount: number;
} {
  const {
    blocks,
    lessons,
    exams,
    mistakes,
    dailyCapacityMinutes,
    startDateIso = todayISO(),
    nowMin,
    subjectFilter = '',
    spreadMode = 'even',
  } = params;

  const weakBySubject = extractWeakTasksBySubject(exams, mistakes);

  // Build mutable window state for the next 7 days
  const days = Array.from({ length: 7 }, (_, offset) => {
    const iso = addDays(startDateIso, offset);
    const wd = weekdayIndexFromISO(iso);
    const dayLessons = lessons.filter((l) => l.status !== 'done' && l.date === iso);
    const dayLessonSlices = getLessonSlicesForDate(
      lessons.filter((l) => l.status !== 'done'),
      iso
    );
    const scheduledMin = dayLessonSlices.reduce((s, ls) => s + (ls.endMin - ls.startMin), 0);
    const subjectsOnDay = new Set<SubjectKey>(dayLessons.flatMap((l) => l.subjects));
    const windows = computeFreeWindowsForDate(iso, blocks, lessons, SCHEDULE_MIN_WINDOW, {
      todayIso: startDateIso,
      nowMin,
    }).map((w) => ({
      cursorMin: w.startMin,
      endMin: w.endMin,
      windowRange: `${minutesToHHMM(w.startMin)}–${formatWindowEndHHMM(w.endMin)}`,
    }));
    return {
      iso,
      wd,
      offset,
      dateLabel: offset === 0 ? 'Сегодня' : offset === 1 ? 'Завтра' : formatDate(iso),
      weekdayShort: WEEKDAY_SHORT[wd],
      scheduledMin,
      existingCount: dayLessons.length,
      assignedCount: 0,
      subjectsOnDay,
      windows,
    };
  });

  // Build balanced queue across subjects (round-robin top weak tasks per subject)
  const activeTitlesLower = new Set(
    lessons.filter((l) => l.status !== 'done').map((l) => l.title.toLowerCase())
  );

  const queue: (
    | { kind: 'weak_task'; item: WeakTaskFocus }
    | { kind: 'overdue_lesson'; lesson: Lesson }
  )[] = [];

  // Overdue or unscheduled high/medium lessons without startTime
  const overdueOrUnscheduled = lessons
    .filter((l) => l.status !== 'done' && (!l.date || l.date < startDateIso))
    .sort((a, b) => {
      const pOrder = { high: 0, medium: 1, low: 2 };
      return pOrder[a.priority] - pOrder[b.priority];
    })
    .slice(0, 4);

  for (const ol of overdueOrUnscheduled) {
    if (subjectFilter && !ol.subjects.includes(subjectFilter)) continue;
    queue.push({ kind: 'overdue_lesson', lesson: ol });
  }

  // Interleave top weak tasks from each subject
  const filteredSubs = subjectFilter
    ? EXAM_SUBJECTS.filter((s) => s.key === subjectFilter)
    : EXAM_SUBJECTS;
  const maxPerSub = subjectFilter ? 6 : 3;

  for (let tier = 0; tier < maxPerSub; tier++) {
    for (const sm of filteredSubs) {
      const candidate = weakBySubject[sm.key][tier];
      if (!candidate) continue;
      // Skip if user already has an open drill for this task number & subject
      const alreadyPlanned =
        candidate.taskNum !== null &&
        lessons.some(
          (l) =>
            l.status !== 'done' &&
            l.subjects.includes(candidate.subject) &&
            new RegExp(`№\\s*${candidate.taskNum}\\b`).test(l.title)
        );
      if (alreadyPlanned || activeTitlesLower.has(candidate.suggestedLessonTitle.toLowerCase())) {
        continue;
      }
      queue.push({ kind: 'weak_task', item: candidate });
    }
  }

  const cap = Math.max(60, dailyCapacityMinutes || 180);
  const suggestions: SmartWindowSuggestion[] = [];
  let totalMatchedMinutes = 0;

  for (const entry of queue) {
    if (suggestions.length >= 10) break;

    const neededMin =
      entry.kind === 'weak_task'
        ? entry.item.recommendedMinutes
        : Math.min(90, Math.max(30, Number(entry.lesson.duration) || 40));

    const entrySubject: SubjectKey =
      entry.kind === 'weak_task' ? entry.item.subject : entry.lesson.subjects[0] || 'math';

    type DayType = (typeof days)[number];
    type WinType = DayType['windows'][number];
    const findUsableWindow = (
      wins: WinType[],
      minNeed: number
    ): { win: WinType; startMin: number } | null => {
      // Pass 1: prefer daytime slots (08:00–23:00) over overnight hours
      for (const w of wins) {
        const dayStart = Math.max(w.cursorMin, 8 * 60);
        const dayEnd = Math.min(w.endMin, 23 * 60);
        if (dayEnd - dayStart >= minNeed) {
          return { win: w, startMin: dayStart };
        }
      }
      // Pass 2: fallback to any free window across full 00:00–00:00 day
      for (const w of wins) {
        if (w.endMin - w.cursorMin >= minNeed) {
          return { win: w, startMin: w.cursorMin };
        }
      }
      return null;
    };

    let picked: { day: DayType; win: WinType; startMin: number } | null = null;

    if (spreadMode === 'even') {
      const candidates: { day: DayType; win: WinType; startMin: number; score: number }[] = [];
      for (const day of days) {
        if (day.scheduledMin + neededMin > cap + 30) continue;
        const match = findUsableWindow(day.windows, neededMin);
        if (!match) continue;

        const totalLoadCount = day.assignedCount + day.existingCount;
        const sameSubjectPenalty = day.subjectsOnDay.has(entrySubject) ? 1 : 0;
        const score =
          totalLoadCount * 10000 +
          sameSubjectPenalty * 1200 +
          day.scheduledMin * 2 +
          day.offset * 5;
        candidates.push({ day, win: match.win, startMin: match.startMin, score });
      }
      candidates.sort((a, b) => a.score - b.score);
      if (candidates.length > 0) {
        picked = { day: candidates[0].day, win: candidates[0].win, startMin: candidates[0].startMin };
      }
    } else {
      for (const day of days) {
        if (day.scheduledMin + neededMin > cap + 30) continue;
        const match = findUsableWindow(day.windows, neededMin);
        if (match) {
          picked = { day, win: match.win, startMin: match.startMin };
          break;
        }
      }
    }

    if (!picked) continue;

    const { day, win, startMin } = picked;
    const endMin = startMin + neededMin;
    win.cursorMin = endMin + 10; // 10 min break between sessions
    day.scheduledMin += neededMin;
    day.assignedCount += 1;
    day.subjectsOnDay.add(entrySubject);
    totalMatchedMinutes += neededMin;

    if (entry.kind === 'weak_task') {
      const w = entry.item;
      suggestions.push({
        id: `smart_${w.subject}_${w.taskNum ?? 'gen'}_${day.iso}_${startMin}`,
        kind: 'weak_task',
        subject: w.subject,
        subjectLabel: w.subjectLabel,
        subjectShort: w.subjectShort,
        subjectColor: w.subjectColor,
        taskNum: w.taskNum,
        date: day.iso,
        dateLabel: day.dateLabel,
        weekdayShort: day.weekdayShort,
        startTime: minutesToHHMM(startMin),
        endTime: minutesToHHMM(endMin),
        windowRange: win.windowRange,
        durationMin: neededMin,
        title: w.suggestedLessonTitle,
        reason: w.reason,
        notes: `Подобрано под свободное окно ${win.windowRange} · ${w.reason}`,
        priority: w.lostPoints >= 2 || w.activeMistakesCount >= 2 ? 'high' : 'medium',
      });
    } else {
      const l = entry.lesson;
      const subKey: SubjectKey = l.subjects[0] || 'math';
      const sm = EXAM_SUBJECTS.find((s) => s.key === subKey) || EXAM_SUBJECTS[0];
      suggestions.push({
        id: `smart_lesson_${l.id}_${day.iso}`,
        kind: 'overdue_lesson',
        subject: subKey,
        subjectLabel: sm.label,
        subjectShort: sm.short,
        subjectColor: sm.color,
        taskNum: null,
        date: day.iso,
        dateLabel: day.dateLabel,
        weekdayShort: day.weekdayShort,
        startTime: minutesToHHMM(startMin),
        endTime: minutesToHHMM(endMin),
        windowRange: win.windowRange,
        durationMin: neededMin,
        title: l.title,
        reason: l.date ? `просрочено (${formatDate(l.date)})` : 'без даты',
        notes: l.notes || '',
        priority: l.priority === 'high' ? 'high' : 'medium',
        existingLessonId: l.id,
      });
    }
  }

  suggestions.sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
  );

  const daysUsedCount = new Set(suggestions.map((s) => s.date)).size;

  return {
    weakBySubject,
    suggestions,
    totalMatchedMinutes,
    spreadMode,
    daysUsedCount,
  };
}
