import { QUOTES, SUBJECTS } from '../constants/planner';
import type { FileType, Lesson, LessonGroupKey, SubjectKey } from '../types/planner';

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(iso: string | undefined, n: number): string {
  const d = new Date((iso || todayISO()) + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export function formatDateLong(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  const days = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  return `${days[d.getDay()]}, ${d.getDate()} ${d.toLocaleDateString('ru-RU', { month: 'long' })}`;
}

export function formatDuration(min?: number | string): string {
  const num = Number(min);
  if (!num || num <= 0) return '';
  if (num < 60) return `${num}м`;
  const h = Math.floor(num / 60);
  const m = num % 60;
  return m ? `${h}ч ${m}м` : `${h}ч`;
}

export function sumDuration(items: Lesson[]): number {
  return items.reduce((s, l) => s + (Number(l.duration) || 0), 0);
}

export function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 6) return 'Поздняя подготовка';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  if (h < 23) return 'Добрый вечер';
  return 'Поздний вечер';
}

export function getQuoteOfDay() {
  return QUOTES[Math.floor(Date.now() / (1000 * 60 * 60 * 24)) % QUOTES.length];
}

export function getSubjectInfo(k: SubjectKey | string | null | undefined) {
  return SUBJECTS.find((s) => s.key === k);
}

export function getPlatformInfo(name?: string) {
  if (!name) return null;
  const n = name.toLowerCase();
  if (n.includes('100') || n.includes('стобалл')) return { badgeBg: 'bg-indigo-600 text-white', label: '100', title: name };
  if (n.includes('вебиум') || n.includes('webium')) return { badgeBg: 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900', label: 'W', title: name };
  if (n.includes('школково') || n.includes('shkolkovo')) return { badgeBg: 'bg-orange-500 text-white', label: 'Ш', title: name };
  if (n.includes('бобр') || n.includes('bobr')) return { badgeBg: 'bg-emerald-600 text-white', label: 'Б', title: name };
  if (n.includes('youtube') || n.includes('ютуб')) return { badgeBg: 'bg-red-600 text-white', label: 'YT', title: name };
  return { badgeBg: 'bg-slate-600 text-white', label: (name[0] || '?').toUpperCase(), title: name };
}

export function calcStreak(lessons: Lesson[]): number {
  const doneDates = new Set(
    lessons.filter((l) => l.status === 'done' && l.completedAt).map((l) => l.completedAt!.slice(0, 10))
  );
  let streak = 0;
  const d = new Date();
  while (true) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (doneDates.has(key)) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else {
      if (streak === 0 && key === todayISO()) {
        d.setDate(d.getDate() - 1);
        continue;
      }
      break;
    }
  }
  return streak;
}

export function calcLongestStreak(lessons: Lesson[]): number {
  const dates = [
    ...new Set(lessons.filter((l) => l.status === 'done' && l.completedAt).map((l) => l.completedAt!.slice(0, 10))),
  ].sort();
  if (!dates.length) return 0;
  let longest = 1;
  let current = 1;
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1] + 'T00:00:00');
    const cur = new Date(dates[i] + 'T00:00:00');
    const diff = Math.round((cur.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
    if (diff === 1) {
      current++;
      longest = Math.max(longest, current);
    } else {
      current = 1;
    }
  }
  return longest;
}

export function groupFor(l: Lesson): LessonGroupKey {
  if (l.status === 'done') return 'done';
  if (!l.date) return 'nodate';
  const t = todayISO();
  const tomorrow = addDays(t, 1);
  const weekEnd = addDays(t, 7);
  if (l.date < t) return 'overdue';
  if (l.date === t) return 'today';
  if (l.date === tomorrow) return 'tomorrow';
  if (l.date <= weekEnd) return 'week';
  return 'later';
}

export function subtaskProgress(l: Lesson) {
  const total = (l.subtasks || []).length;
  if (!total) return { done: 0, total: 0, pct: 0 };
  const done = l.subtasks.filter((s) => s.done).length;
  return { done, total, pct: Math.round((done / total) * 100) };
}

export function guessFileType(s: string): FileType {
  const clean = String(s || '').toLowerCase().split('?')[0].split('#')[0];
  const ext = (clean.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'image';
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext)) return 'doc';
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'sheet';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return 'slides';
  if (['txt', 'md'].includes(ext)) return 'text';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'archive';
  if (['mp4', 'avi', 'mkv', 'mov', 'webm'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) return 'audio';
  return 'file';
}

export function fileTypeLabel(t: FileType): string {
  const map: Record<FileType, string> = {
    pdf: 'PDF',
    image: 'IMG',
    doc: 'DOC',
    sheet: 'XLS',
    slides: 'PPT',
    text: 'TXT',
    archive: 'ZIP',
    video: 'VID',
    audio: 'AUD',
    file: 'FILE',
  };
  return map[t] || 'FILE';
}

