import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { StoredEducationEntry, StoredWorkEntry } from "@/lib/db/schema";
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

function fmtMonth(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [y, m] = ym.split("-");
  return `${names[parseInt(m, 10) - 1]} ${y}`;
}

function asEntries<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

const labelStyle: CSSProperties = { fontSize: "0.78rem", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" };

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
  const workEntries = asEntries<StoredWorkEntry>(row.experienceEntries);
  const eduEntries = asEntries<StoredEducationEntry>(row.educationEntries);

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
          <div><dt>Employment status</dt><dd>{row.employmentStatus || "—"}</dd></div>
          <div><dt>Total experience</dt><dd>{row.experience || "—"}</dd></div>
          <div><dt>Current company</dt><dd>{row.company || "—"}</dd></div>
          <div><dt>Current designation</dt><dd>{row.designation || "—"}</dd></div>
          <div><dt>Notice period</dt><dd>{row.noticePeriod || "—"}</dd></div>
          <div><dt>Expected CTC</dt><dd>{row.expectedCtc || "—"}</dd></div>
          <div><dt>Current CTC</dt><dd>{row.currentCtc || "—"}</dd></div>
          <div><dt>LinkedIn</dt><dd>{row.linkedin ? <a href={row.linkedin} target="_blank" rel="noopener">{row.linkedin}</a> : "—"}</dd></div>
          <div><dt>Portfolio / GitHub</dt><dd>{row.portfolio ? <a href={row.portfolio} target="_blank" rel="noopener">{row.portfolio}</a> : "—"}</dd></div>
          <div><dt>Last updated</dt><dd>{when(row.updatedAt)}</dd></div>
        </dl>

        {workEntries.length ? (
          <div>
            <b style={labelStyle}>Work experience</b>
            <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
              {workEntries.map((w, i) => (
                <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px", background: "var(--cream-50)" }}>
                  <div style={{ fontWeight: 800 }}>{w.title}{w.company ? <> · {w.company}</> : null}</div>
                  <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: 3 }}>
                    {[w.type, `${fmtMonth(w.start)} – ${w.current ? "Present" : fmtMonth(w.end)}`].filter(Boolean).join(" · ")}
                  </div>
                  {w.skills ? <div style={{ fontSize: "0.85rem", marginTop: 4 }}><b>Skills:</b> {w.skills}</div> : null}
                  {w.responsibilities ? (
                    <p style={{ whiteSpace: "pre-wrap", fontSize: "0.9rem", lineHeight: 1.6, margin: "8px 0 0" }}>{w.responsibilities}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {eduEntries.length ? (
          <div>
            <b style={labelStyle}>Education</b>
            <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
              {eduEntries.map((d, i) => (
                <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px", background: "var(--cream-50)" }}>
                  <div style={{ fontWeight: 800 }}>{d.qualification}{d.specialization ? <> · {d.specialization}</> : null}</div>
                  <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: 3 }}>
                    {[d.college, [d.startYear, d.current ? "Present" : d.gradYear].filter(Boolean).join("–")].filter(Boolean).join(" · ")}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {row.technicalSkills ? (
          <div>
            <b style={labelStyle}>Technical skills</b>
            <p style={{ marginTop: 6 }}>{row.technicalSkills}</p>
          </div>
        ) : null}

        {row.certifications ? (
          <div>
            <b style={labelStyle}>Certifications</b>
            <p style={{ marginTop: 6 }}>{row.certifications}</p>
          </div>
        ) : null}

        {skills.length ? (
          <div>
            <b style={labelStyle}>Key skills</b>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {skills.map((s) => <span key={s} className="pill pill--review">{s}</span>)}
            </div>
          </div>
        ) : null}

        {row.coverLetter ? (
          <div>
            <b style={labelStyle}>Cover letter</b>
            <p style={{ whiteSpace: "pre-wrap", marginTop: 8, lineHeight: 1.7 }}>{row.coverLetter}</p>
          </div>
        ) : null}

        {row.additionalInfo ? (
          <div>
            <b style={labelStyle}>Additional information</b>
            <p style={{ whiteSpace: "pre-wrap", marginTop: 8, lineHeight: 1.7 }}>{row.additionalInfo}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
