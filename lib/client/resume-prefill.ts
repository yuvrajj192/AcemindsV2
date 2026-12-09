"use client";

/**
 * Best-effort extraction of form fields from resumed PDF text.
 * Heuristic only — every value is a *suggestion* the candidate can edit;
 * we never overwrite anything the user already typed.
 */

import type { ParsedResume } from "./pdf-parse";

export type ResumeHints = {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  skills?: string;
  experience?: string;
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

const LOCATION_HINT = /\b([A-Z][a-zA-Z]+(?: [A-Z][a-zA-Z]+)?),?\s*(Maharashtra|MH|India|Karnataka|Madhya Pradesh|Gujarat|Delhi|Telangana|Tamil Nadu)\b/;

export function hintsFromResume(r: ParsedResume): ResumeHints {
  const { text, lines } = r;
  const out: ResumeHints = {};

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
    // "John Doe" or "JOHN DOE" or "John Doe | Student"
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

  // skills — "Skills" header line with a separator, the header line itself, or the next line
  const idx = lines.findIndex((l) => /^\s*skills?\b/i.test(l));
  if (idx >= 0) {
    const head = lines[idx].replace(/^\s*skills?\b\s*[:\-–—|]?\s*/i, "").trim();
    const hasList = /[,;|]/.test(head) && head.length > 3;
    const cand = hasList ? head : (lines[idx + 1] ?? "");
    const parts = cand.split(/[,;•|]/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 40);
    if (parts.length >= 2) out.skills = parts.slice(0, 12).join(", ");
  }
  if (!out.skills) {
    // fall back: pick known tech/subject terms present in the text
    const lower = text.toLowerCase();
    const found = SKILL_VOCAB.filter((k) => lower.includes(k));
    if (found.length >= 3) {
      out.skills = [...new Set(found)].slice(0, 10).map((s) => s.replace(/\b\w/g, (c) => c.toUpperCase())).join(", ");
    }
  }

  // experience — "X years" phrasing
  const exp = text.match(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:experience|exp)?/i);
  if (exp) out.experience = `${exp[1]} years`;

  return out;
}
