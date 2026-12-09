"use server";

import { revalidatePath } from "next/cache";
import { updateTag } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSession } from "@/lib/session";

async function requireStaff() {
  const user = await getSession();
  if (!user) throw new Error("Not signed in.");
  return user;
}

function text(fd: FormData, key: string, fallback = "") {
  return String(fd.get(key) ?? fallback).trim();
}

function lines(fd: FormData, key: string): string[] {
  return String(fd.get(key) ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "job";
}

export async function saveJob(fd: FormData): Promise<SaveResult> {
  try {
    await requireStaff();
    const title = text(fd, "title");
    if (!title) return { ok: false, error: "Job title is required." };

    const id = text(fd, "id");
    const values = {
      title,
      department: text(fd, "department").slice(0, 80),
      employmentType: text(fd, "employmentType").slice(0, 40) || "Full-time",
      location: text(fd, "location").slice(0, 120),
      experience: text(fd, "experience").slice(0, 120),
      description: text(fd, "description"),
      skills: lines(fd, "skills"),
      responsibilities: lines(fd, "responsibilities"),
      deadline: text(fd, "deadline") || null,
      sortOrder: Number(fd.get("sortOrder") || 0),
      published: fd.get("published") === "on",
      closed: fd.get("closed") === "on",
    };

    let savedId = id;
    if (id) {
      await db.update(schema.jobs).set(values).where(eq(schema.jobs.id, id));
    } else {
      // unique slug: base, then -2, -3 …
      const base = slugify(title);
      let slug = base;
      for (let n = 2; n < 50; n++) {
        const clash = await db.query.jobs.findFirst({ where: eq(schema.jobs.slug, slug), columns: { id: true } });
        if (!clash) break;
        slug = `${base}-${n}`;
      }
      const [row] = await db
        .insert(schema.jobs)
        .values({ ...values, slug })
        .returning({ id: schema.jobs.id });
      savedId = row.id;
    }
    updateTag("jobs");
    revalidatePath("/admin/jobs");
    revalidatePath("/careers");
    return { ok: true, id: savedId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed." };
  }
}

export async function deleteJob(id: string): Promise<void> {
  await requireStaff();
  await db.delete(schema.jobs).where(eq(schema.jobs.id, id));
  updateTag("jobs");
  revalidatePath("/admin/jobs");
  revalidatePath("/careers");
}

/** Quick publish/unpublish/close toggles from the jobs list. */
export async function toggleJob(id: string, field: "published" | "closed"): Promise<void> {
  await requireStaff();
  await db.update(schema.jobs).set({ [field]: sql`not ${schema.jobs[field]}` }).where(eq(schema.jobs.id, id));
  updateTag("jobs");
  revalidatePath("/admin/jobs");
  revalidatePath("/careers");
}
