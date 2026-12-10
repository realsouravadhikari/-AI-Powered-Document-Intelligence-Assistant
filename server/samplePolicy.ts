/**
 * Generates a valid, standards-compliant multi-page PDF binary for testing
 * the full DocuMind RAG pipeline (PDF extraction -> chunking -> embeddings -> Q&A).
 */

function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildPageStream(title: string, lines: string[]): string {
  const ops: string[] = [];
  ops.push("BT");
  ops.push("/F1 15 Tf");
  ops.push("56 756 Td");
  ops.push(`(${escapePdfText(title)}) Tj`);
  ops.push("/F1 10.5 Tf");
  ops.push("0 -26 Td");

  for (const line of lines) {
    if (line === "") {
      ops.push("0 -12 Td");
    } else {
      ops.push(`(${escapePdfText(line)}) Tj`);
      ops.push("0 -16 Td");
    }
  }
  ops.push("ET");
  return ops.join("\n");
}

function createSimplePdfBuffer(pages: { title: string; lines: string[] }[]): Buffer {
  const objects: string[] = [];

  // Object 1: Catalog
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");

  // Object 2: Pages (kids filled after counting)
  const firstPageObjId = 4;
  const kidsRefs = pages.map((_, idx) => `${firstPageObjId + idx * 2} 0 R`).join(" ");
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${pages.length} >>\nendobj`);

  // Object 3: Font
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj"
  );

  // Page & Content stream pairs
  pages.forEach((page, idx) => {
    const pageObjId = firstPageObjId + idx * 2;
    const contentObjId = pageObjId + 1;
    const stream = buildPageStream(page.title, page.lines);
    const streamLength = Buffer.byteLength(stream, "utf-8");

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamLength} >>\nstream\n${stream}\nendstream\nendobj`
    );
  });

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(chunks[0], "utf-8");

  for (const obj of objects) {
    offsets.push(byteOffset);
    const entry = `${obj}\n`;
    chunks.push(entry);
    byteOffset += Buffer.byteLength(entry, "utf-8");
  }

  const xrefStart = byteOffset;
  const xrefLines = [`xref`, `0 ${objects.length + 1}`, `0000000000 65535 f `];
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n `);
  }

  const trailer = [
    ...xrefLines,
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefStart),
    "%%EOF",
  ].join("\n");

  chunks.push(trailer);
  return Buffer.from(chunks.join(""), "utf-8");
}

export const SAMPLE_POLICY_FILENAME = "Northstar_Tech_Employee_Policy_Handbook_2026.pdf";

export function buildSamplePolicyPdf(): Buffer {
  const pages = [
    {
      title: "Northstar Technologies — Employee Policy Handbook (2026 Edition)",
      lines: [
        "Section 1: Overview & Scope",
        "This handbook defines employment policies, eligibility criteria, leave entitlements,",
        "employee benefits, hybrid work expectations, and separation procedures for all",
        "personnel employed by Northstar Technologies Inc. Effective January 1, 2026.",
        "",
        "Section 2: Employee Eligibility Criteria",
        "2.1 Full-Time Regular Employees: Individuals scheduled to work at least 35 hours per",
        "week on a permanent contract. Full-time employees become eligible for core health",
        "insurance on the first day of the calendar month following 30 days of continuous service.",
        "",
        "2.2 Probationary Period: All newly hired full-time employees complete a 90-day",
        "probationary evaluation period. Annual paid leave begins accruing on day one, but",
        "planned vacation requests during probation require written approval from a department",
        "manager. Tuition reimbursement and 401(k) employer matching require 6 months of tenure.",
        "",
        "2.3 Part-Time & Fixed-Term Contractors: Part-time staff working 20 to 34 hours per week",
        "receive prorated paid leave and statutory sick time. Independent contractors and interns",
        "are ineligible for company health plans, equity grants, or severance packages.",
      ],
    },
    {
      title: "Section 3: Company Leave Policy",
      lines: [
        "3.1 Annual Paid Time Off (PTO)",
        "Full-time employees accrue 20 days of paid annual leave per calendar year (1.67 days",
        "per month). Employees with 5 or more years of continuous service accrue 25 days per year.",
        "Up to 5 unused PTO days may be carried over into the following calendar year; any",
        "remaining balance above 5 days expires on December 31 unless prohibited by local law.",
        "",
        "3.2 Sick & Wellness Leave",
        "Employees receive 10 paid sick days annually, credited in full on January 1. Absences",
        "exceeding 3 consecutive working days require a licensed physician's medical certificate.",
        "",
        "3.3 Parental & Family Leave",
        "Primary caregivers with at least 12 months of tenure receive 16 weeks of fully paid",
        "parental leave following birth, adoption, or foster placement. Secondary caregivers",
        "receive 6 weeks of fully paid leave, usable within 12 months of the qualifying event.",
        "",
        "3.4 Bereavement & Public Holidays",
        "Northstar observes 11 paid national holidays per year. Employees are also granted up to",
        "5 paid bereavement days upon the loss of an immediate family member.",
        "Leave requests exceeding 3 consecutive days must be submitted at least 14 days in advance.",
      ],
    },
    {
      title: "Section 4: Employee Benefits & Compensation",
      lines: [
        "4.1 Health, Dental, and Vision Coverage",
        "Northstar covers 90% of monthly premiums for employees and 75% for eligible dependents",
        "under the company's PPO and HDHP medical plans, including comprehensive dental and",
        "vision coverage plus a $1,000 annual Health Savings Account (HSA) employer contribution.",
        "",
        "4.2 Retirement Savings (401k Plan)",
        "After 6 months of service, Northstar matches 100% of employee 401(k) contributions up",
        "to 5% of base annual salary. Employer matching contributions vest immediately (100%).",
        "",
        "4.3 Learning & Professional Development Stipend",
        "Every full-time employee receives a $2,000 annual learning budget covering accredited",
        "courses, technical certifications, books, and industry conferences approved by managers.",
        "",
        "4.4 Home Office & Wellness Reimbursement",
        "New hires receive a one-time $750 home-office ergonomic equipment stipend plus a $100",
        "monthly wellness reimbursement applicable to gym memberships, therapy, or fitness gear.",
      ],
    },
    {
      title: "Section 5: Hybrid Work, Security & Code of Conduct",
      lines: [
        "5.1 Hybrid Work Schedule",
        "Employees assigned to hub offices follow a 3-days-in-office schedule (Tuesday, Wednesday,",
        "and Thursday) with Monday and Friday flexible for remote work. Fully remote roles require",
        "VP-level written approval and residence within an approved payroll jurisdiction.",
        "",
        "5.2 Information Security & Acceptable Use",
        "All company laptops must enable full-disk encryption, automatic 5-minute screen locks,",
        "and hardware-backed multi-factor authentication (MFA). Confidential client records and",
        "proprietary source code must never be uploaded to unapproved public third-party tools.",
        "",
        "5.3 Workplace Conduct & Anti-Harassment",
        "Northstar enforces a zero-tolerance policy against discrimination, retaliation, and",
        "harassment. Concerns may be reported confidentially to People Operations or through",
        "the anonymous Ethics Hotline. All reports are investigated within 5 business days.",
      ],
    },
    {
      title: "Section 6: Termination, Resignation & Severance Policies",
      lines: [
        "6.1 Voluntary Resignation & Notice Period",
        "Employees who choose to resign are requested to provide at least 2 weeks (10 business",
        "days) of written notice to their direct manager and People Operations. Senior managers",
        "and directors are requested to provide 4 weeks of notice to support transition planning.",
        "",
        "6.2 Involuntary Termination & Performance Improvement",
        "For performance-related concerns, Northstar normally initiates a documented 60-day",
        "Performance Improvement Plan (PIP) with bi-weekly milestones prior to termination.",
        "Gross misconduct—including fraud, data theft, violence, or severe security breaches—",
        "is grounds for immediate termination for cause without prior notice or severance pay.",
        "",
        "6.3 Reduction in Force (Severance Package)",
        "Employees separated due to organizational restructuring receive 2 weeks of base salary",
        "per completed year of service (minimum 4 weeks, maximum 26 weeks), plus 3 months of",
        "COBRA health coverage continuation and outplacement career coaching.",
        "",
        "6.4 Final Pay & Equipment Return",
        "Accrued unused PTO is paid out in the final paycheck in accordance with statutory law.",
        "Company laptops, badges, and security keys must be returned within 5 business days.",
      ],
    },
  ];

  return createSimplePdfBuffer(pages);
}
