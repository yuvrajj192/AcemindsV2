"use server";

import { revalidatePath, updateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isYouTubeUrl, toYouTubeEmbed } from "@/lib/youtube";
import { presignUpload, deleteObject, publicUrlFor } from "@/lib/r2";
import { randomUUID } from "crypto";

const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};
const MAX_VIDEO_BYTES = 300 * 1024 * 1024; // 300 MB

async function requireStaff() {
  const user = await getSession();
  if (!user) throw new Error("Not signed in.");
  return user;
}

function text(fd: FormData, key: string, fallback = "") {
  return String(fd.get(key) ?? fallback).trim();
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };
export type VideoTicket =
  | { ok: true; key: string; uploadUrl: string; publicUrl: string }
  | { ok: false; error: string };

/** Presigned PUT for a story video file — the browser uploads straight to R2. */
export async function requestStoryVideoUpload(filename: string, mimeType: string, size: number): Promise<VideoTicket> {
  try {
    await requireStaff();
    const ext = VIDEO_TYPES[mimeType] || (filename.toLowerCase().match(/\.(mp4|webm|mov)$/) || [])[1];
    if (!ext) return { ok: false, error: "Use an MP4, WebM or MOV video file." };
    if (!size || size > MAX_VIDEO_BYTES) return { ok: false, error: "Video must be 300 MB or smaller." };
    const month = new Date().toISOString().slice(0, 7);
    const key = `stories/${month}/${randomUUID()}.${ext}`;
    const uploadUrl = await presignUpload(key, mimeType || `video/${ext}`);
    return { ok: true, key, uploadUrl, publicUrl: publicUrlFor(key) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Upload failed." };
  }
}

export async function saveVideoStory(fd: FormData): Promise<SaveResult> {
  try {
    await requireStaff();
    const name = text(fd, "name");
    const batch = text(fd, "batch");
    const headline = text(fd, "headline");
    const rawVideo = text(fd, "videoUrl");
    const videoKey = text(fd, "videoKey"); // set by the client after uploading a file
    const coverId = text(fd, "coverId");
    if (!name) return { ok: false, error: "Student name is required." };

    const id = text(fd, "id");
    const prev = id ? await db.query.videoStories.findFirst({ where: eq(schema.videoStories.id, id) }) : null;

    // direct uploaded file (client already PUT it to R2) OR a YouTube link.
    // Editing without picking a new file keeps whatever the story already plays —
    // only a brand-new story has no video to fall back to.
    let videoUrl: string;
    if (videoKey) {
      videoUrl = publicUrlFor(videoKey);
    } else if (rawVideo && isYouTubeUrl(rawVideo)) {
      videoUrl = toYouTubeEmbed(rawVideo);
    } else if (rawVideo && /^https:\/\/.+\.(mp4|webm|mov)(\?.*)?$/i.test(rawVideo)) {
      videoUrl = rawVideo;
    } else if (prev?.videoUrl) {
      videoUrl = prev.videoUrl;
    } else {
      return { ok: false, error: "Upload a video file or paste a valid YouTube link." };
    }

    const lines = text(fd, "lines")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    // the key that actually backs the resolved URL ("" for YouTube / pasted links)
    const finalVideoKey = videoKey || (prev && videoUrl === prev.videoUrl ? prev.videoKey : "");

    const values = {
      name,
      batch,
      headline,
      designation: text(fd, "designation").slice(0, 140),
      lines,
      videoUrl,
      videoKey: finalVideoKey,
      coverId: coverId || null,
      sortOrder: Number(fd.get("sortOrder") || 0),
      published: fd.get("published") === "on",
    };

    let savedId = id;
    if (id) {
      // NOTE: a replaced video file is intentionally left in R2 — pages that
      // were already open still reference the old URL, and deleting it right
      // away made those players show a blank/404 video. Only deleting the
      // story itself (deleteVideoStory) removes its current file.
      await db.update(schema.videoStories).set(values).where(eq(schema.videoStories.id, id));
    } else {
      const [row] = await db.insert(schema.videoStories).values(values).returning({ id: schema.videoStories.id });
      savedId = row.id;
    }
    updateTag("video-stories");
    revalidatePath("/admin/testimonials");
    revalidatePath("/");
    revalidatePath("/results");
    revalidatePath("/testimonials");
    return { ok: true, id: savedId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Save failed." };
  }
}

export async function deleteVideoStory(id: string): Promise<void> {
  await requireStaff();
  const row = await db.query.videoStories.findFirst({ where: eq(schema.videoStories.id, id) });
  await db.delete(schema.videoStories).where(eq(schema.videoStories.id, id));
  if (row?.videoKey) {
    try {
      await deleteObject(row.videoKey);
    } catch {
      /* best effort */
    }
  }
  updateTag("video-stories");
  revalidatePath("/admin/testimonials");
  revalidatePath("/");
  revalidatePath("/results");
  revalidatePath("/testimonials");
}

/* Persist a drag-reposition: ids in display order → consecutive sort_order 0..n-1 */
export async function reorderVideoStories(ids: string[]): Promise<void> {
  await requireStaff();
  await db.transaction(async (tx) => {
    for (let i = 0; i < ids.length; i++) {
      await tx.update(schema.videoStories).set({ sortOrder: i }).where(eq(schema.videoStories.id, ids[i]));
    }
  });
  updateTag("video-stories");
  revalidatePath("/admin/testimonials");
  revalidatePath("/");
  revalidatePath("/results");
  revalidatePath("/testimonials");
}
