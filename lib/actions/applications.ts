"use server";

import { revalidatePath } from "next/cache";
import { updateTag } from "next/cache";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSession } from "@/lib/session";
import { presignUpload, publicUrlFor } from "@/lib/r2";
import { randomUUID } from "crypto";

const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

async function requireStaff() {
  const user = await getSession();
  if (!user) throw new Error("Not signed in.");
  return user;
}

function text(fd: FormData, key: string, fallback = "") {
  return String(fd.get(key) ?? fallback).trim();
}

/* ---------- resume upload (public, called from the apply form) ---------- */

export type UploadTicket = { ok: true; key: string; uploadUrl: string; publicUrl: string } | { ok: false; error: string };

/** Presigns a direct-to-R2 PUT for a candidate's resume PDF. The file never
 *  passes through the server body, so Vercel's limit doesn't apply. */
export async function requestResumeUpload(filename: string, mimeType: string, size: number): Promise<UploadTicket> {
  try {
    if (mimeType !== "application/pdf" || !filename.toLowerCase().endsWith(".pdf")) {
      return { ok: false, error: "Only PDF files are accepted." };
    }
    if (!size || size > MAX_RESUME_BYTES) return { ok: false, error: "PDF must be 5 MB or smaller." };
    const key = `resumes/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.pdf`;
    const uploadUrl = await presignUpload(key, mimeType);
    return { ok: true, key, uploadUrl, publicUrl: publicUrlFor(key) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Upload failed." };
  }
}

/* ---------- public submission ---------- */

export type ApplyResult = { ok: true } | { ok: false; error: string };

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

/** Parses the repeatable work/education arrays the apply form sends as JSON.
 *  Entries the candidate left completely blank were already dropped client-side;
 *  anything that survived must have its required fields. */
function parseEntries(fd: FormData, key: "experienceEntries" | "educationEntries") {
  const raw = text(fd, key);
  if (!raw) return { ok: true as const, entries: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false as const, error: "One of your form entries couldn't be read — please review the page and retry." };
  }
  if (!Array.isArray(parsed)) return { ok: false as const, error: "Invalid form data — please reload and try again." };
  if (parsed.length > 10) return { ok: false as const, error: "Please limit each section to 10 entries." };

  const entries: Record<string, unknown>[] = [];
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const e = item as Record<string, unknown>;
    const s = (k: string) => String(e[k] ?? "").trim();

    if (key === "experienceEntries") {
      const company = s("company").slice(0, 160);
      const title = s("title").slice(0, 160);
      const start = s("start");
      const current = e.current === true || e.current === "yes";
      const end = s("end");
      if (!company) return { ok: false as const, error: "Please fill the company name in every work experience entry (or remove the entry)." };
      if (!title) return { ok: false as const, error: "Please fill the job title in every work experience entry (or remove the entry)." };
      if (!/^\d{4}-\d{2}$/.test(start)) return { ok: false as const, error: `Please pick a start date for your role at ${company}.` };
      if (!current && !/^\d{4}-\d{2}$/.test(end)) {
        return { ok: false as const, error: `Please add an end date for your role at ${company}, or mark “Currently working here? Yes”.` };
      }
      entries.push({
        company,
        title,
        type: ["Full-time", "Part-time", "Internship", "Contract"].includes(s("type")) ? s("type") : "",
        start,
        end: current ? "" : end,
        current,
        responsibilities: s("responsibilities").slice(0, 4000),
        skills: s("skills").slice(0, 600),
      });
    } else {
      const qualification = s("qualification").slice(0, 160);
      const college = s("college").slice(0, 240);
      if (!qualification) return { ok: false as const, error: "Please fill the degree/qualification in every education entry (or remove the entry)." };
      if (!college) return { ok: false as const, error: "Please fill the college/university in every education entry (or remove the entry)." };
      entries.push({
        qualification,
        college,
        specialization: s("specialization").slice(0, 160),
        startYear: /^\d{4}$/.test(s("startYear")) ? s("startYear") : "",
        gradYear: /^\d{4}$/.test(s("gradYear")) ? s("gradYear") : "",
        current: e.current === true || e.current === "yes",
      });
    }
  }
  return { ok: true as const, entries };
}

