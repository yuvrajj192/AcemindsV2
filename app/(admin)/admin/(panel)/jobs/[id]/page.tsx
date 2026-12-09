import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { JobForm } from "../JobForm";

export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await db.query.jobs.findFirst({ where: eq(schema.jobs.id, id) });
  if (!row) notFound();
  return (
    <JobForm
      initial={{
        id: row.id,
        title: row.title,
        department: row.department,
        employmentType: row.employmentType,
        location: row.location,
        experience: row.experience,
        description: row.description,
        skills: row.skills ?? [],
        responsibilities: row.responsibilities ?? [],
        deadline: row.deadline,
        sortOrder: row.sortOrder,
        published: row.published,
        closed: row.closed,
      }}
    />
  );
}
