import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/planner';

interface TourOverlayProps {
  open: boolean;
  onClose: () => void;
  onEnsurePlanner: () => void;
  onSelectTab?: (tab: NavTab) => void;
  onOpenSettings?: () => void;
}

interface TourStep {
  id: string;
  stage: 'Планер и день' | 'Календарь и память' | 'ЕГЭ и поступление';
  tab?: NavTab;
  selector?: string;
  title: string;
  description: string;
  tips: string[];
  shortcut?: string;
  actionLabel?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    stage: 'Планер и день',
    tab: 'planner',
    title: 'Как устроен ваш планер ЕГЭ 2027',
    description:
      'Это единая система подготовки по четырём предметам (Русский язык, Профильная математика, Физика и Информатика). Все разделы связаны между собой: ошибки из пробников автоматически попадают в умный подбор расписания и в оценку «где проще добрать баллы».',
    tips: [
      'Планируйте задачи на ближайшие дни на главном экране «Планер».',
      'Внесите школу и репетиторов в единый «Календарь», чтобы система видела свободные окна по часам.',
      'Регулярно заносите пробники — приложение само подскажет, на каких номерах №1–27 проще поднять баллы.',
    ],
    shortcut: 'Клавиши ← и → листают шаги, Esc закрывает путеводитель',
  },
  {
    id: 'hero',
    stage: 'Планер и день',
    tab: 'planner',
    selector: '[data-tour="hero"]',
    title: 'Сводка дня и обратный отсчёт до экзаменов',
    description:
      'Верхний блок показывает, сколько уроков уже выполнено сегодня, вашу серию дней без пропусков и точный отсчёт до каждого ЕГЭ 2027. Дневную цель (например, 3 урока в день) можно изменить прямо здесь.',
    tips: [
      'Нажмите на счётчик цели справа, чтобы увеличить или уменьшить план на день.',
      'Сводка автоматически обновляет серию дней (streak), когда вы закрываете хотя бы один урок.',
    ],
  },
  {
    id: 'stats',
    stage: 'Планер и день',
    tab: 'planner',
    selector: '[data-tour="stats"]',
    title: 'Показатели, просрочка и мини-календарь',
    description:
      'Здесь отображаются счётчики активных дел, плана на сегодня, просроченных уроков и выполненных задач. Если накопилась просрочка, её можно в один клик перенести на завтра или равномерно распределить по неделе.',
    tips: [
      'Нажмите на дату в мини-календаре справа, чтобы отфильтровать дела только за этот день.',
      'Кнопка фильтра по предмету в левой панели оставит в планере задачи только по одному экзамену.',
    ],
  },
  {
    id: 'quick-add',
    stage: 'Планер и день',
    tab: 'planner',
    selector: '[data-tour="quick-add"]',
    title: 'Быстрое добавление уроков',
    description:
      'Самый быстрый способ записать задание: введите название и нажмите Enter — урок сразу добавится на сегодня (или на выбранную дату). Для детальной настройки с предметом, временем, подзадачами и ссылкой откройте полную форму.',
    tips: [
      'Для быстрой записи используйте строку «Быстро добавить урок…» и клавишу Enter.',
      'Для выбора времени, длительности, приоритета и файлов нажмите «+ Урок» вверху или клавишу N.',
    ],
    shortcut: 'Горячая клавиша N — открыть форму нового урока из любого раздела',
  },
  {
    id: 'lessons',
    stage: 'Планер и день',
    tab: 'planner',
    selector: '[data-tour="lessons"]',
    title: 'Карточки уроков: подзадачи, фокус и повторение',
    description:
      'В планере показаны дела на ближайшие 3 дня, чтобы не перегружать экран. Каждую карточку можно развернуть, отметить подзадачи, прикрепить заметку или запустить встроенный Pomodoro-таймер фокуса прямо с привязкой к этому уроку.',
    tips: [
      'Нажмите на название урока, чтобы открыть карточку с заметками и чеклистом подзадач.',
      'Кнопка повторения запланирует возврат к теме через интервал, чтобы формулы не забылись.',
    ],
  },
  {
    id: 'calendar-grid',
    stage: 'Календарь и память',
    tab: 'calendar',
    selector: '[data-tour="calendar-board"]',
    title: 'Единый Календарь со школой, окнами и сеткой часов',
    description:
      'Вся неделя, день и месяц собраны на полной суточной сетке 00:00–23:59. Регулярные занятия (школа, репетиторы) и уроки из плана отображаются в точное время, а свободные окна 08:00–22:30 подсвечиваются прямо на сетке.',
    tips: [
      'Кликните или протяните мышкой по часовой сетке, чтобы сразу создать урок на нужное время и длительность.',
      'Потяните за нижний край дела, чтобы изменить его длительность, или перетащите карточку на другой день и час.',
    ],
  },
  {
    id: 'calendar-smart',
    stage: 'Календарь и память',
    tab: 'calendar',
    selector: '[data-tour="calendar-smart"]',
    title: 'Умный подбор окон с равномерным распределением',
    description:
      'Система анализирует, в каких номерах №1–27 у вас больше всего потерь в пробниках и активных ошибок, и подбирает тренировки в реальные свободные окна. Режим «Равномерно» распределяет занятия по разным дням недели, а «Плотнее» ставит их в ближайшие окна.',
    tips: [
      'Раскройте панель подбора и выберите предмет, чтобы подобрать окна только под один экзамен.',
      'Кнопка «Расставить все» одним кликом добавит тренировки и в «Планер», и на часовую сетку «Календаря».',
    ],
  },
  {
    id: 'review',
    stage: 'Календарь и память',
    tab: 'review',
    selector: '[data-tour="review-board"]',
    title: 'Повторение и журнал ошибок',
    description:
      'Сюда стоит записывать каждую ловушку, формулу или номер задания, в котором ошиблись на практике. Система использует интервальное повторение (1 → 3 → 7 → 14 → 30 дней) и напоминает, когда пора снова прорешать проблемный тип задач.',
    tips: [
      'Укажите номер задания (например, 18) и короткую подсказку для самопроверки.',
      'После уверенного повторения нажимайте «Повторено» — интервал автоматически увеличится.',
    ],
  },
  {
    id: 'materials',
    stage: 'Календарь и память',
    tab: 'materials',
    selector: '[data-tour="materials-drive"]',
    title: 'Материалы, шпаргалки и Google Диск',
    description:
      'Храните конспекты, PDF, фото шпаргалок и ссылки по папкам предметов. Если указать ссылки на открытые папки Google Диска (или подключить скрипт синхронизации), материалы из папок Диска будут подтягиваться и обновляться автоматически.',
    tips: [
      'Нажмите «Google Диск», чтобы добавить ссылки на новые папки или подключить мгновенное обновление.',
      'Кнопка «Обновить» проверяет новые файлы на Диске вручную, плюс автопроверка срабатывает при входе в раздел.',
    ],
  },
  {
    id: 'flashcards',
    stage: 'Календарь и память',
    tab: 'flashcards',
    selector: '[data-tour="flashcards-board"]',
    title: 'Флеш-карточки для заучивания',
    description:
      'Удобный тренажёр для ударений (№4), паронимов (№5), физических формул и базовых алгоритмов. Переворачивайте карточку, оценивайте, насколько легко вспомнили ответ, и система покажет сложные карточки чаще.',
    tips: [
      'Во вкладке «Тренировка» показываются карточки, которым сегодня подошёл срок повтора.',
      'Во вкладке «Все карточки» удобно пополнять колоду новыми формулами и исключениями.',
    ],
  },
  {
    id: 'exams',
    stage: 'ЕГЭ и поступление',
    tab: 'exams',
    selector: '[data-tour="exams-header"]',
    title: 'Пробники ЕГЭ: Таймер-экзамен и матрица №1–27',
    description:
      'Записывайте результаты пробников (общим баллом или подробно по каждому заданию №1–27) — график сразу покажет динамику и перевод первичных баллов во вторичные по шкале ФИПИ. А кнопка «Таймер-экзамен» запускает реальный регламент экзамена с хронометражем по каждому номеру.',
    tips: [
      'Внутри «Таймер-экзамена» нажмите «Экран экзамена», чтобы развернуть таймер на весь экран без отвлечений.',
      'Во вкладке «Ошибки» ниже видно, какие номера стабильно забирают баллы — их можно в один клик отправить в план.',
    ],
  },
  {
    id: 'codifier',
    stage: 'ЕГЭ и поступление',
    tab: 'codifier',
    selector: '[data-tour="codifier-board"]',
    title: 'Кодификатор ФИПИ 2027',
    description:
      'Полный список проверяемых тем по всем четырём предметам. Отмечайте статус каждой темы («Не начато», «В процессе», «Выучено»), чтобы видеть реальную картину готовности и отправлять пробелы в расписание.',
    tips: [
      'Кликайте по карточкам предметов сверху для мгновенного переключения списка тем.',
      'Любую тему можно сразу добавить в Планер в виде отдельного урока.',
    ],
  },
  {
    id: 'universities',
    stage: 'ЕГЭ и поступление',
    tab: 'universities',
    selector: '[data-tour="universities-gain"]',
    title: 'Вузы и оценка «Где проще добрать баллы»',
    description:
      'Добавьте целевые университеты и баллы за индивидуальные достижения (0–10). Блок «Где проще добрать баллы» пересчитывает ваши ошибки в реальные вторичные баллы по шкале ФИПИ и ранжирует задания от самых быстрых и лёгких к сложным.',
    tips: [
      'Нажмите «Где добрать?» на карточке нужного вуза — список сразу сфокусируется на его 3 предметах.',
      'Кнопка «В план» поставит отработку выбранного номера прямо в свободное окно на неделе.',
    ],
  },
  {
    id: 'tools-stats',
    stage: 'ЕГЭ и поступление',
    tab: 'stats',
    selector: '[data-tour="topbar-tools"]',
    title: 'Таймер фокуса, Google Таблицы, Excel и поиск ⌘K',
    description:
      'В верхней панели всегда под рукой таймер фокуса (с полноэкранным режимом), обновление из Google Таблиц, звуки, зимняя тема и быстрый поиск по всему приложению. А в «Настройках» доступен экспорт красивой Excel-книги и понятный CSV-шаблон.',
    tips: [
      'Нажмите ⌘K (или Ctrl + K), чтобы мгновенно открыть любой раздел, найти урок или включить фокус.',
      'В разделе «Статистика» (открыт сейчас) собрана аналитика часов учёбы и выполненных уроков.',
    ],
    shortcut: '⌘K / Ctrl + K — палитра команд · Настройки внизу левой панели',
    actionLabel: 'Открыть настройки и экспорт',
  },
];

