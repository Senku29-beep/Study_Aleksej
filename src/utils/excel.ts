import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { EXAM_SUBJECTS, PRIORITIES, SUBJECTS, weightsTotal } from '../constants/planner';
import type {
  CodifierTopic,
  ExamsData,
  ExamSubjectKey,
  Lesson,
  LessonFile,
  MaterialFolder,
  MaterialItem,
  MistakeItem,
  SubjectKey,
  Subtask,
  UniversityTarget,
  UserProfile,
  WeeklyBlock,
} from '../types/planner';
import {
  calcStreak,
  generateId,
  getSubjectInfo,
  guessFileType,
  isHttpUrl,
  mapSheetExams,
  mapSheetRows,
  parseCSV,
  type MappedSheetExam,
} from './helpers';

export interface FullExcelExportPayload {
  lessons: Lesson[];
  exams: ExamsData;
  codifierTopics: CodifierTopic[];
  mistakes: MistakeItem[];
  materials: MaterialItem[];
  materialFolders: MaterialFolder[];
  scheduleBlocks: WeeklyBlock[];
  universities: UniversityTarget[];
  profile: UserProfile;
}

const PALETTE = {
  titleText: 'FFFFFF',
  subtitleBg: 'F1F5F9',
  subtitleText: '475569',
  headerBg: '1E293B',
  headerText: 'FFFFFF',
  sectionBg: 'E2E8F0',
  sectionText: '0F172A',
  totalBg: 'ECFDF5',
  totalText: '065F46',
  zebraBg: 'F8FAFC',
  whiteBg: 'FFFFFF',
  border: 'CBD5E1',
  borderDark: '94A3B8',
  textMain: '0F172A',
  textMuted: '64748B',
  greenBg: 'DCFCE7',
  greenText: '166534',
  amberBg: 'FEF3C7',
  amberText: '92400E',
  redBg: 'FEE2E2',
  redText: '991B1B',
  blueBg: 'DBEAFE',
  blueText: '1E40AF',
  neutralBg: 'F1F5F9',
  neutralText: '475569',
  linkText: '0284C7',
} as const;

const SUBJECT_CELL_TONES: Record<string, { bg: string; text: string }> = {
  russian: { bg: 'FFE4E6', text: '9F1239' },
  math: { bg: 'E0E7FF', text: '3730A3' },
  physics: { bg: 'E0F2FE', text: '075985' },
  informatics: { bg: 'D1FAE5', text: '065F46' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: PALETTE.border } },
  left: { style: 'thin', color: { argb: PALETTE.border } },
  bottom: { style: 'thin', color: { argb: PALETTE.border } },
  right: { style: 'thin', color: { argb: PALETTE.border } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: PALETTE.borderDark } },
  left: { style: 'thin', color: { argb: PALETTE.border } },
  bottom: { style: 'double', color: { argb: PALETTE.borderDark } },
  right: { style: 'thin', color: { argb: PALETTE.border } },
};

function colLetter(colNumber: number): string {
  let n = colNumber;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function fmtDateRu(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ru-RU');
}

function applyPrintAndView(ws: ExcelJS.Worksheet, ySplit: number) {
  ws.views = [{ state: 'frozen', ySplit, showGridLines: true }];
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
}

function styleStatusCell(
  cell: ExcelJS.Cell,
  tone: 'green' | 'amber' | 'red' | 'blue' | 'neutral'
) {
  const map = {
    green: { bg: PALETTE.greenBg, text: PALETTE.greenText },
    amber: { bg: PALETTE.amberBg, text: PALETTE.amberText },
    red: { bg: PALETTE.redBg, text: PALETTE.redText },
    blue: { bg: PALETTE.blueBg, text: PALETTE.blueText },
    neutral: { bg: PALETTE.neutralBg, text: PALETTE.neutralText },
  }[tone];
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: map.bg } };
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: map.text } };
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
}

function styleSubjectCell(cell: ExcelJS.Cell, subjectKeyOrLabel?: string) {
  if (!subjectKeyOrLabel) return;
  const low = subjectKeyOrLabel.toLowerCase();
  let key: string | undefined = SUBJECT_CELL_TONES[subjectKeyOrLabel] ? subjectKeyOrLabel : undefined;
  if (!key) {
    if (low.includes('русс')) key = 'russian';
    else if (low.includes('матем')) key = 'math';
    else if (low.includes('физик')) key = 'physics';
    else if (low.includes('информ')) key = 'informatics';
  }
  const tone = key ? SUBJECT_CELL_TONES[key] : undefined;
  if (!tone) return;
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: tone.bg } };
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: tone.text } };
}

interface TableColumnSpec {
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  numFmt?: string;
}

