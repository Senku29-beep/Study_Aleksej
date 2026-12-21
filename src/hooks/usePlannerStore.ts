import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CODIFIER_TOPICS,
  DEFAULT_DRIVE_FOLDERS,
  DEFAULT_PROFILE,
  DEFAULT_SHEETS_CSV_URL,
  DEFAULT_UNIVERSITIES,
  STORAGE_KEYS,
} from '../constants/planner';
import type {
  CodifierStatus,
  CodifierTopic,
  DriveFolderSource,
  ExamAttempt,
  ExamsData,
  ExamSubjectKey,
  FocusState,
  Lesson,
  MaterialFolder,
  MaterialItem,
  MistakeItem,
  SubjectKey,
  ToastItem,
  UniversityTarget,
  UserProfile,
  WeeklyBlock,
} from '../types/planner';
import {
  DriveAuthExpiredError,
  DrivePublicProxyUnavailableError,
  ensureConfiguredDriveRoots,
  extractDriveFolderId,
  getBundledDriveSnapshotResult,
  getDriveAccessToken,
  initDriveAuth,
  logoutGoogleDrive,
  signInWithGoogleDrive,
  syncGoogleDrivePublicLinks,
  syncGoogleDriveSources,
  syncGoogleDriveViaAppsScript,
} from '../utils/googleDrive';
import {
  addDays,
  fetchGoogleSheetsCsv,
  formatDate,
  generateId,
  mapSheetExams,
  mapSheetRows,
  normalizeGoogleSheetsCsvUrl,
  parseCSV,
  playSound,
  todayISO,
  type MappedSheetExam,
} from '../utils/helpers';
import {
  computeFreeWindowsForDate,
  minutesToHHMM,
  weekdayIndexFromISO,
} from '../utils/smartSchedule';
import {
  buildExamSyncOp,
  buildLessonSyncOp,
  extractExamBaseline,
  extractLessonBaseline,
  extractSheetGid,
  fetchGoogleSheetsViaAppsScript,
  mergeSheetExamWithLocal,
  mergeSheetLessonWithLocal,
  MIN_SAFE_SCRIPT_VERSION,
  pushSheetBatchViaAppsScript,
  type SheetSyncOperation,
} from '../utils/sheetsSync';

function withSheetBaselineSnapshot(l: Lesson): Lesson {
  if (l.sheetBaseline) return l;
  if (l.source === 'sheet' || l.id.startsWith('sheet-')) {
    return { ...l, sheetBaseline: extractLessonBaseline(l) };
  }
  return l;
}

function withExamBaselineSnapshot(a: ExamAttempt): ExamAttempt {
  if (a.sheetBaseline) return a;
  if (a.source === 'sheet' || a.id.startsWith('sheet-ex-')) {
    return { ...a, sheetBaseline: extractExamBaseline(a) };
  }
  return a;
}

function loadPendingSheetOps(): SheetSyncOperation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PENDING_SHEET_OPS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingSheetOps(ops: SheetSyncOperation[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.PENDING_SHEET_OPS, JSON.stringify(ops));
  } catch {
    // ignore storage quota errors
  }
}

const VALID_SUBJECTS = new Set<SubjectKey>(['physics', 'informatics', 'math', 'russian']);

function sanitizeSubject(s: unknown): SubjectKey | undefined {
  return typeof s === 'string' && VALID_SUBJECTS.has(s as SubjectKey) ? (s as SubjectKey) : undefined;
}

function normalizeLesson(raw: Partial<Lesson>): Lesson {
  return {
    id: raw.id || generateId(),
    title: raw.title || 'Урок',
    link: raw.link || '',
    platform: raw.platform || '',
    duration: raw.duration ?? '',
    date: raw.date || '',
    startTime: raw.startTime || undefined,
    subjects: Array.isArray(raw.subjects)
      ? raw.subjects.map(sanitizeSubject).filter((x): x is SubjectKey => Boolean(x))
      : [],
    priority: raw.priority || 'medium',
    notes: raw.notes || '',
    subtasks: Array.isArray(raw.subtasks) ? raw.subtasks : [],
    files: Array.isArray(raw.files)
      ? raw.files
          .map((f) => ({ name: f.name || '', url: f.url || '', type: f.type || 'file' }))
          .filter((f) => f.url)
      : [],
    status: raw.status === 'done' ? 'done' : 'planned',
    completedAt: raw.completedAt,
    createdAt: raw.createdAt || Date.now(),
    isDemo: raw.isDemo,
    source: raw.source,
    sheetStatus: raw.sheetStatus,
    sheetRowId: raw.sheetRowId,
    sheetBaseline: raw.sheetBaseline,
    reviewInterval: raw.reviewInterval,
  };
}

function normalizeTextForMatch(s: string | undefined): string {
  return String(s || '')
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/ё/gi, 'е')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function lessonSubjectKey(l: Lesson): string {
  return [...(l.subjects || [])].sort().join(',');
}

function lessonMatchKey(l: Lesson): string {
  return `${normalizeTextForMatch(l.title)}|${l.date || ''}|${lessonSubjectKey(l)}`;
}

function lessonRichnessScore(l: Lesson): number {
  return (
    (l.sheetRowId ? 8 : 0) +
    (l.source === 'sheet' ? 4 : 0) +
    (l.status === 'done' ? 4 : 0) +
    (l.startTime ? 2 : 0) +
    (l.duration ? 1 : 0) +
    (l.notes ? 1 : 0) +
    (l.subtasks?.length ? 1 : 0) +
    (l.files?.length ? 1 : 0) +
    (l.link ? 1 : 0)
  );
}

function mergeTwoDuplicateLessons(primary: Lesson, secondary: Lesson): Lesson {
  const best = lessonRichnessScore(secondary) > lessonRichnessScore(primary) ? secondary : primary;
  const other = best === primary ? secondary : primary;
  const done = best.status === 'done' || other.status === 'done';
  return {
    ...best,
    date: best.date || other.date || '',
    startTime: best.startTime || other.startTime || undefined,
    duration: best.duration !== '' && best.duration !== undefined ? best.duration : other.duration,
    notes: best.notes || other.notes || '',
    link: best.link || other.link || '',
    platform: best.platform || other.platform || '',
    sheetRowId: best.sheetRowId || other.sheetRowId,
    source: best.source === 'sheet' || other.source === 'sheet' ? 'sheet' : best.source,
    status: done ? 'done' : 'planned',
    completedAt: done ? best.completedAt || other.completedAt : undefined,
    subtasks: (best.subtasks?.length || 0) >= (other.subtasks?.length || 0) ? best.subtasks : other.subtasks,
    files: (best.files?.length || 0) >= (other.files?.length || 0) ? best.files : other.files,
    sheetBaseline: best.sheetBaseline || other.sheetBaseline,
  };
}

function dedupeLessonsById(list: Lesson[]): Lesson[] {
  const map = new Map<string, Lesson>();
  for (const item of list) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      continue;
    }
    if (lessonRichnessScore(item) > lessonRichnessScore(existing)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function areLikelySyncClones(a: Lesson, b: Lesson): boolean {
  // If both rows explicitly have DIFFERENT non-empty start times on the same day,
  // treat them as two separate scheduled lessons (e.g., 14:00 and 18:00).
  if (a.startTime && b.startTime && a.startTime !== b.startTime) {
    return false;
  }
  return true;
}

function collapseExactDuplicateLessons(
  list: Lesson[],
  options?: { onlyLikelyClones?: boolean }
): { items: Lesson[]; removedCount: number } {
  const byKey = new Map<string, Lesson[]>();
  const order: Array<{ key: string; idx: number }> = [];
  let removedCount = 0;

  for (const item of list) {
    const normTitle = normalizeTextForMatch(item.title);
    if (!normTitle) {
      const k = `__raw_${item.id}`;
      byKey.set(k, [item]);
      order.push({ key: k, idx: 0 });
      continue;
    }
    const key = lessonMatchKey(item);
    const bucket = byKey.get(key);
    if (!bucket) {
      byKey.set(key, [item]);
      order.push({ key, idx: 0 });
      continue;
    }
    const matchIdx = bucket.findIndex((existing) =>
      options?.onlyLikelyClones ? areLikelySyncClones(existing, item) : true
    );
    if (matchIdx >= 0) {
      bucket[matchIdx] = mergeTwoDuplicateLessons(bucket[matchIdx], item);
      removedCount++;
    } else {
      const idx = bucket.length;
      bucket.push(item);
      order.push({ key, idx });
    }
  }

  const items = order.map(({ key, idx }) => byKey.get(key)![idx]);
  return { items, removedCount };
}

function loadInitialLessons(): Lesson[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LESSONS);
    const parsed: Partial<Lesson>[] = raw ? JSON.parse(raw) : [];
    const normalized = Array.isArray(parsed)
      ? collapseExactDuplicateLessons(dedupeLessonsById(parsed.map(normalizeLesson)), {
          onlyLikelyClones: true,
        }).items
      : [];
    if (normalized.length === 0 && !localStorage.getItem(STORAGE_KEYS.DEMO)) {
      const t = todayISO();
      const demo: Lesson[] = [
        {
          id: `demo_0_${Date.now()}`,
          title: 'Демо: вводный урок по параметрам (задания №18)',
          platform: '100балльный репетитор',
          duration: 35,
          date: t,
          subjects: ['math'],
          priority: 'high',
          notes: 'Обратить внимание на графический метод в плоскости (x; a).',
          subtasks: [
            { text: 'Посмотреть разбор теории', done: true },
            { text: 'Сделать конспект основных приёмов', done: false },
            { text: 'Решить 4 задачи на закрепление', done: false },
          ],
          files: [],
          status: 'planned',
          isDemo: true,
          createdAt: Date.now(),
        },
        {
          id: `demo_1_${Date.now()}`,
          title: 'Демо: законы сохранения и динамика в механике (№22, №26)',
          platform: 'Вебиум',
          duration: 45,
          date: t,
          subjects: ['physics'],
          priority: 'medium',
          notes: '',
          subtasks: [],
          files: [],
          status: 'planned',
          isDemo: true,
          createdAt: Date.now() + 1,
        },
        {
          id: `demo_2_${Date.now()}`,
          title: 'Демо: задание №8 и структура сочинения (№27)',
          platform: 'Школково',
          duration: 40,
          date: addDays(t, 1),
          subjects: ['russian'],
          priority: 'medium',
          notes: '',
          subtasks: [],
          files: [],
          status: 'planned',
          isDemo: true,
          createdAt: Date.now() + 2,
        },
        {
          id: `demo_3_${Date.now()}`,
          title: 'Демо: динамическое программирование и задание №26',
          platform: '100балльный репетитор',
          duration: 45,
          date: addDays(t, 1),
          subjects: ['informatics'],
          priority: 'medium',
          notes: '',
          subtasks: [],
          files: [],
          status: 'planned',
          isDemo: true,
          createdAt: Date.now() + 3,
        },
      ];
      localStorage.setItem(STORAGE_KEYS.LESSONS, JSON.stringify(demo));
      localStorage.setItem(STORAGE_KEYS.DEMO, '1');
      return demo;
    }
    return normalized;
  } catch {
    return [];
  }
}

function sanitizeProfile(raw: Partial<UserProfile>): UserProfile {
  const merged: UserProfile = { ...DEFAULT_PROFILE, ...raw };
  if (merged.driveFolders === undefined) {
    merged.driveFolders = DEFAULT_DRIVE_FOLDERS;
  } else if (Array.isArray(merged.driveFolders)) {
    merged.driveFolders = merged.driveFolders.map((f) => ({
      ...f,
      subject: sanitizeSubject(f.subject),
    }));
  }
  const cleanFocusBySubject: Partial<Record<SubjectKey, number>> = {};
  if (merged.focusBySubject && typeof merged.focusBySubject === 'object') {
    for (const [k, v] of Object.entries(merged.focusBySubject)) {
      const valid = sanitizeSubject(k);
      if (valid && typeof v === 'number') {
        cleanFocusBySubject[valid] = v;
      }
    }
  }
  merged.focusBySubject = cleanFocusBySubject;
  return merged;
}

function loadInitialProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROFILE);
    return sanitizeProfile(raw ? JSON.parse(raw) : {});
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

function loadInitialExams(): ExamsData {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EXAMS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function loadInitialMistakes(): MistakeItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MISTAKES);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((m: MistakeItem) => Boolean(sanitizeSubject(m?.subject)))
      : [];
  } catch {
    return [];
  }
}

