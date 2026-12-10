"use client";

/**
 * Best-effort extraction of form data from a resume PDF.
 * Heuristics only — every value is a *suggestion* the candidate can edit;
 * we never overwrite anything the user already typed, and we never submit
 * on their behalf.
 */

import type { ParsedResume } from "./pdf-parse";

export type WorkHint = {
  company: string;
  title: string;
  type: string; // Full-time | Part-time | Internship | Contract | ""
  start: string; // YYYY-MM
  end: string; // YYYY-MM ("" when current)
  current: boolean;
  responsibilities: string;
  skills: string;
};

export type EducationHint = {
  qualification: string;
  college: string;
  specialization: string;
  startYear: string;
  gradYear: string;
  current: boolean;
};

export type ResumeHints = {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  portfolio?: string;
  experience?: string;
  company?: string;
  designation?: string;
  skills?: string;
  certifications?: string;
  work: WorkHint[];
  education: EducationHint[];
};

const SKILL_VOCAB = [
  "physics", "chemistry", "maths", "mathematics", "biology", "science", "english",
  "java", "python", "javascript", "react", "node", "sql", "mongodb", "html", "css",
  "typescript", "django", "flask", "c++", "c#", "php", "laravel", "docker",
  "kubernetes", "aws", "git", "figma", "photoshop", "excel", "tableau", "android",
  "flutter", "react native", "next.js", "mongo", "redux", "spring", "hadoop",
  "teaching", "mentoring", "communication", "leadership", "content writing",
  "digital marketing", "seo", "sales", "recruitment", "classroom management",
  "lesson planning", "data analysis", "machine learning", "deep learning",
];

const LOCATION_HINT = /\b([A-Z][a-zA-Z]+(?: [A-Z][a-zA-Z]+)?),?\s*(Maharashtra|MH|India|Karnataka|Madhya Pradesh|Gujarat|Delhi|Telangana|Tamil Nadu|Uttar Pradesh|Rajasthan|West Bengal|Bihar|Punjab|Haryana|Goa|Kerala|Odisha|Assam)\b/;

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

/* ---------- section splitting ---------- */

const SECTION_HEADERS = [
  /^(?:work\s+)?(?:professional\s+|employment\s+|work\s+)?experience(?:\s+overview)?s?\b/i,
  /^education(?:\s+(?:&|and)\s+qualification)?s?\b/i,
  // bare "Skills" / "Skills:" header only — never a description line like
  // "Skills used to manage classrooms" (that would truncate the section)
  /^(?:technical\s+|key\s+|core\s+)?skills?\b\s*[:\-–—|]?\s*$/i,
  /^(?:certifications?|projects?|internships?)\b/i,
  /^(?:summary|objective|profile|about(?:\s+me)?)\b/i,
  /^(?:awards?|achievements?|honou?rs?)\b/i,
  /^(?:languages?|interests?|hobbies|activities)\b/i,
  /^(?:declaration|references?|personal\s+details|contact)\b/i,
];

/** A skills header for extraction: the bare header, or "Skills: a, b, c"
 *  (separator must come straight after the word — not "Skills used …"). */
const SKILLS_LIST_RE = /^(?:technical\s+|key\s+|core\s+)?skills?\b\s*[:\-–—|]\s*\S/i;
function isSkillsHeaderLine(line: string): boolean {
  const l = line.trim();
  if (l.length > 70) return false;
  return SECTION_HEADERS[2].test(l) || SKILLS_LIST_RE.test(l);
}

function isHeader(line: string): boolean {
  const l = line.trim().replace(/[:•\-\s]+$/, "");
  return SECTION_HEADERS.some((re) => re.test(l)) && l.length <= 60;
}

function sectionRange(lines: string[], headerIdx: number): [number, number] {
  let end = lines.length;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (isHeader(lines[i])) { end = i; break; }
  }
  return [headerIdx + 1, end];
}

/* ---------- dates ---------- */

