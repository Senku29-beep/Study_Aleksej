import { useMemo, useState } from 'react';
import { Check, Plus, Repeat, RotateCw, Trash2 } from 'lucide-react';
import { EXAM_SCHEMA, EXAM_SUBJECTS, SUBJECTS } from '../constants/planner';
import type { ExamsData, Lesson, MistakeItem, SubjectKey } from '../types/planner';
import { addDays, formatDate, getSubjectInfo, todayISO } from '../utils/helpers';

interface ReviewViewProps {
  mistakes: MistakeItem[];
  lessons: Lesson[];
  exams: ExamsData;
  subjectFilter: SubjectKey | '';
  onAddMistake: (data: Omit<MistakeItem, 'id' | 'reviewsCount' | 'mastered' | 'createdAt'>) => void;
  onMarkReviewed: (id: string, days?: number) => void;
  onToggleMastered: (id: string) => void;
  onRemoveMistake: (id: string) => void;
  onScheduleLessonReview: (lesson: Lesson, daysOffset: number) => void;
  onOpenLessonDetail: (lesson: Lesson) => void;
}

export function ReviewView({
  mistakes,
  lessons,
  exams,
  subjectFilter,
  onAddMistake,
  onMarkReviewed,
  onToggleMastered,
  onRemoveMistake,
  onScheduleLessonReview,
  onOpenLessonDetail,
}: ReviewViewProps) {
  const [filterMode, setFilterMode] = useState<'due' | 'active' | 'mastered'>('due');
  const [title, setTitle] = useState('');
  const [taskNum, setTaskNum] = useState('');
  const [subject, setSubject] = useState<SubjectKey>(subjectFilter || 'math');
  const [note, setNote] = useState('');

  const today = todayISO();

  const filteredMistakes = useMemo(() => {
    return mistakes
      .filter((m) => (!subjectFilter || m.subject === subjectFilter))
      .filter((m) => {
        if (filterMode === 'mastered') return m.mastered;
        if (filterMode === 'due') return !m.mastered && m.nextReviewDate <= today;
        return !m.mastered;
      })
      .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));
  }, [mistakes, subjectFilter, filterMode, today]);

  const dueCount = mistakes.filter((m) => !m.mastered && m.nextReviewDate <= today).length;
  const activeCount = mistakes.filter((m) => !m.mastered).length;
  const masteredCount = mistakes.filter((m) => m.mastered).length;

  // Weak tasks directly surfaced from mock exams ("Пробники ЕГЭ")
  const examWeakSuggestions = useMemo(() => {
    const out: { subject: SubjectKey; subjectLabel: string; taskNum: number; lost: number }[] = [];
    EXAM_SUBJECTS.forEach((es) => {
      if (subjectFilter && es.key !== subjectFilter) return;
      const schema = EXAM_SCHEMA[es.key];
      const comp = (exams[es.key]?.attempts || []).filter(
        (a) => !a.planned && a.taskScores && a.taskScores.length === schema.taskWeights.length
      );
      if (!comp.length) return;
      schema.taskWeights.forEach((max, idx) => {
        let lost = 0;
        comp.forEach((a) => {
          const val = a.taskScores[idx] ?? 0;
          if (val < max) lost += max - val;
        });
        if (lost > 0) {
          out.push({
            subject: es.key,
            subjectLabel: es.short,
            taskNum: idx + 1,
            lost,
          });
        }
      });
    });
    return out.sort((a, b) => b.lost - a.lost).slice(0, 8);
  }, [exams, subjectFilter]);

  // Lessons with spaced repetition or recently completed
  const reviewLessons = useMemo(() => {
    const scheduled = lessons.filter(
      (l) => l.reviewInterval && l.status !== 'done' && (!subjectFilter || l.subjects.includes(subjectFilter))
    );
    const recentlyDone = lessons
      .filter(
        (l) =>
          l.status === 'done' &&
          !l.reviewInterval &&
          (!subjectFilter || l.subjects.includes(subjectFilter))
      )
      .slice(0, 5);
    return { scheduled, recentlyDone };
  }, [lessons, subjectFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddMistake({
      subject,
      taskNum: taskNum.trim() || undefined,
      title: title.trim(),
      note: note.trim(),
      nextReviewDate: today,
      intervalDays: 1,
    });
    setTitle('');
    setTaskNum('');
    setNote('');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
      {/* Main Column */}
      <div className="min-w-0 space-y-5">
        {/* Quick Add Mistake / Topic Form */}
        <section
          data-tour="review-board"
          className="winter-top-block rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Добавить ошибку, формулу или сложную тему
          </h2>
          <form onSubmit={handleSubmit} className="mt-3 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as SubjectKey)}
                aria-label="Предмет"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
              >
                {SUBJECTS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={taskNum}
                onChange={(e) => setTaskNum(e.target.value)}
                placeholder="№ (напр. 18)"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none sm:w-28 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Что повторить (например: условие равносильности в логарифмах)…"
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap dark:bg-emerald-500 dark:text-slate-950"
              >
                <Plus className="h-4 w-4" />
                <span>Добавить</span>
              </button>
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Короткое правило или подсказка для самопроверки (необязательно)…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </form>
        </section>

        {/* Mistakes & Topics Spaced Repetition List */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-3.5 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Журнал ошибок и повторений
            </h3>

            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setFilterMode('due')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  filterMode === 'due'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                На сегодня ({dueCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('active')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  filterMode === 'active'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Все активные ({activeCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('mastered')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  filterMode === 'mastered'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                Закреплено ({masteredCount})
              </button>
            </div>
          </div>

          {filteredMistakes.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {filterMode === 'due'
                ? 'На сегодня всё повторено. Переключите фильтр на «Все активные» или добавьте новую тему выше.'
                : filterMode === 'mastered'
                  ? 'Пока нет закреплённых тем.'
                  : 'Журнал пока пуст — добавляйте сложные правила, формулы или ошибки из пробников.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredMistakes.map((m) => {
                const subj = getSubjectInfo(m.subject);
                const isOverdue = !m.mastered && m.nextReviewDate < today;
                const isDueToday = !m.mastered && m.nextReviewDate === today;

                return (
                  <div
                    key={m.id}
                    className="flex flex-col gap-3 px-3.5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5 sm:py-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {subj && (
                          <span className="font-semibold" style={{ color: subj.color }}>
                            {subj.label}
                          </span>
                        )}
                        {m.taskNum && (
                          <>
                            <span>·</span>
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                              №{m.taskNum}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span
                          className={`font-mono tabular-nums ${
                            isOverdue
                              ? 'font-semibold text-rose-600 dark:text-rose-400'
                              : isDueToday
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : ''
                          }`}
                        >
                          {m.mastered
                            ? 'закреплено'
                            : isDueToday
                              ? 'повторить сегодня'
                              : isOverdue
                                ? `просрочено (${formatDate(m.nextReviewDate)})`
                                : `повтор ${formatDate(m.nextReviewDate)}`}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">повторений: {m.reviewsCount}</span>
                      </div>

                      <div
                        className={`text-sm font-semibold ${
                          m.mastered
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {m.title}
                      </div>

                      {m.note && (
                        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {m.note}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {!m.mastered && (
                        <>
                          <button
                            type="button"
                            onClick={() => onMarkReviewed(m.id, 3)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:text-emerald-300"
                          >
                            <RotateCw className="h-3 w-3" />
                            <span>+3 дн.</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onMarkReviewed(m.id, 7)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            +7 дн.
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleMastered(m.id)}
                        title={m.mastered ? 'Вернуть в повторение' : 'Отметить как закреплённое'}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          m.mastered
                            ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{m.mastered ? 'Вернуть' : 'Знаю'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveMistake(m.id)}
                        aria-label="Удалить"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Lessons Spaced Repetition */}
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Повторение пройденных уроков
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {reviewLessons.scheduled.length} в плане
            </span>
          </div>

          {reviewLessons.scheduled.length === 0 && reviewLessons.recentlyDone.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Выполняйте уроки в планере, и здесь можно будет назначать повтор по кривой забывания (+1 / +3 / +7 / +14 дн.).
            </p>
          ) : (
            <div className="space-y-3">
              {reviewLessons.scheduled.map((l) => (
                <div
                  key={l.id}
                  onClick={() => onOpenLessonDetail(l)}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {l.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Повтор: <span className="font-mono tabular-nums">{l.date ? formatDate(l.date) : '—'}</span> · интервал +{l.reviewInterval} дн.
                    </div>
                  </div>
                  <Repeat className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                </div>
              ))}

              {reviewLessons.recentlyDone.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => onOpenLessonDetail(l)}
                    className="min-w-0 flex-1 truncate text-left text-xs font-medium text-slate-700 hover:underline dark:text-slate-300"
                  >
                    {l.title}
                  </button>
                  <div className="flex items-center gap-1">
                    {[1, 3, 7, 14].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onScheduleLessonReview(l, d)}
                        className="rounded-md border border-slate-200 px-2 py-1 font-mono text-[11px] font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-300"
                      >
                        +{d}д
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right Rail: Weak Tasks from Exams */}
      <aside className="space-y-4 lg:sticky lg:top-20">
        <section className="winter-top-block rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Из пробников ЕГЭ
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Задания с наибольшими потерями баллов — можно сразу добавить в повторение.
          </p>

          {examWeakSuggestions.length === 0 ? (
            <div className="mt-4 text-xs text-slate-400">
              После внесения пробников здесь появятся проблемные задания.
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {examWeakSuggestions.map((item) => {
                const alreadyAdded = mistakes.some(
                  (m) => !m.mastered && m.subject === item.subject && m.taskNum === String(item.taskNum)
                );
                return (
                  <div
                    key={`${item.subject}-${item.taskNum}`}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {item.subjectLabel} · <span className="font-mono">№{item.taskNum}</span>
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-rose-600 dark:text-rose-400">
                        потеряно {item.lost} б.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() =>
                        onAddMistake({
                          subject: item.subject,
                          taskNum: String(item.taskNum),
                          title: `Отработать задание №${item.taskNum}`,
                          note: `Из анализа пробников ЕГЭ (потеряно ${item.lost} перв. б.)`,
                          nextReviewDate: addDays(today, 0),
                          intervalDays: 1,
                        })
                      }
                      className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {alreadyAdded ? 'В журнале' : '+ В журнал'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}
