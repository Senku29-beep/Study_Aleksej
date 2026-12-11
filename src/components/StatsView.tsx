import { PRIORITIES, SUBJECTS } from '../constants/planner';
import type { Lesson, UserProfile } from '../types/planner';
import { addDays, calcLongestStreak, calcStreak, todayISO } from '../utils/helpers';

interface StatsViewProps {
  lessons: Lesson[];
  profile: UserProfile;
}

export function StatsView({ lessons, profile }: StatsViewProps) {
  const t = todayISO();
  const total = lessons.length;
  const doneItems = lessons.filter((l) => l.status === 'done');
  const doneCount = doneItems.length;
  const totalMinutes = doneItems.reduce((s, l) => s + (Number(l.duration) || 0), 0);
  const totalHours = (totalMinutes / 60).toFixed(1);
  const currentStreak = calcStreak(lessons);
  const longestStreak = calcLongestStreak(lessons);
  const activeDays = new Set(doneItems.filter((l) => l.completedAt).map((l) => l.completedAt!.slice(0, 10)));
  const avgPerDay = activeDays.size ? (doneCount / activeDays.size).toFixed(1) : '0';

  const daysRu = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const weekBars = Array.from({ length: 7 }, (_, idx) => {
    const iso = addDays(t, -(6 - idx));
    const count = doneItems.filter((l) => l.completedAt && l.completedAt.slice(0, 10) === iso).length;
    return {
      iso,
      count,
      day: daysRu[new Date(iso + 'T00:00:00').getDay()],
      isToday: iso === t,
    };
  });
  const maxWeekBar = Math.max(1, ...weekBars.map((w) => w.count));

  let thisWeek = 0;
  let lastWeek = 0;
  let thisWeekMin = 0;
  let lastWeekMin = 0;
  for (let i = 0; i < 7; i++) {
    const curIso = addDays(t, -i);
    const prevIso = addDays(t, -i - 7);
    const curDone = doneItems.filter((l) => l.completedAt && l.completedAt.slice(0, 10) === curIso);
    const prevDone = doneItems.filter((l) => l.completedAt && l.completedAt.slice(0, 10) === prevIso);
    thisWeek += curDone.length;
    lastWeek += prevDone.length;
    thisWeekMin += curDone.reduce((s, l) => s + (Number(l.duration) || 0), 0);
    lastWeekMin += prevDone.reduce((s, l) => s + (Number(l.duration) || 0), 0);
  }

  const formatDelta = (cur: number, prev: number) => {
    if (prev === 0 && cur === 0) return { cls: 'text-slate-500', text: 'без изменений' };
    if (prev === 0) return { cls: 'text-emerald-600 dark:text-emerald-400', text: 'новое' };
    const pct = Math.round(((cur - prev) / prev) * 100);
    if (pct > 0) return { cls: 'text-emerald-600 dark:text-emerald-400', text: `+${pct}% к прошлой` };
    if (pct < 0) return { cls: 'text-rose-600 dark:text-rose-400', text: `${pct}% к прошлой` };
    return { cls: 'text-slate-500', text: '0% к прошлой' };
  };

  const dLessons = formatDelta(thisWeek, lastWeek);
  const dMinutes = formatDelta(thisWeekMin, lastWeekMin);

  const subjectRows = SUBJECTS.map((s) => {
    const all = lessons.filter((l) => l.subjects.includes(s.key));
    const doneSub = all.filter((l) => l.status === 'done');
    const minutes = doneSub.reduce((sum, l) => sum + (Number(l.duration) || 0), 0);
    const pct = all.length ? Math.round((doneSub.length / all.length) * 100) : 0;
    return { s, total: all.length, done: doneSub.length, minutes, pct };
  }).filter((r) => r.total > 0);

  const totalSubjMinutes = subjectRows.reduce((sum, r) => sum + r.minutes, 0);
  const avgFocusSession = profile.focusSessions
    ? Math.round(profile.focusMinutes / profile.focusSessions)
    : 0;

  const focusSubjectRows = SUBJECTS.filter((s) => (profile.focusBySubject?.[s.key] || 0) > 0).map((s) => ({
    s,
    minutes: profile.focusBySubject?.[s.key] || 0,
  }));
  const totalFocusSubjMinutes = focusSubjectRows.reduce((sum, r) => sum + r.minutes, 0) || 1;

  return (
    <div className="space-y-6">
      {/* 6-Card Overview */}
      <section
        data-tour="stats-board"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
      >
        {[
          { label: 'Всего уроков', val: total, sub: `${doneCount} завершено` },
          { label: 'Часов учёбы', val: totalHours, sub: `${totalMinutes} минут` },
          { label: 'Текущая серия', val: currentStreak, sub: 'дней подряд' },
          { label: 'Лучшая серия', val: longestStreak, sub: 'дней подряд' },
          { label: 'Среднее в день', val: avgPerDay, sub: 'уроков' },
          { label: 'Фокус', val: profile.focusMinutes, sub: `${profile.focusSessions} сессий` },
        ].map((card) => (
          <div
            key={card.label}
            className="winter-top-block rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{card.label}</div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
              {card.val}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
              {card.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Weekly Chart + Week-over-Week */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Активность за последние 7 дней
          </h3>
          <div className="mt-5 flex h-44 items-end gap-2 sm:gap-3">
            {weekBars.map((w) => {
              const heightPct = w.count > 0 ? Math.max(10, Math.round((w.count / maxWeekBar) * 100)) : 4;
              return (
                <div key={w.iso} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {w.count > 0 ? w.count : ''}
                  </span>
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t-md transition-all ${
                        w.count > 0
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-xs ${
                      w.isToday
                        ? 'font-bold text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {w.day}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Динамика недели
          </h3>
          <div className="mt-4 space-y-4">
            <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Уроков за 7 дней</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {thisWeek}
                </span>
                <span className={`font-mono text-xs font-semibold tabular-nums ${dLessons.cls}`}>
                  {dLessons.text}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">прошлая неделя: {lastWeek}</div>
            </div>

            <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Минут за 7 дней</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {thisWeekMin}
                </span>
                <span className={`font-mono text-xs font-semibold tabular-nums ${dMinutes.cls}`}>
                  {dMinutes.text}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">прошлая неделя: {lastWeekMin}м</div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Средняя фокус-сессия</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {avgFocusSession} мин
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {profile.focusSessions} всего
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Subject Breakdown Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-3.5 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Прогресс по предметам
          </h3>
        </div>
        {subjectRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Пока нет уроков с выбранными предметами.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-3.5 py-3 sm:px-5">Предмет</th>
                  <th className="px-2.5 py-3 text-right sm:px-4">Всего</th>
                  <th className="px-2.5 py-3 text-right sm:px-4">Готово</th>
                  <th className="px-2.5 py-3 text-right sm:px-4">Время</th>
                  <th className="px-3.5 py-3 sm:px-5">Выполнение</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {subjectRows.map((r) => (
                  <tr key={r.s.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-3.5 py-3 font-medium text-slate-900 sm:px-5 dark:text-slate-100">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: r.s.color }}
                        />
                        {r.s.label}
                      </span>
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono tabular-nums text-slate-600 sm:px-4 dark:text-slate-300">
                      {r.total}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-600 sm:px-4 dark:text-emerald-400">
                      {r.done}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono tabular-nums text-slate-600 sm:px-4 dark:text-slate-300">
                      {r.minutes}м
                    </td>
                    <td className="px-3.5 py-3 sm:px-5">
                      <div className="flex items-center gap-2 sm:gap-3">
                        <div className="h-1.5 min-w-[48px] flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${r.pct}%`, backgroundColor: r.s.color }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-500">
                          {r.pct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Time Distribution + Priorities + Focus by Subject */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Распределение времени по предметам
          </h3>
          <div className="mt-4 space-y-3">
            {subjectRows.length === 0 || totalSubjMinutes === 0 ? (
              <p className="text-sm text-slate-400">Нет завершённых уроков с указанной длительностью.</p>
            ) : (
              subjectRows.map((r) => {
                const pct = Math.round((r.minutes / totalSubjMinutes) * 100);
                return (
                  <div key={r.s.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{r.s.label}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {r.minutes}м ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: r.s.color }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Приоритеты задач
          </h3>
          <div className="mt-4 space-y-3">
            {PRIORITIES.map((pr) => {
              const count = lessons.filter((l) => (l.priority || 'medium') === pr.key).length;
              const pct = total ? Math.round((count / total) * 100) : 0;
              return (
                <div key={pr.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{pr.label}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: pr.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {focusSubjectRows.length > 0 && (
            <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
              <h4 className="mb-3 font-display text-xs font-bold text-slate-700 dark:text-slate-300">
                Фокус-таймер по предметам
              </h4>
              <div className="space-y-2">
                {focusSubjectRows.map((r) => {
                  const pct = Math.round((r.minutes / totalFocusSubjMinutes) * 100);
                  return (
                    <div key={r.s.key} className="flex items-center gap-3 text-xs">
                      <span className="w-24 truncate font-medium text-slate-600 dark:text-slate-300">
                        {r.s.short}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: r.s.color }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono tabular-nums text-slate-500">
                        {r.minutes}м
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
