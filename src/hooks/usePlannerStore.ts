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
  computeFreeWindowsForDay,
  minutesToHHMM,
  weekdayIndexFromISO,
} from '../utils/smartSchedule';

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
    reviewInterval: raw.reviewInterval,
  };
}

function loadInitialLessons(): Lesson[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LESSONS);
    const parsed: Partial<Lesson>[] = raw ? JSON.parse(raw) : [];
    const normalized = Array.isArray(parsed) ? parsed.map(normalizeLesson) : [];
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
          title: 'Демо: законы сохранения энергии и импульса',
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
          title: 'Демо: динамическое программирование (№27)',
          platform: 'Школково',
          duration: 40,
          date: addDays(t, 1),
          subjects: ['informatics'],
          priority: 'medium',
          notes: '',
          subtasks: [],
          files: [],
          status: 'planned',
          isDemo: true,
          createdAt: Date.now() + 2,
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
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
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
  const saved = localStorage.getItem(STORAGE_KEYS.THEME);
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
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
  const [winterMode, setWinterMode] = useState<boolean>(
    () => localStorage.getItem(STORAGE_KEYS.WINTER) === '1'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    () => localStorage.getItem(STORAGE_KEYS.SOUND) === '1'
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confettiKey, setConfettiKey] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sheetsSyncError, setSheetsSyncError] = useState<string | null>(null);
  const [isDriveSyncing, setIsDriveSyncing] = useState(false);
  const [driveSyncError, setDriveSyncError] = useState<string | null>(null);
  const [driveNeedsAuth, setDriveNeedsAuth] = useState(true);
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const isSyncingRef = useRef(false);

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
      showToast('Урок добавлен', { type: 'success' });
      return created;
    },
    [showToast]
  );

  const updateLesson = useCallback(
    (id: string, patch: Partial<Lesson>) => {
      setLessons((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    },
    []
  );

  const toggleLesson = useCallback(
    (id: string) => {
      setLessons((prev) => {
        const target = prev.find((l) => l.id === id);
        if (!target) return prev;
        const becomingDone = target.status !== 'done';

        const next = prev.map((l) =>
          l.id === id
            ? {
                ...l,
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
    [showToast]
  );

  const removeLesson = useCallback(
    (id: string) => {
      setLessons((prev) => {
        const backup = prev;
        const next = prev.filter((l) => l.id !== id);
        showToast('Урок удалён', {
          type: 'info',
          onUndo: () => setLessons(backup),
        });
        return next;
      });
    },
    [showToast]
  );

  const postponeLesson = useCallback(
    (id: string, days = 1) => {
      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          const base = l.date && l.date >= todayISO() ? l.date : todayISO();
          const newDate = addDays(base, days);
          showToast(`Перенесено на ${formatDate(newDate)}`, { type: 'info' });
          return { ...l, date: newDate };
        })
      );
    },
    [showToast]
  );

  const moveLessonToDate = useCallback(
    (id: string, date: string, status?: 'planned' | 'done', startTime?: string | null) => {
      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          const nextStatus = status ?? l.status;
          const nextTime =
            startTime === null ? undefined : startTime !== undefined ? startTime : l.startTime;
          return {
            ...l,
            date,
            startTime: nextTime,
            status: nextStatus,
            completedAt:
              nextStatus === 'done'
                ? l.completedAt || new Date().toISOString()
                : undefined,
          };
        })
      );
      if (date) {
        const timeSuffix = startTime && startTime !== null ? ` в ${startTime}` : '';
        showToast(`Перенесено на ${formatDate(date)}${timeSuffix}`, { type: 'info' });
      }
    },
    [showToast]
  );

  const duplicateLesson = useCallback(
    (id: string) => {
      setLessons((prev) => {
        const l = prev.find((x) => x.id === id);
        if (!l) return prev;
        const copy: Lesson = {
          ...l,
          id: generateId('copy'),
          status: 'planned',
          completedAt: undefined,
          createdAt: Date.now(),
          subtasks: (l.subtasks || []).map((s) => ({ text: s.text, done: false })),
          files: (l.files || []).slice(),
        };
        showToast('Урок дублирован', { type: 'success' });
        return [copy, ...prev];
      });
    },
    [showToast]
  );

  const scheduleReview = useCallback(
    (lesson: Lesson, daysOffset: number) => {
      const reviewDate = addDays(todayISO(), daysOffset);
      const copy: Lesson = {
        ...lesson,
        id: generateId('rev'),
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
      showToast(`Повторение запланировано на ${formatDate(reviewDate)} (+${daysOffset} дн.)`, {
        type: 'success',
      });
    },
    [showToast]
  );

  const toggleSubtask = useCallback(
    (lessonId: string, idx: number) => {
      setLessons((prev) =>
        prev.map((l) => {
          if (l.id !== lessonId || !l.subtasks[idx]) return l;
          const nextSubtasks = l.subtasks.map((st, i) =>
            i === idx ? { ...st, done: !st.done } : st
          );
          if (!l.subtasks[idx].done) playSound('tick', soundRef.current);
          return { ...l, subtasks: nextSubtasks };
        })
      );
    },
    []
  );

  const addSubtask = useCallback((lessonId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setLessons((prev) =>
      prev.map((l) =>
        l.id === lessonId
          ? { ...l, subtasks: [...l.subtasks, { text: trimmed, done: false }] }
          : l
      )
    );
  }, []);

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
    let count = 0;
    setLessons((prev) =>
      prev.map((l) => {
        if (l.status !== 'done' && l.date && l.date < t) {
          count++;
          return { ...l, date: t };
        }
        return l;
      })
    );
    if (count > 0) showToast(`Перенесено на сегодня: ${count}`, { type: 'success' });
  }, [showToast]);

  const distributeOverdue = useCallback(() => {
    const t = todayISO();
    setLessons((prev) => {
      const overdue = prev.filter((l) => l.status !== 'done' && l.date && l.date < t);
      if (!overdue.length) return prev;

      const cap = profile.dailyCapacityMinutes || 180;
      const dayMinutes = new Map<string, number>();
      const dayLessonsMap = new Map<string, Lesson[]>();
      prev.forEach((l) => {
        if (l.status !== 'done' && l.date && l.date >= t) {
          dayMinutes.set(l.date, (dayMinutes.get(l.date) || 0) + (Number(l.duration) || 30));
          const list = dayLessonsMap.get(l.date) || [];
          list.push(l);
          dayLessonsMap.set(l.date, list);
        }
      });

      const assignments = new Map<string, { date: string; startTime?: string }>();
      overdue.forEach((l) => {
        const dur = Number(l.duration) || 35;
        let dayOffset = 0;
        while (dayOffset < 14) {
          const candidate = addDays(t, dayOffset);
          const used = dayMinutes.get(candidate) || 0;
          if (used + dur <= cap || dayOffset === 13) {
            const wd = weekdayIndexFromISO(candidate);
            const dayBlocks = scheduleBlocks.filter((b) => b.weekday === wd);
            const existingDayLessons = dayLessonsMap.get(candidate) || [];
            const freeWins = computeFreeWindowsForDay(dayBlocks, existingDayLessons, Math.min(35, dur));
            const matchedWin = freeWins.find((w) => w.durationMin >= dur);
            const matchedStart = matchedWin ? minutesToHHMM(matchedWin.startMin) : l.startTime;

            assignments.set(l.id, { date: candidate, startTime: matchedStart });
            dayMinutes.set(candidate, used + dur);
            const updatedDayLessons = existingDayLessons.slice();
            updatedDayLessons.push({ ...l, date: candidate, startTime: matchedStart });
            dayLessonsMap.set(candidate, updatedDayLessons);
            break;
          }
          dayOffset++;
        }
      });

      showToast(`Умное распределение: ${overdue.length} просроч. уроков разнесены по свободным окнам`, {
        type: 'success',
      });
      return prev.map((l) => {
        const assign = assignments.get(l.id);
        return assign ? { ...l, date: assign.date, startTime: assign.startTime } : l;
      });
    });
  }, [profile.dailyCapacityMinutes, scheduleBlocks, showToast]);

  const deleteAllDone = useCallback(() => {
    setLessons((prev) => {
      const backup = prev;
      const count = prev.filter((l) => l.status === 'done').length;
      if (!count) return prev;
      showToast(`Удалено выполненных: ${count}`, {
        type: 'info',
        onUndo: () => setLessons(backup),
      });
      return prev.filter((l) => l.status !== 'done');
    });
  }, [showToast]);

  const deleteAllLessons = useCallback(() => {
    setLessons((prev) => {
      if (!prev.length) return prev;
      const backup = prev;
      showToast(`Удалено уроков: ${prev.length}`, {
        type: 'info',
        onUndo: () => setLessons(backup),
      });
      return [];
    });
  }, [showToast]);

  const clearDemo = useCallback(() => {
    setLessons((prev) => prev.filter((l) => !l.isDemo));
    showToast('Демо-уроки убраны', { type: 'info' });
  }, [showToast]);

  const importLessonsMerge = useCallback(
    (incoming: Lesson[]) => {
      let added = 0;
      setLessons((prev) => {
        const keys = new Set(prev.map((l) => `${l.title}|${l.date || ''}`.toLowerCase()));
        const unique = incoming.filter((l) => !keys.has(`${l.title}|${l.date || ''}`.toLowerCase()));
        added = unique.length;
        return [...prev, ...unique];
      });
      showToast(`Импортировано уроков: ${added}`, { type: 'success' });
    },
    [showToast]
  );

  const importExamsMerge = useCallback(
    (incoming: MappedSheetExam[]) => {
      if (!incoming.length) return 0;
      let added = 0;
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
            added++;
            next[item.subject] = {
              ...cur,
              attempts: [...cur.attempts, item.attempt],
            };
          }
        }
        return next;
      });
      if (added > 0) {
        showToast(`Импортировано пробников: ${added}`, { type: 'success' });
      }
      return added;
    },
    [showToast]
  );

  // Google Sheets CSV sync (syncs both lessons and mock exams cleanly on desktop & mobile)
  const syncSheets = useCallback(
    async (silent = false, urlOverride?: string, examsUrlOverride?: string) => {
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

      const url = normalizeGoogleSheetsCsvUrl(rawUrl);
      const examsUrl = normalizeGoogleSheetsCsvUrl(rawExamsUrl);

      if (!url && !examsUrl) {
        if (!silent) showToast('Укажите ссылку на Google Таблицу в настройках', { type: 'warning' });
        return;
      }

      isSyncingRef.current = true;
      setIsSyncing(true);
      try {
        let sheetLessons: Lesson[] = [];
        let sheetExams: MappedSheetExam[] = [];

        if (url) {
          const text = await fetchGoogleSheetsCsv(url);
          const parsedRows = parseCSV(text);
          sheetLessons = mapSheetRows(parsedRows);
          sheetExams = mapSheetExams(parsedRows);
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

        if (url) {
          setLessons((prev) => {
            const locals = prev.filter((l) => !l.id.startsWith('sheet-'));
            const prevSheetMap = new Map(
              prev.filter((l) => l.id.startsWith('sheet-')).map((l) => [l.id, l])
            );
            const mergedSheets = sheetLessons.map((sl) => {
              const old = prevSheetMap.get(sl.id);
              if (!old) return sl;
              const mergedSubtasks = sl.subtasks.map((st) => {
                const prevSt = old.subtasks.find((os) => os.text === st.text);
                return prevSt ? { ...st, done: prevSt.done } : st;
              });

              let resolvedStatus = sl.status;
              if (old.sheetStatus !== undefined) {
                resolvedStatus = sl.status !== old.sheetStatus ? sl.status : old.status;
              } else {
                resolvedStatus = sl.status === 'done' ? 'done' : old.status;
              }

              return {
                ...sl,
                subtasks: mergedSubtasks,
                sheetStatus: sl.status,
                status: resolvedStatus,
                completedAt:
                  resolvedStatus === 'done'
                    ? old.completedAt || sl.completedAt || new Date().toISOString()
                    : undefined,
              };
            });
            return [...locals, ...mergedSheets];
          });
        }

        setExams((prev) => {
          const next: ExamsData = {};
          const subjectKeys: ExamSubjectKey[] = ['russian', 'math', 'physics', 'informatics'];
          for (const key of subjectKeys) {
            const curState = prev[key] || { attempts: [], goal: null };
            const localAttempts = curState.attempts.filter(
              (a) => a.source !== 'sheet' && !a.id.startsWith('sheet-ex-')
            );
            const incomingForSubj = sheetExams
              .filter((item) => item.subject === key)
              .map((item) => item.attempt);
            if (localAttempts.length > 0 || incomingForSubj.length > 0 || curState.goal !== null) {
              next[key] = {
                goal: curState.goal ?? null,
                attempts: [...localAttempts, ...incomingForSubj],
              };
            }
          }
          return next;
        });

        setSheetsSyncError(null);
        setProfile((prev) => ({ ...prev, sheetsLastSyncAt: Date.now() }));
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
    [showToast]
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
      setExams((prev) => {
        const current = prev[subject] || { attempts: [], goal: null };
        const attempts = isEdit
          ? current.attempts.map((a) => (a.id === attempt.id ? attempt : a))
          : [...current.attempts, attempt];
        return { ...prev, [subject]: { ...current, attempts } };
      });
      showToast(attempt.planned ? 'Пробник запланирован' : 'Результат сохранён', { type: 'success' });
    },
    [showToast]
  );

  const deleteExamAttempt = useCallback(
    (subject: ExamSubjectKey, id: string) => {
      setExams((prev) => {
        const current = prev[subject];
        if (!current) return prev;
        return {
          ...prev,
          [subject]: { ...current, attempts: current.attempts.filter((a) => a.id !== id) },
        };
      });
      showToast('Пробник удалён', { type: 'info' });
    },
    [showToast]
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
        setLessons(data.lessons.map(normalizeLesson));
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
  const lastAutoSyncRef = useRef(0);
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
    const onOnline = () => maybeSync(true);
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
  }, [syncSheets, profile.sheetsAutoSync]);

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
    sheetsSyncError,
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