export async function submitApplication(fd: FormData): Promise<ApplyResult> {
  try {
    // honeypot — real users never see this field
    if (text(fd, "website")) return { ok: true };

    const name = text(fd, "name");
    const email = text(fd, "email");
    const phone = text(fd, "phone");
    const resumeKey = text(fd, "resumeKey");
    const resumeUrl = text(fd, "resumeUrl");
    const jobId = text(fd, "jobId");
    const position = text(fd, "position");

    if (!name || name.length < 2) return { ok: false, error: "Please enter your full name." };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "Please enter a valid email address." };
    if (!/^(\+?91[-\s]?)?[6-9]\d{9}$/.test(phone.replace(/\s+/g, ""))) {
      return { ok: false, error: "Please enter a valid 10-digit mobile number." };
    }
    if (!text(fd, "location")) return { ok: false, error: "Please enter your current location (City, State)." };
    if (!text(fd, "employmentStatus")) return { ok: false, error: "Please select your current employment status." };
    if (!text(fd, "experience")) return { ok: false, error: "Please enter your total work experience." };
    if (!text(fd, "skills")) return { ok: false, error: "Please list your key skills." };
    if (!jobId || !position) return { ok: false, error: "Missing job position — open the role from the Careers page." };
    if (!resumeKey || !resumeUrl) return { ok: false, error: "Please upload your resume (PDF)." };

    const work = parseEntries(fd, "experienceEntries");
    if (!work.ok) return { ok: false, error: work.error };
    const edu = parseEntries(fd, "educationEntries");
    if (!edu.ok) return { ok: false, error: edu.error };

    await db.insert(schema.jobApplications).values({
      jobId,
      position: position.slice(0, 160),
      name: name.slice(0, 120),
      email: email.slice(0, 160),
      phone: phone.slice(0, 30),
      location: text(fd, "location").slice(0, 120),
      experience: text(fd, "experience").slice(0, 80),
      skills: text(fd, "skills").slice(0, 500),
      linkedin: text(fd, "linkedin").slice(0, 200),
      portfolio: text(fd, "portfolio").slice(0, 200),
      coverLetter: text(fd, "coverLetter").slice(0, 5000),
      employmentStatus: text(fd, "employmentStatus").slice(0, 60),
      company: text(fd, "company").slice(0, 160),
      designation: text(fd, "designation").slice(0, 160),
      noticePeriod: text(fd, "noticePeriod").slice(0, 80),
      expectedCtc: text(fd, "expectedCtc").slice(0, 80),
      currentCtc: text(fd, "currentCtc").slice(0, 80),
      technicalSkills: text(fd, "technicalSkills").slice(0, 600),
      certifications: text(fd, "certifications").slice(0, 1000),
      additionalInfo: text(fd, "additionalInfo").slice(0, 4000),
      experienceEntries: work.entries as never,
      educationEntries: edu.entries as never,
      resumeKey,
      resumeUrl,
    });
    updateTag("applications");
    revalidatePath("/admin/applications");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Submission failed — please try again." };
  }
}

/* ---------- admin management ---------- */

export type ApplicationStatus = "new" | "review" | "shortlisted" | "interview" | "selected" | "rejected";

export async function setApplicationStatus(fd: FormData): Promise<void> {
  await requireStaff();
  const id = text(fd, "id");
  const status = text(fd, "status") as ApplicationStatus;
  const allowed: ApplicationStatus[] = ["new", "review", "shortlisted", "interview", "selected", "rejected"];
  if (!id || !allowed.includes(status)) return;
  await db.update(schema.jobApplications).set({ status }).where(eq(schema.jobApplications.id, id));
  updateTag("applications");
  revalidatePath("/admin/applications");
}

export async function deleteApplication(id: string): Promise<void> {
  await requireStaff();
  const row = await db.query.jobApplications.findFirst({ where: eq(schema.jobApplications.id, id) });
  if (!row) return;
  await db.delete(schema.jobApplications).where(eq(schema.jobApplications.id, id));
  // best-effort cleanup of the stored PDF
  if (row.resumeKey?.startsWith("resumes/")) {
    try {
      const { deleteObject } = await import("@/lib/r2");
      await deleteObject(row.resumeKey);
    } catch {}
  }
  updateTag("applications");
  revalidatePath("/admin/applications");
}

/* ---------- admin list (search + filter by status / position) ---------- */

export type ApplicationFilter = { status?: string; q?: string; job?: string };

export async function getApplications(f: ApplicationFilter = {}, limit = 500) {
  await requireStaff();
  const conds = [];
  const statuses: ApplicationStatus[] = ["new", "review", "shortlisted", "interview", "selected", "rejected"];
  if (f.status && statuses.includes(f.status as ApplicationStatus)) {
    conds.push(eq(schema.jobApplications.status, f.status as ApplicationStatus));
  }
  if (f.job) conds.push(eq(schema.jobApplications.jobId, f.job));
  const term = (f.q ?? "").trim();
  if (term) {
    conds.push(
      or(
        ilike(schema.jobApplications.name, `%${term}%`),
        ilike(schema.jobApplications.email, `%${term}%`),
        ilike(schema.jobApplications.phone, `%${term}%`),
        ilike(schema.jobApplications.position, `%${term}%`)
      )
    );
  }
  return db.query.jobApplications.findMany({
    where: conds.length ? and(...conds) : undefined,
    orderBy: desc(schema.jobApplications.createdAt),
    limit,
  });
}

export async function getApplicationCounts() {
  await requireStaff();
  const rows = await db
    .select({ status: schema.jobApplications.status, n: count() })
    .from(schema.jobApplications)
    .groupBy(schema.jobApplications.status);
  const out: Record<string, number> = { all: 0, new: 0, review: 0, shortlisted: 0, interview: 0, selected: 0, rejected: 0 };
  for (const r of rows) {
    out.all += r.n;
    if (r.status in out) out[r.status] += r.n;
  }
  return out;
}
