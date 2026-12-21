import { EXAM_SUBJECTS, SUBJECTS } from '../constants/planner';
import type {
  ExamAttempt,
  ExamAttemptSheetBaseline,
  ExamSubjectKey,
  Lesson,
  LessonSheetBaseline,
  Priority,
  SubjectKey,
} from '../types/planner';

const PRIORITY_LABELS: Record<Priority, string> = {
  high: 'Высокий',
  medium: 'Средний',
  low: 'Низкий',
};

function serializeSubtasksKey(subtasks: Lesson['subtasks']): string {
  return (subtasks || []).map((s) => `${s.done ? '1' : '0'}:${s.text}`).join('|');
}

function serializeFilesKey(files: Lesson['files']): string {
  return (files || []).map((f) => `${f.name}|${f.url}`).join(';;');
}

function serializeSubjectsKey(subjects: SubjectKey[]): string {
  return [...(subjects || [])].sort().join(',');
}

export function extractLessonBaseline(l: Pick<
  Lesson,
  | 'title'
  | 'date'
  | 'startTime'
  | 'duration'
  | 'status'
  | 'priority'
  | 'notes'
  | 'platform'
  | 'link'
  | 'subjects'
  | 'subtasks'
  | 'files'
>): LessonSheetBaseline {
  return {
    title: l.title || '',
    date: l.date || '',
    startTime: l.startTime || '',
    duration: String(l.duration ?? '').replace(/[^\d]/g, ''),
    status: l.status === 'done' ? 'done' : 'planned',
    priority: l.priority || 'medium',
    notes: l.notes || '',
    platform: l.platform || '',
    link: l.link || '',
    subjects: [...(l.subjects || [])],
    subtasksKey: serializeSubtasksKey(l.subtasks),
    filesKey: serializeFilesKey(l.files),
  };
}

export function extractExamBaseline(a: Pick<
  ExamAttempt,
  'date' | 'note' | 'planned' | 'primary' | 'secondary' | 'totalMinutes' | 'taskScores'
>): ExamAttemptSheetBaseline {
  return {
    date: a.date || '',
    note: a.note || '',
    planned: Boolean(a.planned),
    primary: Number(a.primary) || 0,
    secondary: Number(a.secondary) || 0,
    totalMinutes: a.totalMinutes,
    taskScoresKey: (a.taskScores || []).join(','),
  };
}

/**
 * 3-way merge between incoming Google Sheet row (`sl`) and existing local lesson (`old`).
 * Guarantees local edits (e.g. adding startTime/duration in Calendar or Modal) are NEVER
 * overwritten by stale CSV pulls if the user changed that field locally while the Sheet
 * still holds the previous baseline value.
 */