function loadInitialMaterials(): MaterialItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MATERIALS);
    const parsed: MaterialItem[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((m) => Boolean(sanitizeSubject(m?.subject)))
      : [];
    const profile = loadInitialProfile();
    const sources = profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
    if (sources.length > 0) {
      const snap = getBundledDriveSnapshotResult(sources);
      const existingIds = new Set(list.map((m) => m.id));
      const missingSnapMaterials = snap.materials.filter((m) => !existingIds.has(m.id));
      if (missingSnapMaterials.length > 0) {
        return [...missingSnapMaterials, ...list];
      }
    }
    return list;
  } catch {
    return [];
  }
}

function loadInitialMaterialFolders(): MaterialFolder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MATERIAL_FOLDERS);
    const parsed: MaterialFolder[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed)
      ? parsed.map((f) => ({ ...f, subject: sanitizeSubject(f.subject) }))
      : [];
    const profile = loadInitialProfile();
    const sources = profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
    if (sources.length > 0) {
      const snap = getBundledDriveSnapshotResult(sources);
      const existingIds = new Set(list.map((f) => f.id));
      const missingSnapFolders = snap.folders.filter((f) => !existingIds.has(f.id));
      const combined = [...missingSnapFolders, ...list];
      return ensureConfiguredDriveRoots(combined, sources);
    }
    return list;
  } catch {
    return [];
  }
}

function loadInitialUniversities(): UniversityTarget[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.UNIVERSITIES);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : DEFAULT_UNIVERSITIES;
    }
    return DEFAULT_UNIVERSITIES;
  } catch {
    return DEFAULT_UNIVERSITIES;
  }
}

function loadInitialSchedule(): WeeklyBlock[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SCHEDULE);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((b: WeeklyBlock) => ({ ...b, subject: sanitizeSubject(b.subject) }))
        : [];
    }
    // Starter weekday school template for immediate usefulness
    return [0, 1, 2, 3, 4].map((wd) => ({
      id: `sch_init_${wd}`,
      weekday: wd,
      title: 'Школа',
      startTime: '08:30',
      endTime: '14:30',
      kind: 'school' as const,
    }));
  } catch {
    return [];
  }
}

function loadInitialCodifier(): CodifierTopic[] {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEYS.CODIFIER);
    if (rawV2 !== null) {
      const parsed = JSON.parse(rawV2);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((t: CodifierTopic) => VALID_SUBJECTS.has(t.subject));
      }
    }
    // Migrate statuses & custom topics from legacy codifier_v1 if present
    const rawLegacy = localStorage.getItem(STORAGE_KEYS.CODIFIER_LEGACY);
    if (rawLegacy !== null) {
      const legacy = JSON.parse(rawLegacy);
      if (Array.isArray(legacy)) {
        const legacyCustom = legacy.filter((t: CodifierTopic) => t.custom);
        const migratedDefaults = DEFAULT_CODIFIER_TOPICS.map((def) => {
          const match = legacy.find(
            (old: CodifierTopic) =>
              old.subject === def.subject &&
              ((old.egeTaskNums && def.egeTaskNums && old.egeTaskNums === def.egeTaskNums) ||
                old.title.toLowerCase() === def.title.toLowerCase())
          );
          return match ? { ...def, status: match.status } : def;
        });
        return [...migratedDefaults, ...legacyCustom];
      }
    }
    return DEFAULT_CODIFIER_TOPICS;
  } catch {
    return DEFAULT_CODIFIER_TOPICS;
  }
}

