import type { Metadata } from "next";
import Link from "next/link";
import { getAdminJobs } from "@/lib/admin-queries";
import { deleteJob } from "@/lib/actions/jobs";
import { DeleteButton } from "@/components/admin/DeleteButton";

export const metadata: Metadata = { title: "Careers · Jobs", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function when(d: Date): string {
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default async function JobsAdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const rows = await getAdminJobs(q);

  return (
    <div className="adm-list">
      <div className="adm-list__bar">
        <p>
          {rows.length} opening{rows.length === 1 ? "" : "s"}
          {q ? ` matching “${q}”` : ""}
        </p>
        <Link className="btn-gold btn-gold--sm" href="/admin/jobs/new">
          + Add job
        </Link>
      </div>
      <form className="eq-search" method="get">
        <input name="q" defaultValue={q} placeholder="Search title or department…" />
        <button className="btn-s" type="submit">Search</button>
        {q ? <Link className="btn-s" href="/admin/jobs">Clear</Link> : null}
      </form>
      <table className="tbl">
        <thead>
          <tr>
            <th>Title</th>
            <th>Department</th>
            <th>Type</th>
            <th>Deadline</th>
            <th>Apps</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((j) => (
            <tr key={j.id}>
              <td>
                <Link href={`/admin/jobs/${j.id}`}>{j.title}</Link>
                <small style={{ display: "block", color: "var(--muted)" }}>{j.location || "—"}</small>
              </td>
              <td>{j.department || "—"}</td>
              <td>{j.employmentType}</td>
              <td>{j.deadline ? when(new Date(j.deadline)) : "—"}</td>
              <td>{j.applications}</td>
              <td>
                {j.closed ? (
                  <span className="pill pill--rejected">Closed</span>
                ) : j.published ? (
                  <span className="pill pill--live">Live</span>
                ) : (
                  <span className="pill pill--new">Draft</span>
                )}
              </td>
              <td className="tbl__row-actions">
                <Link className="btn-s" href={`/admin/jobs/${j.id}`}>
                  Edit
                </Link>
                <Link className="btn-s" href={`/admin/applications?job=${j.id}`}>
                  Applications
                </Link>
                <DeleteButton action={deleteJob.bind(null, j.id)} confirmText="Delete this job opening?" />
              </td>
            </tr>
          ))}
          {!rows.length ? (
            <tr>
              <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                {q ? "No jobs match your search." : "No job openings yet — create the first one."}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
