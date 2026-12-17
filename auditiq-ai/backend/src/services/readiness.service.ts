import {
  Control,
  Evidence,
  Finding,
  Organization,
  RemediationTask,
  Requirement,
} from '../models';

export interface ReadinessResult {
  overallScore: number;
  disclaimer: string;
  weights: {
    controlEffectiveness: number;
    evidenceAvailability: number;
    openFindings: number;
    overdueRemediation: number;
    testingFreshness: number;
    frameworkCoverage: number;
  };
  categories: Array<{
    key: string;
    label: string;
    score: number;
    weight: number;
    weightedContribution: number;
    details: string;
  }>;
  criticalGaps: Array<{
    area: string;
    severity: 'Critical' | 'High' | 'Medium';
    description: string;
    recordRef: string;
  }>;
  recommendedActions: string[];
  methodology: string;
  calculatedAt: string;
}

export async function computeReadinessForOrg(organizationId: string): Promise<ReadinessResult> {
  const [org, controls, evidenceDocs, findings, tasks, requirements] = await Promise.all([
    Organization.findById(organizationId),
    Control.find({ organizationId }),
    Evidence.find({ organizationId }),
    Finding.find({ organizationId }),
    RemediationTask.find({ organizationId }),
    Requirement.find({ organizationId }),
  ]);

  const weights = org?.readinessWeights || {
    controlEffectiveness: 25,
    evidenceAvailability: 20,
    openFindings: 15,
    overdueRemediation: 15,
    testingFreshness: 15,
    frameworkCoverage: 10,
  };

  const now = new Date();

  // 1. Control Effectiveness (0-100)
  const totalControls = controls.length || 1;
  const controlEffectivenessRaw =
    controls.length > 0
      ? controls.reduce((acc, c) => {
          if (c.status === 'Effective') return acc + 100;
          if (c.status === 'Partially Effective') return acc + 65;
          if (c.status === 'Pending Review') return acc + 45;
          if (c.status === 'Ineffective') return acc + 10;
          return acc + 0;
        }, 0) / totalControls
      : 0;
  const controlEffectivenessScore = Math.round(controlEffectivenessRaw);

  // 2. Evidence Availability (0-100)
  const validEvidenceControlIds = new Set<string>();
  evidenceDocs.forEach((ev) => {
    const isExpired = ev.expirationDate && new Date(ev.expirationDate) < now;
    if (ev.validationStatus !== 'Rejected' && ev.validationStatus !== 'Expired' && !isExpired) {
      ev.controlIds.forEach((cid) => validEvidenceControlIds.add(String(cid)));
    }
  });
  const controlsWithEvidence = controls.filter((c) => validEvidenceControlIds.has(String(c._id))).length;
  const evidenceAvailabilityScore =
    controls.length > 0 ? Math.round((controlsWithEvidence / controls.length) * 100) : 0;

  // 3. Open Findings penalty (100 minus severity-weighted open penalty)
  const openFindingsList = findings.filter((f) => f.remediationStatus !== 'Resolved');
  const findingPenalty = openFindingsList.reduce((acc, f) => {
    if (f.severity === 'Critical') return acc + 15;
    if (f.severity === 'High') return acc + 8;
    if (f.severity === 'Medium') return acc + 4;
    return acc + 2;
  }, 0);
  const openFindingsScore = Math.max(0, Math.min(100, 100 - findingPenalty));

  // 4. Overdue Remediation (0-100)
  const openTasks = tasks.filter((t) => t.status !== 'Resolved');
  const overdueTasks = openTasks.filter(
    (t) => t.status === 'Overdue' || new Date(t.dueDate) < now
  );
  const overdueRemediationScore =
    tasks.length === 0
      ? 100
      : Math.max(0, Math.round(100 - (overdueTasks.length / Math.max(1, tasks.length)) * 100));

  // 5. Testing Freshness (0-100)
  const freshControls = controls.filter((c) => {
    if (!c.lastTestedDate) return false;
    if (c.nextTestingDate && new Date(c.nextTestingDate) < now) return false;
    return true;
  }).length;
  const testingFreshnessScore =
    controls.length > 0 ? Math.round((freshControls / controls.length) * 100) : 0;

  // 6. Framework Coverage (0-100)
  const mappedReqs = requirements.filter((r) => r.mappedControlIds.length > 0).length;
  const frameworkCoverageScore =
    requirements.length > 0 ? Math.round((mappedReqs / requirements.length) * 100) : 0;

  const totalWeight =
    weights.controlEffectiveness +
    weights.evidenceAvailability +
    weights.openFindings +
    weights.overdueRemediation +
    weights.testingFreshness +
    weights.frameworkCoverage || 100;

  const categories = [
    {
      key: 'controlEffectiveness',
      label: 'Control Effectiveness',
      score: controlEffectivenessScore,
      weight: weights.controlEffectiveness,
      weightedContribution: Number(
        ((controlEffectivenessScore * weights.controlEffectiveness) / totalWeight).toFixed(1)
      ),
      details: `${controls.filter((c) => c.status === 'Effective').length}/${controls.length} controls rated Effective.`,
    },
    {
      key: 'evidenceAvailability',
      label: 'Evidence Availability',
      score: evidenceAvailabilityScore,
      weight: weights.evidenceAvailability,
      weightedContribution: Number(
        ((evidenceAvailabilityScore * weights.evidenceAvailability) / totalWeight).toFixed(1)
      ),
      details: `${controlsWithEvidence}/${controls.length} controls backed by non-expired evidence.`,
    },
    {
      key: 'openFindings',
      label: 'Open Findings Posture',
      score: openFindingsScore,
      weight: weights.openFindings,
      weightedContribution: Number(
        ((openFindingsScore * weights.openFindings) / totalWeight).toFixed(1)
      ),
      details: `${openFindingsList.length} unresolved findings (${openFindingsList.filter((f) => f.severity === 'Critical').length} Critical).`,
    },
    {
      key: 'overdueRemediation',
      label: 'Remediation Timeliness',
      score: overdueRemediationScore,
      weight: weights.overdueRemediation,
      weightedContribution: Number(
        ((overdueRemediationScore * weights.overdueRemediation) / totalWeight).toFixed(1)
      ),
      details: `${overdueTasks.length} overdue tasks out of ${tasks.length} total remediation tasks.`,
    },
    {
      key: 'testingFreshness',
      label: 'Testing Freshness',
      score: testingFreshnessScore,
      weight: weights.testingFreshness,
      weightedContribution: Number(
        ((testingFreshnessScore * weights.testingFreshness) / totalWeight).toFixed(1)
      ),
      details: `${freshControls}/${controls.length} controls tested within schedule.`,
    },
    {
      key: 'frameworkCoverage',
      label: 'Framework Coverage',
      score: frameworkCoverageScore,
      weight: weights.frameworkCoverage,
      weightedContribution: Number(
        ((frameworkCoverageScore * weights.frameworkCoverage) / totalWeight).toFixed(1)
      ),
      details: `${mappedReqs}/${requirements.length} framework requirements mapped to controls.`,
    },
  ];

  const overallScore = Math.round(
    categories.reduce((acc, c) => acc + c.weightedContribution, 0)
  );

  const criticalGaps: ReadinessResult['criticalGaps'] = [];
  controls
    .filter((c) => c.status === 'Ineffective')
    .slice(0, 5)
    .forEach((c) => {
      criticalGaps.push({
        area: 'Control Effectiveness',
        severity: 'Critical',
        description: `Control ${c.controlCode} (${c.name}) is rated Ineffective.`,
        recordRef: c.controlCode,
      });
    });

  openFindingsList
    .filter((f) => f.severity === 'Critical' || f.isRecurring)
    .slice(0, 5)
    .forEach((f) => {
      criticalGaps.push({
        area: f.isRecurring ? 'Recurring Finding' : 'Critical Finding',
        severity: f.severity === 'Critical' ? 'Critical' : 'High',
        description: `${f.findingCode}: ${f.title}`,
        recordRef: f.findingCode,
      });
    });

  overdueTasks.slice(0, 4).forEach((t) => {
    criticalGaps.push({
      area: 'Overdue Remediation',
      severity: 'High',
      description: `Remediation task ${t.taskCode} (${t.title}) passed target date.`,
      recordRef: t.taskCode,
    });
  });

  const recommendedActions: string[] = [];
  if (controls.some((c) => c.status === 'Ineffective')) {
    recommendedActions.push('Execute remediation validation and re-test ineffective controls.');
  }
  if (controlsWithEvidence < controls.length) {
    recommendedActions.push(
      `Collect and validate supporting evidence for ${controls.length - controlsWithEvidence} uncovered controls.`
    );
  }
  if (overdueTasks.length > 0) {
    recommendedActions.push(
      `Escalate ${overdueTasks.length} overdue remediation task(s) to respective control owners.`
    );
  }
  if (freshControls < controls.length) {
    recommendedActions.push(
      `Schedule control testing for ${controls.length - freshControls} controls due or overdue for testing.`
    );
  }

  return {
    overallScore,
    disclaimer:
      'Internal management readiness indicator calculated from AUDITIQ AI database records. This score is not an official regulatory certification or external audit attestation.',
    weights,
    categories,
    criticalGaps,
    recommendedActions,
    methodology:
      'Weighted composite of 6 real-time database indicators: Control Effectiveness (Effective=100, Partially=65, Pending=45, Ineffective=10), Evidence Availability (% controls with non-expired, non-rejected evidence), Open Findings Posture (100 minus severity penalties: Critical=-15, High=-8, Medium=-4, Low=-2), Remediation Timeliness (100 minus overdue task ratio), Testing Freshness (% controls tested and not past nextTestingDate), and Framework Coverage (% requirements mapped to active controls).',
    calculatedAt: now.toISOString(),
  };
}
