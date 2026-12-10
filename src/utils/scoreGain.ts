import {
  EXAM_SCHEMA,
  EXAM_SUBJECTS,
  EXAM_TASK_SPECS,
  primaryToSecondary,
  recommendedTaskMinutes,
  weightsTotal,
} from '../constants/planner';
import type { ExamsData, ExamSubjectKey, MistakeItem } from '../types/planner';

export type EaseTier = 'easy' | 'medium' | 'hard';

export interface ScoreGainOpportunity {
  id: string;
  subject: ExamSubjectKey;
  subjectLabel: string;
  subjectShort: string;
  subjectColor: string;
  taskNum: number;
  title: string;
  level: 'Б' | 'П' | 'В';
  easeTier: EaseTier;
  easeLabel: string;
  recommendedMinutes: number;
  maxTaskPoints: number;
  recoverablePrimary: number;
  secondaryGain: number;
  currentSecondary: number;
  projectedSecondary: number;
  missCount: number;
  totalAttempts: number;
  activeMistakesCount: number;
  dataSource: 'mocks' | 'mistakes' | 'estimate';
  reason: string;
  easeScore: number;
}

export interface SubjectGainSummary {
  subject: ExamSubjectKey;
  subjectLabel: string;
  subjectShort: string;
  subjectColor: string;
  currentSecondary: number;
  currentPrimary: number;
  maxPrimary: number;
  hasDetailedMocks: boolean;
  topQuickGain: number;
  topTasksLabel: string;
}

export function secondaryToApproxPrimary(subject: ExamSubjectKey, secondary: number): number {
  const schema = EXAM_SCHEMA[subject];
  if (!schema) return 0;
  const clamped = Math.max(0, Math.min(100, Math.round(secondary)));
  if (clamped === 0) return 0;
  let bestPrimary = 0;
  for (const [prim, sec] of schema.primaryToSecondary) {
    if (sec <= clamped) {
      bestPrimary = prim;
    } else {
      break;
    }
  }
  return bestPrimary;
}