function initStyledSheet(
  wb: ExcelJS.Workbook,
  tabName: string,
  title: string,
  subtitle: string,
  columns: TableColumnSpec[],
  bannerArgb: string
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(tabName, {
    properties: { tabColor: { argb: bannerArgb } },
  });
  applyPrintAndView(ws, 3);

  const lastCol = colLetter(columns.length);

  // Row 1: Title Banner
  ws.mergeCells(`A1:${lastCol}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = title;
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bannerArgb } };
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: PALETTE.titleText } };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 32;

  // Row 2: Summary / Context strip
  ws.mergeCells(`A2:${lastCol}2`);
  const subCell = ws.getCell('A2');
  subCell.value = subtitle;
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.subtitleBg } };
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: PALETTE.subtitleText } };
  subCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  subCell.border = { bottom: { style: 'thin', color: { argb: PALETTE.border } } };
  ws.getRow(2).height = 22;

  // Column widths & numeric formats
  columns.forEach((col, i) => {
    const column = ws.getColumn(i + 1);
    column.width = col.width;
    if (col.numFmt) column.numFmt = col.numFmt;
  });

  // Row 3: Table Headers
  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  columns.forEach((col, idx) => {
    const c = headerRow.getCell(idx + 1);
    c.value = col.header;
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.headerBg } };
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.headerText } };
    c.alignment = { horizontal: col.align ?? 'left', vertical: 'middle', wrapText: true };
    c.border = THIN_BORDER;
  });

  ws.autoFilter = `A3:${lastCol}3`;
  return ws;
}

function finalizeDataRow(
  row: ExcelJS.Row,
  columns: TableColumnSpec[],
  rowIndexFromZero: number,
  values: (string | number | { formula: string } | null | undefined)[]
) {
  const bg = rowIndexFromZero % 2 === 1 ? PALETTE.zebraBg : PALETTE.whiteBg;
  let maxLines = 1;

  columns.forEach((col, idx) => {
    const cell = row.getCell(idx + 1);
    const val = values[idx] ?? '—';
    const isFormula = typeof val === 'object' && val !== null && 'formula' in val;
    const str = isFormula ? '0000' : String(val);
    const explicitLines = str.split('\n').length;
    const approxWrapped = Math.ceil(str.length / Math.max(10, col.width - 3));
    maxLines = Math.max(maxLines, explicitLines, approxWrapped);

    if (!cell.fill) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    }
    if (!cell.font) {
      cell.font = { name: 'Calibri', size: 10, color: { argb: PALETTE.textMain } };
    }
    if (!cell.alignment) {
      cell.alignment = {
        horizontal: col.align ?? 'left',
        vertical: 'middle',
        wrapText: true,
      };
    }
    if (col.numFmt && (typeof cell.value === 'number' || isFormula)) {
      cell.numFmt = col.numFmt;
    }
    cell.border = THIN_BORDER;
  });

  row.height = Math.min(220, Math.max(22, maxLines * 15 + 7));
}

function styleTotalRow(
  row: ExcelJS.Row,
  columns: TableColumnSpec[],
  numFmts?: Record<number, string>
) {
  row.height = 25;
  columns.forEach((col, idx) => {
    const cell = row.getCell(idx + 1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.totalBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.totalText } };
    cell.alignment = { horizontal: col.align ?? 'left', vertical: 'middle', wrapText: true };
    cell.border = TOTAL_BORDER;
    const fmt = numFmts?.[idx] || col.numFmt;
    if (fmt) cell.numFmt = fmt;
  });
}

function addEmptyNotice(ws: ExcelJS.Worksheet, colCount: number, message: string) {
  const lastCol = colLetter(colCount);
  ws.mergeCells(`A4:${lastCol}4`);
  const cell = ws.getCell('A4');
  cell.value = message;
  cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: PALETTE.textMuted } };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.whiteBg } };
  cell.border = THIN_BORDER;
  ws.getRow(4).height = 28;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export async function exportFullPlannerToExcel(payload: FullExcelExportPayload) {
  const {
    lessons,
    exams,
    codifierTopics,
    mistakes,
    materials,
    materialFolders,
    scheduleBlocks,
    universities,
    profile,
  } = payload;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Планёр ЕГЭ 2027';
  wb.created = new Date();

  const todayIso = new Date().toISOString().split('T')[0];
  const exportedLabel = new Date().toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const doneLessons = lessons.filter((l) => l.status === 'done').length;
  const activeLessons = lessons.length - doneLessons;
  const overdueLessons = lessons.filter(
    (l) => l.status !== 'done' && l.date && l.date < todayIso
  ).length;
  const totalExamAttempts = EXAM_SUBJECTS.reduce(
    (sum, s) => sum + (exams[s.key]?.attempts?.filter((a) => !a.planned).length ?? 0),
    0
  );
  const masteredTopics = codifierTopics.filter((t) => t.status === 'mastered').length;
  const theoryTopics = codifierTopics.filter((t) => t.status === 'theory').length;
  const codifierPct = codifierTopics.length
    ? Math.round((masteredTopics / codifierTopics.length) * 100)
    : 0;
  const masteredMistakes = mistakes.filter((m) => m.mastered).length;
  const weeklyScheduleMin = scheduleBlocks.reduce(
    (s, b) => s + Math.max(0, timeToMinutes(b.endTime) - timeToMinutes(b.startTime)),
    0
  );

  // =========================================================================
  // 1. СВОДКА (Многоблочный аналитический дашборд с формулами)
  // =========================================================================
  const wsSummary = wb.addWorksheet('Сводка', {
    properties: { tabColor: { argb: '0F766E' } },
  });
  applyPrintAndView(wsSummary, 2);

  const sumWidths = [30, 16, 16, 16, 16, 14, 14, 24];
  sumWidths.forEach((w, i) => {
    wsSummary.getColumn(i + 1).width = w;
  });

  // Banner Row 1-2
  wsSummary.mergeCells('A1:H1');
  const sumTitle = wsSummary.getCell('A1');
  sumTitle.value = 'Сводка подготовки к ЕГЭ 2027 — все разделы';
  sumTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '0F766E' } };
  sumTitle.font = { name: 'Calibri', size: 15, bold: true, color: { argb: PALETTE.titleText } };
  sumTitle.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  wsSummary.getRow(1).height = 34;

  wsSummary.mergeCells('A2:H2');
  const sumSub = wsSummary.getCell('A2');
  sumSub.value = `Выгружено: ${exportedLabel} · Серия: ${calcStreak(lessons)} дн. · Цель в день: ${profile.dailyGoal} ур. · Лимит: ${profile.dailyCapacityMinutes || 180} мин`;
  sumSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.subtitleBg } };
  sumSub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: PALETTE.subtitleText } };
  sumSub.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  sumSub.border = { bottom: { style: 'thin', color: { argb: PALETTE.border } } };
  wsSummary.getRow(2).height = 22;

  const addSummarySectionBanner = (title: string) => {
    wsSummary.addRow([]);
    const r = wsSummary.addRow([title]);
    wsSummary.mergeCells(`A${r.number}:H${r.number}`);
    const c = r.getCell(1);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.sectionBg } };
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: PALETTE.sectionText } };
    c.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    c.border = THIN_BORDER;
    r.height = 24;
  };

  const addSummaryTableHeader = (headers: string[], alignments: ('left' | 'center' | 'right')[]) => {
    const r = wsSummary.addRow(headers);
    r.height = 24;
    headers.forEach((_, idx) => {
      const c = r.getCell(idx + 1);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.headerBg } };
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.headerText } };
      c.alignment = { horizontal: alignments[idx] ?? 'left', vertical: 'middle', wrapText: true };
      c.border = THIN_BORDER;
    });
    return r;
  };

  // --- Блок 1: Ключевые показатели подготовки ---
  addSummarySectionBanner('1. Ключевые показатели подготовки');
  const kpiHeader = wsSummary.addRow(['Раздел / Показатель', 'Значение', 'Детали и комментарий']);
  wsSummary.mergeCells(`C${kpiHeader.number}:H${kpiHeader.number}`);
  kpiHeader.height = 24;
  [1, 2, 3].forEach((colIdx) => {
    const c = kpiHeader.getCell(colIdx);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.headerBg } };
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.headerText } };
    c.alignment = { horizontal: colIdx === 2 ? 'center' : 'left', vertical: 'middle' };
    c.border = THIN_BORDER;
  });

  const kpiRows: { label: string; value: string | number; note: string; tone?: 'green' | 'amber' | 'red' | 'blue' }[] = [
    {
      label: 'Уроки в планере',
      value: `${doneLessons} / ${lessons.length}`,
      note: `Активных: ${activeLessons} · Просроченных: ${overdueLessons}`,
      tone: overdueLessons > 0 ? 'amber' : 'green',
    },
    {
      label: 'Серия без пропусков',
      value: `${calcStreak(lessons)} дн.`,
      note: `Дневной лимит нагрузки: ${profile.dailyCapacityMinutes || 180} мин`,
      tone: 'blue',
    },
    {
      label: 'Фокус-сессии (Pomodoro)',
      value: `${profile.focusSessions || 0} сесс.`,
      note: `Суммарное время концентрации: ${profile.focusMinutes || 0} мин`,
    },
    {
      label: 'Пройдено пробников ЕГЭ',
      value: totalExamAttempts,
      note: `Зафиксировано попыток по 4 предметам`,
      tone: 'blue',
    },
    {
      label: 'Кодификатор тем ЕГЭ',
      value: `${codifierPct}% (${masteredTopics}/${codifierTopics.length})`,
      note: `Изучено полностью: ${masteredTopics} · В теории: ${theoryTopics}`,
      tone: codifierPct >= 60 ? 'green' : 'amber',
    },
    {
      label: 'Повторение и ошибки',
      value: `${masteredMistakes} / ${mistakes.length}`,
      note: `Закрыто ошибок: ${masteredMistakes} · На повторении: ${mistakes.length - masteredMistakes}`,
    },
    {
      label: 'Материалы и расписание',
      value: `${materials.length} мат. / ${scheduleBlocks.length} зан.`,
      note: `Папок: ${materialFolders.length} · Нагрузка недели: ${Math.round((weeklyScheduleMin / 60) * 10) / 10} ч · Вузов: ${universities.length}`,
    },
  ];

  kpiRows.forEach((item, idx) => {
    const r = wsSummary.addRow([item.label, item.value, item.note]);
    wsSummary.mergeCells(`C${r.number}:H${r.number}`);
    const bg = idx % 2 === 1 ? PALETTE.zebraBg : PALETTE.whiteBg;
    r.height = 22;

    const c1 = r.getCell(1);
    c1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.textMain } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    c1.alignment = { horizontal: 'left', vertical: 'middle' };
    c1.border = THIN_BORDER;

    const c2 = r.getCell(2);
    if (item.tone) {
      styleStatusCell(c2, item.tone);
    } else {
      c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.textMain } };
      c2.alignment = { horizontal: 'center', vertical: 'middle' };
    }
    c2.border = THIN_BORDER;

    for (let ci = 3; ci <= 8; ci++) {
      const cell = r.getCell(ci);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = { name: 'Calibri', size: 10, color: { argb: PALETTE.textMain } };
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      cell.border = THIN_BORDER;
    }
  });

  // --- Блок 2: Пробники ЕГЭ по предметам (с формулами) ---
  addSummarySectionBanner('2. Пробники ЕГЭ по предметам');
  addSummaryTableHeader(
    ['Предмет', 'Пройдено', 'Последний', 'Лучший', 'Средний', 'Цель', 'До цели', 'Ср. время (мин)'],
    ['left', 'center', 'center', 'center', 'center', 'center', 'center', 'center']
  );

  const examBlockStartRow = wsSummary.rowCount + 1;
  EXAM_SUBJECTS.forEach((subj, idx) => {
    const st = exams[subj.key];
    const completed = (st?.attempts || [])
      .filter((a) => !a.planned)
      .sort((a, b) => a.date.localeCompare(b.date));
    const count = completed.length;
    const lastScore = count ? completed[count - 1].secondary : null;
    const bestScore = count ? Math.max(...completed.map((a) => a.secondary)) : null;
    const avgScore = count
      ? Math.round((completed.reduce((s, a) => s + a.secondary, 0) / count) * 10) / 10
      : null;
    const goal = st?.goal ?? null;
    const timed = completed.filter((a) => typeof a.totalMinutes === 'number' && a.totalMinutes > 0);
    const avgTime = timed.length
      ? Math.round(timed.reduce((s, a) => s + (a.totalMinutes || 0), 0) / timed.length)
      : null;

    const rowNum = wsSummary.rowCount + 1;
    const r = wsSummary.addRow([
      subj.label,
      count,
      lastScore ?? '—',
      bestScore ?? '—',
      avgScore ?? '—',
      goal ?? '—',
      goal !== null && bestScore !== null ? { formula: `D${rowNum}-F${rowNum}` } : '—',
      avgTime ?? '—',
    ]);

    const bg = idx % 2 === 1 ? PALETTE.zebraBg : PALETTE.whiteBg;
    r.height = 23;
    for (let ci = 1; ci <= 8; ci++) {
      const c = r.getCell(ci);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c.font = { name: 'Calibri', size: 10, color: { argb: PALETTE.textMain } };
      c.alignment = { horizontal: ci === 1 ? 'left' : 'center', vertical: 'middle' };
      c.border = THIN_BORDER;
    }
    styleSubjectCell(r.getCell(1), subj.key);
    if (typeof bestScore === 'number' && typeof goal === 'number') {
      styleStatusCell(r.getCell(7), bestScore >= goal ? 'green' : bestScore >= goal - 10 ? 'amber' : 'red');
      r.getCell(7).numFmt = '+0;-0;0';
    }
    if (typeof avgScore === 'number') r.getCell(5).numFmt = '0.0';
  });
  const examBlockEndRow = wsSummary.rowCount;

  const examSumRow = wsSummary.addRow([
    'Итого / Среднее по ЕГЭ',
    { formula: `SUM(B${examBlockStartRow}:B${examBlockEndRow})` },
    { formula: `IFERROR(AVERAGE(C${examBlockStartRow}:C${examBlockEndRow}),"—")` },
    { formula: `IFERROR(SUM(D${examBlockStartRow}:D${examBlockEndRow}),0)` },
    { formula: `IFERROR(AVERAGE(E${examBlockStartRow}:E${examBlockEndRow}),"—")` },
    { formula: `IFERROR(SUM(F${examBlockStartRow}:F${examBlockEndRow}),"—")` },
    { formula: `IFERROR(D${wsSummary.rowCount + 1}-F${wsSummary.rowCount + 1},"—")` },
    { formula: `IFERROR(AVERAGE(H${examBlockStartRow}:H${examBlockEndRow}),"—")` },
  ]);
  examSumRow.height = 25;
  for (let ci = 1; ci <= 8; ci++) {
    const c = examSumRow.getCell(ci);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.totalBg } };
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.totalText } };
    c.alignment = { horizontal: ci === 1 ? 'left' : 'center', vertical: 'middle' };
    c.border = TOTAL_BORDER;
  }
  examSumRow.getCell(3).numFmt = '0.0';
  examSumRow.getCell(5).numFmt = '0.0';
  examSumRow.getCell(8).numFmt = '0';

  // --- Блок 3: Освоение кодификатора ФИПИ (с формулами) ---
  addSummarySectionBanner('3. Освоение кодификатора ФИПИ');
  const codSumHeader = wsSummary.addRow([
    'Предмет',
    'Всего тем',
    'Изучено',
    'В теории',
    'Не начато',
    'Прогресс (%)',
    'Комментарий',
  ]);
  wsSummary.mergeCells(`G${codSumHeader.number}:H${codSumHeader.number}`);
  codSumHeader.height = 24;
  for (let ci = 1; ci <= 8; ci++) {
    const c = codSumHeader.getCell(ci);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.headerBg } };
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.headerText } };
    c.alignment = { horizontal: ci === 1 || ci >= 7 ? 'left' : 'center', vertical: 'middle' };
    c.border = THIN_BORDER;
  }

  const codBlockStartRow = wsSummary.rowCount + 1;
  EXAM_SUBJECTS.forEach((subj, idx) => {
    const list = codifierTopics.filter((t) => t.subject === subj.key);
    const total = list.length;
    const mastered = list.filter((t) => t.status === 'mastered').length;
    const theory = list.filter((t) => t.status === 'theory').length;
    const todo = list.filter((t) => t.status === 'not_started').length;
    const rNum = wsSummary.rowCount + 1;

    const r = wsSummary.addRow([
      subj.label,
      total,
      mastered,
      theory,
      todo,
      total > 0 ? { formula: `C${rNum}/B${rNum}` } : 0,
      `Осталось закрыть тем: ${theory + todo}`,
    ]);
    wsSummary.mergeCells(`G${rNum}:H${rNum}`);
    const bg = idx % 2 === 1 ? PALETTE.zebraBg : PALETTE.whiteBg;
    r.height = 23;
    for (let ci = 1; ci <= 8; ci++) {
      const c = r.getCell(ci);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c.font = { name: 'Calibri', size: 10, color: { argb: PALETTE.textMain } };
      c.alignment = { horizontal: ci === 1 || ci >= 7 ? 'left' : 'center', vertical: 'middle' };
      c.border = THIN_BORDER;
    }
    styleSubjectCell(r.getCell(1), subj.key);
    r.getCell(6).numFmt = '0%';
    const pct = total > 0 ? mastered / total : 0;
    styleStatusCell(r.getCell(6), pct >= 0.7 ? 'green' : pct >= 0.35 ? 'amber' : 'neutral');
  });
  const codBlockEndRow = wsSummary.rowCount;

  const codTotalRowNum = wsSummary.rowCount + 1;
  const codTotalRow = wsSummary.addRow([
    'Итого по кодификатору',
    { formula: `SUM(B${codBlockStartRow}:B${codBlockEndRow})` },
    { formula: `SUM(C${codBlockStartRow}:C${codBlockEndRow})` },
    { formula: `SUM(D${codBlockStartRow}:D${codBlockEndRow})` },
    { formula: `SUM(E${codBlockStartRow}:E${codBlockEndRow})` },
    { formula: `IFERROR(C${codTotalRowNum}/B${codTotalRowNum},0)` },
    'Суммарный охват программы ЕГЭ',
  ]);
  wsSummary.mergeCells(`G${codTotalRowNum}:H${codTotalRowNum}`);
  codTotalRow.height = 25;
  for (let ci = 1; ci <= 8; ci++) {
    const c = codTotalRow.getCell(ci);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.totalBg } };
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.totalText } };
    c.alignment = { horizontal: ci === 1 || ci >= 7 ? 'left' : 'center', vertical: 'middle' };
    c.border = TOTAL_BORDER;
  }
  codTotalRow.getCell(6).numFmt = '0%';

  // =========================================================================
  // 2. УРОКИ (Планер)
  // =========================================================================
  const lessonCols: TableColumnSpec[] = [
    { header: '№', width: 7, align: 'center' },
    { header: 'Дата', width: 13, align: 'center' },
    { header: 'Время начала', width: 14, align: 'center' },
    { header: 'Длительность (мин)', width: 17, align: 'center', numFmt: '0' },
    { header: 'Статус', width: 15, align: 'center' },
    { header: 'Приоритет', width: 13, align: 'center' },
    { header: 'Предмет', width: 23, align: 'left' },
    { header: 'Тема урока', width: 42, align: 'left' },
    { header: 'Платформа', width: 18, align: 'left' },
    { header: 'Ссылка', width: 28, align: 'left' },
    { header: 'Подзадачи', width: 36, align: 'left' },
    { header: 'Файлы', width: 28, align: 'left' },
    { header: 'Завершено', width: 13, align: 'center' },
    { header: 'Заметки', width: 32, align: 'left' },
  ];
  const wsLessons = initStyledSheet(
    wb,
    'Уроки',
    'Планер уроков и подготовки',
    `Всего уроков: ${lessons.length} · Выполнено: ${doneLessons} · Активных: ${activeLessons}`,
    lessonCols,
    '059669'
  );

  const sortedLessons = lessons.slice().sort((a, b) => {
    if (a.status !== b.status) return a.status === 'done' ? 1 : -1;
    return (
      (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') ||
      (a.startTime || '99:99').localeCompare(b.startTime || '99:99')
    );
  });

  if (sortedLessons.length === 0) {
    addEmptyNotice(wsLessons, lessonCols.length, 'Уроки пока не добавлены.');
  } else {
    sortedLessons.forEach((l, idx) => {
      const subjNames = (l.subjects || [])
        .map((k) => getSubjectInfo(k)?.label)
        .filter(Boolean)
        .join(', ');
      const prioLabel =
        PRIORITIES.find((p) => p.key === l.priority)?.label || 'Обычный';
      const isOverdue = l.status !== 'done' && Boolean(l.date && l.date < todayIso);
      const statusLabel =
        l.status === 'done' ? 'Сделано' : isOverdue ? 'Просрочено' : 'В плане';
      const subtasksText = (l.subtasks || [])
        .map((s) => `${s.done ? '✓' : '○'} ${s.text}`)
        .join('\n');
      const filesText = (l.files || [])
        .map((f) => `${f.name ? f.name + ' — ' : ''}${f.url}`)
        .join('\n');
      const durNum = Number(l.duration);

      const vals: (string | number)[] = [
        idx + 1,
        fmtDateRu(l.date),
        l.startTime || '—',
        Number.isFinite(durNum) && durNum > 0 ? durNum : '—',
        statusLabel,
        prioLabel,
        subjNames || '—',
        l.title || '—',
        l.platform || '—',
        l.link || '—',
        subtasksText || '—',
        filesText || '—',
        fmtDateRu(l.completedAt),
        l.notes || '—',
      ];

      const r = wsLessons.addRow(vals);
      styleStatusCell(
        r.getCell(5),
        l.status === 'done' ? 'green' : isOverdue ? 'red' : 'amber'
      );
      if (l.priority === 'high') styleStatusCell(r.getCell(6), 'red');
      else if (l.priority === 'medium') styleStatusCell(r.getCell(6), 'blue');
      else styleStatusCell(r.getCell(6), 'neutral');

      if (l.subjects?.[0]) {
        styleSubjectCell(r.getCell(7), l.subjects[0]);
      }

      if (l.link && isHttpUrl(l.link)) {
        const linkCell = r.getCell(10);
        linkCell.value = { text: l.link, hyperlink: l.link };
        linkCell.font = { name: 'Calibri', size: 10, underline: true, color: { argb: PALETTE.linkText } };
      }

      finalizeDataRow(r, lessonCols, idx, vals);
    });

    const lastLessonRow = wsLessons.rowCount;
    const totalLessonRow = wsLessons.addRow([
      'Итого',
      '',
      'Всего мин:',
      { formula: `SUM(D4:D${lastLessonRow})` },
      { formula: `CONCATENATE(ROUND(D${lastLessonRow + 1}/60,1)," ч")` },
      `Сделано: ${doneLessons}`,
      '',
      { formula: `COUNTA(H4:H${lastLessonRow})` },
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
    styleTotalRow(totalLessonRow, lessonCols, { 3: '0', 7: '0 "ур."' });
  }

  // =========================================================================
  // 3. ПРОБНИКИ ЕГЭ (Баллы + Хронометраж КИМ)
  // =========================================================================
  const examCols: TableColumnSpec[] = [
    { header: 'Предмет', width: 23, align: 'left' },
    { header: 'Дата', width: 13, align: 'center' },
    { header: 'Тип', width: 15, align: 'center' },
    { header: 'Первичный', width: 13, align: 'center' },
    { header: 'Вторичный (100)', width: 16, align: 'center', numFmt: '0' },
    { header: 'Цель', width: 10, align: 'center', numFmt: '0' },
    { header: 'Время (мин)', width: 13, align: 'center', numFmt: '0' },
    { header: 'Баллы по заданиям', width: 42, align: 'left' },
    { header: 'Хронометраж по заданиям', width: 38, align: 'left' },
    { header: 'Заметка', width: 30, align: 'left' },
  ];
  const wsExams = initStyledSheet(
    wb,
    'Пробники ЕГЭ',
    'Результаты пробников ЕГЭ и хронометраж КИМ',
    `Всего записей по предметам: ${EXAM_SUBJECTS.reduce((s, x) => s + (exams[x.key]?.attempts?.length ?? 0), 0)}`,
    examCols,
    '2563EB'
  );

  const flatExams: {
    subjLabel: string;
    subjKey: ExamSubjectKey;
    goal: number | null;
    attempt: NonNullable<ExamsData[ExamSubjectKey]>['attempts'][number];
  }[] = [];
  EXAM_SUBJECTS.forEach((s) => {
    const st = exams[s.key];
    if (!st?.attempts?.length) return;
    st.attempts
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .forEach((a) => {
        flatExams.push({ subjLabel: s.label, subjKey: s.key, goal: st.goal ?? null, attempt: a });
      });
  });

  if (flatExams.length === 0) {
    addEmptyNotice(wsExams, examCols.length, 'Результаты пробников пока не внесены.');
  } else {
    flatExams.forEach((item, idx) => {
      const a = item.attempt;
      const maxPrim = weightsTotal(item.subjKey);
      const scoresBreakdown = a.taskScores?.length
        ? a.taskScores.map((v, ti) => `№${ti + 1}:${v}`).join('  ')
        : 'Общий балл';
      const timeBreakdown = a.taskMinutes?.length
        ? a.taskMinutes
            .map((m, ti) => (m > 0 ? `№${ti + 1}:${m}м` : ''))
            .filter(Boolean)
            .join('  ') || '—'
        : '—';

      const vals: (string | number)[] = [
        item.subjLabel,
        fmtDateRu(a.date),
        a.planned ? 'Запланирован' : 'Результат',
        a.planned ? '—' : `${a.primary}/${maxPrim}`,
        a.planned ? '—' : a.secondary,
        item.goal ?? '—',
        a.totalMinutes ?? '—',
        a.planned ? '—' : scoresBreakdown,
        a.planned ? '—' : timeBreakdown,
        a.note || '—',
      ];
      const r = wsExams.addRow(vals);
      styleSubjectCell(r.getCell(1), item.subjKey);
      styleStatusCell(r.getCell(3), a.planned ? 'blue' : 'green');
      if (!a.planned) {
        const scoreCell = r.getCell(5);
        const reachedGoal = item.goal !== null && a.secondary >= item.goal;
        styleStatusCell(scoreCell, reachedGoal ? 'green' : a.secondary >= 70 ? 'blue' : 'amber');
      }
      finalizeDataRow(r, examCols, idx, vals);
    });

    const lastExamRow = wsExams.rowCount;
    const totalExamRow = wsExams.addRow([
      'Среднее по результатам',
      '',
      { formula: `COUNTIF(C4:C${lastExamRow},"Результат")` },
      '',
      { formula: `IFERROR(AVERAGE(E4:E${lastExamRow}),"—")` },
      { formula: `IFERROR(AVERAGE(F4:F${lastExamRow}),"—")` },
      { formula: `IFERROR(AVERAGE(G4:G${lastExamRow}),"—")` },
      '',
      '',
      '',
    ]);
    styleTotalRow(totalExamRow, examCols, { 2: '0 "проб."', 4: '0.0', 5: '0.0', 6: '0' });
  }

  // =========================================================================
  // 4. КОДИФИКАТОР ЕГЭ
  // =========================================================================
  const codCols: TableColumnSpec[] = [
    { header: 'Предмет', width: 22, align: 'left' },
    { header: 'Раздел', width: 32, align: 'left' },
    { header: 'Код ФИПИ', width: 12, align: 'center' },
    { header: 'Тема кодификатора', width: 54, align: 'left' },
    { header: 'Задания ЕГЭ', width: 16, align: 'center' },
    { header: 'Уровень', width: 12, align: 'center' },
    { header: 'Статус', width: 16, align: 'center' },
  ];
  const wsCod = initStyledSheet(
    wb,
    'Кодификатор ЕГЭ',
    'Кодификатор тем ФИПИ ЕГЭ 2027',
    `Всего тем: ${codifierTopics.length} · Изучено: ${masteredTopics} (${codifierPct}%) · В теории: ${theoryTopics}`,
    codCols,
    '7C3AED'
  );

  if (codifierTopics.length === 0) {
    addEmptyNotice(wsCod, codCols.length, 'Список тем кодификатора пуст.');
  } else {
    codifierTopics.forEach((t, idx) => {
      const subjLabel = EXAM_SUBJECTS.find((s) => s.key === t.subject)?.label || t.subject;
      const stLabel =
        t.status === 'mastered' ? 'Изучено' : t.status === 'theory' ? 'Теория' : 'Не начато';
      const vals = [
        subjLabel,
        t.section,
        t.code || '—',
        t.title,
        t.egeTaskNums || '—',
        t.level || '—',
        stLabel,
      ];
      const r = wsCod.addRow(vals);
      styleSubjectCell(r.getCell(1), t.subject);
      styleStatusCell(
        r.getCell(7),
        t.status === 'mastered' ? 'green' : t.status === 'theory' ? 'amber' : 'neutral'
      );
      finalizeDataRow(r, codCols, idx, vals);
    });

    const lastCodRow = wsCod.rowCount;
    const totalCodRow = wsCod.addRow([
      'Итого тем',
      '',
      '',
      { formula: `COUNTA(D4:D${lastCodRow})` },
      '',
      'Изучено:',
      { formula: `COUNTIF(G4:G${lastCodRow},"Изучено")` },
    ]);
    styleTotalRow(totalCodRow, codCols, { 3: '0', 6: '0' });
  }

  // =========================================================================
  // 5. ПОВТОРЕНИЕ ОШИБОК
  // =========================================================================
  const misCols: TableColumnSpec[] = [
    { header: 'Предмет', width: 22, align: 'left' },
    { header: '№ задания', width: 13, align: 'center' },
    { header: 'Ошибка / Тема', width: 42, align: 'left' },
    { header: 'Разбор и пояснение', width: 46, align: 'left' },
    { header: 'Статус', width: 15, align: 'center' },
    { header: 'След. повтор', width: 14, align: 'center' },
    { header: 'Интервал (дн.)', width: 14, align: 'center', numFmt: '0' },
    { header: 'Повторений', width: 12, align: 'center', numFmt: '0' },
  ];
  const wsMis = initStyledSheet(
    wb,
    'Ошибки',
    'Журнал ошибок и интервальное повторение',
    `Всего записей: ${mistakes.length} · Отработано: ${masteredMistakes}`,
    misCols,
    'E11D48'
  );

  if (mistakes.length === 0) {
    addEmptyNotice(wsMis, misCols.length, 'Журнал ошибок пока пуст.');
  } else {
    mistakes.forEach((m, idx) => {
      const subjLabel = getSubjectInfo(m.subject)?.label || m.subject;
      const vals = [
        subjLabel,
        m.taskNum || '—',
        m.title,
        m.note || '—',
        m.mastered ? 'Отработано' : 'Повторять',
        fmtDateRu(m.nextReviewDate),
        m.intervalDays,
        m.reviewsCount,
      ];
      const r = wsMis.addRow(vals);
      styleSubjectCell(r.getCell(1), m.subject);
      styleStatusCell(r.getCell(5), m.mastered ? 'green' : 'amber');
      finalizeDataRow(r, misCols, idx, vals);
    });

    const lastMisRow = wsMis.rowCount;
    const totalMisRow = wsMis.addRow([
      'Итого',
      '',
      { formula: `COUNTA(C4:C${lastMisRow})` },
      '',
      { formula: `CONCATENATE("Закрыто: ",COUNTIF(E4:E${lastMisRow},"Отработано"))` },
      'Среднее:',
      { formula: `AVERAGE(G4:G${lastMisRow})` },
      { formula: `SUM(H4:H${lastMisRow})` },
    ]);
    styleTotalRow(totalMisRow, misCols, { 2: '0 "ош."', 6: '0.0', 7: '0' });
  }

  // =========================================================================
  // 6. МАТЕРИАЛЫ И ШПАРГАЛКИ
  // =========================================================================
  const matCols: TableColumnSpec[] = [
    { header: 'Предмет', width: 22, align: 'left' },
    { header: 'Папка', width: 26, align: 'left' },
    { header: 'Задание', width: 12, align: 'center' },
    { header: 'Тип', width: 14, align: 'center' },
    { header: 'Название', width: 34, align: 'left' },
    { header: 'Содержание / Ссылка / Файл', width: 52, align: 'left' },
    { header: 'Добавлено', width: 13, align: 'center' },
  ];
  const wsMat = initStyledSheet(
    wb,
    'Материалы',
    'Библиотека материалов, папок и шпаргалок',
    `Папок: ${materialFolders.length} · Материалов: ${materials.length}`,
    matCols,
    'D97706'
  );

  const folderMap = new Map(materialFolders.map((f) => [f.id, f]));
  const matKindMap: Record<MaterialItem['kind'], string> = {
    cheatsheet: 'Шпаргалка',
    link: 'Ссылка',
    note: 'Заметка',
    file: 'Файл',
  };

  if (materials.length === 0) {
    addEmptyNotice(wsMat, matCols.length, 'Материалы и шпаргалки пока не добавлены.');
  } else {
    materials.forEach((m, idx) => {
      const folder = m.folderId ? folderMap.get(m.folderId) : undefined;
      const subjLabel = getSubjectInfo(m.subject)?.label || m.subject;
      const bodyText = m.url || m.fileName || m.content || '—';
      const addedStr = new Date(m.createdAt).toLocaleDateString('ru-RU');
      const vals = [
        subjLabel,
        folder?.name || 'Корень',
        folder?.taskNum ? `№${folder.taskNum}` : '—',
        matKindMap[m.kind] || m.kind,
        m.title,
        bodyText,
        addedStr,
      ];
      const r = wsMat.addRow(vals);
      styleSubjectCell(r.getCell(1), m.subject);
      if (m.url && isHttpUrl(m.url)) {
        const cell = r.getCell(6);
        cell.value = { text: m.url, hyperlink: m.url };
        cell.font = { name: 'Calibri', size: 10, underline: true, color: { argb: PALETTE.linkText } };
      }
      finalizeDataRow(r, matCols, idx, vals);
    });
  }

  // =========================================================================
  // 8. РАСПИСАНИЕ НЕДЕЛИ
  // =========================================================================
  const schCols: TableColumnSpec[] = [
    { header: 'День недели', width: 18, align: 'left' },
    { header: 'Начало', width: 11, align: 'center' },
    { header: 'Конец', width: 11, align: 'center' },
    { header: 'Длит. (мин)', width: 13, align: 'center', numFmt: '0' },
    { header: 'Занятие', width: 38, align: 'left' },
    { header: 'Категория', width: 18, align: 'center' },
    { header: 'Предмет', width: 22, align: 'left' },
  ];
  const wsSch = initStyledSheet(
    wb,
    'Расписание',
    'Недельное расписание и занятость',
    `Всего блоков: ${scheduleBlocks.length} · Суммарно в неделю: ${Math.round((weeklyScheduleMin / 60) * 10) / 10} ч`,
    schCols,
    '4F46E5'
  );

  const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  const BLOCK_KINDS: Record<WeeklyBlock['kind'], string> = {
    school: 'Школа',
    tutor: 'Репетитор',
    course: 'Курсы',
    sport: 'Спорт / Отдых',
    other: 'Другое',
  };

  const sortedSchedule = scheduleBlocks
    .slice()
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));

  if (sortedSchedule.length === 0) {
    addEmptyNotice(wsSch, schCols.length, 'Блоки расписания недели пока не добавлены.');
  } else {
    sortedSchedule.forEach((b, idx) => {
      const dur = Math.max(0, timeToMinutes(b.endTime) - timeToMinutes(b.startTime));
      const subjLabel = b.subject ? getSubjectInfo(b.subject)?.label || b.subject : '—';
      const vals = [
        WEEKDAYS[b.weekday] || `День ${b.weekday + 1}`,
        b.startTime,
        b.endTime,
        dur,
        b.title,
        BLOCK_KINDS[b.kind] || b.kind,
        subjLabel,
      ];
      const r = wsSch.addRow(vals);
      if (b.subject) styleSubjectCell(r.getCell(7), b.subject);
      finalizeDataRow(r, schCols, idx, vals);
    });

    const lastSchRow = wsSch.rowCount;
    const totalSchRow = wsSch.addRow([
      'Итого за неделю',
      '',
      'Всего мин:',
      { formula: `SUM(D4:D${lastSchRow})` },
      { formula: `CONCATENATE(ROUND(D${lastSchRow + 1}/60,1)," часов в неделю")` },
      { formula: `COUNTA(E4:E${lastSchRow})` },
      '',
    ]);
    styleTotalRow(totalSchRow, schCols, { 3: '0', 5: '0 "зан."' });
  }

  // =========================================================================
  // 9. КАЛЬКУЛЯТОР ВУЗОВ
  // =========================================================================
  const uniCols: TableColumnSpec[] = [
    { header: 'Вуз', width: 22, align: 'left' },
    { header: 'Программа / Направление', width: 38, align: 'left' },
    { header: 'Город', width: 16, align: 'left' },
    { header: 'Предметы ЕГЭ', width: 28, align: 'left' },
    { header: 'По лучшим', width: 13, align: 'center', numFmt: '0' },
    { header: 'По последним', width: 14, align: 'center', numFmt: '0' },
    { header: 'Проходной', width: 13, align: 'center', numFmt: '0' },
    { header: 'Запас (лучш.)', width: 15, align: 'center', numFmt: '+0;-0;0' },
    { header: 'Платный', width: 12, align: 'center', numFmt: '0' },
    { header: 'Бюдж. мест', width: 12, align: 'center', numFmt: '0' },
    { header: 'Заметка', width: 28, align: 'left' },
  ];
  const wsUni = initStyledSheet(
    wb,
    'Вузы',
    'Калькулятор поступления в вузы',
    `Целевых программ: ${universities.length} (расчёт суммы баллов по вашим результатам пробников)`,
    uniCols,
    '0D9488'
  );

  const getExamSummary = (k: ExamSubjectKey) => {
    const comp = (exams[k]?.attempts || [])
      .filter((a) => !a.planned)
      .sort((a, b) => a.date.localeCompare(b.date));
    const best = comp.length ? Math.max(...comp.map((a) => a.secondary)) : 0;
    const last = comp.length ? comp[comp.length - 1].secondary : 0;
    return { best, last };
  };

  if (universities.length === 0) {
    addEmptyNotice(wsUni, uniCols.length, 'Целевые вузы пока не добавлены.');
  } else {
    universities.forEach((u, idx) => {
      const bestSum = u.subjects.reduce((s, k) => s + getExamSummary(k).best, 0);
      const lastSum = u.subjects.reduce((s, k) => s + getExamSummary(k).last, 0);
      const diff = bestSum - u.passingScore;
      const subjStr = u.subjects
        .map((k) => EXAM_SUBJECTS.find((e) => e.key === k)?.short || k)
        .join(' + ');
      const rowNum = wsUni.rowCount + 1;

      const vals = [
        u.university,
        u.program,
        u.city || '—',
        subjStr,
        bestSum,
        lastSum,
        u.passingScore,
        { formula: `E${rowNum}-G${rowNum}` },
        u.paidScore ?? '—',
        u.budgetPlaces ?? '—',
        u.note || '—',
      ];
      const r = wsUni.addRow(vals);
      styleStatusCell(r.getCell(8), diff >= 0 ? 'green' : diff >= -15 ? 'amber' : 'red');
      finalizeDataRow(r, uniCols, idx, vals);
    });

    const lastUniRow = wsUni.rowCount;
    const totalUniRow = wsUni.addRow([
      'Среднее / Итого',
      { formula: `COUNTA(B4:B${lastUniRow})` },
      '',
      '',
      { formula: `AVERAGE(E4:E${lastUniRow})` },
      { formula: `AVERAGE(F4:F${lastUniRow})` },
      { formula: `AVERAGE(G4:G${lastUniRow})` },
      { formula: `AVERAGE(H4:H${lastUniRow})` },
      '',
      { formula: `IFERROR(SUM(J4:J${lastUniRow}),"—")` },
      '',
    ]);
    styleTotalRow(totalUniRow, uniCols, { 1: '0 "прогр."', 4: '0.0', 5: '0.0', 6: '0.0', 7: '+0.0;-0.0;0' });
  }

  // Trigger clean client-side download
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Планёр_ЕГЭ_${todayIso}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadLessonsTemplateExcel() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Планёр ЕГЭ 2027';
  wb.created = new Date();

  const today = new Date().toISOString().split('T')[0];
  const plusDay = (offset: number) => {
    const d = new Date(today + 'T00:00:00');
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const cols: TableColumnSpec[] = [
    { header: 'Тип', width: 12, align: 'center' },
    { header: 'Дата', width: 13, align: 'center' },
    { header: 'Время начала', width: 14, align: 'center' },
    { header: 'Длительность (мин)', width: 18, align: 'center', numFmt: '0' },
    { header: 'Статус', width: 14, align: 'center' },
    { header: 'Предмет', width: 24, align: 'left' },
    { header: 'Название', width: 40, align: 'left' },
    { header: 'Платформа', width: 16, align: 'left' },
    { header: 'Приоритет', width: 13, align: 'center' },
    { header: 'Первичный балл', width: 15, align: 'center', numFmt: '0' },
    { header: 'Вторичный балл', width: 15, align: 'center', numFmt: '0' },
    { header: 'Баллы по заданиям', width: 34, align: 'left' },
    { header: 'Ссылка', width: 24, align: 'left' },
    { header: 'Подзадачи', width: 34, align: 'left' },
    { header: 'Файлы', width: 24, align: 'left' },
    { header: 'Выполнено', width: 13, align: 'center' },
    { header: 'Заметки', width: 32, align: 'left' },
  ];

  const ws = wb.addWorksheet('Уроки и пробники', {
    properties: { tabColor: { argb: '059669' } },
  });
  applyPrintAndView(ws, 1);

  cols.forEach((col, i) => {
    const column = ws.getColumn(i + 1);
    column.width = col.width;
    if (col.numFmt) column.numFmt = col.numFmt;
  });

  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  cols.forEach((col, idx) => {
    const c = headerRow.getCell(idx + 1);
    c.value = col.header;
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.headerBg } };
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PALETTE.headerText } };
    c.alignment = { horizontal: col.align ?? 'left', vertical: 'middle', wrapText: true };
    c.border = THIN_BORDER;
  });
  ws.autoFilter = 'A1:Q1';

  const sampleRows: (string | number)[][] = [
    [
      'Урок',
      today,
      '16:00',
      45,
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
      50,
      'План',
      'Физика',
      'Электромагнитная индукция (№24)',
      'Вебиум',
      'Высокий',
      '',
      '',
      '',
      'https://youtube.com/',
      'Правило Ленца | Задачи на контур',
      'https://fipi.ru/ege',
      '0%',
      'Выписать формулы ЭДС',
    ],
    [
      'Урок',
      plusDay(1),
      '15:30',
      60,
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
      plusDay(1),
      '18:00',
      50,
      'План',
      'Информатика',
      'Задание №27: кластеризация точек',
      'Школково',
      'Средний',
      '',
      '',
      '',
      'https://youtube.com/',
      'Написать код в Python | Проверить центроиды',
      'https://fipi.ru/ege',
      '0%',
      'Сравнить ответы для A и B',
    ],
    [
      'Пробник',
      today,
      '10:00',
      235,
      'Выполнено',
      'Профильная математика',
      'Вариант СтатГрад №1',
      '',
      '',
      20,
      84,
      '1 1 1 1 1 1 1 1 1 1 1 1 2 2 2 2 0 0 0',
      '',
      '',
      '',
      '100%',
      'Ошибки в №17 и №18, повторить параметры',
    ],
    [
      'Пробник',
      plusDay(2),
      '10:00',
      210,
      'Выполнено',
      'Русский язык',
      'Вариант ФИПИ №3',
      '',
      '',
      43,
      81,
      '',
      '',
      '',
      '',
      '100%',
      'Сочинение 20/22, повторить №8',
    ],
    [
      'Пробник',
      plusDay(3),
      '10:00',
      235,
      'План',
      'Физика',
      'Пробник Демидовой (вариант 5)',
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
  ];

  sampleRows.forEach((vals, idx) => {
    const r = ws.addRow(vals);
    styleStatusCell(r.getCell(1), vals[0] === 'Пробник' ? 'blue' : 'neutral');
    styleStatusCell(r.getCell(5), vals[4] === 'Выполнено' ? 'green' : 'amber');
    styleSubjectCell(r.getCell(6), String(vals[5]));
    if (vals[8]) {
      styleStatusCell(
        r.getCell(9),
        vals[8] === 'Высокий' ? 'red' : vals[8] === 'Средний' ? 'blue' : 'neutral'
      );
    }
    finalizeDataRow(r, cols, idx, vals);
  });

  // Reference Sheet: Памятка
  const guideCols: TableColumnSpec[] = [
    { header: 'Колонка', width: 22, align: 'left' },
    { header: 'Допустимые значения и формат', width: 72, align: 'left' },
  ];
  const wsGuide = initStyledSheet(
    wb,
    'Памятка',
    'Как заполнять шаблон уроков и пробников',
    'Подходит для Google Таблиц (Файл → Импортировать) и обратного импорта в планер',
    guideCols,
    '059669'
  );
  const guideRows = [
    ['Тип', 'Урок (или оставьте пустым) либо Пробник — для синхронизации пробников ЕГЭ'],
    ['Дата', 'Формат ГГГГ-ММ-ДД (например, 2026-12-09) или ДД.ММ.ГГГГ'],
    ['Время начала', 'Формат ЧЧ:ММ (например, 16:00). Для пробников необязательно'],
    ['Длительность (мин)', 'Минуты на урок (45) или фактическое время пробника (235)'],
    ['Статус', 'План или Выполнено'],
    ['Предмет', 'Русский язык, Профильная математика, Информатика, Физика'],
    ['Название', 'Тема урока или название/вариант пробника ЕГЭ'],
    ['Платформа', '100балльный, Вебиум, Школково, YouTube и др. (для уроков)'],
    ['Приоритет', 'Высокий, Средний или Низкий (для уроков)'],
    ['Первичный балл', 'Первичный балл пробника (заполняется только для Тип = Пробник)'],
    ['Вторичный балл', 'Тестовый балл 0–100 (если пусто — пересчитается по шкале ЕГЭ)'],
    ['Баллы по заданиям', 'Через пробел (1 1 0 2 ...) или №1:1 №8:2 №13:2 (для Тип = Пробник)'],
    ['Ссылка', 'URL видео или вебинара (https://...)'],
    ['Подзадачи', 'Пункты через вертикальную черту: Пункт 1 | Пункт 2'],
    ['Файлы', 'Ссылки на конспекты или материалы (через | если несколько)'],
    ['Выполнено', '0%..100% или Да / Нет'],
    ['Заметки', 'Короткий комментарий, разбор ошибок или акцент по теме'],
  ];
  guideRows.forEach((g, idx) => {
    const r = wsGuide.addRow(g);
    finalizeDataRow(r, guideCols, idx, g);
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Шаблон_планера_ЕГЭ.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

function normalizeSpreadsheetCellForCsv(val: unknown): string {
  if (val instanceof Date && !isNaN(val.getTime())) {
    if (val.getFullYear() <= 1901) {
      return `${String(val.getHours()).padStart(2, '0')}:${String(val.getMinutes()).padStart(2, '0')}`;
    }
    return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
  }
  return String(val ?? '').trim();
}

export async function importPlannerDataFromExcel(
  file: File
): Promise<{ lessons: Lesson[]; exams: MappedSheetExam[] }> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    const rows = parseCSV(text);
    const lessons = mapSheetRows(rows).map((l, i) => ({
      ...l,
      id: generateId('csv'),
      source: 'local' as const,
      createdAt: Date.now() + i,
    }));
    const exams = mapSheetExams(rows).map((item, i) => ({
      ...item,
      attempt: {
        ...item.attempt,
        id: generateId(`ex_csv_${i}`),
        source: 'local' as const,
      },
    }));
    return { lessons, exams };
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: true });
  const targetSheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('урок')) || wb.SheetNames[0];
  const ws = wb.Sheets[targetSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' });

  // Locate header row (supports both row 0 legacy and row 2 styled banner format)
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(6, rows.length); r++) {
    const joined = (rows[r] || []).map((c) => String(c).trim().toLowerCase()).join('|');
    if (
      joined.includes('тема') ||
      joined.includes('урок') ||
      joined.includes('название') ||
      joined.includes('предмет')
    ) {
      headerRowIdx = r;
      break;
    }
  }

  const imported: Lesson[] = [];
  let importedExams: MappedSheetExam[] = [];

  if (headerRowIdx >= 0 && rows.length > headerRowIdx + 1) {
    const strRows = rows
      .slice(headerRowIdx)
      .map((r) => (r || []).map((cell) => normalizeSpreadsheetCellForCsv(cell)));
    importedExams = mapSheetExams(strRows).map((item, i) => ({
      ...item,
      attempt: {
        ...item.attempt,
        id: generateId(`ex_xl_${i}`),
        source: 'local' as const,
      },
    }));

    const headerRow = rows[headerRowIdx].map((h) => String(h).trim().toLowerCase());
    const idx = {
      type: headerRow.findIndex((h) => h === 'тип' || h.includes('тип')),
      title: headerRow.findIndex(
        (h) => h.includes('тема') || h === 'урок' || h.includes('название')
      ),
      subjects: headerRow.findIndex((h) => h.includes('предмет')),
      platform: headerRow.findIndex((h) => h.includes('платформ')),
      duration: headerRow.findIndex((h) => h.includes('длительн') || h.includes('мин')),
      date: headerRow.findIndex((h) => h.includes('дата') || h === 'date'),
      startTime: headerRow.findIndex(
        (h) =>
          !h.includes('мин') &&
          !h.includes('длительн') &&
          (h === 'время' || h.includes('время начала') || h.includes('начало'))
      ),
      status: headerRow.findIndex((h) => h.includes('статус')),
      priority: headerRow.findIndex((h) => h.includes('приоритет') || h.includes('важн')),
      link: headerRow.findIndex((h) => h.includes('ссылка') || h === 'link'),
      notes: headerRow.findIndex((h) => h.includes('заметк')),
      subtasks: headerRow.findIndex((h) => h.includes('подзадач')),
      files: headerRow.findIndex((h) => h.includes('файл')),
      completed: headerRow.findIndex((h) => h.includes('завершен')),
    };

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !r.some((c) => String(c).trim() !== '')) continue;
      const firstCell = String(r[0] ?? '').trim().toLowerCase();
      if (firstCell === 'итого' || firstCell.startsWith('итого ') || firstCell.startsWith('#')) continue;

      const get = (key: keyof typeof idx) => (idx[key] >= 0 ? String(r[idx[key]] ?? '').trim() : '');
      const typeStr = get('type').toLowerCase();
      if (/пробник|ким|exam|mock/i.test(typeStr)) continue;

      const title = get('title');
      const subjectsStr = get('subjects');
      const platform = get('platform') === '—' ? '' : get('platform');
      const duration = get('duration').replace(/[^\d]/g, '');
      const dateRaw = idx.date >= 0 ? r[idx.date] : '';
      const startTimeCell = idx.startTime >= 0 ? r[idx.startTime] : '';
      const statusStr = get('status');
      const prioStr = get('priority').toLowerCase();
      const linkRaw = get('link') === '—' ? '' : get('link');
      const notesStr = get('notes') === '—' ? '' : get('notes');
      const subtasksStr = get('subtasks') === '—' ? '' : get('subtasks');
      const filesStr = get('files') === '—' ? '' : get('files');
      const completedRaw = idx.completed >= 0 ? r[idx.completed] : '';

      if (!title && !linkRaw && !subtasksStr) continue;

      const subjectLow = subjectsStr.toLowerCase();
      const subjectTokens = subjectLow.split(/[,;/|&\s]+/).filter(Boolean);
      const subjects: SubjectKey[] = [];
      SUBJECTS.forEach((s) => {
        if (
          subjectLow.includes(s.label.toLowerCase()) ||
          subjectTokens.includes(s.short.toLowerCase())
        ) {
          if (!subjects.includes(s.key)) subjects.push(s.key);
        }
      });
      if (subjectLow.includes('матем') && !subjects.includes('math')) subjects.push('math');
      if (subjectLow.includes('рус') && !subjects.includes('russian')) subjects.push('russian');
      if (subjectLow.includes('физ') && !subjects.includes('physics')) subjects.push('physics');
      if (subjectLow.includes('инф') && !subjects.includes('informatics')) subjects.push('informatics');

      const subtasks: Subtask[] = [];
      if (subtasksStr) {
        subtasksStr.split(/[\n;|]+/).forEach((part) => {
          const text = part.trim();
          if (!text || /https?:\/\//i.test(text)) return;
          const isDone = /^[✓√v]/i.test(text);
          const cleanText = text.replace(/^[✓○\-v√\s]+/, '').trim();
          if (cleanText && !isHttpUrl(cleanText)) {
            subtasks.push({ text: cleanText, done: isDone });
          }
        });
      }

      const files: LessonFile[] = [];
      if (filesStr) {
        filesStr.split(/[\n;|]+/).forEach((part) => {
          const text = part.trim();
          if (!text || !text.includes('http')) return;
          const urlMatch = text.match(/(https?:\/\/[^\s,;"'<>]+)/);
          if (!urlMatch) return;
          const url = urlMatch[1];
          let name = text.replace(url, '').replace(/[—\-:]\s*$/, '').trim();
          if (!name) name = 'Материал';
          files.push({ name, url, type: guessFileType(url) });
        });
      }

      const parseAnyDate = (val: unknown): string => {
        if (val instanceof Date && !isNaN(val.getTime())) {
          return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
        }
        const str = String(val ?? '').trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
        const ru = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
        if (ru) return `${ru[3]}-${ru[2].padStart(2, '0')}-${ru[1].padStart(2, '0')}`;
        return '';
      };

      const parseAnyTime = (val: unknown): string | undefined => {
        if (val instanceof Date && !isNaN(val.getTime())) {
          return `${String(val.getHours()).padStart(2, '0')}:${String(val.getMinutes()).padStart(2, '0')}`;
        }
        if (typeof val === 'number' && val > 0 && val < 1) {
          const totalMin = Math.round(val * 24 * 60);
          return `${String(Math.floor(totalMin / 60) % 24).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
        }
        const str = String(val ?? '').trim();
        const timeMatch = str.match(/^(\d{1,2})[:.](\d{2})/);
        if (!timeMatch) return undefined;
        const hh = Number(timeMatch[1]);
        const mm = Number(timeMatch[2]);
        if (hh > 23 || mm > 59) return undefined;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      };

      const startTime = parseAnyTime(startTimeCell);

      const priority =
        prioStr.includes('выс') || prioStr.includes('важ') || prioStr === 'high'
          ? 'high'
          : prioStr.includes('низ') || prioStr === 'low'
            ? 'low'
            : 'medium';

      const dateStr = parseAnyDate(dateRaw);
      const completedDateStr = parseAnyDate(completedRaw);
      let completedAt: string | undefined = completedDateStr
        ? `${completedDateStr}T12:00:00.000Z`
        : undefined;

      const isDone = /сдел|готов|выполн|done/i.test(statusStr);
      if (isDone && !completedAt && dateStr) {
        completedAt = `${dateStr}T12:00:00.000Z`;
      }

      imported.push({
        id: generateId('xl'),
        title: title || 'Урок без названия',
        subjects,
        platform,
        duration,
        date: dateStr,
        startTime,
        status: isDone ? 'done' : 'planned',
        link: linkRaw && isHttpUrl(linkRaw) ? linkRaw : '',
        subtasks,
        files,
        completedAt,
        createdAt: Date.now() + i,
        priority,
        notes: notesStr,
      });
    }
  }

  // Also check if workbook has a dedicated "Пробники" sheet
  const examsSheetName = wb.SheetNames.find(
    (n) => n !== targetSheetName && /пробник|exam/i.test(n)
  );
  if (examsSheetName) {
    const eWs = wb.Sheets[examsSheetName];
    const eRows = XLSX.utils.sheet_to_json<unknown[]>(eWs, { header: 1, raw: true, defval: '' });
    let eHeader = -1;
    for (let r = 0; r < Math.min(6, eRows.length); r++) {
      const joined = (eRows[r] || []).map((c) => String(c).trim().toLowerCase()).join('|');
      if (joined.includes('предмет') && (joined.includes('дата') || joined.includes('вторич'))) {
        eHeader = r;
        break;
      }
    }
    if (eHeader >= 0 && eRows.length > eHeader + 1) {
      const eStrRows = eRows
        .slice(eHeader)
        .filter((r) => {
          const first = String((r || [])[0] ?? '').trim().toLowerCase();
          return !first.startsWith('средне') && !first.startsWith('итого');
        })
        .map((r) => (r || []).map((cell) => normalizeSpreadsheetCellForCsv(cell)));
      const extraExams = mapSheetExams(eStrRows, { allowUntypedExamSheet: true }).map((item, i) => ({
        ...item,
        attempt: {
          ...item.attempt,
          id: generateId(`ex_xl2_${i}`),
          source: 'local' as const,
        },
      }));
      importedExams = [...importedExams, ...extraExams];
    }
  }

  return { lessons: imported, exams: importedExams };
}

export async function importLessonsFromExcel(file: File): Promise<Lesson[]> {
  const { lessons } = await importPlannerDataFromExcel(file);
  return lessons;
}
