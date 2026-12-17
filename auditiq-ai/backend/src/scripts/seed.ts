import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/database';
import {
  ActivityLog,
  AgentRun,
  AIRecommendation,
  Audit,
  AuditProcedure,
  AuditWorkpaper,
  Control,
  ControlTest,
  Evidence,
  Finding,
  Framework,
  Notification,
  Organization,
  Policy,
  RegulatoryUpdate,
  RemediationTask,
  Requirement,
  Risk,
  RiskAssessment,
  Role,
  User,
  computeRiskLevel,
} from '../models';
import {
  AUDIT_STATUSES,
  CONTROL_STATUSES,
  FINDING_SEVERITIES,
  REMEDIATION_STATUSES,
  RISK_CATEGORIES,
  ROLE_PERMISSION_MATRIX,
  USER_ROLES,
} from '../types/enums';

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export async function seedVertexDemoData() {
  const mongoose = await import('mongoose');
  await mongoose.default.connection.db?.dropDatabase();

  const org = await Organization.create({
    name: 'Vertex Technologies Pvt. Ltd.',
    slug: 'vertex-technologies-demo',
    industry: 'Enterprise Cloud SaaS & FinTech Infrastructure (Fictional Demo Org)',
    headquarters: 'Bengaluru, India',
    timezone: 'Asia/Kolkata',
    isDemoOrganization: true,
    regulatorySources: [
      {
        name: 'ISO/IEC 27001 Standards Catalog',
        url: 'https://www.iso.org/standard/27001',
        jurisdiction: 'International',
        enabled: true,
      },
      {
        name: 'NIST Cybersecurity Framework Portal',
        url: 'https://www.nist.gov/cyberframework',
        jurisdiction: 'United States',
        enabled: true,
      },
      {
        name: 'EUR-Lex GDPR Official Portal',
        url: 'https://eur-lex.europa.eu',
        jurisdiction: 'European Union',
        enabled: true,
      },
    ],
  });

  // Roles
  const roleMap = new Map<string, any>();
  for (const rName of USER_ROLES) {
    const r = await Role.create({
      organizationId: org._id,
      name: rName,
      description: `${rName} role for Vertex Technologies Pvt. Ltd.`,
      permissions: ROLE_PERMISSION_MATRIX[rName],
      isSystemRole: true,
    });
    roleMap.set(rName, r);
  }

  // 6 Demo Users covering all roles (clearly marked fictional demo accounts)
  const passwordHash = await bcrypt.hash('AuditIQ@2026!', 10);
  const userSeeds = [
    {
      name: 'Aarav Mehta',
      email: 'admin@vertextech.demo',
      role: 'Super Admin' as const,
      department: 'Information Security & Governance',
      jobTitle: 'VP of Security & GRC (Demo)',
    },
    {
      name: 'Priya Nair',
      email: 'cae@vertextech.demo',
      role: 'Chief Audit Executive' as const,
      department: 'Internal Audit',
      jobTitle: 'Chief Audit Executive (Demo)',
    },
    {
      name: 'Rohan Kapoor',
      email: 'manager@vertextech.demo',
      role: 'Audit Manager' as const,
      department: 'Internal Audit',
      jobTitle: 'Senior Audit Manager (Demo)',
    },
    {
      name: 'Elena Vance',
      email: 'auditor@vertextech.demo',
      role: 'Auditor' as const,
      department: 'Internal Audit',
      jobTitle: 'Lead IT Auditor (Demo)',
    },
    {
      name: 'Siddharth Rao',
      email: 'compliance@vertextech.demo',
      role: 'Compliance Manager' as const,
      department: 'Regulatory Compliance',
      jobTitle: 'Compliance Manager (Demo)',
    },
    {
      name: 'Kavya Sharma',
      email: 'owner@vertextech.demo',
      role: 'Control Owner' as const,
      department: 'Cloud Infrastructure & IAM',
      jobTitle: 'Principal Cloud Engineer (Demo)',
    },
  ];

  const users = [];
  for (const u of userSeeds) {
    const created = await User.create({
      organizationId: org._id,
      name: u.name,
      email: u.email,
      passwordHash,
      role: u.role,
      roleId: roleMap.get(u.role)._id,
      department: u.department,
      jobTitle: u.jobTitle,
      status: 'Active',
      emailVerified: true,
      onboardingStatus: 'Completed',
      authProviders: ['local'],
    });
    users.push(created);
  }
  const [adminUser, caeUser, auditMgr, auditorUser, compMgr, controlOwner] = users;
  org.createdBy = adminUser._id;
  await org.save();

  // 5 Compliance Frameworks (clearly labeled Demo Seed Fictionalized)
  const fwDefs = [
    {
      code: 'ISO-27001',
      name: 'ISO/IEC 27001:2022 (Demo Baseline)',
      version: '2022 (Demo)',
      authority: 'ISO / IEC',
      description:
        'Fictionalized demo control mapping baseline modeled after ISO/IEC 27001 Information Security Management System domains.',
      complianceStatus: 'Partially Compliant' as const,
    },
    {
      code: 'SOC-2',
      name: 'SOC 2 Type II Trust Services (Demo Baseline)',
      version: '2017/2022 (Demo)',
      authority: 'AICPA',
      description:
        'Fictionalized demo requirements covering Security, Availability, and Confidentiality trust principles.',
      complianceStatus: 'Partially Compliant' as const,
    },
    {
      code: 'GDPR',
      name: 'EU GDPR Privacy Governance (Demo Baseline)',
      version: '2016/679 (Demo)',
      authority: 'European Union',
      description:
        'Fictionalized demo privacy obligations covering data subject rights, breach notification, and DPIAs.',
      complianceStatus: 'Compliant' as const,
    },
    {
      code: 'NIST-CSF',
      name: 'NIST Cybersecurity Framework 2.0 (Demo Baseline)',
      version: '2.0 (Demo)',
      authority: 'NIST',
      description:
        'Fictionalized demo requirements across Govern, Identify, Protect, Detect, Respond, and Recover.',
      complianceStatus: 'Partially Compliant' as const,
    },
    {
      code: 'PCI-DSS',
      name: 'PCI DSS Payment Security (Demo Baseline)',
      version: '4.0 (Demo)',
      authority: 'PCI SSC',
      description:
        'Fictionalized demo cardholder data environment security requirements.',
      complianceStatus: 'Under Assessment' as const,
    },
  ];

  const frameworks = [];
  for (const fw of fwDefs) {
    const doc = await Framework.create({
      organizationId: org._id,
      ...fw,
      sourceType: 'Demo Seed (Fictionalized)',
      isVerifiedContent: false,
      totalRequirementsCount: 5,
      lastAssessmentDate: daysAgo(15),
      isDemoData: true,
      createdBy: compMgr._id,
    });
    frameworks.push(doc);
  }

  // 30 Controls
  const controlCategories = [
    'Identity & Access Management',
    'Change Management',
    'Vulnerability & Patch Management',
    'Data Protection & Encryption',
    'Logging & Monitoring',
    'Vendor & Third-Party Risk',
    'Business Continuity & DR',
    'Privacy & Data Governance',
  ];

  const controlNames = [
    'Privileged Access Quarterly Review',
    'Multi-Factor Authentication (MFA) Enforcement',
    'Production Change Approval Workflow',
    'Critical Vulnerability SLA Patching',
    'Database Encryption at Rest (AES-256)',
    'TLS 1.3 In-Transit Encryption Enforcement',
    'Centralized SIEM Log Retention (365 Days)',
    'Employee Offboarding Access Revocation',
    'Third-Party Vendor Security Assessment',
    'Disaster Recovery Annual Failover Test',
    'Cloud IAM Least-Privilege Policy Audit',
    'CI/CD Pipeline Static Code Analysis',
    'Automated Backup Integrity Verification',
    'Endpoint Detection & Response (EDR) Coverage',
    'Role-Based Access Control (RBAC) Matrix Review',
    'Incident Response Tabletop Exercise',
    'Data Classification & DLP Policy Enforcement',
    'API Gateway Rate Limiting & WAF Rules',
    'Database Privileged Query Monitoring',
    'Security Awareness & Phishing Training',
    'Container Image Vulnerability Scanning',
    'Secrets & KMS Key Rotation (90 Days)',
    'Data Subject Access Request (DSAR) SLA',
    'Breach Notification 72-Hour Playbook',
    'Network Segmentation & Firewall Rule Review',
    'Cardholder Environment MFA & Jump Host',
    'Subprocessor Contract & DPA Tracking',
    'Production Secret Scanning in Git',
    'Configuration Drift Detection (IaC)',
    'Executive Risk Committee Quarterly Review',
  ];

  const controls = [];
  for (let i = 0; i < 30; i++) {
    const code = `CTRL-${String(i + 1).padStart(3, '0')}`;
    const cat = controlCategories[i % controlCategories.length];
    let status: (typeof CONTROL_STATUSES)[number] = 'Effective';
    let effectivenessScore = 92;
    let lastTested = daysAgo(20 + (i % 45));
    let nextTesting = daysFromNow(45 - (i % 30));

    // Deliberate realistic gaps & overdue controls
    if (i === 0 || i === 1 || i === 7) {
      status = 'Ineffective';
      effectivenessScore = 30;
    } else if (i === 3 || i === 8 || i === 11 || i === 24) {
      status = 'Partially Effective';
      effectivenessScore = 64;
    } else if (i === 27 || i === 28) {
      status = 'Not Tested';
      effectivenessScore = 0;
      lastTested = undefined as any;
      nextTesting = daysAgo(10);
    } else if (i === 21 || i === 25) {
      nextTesting = daysAgo(7); // overdue testing
    }

    const fwSubset = [frameworks[i % frameworks.length]._id];
    if (i % 2 === 0) fwSubset.push(frameworks[(i + 1) % frameworks.length]._id);

    const ctrl = await Control.create({
      organizationId: org._id,
      controlCode: code,
      name: controlNames[i],
      description: `Enterprise control ${code} governing ${controlNames[i].toLowerCase()} across Vertex Technologies production and corporate systems (Demo Data).`,
      objective: `Ensure consistent enforcement and verifiable evidence for ${controlNames[i].toLowerCase()}.`,
      category: cat,
      relatedFrameworks: fwSubset,
      ownerId: i % 3 === 0 ? controlOwner._id : compMgr._id,
      testingFrequency: i % 4 === 0 ? 'Monthly' : i % 3 === 0 ? 'Annual' : 'Quarterly',
      lastTestedDate: lastTested,
      nextTestingDate: nextTesting,
      testingMethodology: 'Automated configuration inspection + 25-sample population walkthrough.',
      evidenceRequirements: [
        'System configuration export or screenshot',
        'Approval ticket trail / automated log extract',
      ],
      status,
      effectivenessScore,
      isDemoData: true,
      createdBy: compMgr._id,
    });
    controls.push(ctrl);
  }

  // Framework Requirements (5 per framework = 25 requirements)
  const reqStatuses: Array<'Met' | 'Partially Met' | 'Gap Identified' | 'Not Assessed'> = [
    'Met',
    'Met',
    'Partially Met',
    'Gap Identified',
    'Met',
  ];
  for (let fi = 0; fi < frameworks.length; fi++) {
    const fw = frameworks[fi];
    for (let ri = 0; ri < 5; ri++) {
      const c1 = controls[(fi * 5 + ri) % controls.length];
      const c2 = controls[(fi * 5 + ri + 1) % controls.length];
      await Requirement.create({
        organizationId: org._id,
        frameworkId: fw._id,
        requirementCode: `${fw.code}-REQ-${ri + 1}`,
        domain: controlCategories[(fi + ri) % controlCategories.length],
        title: `${fw.code} Demo Requirement ${ri + 1}: ${c1.name}`,
        description: `Fictionalized demo requirement for ${fw.name} verifying ${c1.name.toLowerCase()}.`,
        mappedControlIds: [c1._id, c2._id],
        assessmentStatus: reqStatuses[(fi + ri) % reqStatuses.length],
        gapNotes:
          reqStatuses[(fi + ri) % reqStatuses.length] === 'Gap Identified'
            ? 'Requires remediation of ineffective control exceptions.'
            : undefined,
        isDemoData: true,
        createdBy: compMgr._id,
      });
    }
  }

  // 8 Audits
  const auditDefs = [
    {
      code: 'AUD-2025-001',
      title: 'FY2025 Q4 ISO 27001 Surveillance Audit (Historical)',
      type: 'External' as const,
      status: 'Completed' as const,
      start: daysAgo(210),
      end: daysAgo(165),
      progress: 100,
      fws: [frameworks[0]._id],
    },
    {
      code: 'AUD-2026-001',
      title: 'FY2026 Q1 SOC 2 Type II Readiness Audit (Historical)',
      type: 'Internal' as const,
      status: 'Completed' as const,
      start: daysAgo(150),
      end: daysAgo(105),
      progress: 100,
      fws: [frameworks[1]._id],
    },
    {
      code: 'AUD-2026-002',
      title: 'GDPR Data Privacy & Subprocessor Audit',
      type: 'Internal' as const,
      status: 'Completed' as const,
      start: daysAgo(95),
      end: daysAgo(55),
      progress: 100,
      fws: [frameworks[2]._id],
    },
    {
      code: 'AUD-2026-003',
      title: 'FY2026 Annual ISO 27001 Recertification Audit',
      type: 'External' as const,
      status: 'In Progress' as const,
      start: daysAgo(25),
      end: daysFromNow(20),
      progress: 65,
      fws: [frameworks[0]._id, frameworks[3]._id],
    },
    {
      code: 'AUD-2026-004',
      title: 'Cloud IAM & Privileged Access Deep-Dive',
      type: 'Internal' as const,
      status: 'In Progress' as const,
      start: daysAgo(18),
      end: daysFromNow(12),
      progress: 55,
      fws: [frameworks[0]._id, frameworks[1]._id],
    },
    {
      code: 'AUD-2026-005',
      title: 'PCI DSS v4.0 Cardholder Environment Assessment',
      type: 'Regulatory' as const,
      status: 'Under Review' as const,
      start: daysAgo(40),
      end: daysFromNow(5),
      progress: 90,
      fws: [frameworks[4]._id],
    },
    {
      code: 'AUD-2026-006',
      title: 'Third-Party SaaS Vendor Security Audit',
      type: 'Vendor' as const,
      status: 'Planned' as const,
      start: daysFromNow(10),
      end: daysFromNow(45),
      progress: 15,
      fws: [frameworks[1]._id, frameworks[2]._id],
    },
    {
      code: 'AUD-2026-007',
      title: 'NIST CSF 2.0 Enterprise Resilience Review',
      type: 'Internal' as const,
      status: 'Draft' as const,
      start: daysFromNow(25),
      end: daysFromNow(70),
      progress: 5,
      fws: [frameworks[3]._id],
    },
  ];

  const audits = [];
  for (const ad of auditDefs) {
    const doc = await Audit.create({
      organizationId: org._id,
      auditCode: ad.code,
      title: ad.title,
      auditType: ad.type,
      objectives: `Evaluate control design and operating effectiveness for ${ad.title} (Demo Data).`,
      scope: 'Production AWS/GCP workloads, corporate SSO (Okta), GitHub Enterprise, and customer data pipelines.',
      frameworks: ad.fws,
      auditManagerId: auditMgr._id,
      assignedAuditors: [auditorUser._id],
      status: ad.status,
      startDate: ad.start,
      targetEndDate: ad.end,
      completedDate: ad.status === 'Completed' ? ad.end : undefined,
      progressPercent: ad.progress,
      timeline: [
        {
          event: 'Audit Initiated',
          details: `${ad.code} scoped and assigned to ${auditMgr.name}.`,
          actorId: auditMgr._id,
          actorName: auditMgr.name,
          timestamp: ad.start,
        },
      ],
      isDemoData: true,
      createdBy: auditMgr._id,
    });
    audits.push(doc);
  }

  // Procedures & Workpapers on active audits
  await AuditProcedure.create({
    organizationId: org._id,
    auditId: audits[3]._id,
    controlId: controls[0]._id,
    procedureCode: 'PROC-001',
    title: 'Sample Q4 Privileged Access Review Tickets',
    description: 'Inspect quarterly IAM review sign-offs for AWS root/admin and Kubernetes cluster roles.',
    testingSteps: [
      'Pull full privileged role roster from IAM',
      'Compare against approved quarterly review tickets',
      'Verify orphaned or stale admin accounts are revoked within 24 hours',
    ],
    assignedAuditorId: auditorUser._id,
    status: 'In Progress',
    dueDate: daysFromNow(7),
    createdBy: auditMgr._id,
  });

  await AuditWorkpaper.create({
    organizationId: org._id,
    auditId: audits[3]._id,
    controlId: controls[0]._id,
    workpaperCode: 'WP-001',
    title: 'AWS & Okta Privileged Access Sampling Workpaper',
    summary:
      'Sampled 25 privileged accounts; 3 contractor admin tokens remained active past contract end date, mirroring historical issue from AUD-2025-001.',
    testingConclusion: 'Ineffective',
    preparedBy: auditorUser._id,
    status: 'Submitted',
    submittedAt: daysAgo(2),
    createdBy: auditorUser._id,
  });

  // Historical & current ControlTests (for compliance trend chart & control memory)
  const testMonths = [170, 140, 110, 80, 50, 15];
  for (let mIdx = 0; mIdx < testMonths.length; mIdx++) {
    for (let cIdx = 0; cIdx < 6; cIdx++) {
      const ctrl = controls[(mIdx * 4 + cIdx) % controls.length];
      const result: (typeof CONTROL_STATUSES)[number] =
        ctrl.status === 'Ineffective'
          ? 'Ineffective'
          : ctrl.status === 'Partially Effective'
            ? 'Partially Effective'
            : 'Effective';
      await ControlTest.create({
        organizationId: org._id,
        controlId: ctrl._id,
        auditId: audits[mIdx % 5]._id,
        testerId: auditorUser._id,
        testedAt: daysAgo(testMonths[mIdx]),
        testingPeriod: `Cycle-${mIdx + 1}`,
        methodologyUsed: 'Automated telemetry check + 20-item sample walkthrough',
        sampleSize: 20,
        exceptionsFound: result === 'Effective' ? 0 : result === 'Partially Effective' ? 2 : 4,
        result,
        notes: `Control ${ctrl.controlCode} tested with status ${result}.`,
        isDemoData: true,
        createdBy: auditorUser._id,
      });
    }
  }

  // 15 Risks across all 7 categories
  const riskSeeds = [
    ['Unrevoked Privileged Cloud Access', 'Cybersecurity Risk', 5, 5, 4, 5, 0],
    ['Incomplete MFA Coverage on Legacy Admin Portals', 'Cybersecurity Risk', 4, 5, 4, 4, 1],
    ['Unpatched Critical CVEs Beyond 14-Day SLA', 'Operational Risk', 4, 4, 3, 4, 3],
    ['Third-Party SaaS Subprocessor Breach Exposure', 'Third-Party Risk', 4, 5, 3, 4, 8],
    ['GDPR Cross-Border Transfer Documentation Gap', 'Data Privacy Risk', 3, 5, 2, 4, 22],
    ['Production Change Deployed Without Peer Approval', 'Operational Risk', 3, 4, 3, 3, 2],
    ['Insufficient SIEM Log Retention for Forensics', 'Regulatory Risk', 3, 4, 2, 3, 6],
    ['Delayed Employee Offboarding Account Deprovisioning', 'Cybersecurity Risk', 4, 4, 4, 4, 7],
    ['SOX Financial Reporting Access Segregation Gap', 'Financial Risk', 3, 5, 2, 4, 14],
    ['PCI DSS Cardholder Jump Host Session Recording Gap', 'Regulatory Risk', 3, 4, 3, 4, 25],
    ['AI Model Governance & Unverified Output Reliance', 'Strategic Risk', 3, 4, 2, 3, 29],
    ['Cloud Storage Bucket Misconfiguration / Drift', 'Data Privacy Risk', 3, 5, 2, 4, 28],
    ['KMS Encryption Key Rotation Overdue', 'Cybersecurity Risk', 3, 3, 2, 3, 21],
    ['Disaster Recovery RTO Exceeding Customer SLA', 'Operational Risk', 2, 5, 2, 4, 9],
    ['Vendor Contract Missing Security Breach SLA Clause', 'Third-Party Risk', 3, 3, 2, 3, 26],
  ] as const;

  const risks = [];
  for (let i = 0; i < riskSeeds.length; i++) {
    const [title, cat, l, imp, rl, ri, ctrlIdx] = riskSeeds[i];
    const inh = l * imp;
    const res = rl * ri;
    const r = await Risk.create({
      organizationId: org._id,
      riskCode: `RSK-${String(i + 1).padStart(3, '0')}`,
      title,
      category: cat,
      description: `Enterprise risk scenario at Vertex Technologies: ${title} (Demo Data).`,
      ownerId: i % 2 === 0 ? controlOwner._id : compMgr._id,
      likelihood: l,
      impact: imp,
      inherentScore: inh,
      residualLikelihood: rl,
      residualImpact: ri,
      residualScore: res,
      riskLevel: computeRiskLevel(res),
      mitigationStrategy: `Enforce ${controls[ctrlIdx].controlCode} (${controls[ctrlIdx].name}) with continuous automated monitoring.`,
      relatedControls: [controls[ctrlIdx]._id],
      status: res >= 16 ? 'Identified' : 'Mitigating',
      lastReviewedAt: daysAgo(12),
      isDemoData: true,
      createdBy: compMgr._id,
    });
    risks.push(r);

    await RiskAssessment.create({
      organizationId: org._id,
      riskId: r._id,
      assessedBy: compMgr._id,
      inherentLikelihood: l,
      inherentImpact: imp,
      inherentScore: inh,
      residualLikelihood: rl,
      residualImpact: ri,
      residualScore: res,
      rationale: 'Baseline enterprise risk assessment aligned to Q4 audit cycle.',
      createdBy: compMgr._id,
    });
  }

  // 25 Evidence Documents
  const evidenceDocs = [];
  for (let i = 0; i < 25; i++) {
    const ctrl = controls[i % 24]; // leave last 6 controls with missing evidence for realistic dashboard metric!
    const isHist = i < 3;
    const isExpired = i === 18 || i === 19;
    const isPending = i >= 20;
    const ev = await Evidence.create({
      organizationId: org._id,
      evidenceCode: `EVD-${String(i + 1).padStart(3, '0')}`,
      title: isHist
        ? `Historical Audit Report — ${audits[i % 2].auditCode}`
        : `${ctrl.controlCode} Evidence Artifact #${i + 1}`,
      description: isHist
        ? 'Historical external/internal audit report ingested for Persistent Audit Memory.'
        : `Supporting operational evidence for ${ctrl.name} (Demo Record).`,
      fileName: `demo-evidence-${i + 1}.pdf`,
      originalName: isHist
        ? `${audits[i % 2].auditCode}_Final_Report.pdf`
        : `${ctrl.controlCode}_Evidence_2026.pdf`,
      mimeType: 'application/pdf',
      fileSizeBytes: 142000 + i * 3400,
      storagePath: `./uploads/demo-placeholder-${i + 1}.pdf`,
      checksumSha256: `demo-sha256-${String(i + 1).padStart(4, '0')}`,
      auditId: audits[i % audits.length]._id,
      controlIds: [ctrl._id],
      uploadedBy: i % 2 === 0 ? controlOwner._id : auditorUser._id,
      version: 1,
      extractedText: `Demo extracted text for ${ctrl.controlCode} (${ctrl.name}). Verified testing sample and control execution log.`,
      extractedMetadata: {
        detectedControlRefs: [ctrl.controlCode],
        detectedDates: ['2026-01-15', '2026-06-30'],
        ocrUsed: false,
      },
      aiEvaluation: {
        relevant: true,
        sufficient: !isExpired,
        confidence: 0.87,
        summary: `Matches control ${ctrl.controlCode} requirements.`,
        missingElements: isExpired ? ['Evidence validity window expired'] : [],
        evaluatedAt: daysAgo(5),
        mode: 'demo_deterministic',
        note: 'Advisory AI evaluation only; human validation required.',
      },
      validationStatus: isExpired
        ? 'Expired'
        : isPending
          ? 'AI Evaluated - Pending Human Approval'
          : 'Approved',
      validatedBy: isPending ? undefined : auditMgr._id,
      validatedAt: isPending ? undefined : daysAgo(4),
      collectionDate: daysAgo(isExpired ? 400 : 14),
      expirationDate: isExpired ? daysAgo(20) : daysFromNow(180),
      isHistoricalAuditReport: isHist,
      isDemoData: true,
      createdBy: auditorUser._id,
    });
    evidenceDocs.push(ev);
  }

  // 20 Findings (with deliberate historical + recurring failure chain on CTRL-001 & CTRL-002!)
  const histFinding1 = await Finding.create({
    organizationId: org._id,
    findingCode: 'FND-001',
    title: 'Stale Privileged IAM Accounts Not Revoked in Q4 Review (Historical)',
    description:
      'During FY2025 Q4 ISO 27001 Surveillance Audit (AUD-2025-001), 4 contractor accounts retained AWS AdministratorAccess beyond contract expiration.',
    severity: 'High',
    rootCause: 'Manual spreadsheet-based quarterly access review lacked automated HR offboarding sync.',
    businessImpact: 'Unauthorized privileged access to production cloud workloads.',
    auditId: audits[0]._id,
    riskId: risks[0]._id,
    controlId: controls[0]._id,
    supportingEvidenceIds: [evidenceDocs[0]._id],
    assignedOwnerId: controlOwner._id,
    correctiveAction: 'Revoked stale accounts and added HR termination webhook check.',
    targetCompletionDate: daysAgo(150),
    remediationStatus: 'Resolved',
    isRecurring: false,
    approvalStatus: 'Closed',
    approvedBy: auditMgr._id,
    approvedAt: daysAgo(170),
    closedBy: auditMgr._id,
    closedAt: daysAgo(148),
    sourceDocumentRef: 'EVD-001 (AUD-2025-001_Final_Report.pdf)',
    isDemoData: true,
    createdBy: auditorUser._id,
  });

  const histFinding2 = await Finding.create({
    organizationId: org._id,
    findingCode: 'FND-002',
    title: 'Break-Glass Legacy Admin Accounts Bypassing MFA (Historical)',
    description:
      'SOC 2 Type II Readiness Audit (AUD-2026-001) identified 2 legacy staging portal accounts without hardware MFA.',
    severity: 'Critical',
    rootCause: 'Exception list lacked expiration enforcement in Okta policy.',
    businessImpact: 'Credential stuffing / account takeover risk on administrative endpoints.',
    auditId: audits[1]._id,
    riskId: risks[1]._id,
    controlId: controls[1]._id,
    supportingEvidenceIds: [evidenceDocs[1]._id],
    assignedOwnerId: controlOwner._id,
    correctiveAction: 'Enforced Okta FIDO2 MFA policy and retired legacy credentials.',
    targetCompletionDate: daysAgo(90),
    remediationStatus: 'Resolved',
    isRecurring: false,
    approvalStatus: 'Closed',
    approvedBy: auditMgr._id,
    approvedAt: daysAgo(110),
    closedBy: auditMgr._id,
    closedAt: daysAgo(88),
    sourceDocumentRef: 'EVD-002 (AUD-2026-001_Final_Report.pdf)',
    isDemoData: true,
    createdBy: auditorUser._id,
  });

  const findings = [histFinding1, histFinding2];

  // Current recurring finding referencing histFinding1
  const recurringFnd1 = await Finding.create({
    organizationId: org._id,
    findingCode: 'FND-003',
    title: 'Recurring: Orphaned Contractor Admin Roles Found in Cloud IAM',
    description:
      'Current FY2026 ISO 27001 Recertification Audit (AUD-2026-003) detected 3 contractor accounts retaining elevated IAM permissions past contract end, matching the exact failure pattern from FND-001.',
    severity: 'Critical',
    rootCause: 'HR contractor offboarding feed did not cover external vendor IAM federation group.',
    businessImpact: 'Repeated noncompliance with ISO 27001 A.5.18 & heightened breach risk.',
    auditId: audits[3]._id,
    riskId: risks[0]._id,
    controlId: controls[0]._id,
    supportingEvidenceIds: [evidenceDocs[0]._id, evidenceDocs[3]._id],
    assignedOwnerId: controlOwner._id,
    correctiveAction:
      'Automate SCIM deprovisioning for contractor federation groups and enforce 30-day access TTL.',
    targetCompletionDate: daysFromNow(14),
    remediationStatus: 'Open',
    isRecurring: true,
    relatedHistoricalFindingIds: [histFinding1._id],
    recurrenceAnalysis: {
      explanation:
        'Audit Memory detected that CTRL-001 failed in AUD-2025-001 (FND-001, marked Resolved). Current workpaper WP-001 shows the same root cause resurfaced for contractor IAM federation.',
      similarityScore: 0.92,
      citedRecords: ['FND-001', 'AUD-2025-001', 'CTRL-001', 'WP-001'],
      analyzedAt: daysAgo(1),
    },
    approvalStatus: 'Approved',
    approvedBy: auditMgr._id,
    approvedAt: daysAgo(1),
    isDemoData: true,
    createdBy: auditorUser._id,
  });
  findings.push(recurringFnd1);

  const recurringFnd2 = await Finding.create({
    organizationId: org._id,
    findingCode: 'FND-004',
    title: 'Recurring: Service Admin Accounts Missing Phishing-Resistant MFA',
    description:
      'Cloud IAM Deep-Dive (AUD-2026-004) uncovered 2 newly provisioned ops console accounts exempted from MFA enforcement, repeating FND-002.',
    severity: 'Critical',
    rootCause: 'Terraform IAM bootstrap module created console passwords without MFA policy attachment.',
    businessImpact: 'Critical violation of SOC 2 CC6.1 and ISO 27001 access controls.',
    auditId: audits[4]._id,
    riskId: risks[1]._id,
    controlId: controls[1]._id,
    supportingEvidenceIds: [evidenceDocs[1]._id, evidenceDocs[4]._id],
    assignedOwnerId: controlOwner._id,
    correctiveAction: 'Update Terraform IAM module with mandatory MFA deny SCP.',
    targetCompletionDate: daysFromNow(10),
    remediationStatus: 'In Progress',
    isRecurring: true,
    relatedHistoricalFindingIds: [histFinding2._id],
    recurrenceAnalysis: {
      explanation:
        'Audit Memory correlated current MFA exception with historical finding FND-002 from AUD-2026-001.',
      similarityScore: 0.88,
      citedRecords: ['FND-002', 'AUD-2026-001', 'CTRL-002'],
      analyzedAt: daysAgo(2),
    },
    approvalStatus: 'Approved',
    approvedBy: auditMgr._id,
    approvedAt: daysAgo(2),
    isDemoData: true,
    createdBy: auditorUser._id,
  });
  findings.push(recurringFnd2);

  const findingTitles = [
    'Critical CVE Patching SLA Missed on Production API Nodes',
    'Third-Party Vendor SOC 2 Report Expired Over 90 Days',
    'CI/CD Pipeline SAST Gate Bypassed via Hotfix Flag',
    'Employee Offboarding Ticket Delayed Beyond 24 Hours',
    'Network Segmentation Rule Allows Broad Staging-to-Prod Port',
    'PCI DSS Jump Host Session Logging Intermittent',
    'KMS Key Rotation Automation Disabled on Legacy Bucket',
    'IaC Drift Detected on Public S3 Bucket Policy',
    'Database Privileged Query Alerting Threshold Misconfigured',
    'Subprocessor DPA Missing Updated EU SCC Addendum',
    'Annual DR Failover Test Lacked Read-Replica Timing Metrics',
    'Git Repository Secret Scan Alerts Unacknowledged > 7 Days',
    'DLP Policy Missing PII Regex for Regional Tax Identifiers',
    'API Gateway Rate Limit Disabled on Partner Sandbox Endpoint',
    'Container Image Scan High-Severity Waiver Expired',
    'RBAC Matrix Review Sign-Off Missing Engineering Director Approval',
  ];

  for (let i = 0; i < findingTitles.length; i++) {
    const code = `FND-${String(i + 5).padStart(3, '0')}`;
    const sev = FINDING_SEVERITIES[(i + 1) % FINDING_SEVERITIES.length];
    const remStatus: (typeof REMEDIATION_STATUSES)[number] =
      i < 4 ? 'Resolved' : i === 4 || i === 5 ? 'Overdue' : i < 10 ? 'In Progress' : 'Open';
    const f = await Finding.create({
      organizationId: org._id,
      findingCode: code,
      title: findingTitles[i],
      description: `Audit observation ${code}: ${findingTitles[i]} identified during testing at Vertex Technologies (Demo Data).`,
      severity: sev,
      rootCause: 'Process automation gap or missing automated guardrail verification.',
      businessImpact: 'Potential control deficiency impacting audit readiness and risk posture.',
      auditId: audits[(i + 2) % audits.length]._id,
      riskId: risks[(i + 2) % risks.length]._id,
      controlId: controls[(i + 2) % controls.length]._id,
      supportingEvidenceIds: [evidenceDocs[(i + 2) % evidenceDocs.length]._id],
      assignedOwnerId: i % 2 === 0 ? controlOwner._id : compMgr._id,
      correctiveAction: `Implement technical guardrail and update control ${controls[(i + 2) % controls.length].controlCode} runbook.`,
      targetCompletionDate: remStatus === 'Overdue' ? daysAgo(8) : daysFromNow(15 + i * 2),
      remediationStatus: remStatus,
      isRecurring: false,
      approvalStatus: remStatus === 'Resolved' ? 'Closed' : 'Approved',
      approvedBy: auditMgr._id,
      approvedAt: daysAgo(10),
      isDemoData: true,
      createdBy: auditorUser._id,
    });
    findings.push(f);
  }

  // 12 Remediation Tasks
  for (let i = 0; i < 12; i++) {
    const f = findings[i + 2]; // link to active findings
    const status: (typeof REMEDIATION_STATUSES)[number] =
      i < 2 ? 'Overdue' : i < 5 ? 'In Progress' : i < 7 ? 'Pending Validation' : i < 10 ? 'Open' : 'Resolved';
    await RemediationTask.create({
      organizationId: org._id,
      taskCode: `REM-${String(i + 1).padStart(3, '0')}`,
      findingId: f._id,
      title: `Remediate ${f.findingCode}: ${f.title.slice(0, 50)}`,
      description: f.correctiveAction,
      ownerId: i % 2 === 0 ? controlOwner._id : compMgr._id,
      dueDate: status === 'Overdue' ? daysAgo(5 + i) : daysFromNow(7 + i * 3),
      status,
      priority: f.severity,
      validationChecklist: [
        { item: 'Technical fix implemented in production', completed: status === 'Resolved' || status === 'Pending Validation' },
        { item: 'Verification evidence uploaded to repository', completed: status === 'Resolved' },
        { item: 'Auditor independent re-test sign-off', completed: status === 'Resolved' },
      ],
      aiGenerated: i === 0 || i === 1,
      humanApprovalStatus: i === 0 ? 'Pending Approval' : 'Approved',
      approvedBy: i === 0 ? undefined : auditMgr._id,
      approvedAt: i === 0 ? undefined : daysAgo(3),
      isDemoData: true,
      createdBy: auditMgr._id,
    });
  }

  // Policies & Regulatory Updates
  const policy1 = await Policy.create({
    organizationId: org._id,
    policyCode: 'POL-001',
    title: 'Identity, Authentication & Privileged Access Policy',
    category: 'Identity & Access Management',
    version: '2.4',
    ownerId: adminUser._id,
    summary: 'Mandates phishing-resistant MFA and quarterly privileged access certification.',
    content: 'All privileged cloud and administrative accounts must enforce FIDO2 MFA and undergo quarterly access recertification.',
    relatedFrameworkIds: [frameworks[0]._id, frameworks[1]._id],
    relatedControlIds: [controls[0]._id, controls[1]._id],
    status: 'Needs Revision',
    lastReviewedAt: daysAgo(190),
    nextReviewDate: daysFromNow(15),
    isDemoData: true,
    createdBy: compMgr._id,
  });

  await RegulatoryUpdate.create([
    {
      organizationId: org._id,
      updateCode: 'REG-001',
      title: 'NIST CSF 2.0 Govern Function & Supply Chain Risk Expansion (Demo)',
      jurisdiction: 'United States / Global',
      frameworkCode: 'NIST-CSF',
      sourceName: 'NIST Cybersecurity Framework Portal',
      sourceUrl: 'https://www.nist.gov/cyberframework',
      publicationDate: daysAgo(45),
      effectiveDate: daysFromNow(60),
      affectedRequirement: 'GV.SC-03: Cybersecurity supply chain risk management',
      summary: 'Expands vendor cybersecurity accountability and continuous third-party monitoring requirements.',
      impactAssessment: 'Impacts CTRL-009 (Third-Party Vendor Security Assessment) and vendor audit scoping.',
      impactSeverity: 'High',
      affectedControlIds: [controls[8]._id, controls[26]._id],
      affectedPolicyIds: [policy1._id],
      remediationRecommendations: [
        'Update vendor risk questionnaire to require continuous attestation.',
        'Include third-party SLA clauses in AUD-2026-006.',
      ],
      reviewStatus: 'New',
      isConfiguredLiveFeed: false,
      isDemoData: true,
      createdBy: compMgr._id,
    },
    {
      organizationId: org._id,
      updateCode: 'REG-002',
      title: 'PCI DSS v4.0 Multi-Factor Authentication Mandate Clarification (Demo)',
      jurisdiction: 'Global',
      frameworkCode: 'PCI-DSS',
      sourceName: 'PCI Security Standards Council',
      sourceUrl: 'https://www.pcisecuritystandards.org',
      publicationDate: daysAgo(25),
      effectiveDate: daysFromNow(30),
      affectedRequirement: 'Req 8.4.2: MFA for all access into the Cardholder Data Environment',
      summary: 'Requires MFA for all non-console and console administrative access without legacy exceptions.',
      impactAssessment: 'Directly affects CTRL-002 and CTRL-026; aligns with recurring finding FND-004.',
      impactSeverity: 'Critical',
      affectedControlIds: [controls[1]._id, controls[25]._id],
      affectedPolicyIds: [policy1._id],
      remediationRecommendations: [
        'Eliminate Terraform IAM MFA exemption paths immediately.',
        'Revise POL-001 to remove legacy service account grace period.',
      ],
      reviewStatus: 'Under Review',
      isConfiguredLiveFeed: false,
      isDemoData: true,
      createdBy: compMgr._id,
    },
  ]);

  // Seed AI Agent Run, Recommendation & Notifications
  const seedRun = await AgentRun.create({
    organizationId: org._id,
    agentName: 'AuditMemoryAgent',
    triggeredBy: auditorUser._id,
    userRole: auditorUser.role,
    executionMode: 'demo_deterministic',
    inputSummary: 'Cross-audit memory comparison for AUD-2026-003 and CTRL-001',
    outputSummary: 'Detected recurring privileged access failure matching historical FND-001 (AUD-2025-001).',
    citedRecordIds: ['FND-001', 'FND-003', 'CTRL-001', 'AUD-2025-001'],
    confidenceScore: 0.92,
    status: 'Completed',
    durationMs: 420,
    createdBy: auditorUser._id,
  });

  await AIRecommendation.create([
    {
      organizationId: org._id,
      recommendationCode: 'REC-001',
      agentRunId: seedRun._id,
      agentName: 'AuditMemoryAgent',
      category: 'Recurring Failure Alert',
      title: 'Recurring Failure Alert: CTRL-001 Privileged Access Quarterly Review',
      riskLevel: 'Critical',
      reasoning:
        'Audit Memory linked current workpaper WP-001 (FND-003) to historical closed finding FND-001 from AUD-2025-001. Both involved unrevoked contractor IAM access.',
      supportingRecords: [
        { recordType: 'Finding', recordCode: 'FND-001', summary: 'Historical Q4 ISO 27001 finding (Closed)' },
        { recordType: 'Finding', recordCode: 'FND-003', summary: 'Current FY2026 ISO 27001 recurring finding' },
        { recordType: 'Control', recordCode: 'CTRL-001', summary: 'Privileged Access Quarterly Review (Ineffective)' },
      ],
      confidenceLevel: 0.92,
      recommendedNextStep:
        'Approve automated SCIM remediation task REM-001 and mandate independent re-test before closing.',
      relatedAuditId: audits[3]._id,
      relatedControlId: controls[0]._id,
      relatedFindingId: recurringFnd1._id,
      approvalStatus: 'Pending Human Review',
      isDemoData: true,
      createdBy: auditorUser._id,
    },
    {
      organizationId: org._id,
      recommendationCode: 'REC-002',
      agentName: 'RiskDetectionAgent',
      category: 'Risk Detection',
      title: 'MFA Policy Bypass Risk Identified Across Cloud Bootstrap Templates',
      riskLevel: 'High',
      reasoning:
        'Correlated FND-002 historical exception with FND-004 and REG-002 PCI DSS v4.0 MFA mandate.',
      supportingRecords: [
        { recordType: 'Finding', recordCode: 'FND-004', summary: 'Terraform IAM MFA gap' },
        { recordType: 'RegulatoryUpdate', recordCode: 'REG-002', summary: 'PCI DSS v4.0 MFA Req 8.4.2' },
      ],
      confidenceLevel: 0.88,
      recommendedNextStep: 'Approve Terraform SCP guardrail enforcement and update POL-001.',
      relatedControlId: controls[1]._id,
      relatedFindingId: recurringFnd2._id,
      approvalStatus: 'Pending Human Review',
      isDemoData: true,
      createdBy: auditorUser._id,
    },
  ]);

  await Notification.create([
    {
      organizationId: org._id,
      type: 'Recurring Failure',
      severity: 'Critical',
      title: 'Recurring Failure Alert on CTRL-001',
      message: 'Audit Memory correlated FND-003 with historical closed finding FND-001.',
      linkPath: `/findings/${recurringFnd1._id}`,
      relatedRecordCode: 'FND-003',
      isRead: false,
      isDemoData: true,
    },
    {
      organizationId: org._id,
      type: 'Expired Evidence',
      severity: 'High',
      title: '2 Evidence Artifacts Expired',
      message: 'EVD-019 and EVD-020 have passed their validity expiration dates.',
      linkPath: '/evidence',
      relatedRecordCode: 'EVD-019',
      isRead: false,
      isDemoData: true,
    },
    {
      organizationId: org._id,
      type: 'Remediation Deadline',
      severity: 'High',
      title: '2 Remediation Tasks Overdue',
      message: 'REM-001 and REM-002 require immediate Control Owner follow-up.',
      linkPath: '/remediation',
      relatedRecordCode: 'REM-001',
      isRead: false,
      isDemoData: true,
    },
  ]);

  await ActivityLog.create([
    {
      organizationId: org._id,
      actorId: adminUser._id,
      actorName: adminUser.name,
      actorRole: adminUser.role,
      action: 'DEMO_SEED_INITIALIZED',
      entityType: 'Organization',
      entityId: String(org._id),
      details: 'Initialized fictional demo dataset for Vertex Technologies Pvt. Ltd.',
      immutable: true,
    },
    {
      organizationId: org._id,
      actorId: auditorUser._id,
      actorName: auditorUser.name,
      actorRole: auditorUser.role,
      action: 'AUDIT_MEMORY_CORRELATION',
      entityType: 'Finding',
      entityId: String(recurringFnd1._id),
      entityCode: 'FND-003',
      details: 'Audit Memory flagged FND-003 as recurring match to historical finding FND-001.',
      immutable: true,
    },
  ]);

  return { organization: org, usersCount: users.length };
}

if (require.main === module) {
  connectDatabase()
    .then(async () => {
      const res = await seedVertexDemoData();
      console.log('Seeded successfully:', res.organization.name, `(${res.usersCount} demo users)`);
      await disconnectDatabase();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
