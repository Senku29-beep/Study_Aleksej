import { EXAM_SCHEMA, EXAM_SUBJECTS, QUOTES, SUBJECTS, primaryToSecondary, weightsTotal } from '../constants/planner';
import type {
  ExamAttempt,
  ExamSubjectKey,
  ExamsData,
  FileType,
  Lesson,
  LessonGroupKey,
  SubjectKey,
} from '../types/planner';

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

const RU_MONTHS: Record<string, number> = {
  янв: 1,
  фев: 2,
  мар: 3,
  апр: 4,
  май: 5,
  мая: 5,
  июн: 6,
  июл: 7,
  авг: 8,
  сен: 9,
  сент: 9,
  окт: 10,
  ноя: 11,
  дек: 12,
};

function parseSheetDate(str: string): string {
  if (!str) return '';
  const s = String(str)
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // DD.MM.YYYY (optionally with trailing time or "г.")
  let m = s.match(/(?:^|\s)(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:\s|г|$)/i);
  if (m) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = '20' + y;
    const dt = new Date(+y, +mo - 1, +d);
    if (!isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
  }
  // YYYY-MM-DD (optionally with time)
  m = s.match(/(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?:\b|T|\s|$)/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  // Russian text date like "21 дек. 2026" or "21 декабря"
  m = s.toLowerCase().match(/(?:^|\s)(\d{1,2})\s+([а-яё]{3,})\.?(?:\s+(\d{4}))?/u);
  if (m) {
    const day = parseInt(m[1], 10);
    const monPrefix = m[2].slice(0, 4);
    const monPrefix3 = m[2].slice(0, 3);
    const month = RU_MONTHS[monPrefix] || RU_MONTHS[monPrefix3];
    if (month && day >= 1 && day <= 31) {
      const year = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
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
  // If user pasted /d/e/.../pubhtml -> switch to pub?output=csv (preserving gid if present)
  if (/docs\.google\.com\/spreadsheets\/d\/e\/[^/]+\/pubhtml/i.test(trimmed)) {
    const gidMatch = trimmed.match(/[#&?]gid=(\d+)/i);
    const base = trimmed.replace(/\/pubhtml.*$/i, '/pub');
    return gidMatch ? `${base}?gid=${gidMatch[1]}&single=true&output=csv` : `${base}?output=csv`;
  }
  // Convert standard Google Sheets link (/spreadsheets/d/<ID>/edit...) -> gviz CSV endpoint
  const match = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (match && match[1] && match[1] !== 'e') {
    const sheetId = match[1];
    const gidMatch = trimmed.match(/[#&?]gid=(\d+)/i);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
  }
  return trimmed;
}

function buildGoogleSheetsCandidateUrls(normalizedUrl: string): string[] {
  const candidates: string[] = [normalizedUrl];
  const stdMatch = normalizedUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)\//i);
  if (stdMatch && stdMatch[1] && stdMatch[1] !== 'e') {
    const sheetId = stdMatch[1];
    const gidMatch = normalizedUrl.match(/[?&]gid=(\d+)/i);
    const gidQ = gidMatch ? `&gid=${gidMatch[1]}` : '';
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidQ}`;
    const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidQ}`;
    if (!candidates.includes(gvizUrl)) candidates.push(gvizUrl);
    if (!candidates.includes(exportUrl)) candidates.push(exportUrl);
  }
  return candidates;
}

function looksLikeHtmlDocument(text: string): boolean {
  const head = text.trim().slice(0, 320).toLowerCase();
  return head.startsWith('<') && (head.includes('<!doctype') || head.includes('<html') || head.includes('<head'));
}

export async function fetchGoogleSheetsCsv(rawUrl: string): Promise<string> {
  const url = normalizeGoogleSheetsCsvUrl(rawUrl);
  if (!url) throw new Error('Укажите ссылку на Google Таблицу');

  const candidates = buildGoogleSheetsCandidateUrls(url);
  let lastError: Error | null = null;

  for (const candidate of candidates) {
    const sep = candidate.includes('?') ? '&' : '?';
    const busted = `${candidate}${sep}_cb=${Date.now()}`;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 11000);
    try {
      const res = await fetch(busted, {
        cache: 'no-store',
        mode: 'cors',
        credentials: 'omit',
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      if (!text.trim()) {
        lastError = new Error('Таблица вернула пустой ответ');
        continue;
      }
      if (looksLikeHtmlDocument(text)) {
        lastError = new Error('Получен HTML вместо CSV — откройте доступ по ссылке или опубликуйте лист как CSV.');
        continue;
      }
      return text;
    } catch (err) {
      window.clearTimeout(timer);
      lastError =
        err instanceof Error && err.name === 'AbortError'
          ? new Error('Превышено время ожидания ответа от Google Таблиц')
          : err instanceof TypeError
            ? new Error('Не удалось загрузить таблицу (проверьте интернет или «Доступ по ссылке» / публикацию CSV)')
            : err instanceof Error
              ? err
              : new Error('Ошибка сети при загрузке таблицы');
    }
  }

  // Fallback via server proxy (available on Node/Express server)
  for (const candidate of candidates) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 11000);
    try {
      const proxyRes = await fetch('/api/sheets-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: candidate }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (proxyRes.status === 404 || proxyRes.status === 405) break;
      const proxyText = await proxyRes.text();
      if (!proxyRes.ok) {
        try {
          const errJson = JSON.parse(proxyText) as { error?: string };
          if (errJson.error) lastError = new Error(errJson.error);
        } catch {
          // ignore
        }
        continue;
      }
      if (looksLikeHtmlDocument(proxyText)) continue;
      if (proxyText.trim()) return proxyText;
    } catch {
      window.clearTimeout(timer);
    }
  }

  throw lastError || new Error('Не удалось загрузить таблицу (проверьте «Доступ по ссылке» или CSV)');
}

export function generateSheetsTemplateCsv(): string {
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);
  const day3 = addDays(today, 3);
  const rows = [
    [
      'Тип',
      'Дата',
      'Время начала',
      'Длительность (мин)',
      'Статус',
      'Предмет',
      'Название',
      'Платформа',
      'Приоритет',
      'Первичный балл',
      'Вторичный балл',
      'Баллы по заданиям',
      'Ссылка',
      'Подзадачи',
      'Файлы',
      'Выполнено',
      'Заметки',
    ],
    [
      'Урок',
      today,
      '16:00',
      '45',
      'План',
      'Профильная математика',
      'Параметры (№18): графический метод',
      '100балльный',
      'Высокий',
      '',
      '',
      '',
      'https://youtube.com/',
      'Повторить окружности | Решить 5 задач',
      'https://fipi.ru/ege',
      '0%',
      'Обратить внимание на ОДЗ',
    ],
    [
      'Урок',
      today,
      '17:15',
      '50',
      'План',
      'Физика',
      'Механика: законы сохранения (№26)',
      'Вебиум',
      'Высокий',
      '',
      '',
      '',
      'https://youtube.com/',
      'Записать закон сохранения импульса | Разобрать 4 задачи',
      'https://fipi.ru/ege',
      '0%',
      'Проверить выбор ИСО',
    ],
    [
      'Урок',
      tomorrow,
      '15:30',
      '60',
      'План',
      'Русский язык',
      'Сочинение ЕГЭ (№27): комментарий проблемы',
      'Вебиум',
      'Средний',
      '',
      '',
      '',
      'https://youtube.com/',
      'Найти 2 примера | Связка и анализ',
      'https://fipi.ru/ege',
      '0%',
      'Проверить речевые клише',
    ],
    [
      'Урок',
      tomorrow,
      '18:00',
      '50',
      'План',
      'Информатика',
      'Задание №26: сортировка и жадные алгоритмы',
      'Школково',
      'Средний',
      '',
      '',
      '',
      'https://youtube.com/',
      'Написать решение на Python | Проверить граничные случаи',
      'https://fipi.ru/ege',
      '0%',
      'Сравнить ответы на демо-файле',
    ],
    [
      'Урок',
      dayAfter,
      '16:30',
      '40',
      'Выполнено',
      'Профильная математика',
      'Стереометрия №14: метод координат',
      'Школково',
      'Низкий',
      '',
      '',
      '',
      'https://youtube.com/',
      'Угол между плоскостями | Сделать чертёж',
      'https://fipi.ru/ege',
      '100%',
      'Готово к повторению через 3 дня',
    ],
    [
      'Пробник',
      today,
      '10:00',
      '235',
      'Выполнено',
      'Профильная математика',
      'Вариант СтатГрад №1',
      '',
      '',
      '20',
      '84',
      '1 1 1 1 1 1 1 1 1 1 1 1 2 2 2 2 0 0 0',
      '',
      '',
      '',
      '100%',
      'Ошибки в №17 и №18, повторить параметры',
    ],
    [
      'Пробник',
      dayAfter,
      '10:00',
      '210',
      'Выполнено',
      'Русский язык',
      'Вариант ФИПИ №3',
      '',
      '',
      '43',
      '81',
      '',
      '',
      '',
      '',
      '100%',
      'Сочинение 20/22, повторить №8',
    ],
    [
      'Пробник',
      day3,
      '10:00',
      '235',
      'План',
      'Физика',
      'Вариант Демидовой №5',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '0%',
      'Писать на бланках с таймером КИМ',
    ],
    [
      'Пробник',
      day3,
      '14:00',
      '235',
      'План',
      'Информатика',
      'Пробник КЕГЭ №4',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '0%',
      'Проверить №24, №26 и №27 на Python',
    ],
  ];
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  return '\uFEFF' + csv;
}

function parseSubjectsListFromCell(subjectRawInput: string): SubjectKey[] {
  const subjectRaw = subjectRawInput.toLowerCase();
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
  return subjects;
}

export function mapSheetRows(rows: string[][]): Lesson[] {
  if (!rows.length) return [];
  const header = Array.from(rows[0], (h) => String(h ?? '').trim().toLowerCase());

  const findCol = (keywords: string[], exclude: string[] = []): number => {
    const exact = header.findIndex((h) => keywords.some((kw) => h === kw));
    if (exact !== -1) return exact;
    return header.findIndex(
      (h) =>
        Boolean(h) &&
        !exclude.some((ex) => h.includes(ex)) &&
        keywords.some((kw) => h.includes(kw))
    );
  };

  const titleColHeader = findCol(
    ['название', 'урок', 'тема', 'задание', 'задача', 'title', 'lesson', 'name'],
    ['тип', 'статус', 'ссылк', 'дат', 'врем', 'длительн', 'приоритет', 'примечан', 'id', 'файл', 'подзадач', 'балл']
  );
  const hasHeader = titleColHeader !== -1;

  const colIdx = hasHeader
    ? {
        type: findCol(['тип', 'вид', 'категория', 'type', 'kind']),
        date: findCol(['дата', 'date', 'день'], ['выполн', 'создан', 'обновл']),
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
        done: findCol(['выполн', 'прогресс', 'done', 'progress', '%'], ['дата']),
        notes: findCol(['заметк', 'коммент', 'примечан', 'описание', 'note', 'comment']),
        priority: findCol(['приоритет', 'важн', 'priority']),
        primaryScore: findCol(['первичн']),
        secondaryScore: findCol(['вторичн', 'тестов']),
        taskScores: findCol(['баллы по задан', 'по заданиям']),
        id: header.findIndex((h) => h === 'id' || h === 'код' || h === 'ключ'),
      }
    : rows[0].length >= 13
      ? {
          type: -1,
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
          primaryScore: -1,
          secondaryScore: -1,
          taskScores: -1,
          id: -1,
        }
      : {
          type: -1,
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
          primaryScore: -1,
          secondaryScore: -1,
          taskScores: -1,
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

      const typeStr = getCell(cols, colIdx.type).toLowerCase();
      if (/пробник|ким|exam|mock/i.test(typeStr)) return null;

      const hasExamScores =
        Boolean(getCell(cols, colIdx.primaryScore)) ||
        Boolean(getCell(cols, colIdx.secondaryScore)) ||
        Boolean(getCell(cols, colIdx.taskScores));
      const rawLink = getCell(cols, colIdx.link);
      const rawPlatform = getCell(cols, colIdx.platform);
      const rawSubtasks = getCell(cols, colIdx.subtasks);
      if (!typeStr && hasExamScores && !rawLink && !rawPlatform && !rawSubtasks) {
        return null;
      }

      const title = getCell(cols, colIdx.title);
      if (!title || title.startsWith('#') || /^подсказка:/i.test(title)) return null;

      const doneRaw = getCell(cols, colIdx.done).toLowerCase().replace(/\s+/g, '');
      const doneNumMatch = doneRaw.match(/^(\d+(?:[.,]\d+)?)%?$/);
      const donePct = doneNumMatch
        ? Math.min(100, parseFloat(doneNumMatch[1].replace(',', '.')))
        : ['да', 'yes', 'true', '1', 'выполнено', 'выполнен', 'готово', 'сделано', 'сдано', '+'].includes(
              doneRaw
            )
          ? 100
          : 0;

      const statusStr = getCell(cols, colIdx.status).toLowerCase().trim();
      const isDone =
        ['выполнено', 'выполнен', 'выполнена', 'готово', 'сделано', 'сдано', 'done', 'complete', 'completed', '✓', '√', 'да', 'yes', 'true', '1', '+'].includes(
          statusStr
        ) ||
        /^(?:[✓√]\s*)?(?:выполн|готов|сделан|done|complete)/iu.test(statusStr) ||
        donePct >= 100;

      const subjects = parseSubjectsListFromCell(getCell(cols, colIdx.subject));
      const subtasks = parseSheetList(rawSubtasks).map((t) => {
        const done = /^[✓√]/u.test(t);
        const text = t.replace(/^[✓○\-√\s]+/u, '').trim();
        return { text: text || t, done };
      });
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

      const statusVal = isDone ? ('done' as const) : ('planned' as const);

      return {
        id: stableId,
        source: 'sheet',
        sheetStatus: statusVal,
        sheetRowId: explicitId && occ === 1 ? explicitId : undefined,
        title,
        subjects,
        date: dateIso,
        startTime,
        status: statusVal,
        completedAt: isDone ? (dateIso ? `${dateIso}T12:00:00.000Z` : new Date().toISOString()) : undefined,
        platform: rawPlatform,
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

export interface MappedSheetExam {
  subject: ExamSubjectKey;
  attempt: ExamAttempt;
}

function parseTaskScoresCell(raw: string, subject: ExamSubjectKey): number[] | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const weights = EXAM_SCHEMA[subject].taskWeights;
  const arr = weights.map(() => 0);

  // Supports formats like "№1:1 №2:0 №8:2" or "1:1 | 2:0"
  const indexedMatches = [...cleaned.matchAll(/(?:№\s*)?(\d{1,2})\s*[:=]\s*(\d{1,2})/g)];
  if (indexedMatches.length > 0) {
    indexedMatches.forEach((m) => {
      const taskNum = parseInt(m[1], 10);
      const val = parseInt(m[2], 10);
      if (taskNum >= 1 && taskNum <= weights.length && !isNaN(val)) {
        arr[taskNum - 1] = Math.max(0, Math.min(weights[taskNum - 1], val));
      }
    });
    return arr;
  }

  // Fallback: flat sequence of numbers ("1 1 0 1 2 ...")
  const nums = cleaned
    .split(/[\s,;:|/]+/)
    .map((s) => parseInt(s, 10))
    .filter((n) => !isNaN(n));
  if (!nums.length) return null;
  for (let i = 0; i < Math.min(nums.length, weights.length); i++) {
    arr[i] = Math.max(0, Math.min(weights[i], nums[i]));
  }
  return arr;
}

export function mapSheetExams(
  rows: string[][],
  options?: { allowUntypedExamSheet?: boolean }
): MappedSheetExam[] {
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const findCol = (keywords: string[]): number =>
    header.findIndex((h) => keywords.some((kw) => h === kw || h.includes(kw)));

  const subjectColHeader = findCol(['предмет', 'subject', 'дисциплина']);
  const primaryColHeader = findCol(['первичн', 'primary']);
  const secondaryColHeader = findCol(['вторичн', 'тестов', 'secondary', 'балл (100)']);
  const taskScoresColHeader = findCol(['баллы по задан', 'по заданиям', 'taskscores']);
  const hasHeader = subjectColHeader !== -1 || primaryColHeader !== -1 || secondaryColHeader !== -1;

  if (!hasHeader && !options?.allowUntypedExamSheet) {
    return [];
  }

  const colIdx = hasHeader
    ? {
        type: findCol(['тип', 'вид', 'категория', 'type', 'kind']),
        date: findCol(['дата', 'date', 'день']),
        duration: findCol(['минут', 'длительн', 'время (мин)', 'duration', 'min']),
        status: findCol(['статус', 'status', 'состояние']),
        subject: subjectColHeader,
        title: findCol(['название', 'вариант', 'урок', 'тема', 'заглав', 'title', 'name']),
        primary: primaryColHeader,
        secondary: secondaryColHeader,
        taskScores: taskScoresColHeader,
        notes: findCol(['заметк', 'коммент', 'примечан', 'описание', 'note', 'comment']),
        id: header.findIndex((h) => h === 'id' || h === 'код' || h === 'ключ'),
      }
    : {
        type: -1,
        date: 1,
        duration: 2,
        status: 3,
        subject: 0,
        title: -1,
        primary: 4,
        secondary: 5,
        taskScores: 6,
        notes: 7,
        id: -1,
      };

  const getCell = (cols: string[], i: number) => {
    if (i < 0 || i >= cols.length) return '';
    const v = (cols[i] || '').trim();
    return v === '—' || v === '-' ? '' : v;
  };

  const occurrenceCount = new Map<string, number>();
  const results: MappedSheetExam[] = [];

  rows.slice(hasHeader ? 1 : 0).forEach((cols) => {
    const firstNonEmpty = (cols.find((c) => String(c || '').trim() !== '') || '').trim();
    if (!firstNonEmpty || firstNonEmpty.startsWith('#') || /^подсказка:/i.test(firstNonEmpty)) {
      return;
    }

    const typeStr = getCell(cols, colIdx.type).toLowerCase();
    const isExplicitExam = /пробник|ким|exam|mock/i.test(typeStr);
    const isExplicitLesson = /урок|lesson/i.test(typeStr);
    if (isExplicitLesson) return;

    const primaryRaw = getCell(cols, colIdx.primary);
    const secondaryRaw = getCell(cols, colIdx.secondary);
    const taskScoresRaw = getCell(cols, colIdx.taskScores);
    const hasScoreFields = Boolean(primaryRaw || secondaryRaw || taskScoresRaw);

    if (!isExplicitExam && !options?.allowUntypedExamSheet && !hasScoreFields) {
      return;
    }

    const subjects = parseSubjectsListFromCell(getCell(cols, colIdx.subject));
    const subject: ExamSubjectKey = (subjects[0] as ExamSubjectKey) || 'math';
    if (!EXAM_SCHEMA[subject]) return;

    const dateIso = parseSheetDate(getCell(cols, colIdx.date)) || todayISO();
    const titleStr = getCell(cols, colIdx.title);
    const notesStr = getCell(cols, colIdx.notes);
    const note =
      titleStr && notesStr && !notesStr.toLowerCase().includes(titleStr.toLowerCase())
        ? `${titleStr} — ${notesStr}`
        : titleStr || notesStr || '';

    const parsedTasks = parseTaskScoresCell(taskScoresRaw, subject);
    const maxPrim = weightsTotal(subject);
    const primNumMatch = primaryRaw.match(/\d+/);
    const parsedPrimary = primNumMatch
      ? Math.max(0, Math.min(maxPrim, parseInt(primNumMatch[0], 10)))
      : null;

    const secNumMatch = secondaryRaw.match(/\d+/);
    const parsedSecondary = secNumMatch
      ? Math.max(0, Math.min(100, parseInt(secNumMatch[0], 10)))
      : null;

    const taskScores = parsedTasks ?? EXAM_SCHEMA[subject].taskWeights.map(() => 0);
    const primary = parsedTasks
      ? taskScores.reduce((s, v) => s + v, 0)
      : parsedPrimary ?? 0;
    const secondary =
      parsedSecondary !== null
        ? parsedSecondary
        : primary > 0
          ? primaryToSecondary(subject, primary)
          : 0;

    const statusStr = getCell(cols, colIdx.status).toLowerCase();
    const explicitlyPlanned = /план|запланирован|planned/i.test(statusStr);
    const explicitlyDone = /выполн|результат|готов|сдел|done/i.test(statusStr);
    const planned =
      explicitlyPlanned ||
      (!explicitlyDone && primary === 0 && secondary === 0 && !parsedTasks);

    const durMatch = getCell(cols, colIdx.duration).match(/\d+/);
    const totalMinutes = durMatch && parseInt(durMatch[0], 10) > 0 ? parseInt(durMatch[0], 10) : undefined;

    const explicitId = getCell(cols, colIdx.id);
    const baseKey = explicitId
      ? `id:${explicitId}`
      : `${subject}|${dateIso}|${note.toLowerCase()}`;
    const occ = (occurrenceCount.get(baseKey) || 0) + 1;
    occurrenceCount.set(baseKey, occ);
    const id = `sheet-ex-${stableSheetHash(`${baseKey}#${occ}`)}`;

    results.push({
      subject,
      attempt: {
        id,
        date: dateIso,
        note,
        planned,
        taskScores,
        totalMinutes,
        primary: planned ? 0 : primary,
        secondary: planned ? 0 : secondary,
        source: 'sheet',
        sheetRowId: explicitId && occ === 1 ? explicitId : undefined,
      },
    });
  });

  return results;
}

export function formatExamAttemptCsvRow(subject: ExamSubjectKey, attempt: ExamAttempt): string {
  const subjLabel = EXAM_SUBJECTS.find((s) => s.key === subject)?.label || subject;
  const scoresText = attempt.planned
    ? ''
    : attempt.taskScores.map((v, i) => `№${i + 1}:${v}`).join(' ');
  const cols = [
    'Пробник',
    attempt.date || todayISO(),
    '10:00',
    attempt.totalMinutes ? String(attempt.totalMinutes) : '',
    attempt.planned ? 'План' : 'Выполнено',
    subjLabel,
    attempt.note || `Пробник (${subjLabel})`,
    '',
    '',
    attempt.planned ? '' : String(attempt.primary),
    attempt.planned ? '' : String(attempt.secondary),
    scoresText,
    '',
    '',
    '',
    attempt.planned ? '0%' : '100%',
    '',
  ];
  return cols.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';');
}

export function generateExamsCsv(exams: ExamsData): string {
  const header = [
    'Тип',
    'Дата',
    'Время начала',
    'Длительность (мин)',
    'Статус',
    'Предмет',
    'Название',
    'Платформа',
    'Приоритет',
    'Первичный балл',
    'Вторичный балл',
    'Баллы по заданиям',
    'Ссылка',
    'Подзадачи',
    'Файлы',
    'Выполнено',
    'Заметки',
  ]
    .map((cell) => `"${cell}"`)
    .join(';');

  const lines: string[] = [header];
  EXAM_SUBJECTS.forEach((s) => {
    const list = (exams[s.key]?.attempts || []).slice().sort((a, b) => b.date.localeCompare(a.date));
    list.forEach((a) => {
      lines.push(formatExamAttemptCsvRow(s.key, a));
    });
  });
  return '\uFEFF' + lines.join('\r\n');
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

