import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarPlus,
  Check,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { EXAM_SUBJECTS } from '../constants/planner';
import type {
  ExamsData,
  ExamSubjectKey,
  Lesson,
  MistakeItem,
  UniversityTarget,
} from '../types/planner';
import { analyzeScoreGains } from '../utils/scoreGain';

interface UniversitiesViewProps {
  universities: UniversityTarget[];
  exams: ExamsData;
  mistakes?: MistakeItem[];
  lessons?: Lesson[];
  onAddUniversity: (data: Omit<UniversityTarget, 'id' | 'createdAt'>) => void;
  onUpdateUniversity: (id: string, patch: Partial<UniversityTarget>) => void;
  onRemoveUniversity: (id: string) => void;
  onOpenExams: () => void;
  onScheduleWeakTask?: (
    subject: ExamSubjectKey,
    taskNum: number,
    specTitle: string,
    lostPoints: number
  ) => void;
}

type ScoreSource = 'latest' | 'best' | 'custom';

export function UniversitiesView({
  universities,
  exams,
  mistakes = [],
  lessons = [],
  onAddUniversity,
  onUpdateUniversity,
  onRemoveUniversity,
  onOpenExams,
  onScheduleWeakTask,
}: UniversitiesViewProps) {
  const [source, setSource] = useState<ScoreSource>('best');
  const [bonusId, setBonusId] = useState<number>(0);
  const [selectedGainUniId, setSelectedGainUniId] = useState<string>('auto');
  const [easeFilter, setEaseFilter] = useState<'all' | 'easy' | 'medium'>('all');
  const gainSectionRef = useRef<HTMLElement | null>(null);

  const derivedScores = useMemo(() => {
    const latest: Record<ExamSubjectKey, number | null> = {
      russian: null,
      math: null,
      physics: null,
      informatics: null,
    };
    const best: Record<ExamSubjectKey, number | null> = {
      russian: null,
      math: null,
      physics: null,
      informatics: null,
    };
    EXAM_SUBJECTS.forEach((subj) => {
      const list = (exams[subj.key]?.attempts || [])
        .filter((a) => !a.planned)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (list.length > 0) {
        latest[subj.key] = list[list.length - 1].secondary;
        best[subj.key] = Math.max(...list.map((a) => a.secondary));
      }
    });
    return { latest, best };
  }, [exams]);

  const [customScores, setCustomScores] = useState<Record<ExamSubjectKey, number>>(() => ({
    russian: derivedScores.best.russian ?? 78,
    math: derivedScores.best.math ?? 76,
    physics: derivedScores.best.physics ?? 72,
    informatics: derivedScores.best.informatics ?? 80,
  }));

  const activeScores: Record<ExamSubjectKey, number> = useMemo(() => {
    if (source === 'custom') return customScores;
    const map = source === 'best' ? derivedScores.best : derivedScores.latest;
    return {
      russian: map.russian ?? 0,
      math: map.math ?? 0,
      physics: map.physics ?? 0,
      informatics: map.informatics ?? 0,
    };
  }, [source, customScores, derivedScores]);

  const hasAnyMockScores = Object.values(derivedScores.best).some((v) => v !== null);

  // Add / Edit form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [university, setUniversity] = useState('');
  const [program, setProgram] = useState('');
  const [city, setCity] = useState('');
  const [subjects, setSubjects] = useState<ExamSubjectKey[]>(['math', 'informatics', 'russian']);
  const [passingScore, setPassingScore] = useState('270');
  const [paidScore, setPaidScore] = useState('');
  const [budgetPlaces, setBudgetPlaces] = useState('');
  const [note, setNote] = useState('');

  const openNewForm = () => {
    setEditingId(null);
    setUniversity('');
    setProgram('');
    setCity('');
    setSubjects(['math', 'informatics', 'russian']);
    setPassingScore('270');
    setPaidScore('');
    setBudgetPlaces('');
    setNote('');
    setFormOpen(true);
  };

  const openEditForm = (u: UniversityTarget) => {
    setEditingId(u.id);
    setUniversity(u.university);
    setProgram(u.program);
    setCity(u.city || '');
    setSubjects(u.subjects);
    setPassingScore(String(u.passingScore));
    setPaidScore(u.paidScore ? String(u.paidScore) : '');
    setBudgetPlaces(u.budgetPlaces ? String(u.budgetPlaces) : '');
    setNote(u.note || '');
    setFormOpen(true);
  };

  const toggleFormSubject = (key: ExamSubjectKey) => {
    setSubjects((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return [...prev, key];
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const uni = university.trim();
    const prog = program.trim();
    const pass = parseInt(passingScore, 10);
    if (!uni || !prog || isNaN(pass) || pass <= 0) return;

    const paid = parseInt(paidScore, 10);
    const places = parseInt(budgetPlaces, 10);

    const payload = {
      university: uni,
      program: prog,
      city: city.trim() || undefined,
      subjects,
      passingScore: pass,
      paidScore: !isNaN(paid) && paid > 0 ? paid : undefined,
      budgetPlaces: !isNaN(places) && places > 0 ? places : undefined,
      note: note.trim() || undefined,
    };

    if (editingId) {
      onUpdateUniversity(editingId, payload);
    } else {
      onAddUniversity(payload);
    }
    setFormOpen(false);
  };

  const passingBudgetCount = useMemo(() => {
    return universities.filter((u) => {
      const sum = u.subjects.reduce((acc, k) => acc + (activeScores[k] || 0), 0) + bonusId;
      return sum >= u.passingScore;
    }).length;
  }, [universities, activeScores, bonusId]);

  const focusedGainUni = useMemo(() => {
    if (selectedGainUniId === 'all') return null;
    if (selectedGainUniId !== 'auto') {
      return universities.find((u) => u.id === selectedGainUniId) || null;
    }
    const withGap = universities
      .map((u) => {
        const sum = u.subjects.reduce((acc, k) => acc + (activeScores[k] || 0), 0) + bonusId;
        return { u, gap: u.passingScore - sum };
      })
      .filter((x) => x.gap > 0)
      .sort((a, b) => a.gap - b.gap);
    return withGap[0]?.u || universities[0] || null;
  }, [selectedGainUniId, universities, activeScores, bonusId]);

  const gainSubjects: ExamSubjectKey[] = useMemo(() => {
    if (focusedGainUni) return focusedGainUni.subjects;
    return EXAM_SUBJECTS.map((s) => s.key);
  }, [focusedGainUni]);

  const gainAnalysis = useMemo(
    () =>
      analyzeScoreGains({
        subjects: gainSubjects,
        activeScores,
        exams,
        mistakes,
        scoreSource: source,
      }),
    [gainSubjects, activeScores, exams, mistakes, source]
  );

  const visibleOpportunities = useMemo(() => {
    const filtered =
      easeFilter === 'all'
        ? gainAnalysis.opportunities
        : gainAnalysis.opportunities.filter((o) =>
            easeFilter === 'easy' ? o.easeTier === 'easy' : o.easeTier !== 'hard'
          );
    return filtered.slice(0, 8);
  }, [gainAnalysis.opportunities, easeFilter]);

  const focusedUniSummary = useMemo(() => {
    if (!focusedGainUni) return null;
    const sum =
      focusedGainUni.subjects.reduce((acc, k) => acc + (activeScores[k] || 0), 0) + bonusId;
    const gap = Math.max(0, focusedGainUni.passingScore - sum);
    const potentialTop5 = visibleOpportunities
      .slice(0, 5)
      .reduce((acc, o) => acc + o.secondaryGain, 0);
    return { sum, gap, potentialTop5 };
  }, [focusedGainUni, activeScores, bonusId, visibleOpportunities]);

  return (
    <div className="space-y-6">
      {/* Header & Score Source Calculator */}
      <section
        data-tour="universities-calc"
        className="winter-top-block rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Калькулятор поступления в вузы
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Сравнивает сумму баллов по твоим пробникам (или вручную) с проходными на бюджет и платное
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              {(
                [
                  { id: 'best', label: 'Лучший пробник' },
                  { id: 'latest', label: 'Последний' },
                  { id: 'custom', label: 'Свой ввод' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSource(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    source === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openNewForm}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Добавить вуз</span>
            </button>
          </div>
        </div>

        {/* Scores Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-5 dark:border-slate-800">
          {EXAM_SUBJECTS.map((subj) => {
            const val = activeScores[subj.key];
            const hasMock = derivedScores.best[subj.key] !== null;
            return (
              <div
                key={subj.key}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                    {subj.short}
                  </span>
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: subj.color }}
                  />
                </div>
                {source === 'custom' ? (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) => {
                      const num = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
                      setCustomScores((prev) => ({ ...prev, [subj.key]: num }));
                    }}
                    aria-label={`Баллы по предмету ${subj.label}`}
                    className="mt-1.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                ) : (
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {hasMock ? val : '—'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {hasMock ? 'из 100' : 'нет данных'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          {/* Individual Achievements (ИД) */}
          <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:col-span-1 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Инд. достижения
              </span>
              <span className="font-mono text-[11px] text-slate-400">0–10</span>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={10}
                value={bonusId}
                onChange={(e) =>
                  setBonusId(Math.max(0, Math.min(10, parseInt(e.target.value, 10) || 0)))
                }
                aria-label="Баллы за индивидуальные достижения"
                className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex gap-1">
                {[0, 5, 10].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setBonusId(v)}
                    className={`rounded px-1.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                      bonusId === v
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                        : 'border border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    +{v}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {!hasAnyMockScores && source !== 'custom' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span>
              В разделе «Пробники ЕГЭ» пока нет сохранённых вариантов. Запиши первый пробник или переключись на «Свой ввод».
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSource('custom')}
                className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-300"
              >
                Ввести вручную
              </button>
              <button
                type="button"
                onClick={onOpenExams}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <span>К пробникам</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Add / Edit University Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-emerald-200 bg-white p-3.5 sm:p-5 dark:border-emerald-500/30 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              {editingId ? 'Редактировать программу вуза' : 'Добавить программу вуза'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder="Вуз (например, НИУ ВШЭ)"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              placeholder="Направление (например, ПМИ)"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Город (опционально)"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Предметы ЕГЭ:
            </span>
            {EXAM_SUBJECTS.map((subj) => {
              const selected = subjects.includes(subj.key);
              return (
                <button
                  key={subj.key}
                  type="button"
                  onClick={() => toggleFormSubject(subj.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {selected && <Check className="h-3 w-3" />}
                  <span>{subj.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Проходной бюджет
              </label>
              <input
                type="number"
                required
                min={100}
                max={410}
                value={passingScore}
                onChange={(e) => setPassingScore(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Платное (опц.)
              </label>
              <input
                type="number"
                min={100}
                max={400}
                value={paidScore}
                onChange={(e) => setPaidScore(e.target.value)}
                placeholder="220"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Бюдж. мест (опц.)
              </label>
              <input
                type="number"
                min={1}
                value={budgetPlaces}
                onChange={(e) => setBudgetPlaces(e.target.value)}
                placeholder="90"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Заметка
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Олимпиада / приоритет"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              {editingId ? 'Сохранить' : 'Добавить программу'}
            </button>
          </div>
        </form>
      )}

      {/* Programs List */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Building2 className="h-4 w-4 text-slate-400" />
            <span>Целевые программы ({universities.length})</span>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Проходишь на бюджет: {passingBudgetCount} из {universities.length}
          </span>
        </div>

        {universities.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Список вузов пуст
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Добавь целевые направления, чтобы отслеживать запас или дефицит баллов.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {universities.map((u) => {
              const subjectParts = u.subjects.map((k) => {
                const cfg = EXAM_SUBJECTS.find((s) => s.key === k);
                return {
                  key: k,
                  short: cfg?.short || k,
                  score: activeScores[k] || 0,
                };
              });
              const examsSum = subjectParts.reduce((acc, s) => acc + s.score, 0);
              const total = examsSum + bonusId;
              const diff = total - u.passingScore;
              const pct = Math.min(100, Math.round((total / Math.max(1, u.passingScore)) * 100));
              const passesBudget = diff >= 0;
              const passesPaid = u.paidScore ? total >= u.paidScore : false;

              return (
                <div key={u.id} className="group px-3.5 py-3.5 transition-colors hover:bg-slate-50/70 sm:px-5 sm:py-4 dark:hover:bg-slate-800/40">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                          {u.university}
                        </span>
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                          · {u.program}
                        </span>
                        {u.city && (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            · {u.city}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {subjectParts.map((p) => `${p.short} ${p.score}`).join(' + ')}
                          {bonusId > 0 ? ` + ИД ${bonusId}` : ''}
                        </span>
                        {u.budgetPlaces && (
                          <span>· {u.budgetPlaces} бюдж. мест</span>
                        )}
                        {u.paidScore && (
                          <span className="font-mono tabular-nums">· платное от {u.paidScore}</span>
                        )}
                        {u.note && <span>· {u.note}</span>}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right">
                        <div className="flex items-baseline justify-end gap-1.5 font-mono tabular-nums">
                          <span
                            className={`text-xl font-extrabold ${
                              passesBudget
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : passesPaid
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {total}
                          </span>
                          <span className="text-xs text-slate-400">/ {u.passingScore}</span>
                        </div>
                        <div
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            passesBudget
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : passesPaid
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {passesBudget
                            ? `+${diff} б. запас на бюджет`
                            : passesPaid
                              ? `${diff} б. до бюджета · на платное проходит`
                              : `${diff} б. до бюджета`}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!passesBudget && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedGainUniId(u.id);
                              gainSectionRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'start',
                              });
                            }}
                            className="rounded-md border border-emerald-500/40 bg-emerald-50/70 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                          >
                            Где добрать?
                          </button>
                        )}
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => openEditForm(u)}
                            title="Редактировать"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveUniversity(u.id)}
                            title="Удалить"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Passing score meter */}
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        passesBudget
                          ? 'bg-emerald-600 dark:bg-emerald-400'
                          : passesPaid
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Score Gain Opportunity Analyzer — «Где проще добрать баллы» */}
      <section
        ref={gainSectionRef}
        data-tour="universities-gain"
        className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Где проще добрать баллы
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Считает реальную прибавку по шкале ФИПИ за каждый проблемный номер с учётом сложности задания и времени на отработку
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {universities.length > 0 && (
              <select
                value={selectedGainUniId}
                onChange={(e) => setSelectedGainUniId(e.target.value)}
                aria-label="Программа для оценки добора баллов"
                className="h-8 max-w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none sm:max-w-[260px] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="auto">Ближайший недобор (авто)</option>
                {universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.university} · {u.program} ({u.passingScore})
                  </option>
                ))}
                <option value="all">Все 4 предмета ЕГЭ</option>
              </select>
            )}

            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'easy', label: 'Самые лёгкие' },
                  { id: 'medium', label: 'Без сложных (В)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setEaseFilter(f.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    easeFilter === f.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Target gap & per-subject quick-gain strip */}
        {focusedGainUni && focusedUniSummary && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {focusedGainUni.university} — {focusedGainUni.program}
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                сейчас {focusedUniSummary.sum} / {focusedGainUni.passingScore}
              </span>
              <span>·</span>
              {focusedUniSummary.gap > 0 ? (
                <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  не хватает {focusedUniSummary.gap} б.
                </span>
              ) : (
                <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  бюджетный запас есть
                </span>
              )}
            </div>
            {focusedUniSummary.potentialTop5 > 0 && (
              <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                Топ-5 заданий дают до +{focusedUniSummary.potentialTop5} втор. б.
              </span>
            )}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {gainAnalysis.subjectSummaries.map((sub) => (
            <div
              key={sub.subject}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/40 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: sub.subjectColor }}
                  />
                  <span className="truncate">{sub.subjectLabel}</span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {sub.topQuickGain > 0
                    ? `Быстрые точки: ${sub.topTasksLabel}`
                    : sub.topTasksLabel}
                  {!sub.hasDetailedMocks && sub.topQuickGain > 0 ? ' · оценка' : ''}
                </div>
              </div>
              <div className="shrink-0 text-right font-mono tabular-nums">
                <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                  {sub.topQuickGain > 0 ? `+${sub.topQuickGain} б.` : '—'}
                </div>
                <div className="text-[10px] text-slate-400">{sub.currentSecondary}/100</div>
              </div>
            </div>
          ))}
        </div>

        {/* Ranked opportunities */}
        <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100 pt-2 dark:divide-slate-800 dark:border-slate-800">
          {visibleOpportunities.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              По выбранным предметам уже достигнуты максимальные баллы или не осталось потерь в отфильтрованной категории.
            </div>
          ) : (
            visibleOpportunities.map((opp, idx) => {
              const alreadyPlanned = lessons.some(
                (l) =>
                  l.status !== 'done' &&
                  l.subjects.includes(opp.subject) &&
                  new RegExp(`№\\s*${opp.taskNum}\\b`).test(l.title)
              );
              const easeTone =
                opp.easeTier === 'easy'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : opp.easeTier === 'medium'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400';

              return (
                <div
                  key={opp.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-2 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        #{idx + 1}
                      </span>
                      <span
                        className="font-mono text-xs font-bold uppercase"
                        style={{ color: opp.subjectColor }}
                      >
                        {opp.subjectShort}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        №{opp.taskNum}
                      </span>
                      <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        {opp.title}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className={`font-semibold ${easeTone}`}>{opp.easeLabel}</span>
                      <span>·</span>
                      <span>уровень {opp.level}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">~{opp.recommendedMinutes} мин</span>
                      <span>·</span>
                      <span>{opp.reason}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                        +{opp.secondaryGain} втор. б.
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {opp.currentSecondary} → {opp.projectedSecondary} (+{opp.recoverablePrimary} перв.)
                      </div>
                    </div>

                    {onScheduleWeakTask && (
                      alreadyPlanned ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          <span>В плане</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onScheduleWeakTask(
                              opp.subject,
                              opp.taskNum,
                              opp.title,
                              opp.recoverablePrimary
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          <span>В план</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
