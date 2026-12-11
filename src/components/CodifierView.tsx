import { useMemo, useState } from 'react';
import { CalendarPlus, Check, Plus, Search, Trash2, X } from 'lucide-react';
import { EXAM_SUBJECTS } from '../constants/planner';
import type { CodifierStatus, CodifierTopic, ExamSubjectKey, SubjectKey } from '../types/planner';

interface CodifierViewProps {
  topics: CodifierTopic[];
  onSetStatus: (id: string, status: CodifierStatus) => void;
  onAddTopic: (data: Omit<CodifierTopic, 'id' | 'status' | 'custom'>) => void;
  onRemoveTopic: (id: string) => void;
  onSendToPlanner: (title: string, subject: SubjectKey) => void;
}

const STATUS_META: Record<
  CodifierStatus,
  { label: string; short: string; btnClass: string }
> = {
  not_started: {
    label: 'Не пройдено',
    short: 'Не пройдено',
    btnClass:
      'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400',
  },
  theory: {
    label: 'Теория изучена',
    short: 'Теория',
    btnClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300',
  },
  mastered: {
    label: 'Отработано',
    short: 'Отработано',
    btnClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
};

export function CodifierView({
  topics,
  onSetStatus,
  onAddTopic,
  onRemoveTopic,
  onSendToPlanner,
}: CodifierViewProps) {
  const [subject, setSubject] = useState<ExamSubjectKey>('math');
  const [statusFilter, setStatusFilter] = useState<'all' | CodifierStatus>('all');
  const [levelFilter, setLevelFilter] = useState<'' | 'Б' | 'П' | 'В'>('');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const [newSection, setNewSection] = useState('Дополнительные темы');
  const [newCode, setNewCode] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTaskNums, setNewTaskNums] = useState('');

  const subjectSummaries = useMemo(() => {
    return EXAM_SUBJECTS.map((s) => {
      const list = topics.filter((t) => t.subject === s.key);
      const mastered = list.filter((t) => t.status === 'mastered').length;
      const theory = list.filter((t) => t.status === 'theory').length;
      const total = list.length;
      // Weight theory as 0.5 and mastered as 1.0
      const pct = total ? Math.round(((mastered + theory * 0.5) / total) * 100) : 0;
      return { ...s, mastered, theory, total, pct };
    });
  }, [topics]);

  const currentSummary = subjectSummaries.find((s) => s.key === subject)!;

  const groupedSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = topics.filter((t) => {
      if (t.subject !== subject) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (levelFilter && t.level !== levelFilter) return false;
      if (q) {
        const hay = `${t.code} ${t.section} ${t.title} ${t.egeTaskNums || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const map = new Map<string, CodifierTopic[]>();
    list.forEach((t) => {
      if (!map.has(t.section)) map.set(t.section, []);
      map.get(t.section)!.push(t);
    });
    return Array.from(map.entries()).map(([section, items]) => ({
      section,
      items,
      masteredCount: items.filter((i) => i.status === 'mastered').length,
    }));
  }, [topics, subject, statusFilter, levelFilter, search]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    onAddTopic({
      subject,
      section: newSection.trim() || 'Дополнительные темы',
      code: newCode.trim() || '•',
      title,
      egeTaskNums: newTaskNums.trim() || undefined,
    });
    setNewCode('');
    setNewTitle('');
    setNewTaskNums('');
    setFormOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* 4 Subject Mastery Cards */}
      <section
        data-tour="codifier-board"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {subjectSummaries.map((s) => {
          const active = s.key === subject;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setSubject(s.key)}
              className={`winter-top-block rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-emerald-500 bg-white ring-1 ring-emerald-500 dark:border-emerald-500 dark:bg-slate-900'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  {s.label}
                </span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
              </div>
              <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums">
                <span className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {s.pct}%
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {s.mastered} отраб. · {s.theory} теор. / {s.total}
                </span>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                />
              </div>
            </button>
          );
        })}
      </section>

      {/* Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:px-4 sm:py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 w-full flex-1 items-center gap-2 sm:min-w-[200px]">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Поиск по темам (${currentSummary.label})…`}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden font-mono text-[11px] font-medium text-slate-400 xl:inline">
            ФИПИ ЕГЭ 2027
          </span>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as '' | 'Б' | 'П' | 'В')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Любой уровень</option>
            <option value="Б">Базовый (Б)</option>
            <option value="П">Повышенный (П)</option>
            <option value="В">Высокий (В)</option>
          </select>

          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
            {(
              [
                { id: 'all', label: 'Все' },
                { id: 'not_started', label: 'Не пройдено' },
                { id: 'theory', label: 'Теория' },
                { id: 'mastered', label: 'Отработано' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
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
            onClick={() => setFormOpen((v) => !v)}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Тема</span>
          </button>
        </div>
      </section>

      {/* Add Custom Topic Form */}
      {formOpen && (
        <form
          onSubmit={handleAddSubmit}
          className="space-y-3 rounded-xl border border-emerald-200 bg-white p-4 dark:border-emerald-500/30 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Добавить тему в кодификатор · {currentSummary.label}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
            <input
              type="text"
              value={newSection}
              onChange={(e) => setNewSection(e.target.value)}
              placeholder="Раздел"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Код (4.3)"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Название темы"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={newTaskNums}
              onChange={(e) => setNewTaskNums(e.target.value)}
              placeholder="Задания (№18)"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              Добавить тему
            </button>
          </div>
        </form>
      )}

      {/* Sections & Topics */}
      {groupedSections.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Темы не найдены
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Сбрось фильтр или добавь свою тему.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedSections.map((group) => (
            <section
              key={group.section}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3.5 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-950/50">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  {group.section}
                </h3>
                <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  отработано {group.masteredCount} из {group.items.length}
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {group.items.map((t) => (
                  <div
                    key={t.id}
                    className="group flex flex-col gap-3 px-3.5 py-3 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-400">
                          {t.code}
                        </span>
                        <span
                          className={`text-sm font-medium ${
                            t.status === 'mastered'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {t.title}
                        </span>
                        {t.egeTaskNums && (
                          <span className="font-mono text-xs font-medium text-indigo-600 dark:text-indigo-400">
                            {t.egeTaskNums}
                          </span>
                        )}
                        {t.level && (
                          <span
                            title={
                              t.level === 'Б'
                                ? 'Базовый уровень'
                                : t.level === 'П'
                                  ? 'Повышенный уровень'
                                  : 'Высокий уровень'
                            }
                            className={`font-mono text-[11px] font-bold ${
                              t.level === 'В'
                                ? 'text-rose-600 dark:text-rose-400'
                                : t.level === 'П'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {t.level}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {/* 3-State Mastery Switcher */}
                      <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                        {(['not_started', 'theory', 'mastered'] as CodifierStatus[]).map((st) => {
                          const active = t.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => onSetStatus(t.id, st)}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                active
                                  ? st === 'mastered'
                                    ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                                    : st === 'theory'
                                      ? 'bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950'
                                      : 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                              }`}
                            >
                              {st === 'mastered' && active && <Check className="h-3 w-3" />}
                              <span>{STATUS_META[st].short}</span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onSendToPlanner(
                            `${t.title}${t.egeTaskNums ? ` (${t.egeTaskNums})` : ''}`,
                            t.subject
                          )
                        }
                        title="Запланировать тему в планер на сегодня"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <CalendarPlus className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>В планер</span>
                      </button>

                      {t.custom && (
                        <button
                          type="button"
                          onClick={() => onRemoveTopic(t.id)}
                          title="Удалить тему"
                          className="rounded-md p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