function loadInitialFocus(): FocusState {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEYS.FOCUS) || '{}');
    const duration = s.duration || 25 * 60;
    let remaining = s.remaining || duration;
    let running = Boolean(s.running);
    let startedAt = s.startedAt || null;

    if (running && startedAt) {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      if (duration - elapsed <= 0) {
        running = false;
        startedAt = null;
        remaining = duration;
      } else {
        remaining = duration - elapsed;
      }
    }

    return {
      duration,
      remaining,
      running,
      startedAt,
      totalSessions: s.totalSessions || 0,
      totalMinutes: s.totalMinutes || 0,
      subject: s.subject || null,
      lessonId: s.lessonId || null,
      lessonTitle: s.lessonTitle || null,
    };
  } catch {
    return {
      duration: 25 * 60,
      remaining: 25 * 60,
      running: false,
      startedAt: null,
      totalSessions: 0,
      totalMinutes: 0,
      subject: null,
      lessonId: null,
      lessonTitle: null,
    };
  }
}

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function usePlannerStore() {
  const [lessons, setLessons] = useState<Lesson[]>(loadInitialLessons);
  const [profile, setProfile] = useState<UserProfile>(loadInitialProfile);
  const [exams, setExams] = useState<ExamsData>(loadInitialExams);
  const [mistakes, setMistakes] = useState<MistakeItem[]>(loadInitialMistakes);
  const [materials, setMaterials] = useState<MaterialItem[]>(loadInitialMaterials);
  const [materialFolders, setMaterialFolders] = useState<MaterialFolder[]>(loadInitialMaterialFolders);
  const [universities, setUniversities] = useState<UniversityTarget[]>(loadInitialUniversities);
  const [scheduleBlocks, setScheduleBlocks] = useState<WeeklyBlock[]>(loadInitialSchedule);
  const [codifierTopics, setCodifierTopics] = useState<CodifierTopic[]>(loadInitialCodifier);
  const [focus, setFocus] = useState<FocusState>(loadInitialFocus);
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [winterMode, setWinterMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.WINTER) === '1';
    } catch {
      return false;
    }
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.SOUND) === '1';
    } catch {
      return false;
    }
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confettiKey, setConfettiKey] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sheetsSyncError, setSheetsSyncError] = useState<string | null>(null);
  const [sheetsScriptVersionOutdated, setSheetsScriptVersionOutdated] = useState(false);
  const [pendingSheetOpsCount, setPendingSheetOpsCount] = useState<number>(
    () => loadPendingSheetOps().length
  );
  const [isDriveSyncing, setIsDriveSyncing] = useState(false);
  const [driveSyncError, setDriveSyncError] = useState<string | null>(null);
  const [driveNeedsAuth, setDriveNeedsAuth] = useState(true);
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const lessonsRef = useRef(lessons);
  lessonsRef.current = lessons;
  const examsRef = useRef(exams);
  examsRef.current = exams;
  const isSyncingRef = useRef(false);
  const isPushingSheetsRef = useRef(false);
  const sheetsScriptVersionOutdatedRef = useRef(false);
  const scriptOutdatedToastShownRef = useRef(false);
  const inFlightPushIdsRef = useRef<Set<string>>(new Set());
  const pendingSheetOpsRef = useRef<SheetSyncOperation[]>(loadPendingSheetOps());
  const flushTimerRef = useRef<number | null>(null);
  const lastAutoSyncRef = useRef(0);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user) => {
        setDriveNeedsAuth(false);
        setDriveUserEmail(user.email || user.displayName || 'Google');
      },
      () => {
        setDriveNeedsAuth(true);
        setDriveUserEmail(null);
      }
    );
    return () => unsub();
  }, []);

  // Sync theme on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
  }, [theme]);

  // Sync winter theme on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('winter-theme', winterMode);
    localStorage.setItem(STORAGE_KEYS.WINTER, winterMode ? '1' : '0');
  }, [winterMode]);

  // Persist lessons
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.LESSONS, JSON.stringify(lessons));
    } catch (e) {
      console.error(e);
    }
  }, [lessons]);

  // Persist profile
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(profile));
    } catch (e) {
      console.error(e);
    }
  }, [profile]);

  // Persist exams
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.EXAMS, JSON.stringify(exams));
    } catch (e) {
      console.error(e);
    }
  }, [exams]);

  // Persist mistakes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MISTAKES, JSON.stringify(mistakes));
    } catch (e) {
      console.error(e);
    }
  }, [mistakes]);

  // Persist materials
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MATERIALS, JSON.stringify(materials));
    } catch (e) {
      console.error(e);
    }
  }, [materials]);

  // Persist material folders
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MATERIAL_FOLDERS, JSON.stringify(materialFolders));
    } catch (e) {
      console.error(e);
    }
  }, [materialFolders]);

  // Persist universities
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.UNIVERSITIES, JSON.stringify(universities));
    } catch (e) {
      console.error(e);
    }
  }, [universities]);

  // Persist weekly schedule
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SCHEDULE, JSON.stringify(scheduleBlocks));
    } catch (e) {
      console.error(e);
    }
  }, [scheduleBlocks]);

  // Persist codifier topics
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CODIFIER, JSON.stringify(codifierTopics));
    } catch (e) {
      console.error(e);
    }
  }, [codifierTopics]);

  // Persist focus
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.FOCUS, JSON.stringify(focus));
    } catch (e) {
      console.error(e);
    }
  }, [focus]);

  const showToast = useCallback(
    (message: string, opts?: { type?: ToastItem['type']; onUndo?: () => void; duration?: number }) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, message, type: opts?.type || 'info', onUndo: opts?.onUndo }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, opts?.duration || (opts?.onUndo ? 5200 : 2800));
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const toggleWinterMode = useCallback(() => {
    setWinterMode((prev) => {
      const next = !prev;
      showToast(
        next ? 'Новогодняя зимняя тема включена' : 'Зимняя тема выключена',
        { type: next ? 'success' : 'info' }
      );
      return next;
    });
  }, [showToast]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_KEYS.SOUND, next ? '1' : '0');
      if (next) playSound('check', true);
      return next;
    });
  }, []);

  // Focus timer ticking
  useEffect(() => {
    if (!focus.running || !focus.startedAt) return;
    const interval = window.setInterval(() => {
      setFocus((prev) => {
        if (!prev.running || !prev.startedAt) return prev;
        const elapsed = Math.floor((Date.now() - prev.startedAt) / 1000);
        const rem = prev.duration - elapsed;
        if (rem <= 0) {
          const minutes = Math.round(prev.duration / 60);
          const nextSessions = prev.totalSessions + 1;
          const nextMinutes = prev.totalMinutes + minutes;

          setProfile((prof) => {
            const nextBySubj = { ...(prof.focusBySubject || {}) };
            if (prev.subject) {
              nextBySubj[prev.subject] = (nextBySubj[prev.subject] || 0) + minutes;
            }
            return {
              ...prof,
              focusSessions: nextSessions,
              focusMinutes: nextMinutes,
              focusBySubject: nextBySubj,
            };
          });

          playSound('success', soundRef.current);
          setConfettiKey((k) => k + 1);
          showToast(`Фокус-сессия (${minutes} мин) завершена!`, { type: 'success' });

          return {
            ...prev,
            running: false,
            startedAt: null,
            remaining: prev.duration,
            totalSessions: nextSessions,
            totalMinutes: nextMinutes,
          };
        }
        return { ...prev, remaining: rem };
      });
    }, 250);
    return () => window.clearInterval(interval);
  }, [focus.running, focus.startedAt, showToast]);

  const toggleFocus = useCallback(() => {
    setFocus((prev) => {
      if (prev.running) {
        return { ...prev, running: false, startedAt: null };
      }
      playSound('tick', soundRef.current);
      return {
        ...prev,
        running: true,
        startedAt: Date.now() - (prev.duration - prev.remaining) * 1000,
      };
    });
  }, []);

  const resetFocus = useCallback(() => {
    setFocus((prev) => ({
      ...prev,
      running: false,
      startedAt: null,
      remaining: prev.duration,
    }));
  }, []);

  const setFocusPreset = useCallback((minutes: number) => {
    setFocus((prev) => {
      if (prev.running) return prev;
      return {
        ...prev,
        duration: minutes * 60,
        remaining: minutes * 60,
      };
    });
  }, []);

  const setFocusSubject = useCallback((subject: SubjectKey | null) => {
    setFocus((prev) => {
      if (prev.running) return prev;
      return { ...prev, subject };
    });
  }, []);

  const startFocusForLesson = useCallback(
    (lesson: Lesson) => {
      setFocus((prev) => ({
        ...prev,
        subject: lesson.subjects[0] || prev.subject,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        running: true,
        startedAt: Date.now() - (prev.duration - prev.remaining) * 1000,
      }));
      playSound('tick', soundRef.current);
      showToast(`Фокус запущен: ${lesson.title}`, { type: 'success' });
    },
    [showToast]
  );

  const clearFocusLesson = useCallback(() => {
    setFocus((prev) => ({ ...prev, lessonId: null, lessonTitle: null }));
  }, []);

  const flushPendingSheetOps = useCallback(
    async (scriptUrlOverride?: string, csvUrlOverride?: string): Promise<number> => {
      const curProfile = profileRef.current;
      const scriptUrl = (
        scriptUrlOverride !== undefined ? scriptUrlOverride : curProfile.sheetsAppsScriptUrl || ''
      ).trim();
      const batch = pendingSheetOpsRef.current;
      if (!scriptUrl || batch.length === 0 || isPushingSheetsRef.current) {
        return 0;
      }
      if (sheetsScriptVersionOutdatedRef.current) {
        setSheetsSyncError(
          'В Google Таблице запущен старый Apps Script — обновите код и развёртывание, чтобы избежать дубликатов.'
        );
        return 0;
      }

      isPushingSheetsRef.current = true;
      const snapshot = batch.slice();
      snapshot.forEach((op) => inFlightPushIdsRef.current.add(op.syncId));
      const remainingAtStart: SheetSyncOperation[] = [];
      pendingSheetOpsRef.current = remainingAtStart;
      savePendingSheetOps(remainingAtStart);
      setPendingSheetOpsCount(0);

      try {
        const gid = extractSheetGid(
          csvUrlOverride !== undefined ? csvUrlOverride : curProfile.sheetsCsvUrl
        );
        const { applied, version } = await pushSheetBatchViaAppsScript(scriptUrl, gid, snapshot);
        lastAutoSyncRef.current = Date.now();

        if (!version || version < MIN_SAFE_SCRIPT_VERSION) {
          sheetsScriptVersionOutdatedRef.current = true;
          setSheetsScriptVersionOutdated(true);
        } else {
          sheetsScriptVersionOutdatedRef.current = false;
          setSheetsScriptVersionOutdated(false);
        }

        const hasUpsertOps = snapshot.some(
          (op) => op.op === 'upsert_lesson' || op.op === 'upsert_exam'
        );
        if (hasUpsertOps && applied === 0) {
          throw new Error(
            'Apps Script не применил изменения в таблице. Обновите код Apps Script из настроек и создайте новое развёртывание.'
          );
        }

        const pushedLessonIds = new Set(
          snapshot.filter((op) => op.op === 'upsert_lesson').map((op) => op.syncId)
        );
        const deletedLessonIds = new Set(
          snapshot.filter((op) => op.op === 'delete_lesson').map((op) => op.syncId)
        );
        const pushedExamIds = new Set(
          snapshot.filter((op) => op.op === 'upsert_exam').map((op) => op.syncId)
        );
        const deletedExamIds = new Set(
          snapshot.filter((op) => op.op === 'delete_exam').map((op) => op.syncId)
        );

        if (pushedLessonIds.size > 0) {
          setLessons((prev) =>
            prev.map((l) => {
              const sid = l.sheetRowId || l.id;
              if (!pushedLessonIds.has(sid) && !pushedLessonIds.has(l.id)) return l;
              return {
                ...l,
                source: 'sheet',
                sheetRowId: sid,
              };
            })
          );
        }

        if (pushedExamIds.size > 0) {
          setExams((prev) => {
            const next: ExamsData = { ...prev };
            for (const key of ['russian', 'math', 'physics', 'informatics'] as ExamSubjectKey[]) {
              const st = next[key];
              if (!st) continue;
              next[key] = {
                ...st,
                attempts: st.attempts.map((a) => {
                  const sid = a.sheetRowId || a.id;
                  if (!pushedExamIds.has(sid) && !pushedExamIds.has(a.id)) return a;
                  return {
                    ...a,
                    source: 'sheet',
                    sheetRowId: sid,
                  };
                }),
              };
            }
            return next;
          });
        }

        setSheetsSyncError(null);
        setProfile((prev) => ({
          ...prev,
          sheetsLastSyncAt: Date.now(),
          deletedSheetLessonIds: (prev.deletedSheetLessonIds || []).filter(
            (id) => !deletedLessonIds.has(id)
          ),
          deletedSheetExamIds: (prev.deletedSheetExamIds || []).filter(
            (id) => !deletedExamIds.has(id)
          ),
        }));
        return applied;
      } catch (err) {
        // Restore failed batch before any newly queued ops
        const mergedBack = [...snapshot];
        for (const newer of pendingSheetOpsRef.current) {
          const idx = mergedBack.findIndex((x) => x.syncId === newer.syncId);
          if (idx >= 0) mergedBack[idx] = newer;
          else mergedBack.push(newer);
        }
        pendingSheetOpsRef.current = mergedBack;
        savePendingSheetOps(mergedBack);
        setPendingSheetOpsCount(mergedBack.length);
        const msg =
          err instanceof Error ? err.message : 'Ошибка записи изменений в Google Таблицу';
        setSheetsSyncError(msg);
        return 0;
      } finally {
        snapshot.forEach((op) => inFlightPushIdsRef.current.delete(op.syncId));
        isPushingSheetsRef.current = false;
      }
    },
    []
  );

  const enqueueSheetOps = useCallback(
    (ops: SheetSyncOperation[]) => {
      if (!ops.length) return;
      lastAutoSyncRef.current = Date.now();
      const scriptUrl = (profileRef.current.sheetsAppsScriptUrl || '').trim();
      if (!scriptUrl) return;

      const next = pendingSheetOpsRef.current.slice();
      for (const op of ops) {
        const idx = next.findIndex((item) => item.syncId === op.syncId);
        if (idx >= 0) {
          const existing = next[idx];
          next[idx] = {
            ...op,
            matchTitle: existing.matchTitle || op.matchTitle,
            matchDate: existing.matchDate || op.matchDate,
          };
        } else {
          next.push(op);
        }
      }
      pendingSheetOpsRef.current = next;
      savePendingSheetOps(next);
      setPendingSheetOpsCount(next.length);

      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
      flushTimerRef.current = window.setTimeout(() => {
        flushTimerRef.current = null;
        void flushPendingSheetOps();
      }, 350);
    },
    [flushPendingSheetOps]
  );

  // Lessons operations
  const addLesson = useCallback(
    (data: Omit<Lesson, 'id' | 'status' | 'createdAt'>) => {
      const created: Lesson = {
        ...data,
        id: generateId('l'),
        status: 'planned',
        createdAt: Date.now(),
      };
      setLessons((prev) => [created, ...prev]);
      if (!created.isDemo) {
        enqueueSheetOps([buildLessonSyncOp('upsert_lesson', created)]);
      }
      showToast('Урок добавлен', { type: 'success' });
      return created;
    },
    [enqueueSheetOps, showToast]
  );

  const updateLesson = useCallback(
    (id: string, patch: Partial<Lesson>) => {
      const current = lessonsRef.current.find((l) => l.id === id);
      setLessons((prev) =>
        prev.map((l) => (l.id === id ? { ...withSheetBaselineSnapshot(l), ...patch } : l))
      );
      if (current && !current.isDemo) {
        const base = withSheetBaselineSnapshot(current);
        const updated: Lesson = { ...base, ...patch };
        enqueueSheetOps([buildLessonSyncOp('upsert_lesson', updated)]);
      }
    },
    [enqueueSheetOps]
  );

  const toggleLesson = useCallback(
    (id: string) => {
      const current = lessonsRef.current.find((l) => l.id === id);
      if (current && !current.isDemo) {
        const base = withSheetBaselineSnapshot(current);
        const becomingDone = base.status !== 'done';
        const updated: Lesson = {
          ...base,
          status: becomingDone ? 'done' : 'planned',
          completedAt: becomingDone ? new Date().toISOString() : undefined,
        };
        enqueueSheetOps([buildLessonSyncOp('upsert_lesson', updated)]);
      }

      setLessons((prev) => {
        const target = prev.find((l) => l.id === id);
        if (!target) return prev;
        const becomingDone = target.status !== 'done';

        const next = prev.map((l) =>
          l.id === id
            ? {
                ...withSheetBaselineSnapshot(l),
                status: becomingDone ? ('done' as const) : ('planned' as const),
                completedAt: becomingDone ? new Date().toISOString() : undefined,
              }
            : l
        );

        setProfile((p) => ({
          ...p,
          totalDone: Math.max(0, p.totalDone + (becomingDone ? 1 : -1)),
        }));

        if (becomingDone) {
          playSound('success', soundRef.current);
          const t = todayISO();
          const todayItems = next.filter((x) => x.date === t);
          if (
            todayItems.length > 0 &&
            todayItems.every((x) => x.status === 'done') &&
            localStorage.getItem(STORAGE_KEYS.LAST_CONFETTI) !== t
          ) {
            localStorage.setItem(STORAGE_KEYS.LAST_CONFETTI, t);
            setConfettiKey((k) => k + 1);
            showToast('Все уроки на сегодня выполнены!', { type: 'success' });
          }
        }
        return next;
      });
    },
    [enqueueSheetOps, showToast]
  );

  const removeLesson = useCallback(
    (id: string) => {
      const target = lessonsRef.current.find((l) => l.id === id);
      const remaining = lessonsRef.current.filter((l) => l.id !== id);
      const isSharedId = (candidate?: string) =>
        Boolean(
          candidate &&
            remaining.some((l) => l.id === candidate || l.sheetRowId === candidate)
        );
      const trackedIds = target
        ? [target.id, target.sheetRowId].filter(
            (x): x is string => Boolean(x) && !isSharedId(x)
          )
        : [id];

      if (
        trackedIds.length > 0 &&
        target &&
        (target.source === 'sheet' || target.id.startsWith('sheet-'))
      ) {
        setProfile((prev) => ({
          ...prev,
          deletedSheetLessonIds: Array.from(
            new Set([...(prev.deletedSheetLessonIds || []), ...trackedIds])
          ).slice(-200),
        }));
      }
      if (target && !target.isDemo) {
        enqueueSheetOps([buildLessonSyncOp('delete_lesson', target)]);
      }

      setLessons((prev) => {
        const backup = prev;
        const next = prev.filter((l) => l.id !== id);
        showToast('Урок удалён', {
          type: 'info',
          onUndo: () => {
            setLessons(backup);
            if (target) {
              setProfile((p) => ({
                ...p,
                deletedSheetLessonIds: (p.deletedSheetLessonIds || []).filter(
                  (x) => !trackedIds.includes(x)
                ),
              }));
              if (!target.isDemo) {
                enqueueSheetOps([buildLessonSyncOp('upsert_lesson', target)]);
              }
            }
          },
        });
        return next;
      });
    },
    [enqueueSheetOps, showToast]
  );

  const postponeLesson = useCallback(
    (id: string, days = 1) => {
      const target = lessonsRef.current.find((l) => l.id === id);
      if (target) {
        const base = withSheetBaselineSnapshot(target);
        const anchor = base.date && base.date >= todayISO() ? base.date : todayISO();
        const newDate = addDays(anchor, days);
        if (!base.isDemo) {
          enqueueSheetOps([buildLessonSyncOp('upsert_lesson', { ...base, date: newDate })]);
        }
      }
      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          const base = withSheetBaselineSnapshot(l);
          const anchor = base.date && base.date >= todayISO() ? base.date : todayISO();
          const newDate = addDays(anchor, days);
          showToast(`Перенесено на ${formatDate(newDate)}`, { type: 'info' });
          return { ...base, date: newDate };
        })
      );
    },
    [enqueueSheetOps, showToast]
  );

  const moveLessonToDate = useCallback(
    (id: string, date: string, status?: 'planned' | 'done', startTime?: string | null) => {
      const target = lessonsRef.current.find((l) => l.id === id);
      if (target) {
        const base = withSheetBaselineSnapshot(target);
        const nextStatus = status ?? base.status;
        const nextTime =
          startTime === null ? undefined : startTime !== undefined ? startTime : base.startTime;
        const updated: Lesson = {
          ...base,
          date,
          startTime: nextTime,
          status: nextStatus,
          completedAt:
            nextStatus === 'done'
              ? base.completedAt || new Date().toISOString()
              : undefined,
        };
        if (!updated.isDemo) {
          enqueueSheetOps([buildLessonSyncOp('upsert_lesson', updated)]);
        }
      }

      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          const base = withSheetBaselineSnapshot(l);
          const nextStatus = status ?? base.status;
          const nextTime =
            startTime === null ? undefined : startTime !== undefined ? startTime : base.startTime;
          return {
            ...base,
            date,
            startTime: nextTime,
            status: nextStatus,
            completedAt:
              nextStatus === 'done'
                ? base.completedAt || new Date().toISOString()
                : undefined,
          };
        })
      );
      if (date) {
        const timeSuffix = startTime && startTime !== null ? ` в ${startTime}` : '';
        showToast(`Перенесено на ${formatDate(date)}${timeSuffix}`, { type: 'info' });
      }
    },
    [enqueueSheetOps, showToast]
  );

  const duplicateLesson = useCallback(
    (id: string) => {
      const src = lessonsRef.current.find((x) => x.id === id);
      if (!src) return;
      const copy: Lesson = {
        ...src,
        id: generateId('copy'),
        source: undefined,
        sheetRowId: undefined,
        sheetStatus: undefined,
        sheetBaseline: undefined,
        isDemo: false,
        status: 'planned',
        completedAt: undefined,
        createdAt: Date.now(),
        subtasks: (src.subtasks || []).map((s) => ({ text: s.text, done: false })),
        files: (src.files || []).slice(),
      };
      setLessons((prev) => [copy, ...prev]);
      enqueueSheetOps([buildLessonSyncOp('upsert_lesson', copy)]);
      showToast('Урок дублирован', { type: 'success' });
    },
    [enqueueSheetOps, showToast]
  );

  const scheduleReview = useCallback(
    (lesson: Lesson, daysOffset: number) => {
      const reviewDate = addDays(todayISO(), daysOffset);
      const copy: Lesson = {
        ...lesson,
        id: generateId('rev'),
        source: undefined,
        sheetRowId: undefined,
        sheetStatus: undefined,
        sheetBaseline: undefined,
        isDemo: false,
        title: lesson.title.startsWith('Повторение:') ? lesson.title : `Повторение: ${lesson.title}`,
        date: reviewDate,
        status: 'planned',
        completedAt: undefined,
        reviewInterval: daysOffset,
        createdAt: Date.now(),
        subtasks: (lesson.subtasks || []).map((s) => ({ text: s.text, done: false })),
        files: (lesson.files || []).slice(),
      };
      setLessons((prev) => [copy, ...prev]);
      enqueueSheetOps([buildLessonSyncOp('upsert_lesson', copy)]);
      showToast(`Повторение запланировано на ${formatDate(reviewDate)} (+${daysOffset} дн.)`, {
        type: 'success',
      });
    },
    [enqueueSheetOps, showToast]
  );

  const toggleSubtask = useCallback(
    (lessonId: string, idx: number) => {
      const target = lessonsRef.current.find((l) => l.id === lessonId);
      if (target && target.subtasks[idx] && !target.isDemo) {
        const base = withSheetBaselineSnapshot(target);
        const nextSubtasks = base.subtasks.map((st, i) =>
          i === idx ? { ...st, done: !st.done } : st
        );
        enqueueSheetOps([buildLessonSyncOp('upsert_lesson', { ...base, subtasks: nextSubtasks })]);
      }
      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== lessonId || !l.subtasks[idx]) return l;
          const base = withSheetBaselineSnapshot(l);
          const nextSubtasks = base.subtasks.map((st, i) =>
            i === idx ? { ...st, done: !st.done } : st
          );
          if (!base.subtasks[idx].done) playSound('tick', soundRef.current);
          return { ...base, subtasks: nextSubtasks };
        })
      );
    },
    [enqueueSheetOps]
  );

  const addSubtask = useCallback(
    (lessonId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const target = lessonsRef.current.find((l) => l.id === lessonId);
      if (target && !target.isDemo) {
        const base = withSheetBaselineSnapshot(target);
        const nextSubtasks = [...base.subtasks, { text: trimmed, done: false }];
        enqueueSheetOps([buildLessonSyncOp('upsert_lesson', { ...base, subtasks: nextSubtasks })]);
      }
      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== lessonId) return l;
          const base = withSheetBaselineSnapshot(l);
          return { ...base, subtasks: [...base.subtasks, { text: trimmed, done: false }] };
        })
      );
    },
    [enqueueSheetOps]
  );

  const reorderLessons = useCallback(
    (srcId: string, dstId: string) => {
      if (srcId === dstId) return;
      setLessons((prev) => {
        const list = prev.slice();
        const srcIdx = list.findIndex((x) => x.id === srcId);
        const dstIdx = list.findIndex((x) => x.id === dstId);
        if (srcIdx < 0 || dstIdx < 0) return prev;
        const [moved] = list.splice(srcIdx, 1);
        list.splice(dstIdx, 0, moved);
        return list.map((l, i) => ({ ...l, createdAt: Date.now() + i }));
      });
      showToast('Порядок обновлён', { type: 'info' });
    },
    [showToast]
  );

  const postponeAllOverdue = useCallback(() => {
    const t = todayISO();
    const ops: SheetSyncOperation[] = [];
    let count = 0;
    setLessons((prev) =>
      prev.map((l) => {
        if (l.status !== 'done' && l.date && l.date < t) {
          count++;
          const base = withSheetBaselineSnapshot(l);
          const updated = { ...base, date: t };
          if (!updated.isDemo) ops.push(buildLessonSyncOp('upsert_lesson', updated));
          return updated;
        }
        return l;
      })
    );
    if (ops.length > 0) enqueueSheetOps(ops);
    if (count > 0) showToast(`Перенесено на сегодня: ${count}`, { type: 'success' });
  }, [enqueueSheetOps, showToast]);

  const distributeOverdue = useCallback(() => {
    const t = todayISO();
    const current = lessonsRef.current;
    const overdue = current.filter((l) => l.status !== 'done' && l.date && l.date < t);
    if (!overdue.length) return;

    const cap = profile.dailyCapacityMinutes || 180;
    const dayMinutes = new Map<string, number>();
    current.forEach((l) => {
      if (l.status !== 'done' && l.date && l.date >= t) {
        dayMinutes.set(l.date, (dayMinutes.get(l.date) || 0) + (Number(l.duration) || 30));
      }
    });

    const allScheduledLessons = current.filter((l) => l.status !== 'done' && l.date && l.date >= t);
    const assignments = new Map<string, { date: string; startTime?: string }>();
    overdue.forEach((l) => {
      const dur = Number(l.duration) || 35;
      let dayOffset = 0;
      while (dayOffset < 14) {
        const candidate = addDays(t, dayOffset);
        const used = dayMinutes.get(candidate) || 0;
        if (used + dur <= cap || dayOffset === 13) {
          const freeWins = computeFreeWindowsForDate(
            candidate,
            scheduleBlocks,
            allScheduledLessons,
            Math.min(35, dur)
          );
          const matchedWin = freeWins.find((w) => w.durationMin >= dur);
          const matchedStart = matchedWin ? minutesToHHMM(matchedWin.startMin) : l.startTime;

          assignments.set(l.id, { date: candidate, startTime: matchedStart });
          dayMinutes.set(candidate, used + dur);
          allScheduledLessons.push({ ...l, date: candidate, startTime: matchedStart });
          break;
        }
        dayOffset++;
      }
    });

    const ops: SheetSyncOperation[] = [];
    setLessons((prev) =>
      prev.map((l) => {
        const assign = assignments.get(l.id);
        if (!assign) return l;
        const base = withSheetBaselineSnapshot(l);
        const updated = { ...base, date: assign.date, startTime: assign.startTime };
        if (!updated.isDemo) ops.push(buildLessonSyncOp('upsert_lesson', updated));
        return updated;
      })
    );
    if (ops.length > 0) enqueueSheetOps(ops);
    showToast(`Умное распределение: ${overdue.length} просроч. уроков разнесены по свободным окнам`, {
      type: 'success',
    });
  }, [enqueueSheetOps, profile.dailyCapacityMinutes, scheduleBlocks, showToast]);

  const deleteAllDone = useCallback(() => {
    const doneList = lessonsRef.current.filter((l) => l.status === 'done');
    if (!doneList.length) return;
    const deletedTracked = doneList
      .filter((l) => l.source === 'sheet' || l.id.startsWith('sheet-'))
      .flatMap((l) => [l.id, l.sheetRowId].filter((x): x is string => Boolean(x)));
    if (deletedTracked.length > 0) {
      setProfile((prev) => ({
        ...prev,
        deletedSheetLessonIds: Array.from(
          new Set([...(prev.deletedSheetLessonIds || []), ...deletedTracked])
        ).slice(-200),
      }));
    }
    const delOps = doneList.filter((l) => !l.isDemo).map((l) => buildLessonSyncOp('delete_lesson', l));
    if (delOps.length > 0) enqueueSheetOps(delOps);

    setLessons((prev) => {
      const backup = prev;
      showToast(`Удалено выполненных: ${doneList.length}`, {
        type: 'info',
        onUndo: () => {
          setLessons(backup);
          if (deletedTracked.length > 0) {
            setProfile((p) => ({
              ...p,
              deletedSheetLessonIds: (p.deletedSheetLessonIds || []).filter(
                (x) => !deletedTracked.includes(x)
              ),
            }));
          }
          const restoreOps = doneList
            .filter((l) => !l.isDemo)
            .map((l) => buildLessonSyncOp('upsert_lesson', l));
          if (restoreOps.length > 0) enqueueSheetOps(restoreOps);
        },
      });
      return prev.filter((l) => l.status !== 'done');
    });
  }, [enqueueSheetOps, showToast]);

  const deleteAllLessons = useCallback(() => {
    const all = lessonsRef.current;
    if (!all.length) return;
    const deletedTracked = all
      .filter((l) => l.source === 'sheet' || l.id.startsWith('sheet-'))
      .flatMap((l) => [l.id, l.sheetRowId].filter((x): x is string => Boolean(x)));
    if (deletedTracked.length > 0) {
      setProfile((prev) => ({
        ...prev,
        deletedSheetLessonIds: Array.from(
          new Set([...(prev.deletedSheetLessonIds || []), ...deletedTracked])
        ).slice(-200),
      }));
    }
    const delOps = all.filter((l) => !l.isDemo).map((l) => buildLessonSyncOp('delete_lesson', l));
    if (delOps.length > 0) enqueueSheetOps(delOps);

    setLessons((prev) => {
      if (!prev.length) return prev;
      const backup = prev;
      showToast(`Удалено уроков: ${prev.length}`, {
        type: 'info',
        onUndo: () => {
          setLessons(backup);
          if (deletedTracked.length > 0) {
            setProfile((p) => ({
              ...p,
              deletedSheetLessonIds: (p.deletedSheetLessonIds || []).filter(
                (x) => !deletedTracked.includes(x)
              ),
            }));
          }
          const restoreOps = all
            .filter((l) => !l.isDemo)
            .map((l) => buildLessonSyncOp('upsert_lesson', l));
          if (restoreOps.length > 0) enqueueSheetOps(restoreOps);
        },
      });
      return [];
    });
  }, [enqueueSheetOps, showToast]);

  const clearDemo = useCallback(() => {
    setLessons((prev) => prev.filter((l) => !l.isDemo));
    showToast('Демо-уроки убраны', { type: 'info' });
  }, [showToast]);

  const importLessonsMerge = useCallback(
    (incoming: Lesson[]) => {
      let added: Lesson[] = [];
      setLessons((prev) => {
        const seenIds = new Set(prev.map((l) => l.id));
        const keys = new Set(prev.map((l) => `${l.title}|${l.date || ''}`.toLowerCase()));
        added = incoming.filter((l) => {
          const k = `${l.title}|${l.date || ''}`.toLowerCase();
          if (seenIds.has(l.id) || keys.has(k)) return false;
          seenIds.add(l.id);
          keys.add(k);
          return true;
        });
        return [...prev, ...added];
      });
      if (added.length > 0) {
        enqueueSheetOps(added.filter((l) => !l.isDemo).map((l) => buildLessonSyncOp('upsert_lesson', l)));
      }
      showToast(`Импортировано уроков: ${added.length}`, { type: 'success' });
    },
    [enqueueSheetOps, showToast]
  );

  const importExamsMerge = useCallback(
    (incoming: MappedSheetExam[]) => {
      if (!incoming.length) return 0;
      const addedOps: SheetSyncOperation[] = [];
      setExams((prev) => {
        const next: ExamsData = { ...prev };
        for (const item of incoming) {
          const cur = next[item.subject] || { attempts: [], goal: null };
          const dup = cur.attempts.some(
            (a) =>
              a.date === item.attempt.date &&
              a.secondary === item.attempt.secondary &&
              a.note.toLowerCase() === item.attempt.note.toLowerCase()
          );
          if (!dup) {
            addedOps.push(buildExamSyncOp('upsert_exam', item.subject, item.attempt));
            next[item.subject] = {
              ...cur,
              attempts: [...cur.attempts, item.attempt],
            };
          }
        }
        return next;
      });
      if (addedOps.length > 0) {
        enqueueSheetOps(addedOps);
        showToast(`Импортировано пробников: ${addedOps.length}`, { type: 'success' });
      }
      return addedOps.length;
    },
    [enqueueSheetOps, showToast]
  );

  // Google Sheets two-way sync (Apps Script read/write + CSV fallback + 3-way merge)
  const syncSheets = useCallback(
    async (
      silent = false,
      urlOverride?: string,
      examsUrlOverride?: string,
      scriptUrlOverride?: string
    ) => {
      if (isSyncingRef.current) return;
      const curProfile = profileRef.current;
      const rawUrl =
        urlOverride !== undefined
          ? urlOverride
          : curProfile.sheetsCsvUrl !== undefined
            ? curProfile.sheetsCsvUrl
            : DEFAULT_SHEETS_CSV_URL;
      const rawExamsUrl =
        examsUrlOverride !== undefined
          ? examsUrlOverride
          : curProfile.sheetsExamsCsvUrl || '';
      const scriptUrl = (
        scriptUrlOverride !== undefined
          ? scriptUrlOverride
          : curProfile.sheetsAppsScriptUrl || ''
      ).trim();

      const url = normalizeGoogleSheetsCsvUrl(rawUrl);
      const examsUrl = normalizeGoogleSheetsCsvUrl(rawExamsUrl);

      if (!scriptUrl && !url && !examsUrl) {
        if (!silent) showToast('Укажите ссылку на Google Таблицу в настройках', { type: 'warning' });
        return;
      }

      isSyncingRef.current = true;
      setIsSyncing(true);
      try {
        // Wait for any in-flight push before reading, then flush pending local edits first
        if (isPushingSheetsRef.current) {
          for (let w = 0; w < 30 && isPushingSheetsRef.current; w++) {
            await new Promise((r) => window.setTimeout(r, 150));
          }
        }
        if (scriptUrl && pendingSheetOpsRef.current.length > 0) {
          if (flushTimerRef.current !== null) {
            window.clearTimeout(flushTimerRef.current);
            flushTimerRef.current = null;
          }
          await flushPendingSheetOps(scriptUrl, rawUrl);
        }

        let sheetLessons: Lesson[] = [];
        let sheetExams: MappedSheetExam[] = [];
        let hasMainSheetSource = false;
        let readViaAppsScript = false;

        if (scriptUrl) {
          try {
            const gid = extractSheetGid(rawUrl);
            const { rows, version } = await fetchGoogleSheetsViaAppsScript(scriptUrl, gid);
            const outdated = !version || version < MIN_SAFE_SCRIPT_VERSION;
            sheetsScriptVersionOutdatedRef.current = outdated;
            setSheetsScriptVersionOutdated(outdated);
            if (outdated && !scriptOutdatedToastShownRef.current) {
              scriptOutdatedToastShownRef.current = true;
              showToast(
                'В Google Таблице старый код Apps Script — автозапись приостановлена. Обновите код и версию развёртывания в Настройках.',
                { type: 'warning', duration: 6000 }
              );
            }
            if (!outdated) {
              scriptOutdatedToastShownRef.current = false;
            }
            sheetLessons = mapSheetRows(rows);
            sheetExams = mapSheetExams(rows);
            hasMainSheetSource = true;
            readViaAppsScript = true;
          } catch (scriptErr) {
            if (!url) throw scriptErr;
            console.warn('Apps Script sheet read failed, falling back to CSV:', scriptErr);
          }
        }

        if (!hasMainSheetSource && url) {
          const text = await fetchGoogleSheetsCsv(url);
          const parsedRows = parseCSV(text);
          sheetLessons = mapSheetRows(parsedRows);
          sheetExams = mapSheetExams(parsedRows);
          hasMainSheetSource = true;
        }

        if (examsUrl && examsUrl !== url) {
          const examText = await fetchGoogleSheetsCsv(examsUrl);
          const extraExams = mapSheetExams(parseCSV(examText), { allowUntypedExamSheet: true });
          const seenEx = new Set(sheetExams.map((e) => e.attempt.id));
          for (const ex of extraExams) {
            if (!seenEx.has(ex.attempt.id)) {
              seenEx.add(ex.attempt.id);
              sheetExams.push(ex);
            }
          }
        }

        const deletedLessonIds = new Set(profileRef.current.deletedSheetLessonIds || []);
        const deletedExamIds = new Set(profileRef.current.deletedSheetExamIds || []);
        const pendingIds = new Set([
          ...pendingSheetOpsRef.current.map((op) => op.syncId),
          ...inFlightPushIdsRef.current,
        ]);

        if (hasMainSheetSource) {
          const rawVisibleSheetLessons = sheetLessons.filter(
            (sl) =>
              !deletedLessonIds.has(sl.id) &&
              !(sl.sheetRowId && deletedLessonIds.has(sl.sheetRowId))
          );
          const { items: visibleSheetLessons } = collapseExactDuplicateLessons(
            rawVisibleSheetLessons,
            { onlyLikelyClones: true }
          );

          // Safety guard: never wipe existing lessons if a sheet read unexpectedly returned 0 rows
          if (sheetLessons.length === 0 && lessonsRef.current.length > 0) {
            if (!silent) {
              showToast(
                'Таблица вернула 0 уроков — локальный список сохранён. Проверьте ссылку и лист (gid).',
                { type: 'warning', duration: 5000 }
              );
            }
          } else setLessons((prev) => {
            const uniquePrev = dedupeLessonsById(prev);
            const matchedOldByIdx = new Map<number, Lesson>();
            const matchedOldIds = new Set<string>();

            // Pass 1: exact sheetRowId match
            visibleSheetLessons.forEach((sl, idx) => {
              if (!sl.sheetRowId) return;
              const old = uniquePrev.find(
                (l) =>
                  !matchedOldIds.has(l.id) &&
                  (l.sheetRowId === sl.sheetRowId || l.id === sl.sheetRowId)
              );
              if (old) {
                matchedOldByIdx.set(idx, old);
                matchedOldIds.add(old.id);
              }
            });

            // Pass 2: exact id match
            visibleSheetLessons.forEach((sl, idx) => {
              if (matchedOldByIdx.has(idx)) return;
              const old = uniquePrev.find((l) => !matchedOldIds.has(l.id) && l.id === sl.id);
              if (old) {
                matchedOldByIdx.set(idx, old);
                matchedOldIds.add(old.id);
              }
            });

            // Pass 3: match any unmatched local/sheet lesson by normalized title + date
            // (skip only when both sides have non-empty DIFFERENT sheetRowIds)
            visibleSheetLessons.forEach((sl, idx) => {
              if (matchedOldByIdx.has(idx)) return;
              const slTitle = normalizeTextForMatch(sl.title);
              if (!slTitle) return;
              const slDate = sl.date || '';
              const old = uniquePrev.find((l) => {
                if (matchedOldIds.has(l.id)) return false;
                if (l.sheetRowId && sl.sheetRowId && l.sheetRowId !== sl.sheetRowId) return false;
                const lTitle = normalizeTextForMatch(l.sheetBaseline?.title ?? l.title);
                const lDate = l.sheetBaseline?.date ?? l.date ?? '';
                return lTitle === slTitle && lDate === slDate;
              });
              if (old) {
                matchedOldByIdx.set(idx, old);
                matchedOldIds.add(old.id);
              }
            });

            // Pass 4: fallback by normalized title + subjects when one side has an empty date
            visibleSheetLessons.forEach((sl, idx) => {
              if (matchedOldByIdx.has(idx)) return;
              const slTitle = normalizeTextForMatch(sl.title);
              if (!slTitle) return;
              const slSubj = lessonSubjectKey(sl);
              const old = uniquePrev.find((l) => {
                if (matchedOldIds.has(l.id)) return false;
                if (l.sheetRowId && sl.sheetRowId && l.sheetRowId !== sl.sheetRowId) return false;
                const lDate = l.sheetBaseline?.date ?? l.date ?? '';
                const slDate = sl.date || '';
                if (lDate && slDate) return false;
                const lTitle = normalizeTextForMatch(l.sheetBaseline?.title ?? l.title);
                return lTitle === slTitle && lessonSubjectKey(l) === slSubj;
              });
              if (old) {
                matchedOldByIdx.set(idx, old);
                matchedOldIds.add(old.id);
              }
            });

            const rawLocals = uniquePrev.filter((l) => {
              if (matchedOldIds.has(l.id)) return false;
              const isPending =
                pendingIds.has(l.id) || Boolean(l.sheetRowId && pendingIds.has(l.sheetRowId));
              if (isPending) return true;
              if (l.id.startsWith('sheet-')) return false;
              return true;
            });
            const mergedSheets = visibleSheetLessons.map((sl, idx) => {
              const old = matchedOldByIdx.get(idx);
              const hasPendingOp = Boolean(
                (old && (pendingIds.has(old.id) || (old.sheetRowId && pendingIds.has(old.sheetRowId)))) ||
                  pendingIds.has(sl.id) ||
                  (sl.sheetRowId && pendingIds.has(sl.sheetRowId))
              );
              const readViaCsvFallback = Boolean(scriptUrl && !readViaAppsScript);
              const preferLocalDone =
                hasPendingOp ||
                readViaCsvFallback ||
                sheetsScriptVersionOutdatedRef.current ||
                Boolean(old && old.sheetRowId && sl.sheetRowId && old.sheetRowId !== sl.sheetRowId);
              return mergeSheetLessonWithLocal(sl, old, { hasPendingOp, preferLocalDone });
            });

            // Collapse any remaining exact duplicate between unmatched locals and mergedSheets
            const mergedIndexByKey = new Map<string, number>();
            mergedSheets.forEach((m, i) => {
              const k = lessonMatchKey(m);
              if (!mergedIndexByKey.has(k)) mergedIndexByKey.set(k, i);
            });
            const locals: Lesson[] = [];
            for (const loc of rawLocals) {
              const k = lessonMatchKey(loc);
              const existingIdx = mergedIndexByKey.get(k);
              if (existingIdx !== undefined && areLikelySyncClones(loc, mergedSheets[existingIdx])) {
                mergedSheets[existingIdx] = mergeTwoDuplicateLessons(mergedSheets[existingIdx], loc);
                continue;
              }
              locals.push(loc);
            }

            const usedIds = new Set(locals.map((l) => l.id));
            const finalSheets = mergedSheets.map((m, idx) => {
              let item = m;
              if (usedIds.has(item.id)) {
                let candidate = visibleSheetLessons[idx].id;
                if (usedIds.has(candidate)) {
                  candidate = `${visibleSheetLessons[idx].id}_r${idx}`;
                }
                item = { ...item, id: candidate };
              }
              usedIds.add(item.id);
              return item;
            });

            return [...locals, ...finalSheets];
          });
        }

        const visibleSheetExams = sheetExams.filter(
          (ex) =>
            !deletedExamIds.has(ex.attempt.id) &&
            !(ex.attempt.sheetRowId && deletedExamIds.has(ex.attempt.sheetRowId))
        );
        const canPruneUnmatchedSheetExams =
          (readViaAppsScript && visibleSheetExams.length > 0) || Boolean(examsUrl);

        if (visibleSheetExams.length > 0 || Boolean(examsUrl) || deletedExamIds.size > 0) {
          setExams((prev) => {
            const next: ExamsData = {};
            const subjectKeys: ExamSubjectKey[] = ['russian', 'math', 'physics', 'informatics'];
            for (const key of subjectKeys) {
              const curState = prev[key] || { attempts: [], goal: null };
              const incomingForSubj = visibleSheetExams
                .filter((item) => item.subject === key)
                .map((item) => item.attempt);
              const matchedExamIds = new Set<string>();
              const mergedIncoming = incomingForSubj.map((inc) => {
                let old = curState.attempts.find(
                  (a) =>
                    !matchedExamIds.has(a.id) &&
                    (a.id === inc.id ||
                      (inc.sheetRowId &&
                        (a.id === inc.sheetRowId || a.sheetRowId === inc.sheetRowId)))
                );
                if (!old) {
                  const incNote = normalizeTextForMatch(inc.note);
                  old = curState.attempts.find(
                    (a) =>
                      !matchedExamIds.has(a.id) &&
                      a.date === inc.date &&
                      normalizeTextForMatch(a.note) === incNote &&
                      a.secondary === inc.secondary
                  );
                }
                if (old) matchedExamIds.add(old.id);
                return mergeSheetExamWithLocal(inc, old);
              });

              const localAttempts = curState.attempts.filter((a) => {
                if (matchedExamIds.has(a.id)) return false;
                const isDeleted =
                  deletedExamIds.has(a.id) || Boolean(a.sheetRowId && deletedExamIds.has(a.sheetRowId));
                if (isDeleted) return false;
                const isPending =
                  pendingIds.has(a.id) || Boolean(a.sheetRowId && pendingIds.has(a.sheetRowId));
                if (isPending) return true;
                if (a.source !== 'sheet' && !a.id.startsWith('sheet-ex-')) return true;
                return !canPruneUnmatchedSheetExams;
              });
              if (localAttempts.length > 0 || mergedIncoming.length > 0 || curState.goal !== null) {
                next[key] = {
                  goal: curState.goal ?? null,
                  attempts: [...localAttempts, ...mergedIncoming],
                };
              }
            }
            return next;
          });
        }

        setSheetsSyncError(null);
        const presentLessonKeys = new Set(
          sheetLessons.flatMap((sl) => [sl.id, sl.sheetRowId].filter((x): x is string => Boolean(x)))
        );
        const presentExamKeys = new Set(
          sheetExams.flatMap((ex) =>
            [ex.attempt.id, ex.attempt.sheetRowId].filter((x): x is string => Boolean(x))
          )
        );
        setProfile((prev) => ({
          ...prev,
          sheetsLastSyncAt: Date.now(),
          deletedSheetLessonIds: (prev.deletedSheetLessonIds || []).filter((id) =>
            presentLessonKeys.has(id)
          ),
          deletedSheetExamIds: (prev.deletedSheetExamIds || []).filter((id) =>
            presentExamKeys.has(id)
          ),
        }));
        if (!silent) {
          const examMsg = sheetExams.length ? ` · пробников: ${sheetExams.length}` : '';
          showToast(`Синхронизировано уроков: ${sheetLessons.length}${examMsg}`, { type: 'success' });
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить таблицу (проверьте «Доступ по ссылке» или CSV)';
        setSheetsSyncError(msg);
        if (!silent) {
          console.error(err);
          showToast(msg, { type: 'error' });
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [flushPendingSheetOps, showToast]
  );

  const pushAllToGoogleSheets = useCallback(
    async (scriptUrlOverride?: string, csvUrlOverride?: string) => {
      if (isSyncingRef.current) return;
      const curProfile = profileRef.current;
      const scriptUrl = (
        scriptUrlOverride !== undefined ? scriptUrlOverride : curProfile.sheetsAppsScriptUrl || ''
      ).trim();
      if (!scriptUrl) {
        showToast('Сначала укажите ссылку Apps Script для таблицы', { type: 'warning' });
        return;
      }

      isSyncingRef.current = true;
      setIsSyncing(true);
      try {
        const gid = extractSheetGid(
          csvUrlOverride !== undefined ? csvUrlOverride : curProfile.sheetsCsvUrl
        );
        // Pre-flight check: never bulk-push into an outdated Apps Script that appends duplicates
        const check = await fetchGoogleSheetsViaAppsScript(scriptUrl, gid);
        if (!check.version || check.version < MIN_SAFE_SCRIPT_VERSION) {
          sheetsScriptVersionOutdatedRef.current = true;
          setSheetsScriptVersionOutdated(true);
          const msg =
            'В Google Таблице всё ещё работает старый Apps Script! Вставьте новый код из настроек и обновите развёртывание («Управление развёртываниями → Редактировать → Новая версия → Развернуть»).';
          setSheetsSyncError(msg);
          showToast(msg, { type: 'error', duration: 6500 });
          return;
        }
        sheetsScriptVersionOutdatedRef.current = false;
        setSheetsScriptVersionOutdated(false);

        if (isPushingSheetsRef.current) {
          for (let w = 0; w < 30 && isPushingSheetsRef.current; w++) {
            await new Promise((r) => window.setTimeout(r, 150));
          }
        }

        const dedupedLessons = collapseExactDuplicateLessons(
          dedupeLessonsById(lessonsRef.current.filter((l) => !l.isDemo)),
          { onlyLikelyClones: true }
        ).items;

        const ops: SheetSyncOperation[] = [];
        dedupedLessons.forEach((l) => ops.push(buildLessonSyncOp('upsert_lesson', l)));

        (['russian', 'math', 'physics', 'informatics'] as ExamSubjectKey[]).forEach((subj) => {
          (examsRef.current[subj]?.attempts || []).forEach((att) =>
            ops.push(buildExamSyncOp('upsert_exam', subj, att))
          );
        });

        if (!ops.length) {
          showToast('Нет уроков или пробников для отправки', { type: 'info' });
          return;
        }

        // Clear queued upserts covered by this clean bulk push
        if (flushTimerRef.current !== null) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        pendingSheetOpsRef.current = [];
        savePendingSheetOps([]);
        setPendingSheetOpsCount(0);

        // Chunk pushes so even very large tables finish cleanly without proxy timeouts
        const CHUNK_SIZE = 150;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          await pushSheetBatchViaAppsScript(scriptUrl, gid, ops.slice(i, i + CHUNK_SIZE));
        }

        setLessons((prev) =>
          collapseExactDuplicateLessons(dedupeLessonsById(prev), { onlyLikelyClones: true }).items.map(
            (l) =>
              l.isDemo
                ? l
                : {
                    ...l,
                    source: 'sheet',
                    sheetRowId: l.sheetRowId || l.id,
                  }
          )
        );
        setExams((prev) => {
          const next: ExamsData = { ...prev };
          for (const key of ['russian', 'math', 'physics', 'informatics'] as ExamSubjectKey[]) {
            const st = next[key];
            if (!st) continue;
            next[key] = {
              ...st,
              attempts: st.attempts.map((a) => ({
                ...a,
                source: 'sheet',
                sheetRowId: a.sheetRowId || a.id,
              })),
            };
          }
          return next;
        });
        setSheetsSyncError(null);
        setProfile((prev) => ({ ...prev, sheetsLastSyncAt: Date.now() }));
        showToast(`Отправлено в Google Таблицу: ${ops.length}`, { type: 'success' });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Не удалось отправить данные в Google Таблицу';
        setSheetsSyncError(msg);
        showToast(msg, { type: 'error' });
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  const dedupeDuplicates = useCallback(
    async (scriptUrlOverride?: string, csvUrlOverride?: string) => {
      if (isSyncingRef.current) return;
      const curProfile = profileRef.current;
      const scriptUrl = (
        scriptUrlOverride !== undefined ? scriptUrlOverride : curProfile.sheetsAppsScriptUrl || ''
      ).trim();
      const csvUrl = csvUrlOverride !== undefined ? csvUrlOverride : curProfile.sheetsCsvUrl;

      // Cancel any pending flush so stale queued upserts don't re-create duplicates before cleanup
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }

      const prevSnapshot = lessonsRef.current;
      const localCleaned = collapseExactDuplicateLessons(dedupeLessonsById(prevSnapshot)).items;
      const localRemoved = prevSnapshot.length - localCleaned.length;
      setLessons((prev) => collapseExactDuplicateLessons(dedupeLessonsById(prev)).items);

      // Deduplicate pending ops queue by normalized title+date too
      if (pendingSheetOpsRef.current.length > 0) {
        const seenOpKeys = new Set<string>();
        const cleanedOps: SheetSyncOperation[] = [];
        for (let i = pendingSheetOpsRef.current.length - 1; i >= 0; i--) {
          const op = pendingSheetOpsRef.current[i];
          const k =
            op.op === 'upsert_lesson'
              ? `U|${normalizeTextForMatch(op.matchTitle ?? op.row?.title)}|${op.row?.date || op.matchDate || ''}`
              : `${op.op}|${op.syncId}`;
          if (!seenOpKeys.has(k)) {
            seenOpKeys.add(k);
            cleanedOps.unshift(op);
          }
        }
        pendingSheetOpsRef.current = cleanedOps;
        savePendingSheetOps(cleanedOps);
        setPendingSheetOpsCount(cleanedOps.length);
      }

      if (!scriptUrl) {
        if (localRemoved > 0) {
          showToast(`Удалено дубликатов на сайте: ${localRemoved}`, { type: 'success' });
        } else {
          showToast('Дубликатов на сайте не найдено', { type: 'info' });
        }
        return;
      }

      let shouldResync = false;
      isSyncingRef.current = true;
      setIsSyncing(true);
      try {
        if (isPushingSheetsRef.current) {
          for (let w = 0; w < 30 && isPushingSheetsRef.current; w++) {
            await new Promise((r) => window.setTimeout(r, 150));
          }
        }

        const gid = extractSheetGid(csvUrl);
        const res = await pushSheetBatchViaAppsScript(scriptUrl, gid, [
          { op: 'dedupe_rows', syncId: 'dedupe' },
        ]);

        if (!res.version || res.version < MIN_SAFE_SCRIPT_VERSION) {
          sheetsScriptVersionOutdatedRef.current = true;
          setSheetsScriptVersionOutdated(true);
          const msg =
            localRemoved > 0
              ? `Убрано на сайте: ${localRemoved}, но в Google Таблице всё ещё старый Apps Script! Вставьте новый код и обновите развёртывание («Управление развёртываниями → Редактировать → Новая версия»).`
              : 'В Google Таблице всё ещё работает старый Apps Script! Вставьте новый код из настроек и обновите развёртывание («Управление развёртываниями → Редактировать → Новая версия»).';
          setSheetsSyncError(msg);
          showToast(msg, { type: 'error', duration: 7000 });
          return;
        }

        sheetsScriptVersionOutdatedRef.current = false;
        setSheetsScriptVersionOutdated(false);
        setSheetsSyncError(null);

        const sheetRemoved = res.removed ?? res.applied ?? 0;
        const totalMsgParts: string[] = [];
        if (localRemoved > 0) totalMsgParts.push(`на сайте: ${localRemoved}`);
        if (sheetRemoved > 0) totalMsgParts.push(`в таблице: ${sheetRemoved}`);
        if (totalMsgParts.length > 0) {
          showToast(`Убрано дубликатов (${totalMsgParts.join(', ')})`, { type: 'success' });
        } else {
          showToast('Дубликатов не найдено — и сайт, и таблица чистые', { type: 'info' });
        }
        shouldResync = true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Не удалось убрать дубликаты в Google Таблице';
        setSheetsSyncError(msg);
        showToast(msg, { type: 'error' });
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }

      if (shouldResync) {
        await syncSheets(true, csvUrl, undefined, scriptUrl);
      }
    },
    [showToast, syncSheets]
  );

  // Google Drive folders & materials sync (link-only by default, with optional Apps Script / OAuth)
  const syncDriveFolders = useCallback(
    async (
      silent = false,
      sourcesOverride?: DriveFolderSource[],
      accessTokenOverride?: string,
      scriptUrlOverride?: string
    ): Promise<boolean> => {
      const curProfile = profileRef.current;
      const sources = sourcesOverride ?? curProfile.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
      if (!sources.length) {
        setMaterialFolders((prev) =>
          prev.filter((f) => f.source !== 'gdrive' && !f.id.startsWith('gdrive_fld_'))
        );
        setMaterials((prev) =>
          prev.filter((m) => m.source !== 'gdrive' && !m.id.startsWith('gdrive_mat_'))
        );
        if (!silent) showToast('Список папок Google Диска пуст', { type: 'info' });
        return true;
      }

      const scriptUrl = (
        scriptUrlOverride !== undefined ? scriptUrlOverride : curProfile.driveAppsScriptUrl || ''
      ).trim();

      setIsDriveSyncing(true);
      try {
        let result;
        let scriptFallbackNote: string | null = null;
        let usedStaticFallback = false;
        if (scriptUrl) {
          try {
            result = await syncGoogleDriveViaAppsScript(scriptUrl, sources);
          } catch (scriptErr) {
            scriptFallbackNote =
              scriptErr instanceof Error ? scriptErr.message : 'Apps Script недоступен';
            console.warn('Apps Script sync failed, falling back to public link sync:', scriptErr);
          }
        }
        if (!result) {
          if (accessTokenOverride) {
            result = await syncGoogleDriveSources(sources, accessTokenOverride);
          } else {
            try {
              result = await syncGoogleDrivePublicLinks(sources);
            } catch (err) {
              if (err instanceof DrivePublicProxyUnavailableError) {
                const token = await getDriveAccessToken();
                if (token) {
                  result = await syncGoogleDriveSources(sources, token);
                } else {
                  usedStaticFallback = true;
                  result = getBundledDriveSnapshotResult(sources);
                  if (!silent) {
                    if (result.materials.length > 0) {
                      showToast(
                        `Показаны сохранённые материалы (${result.folders.length} пап., ${result.materials.length} файл.)`,
                        { type: 'info' }
                      );
                    } else {
                      showToast(
                        scriptFallbackNote ||
                          'На статическом хостинге подключите Apps Script для чтения новых папок Google Диска.',
                        { type: 'warning' }
                      );
                    }
                  }
                }
              } else {
                throw err;
              }
            }
          }
        }

        // Preserve bundled snapshot items for default folders if remote crawl returned errors or empty
        const snap = getBundledDriveSnapshotResult(sources);
        const mergedFolders = ensureConfiguredDriveRoots(
          [...result.folders],
          sources,
          result.resolvedLabels
        );
        const folderIdSet = new Set(mergedFolders.map((f) => f.id));
        snap.folders.forEach((sf) => {
          if (!folderIdSet.has(sf.id)) {
            folderIdSet.add(sf.id);
            mergedFolders.push(sf);
          }
        });

        const mergedMaterials = [...result.materials];
        const matIdSet = new Set(mergedMaterials.map((m) => m.id));
        if (result.errors.length > 0 || mergedMaterials.length === 0) {
          snap.materials.forEach((sm) => {
            if (!matIdSet.has(sm.id)) {
              matIdSet.add(sm.id);
              mergedMaterials.push(sm);
            }
          });
        }

        setMaterialFolders((prev) => {
          const locals = prev.filter(
            (f) => f.source !== 'gdrive' && !f.id.startsWith('gdrive_fld_')
          );
          return [...mergedFolders, ...locals];
        });

        setMaterials((prev) => {
          const locals = prev.filter(
            (m) => m.source !== 'gdrive' && !m.id.startsWith('gdrive_mat_')
          );
          return [...mergedMaterials, ...locals];
        });

        setProfile((prev) => {
          const baseSources = sourcesOverride ?? prev.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
          const updatedSources = baseSources.map((s) =>
            result.resolvedLabels[s.id] ? { ...s, label: result.resolvedLabels[s.id] } : s
          );
          return {
            ...prev,
            driveFolders: updatedSources,
            driveLastSyncAt: Date.now(),
          };
        });

        if (result.errors.length > 0) {
          setDriveSyncError(result.errors.join(' · '));
        } else if (usedStaticFallback && mergedMaterials.length === 0) {
          setDriveSyncError(
            scriptFallbackNote ||
              'На статическом хостинге (GitHub Pages) браузер не может читать новые папки Google Диска напрямую без серверного прокси. Подключите Apps Script в настройках Диска (работает везде за 1 минуту) или откройте приложение через серверную версию.'
          );
        } else if (scriptFallbackNote) {
          setDriveSyncError(scriptFallbackNote);
        } else {
          setDriveSyncError(null);
        }

        if (!silent) {
          if (result.errors.length > 0 && mergedMaterials.length === 0) {
            showToast(
              `Папки добавлены. Для чтения файлов откройте доступ к папке или подключите Apps Script.`,
              { type: 'warning' }
            );
          } else if (result.errors.length > 0) {
            showToast(
              `Синхронизировано: ${mergedFolders.length} пап., ${mergedMaterials.length} файл. (ошибок: ${result.errors.length})`,
              { type: 'warning' }
            );
          } else if (!usedStaticFallback) {
            showToast(
              `Google Диск синхронизирован: ${mergedFolders.length} пап., ${mergedMaterials.length} файл.`,
              { type: 'success' }
            );
          }
        }
        return true;
      } catch (err) {
        console.error(err);
        // Ensure configured folders are still visible even on failure
        setMaterialFolders((prev) => {
          const snap = getBundledDriveSnapshotResult(sources);
          const locals = prev.filter(
            (f) => f.source !== 'gdrive' && !f.id.startsWith('gdrive_fld_')
          );
          return [...ensureConfiguredDriveRoots([...snap.folders], sources), ...locals];
        });

        if (err instanceof DriveAuthExpiredError) {
          setDriveNeedsAuth(true);
          setDriveSyncError('Сессия Google Диска истекла — войдите снова или используйте публичный доступ');
          if (!silent) {
            showToast('Сессия Google Диска истекла — войдите снова', { type: 'warning' });
          }
        } else {
          const msg = err instanceof Error ? err.message : 'Ошибка синхронизации Google Диска';
          setDriveSyncError(msg);
          if (!silent) {
            showToast(msg, { type: 'error' });
          }
        }
        return false;
      } finally {
        setIsDriveSyncing(false);
      }
    },
    [showToast]
  );

  const saveDriveAppsScriptUrl = useCallback(
    async (url: string) => {
      const cleaned = url.trim();
      setProfile((prev) => ({ ...prev, driveAppsScriptUrl: cleaned }));
      if (!cleaned) {
        showToast('Ссылка Apps Script удалена — используется синхронизация по ссылкам', {
          type: 'info',
        });
        return;
      }
      await syncDriveFolders(false, undefined, undefined, cleaned);
    },
    [showToast, syncDriveFolders]
  );

  const connectAndSyncGoogleDrive = useCallback(async () => {
    setIsDriveSyncing(true);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      setDriveNeedsAuth(false);
      setDriveUserEmail(user.email || user.displayName || 'Google');
      await syncDriveFolders(false, undefined, accessToken);
    } catch (err: unknown) {
      console.error(err);
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        showToast(
          'Вход закрыт — вы можете синхронизировать открытые папки просто по ссылкам без входа.',
          { type: 'info' }
        );
      } else if (code === 'auth/unauthorized-domain') {
        showToast(
          'Используйте синхронизацию по открытым ссылкам — вход через Google не обязателен.',
          { type: 'warning' }
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Не удалось войти через Google';
        showToast(msg, { type: 'error' });
      }
    } finally {
      setIsDriveSyncing(false);
    }
  }, [showToast, syncDriveFolders]);

  const disconnectGoogleDrive = useCallback(async () => {
    await logoutGoogleDrive();
    setDriveNeedsAuth(true);
    setDriveUserEmail(null);
    showToast('Вышли из аккаунта Google Диска', { type: 'info' });
  }, [showToast]);

  const addDriveFolderSource = useCallback(
    async (url: string, subject?: SubjectKey) => {
      const folderId = extractDriveFolderId(url);
      if (!folderId) {
        showToast('Вставьте корректную ссылку на папку Google Диска', { type: 'warning' });
        return;
      }
      const current = profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
      if (current.some((f) => extractDriveFolderId(f.url) === folderId)) {
        showToast('Эта папка Google Диска уже добавлена', { type: 'info' });
        return;
      }
      const next: DriveFolderSource[] = [
        ...current,
        { id: generateId('drv'), url: url.trim(), subject },
      ];
      setProfile((prev) => ({ ...prev, driveFolders: next }));
      setMaterialFolders((prev) => ensureConfiguredDriveRoots([...prev], next));
      const scriptUrl = (profile.driveAppsScriptUrl || '').trim();
      const token = scriptUrl ? undefined : await getDriveAccessToken();
      await syncDriveFolders(false, next, token || undefined, scriptUrl || undefined);
    },
    [profile.driveAppsScriptUrl, profile.driveFolders, showToast, syncDriveFolders]
  );

  const removeDriveFolderSource = useCallback(
    async (id: string) => {
      const current = profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
      const next = current.filter((f) => f.id !== id);
      setProfile((prev) => ({ ...prev, driveFolders: next }));
      const scriptUrl = (profile.driveAppsScriptUrl || '').trim();
      const token = scriptUrl ? undefined : await getDriveAccessToken();
      await syncDriveFolders(true, next, token || undefined, scriptUrl || undefined);
      showToast('Папка удалена из списка синхронизации', { type: 'info' });
    },
    [profile.driveAppsScriptUrl, profile.driveFolders, showToast, syncDriveFolders]
  );

  const updateDriveFolderSource = useCallback(
    (id: string, patch: Partial<DriveFolderSource>) => {
      let targetUrl = '';
      setProfile((prev) => {
        const list = prev.driveFolders ?? DEFAULT_DRIVE_FOLDERS;
        return {
          ...prev,
          driveFolders: list.map((f) => {
            if (f.id !== id) return f;
            targetUrl = f.url;
            return { ...f, ...patch };
          }),
        };
      });
      if (targetUrl) {
        const driveId = extractDriveFolderId(targetUrl);
        if (driveId) {
          const localId = `gdrive_fld_${driveId}`;
          setMaterialFolders((prev) =>
            prev.map((mf) =>
              mf.id === localId || mf.driveId === driveId
                ? {
                    ...mf,
                    subject: patch.subject !== undefined ? patch.subject : mf.subject,
                    name: patch.label?.trim() || mf.name,
                  }
                : mf
            )
          );
        }
      }
    },
    []
  );

  // Exams operations
  const saveExamAttempt = useCallback(
    (subject: ExamSubjectKey, attempt: ExamAttempt, isEdit: boolean) => {
      const existing = isEdit
        ? (examsRef.current[subject]?.attempts || []).find((a) => a.id === attempt.id)
        : undefined;
      const snapBase = existing ? withExamBaselineSnapshot(existing) : undefined;
      const savedAttempt: ExamAttempt = {
        ...attempt,
        source: snapBase?.source ?? attempt.source,
        sheetRowId: snapBase?.sheetRowId ?? attempt.sheetRowId,
        sheetBaseline: snapBase?.sheetBaseline ?? attempt.sheetBaseline,
      };
      setExams((prev) => {
        const current = prev[subject] || { attempts: [], goal: null };
        const attempts = isEdit
          ? current.attempts.map((a) => (a.id === attempt.id ? savedAttempt : a))
          : [...current.attempts, savedAttempt];
        return { ...prev, [subject]: { ...current, attempts } };
      });
      enqueueSheetOps([buildExamSyncOp('upsert_exam', subject, savedAttempt)]);
      showToast(savedAttempt.planned ? 'Пробник запланирован' : 'Результат сохранён', {
        type: 'success',
      });
    },
    [enqueueSheetOps, showToast]
  );

  const deleteExamAttempt = useCallback(
    (subject: ExamSubjectKey, id: string) => {
      const target = (examsRef.current[subject]?.attempts || []).find((a) => a.id === id);
      if (target && (target.source === 'sheet' || target.id.startsWith('sheet-ex-'))) {
        const tracked = [target.id, target.sheetRowId].filter((x): x is string => Boolean(x));
        if (tracked.length > 0) {
          setProfile((prev) => ({
            ...prev,
            deletedSheetExamIds: Array.from(
              new Set([...(prev.deletedSheetExamIds || []), ...tracked])
            ).slice(-200),
          }));
        }
      }
      setExams((prev) => {
        const current = prev[subject];
        if (!current) return prev;
        return {
          ...prev,
          [subject]: { ...current, attempts: current.attempts.filter((a) => a.id !== id) },
        };
      });
      if (target) {
        enqueueSheetOps([buildExamSyncOp('delete_exam', subject, target)]);
      }
      showToast('Пробник удалён', { type: 'info' });
    },
    [enqueueSheetOps, showToast]
  );

  const setExamGoal = useCallback((subject: ExamSubjectKey, goal: number) => {
    setExams((prev) => {
      const current = prev[subject] || { attempts: [], goal: null };
      return { ...prev, [subject]: { ...current, goal } };
    });
  }, []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const importFullBackup = useCallback(
    (data: { lessons?: Lesson[]; exams?: ExamsData; profile?: Partial<UserProfile> }) => {
      if (Array.isArray(data.lessons)) {
        setLessons(dedupeLessonsById(data.lessons.map(normalizeLesson)));
      }
      if (data.exams && typeof data.exams === 'object') {
        setExams(data.exams);
      }
      if (data.profile && typeof data.profile === 'object') {
        setProfile((prev) => sanitizeProfile({ ...prev, ...data.profile }));
      }
      showToast('Резервная копия восстановлена', { type: 'success' });
    },
    [showToast]
  );

  const addMistake = useCallback(
    (data: Omit<MistakeItem, 'id' | 'reviewsCount' | 'mastered' | 'createdAt'>) => {
      const item: MistakeItem = {
        ...data,
        id: generateId('mk'),
        reviewsCount: 0,
        mastered: false,
        createdAt: Date.now(),
      };
      setMistakes((prev) => [item, ...prev]);
      showToast('Добавлено в повторение', { type: 'success' });
    },
    [showToast]
  );

  const markMistakeReviewed = useCallback(
    (id: string, days = 3) => {
      const nextDate = addDays(todayISO(), days);
      setMistakes((prev) =>
        prev.map((m) =>
          m.id === id
            ? {
                ...m,
                reviewsCount: m.reviewsCount + 1,
                intervalDays: days,
                nextReviewDate: nextDate,
              }
            : m
        )
      );
      playSound('success', soundRef.current);
      showToast(`Повторение перенесено на ${formatDate(nextDate)}`, { type: 'success' });
    },
    [showToast]
  );

  const toggleMistakeMastered = useCallback((id: string) => {
    setMistakes((prev) =>
      prev.map((m) => (m.id === id ? { ...m, mastered: !m.mastered } : m))
    );
  }, []);

  const removeMistake = useCallback(
    (id: string) => {
      setMistakes((prev) => {
        const backup = prev;
        showToast('Запись удалена', {
          type: 'info',
          onUndo: () => setMistakes(backup),
        });
        return prev.filter((m) => m.id !== id);
      });
    },
    [showToast]
  );

  // Materials, Folders & Cheat Sheets
  const addMaterial = useCallback(
    (data: Omit<MaterialItem, 'id' | 'createdAt'>) => {
      const item: MaterialItem = {
        ...data,
        id: generateId('mat'),
        createdAt: Date.now(),
      };
      setMaterials((prev) => [item, ...prev]);
      showToast('Материал сохранён', { type: 'success' });
      return item;
    },
    [showToast]
  );

  const updateMaterial = useCallback(
    (id: string, patch: Partial<MaterialItem>) => {
      setMaterials((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    },
    []
  );

  const moveMaterialToFolder = useCallback(
    (materialId: string, folderId: string | null) => {
      setMaterials((prev) =>
        prev.map((m) => (m.id === materialId ? { ...m, folderId: folderId || null } : m))
      );
      showToast('Файл перемещён', { type: 'success' });
    },
    [showToast]
  );

  const removeMaterial = useCallback(
    (id: string) => {
      setMaterials((prev) => {
        const backup = prev;
        showToast('Материал удалён', {
          type: 'info',
          onUndo: () => setMaterials(backup),
        });
        return prev.filter((m) => m.id !== id);
      });
    },
    [showToast]
  );

  const addMaterialFolder = useCallback(
    (data: Omit<MaterialFolder, 'id' | 'createdAt'>) => {
      const folder: MaterialFolder = {
        ...data,
        id: generateId('fld'),
        createdAt: Date.now(),
      };
      setMaterialFolders((prev) => [folder, ...prev]);
      showToast(`Папка «${folder.name}» создана`, { type: 'success' });
      return folder;
    },
    [showToast]
  );

  const renameMaterialFolder = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setMaterialFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name: trimmed } : f)));
      showToast('Папка переименована', { type: 'success' });
    },
    [showToast]
  );

  const removeMaterialFolder = useCallback(
    (id: string) => {
      setMaterialFolders((prevFolders) => {
        const target = prevFolders.find((f) => f.id === id);
        if (!target) return prevFolders;
        const fallbackParent = target.parentId ?? null;
        setMaterials((prevMats) =>
          prevMats.map((m) => (m.folderId === id ? { ...m, folderId: fallbackParent } : m))
        );
        showToast(`Папка «${target.name}» удалена (файлы сохранены)`, { type: 'info' });
        return prevFolders
          .filter((f) => f.id !== id)
          .map((f) => (f.parentId === id ? { ...f, parentId: fallbackParent } : f));
      });
    },
    [showToast]
  );

  // Universities calculator operations
  const addUniversity = useCallback(
    (data: Omit<UniversityTarget, 'id' | 'createdAt'>) => {
      const item: UniversityTarget = {
        ...data,
        id: generateId('uni'),
        createdAt: Date.now(),
      };
      setUniversities((prev) => [item, ...prev]);
      showToast('Программа вуза добавлена', { type: 'success' });
    },
    [showToast]
  );

  const updateUniversity = useCallback(
    (id: string, patch: Partial<UniversityTarget>) => {
      setUniversities((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
      showToast('Данные вуза обновлены', { type: 'success' });
    },
    [showToast]
  );

  const removeUniversity = useCallback(
    (id: string) => {
      setUniversities((prev) => {
        const backup = prev;
        showToast('Вуз удалён из списка', {
          type: 'info',
          onUndo: () => setUniversities(backup),
        });
        return prev.filter((u) => u.id !== id);
      });
    },
    [showToast]
  );

  // Weekly schedule & free windows operations
  const addScheduleBlocks = useCallback(
    (weekdays: number[], block: Omit<WeeklyBlock, 'id' | 'weekday'>) => {
      if (!weekdays.length) return;
      const created: WeeklyBlock[] = weekdays.map((wd) => ({
        ...block,
        weekday: wd,
        id: generateId('sch'),
      }));
      setScheduleBlocks((prev) => [...prev, ...created]);
      showToast(weekdays.length > 1 ? `Добавлено в расписание (${weekdays.length} дн.)` : 'Занятие добавлено в расписание', {
        type: 'success',
      });
    },
    [showToast]
  );

  const removeScheduleBlock = useCallback(
    (id: string) => {
      setScheduleBlocks((prev) => {
        const backup = prev;
        showToast('Занятие удалено из расписания', {
          type: 'info',
          onUndo: () => setScheduleBlocks(backup),
        });
        return prev.filter((b) => b.id !== id);
      });
    },
    [showToast]
  );

  const updateScheduleBlock = useCallback((id: string, patch: Partial<WeeklyBlock>) => {
    setScheduleBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }, []);

  // EGE Codifier operations
  const setCodifierStatus = useCallback((id: string, status: CodifierStatus) => {
    setCodifierTopics((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
  }, []);

  const cycleCodifierStatus = useCallback((id: string) => {
    const order: CodifierStatus[] = ['not_started', 'theory', 'mastered'];
    setCodifierTopics((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next = order[(order.indexOf(t.status) + 1) % order.length];
        if (next === 'mastered') playSound('success', soundRef.current);
        return { ...t, status: next };
      })
    );
  }, []);

  const addCodifierTopic = useCallback(
    (data: Omit<CodifierTopic, 'id' | 'status' | 'custom'>) => {
      const topic: CodifierTopic = {
        ...data,
        id: generateId('cod'),
        status: 'not_started',
        custom: true,
      };
      setCodifierTopics((prev) => [...prev, topic]);
      showToast('Тема добавлена в кодификатор', { type: 'success' });
    },
    [showToast]
  );

  const removeCodifierTopic = useCallback(
    (id: string) => {
      setCodifierTopics((prev) => prev.filter((t) => t.id !== id));
    },
    []
  );

  const didInitialSync = useRef(false);
  useEffect(() => {
    if (profile.sheetsAutoSync === false) return;
    if (!didInitialSync.current) {
      didInitialSync.current = true;
      const timer = window.setTimeout(() => {
        lastAutoSyncRef.current = Date.now();
        void syncSheets(true);
      }, 600);
      return () => window.clearTimeout(timer);
    }
  }, [syncSheets, profile.sheetsAutoSync]);

  // Auto-sync when returning to tab / mobile bfcache / reconnect or every 2 minutes
  useEffect(() => {
    if (profile.sheetsAutoSync === false) return;
    const maybeSync = (force = false) => {
      const now = Date.now();
      if (!force && now - lastAutoSyncRef.current < 15000) return;
      lastAutoSyncRef.current = now;
      void syncSheets(true);
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') maybeSync();
    };
    const onPageShow = () => maybeSync();
    const onOnline = () => {
      if (pendingSheetOpsRef.current.length > 0) {
        void flushPendingSheetOps();
      }
      maybeSync(true);
    };
    const onFocus = () => maybeSync();
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.PROFILE) maybeSync(true);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVis);
    const interval = window.setInterval(() => maybeSync(), 120000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(interval);
    };
  }, [flushPendingSheetOps, syncSheets, profile.sheetsAutoSync]);

  // Auto-sync Google Drive folders on startup and periodically (works link-only or via Apps Script)
  const didInitialDriveSync = useRef(false);
  const lastDriveAutoSyncRef = useRef(0);
  useEffect(() => {
    const foldersCount = (profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS).length;
    if (foldersCount === 0) return;
    if (!didInitialDriveSync.current) {
      didInitialDriveSync.current = true;
      const timer = window.setTimeout(() => {
        lastDriveAutoSyncRef.current = Date.now();
        void syncDriveFolders(true);
      }, 1000);
      return () => window.clearTimeout(timer);
    }
  }, [profile.driveFolders, syncDriveFolders]);

  useEffect(() => {
    const foldersCount = (profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS).length;
    if (foldersCount === 0) return;
    const maybeDriveSync = () => {
      const now = Date.now();
      if (now - lastDriveAutoSyncRef.current < 20000) return;
      lastDriveAutoSyncRef.current = now;
      void syncDriveFolders(true);
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') maybeDriveSync();
    };
    window.addEventListener('focus', maybeDriveSync);
    window.addEventListener('pageshow', maybeDriveSync);
    window.addEventListener('online', maybeDriveSync);
    document.addEventListener('visibilitychange', onVis);
    const interval = window.setInterval(maybeDriveSync, 120000);
    return () => {
      window.removeEventListener('focus', maybeDriveSync);
      window.removeEventListener('pageshow', maybeDriveSync);
      window.removeEventListener('online', maybeDriveSync);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(interval);
    };
  }, [profile.driveFolders, syncDriveFolders]);

  return {
    lessons,
    profile,
    exams,
    mistakes,
    materials,
    materialFolders,
    universities,
    scheduleBlocks,
    codifierTopics,
    focus,
    theme,
    winterMode,
    soundEnabled,
    toasts,
    confettiKey,
    isSyncing,
    pendingSheetOpsCount,
    sheetsSyncError,
    sheetsScriptVersionOutdated,
    isDriveSyncing,
    driveSyncError,
    driveNeedsAuth,
    driveUserEmail,
    showToast,
    dismissToast,
    toggleTheme,
    toggleWinterMode,
    toggleSound,
    toggleFocus,
    resetFocus,
    setFocusPreset,
    setFocusSubject,
    startFocusForLesson,
    clearFocusLesson,
    addLesson,
    updateLesson,
    toggleLesson,
    removeLesson,
    postponeLesson,
    moveLessonToDate,
    duplicateLesson,
    scheduleReview,
    toggleSubtask,
    addSubtask,
    reorderLessons,
    postponeAllOverdue,
    distributeOverdue,
    deleteAllDone,
    deleteAllLessons,
    clearDemo,
    importLessonsMerge,
    importExamsMerge,
    syncSheets,
    pushAllToGoogleSheets,
    dedupeDuplicates,
    syncDriveFolders,
    saveDriveAppsScriptUrl,
    connectAndSyncGoogleDrive,
    disconnectGoogleDrive,
    addDriveFolderSource,
    removeDriveFolderSource,
    updateDriveFolderSource,
    saveExamAttempt,
    deleteExamAttempt,
    setExamGoal,
    updateProfile,
    importFullBackup,
    addMistake,
    markMistakeReviewed,
    toggleMistakeMastered,
    removeMistake,
    addMaterial,
    updateMaterial,
    moveMaterialToFolder,
    removeMaterial,
    addMaterialFolder,
    renameMaterialFolder,
    removeMaterialFolder,
    addUniversity,
    updateUniversity,
    removeUniversity,
    addScheduleBlocks,
    updateScheduleBlock,
    removeScheduleBlock,
    setCodifierStatus,
    cycleCodifierStatus,
    addCodifierTopic,
    removeCodifierTopic,
  };
}