export function mergeSheetLessonWithLocal(
  sl: Lesson,
  old?: Lesson,
  options?: { hasPendingOp?: boolean }
): Lesson {
  const incomingBaseline = extractLessonBaseline(sl);
  if (!old) {
    return {
      ...sl,
      sheetBaseline: incomingBaseline,
    };
  }

  if (options?.hasPendingOp) {
    return {
      ...old,
      source: 'sheet',
      sheetRowId: sl.sheetRowId || old.sheetRowId,
      sheetStatus: sl.status,
      sheetBaseline: old.sheetBaseline ?? incomingBaseline,
    };
  }

  const base = old.sheetBaseline;
  const oldBaseline = extractLessonBaseline(old);

  if (!base) {
    // Legacy synced lesson without a baseline yet: preserve subtasks & status intelligence,
    // and also keep date/startTime/duration if local has them while sheet is empty.
    const mergedSubtasks = sl.subtasks.map((st) => {
      const prevSt = old.subtasks.find((os) => os.text === st.text);
      return prevSt ? { ...st, done: prevSt.done || st.done } : st;
    });
    let resolvedStatus = sl.status;
    if (old.sheetStatus !== undefined) {
      resolvedStatus = sl.status !== old.sheetStatus ? sl.status : old.status;
    } else {
      resolvedStatus = sl.status === 'done' ? 'done' : old.status;
    }

    const keptDate = old.date && !sl.date ? old.date : sl.date;
    const keptStartTime = old.startTime && !sl.startTime ? old.startTime : sl.startTime;
    const keptDuration =
      oldBaseline.duration && !incomingBaseline.duration ? old.duration : sl.duration;

    return {
      ...sl,
      id: old.id,
      sheetRowId: sl.sheetRowId || old.sheetRowId,
      date: keptDate,
      startTime: keptStartTime,
      duration: keptDuration,
      subtasks: mergedSubtasks,
      sheetStatus: sl.status,
      status: resolvedStatus,
      completedAt:
        resolvedStatus === 'done'
          ? old.completedAt || sl.completedAt || new Date().toISOString()
          : undefined,
      sheetBaseline: incomingBaseline,
    };
  }

  const pick = <T,>(
    localVal: T,
    sheetVal: T,
    baseVal: T,
    eq: (a: T, b: T) => boolean = (a, b) => a === b
  ): T => {
    const localChanged = !eq(localVal, baseVal);
    const sheetChanged = !eq(sheetVal, baseVal);
    if (localChanged && !sheetChanged) return localVal;
    return sheetVal;
  };

  const title = pick(oldBaseline.title, incomingBaseline.title, base.title);
  const date = pick(oldBaseline.date, incomingBaseline.date, base.date);
  const startTime = pick(oldBaseline.startTime, incomingBaseline.startTime, base.startTime);
  const duration = pick(oldBaseline.duration, incomingBaseline.duration, base.duration);
  const status = pick(oldBaseline.status, incomingBaseline.status, base.status);
  const priority = pick(oldBaseline.priority, incomingBaseline.priority, base.priority);
  const notes = pick(oldBaseline.notes, incomingBaseline.notes, base.notes);
  const platform = pick(oldBaseline.platform, incomingBaseline.platform, base.platform);
  const link = pick(oldBaseline.link, incomingBaseline.link, base.link);
  const subjects = pick(
    old.subjects,
    sl.subjects,
    base.subjects,
    (a, b) => serializeSubjectsKey(a) === serializeSubjectsKey(b)
  );

  const localSubtasksChanged = oldBaseline.subtasksKey !== base.subtasksKey;
  const sheetSubtasksChanged = incomingBaseline.subtasksKey !== base.subtasksKey;
  const subtasks =
    localSubtasksChanged && !sheetSubtasksChanged
      ? old.subtasks
      : sl.subtasks.map((st) => {
          const prevSt = old.subtasks.find((os) => os.text === st.text);
          return prevSt && !sheetSubtasksChanged ? { ...st, done: prevSt.done } : st;
        });

  const localFilesChanged = oldBaseline.filesKey !== base.filesKey;
  const sheetFilesChanged = incomingBaseline.filesKey !== base.filesKey;
  const files = localFilesChanged && !sheetFilesChanged ? old.files : sl.files;

  return {
    ...sl,
    id: old.id,
    source: 'sheet',
    sheetRowId: sl.sheetRowId || old.sheetRowId,
    title,
    date,
    startTime: startTime || undefined,
    duration,
    status,
    sheetStatus: sl.status,
    priority,
    notes,
    platform,
    link,
    subjects,
    subtasks,
    files,
    completedAt:
      status === 'done'
        ? old.completedAt || sl.completedAt || new Date().toISOString()
        : undefined,
    sheetBaseline: incomingBaseline,
  };
}

export function mergeSheetExamWithLocal(
  incoming: ExamAttempt,
  old?: ExamAttempt
): ExamAttempt {
  const incomingBase = extractExamBaseline(incoming);
  if (!old) {
    return {
      ...incoming,
      sheetBaseline: incomingBase,
    };
  }
  const base = old.sheetBaseline;
  if (!base) {
    return {
      ...incoming,
      id: old.id,
      sheetRowId: incoming.sheetRowId || old.sheetRowId,
      sheetBaseline: incomingBase,
    };
  }

  const oldBase = extractExamBaseline(old);
  const localChanged =
    oldBase.date !== base.date ||
    oldBase.note !== base.note ||
    oldBase.planned !== base.planned ||
    oldBase.primary !== base.primary ||
    oldBase.secondary !== base.secondary ||
    oldBase.totalMinutes !== base.totalMinutes ||
    oldBase.taskScoresKey !== base.taskScoresKey;

  const sheetChanged =
    incomingBase.date !== base.date ||
    incomingBase.note !== base.note ||
    incomingBase.planned !== base.planned ||
    incomingBase.primary !== base.primary ||
    incomingBase.secondary !== base.secondary ||
    incomingBase.totalMinutes !== base.totalMinutes ||
    incomingBase.taskScoresKey !== base.taskScoresKey;

  if (localChanged && !sheetChanged) {
    return {
      ...old,
      sheetRowId: incoming.sheetRowId || old.sheetRowId,
      sheetBaseline: incomingBase,
    };
  }

  return {
    ...incoming,
    id: old.id,
    sheetRowId: incoming.sheetRowId || old.sheetRowId,
    sheetBaseline: incomingBase,
  };
}

