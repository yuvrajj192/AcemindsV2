import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { LectureForm } from "../LectureForm";

export default async function EditLecturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await db.query.lectures.findFirst({ where: eq(schema.lectures.id, id), with: { image: true } });
  if (!row) notFound();
  return (
    <LectureForm
      initial={{
        id: row.id,
        mediaId: row.mediaId,
        imageUrl: row.image?.url ?? null,
        title: row.title,
        subtitle: row.subtitle,
        badge: row.badge,
        videoUrl: row.videoUrl,
        sortOrder: row.sortOrder,
        published: row.published,
      }}
    />
  );
}
