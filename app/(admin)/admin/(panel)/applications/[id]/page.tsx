import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { deleteApplication } from "@/lib/actions/applications";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { ApplicationStatus } from "@/components/admin/ApplicationStatus";

export const metadata: Metadata = { title: "Application detail", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function when(d: Date): string {
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await db.query.jobApplications.findFirst({
    where: eq(schema.jobApplications.id, id),
    with: { job: true },
  });
  if (!row) notFound();

  const skills = row.skills
    ? row.skills.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  return (
    <div className="adm-list eq-detail">
      <div className="frm__top">
        <Link className="frm__back" href="/admin/applications">← Back to applications</Link>
        <span className="frm__hint">Applied {when(row.createdAt)}</span>
      </div>

      <div className="eq-card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start", justifyContent: "space-between" }}>
          <div>
            <h2 style={{ fontSize: "1.5rem", marginBottom: 4 }}>{row.name}</h2>
            <p style={{ color: "var(--muted)" }}>
              {row.position}
              {row.job ? <> · <Link href={`/admin/jobs/${row.job.id}`}>edit opening</Link></> : null}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <a className="btn-gold btn-gold--sm" href={row.resumeUrl} target="_blank" rel="noopener">
              View resume PDF
            </a>
            <a className="btn-s" href={row.resumeUrl} download={`${row.name.replace(/[^\w]+/g, "-").toLowerCase()}-resume.pdf`}>
              Download
            </a>
            <DeleteButton
              action={deleteApplication.bind(null, row.id)}
              confirmText={`Delete ${row.name}'s application and its resume?`}
              redirect="/admin/applications"
            />
          </div>
        </div>

        <div>
          <b>Status</b>
          <div style={{ marginTop: 8 }}>
            <ApplicationStatus id={row.id} status={row.status as never} />
          </div>
        </div>

        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, margin: 0 }}>
          <div><dt>Email</dt><dd><a href={`mailto:${row.email}`}>{row.email}</a></dd></div>
          <div><dt>Phone</dt><dd><a href={`tel:${row.phone}`}>{row.phone}</a></dd></div>
          <div><dt>Location</dt><dd>{row.location || "—"}</dd></div>
          <div><dt>Total experience</dt><dd>{row.experience || "—"}</dd></div>
          <div><dt>LinkedIn</dt><dd>{row.linkedin ? <a href={row.linkedin} target="_blank" rel="noopener">{row.linkedin}</a> : "—"}</dd></div>
          <div><dt>Portfolio / GitHub</dt><dd>{row.portfolio ? <a href={row.portfolio} target="_blank" rel="noopener">{row.portfolio}</a> : "—"}</dd></div>
          <div><dt>Last updated</dt><dd>{when(row.updatedAt)}</dd></div>
        </dl>

        {skills.length ? (
          <div>
            <b>Skills</b>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {skills.map((s) => <span key={s} className="pill pill--review">{s}</span>)}
            </div>
          </div>
        ) : null}

        {row.coverLetter ? (
          <div>
            <b>Cover letter</b>
            <p style={{ whiteSpace: "pre-wrap", marginTop: 8, lineHeight: 1.7 }}>{row.coverLetter}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