export function extractSheetGid(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const m = rawUrl.match(/[#&?]gid=(\d+)/i);
  return m ? m[1] : undefined;
}

export interface SheetSyncOperation {
  op: 'upsert_lesson' | 'delete_lesson' | 'upsert_exam' | 'delete_exam' | 'dedupe_rows';
  syncId: string;
  matchTitle?: string;
  matchDate?: string;
  matchSubject?: string;
  row?: Record<string, string>;
}

function formatSubjectsForSheet(subjects: SubjectKey[]): string {
  return (subjects || [])
    .map((key) => SUBJECTS.find((s) => s.key === key)?.label || key)
    .join(', ');
}

export function buildLessonSyncOp(
  op: 'upsert_lesson' | 'delete_lesson',
  lesson: Lesson,
  matchOverride?: { title?: string; date?: string }
): SheetSyncOperation {
  const syncId = lesson.sheetRowId || lesson.id;
  const matchTitle = matchOverride?.title ?? lesson.sheetBaseline?.title ?? lesson.title;
  const matchDate = matchOverride?.date ?? lesson.sheetBaseline?.date ?? (lesson.date || '');

  if (op === 'delete_lesson') {
    return {
      op: 'delete_lesson',
      syncId,
      matchTitle,
      matchDate,
    };
  }

  const totalSub = (lesson.subtasks || []).length;
  const doneSub = (lesson.subtasks || []).filter((s) => s.done).length;
  const donePct =
    lesson.status === 'done'
      ? '100%'
      : totalSub > 0
        ? `${Math.round((doneSub / totalSub) * 100)}%`
        : '0%';

  const subtasksStr = (lesson.subtasks || [])
    .map((s) => (s.done ? `✓ ${s.text}` : s.text))
    .join(' | ');
  const filesStr = (lesson.files || []).map((f) => f.url).filter(Boolean).join(' | ');
  const durClean = String(lesson.duration ?? '').replace(/[^\d]/g, '');

  return {
    op: 'upsert_lesson',
    syncId,
    matchTitle,
    matchDate,
    row: {
      type: 'Урок',
      date: lesson.date || '',
      startTime: lesson.startTime || '',
      duration: durClean,
      status: lesson.status === 'done' ? 'Выполнено' : 'План',
      subject: formatSubjectsForSheet(lesson.subjects),
      title: lesson.title || '',
      platform: lesson.platform || '',
      priority: PRIORITY_LABELS[lesson.priority || 'medium'],
      primaryScore: '',
      secondaryScore: '',
      taskScores: '',
      link: lesson.link || '',
      subtasks: subtasksStr,
      files: filesStr,
      done: donePct,
      notes: lesson.notes || '',
      id: syncId,
    },
  };
}

export function buildExamSyncOp(
  op: 'upsert_exam' | 'delete_exam',
  subject: ExamSubjectKey,
  attempt: ExamAttempt,
  matchOverride?: { note?: string; date?: string }
): SheetSyncOperation {
  const subjLabel = EXAM_SUBJECTS.find((s) => s.key === subject)?.label || subject;
  const syncId = attempt.sheetRowId || attempt.id;
  const matchTitle = matchOverride?.note ?? attempt.sheetBaseline?.note ?? attempt.note;
  const matchDate = matchOverride?.date ?? attempt.sheetBaseline?.date ?? attempt.date;

  if (op === 'delete_exam') {
    return {
      op: 'delete_exam',
      syncId,
      matchTitle,
      matchDate,
      matchSubject: subjLabel,
    };
  }

  const scoresText = attempt.planned
    ? ''
    : (attempt.taskScores || []).map((v, i) => `№${i + 1}:${v}`).join(' ');

  return {
    op: 'upsert_exam',
    syncId,
    matchTitle,
    matchDate,
    matchSubject: subjLabel,
    row: {
      type: 'Пробник',
      date: attempt.date || '',
      startTime: '10:00',
      duration: attempt.totalMinutes ? String(attempt.totalMinutes) : '',
      status: attempt.planned ? 'План' : 'Выполнено',
      subject: subjLabel,
      title: attempt.note || `Пробник (${subjLabel})`,
      platform: '',
      priority: '',
      primaryScore: attempt.planned ? '' : String(attempt.primary),
      secondaryScore: attempt.planned ? '' : String(attempt.secondary),
      taskScores: scoresText,
      link: '',
      subtasks: '',
      files: '',
      done: attempt.planned ? '0%' : '100%',
      notes: '',
      id: syncId,
    },
  };
}

export function validateAppsScriptUrl(scriptUrl: string): string {
  const cleanUrl = scriptUrl.trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\//i.test(cleanUrl)) {
    throw new Error('Укажите ссылку вида https://script.google.com/macros/s/…/exec');
  }
  if (/\/dev(\?|$)/i.test(cleanUrl)) {
    throw new Error(
      'Указана тестовая ссылка /dev. Нажмите «Развернуть → Новое развёртывание» и скопируйте ссылку, оканчивающуюся на /exec.'
    );
  }
  return cleanUrl;
}

const APPS_SCRIPT_FETCH_HINT =
  'Не удалось подключиться к Google Apps Script (CORS / доступ). Проверьте в таблице: Расширения → Apps Script → Начать развёртывание → Новое развёртывание: ссылка оканчивается на /exec, «Выполнять от имени: Меня», «У кого есть доступ: Все».';

export async function fetchGoogleSheetsRowsViaAppsScript(
  scriptUrl: string,
  gid?: string
): Promise<string[][]> {
  const cleanUrl = validateAppsScriptUrl(scriptUrl);

  // Prefer server-side proxy when available
  try {
    const proxyRes = await fetch('/api/sheets-script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'read', scriptUrl: cleanUrl, gid }),
    });
    if (proxyRes.status !== 404 && proxyRes.status !== 405) {
      const text = await proxyRes.text();
      if (!text.trim().startsWith('<')) {
        const payload = JSON.parse(text) as { ok?: boolean; rows?: string[][]; error?: string };
        if (!proxyRes.ok || payload.error) {
          throw new Error(payload.error || `HTTP ${proxyRes.status}`);
        }
        return Array.isArray(payload.rows) ? payload.rows : [];
      }
    }
  } catch (proxyErr) {
    if (
      proxyErr instanceof Error &&
      proxyErr.name !== 'TypeError' &&
      proxyErr.name !== 'SyntaxError'
    ) {
      throw proxyErr;
    }
  }

  const sep = cleanUrl.includes('?') ? '&' : '?';
  const gidQ = gid ? `gid=${encodeURIComponent(gid)}&` : '';
  const finalUrl = `${cleanUrl}${sep}${gidQ}t=${Date.now()}`;
  let res: Response;
  try {
    res = await fetch(finalUrl, {
      cache: 'no-store',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(APPS_SCRIPT_FETCH_HINT);
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} при чтении таблицы через Apps Script`);
  }
  const text = await res.text();
  if (text.trim().startsWith('<')) {
    throw new Error(
      'Скрипт вернул HTML вместо JSON — проверьте, что в развёртывании выбрано «Доступ: Все».'
    );
  }
  const payload = JSON.parse(text) as { ok?: boolean; rows?: string[][]; error?: string };
  if (payload.error) throw new Error(payload.error);
  return Array.isArray(payload.rows) ? payload.rows : [];
}

export async function pushSheetBatchViaAppsScript(
  scriptUrl: string,
  gid: string | undefined,
  operations: SheetSyncOperation[]
): Promise<{ applied: number }> {
  if (!operations.length) return { applied: 0 };
  const cleanUrl = validateAppsScriptUrl(scriptUrl);
  const bodyPayload = { action: 'sync_batch', gid: gid || '', operations };

  try {
    const proxyRes = await fetch('/api/sheets-script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'write', scriptUrl: cleanUrl, payload: bodyPayload }),
    });
    if (proxyRes.status !== 404 && proxyRes.status !== 405) {
      const text = await proxyRes.text();
      if (!text.trim().startsWith('<')) {
        const payload = JSON.parse(text) as { ok?: boolean; applied?: number; error?: string };
        if (!proxyRes.ok || payload.error) {
          throw new Error(payload.error || `HTTP ${proxyRes.status}`);
        }
        return { applied: payload.applied ?? operations.length };
      }
    }
  } catch (proxyErr) {
    if (
      proxyErr instanceof Error &&
      proxyErr.name !== 'TypeError' &&
      proxyErr.name !== 'SyntaxError'
    ) {
      throw proxyErr;
    }
  }

  // Direct POST with text/plain avoids CORS preflight on static hosting (GitHub Pages)
  let res: Response;
  try {
    res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyPayload),
      cache: 'no-store',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(APPS_SCRIPT_FETCH_HINT);
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} при записи в Google Таблицу`);
  }
  const text = await res.text();
  if (text.trim().startsWith('<')) {
    throw new Error(
      'Apps Script вернул HTML вместо JSON — проверьте права «Кто имеет доступ: Все» в развёртывании.'
    );
  }
  const json = JSON.parse(text) as { ok?: boolean; applied?: number; error?: string };
  if (json.error) throw new Error(json.error);
  return { applied: json.applied ?? operations.length };
}