const STAGES: TourStep['stage'][] = [
  'Планер и день',
  'Календарь и память',
  'ЕГЭ и поступление',
];

export function TourOverlay({
  open,
  onClose,
  onEnsurePlanner,
  onSelectTab,
  onOpenSettings,
}: TourOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    setTocOpen(false);
    onEnsurePlanner();
  }, [open, onEnsurePlanner]);

  // Switch tab to step.tab & measure spotlight rect cleanly
  useEffect(() => {
    if (!open) return;
    const step = TOUR_STEPS[stepIdx];
    if (step?.tab && onSelectTab) {
      onSelectTab(step.tab);
    }

    const updateRect = () => {
      if (!step?.selector) {
        setTargetRect(null);
        return;
      }
      const el = document.querySelector(step.selector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      setTargetRect(el.getBoundingClientRect());
    };

    const scrollAndMeasure = () => {
      if (step?.selector) {
        const el = document.querySelector(step.selector);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      updateRect();
      window.setTimeout(updateRect, 240);
    };

    const timer = window.setTimeout(scrollAndMeasure, 130);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [open, stepIdx, onSelectTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIdx((i) => (i + 1 < TOUR_STEPS.length ? i + 1 : i));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const step = TOUR_STEPS[stepIdx];
  const isLast = stepIdx === TOUR_STEPS.length - 1;
  const progressPct = Math.round(((stepIdx + 1) / TOUR_STEPS.length) * 100);

  // Compute safe popover position that never covers small spotlight or goes offscreen
  const popoverStyle: CSSProperties = {};
  let placementMode: 'positioned' | 'corner' | 'center' = 'center';

  if (targetRect && typeof window !== 'undefined') {
    const padding = 16;
    const cardWidth = Math.min(440, window.innerWidth - padding * 2);
    const estHeight = tocOpen ? 460 : 360;
    const targetCoversMost = targetRect.height > window.innerHeight * 0.56;

    if (targetCoversMost) {
      placementMode = 'corner';
    } else {
      const belowTop = targetRect.bottom + 14;
      const aboveTop = targetRect.top - estHeight - 14;
      const clampedLeft = Math.min(
        Math.max(padding, targetRect.left),
        window.innerWidth - cardWidth - padding
      );

      if (belowTop + estHeight < window.innerHeight - padding) {
        placementMode = 'positioned';
        popoverStyle.top = belowTop;
        popoverStyle.left = clampedLeft;
      } else if (aboveTop > padding) {
        placementMode = 'positioned';
        popoverStyle.top = aboveTop;
        popoverStyle.left = clampedLeft;
      } else {
        placementMode = 'corner';
      }
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[110]" role="dialog" aria-modal="true" aria-label="Путеводитель по приложению">
      {/* Spotlight Cutout or Dim Backdrop */}
      {targetRect ? (
        <div
          className="pointer-events-none fixed rounded-xl ring-2 ring-emerald-500 transition-all duration-200"
          style={{
            top: Math.max(4, targetRect.top - 6),
            left: Math.max(4, targetRect.left - 6),
            width: Math.min(window.innerWidth - 8, targetRect.width + 12),
            height: Math.min(window.innerHeight - 8, targetRect.height + 12),
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.66)',
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-slate-950/70" onClick={onClose} />
      )}

      {/* Click outside to close */}
      {targetRect && <div className="fixed inset-0" onClick={onClose} />}

      {/* Guide Card */}
      <div
        style={placementMode === 'positioned' ? popoverStyle : undefined}
        className={`z-10 flex max-h-[calc(100vh-2rem)] w-[440px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 ${
          placementMode === 'center'
            ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
            : placementMode === 'corner'
              ? 'fixed right-4 bottom-4 sm:right-6 sm:bottom-6'
              : 'fixed'
        }`}
      >
        {/* Top Progress Hairline */}
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-emerald-600 transition-[width] duration-300 dark:bg-emerald-400"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <BookOpen className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="font-semibold text-slate-700 dark:text-slate-200">{step.stage}</span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {stepIdx + 1} / {TOUR_STEPS.length}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTocOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                tocOpen
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <List className="h-3 w-3" />
              <span>Оглавление</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть путеводитель"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content or Table of Contents */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tocOpen ? (
            <div className="space-y-4">
              {STAGES.map((stageName) => {
                const stageSteps = TOUR_STEPS.map((s, idx) => ({ ...s, idx })).filter(
                  (s) => s.stage === stageName
                );
                return (
                  <div key={stageName} className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {stageName}
                    </div>
                    <div className="space-y-1">
                      {stageSteps.map((item) => {
                        const isCurrent = item.idx === stepIdx;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setStepIdx(item.idx);
                              setTocOpen(false);
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isCurrent
                                ? 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                              {item.idx + 1}.
                            </span>
                            <span className="min-w-0 flex-1 truncate">{item.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {step.description}
                </p>
              </div>

              {step.tips.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    <Sparkles className="h-3 w-3" />
                    <span>Что попробовать</span>
                  </div>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {step.tips.map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {step.shortcut && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {step.shortcut}
                </div>
              )}

              {step.actionLabel && onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>{step.actionLabel}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
          <div className="flex items-center gap-1">
            {TOUR_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setStepIdx(idx);
                  setTocOpen(false);
                }}
                aria-label={`Перейти к шагу ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIdx
                    ? 'w-4 bg-emerald-600 dark:bg-emerald-400'
                    : 'w-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStepIdx((i) => Math.max(0, i - 1));
                  setTocOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Назад</span>
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                Готово
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
                  setTocOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <span>Далее</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
