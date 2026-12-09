import type { Metadata } from "next";
import Link from "next/link";
import { getApplications, getApplicationCounts, type ApplicationStatus } from "@/lib/actions/applications";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { deleteApplication } from "@/lib/actions/applications";
import { db, schema } from "@/lib/db";
import { asc } from "drizzle-orm";

export const metadata: Metadata = { title: "Applications", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TABS: [string, string][] = [
  ["all", "All"],
  ["new", "New"],
  ["review", "Under Review"],
  ["shortlisted", "Shortlisted"],
  ["interview", "Interview"],
  ["selected", "Selected"],
  ["rejected", "Rejected"],
];

const PILL: Record<string, string> = {
  new: "pill--new",
  review: "pill--review",
  shortlisted: "pill--shortlisted",
  interview: "pill--interview",
  selected: "pill--selected",
  rejected: "pill--rejected",
};

const LABEL: Record<string, string> = {
  new: "New",
  review: "Under Review",
  shortlisted: "Shortlisted",
  interview: "Interview Scheduled",
  selected: "Selected",
  rejected: "Rejected",
};

function when(d: Date): string {
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default async function ApplicationsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; job?: string }>;
}) {
  const { status = "", q = "", job = "" } = await searchParams;
  const [rows, counts, jobs] = await Promise.all([
    getApplications({ status, q, job }),
    getApplicationCounts(),
    db.query.jobs.findMany({ orderBy: asc(schema.jobs.title), columns: { id: true, title: true } }),
  ]);
  const jobTitle = jobs.find((j) => j.id === job)?.title;

  const base = "/admin/applications";
  const link = (s: string) => {
    const p = new URLSearchParams();
    if (s && s !== "all") p.set("status", s);
    if (q) p.set("q", q);
    if (job) p.set("job", job);
    const qs = p.toString();
    return qs ? `${base}?${qs}` : base;
  };

  return (
    <div className="adm-list">
      <div className="adm-list__bar">
        <p>
          {counts.all} application{counts.all === 1 ? "" : "s"}
          {counts.new ? <b className="eq-newbadge">{counts.new} new</b> : null}
          {jobTitle ? <span className="eq-filtered"> · {jobTitle}</span> : null}
          {status || q ? <span className="eq-filtered"> · filtered view</span> : null}
        </p>
        <div className="eq-bar-actions">
          <form className="eq-search" action={base} method="get">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            {job ? <input type="hidden" name="job" value={job} /> : null}
            <input name="q" defaultValue={q} placeholder="Search candidate, email, phone, position…" aria-label="Search applications" />
            <button className="btn-s" type="submit">Search</button>
            {q || status || job ? <Link className="btn-s" href={base}>Clear</Link> : null}
          </form>
          <form className="eq-search" action={base} method="get">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            {q ? <input type="hidden" name="q" value={q} /> : null}
            <select name="job" defaultValue={job} aria-label="Filter by position">
              <option value="">All positions</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>{j.title}</option>
              ))}
            </select>
            <button className="btn-s" type="submit">Filter</button>
          </form>
        </div>
      </div>

      <nav className="eq-tabs" aria-label="Filter by status">
        {TABS.map(([k, label]) => (
          <Link key={k} href={link(k)} className={`eq-tab${(status || "all") === k ? " is-on" : ""}`}>
            {label} <b>{counts[k] ?? 0}</b>
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="adm-empty">
          {counts.all === 0
            ? "No applications yet — candidates who apply from the Careers page land here with their resume attached."
            : "No applications match this filter."}
        </p>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Received</th>
              <th>Candidate</th>
              <th>Position</th>
              <th>Contact</th>
              <th>Experience</th>
              <th>Status</th>
              <th>Resume</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="eq-when">{when(a.createdAt)}</td>
                <td>
                  <Link className="eq-name" href={`/admin/applications/${a.id}`}>{a.name}</Link>
                  {a.location ? <span className="eq-email">{a.location}</span> : null}
                </td>
                <td>{a.position}</td>
                <td>
                  <a className="eq-email" href={`mailto:${a.email}`}>{a.email}</a>
                  <span className="eq-email">{a.phone}</span>
                </td>
                <td>{a.experience || "—"}</td>
                <td><span className={`pill ${PILL[a.status] ?? ""}`}>{LABEL[a.status] ?? a.status}</span></td>
                <td>
                  <a className="btn-s" href={a.resumeUrl} target="_blank" rel="noopener">View PDF</a>
                </td>
                <td className="tbl__row-actions">
                  <Link className="btn-s" href={`/admin/applications/${a.id}`}>Open</Link>
                  <DeleteButton
                    action={deleteApplication.bind(null, a.id)}
                    confirmText={`Delete ${a.name}'s application and its resume?`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