export function buildSheetsAppsScriptCode(): string {
  return String.raw`const DEFAULT_HEADERS = [
  'Тип', 'Дата', 'Время начала', 'Длительность (мин)', 'Статус',
  'Предмет', 'Название', 'Платформа', 'Приоритет',
  'Первичный балл', 'Вторичный балл', 'Баллы по заданиям',
  'Ссылка', 'Подзадачи', 'Файлы', 'Выполнено', 'Заметки', 'ID'
];

const TEXT_COLUMNS = ['date', 'startTime', 'duration', 'primaryScore', 'secondaryScore', 'taskScores', 'id'];

function resolveTargetSheet(ss, gid) {
  if (gid) {
    const targetId = Number(gid);
    const sheets = ss.getSheets();
    for (var i = 0; i < sheets.length; i++) {
      if (sheets[i].getSheetId() === targetId) return sheets[i];
    }
  }
  return ss.getSheets()[0];
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function findHeaderIndex(headerLower, keywords, exclude) {
  var ex = exclude || [];
  for (var i = 0; i < headerLower.length; i++) {
    var h = headerLower[i];
    for (var k = 0; k < keywords.length; k++) {
      if (h === keywords[k]) return i;
    }
  }
  for (var j = 0; j < headerLower.length; j++) {
    var hj = headerLower[j];
    var skip = false;
    for (var e = 0; e < ex.length; e++) {
      if (hj.indexOf(ex[e]) !== -1) { skip = true; break; }
    }
    if (skip) continue;
    for (var kk = 0; kk < keywords.length; kk++) {
      if (hj.indexOf(keywords[kk]) !== -1) return j;
    }
  }
  return -1;
}

function buildColumnMap(sheet) {
  var lastCol = sheet.getLastColumn();
  if (sheet.getLastRow() === 0 || lastCol === 0) {
    sheet.getRange(1, 1, 1, DEFAULT_HEADERS.length).setValues([DEFAULT_HEADERS]);
    lastCol = DEFAULT_HEADERS.length;
  }
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function(c) {
    return String(c || '').trim();
  });
  var lower = headers.map(function(h) { return h.toLowerCase(); });

  var idIdx = lower.findIndex(function(h) { return h === 'id' || h === 'код' || h === 'ключ'; });
  if (idIdx === -1) {
    idIdx = headers.length;
    sheet.getRange(1, idIdx + 1).setValue('ID');
    headers.push('ID');
    lower.push('id');
  }

  var startTimeIdx = -1;
  for (var i = 0; i < lower.length; i++) {
    var h = lower[i];
    if (h.indexOf('минут') !== -1 || h.indexOf('длительн') !== -1 || h.indexOf('продолжит') !== -1) continue;
    if (h === 'время начала' || h === 'начало' || h === 'время' || h === 'start' || h === 'time' ||
        h.indexOf('время начала') !== -1 || h.indexOf('начало') !== -1 || h.indexOf('start') !== -1) {
      startTimeIdx = i;
      break;
    }
  }
  if (startTimeIdx === -1) {
    startTimeIdx = headers.length;
    sheet.getRange(1, startTimeIdx + 1).setValue('Время начала');
    headers.push('Время начала');
    lower.push('время начала');
  }

  var durationIdx = findHeaderIndex(lower, ['минут', 'длительн', 'продолжит', 'мин', 'duration', 'min']);
  if (durationIdx === -1) {
    durationIdx = headers.length;
    sheet.getRange(1, durationIdx + 1).setValue('Длительность (мин)');
    headers.push('Длительность (мин)');
    lower.push('длительность (мин)');
  }

  var statusIdx = findHeaderIndex(lower, ['статус', 'status', 'состояние']);
  if (statusIdx === -1) {
    statusIdx = headers.length;
    sheet.getRange(1, statusIdx + 1).setValue('Статус');
    headers.push('Статус');
    lower.push('статус');
  }

  var doneIdx = -1;
  for (var d = 0; d < lower.length; d++) {
    var dh = lower[d];
    if (dh.indexOf('дата') !== -1) continue;
    if (dh === 'выполнено' || dh === 'прогресс' || dh === 'done' || dh === 'progress' || dh === '%' ||
        dh.indexOf('выполн') !== -1 || dh.indexOf('прогресс') !== -1 || dh.indexOf('done') !== -1 || dh.indexOf('progress') !== -1 || dh.indexOf('%') !== -1) {
      doneIdx = d;
      break;
    }
  }

  return {
    totalCols: headers.length,
    type: findHeaderIndex(lower, ['тип', 'вид', 'категория', 'type', 'kind']),
    date: findHeaderIndex(lower, ['дата', 'date', 'день'], ['выполн', 'создан', 'обновл']),
    startTime: startTimeIdx,
    duration: durationIdx,
    status: statusIdx,
    subject: findHeaderIndex(lower, ['предмет', 'subject', 'дисциплина']),
    title: findHeaderIndex(
      lower,
      ['название', 'урок', 'тема', 'задание', 'задача', 'title', 'lesson', 'name'],
      ['тип', 'статус', 'ссылк', 'дат', 'врем', 'длительн', 'приоритет', 'примечан', 'id', 'файл', 'подзадач', 'балл']
    ),
    platform: findHeaderIndex(lower, ['платформа', 'школа', 'источник', 'курс', 'platform', 'school']),
    priority: findHeaderIndex(lower, ['приоритет', 'важн', 'priority']),
    primaryScore: findHeaderIndex(lower, ['первичн', 'primary']),
    secondaryScore: findHeaderIndex(lower, ['вторичн', 'тестов', 'secondary']),
    taskScores: findHeaderIndex(lower, ['баллы по задан', 'по заданиям', 'taskscores']),
    link: findHeaderIndex(lower, ['ссылка', 'видео', 'url', 'link']),
    subtasks: findHeaderIndex(lower, ['подзадач', 'чек-лист', 'чеклист', 'пункт', 'subtask']),
    files: findHeaderIndex(lower, ['файл', 'материал', 'конспект', 'file', 'material']),
    done: doneIdx,
    notes: findHeaderIndex(lower, ['заметк', 'коммент', 'примечан', 'описание', 'note', 'comment']),
    id: idIdx
  };
}

var RU_MONTHS = {
  'янв': '01', 'фев': '02', 'мар': '03', 'апр': '04',
  'май': '05', 'мая': '05', 'июн': '06', 'июл': '07',
  'авг': '08', 'сен': '09', 'сент': '09', 'окт': '10',
  'ноя': '11', 'дек': '12'
};

function norm(s) {
  return String(s || '')
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/ё/gi, 'е')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normDate(s) {
  var t = String(s || '').replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  var m = t.match(/(?:^|\s)(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:\s|г|$)/i);
  if (m) {
    var y = m[3].length === 2 ? '20' + m[3] : m[3];
    return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }
  m = t.match(/(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?:\b|T|\s|$)/);
  if (m) {
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  }
  m = t.toLowerCase().match(/(?:^|\s)(\d{1,2})\s+([а-яё]{3,})\.?(?:\s+(\d{4}))?/);
  if (m) {
    var mon = RU_MONTHS[m[2].slice(0, 4)] || RU_MONTHS[m[2].slice(0, 3)];
    if (mon) {
      var yr = m[3] ? m[3] : String(new Date().getFullYear());
      return yr + '-' + mon + '-' + ('0' + m[1]).slice(-2);
    }
  }
  return t.toLowerCase();
}

function findMatchingRowNumber(sheet, cols, op, claimed) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var values = sheet.getRange(2, 1, lastRow - 1, cols.totalCols).getDisplayValues();
  var targetId = String(op.syncId || '').trim();
  var targetTitle = norm(op.matchTitle || (op.row && op.row.title));
  var targetDate = normDate(op.matchDate || (op.row && op.row.date));
  var isExamOp = op.op === 'upsert_exam' || op.op === 'delete_exam';
  var isUpsert = op.op === 'upsert_lesson' || op.op === 'upsert_exam';

  // 1. Exact ID match
  if (cols.id >= 0 && targetId) {
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][cols.id] || '').trim() === targetId) {
        return i + 2;
      }
    }
  }

  // 2. Match by Title + normalized Date (+ Type), skipping rows owned by another ID
  if (cols.title >= 0 && targetTitle) {
    for (var j = 0; j < values.length; j++) {
      var rn = j + 2;
      if (claimed && claimed[rn]) continue;
      var row = values[j];
      var existingRowId = cols.id >= 0 ? String(row[cols.id] || '').trim() : '';
      if (existingRowId && targetId && existingRowId !== targetId) continue;

      var rowType = cols.type >= 0 ? norm(row[cols.type]) : '';
      var rowIsExam = /пробник|ким|exam|mock/.test(rowType);
      if (rowIsExam !== isExamOp) continue;

      var rowTitle = norm(row[cols.title]);
      var rowDate = cols.date >= 0 ? normDate(row[cols.date]) : '';
      if (rowTitle === targetTitle && (!targetDate || !rowDate || rowDate === targetDate)) {
        return rn;
      }
    }

    // 3. Unique ID-less row with the same title
    var titleOnlyMatch = -1;
    var titleOnlyCount = 0;
    for (var k = 0; k < values.length; k++) {
      var rn2 = k + 2;
      if (claimed && claimed[rn2]) continue;
      var r2 = values[k];
      var id2 = cols.id >= 0 ? String(r2[cols.id] || '').trim() : '';
      if (id2) continue;

      var type2 = cols.type >= 0 ? norm(r2[cols.type]) : '';
      var isExam2 = /пробник|ким|exam|mock/.test(type2);
      if (isExam2 !== isExamOp) continue;

      if (norm(r2[cols.title]) === targetTitle) {
        titleOnlyMatch = rn2;
        titleOnlyCount++;
      }
    }
    if (titleOnlyCount === 1) {
      return titleOnlyMatch;
    }

    // 4. Duplicate guard on upsert: if an unclaimed row already has exact same title + date + type (+ subject when both present), reuse it
    if (isUpsert && targetDate) {
      var targetSubj = cols.subject >= 0 && op.row && op.row.subject ? norm(op.row.subject) : '';
      for (var m = 0; m < values.length; m++) {
        var rn3 = m + 2;
        if (claimed && claimed[rn3]) continue;
        var r3 = values[m];
        var type3 = cols.type >= 0 ? norm(r3[cols.type]) : '';
        var isExam3 = /пробник|ким|exam|mock/.test(type3);
        if (isExam3 !== isExamOp) continue;
        var subj3 = cols.subject >= 0 ? norm(r3[cols.subject]) : '';
        if (targetSubj && subj3 && targetSubj !== subj3) continue;
        if (norm(r3[cols.title]) === targetTitle && cols.date >= 0 && normDate(r3[cols.date]) === targetDate) {
          return rn3;
        }
      }
    }
  }
  return -1;
}

function dedupeSheetRows(sheet, cols) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 3 || cols.title < 0) return 0;
  var values = sheet.getRange(2, 1, lastRow - 1, cols.totalCols).getDisplayValues();
  var groups = {};
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var title = norm(row[cols.title]);
    if (!title) continue;
    var rowType = cols.type >= 0 ? norm(row[cols.type]) : '';
    var isExam = /пробник|ким|exam|mock/.test(rowType) ? 'E' : 'L';
    var d = cols.date >= 0 ? normDate(row[cols.date]) : '';
    var subj = cols.subject >= 0 ? norm(row[cols.subject]) : '';
    var key = isExam + '|' + title + '|' + d + '|' + subj;
    var statusDone = cols.status >= 0 && /выполн|готов|сдел|done/i.test(String(row[cols.status] || ''));
    var doneRaw = cols.done >= 0 ? String(row[cols.done] || '').replace(/\s+/g, '').toLowerCase() : '';
    var doneFlag = doneRaw === 'true' || doneRaw === '100%' || doneRaw === '1' || doneRaw === 'да' || doneRaw === 'yes' || doneRaw === '✓' || doneRaw === '✔';
    var score =
      (cols.id >= 0 && String(row[cols.id] || '').trim() ? 8 : 0) +
      (statusDone || doneFlag ? 4 : 0) +
      (cols.startTime >= 0 && String(row[cols.startTime] || '').trim() ? 2 : 0) +
      (cols.duration >= 0 && String(row[cols.duration] || '').trim() ? 1 : 0) +
      (cols.notes >= 0 && String(row[cols.notes] || '').trim() ? 1 : 0);
    if (!groups[key]) groups[key] = [];
    groups[key].push({ rowNum: i + 2, score: score });
  }
  var toDelete = [];
  var keys = Object.keys(groups);
  for (var k = 0; k < keys.length; k++) {
    var arr = groups[keys[k]];
    if (arr.length <= 1) continue;
    arr.sort(function(a, b) { return b.score - a.score || a.rowNum - b.rowNum; });
    for (var j = 1; j < arr.length; j++) {
      toDelete.push(arr[j].rowNum);
    }
  }
  toDelete.sort(function(a, b) { return b - a; });
  for (var x = 0; x < toDelete.length; x++) {
    sheet.deleteRow(toDelete[x]);
  }
  return toDelete.length;
}

function writeRowData(sheet, cols, rowNum, dataObj) {
  var rowRange = sheet.getRange(rowNum, 1, 1, cols.totalCols);
  var exists = rowNum <= sheet.getLastRow();
  var existing = exists ? rowRange.getValues()[0] : new Array(cols.totalCols).fill('');
  var display = exists ? rowRange.getDisplayValues()[0] : new Array(cols.totalCols).fill('');
  var validations = rowRange.getDataValidations()[0];

  var keys = Object.keys(dataObj);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var colIdx = cols[k];
    if (typeof colIdx === 'number' && colIdx >= 0 && colIdx < cols.totalCols) {
      var val = dataObj[k] != null ? String(dataObj[k]) : '';
      if (k === 'date' && display[colIdx] && normDate(display[colIdx]) === normDate(val)) {
        continue;
      }
      var rule = validations[colIdx];
      var isCheckbox = (rule && rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.CHECKBOX) ||
        typeof existing[colIdx] === 'boolean';
      if (isCheckbox && (k === 'done' || k === 'status')) {
        existing[colIdx] = k === 'done' ? val === '100%' : norm(val) === 'выполнено';
        continue;
      }
      existing[colIdx] = val;
      if (TEXT_COLUMNS.indexOf(k) !== -1) {
        sheet.getRange(rowNum, colIdx + 1).setNumberFormat('@');
      }
    }
  }
  rowRange.setValues([existing]);
}

function doGet(e) {
  try {
    var gid = e && e.parameter ? e.parameter.gid : '';
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = resolveTargetSheet(ss, gid);
    var rows = sheet.getDataRange().getDisplayValues();
    return jsonResponse({ ok: true, rows: rows, updatedAt: Date.now() });
  } catch (err) {
    return jsonResponse({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = resolveTargetSheet(ss, body.gid);
    var cols = buildColumnMap(sheet);
    var ops = Array.isArray(body.operations) ? body.operations : [];
    var applied = 0;
    var claimed = {};

    for (var i = 0; i < ops.length; i++) {
      var op = ops[i];
      if (!op || !op.op) continue;

      if (op.op === 'dedupe_rows') {
        applied += dedupeSheetRows(sheet, cols);
        claimed = {};
        continue;
      }

      var rowNum = findMatchingRowNumber(sheet, cols, op, claimed);

      if (op.op === 'delete_lesson' || op.op === 'delete_exam') {
        if (rowNum >= 2) {
          sheet.deleteRow(rowNum);
          claimed = {};
          applied++;
        }
      } else if (op.op === 'upsert_lesson' || op.op === 'upsert_exam') {
        if (rowNum < 2) {
          rowNum = Math.max(2, sheet.getLastRow() + 1);
        }
        claimed[rowNum] = true;
        writeRowData(sheet, cols, rowNum, op.row || {});
        applied++;
      }
    }

    return jsonResponse({ ok: true, applied: applied, updatedAt: Date.now() });
  } catch (err) {
    return jsonResponse({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}`;
}