const MON = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?`;
const PRESENT = String.raw`(?:present|current|now|till\s*date|to\s*date|ongoing|till\s*date)`;
const SEP = String.raw`\s*(?:–|—|-|\bto\b|\bthrough\b|\btill\b|\buntil\b)\s*`;
// month-year | m/d/y | yyyy-mm | yyyy
const ONE_DATE = String.raw`(?:${MON}\s*'?\d{2,4}|\d{1,2}[\/.\-]\d{1,4}|\d{4}-\d{1,2}|\d{4})`;
const RANGE_RE = new RegExp(String.raw`(${ONE_DATE})${SEP}(${ONE_DATE}|${PRESENT})`, "i");

function pad2(n: string): string {
  const v = parseInt(n, 10);
  return v >= 1 && v <= 12 ? String(v).padStart(2, "0") : "";
}

/** "Jan 2022" / "January '22" / "06/2019" / "2019-06" / "2019" → "YYYY-MM" */
function toMonth(tok: string): string | null {
  const t = tok.trim().replace(/['.]/g, "");
  let m = t.match(/^(\d{4})-(\d{1,2})$/);
  if (m) {
    const mo = pad2(m[2]);
    return mo ? `${m[1]}-${mo}` : null;
  }
  m = t.match(new RegExp(String.raw`^(${MON})\s*'?\s*(\d{2,4})$`, "i"));
  if (m) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (!mo) return null;
    let y = parseInt(m[2], 10);
    if (y < 100) y += y < 70 ? 2000 : 1900;
    return `${y}-${mo}`;
  }
  m = t.match(/^(\d{1,2})[\/.\-](\d{2,4})$/);
  if (m) {
    const mo = pad2(m[1]);
    if (!mo) return null;
    let y = parseInt(m[2], 10);
    if (y < 100) y += y < 70 ? 2000 : 1900;
    return `${y}-${mo}`;
  }
  m = t.match(/^((?:19|20)\d{2})$/);
  if (m) return `${m[1]}-01`;
  return null;
}

type DateRange = { start: string; end: string; current: boolean; match: string; index: number };

function findDateRange(line: string): DateRange | null {
  const m = line.match(RANGE_RE);
  if (!m || m.index === undefined) return null;
  const start = toMonth(m[1]);
  if (!start) return null;
  const endTok = m[2];
  if (new RegExp(`^${PRESENT}$`, "i").test(endTok.trim())) {
    return { start, end: "", current: true, match: m[0], index: m.index };
  }
  const end = toMonth(endTok);
  if (!end) return null;
  return { start, end, current: false, match: m[0], index: m.index };
}

function fmtMonth(ym: string): string {
  const [y, m] = ym.split("-");
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const i = parseInt(m, 10) - 1;
  return i >= 0 && i < 12 ? `${names[i]} ${y}` : y;
}

/* ---------- work experience ---------- */

const COMPANY_RE = /\b(pvt|private|ltd|limited|llc|inc|corp|academy|academies|classes|school|schools|institute|college|university|solutions|technologies|labs|group|studio|education|learning|academics|consulting|services|ventures|enterprises|systems|international)\b/i;
const TITLE_RE = /\b(engineer|developer|teacher|faculty|professor|manager|analyst|designer|executive|intern|officer|lead|head|director|specialist|consultant|associate|trainer|tutor|scientist|accountant|editor|writer|architect|technician|supervisor|sales|marketing|founder|owner|tutor|mentor|coordinator|assistant|officer|associate)\b/i;
const TYPE_RE = /\b(full[\s-]?time|part[\s-]?time|intern(?:ship)?|contract(?:ual)?|freelance|permanent)\b/i;

function typeOf(s: string): string {
  const m = s.match(TYPE_RE);
  if (!m) return "";
  const t = m[1].toLowerCase();
  if (/full/.test(t)) return "Full-time";
  if (/part/.test(t)) return "Part-time";
  if (/intern/.test(t)) return "Internship";
  if (/contract/.test(t)) return "Contract";
  if (/free/.test(t)) return "Contract";
  return "";
}

/** "Senior Physics Faculty — Vidya Classes, Nashik" → title + company.
 *  Only strong separators split (– — | · • " at " " @ "), so commas inside
 *  company names survive. */
function splitTitleCompany(line: string): { title: string; company: string } {
  const parts = line
    .split(/\s+[—–|·•]\s+|\s+at\s+|\s+@\s+/i)
    .map((s) => s.replace(/\s+/g, " ").trim().replace(/[,;]+$/, ""))
    .filter(Boolean);
  if (parts.length >= 2) {
    const [a, b] = parts;
    if (COMPANY_RE.test(a) && !COMPANY_RE.test(b) && (TITLE_RE.test(b) || parts.length === 2)) {
      return { company: a, title: parts.slice(1).join(" | ") };
    }
    return { title: a, company: b };
  }
  return { title: parts[0] ?? "", company: "" };
}

const BULLET = /^[\s•●▪◦*\-–—]+/;

function cleanLine(s: string): string {
  return s.replace(BULLET, "").replace(/\s+/g, " ").trim();
}

function extractWork(lines: string[], from: number, to: number): WorkHint[] {
  const out: WorkHint[] = [];
  const dateIdx: { i: number; range: DateRange }[] = [];
  for (let i = from; i < to; i++) {
    const r = findDateRange(lines[i]);
    if (r) dateIdx.push({ i, range: r });
  }

  for (let k = 0; k < dateIdx.length; k++) {
    const { i, range } = dateIdx[k];
    // the title/company sits on the date line's prefix, or the line above
    const prefix = cleanLine(lines[i].slice(0, range.index));
    let titleLine = prefix;
    if (!titleLine || titleLine.length < 3) {
      let j = i - 1;
      while (j >= from && !lines[j].trim()) j--;
      titleLine = j >= from ? cleanLine(lines[j]) : "";
    }
    if (!titleLine || titleLine.length > 170 || findDateRange(titleLine)) continue;

    const { title, company } = splitTitleCompany(titleLine);
    if (!title && !company) continue;

    // description = lines after the date line, up to the next entry's title line
    const nextDate = k + 1 < dateIdx.length ? dateIdx[k + 1].i : to;
    let descEnd = nextDate;
    if (k + 1 < dateIdx.length) {
      // if the next entry carries its title on the date line itself, nothing to skip
      const nr = findDateRange(lines[nextDate]);
      const nextPrefix = nr ? cleanLine(lines[nextDate].slice(0, nr.index)) : "";
      descEnd = nextPrefix.length >= 3 ? nextDate : Math.max(i + 1, nextDate - 1);
    }
    const desc: string[] = [];
    for (let d = i + 1; d < descEnd; d++) {
      const c = cleanLine(lines[d]);
      if (!c || isHeader(c)) continue;
      if (c === titleLine) continue;
      desc.push(c);
    }

    const context = `${titleLine} ${lines[i]}`;
    out.push({
      company: company.slice(0, 160),
      title: (title || company).slice(0, 160),
      type: typeOf(context),
      start: range.start,
      end: range.end,
      current: range.current,
      responsibilities: desc.join("\n").slice(0, 1200),
      skills: "",
    });
  }
  return out;
}

/* ---------- education ---------- */

const DEGREE_RE = new RegExp(
  String.raw`\b(b\.?tech(?:nology)?|b\.?e\.?(?:\s)?|b\.?sc(?:\s)?|b\.?com|b\.?ba|b\.?arch|b\.?pharm|b\.?ed|b\.?ds|b\.?ca|mba|m\.?tech|m\.?sc|m\.?com|m\.?ca|m\.?a\.?(?:\s)?|m\.?ed|mbbs|md(?:\s)?|ms\b|m\.?phil|ph\.?d|d\.?phil|diploma|polytechnic|12th|10th|ssc|hsc|intermediate|secondary|higher\s+secondary|bachelor(?:'s)?|master(?:'s)?|post[\s-]?graduate|graduate|certification|certificate)\b`,
  "i"
);
const COLLEGE_RE = /\b(college|university|institute|school|academy|iit\b|nit\b|board|polytechnic|institution|centre|center|campus)\b/i;

function extractEducation(lines: string[], from: number, to: number): EducationHint[] {
  const out: EducationHint[] = [];
  const RANGE_ANY = new RegExp(RANGE_RE.source, "gi");
  for (let i = from; i < to; i++) {
    const raw = cleanLine(lines[i]);
    if (!raw || raw.length > 170) continue;
    // dates belong to the year fields, never to the degree/specialization text
    const noDates = raw.replace(RANGE_ANY, " ").replace(/\s+/g, " ").trim();
    if (!DEGREE_RE.test(noDates)) continue;
    if (isHeader(noDates)) continue;

    // split "B.Tech in Mechanical Engineering" / "B.Tech, Mechanical Engg"
    let qualification = noDates;
    let specialization = "";
    const inSeg = noDates.split(/\s+in\s+/i);
    if (inSeg.length === 2 && DEGREE_RE.test(inSeg[0]) && inSeg[1].length <= 90) {
      qualification = inSeg[0].trim();
      specialization = inSeg[1].trim();
    } else if (noDates.includes(",")) {
      const [a, b] = noDates.split(",", 2);
      if (DEGREE_RE.test(a) && b && b.length <= 90) {
        qualification = a.trim();
        specialization = b.trim();
      }
    }
    qualification = qualification.replace(/\s*[|·•].*$/, "").trim();

    // college: same line after a separator, else the next plausible line
    let college = "";
    const sameSplit = noDates.split(/\s+[—–|·•]\s+|\s+at\s+/i);
    if (sameSplit.length >= 2 && COLLEGE_RE.test(sameSplit[1])) {
      college = cleanLine(sameSplit[1]);
    }
    let startYear = "";
    let gradYear = "";
    let current = false;
    const scanTo = Math.min(i + 4, to);
    for (let j = i; j < scanTo; j++) {
      // never borrow the next qualification's years
      if (j > i && DEGREE_RE.test(cleanLine(lines[j]))) break;
      const r = findDateRange(lines[j]);
      if (r) {
        startYear = r.start.slice(0, 4);
        gradYear = r.current ? "" : r.end.slice(0, 4);
        current = r.current;
        if (!college && j > i) {
          const c = cleanLine(lines[j]).replace(RANGE_ANY, "").trim();
          if (c && COLLEGE_RE.test(c)) college = c;
        }
        break;
      }
    }
    if (!college) {
      for (let j = i + 1; j < Math.min(i + 3, to); j++) {
        const c = cleanLine(lines[j]);
        if (!c || DEGREE_RE.test(c) || findDateRange(c)) continue;
        if (COLLEGE_RE.test(c)) { college = c.slice(0, 240); break; }
      }
    }
    if (/pursuing|currently\s+studying|in\s+progress/i.test(noDates)) current = true;

    if (!college && !startYear && !specialization) continue; // stray degree mention
    out.push({
      qualification: qualification.slice(0, 160),
      college: college.slice(0, 240),
      specialization: specialization.slice(0, 160),
      startYear,
      gradYear,
      current,
    });
  }
  return out;
}

/* ---------- top-level ---------- */

export function hintsFromResume(r: ParsedResume): ResumeHints {
  const { text, lines } = r;
  const out: ResumeHints = { work: [], education: [] };

  // email — first address that doesn't look like a placeholder
  const emails = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
  out.email = emails?.find((e) => !/example|yourname|email\.com$/i.test(e));

  // phone — Indian mobile formats (with optional +91 / 91 / 0 prefix)
  const phones = text.match(/(?:\+?91[\s-]?)?(?:0[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g);
  if (phones) {
    const digits = phones[0].replace(/\D/g, "").slice(-10);
    out.phone = digits;
  }

  // name — first short line near the top that isn't a heading/contact keyword
  const STOP = /resume|curriculum|vitae|profile|summary|objective|contact|phone|email|address|@|http|www|skill|experience|education|project|declaration/i;
  for (const raw of lines.slice(0, 25)) {
    const l = raw.trim();
    if (l.length < 3 || l.length > 50) continue;
    if (STOP.test(l)) continue;
    if (/\d{3,}/.test(l)) continue;
    const name = l.split(/\s*[|·•,/]\s*/)[0].trim();
    const words = name.split(/\s+/);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z.'-]{2,}$/.test(w))) {
      out.name = name.replace(/\b\w/g, (c) => c.toUpperCase());
      break;
    }
  }

  // location — "City, State" pattern
  const loc = text.match(LOCATION_HINT);
  if (loc) out.location = loc[0].replace(/\s+/g, " ").trim();

  // profile links
  const li = text.match(/linkedin\.com\/in\/[\w\-/%.]+/i);
  if (li) out.linkedin = `https://www.${li[0].replace(/^www\./i, "").replace(/[.,;]$/, "")}`;
  const gh = text.match(/github\.com\/[\w\-/%.]+/i);
  if (gh) out.portfolio = `https://${gh[0].replace(/[.,;]$/, "")}`;

  // sections
  const headerIdx = (re: RegExp) => lines.findIndex((l) => re.test(l.trim()) && l.trim().length <= 60);
  const workH = headerIdx(/^(?:work\s+)?(?:professional\s+|employment\s+|work\s+)?experience(?:\s+overview)?s?\b/i);
  const eduH = headerIdx(/^education(?:\s+(?:&|and)\s+qualification)?s?\b/i);
  const skillH = lines.findIndex((l) => l.trim().length <= 60 && isSkillsHeaderLine(l));
  const certH = headerIdx(/^certifications?\b/i);

  if (workH >= 0) {
    const [a, b] = sectionRange(lines, workH);
    out.work = extractWork(lines, a, b);
  }
  if (eduH >= 0) {
    const [a, b] = sectionRange(lines, eduH);
    out.education = extractEducation(lines, a, b);
  }

  // current role → "Current company / designation" in the professional section
  const currentRole = out.work.find((w) => w.current);
  if (currentRole) {
    if (currentRole.company) out.company = currentRole.company;
    if (currentRole.title) out.designation = currentRole.title;
  }

  // skills — "Skills" header line with a separator, the header line itself, or the next line
  if (skillH >= 0) {
    const head = lines[skillH].replace(/^\s*skills?\b\s*[:\-–—|]?\s*/i, "").trim();
    const hasList = /[,;|]/.test(head) && head.length > 3;
    const cand = hasList ? head : (lines[skillH + 1] ?? "");
    const parts = cand.split(/[,;•|]/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 40);
    if (parts.length >= 2) out.skills = parts.slice(0, 12).join(", ");
  }
  if (!out.skills) {
    const lower = text.toLowerCase();
    const found = SKILL_VOCAB.filter((k) => lower.includes(k));
    if (found.length >= 3) {
      out.skills = [...new Set(found)].slice(0, 10).map((s) => s.replace(/\b\w/g, (c) => c.toUpperCase())).join(", ");
    }
  }

  // certifications section → comma-joined
  if (certH >= 0) {
    const [a, b] = sectionRange(lines, certH);
    const certs = lines.slice(a, b).map(cleanLine).filter((l) => l.length > 3 && !isHeader(l));
    if (certs.length) out.certifications = certs.join(", ").slice(0, 1000);
  }

  // total experience — "X years" phrasing, else derived from the work history
  const exp = text.match(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:experience|exp)?/i);
  if (exp) {
    out.experience = `${exp[1]} years`;
  } else if (out.work.length) {
    const earliest = out.work.map((w) => w.start).sort()[0];
    if (earliest) {
      const yrs = Math.max(0, new Date().getFullYear() - parseInt(earliest.slice(0, 4), 10));
      out.experience = yrs === 0 ? "Fresher" : `${yrs} year${yrs === 1 ? "" : "s"}`;
    }
  }

  return out;
}
