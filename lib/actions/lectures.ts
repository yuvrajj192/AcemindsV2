"use server";

import { revalidatePath } from "next/cache";
import { updateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSession } from "@/lib/session";
import { toYouTubeEmbed } from "@/lib/youtube";

async function requireStaff() {
  const user = await getSession();
  if (!user) throw new Error("Not signed in.");
  return user;
}

function text(fd: FormData, key: string, fallback = "") {
  return String(fd.get(key) ?? fallback).trim();
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

export async function saveLecture(fd: FormData): Promise<SaveResult> {
  try {
    await requireStaff();
    const title = text(fd, "title");
    const mediaId = text(fd, "mediaId");
    if (!title) return { ok: false, error: "Title is required." };
    if (!mediaId) return { ok: false, error: "Template image is required." };

    const rawVideo = text(fd, "videoUrl");

    const values = {
      mediaId,
      title,
      subtitle: text(fd, "subtitle").slice(0, 160),
      badge: text(fd, "badge").slice(0, 40),
      videoUrl: rawVideo ? toYouTubeEmbed(rawVideo) : "",
      sortOrder: Number(fd.get("sortOrder") || 0),
      published: fd.get("published") === "on",
    };

    const id = text(fd, "id");
    let savedId = id;
    if (id) {
      await db.update(schema.lectures).set(values).where(eq(schema.lectures.id, id));
    } else {
      const [row] = await db.insert(schema.lectures).values(values).returning({ id: schema.lectures.id });
      savedId = row.id;
    }
    updateTag("lectures");
    revalidatePath("/admin/lectures");
    revalidatePath("/");
    return { ok: true, id: savedId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed." };
  }
}

export async function deleteLecture(id: string): Promise<void> {
  await requireStaff();
  await db.delete(schema.lectures).where(eq(schema.lectures.id, id));
  updateTag("lectures");
  revalidatePath("/admin/lectures");
  revalidatePath("/");
}