export function isHttpUrl(s: string): boolean {
  return /^https?:\/\//i.test(String(s || '').trim());
}

export function fileNameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);
    const last = p.split('/').filter(Boolean).pop() || '';
    if (last && last.includes('.')) return last;
    return u.hostname.replace('www.', '') + ' · файл';
  } catch {
    return 'Файл';
  }
}

export function generateId(prefix = 'l'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

let audioCtx: AudioContext | null = null;
export function playSound(type: 'check' | 'success' | 'tick', enabled: boolean) {
  if (!enabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g);
    g.connect(audioCtx.destination);
    if (type === 'check') {
      o.frequency.setValueAtTime(600, now);
      o.frequency.exponentialRampToValueAtTime(900, now + 0.08);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      o.start(now);
      o.stop(now + 0.14);
    } else if (type === 'success') {
      o.frequency.setValueAtTime(523, now);
      o.frequency.setValueAtTime(659, now + 0.09);
      o.frequency.setValueAtTime(784, now + 0.18);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      o.start(now);
      o.stop(now + 0.34);
    } else {
      o.frequency.value = 780;
      g.gain.setValueAtTime(0.03, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      o.start(now);
      o.stop(now + 0.05);
    }
  } catch {
    // ignore Web Audio restriction errors
  }
}

export function parseCSV(text: string): string[][] {
  let normalized = text.replace(/^\uFEFF/, '');
  let forcedDelimiter: string | null = null;

  const sepMatch = normalized.match(/^sep=(.)\r?\n/i);
  if (sepMatch) {
    forcedDelimiter = sepMatch[1] === '\\t' ? '\t' : sepMatch[1];
    normalized = normalized.slice(sepMatch[0].length);
  }

  let delimiter = forcedDelimiter;
  if (!delimiter) {
    const firstLineEnd = normalized.search(/\r?\n/);
    const headerLine = firstLineEnd >= 0 ? normalized.slice(0, firstLineEnd) : normalized;
    let commas = 0;
    let semis = 0;
    let tabs = 0;
    let q = false;
    for (let i = 0; i < headerLine.length; i++) {
      const ch = headerLine[i];
      if (ch === '"') q = !q;
      else if (!q) {
        if (ch === ',') commas++;
        else if (ch === ';') semis++;
        else if (ch === '\t') tabs++;
      }
    }
    if (tabs > commas && tabs > semis) delimiter = '\t';
    else if (semis > commas) delimiter = ';';
    else delimiter = ',';
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  const cleaned = normalized + '\n';
  for (let i = 0; i < cleaned.length; i++) {
    const c = cleaned[i];
    const n = cleaned[i + 1];
    if (c === '"') {
      if (inQuotes && n === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === delimiter && !inQuotes) {
      row.push(cur.trim());
      cur = '';
    } else if ((c === '\n' || c === '\r') && !inQuotes) {
      if (cur !== '' || row.length) {
        row.push(cur.trim());
        if (row.some((x) => x !== '')) rows.push(row);
        row = [];
        cur = '';
      }
      if (c === '\r' && n === '\n') i++;
    } else {
      cur += c;
    }
  }
  return rows;
}

function parseSheetDate(str: string): string {
  if (!str) return '';
  const s = String(str).trim();
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = '20' + y;
    const dt = new Date(+y, +mo - 1, +d);
    if (!isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseSheetTime(str: string): string | undefined {
  const m = String(str || '').trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!m) return undefined;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function parseSheetList(str: string): string[] {
  if (!str) return [];
  return String(str)
    .split(/[\n;|]+/)
    .map((s) => s.replace(/^[-•*\s]+/, '').trim())
    .filter(Boolean);
}

function stableSheetHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function normalizeGoogleSheetsCsvUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  // Already a published CSV link (/d/e/.../pub?output=csv) or explicit csv export
  if (/output=csv/i.test(trimmed) || /format=csv/i.test(trimmed) || /tqx=out:csv/i.test(trimmed)) {
    return trimmed;
  }
  // Convert standard Google Sheets link (/spreadsheets/d/<ID>/edit...) -> gviz CSV endpoint
  const match = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (match && match[1] && match[1] !== 'e') {
    const sheetId = match[1];
    const gidMatch = trimmed.match(/[#&?]gid=(\d+)/i);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
  }
  // If user pasted /d/e/.../pubhtml -> switch to pub?output=csv
  if (/docs\.google\.com\/spreadsheets\/d\/e\/[^/]+\/pubhtml/i.test(trimmed)) {
    return trimmed.replace(/\/pubhtml(\?.*)?$/i, '?output=csv');
  }
  return trimmed;
}

export function generateSheetsTemplateCsv(): string {
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);
  const day3 = addDays(today, 3);
  const rows = [
    [
      'Дата',
      'Время начала',
      'Длительность (мин)',
      'Статус',
      'Предмет',
      'Урок',
      'Платформа',
      'Приоритет',
      'Ссылка',
      'Подзадачи',
      'Файлы',
      'Выполнено',
      'Заметки',
    ],
    [
      today,
      '16:00',
      '45',
      'План',
      'Профильная математика',
      'Параметры (№18): графический метод',
      '100балльный',
      'Высокий',
      'https://youtube.com/',
      'Повторить окружности | Решить 5 задач',
      'https://fipi.ru/ege',
      '0%',
      'Обратить внимание на ОДЗ',
    ],
    [
      today,
      '17:15',
      '50',
      'План',
      'Физика',
      'Электромагнитная индукция (№24)',
      'Вебиум',
      'Высокий',
      'https://youtube.com/',
      'Правило Ленца | Задачи на контур',
      'https://fipi.ru/ege',
      '0%',
      'Выписать формулы ЭДС',
    ],
    [
      tomorrow,
      '15:30',
      '60',
      'План',
      'Русский язык',
      'Сочинение ЕГЭ (№27): комментарий проблемы',
      'Вебиум',
      'Средний',
      'https://youtube.com/',
      'Найти 2 примера | Связка и анализ',
      'https://fipi.ru/ege',
      '0%',
      'Проверить речевые клише',
    ],
    [
      tomorrow,
      '18:00',
      '50',
      'План',
      'Информатика',
      'Задание №27: кластеризация точек',
      'Школково',
      'Средний',
      'https://youtube.com/',
      'Написать код в Python | Проверить центроиды',
      'https://fipi.ru/ege',
      '0%',
      'Сравнить ответы для A и B',
    ],
    [
      dayAfter,
      '16:30',
      '40',
      'Выполнено',
      'Профильная математика',
      'Стереометрия №14: метод координат',
      'Школково',
      'Низкий',
      'https://youtube.com/',
      'Угол между плоскостями | Сделать чертёж',
      'https://fipi.ru/ege',
      '100%',
      'Готово к повторению через 3 дня',
    ],
    [
      day3,
      '19:00',
      '35',
      'План',
      'Русский язык',
      'Пунктуация в СПП (№19–20)',
      '100балльный',
      'Средний',
      'https://youtube.com/',
      'Разобрать стык союзов | Решить 10 заданий',
      'https://fipi.ru/ege',
      '0%',
      'Выучить исключения «то, но, так»',
    ],
  ];
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  return '\uFEFF' + csv;
}

export function mapSheetRows(rows: string[][]): Lesson[] {
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());

  const findCol = (keywords: string[]): number =>
    header.findIndex((h) => keywords.some((kw) => h === kw || h.includes(kw)));

  const titleColHeader = findCol(['урок', 'название', 'тема', 'задание', 'задача', 'title', 'lesson', 'name']);
  const hasHeader = titleColHeader !== -1;

  const colIdx = hasHeader
    ? {
        date: findCol(['дата', 'date', 'день']),
        startTime: header.findIndex(
          (h) =>
            !h.includes('минут') &&
            !h.includes('длительн') &&
            !h.includes('продолжит') &&
            ['время начала', 'начало', 'время', 'start', 'time'].some((kw) => h === kw || h.includes(kw))
        ),
        status: findCol(['статус', 'status', 'состояние']),
        subject: findCol(['предмет', 'subject', 'дисциплина']),
        title: titleColHeader,
        platform: findCol(['платформа', 'школа', 'источник', 'курс', 'platform', 'school']),
        duration: findCol(['минут', 'длительн', 'продолжит', 'мин', 'duration', 'min']),
        link: findCol(['ссылка', 'видео', 'url', 'link']),
        subtasks: findCol(['подзадач', 'чек-лист', 'чеклист', 'пункт', 'subtask']),
        files: findCol(['файл', 'материал', 'конспект', 'file', 'material']),
        done: findCol(['выполн', 'прогресс', 'done', 'progress', '%']),
        notes: findCol(['заметк', 'коммент', 'примечан', 'описание', 'note', 'comment']),
        priority: findCol(['приоритет', 'важн', 'priority']),
        id: header.findIndex((h) => h === 'id' || h === 'код' || h === 'ключ'),
      }
    : rows[0].length >= 13
      ? {
          date: 0,
          startTime: 1,
          duration: 2,
          status: 3,
          subject: 4,
          title: 5,
          platform: 6,
          priority: 7,
          link: 8,
          subtasks: 9,
          files: 10,
          done: 11,
          notes: 12,
          id: -1,
        }
      : {
          date: 0,
          startTime: -1,
          status: 1,
          subject: 2,
          title: 3,
          platform: 4,
          duration: 5,
          priority: 6,
          link: 7,
          subtasks: 8,
          files: 9,
          done: 10,
          notes: 11,
          id: -1,
        };

  const getCell = (cols: string[], i: number) => {
    if (i < 0 || i >= cols.length) return '';
    const v = (cols[i] || '').trim();
    return v === '—' || v === '-' ? '' : v;
  };
  const occurrenceCount = new Map<string, number>();

  return rows
    .slice(hasHeader ? 1 : 0)
    .map((cols, idx): Lesson | null => {
      const firstNonEmpty = (cols.find((c) => String(c || '').trim() !== '') || '').trim();
      if (!firstNonEmpty || firstNonEmpty.startsWith('#') || /^подсказка:/i.test(firstNonEmpty)) {
        return null;
      }

      const title = getCell(cols, colIdx.title);
      if (!title || title.startsWith('#') || /^подсказка:/i.test(title)) return null;

      const doneRaw = getCell(cols, colIdx.done).toLowerCase();
      const donePct = /^\d+%?$/.test(doneRaw)
        ? Math.min(100, parseInt(doneRaw, 10))
        : ['да', 'yes', 'true', '1', 'выполнено', 'готово', '+'].includes(doneRaw)
          ? 100
          : 0;

      const statusStr = getCell(cols, colIdx.status).toLowerCase();
      const isDone =
        ['выполнено', 'готово', 'сделано', 'done', 'complete', '✓', 'да', 'true', '1', '+'].includes(statusStr) ||
        donePct >= 100;

      const subjectRaw = getCell(cols, colIdx.subject).toLowerCase();
      const subjectTokens = subjectRaw.split(/[,;/|&\s]+/).filter(Boolean);
      const subjects: SubjectKey[] = [];
      SUBJECTS.forEach((s) => {
        if (
          subjectRaw.includes(s.label.toLowerCase()) ||
          subjectTokens.includes(s.short.toLowerCase())
        ) {
          subjects.push(s.key);
        }
      });
      if (subjectRaw.includes('матем') && !subjects.includes('math')) subjects.push('math');
      if (subjectRaw.includes('рус') && !subjects.includes('russian')) subjects.push('russian');
      if (subjectRaw.includes('физ') && !subjects.includes('physics')) subjects.push('physics');
      if (subjectRaw.includes('инф') && !subjects.includes('informatics')) subjects.push('informatics');

      const subtasks = parseSheetList(getCell(cols, colIdx.subtasks)).map((t) => ({ text: t, done: false }));
      const files = parseSheetList(getCell(cols, colIdx.files))
        .filter((f) => isHttpUrl(f))
        .map((f) => ({
          name: fileNameFromUrl(f),
          url: f,
          type: guessFileType(f),
        }));

      const dateIso = parseSheetDate(getCell(cols, colIdx.date));
      const startTime = parseSheetTime(getCell(cols, colIdx.startTime));
      const prioRaw = getCell(cols, colIdx.priority).toLowerCase();
      const priority =
        prioRaw.includes('выс') || prioRaw.includes('важ') || prioRaw === 'high' || prioRaw === '!'
          ? 'high'
          : prioRaw.includes('низ') || prioRaw === 'low'
            ? 'low'
            : 'medium';

      const explicitId = getCell(cols, colIdx.id);
      const baseKey = explicitId
        ? `id:${explicitId}`
        : `${title.toLowerCase()}|${dateIso}|${subjects.join(',')}`;
      const occ = (occurrenceCount.get(baseKey) || 0) + 1;
      occurrenceCount.set(baseKey, occ);
      const stableId = `sheet-${stableSheetHash(`${baseKey}#${occ}`)}`;

      const rawLink = getCell(cols, colIdx.link);

      return {
        id: stableId,
        source: 'sheet',
        title,
        subjects,
        date: dateIso,
        startTime,
        status: isDone ? 'done' : 'planned',
        completedAt: isDone ? (dateIso ? `${dateIso}T12:00:00.000Z` : new Date().toISOString()) : undefined,
        platform: getCell(cols, colIdx.platform),
        duration: getCell(cols, colIdx.duration).replace(/[^\d]/g, '').trim(),
        link: rawLink && isHttpUrl(rawLink) ? rawLink : '',
        subtasks,
        files,
        notes: getCell(cols, colIdx.notes),
        priority,
        createdAt: Date.now() + idx,
      };
    })
    .filter((x): x is Lesson => x !== null);
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageFile(
  file: File,
  maxDim = 960,
  quality = 0.78
): Promise<string> {
  const rawUrl = await readFileAsDataUrl(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        resolve(rawUrl);
        return;
      }
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const out = canvas.toDataURL('image/jpeg', quality);
      resolve(out.length < rawUrl.length ? out : rawUrl);
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}
