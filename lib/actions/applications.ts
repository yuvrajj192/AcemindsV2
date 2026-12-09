"use server";

import { revalidatePath } from "next/cache";
import { updateTag } from "next/cache";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSession } from "@/lib/session";
import { presignUpload, publicUrlFor } from "@/lib/r2";
import { randomUUID } from "crypto";

const MAX_RESUME_BYTES = 10 * 1024 * 1024; // 10 MB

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
    if (!size || size > MAX_RESUME_BYTES) return { ok: false, error: "PDF must be 10 MB or smaller." };
    const key = `resumes/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.pdf`;
    const uploadUrl = await presignUpload(key, mimeType);
    return { ok: true, key, uploadUrl, publicUrl: publicUrlFor(key) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Upload failed." };
  }
}

/* ---------- public submission ---------- */

export type ApplyResult = { ok: true } | { ok: false; error: string };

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
    if (!jobId || !position) return { ok: false, error: "Missing job position — open the role from the Careers page." };
    if (!resumeKey || !resumeUrl) return { ok: false, error: "Please upload your resume (PDF)." };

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