export function analyzeScoreGains(params: {
  subjects: ExamSubjectKey[];
  activeScores: Record<ExamSubjectKey, number>;
  exams: ExamsData;
  mistakes: MistakeItem[];
  scoreSource: 'latest' | 'best' | 'custom';
}): {
  opportunities: ScoreGainOpportunity[];
  subjectSummaries: SubjectGainSummary[];
} {
  const { subjects, activeScores, exams, mistakes, scoreSource } = params;
  const uniqueSubjects = Array.from(new Set(subjects));

  const opportunities: ScoreGainOpportunity[] = [];
  const subjectSummaries: SubjectGainSummary[] = [];

  for (const sub of uniqueSubjects) {
    const meta = EXAM_SUBJECTS.find((s) => s.key === sub);
    const schema = EXAM_SCHEMA[sub];
    const specs = EXAM_TASK_SPECS[sub];
    if (!meta || !schema || !specs) continue;

    const maxPrimary = weightsTotal(sub);
    const completed = (exams[sub]?.attempts || [])
      .filter((a) => !a.planned)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    const detailedAttempts = completed.filter(
      (a) => Array.isArray(a.taskScores) && a.taskScores.length === schema.taskWeights.length
    );

    const curSecondary = Math.max(0, Math.min(100, Math.round(activeScores[sub] ?? 0)));
    let curPrimary = secondaryToApproxPrimary(sub, curSecondary);

    if (scoreSource !== 'custom' && completed.length > 0) {
      const refAttempt =
        scoreSource === 'latest'
          ? completed[completed.length - 1]
          : completed.reduce((best, cur) => (cur.secondary > best.secondary ? cur : best), completed[0]);
      if (refAttempt && typeof refAttempt.primary === 'number') {
        curPrimary = Math.min(maxPrimary, Math.max(0, refAttempt.primary));
      }
    }

    const activeMistakes = mistakes.filter((m) => !m.mastered && m.subject === sub);
    const mistakesByTask = new Map<number, number>();
    for (const m of activeMistakes) {
      const parsed = m.taskNum ? parseInt(m.taskNum.replace(/[^\d]/g, ''), 10) : NaN;
      if (!isNaN(parsed) && parsed >= 1 && parsed <= schema.taskWeights.length) {
        mistakesByTask.set(parsed, (mistakesByTask.get(parsed) || 0) + 1);
      }
    }

    const subjectOpps: ScoreGainOpportunity[] = [];

    if (curSecondary < 100 && curPrimary < maxPrimary) {
      schema.taskWeights.forEach((maxPts, idx) => {
        const taskNum = idx + 1;
        const spec = specs[idx];
        if (!spec) return;

        const linkedMistakesCount = mistakesByTask.get(taskNum) || 0;
        let missCount = 0;
        let avgLostPrimary = 0;

        if (detailedAttempts.length > 0) {
          let earnedSum = 0;
          for (const a of detailedAttempts) {
            const v = a.taskScores[idx] ?? 0;
            earnedSum += v;
            if (v < maxPts) missCount++;
          }
          avgLostPrimary = Math.max(0, maxPts - earnedSum / detailedAttempts.length);
        }

        let recoverablePrimary = 0;
        let dataSource: 'mocks' | 'mistakes' | 'estimate' = 'estimate';

        if (detailedAttempts.length > 0) {
          if (avgLostPrimary < 0.15 && linkedMistakesCount === 0) return;
          recoverablePrimary = Math.min(
            maxPts,
            Math.max(1, Math.round(avgLostPrimary > 0 ? avgLostPrimary : 1))
          );
          // For essay (№27 Russian, 22 primary), estimate a realistic partial step if almost everything lost
          if (maxPts >= 10 && recoverablePrimary > 4) {
            recoverablePrimary = Math.min(4, recoverablePrimary);
          }
          dataSource = missCount > 0 ? 'mocks' : 'mistakes';
        } else if (linkedMistakesCount > 0) {
          recoverablePrimary = Math.min(maxPts, maxPts >= 10 ? 3 : maxPts);
          dataSource = 'mistakes';
        } else {
          // Heuristic baseline when user has no detailed mocks or mistakes for this subject
          if (spec.level === 'В') return;
          if (curSecondary >= 85 && spec.level === 'Б' && maxPts === 1) {
            // At high scores, 1-pt basic tasks are usually already solved; still allow multi-pt or П
          }
          recoverablePrimary = Math.min(maxPts, maxPts >= 10 ? 3 : spec.level === 'Б' ? maxPts : 2);
          dataSource = 'estimate';
        }

        const nextPrimary = Math.min(maxPrimary, curPrimary + recoverablePrimary);
        const baselineSecondary = primaryToSecondary(sub, curPrimary);
        const projectedSecondary = primaryToSecondary(sub, nextPrimary);
        const secondaryGain = projectedSecondary - baselineSecondary;
        if (secondaryGain <= 0) return;

        const recMin = recommendedTaskMinutes(sub, idx);
        const levelWeight = spec.level === 'Б' ? 3.2 : spec.level === 'П' ? 1.8 : 0.85;
        const provenBoost =
          (missCount > 0 ? 1.6 : dataSource === 'mistakes' ? 1.4 : 0.7) *
          (linkedMistakesCount > 0 ? 1.25 : 1.0);
        const easeScore =
          (secondaryGain * levelWeight * provenBoost) / Math.sqrt(Math.max(3, recMin));

        const easeTier: EaseTier =
          spec.level === 'Б' && recMin <= 10
            ? 'easy'
            : spec.level === 'В'
              ? 'hard'
              : 'medium';
        const easeLabel =
          easeTier === 'easy'
            ? 'Быстрый прирост'
            : easeTier === 'medium'
              ? 'Средняя сложность'
              : 'Сложная часть';

        const reasons: string[] = [];
        if (missCount > 0) {
          reasons.push(`ошибки в ${missCount}/${detailedAttempts.length} пробн.`);
        }
        if (linkedMistakesCount > 0) {
          reasons.push(`в журнале ошибок: ${linkedMistakesCount}`);
        }
        if (reasons.length === 0) {
          reasons.push(
            detailedAttempts.length === 0
              ? 'оценка по шкале ФИПИ'
              : 'потенциал добора'
          );
        }

        subjectOpps.push({
          id: `gain_${sub}_${taskNum}`,
          subject: sub,
          subjectLabel: meta.label,
          subjectShort: meta.short,
          subjectColor: meta.color,
          taskNum,
          title: spec.title,
          level: spec.level,
          easeTier,
          easeLabel,
          recommendedMinutes: recMin,
          maxTaskPoints: maxPts,
          recoverablePrimary,
          secondaryGain,
          currentSecondary: curSecondary,
          projectedSecondary,
          missCount,
          totalAttempts: detailedAttempts.length,
          activeMistakesCount: linkedMistakesCount,
          dataSource,
          reason: reasons.join(' · '),
          easeScore,
        });
      });
    }

    subjectOpps.sort(
      (a, b) =>
        b.easeScore - a.easeScore ||
        b.secondaryGain - a.secondaryGain ||
        a.taskNum - b.taskNum
    );

    // If heuristic estimates only, keep top 4 per subject so one subject doesn't flood the list
    const keptForSubject =
      detailedAttempts.length > 0 ? subjectOpps : subjectOpps.slice(0, 4);

    opportunities.push(...keptForSubject);

    const topThree = keptForSubject.slice(0, 3);
    const topPrimarySum = topThree.reduce((s, o) => s + o.recoverablePrimary, 0);
    const topQuickGain = Math.max(
      0,
      primaryToSecondary(sub, Math.min(maxPrimary, curPrimary + topPrimarySum)) - curSecondary
    );

    subjectSummaries.push({
      subject: sub,
      subjectLabel: meta.label,
      subjectShort: meta.short,
      subjectColor: meta.color,
      currentSecondary: curSecondary,
      currentPrimary: curPrimary,
      maxPrimary,
      hasDetailedMocks: detailedAttempts.length > 0,
      topQuickGain,
      topTasksLabel:
        topThree.length > 0
          ? topThree.map((o) => `№${o.taskNum}`).join(', ')
          : curSecondary >= 100
            ? 'максимум'
            : 'нет потерь',
    });
  }

  opportunities.sort(
    (a, b) =>
      b.easeScore - a.easeScore ||
      b.secondaryGain - a.secondaryGain ||
      a.taskNum - b.taskNum
  );

  return { opportunities, subjectSummaries };
}
