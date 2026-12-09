import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/Reveal";
import { CtaBand, PageHero } from "@/components/Sections";
import { Icon } from "@/components/Icons";
import { getJobBySlug } from "@/lib/queries";
import { ApplyForm } from "./ApplyForm";

export const dynamic = "force-dynamic";

function fmtDeadline(d: string | null): string | null {
  if (!d) return null;
  const dt = new Date(`${d}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) return { title: "Job not found" };
  return {
    title: `${job.title} · Careers`,
    description: job.description.slice(0, 180) || `${job.title} at Ace Minds Private Tutorials — apply online.`,
    alternates: { canonical: `/careers/${job.slug}` },
    robots: { index: false, follow: true },
  };
}

export default async function JobPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) notFound();

  const deadline = fmtDeadline(job.deadline);
  const closed = job.closed;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.description,
    employmentType: job.employmentType.toUpperCase().replace(/-/g, "_"),
    hiringOrganization: { "@type": "Organization", name: "Ace Minds Private Tutorials", url: "https://aceminds.in" },
    jobLocation: {
      "@type": "Place",
      address: { "@type": "PostalAddress", addressLocality: job.location || "Nashik, Maharashtra", addressCountry: "IN" },
    },
    ...(deadline ? { validThrough: job.deadline } : {}),
  };

  return (
    <>
      <PageHero
        crumb={job.title}
        title={<>{job.title.split(" ").slice(0, -1).join(" ")} <span className="gold">{job.title.split(" ").slice(-1)}</span></>}
        text={job.description || `${job.title} at Ace Minds — an IIT alumni-run coaching institute.`}
        big="★"
        hand={closed ? "position closed" : "apply now"}
        crumbs={[{ href: "/careers", label: "Careers" }]}
      />

      <section className="section">
        <div className="container job-detail">
          <Reveal className="job-detail__main">
            <div className="job-detail__head">
              <div>
                <span className="eyebrow">{job.department || "Ace Minds"}</span>
                <h2 className="display section-title">{job.title}</h2>
              </div>
              {closed ? (
                <span className="pill pill--rejected" style={{ fontSize: 13, padding: "7px 16px" }}>Position closed</span>
              ) : (
                <a className="btn btn-gold" href="#apply">Apply Now</a>
              )}
            </div>

            <ul className="job-meta">
              <li><Icon.pin /> {job.location || "On-site"}</li>
              <li><Icon.clock /> {job.employmentType}</li>
              <li><Icon.users /> {job.experience || "Experience as required"}</li>
              {deadline ? <li><Icon.clipboard /> Apply by {deadline}</li> : null}
            </ul>

            {job.description ? (
              <>
                <h3>About the role</h3>
                <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.8, color: "var(--ink-soft)" }}>{job.description}</p>
              </>
            ) : null}

            {job.responsibilities.length ? (
              <>
                <h3>Responsibilities</h3>
                <ul className="tick-list">
                  {job.responsibilities.map((r) => <li key={r}>{r}</li>)}
                </ul>
              </>
            ) : null}

            {job.skills.length ? (
              <>
                <h3>Skills we’re looking for</h3>
                <div className="job-chips">
                  {job.skills.map((s) => <span key={s} className="job-chip">{s}</span>)}
                </div>
              </>
            ) : null}

            <div className="help-card" style={{ marginTop: 30 }}>
              <h4>Not the right role yet?</h4>
              <p>Send your resume anyway — we build our hiring list from real applicants first.</p>
              <Link className="btn btn-ghost btn-sm" href="/careers">See all open roles</Link>
            </div>
          </Reveal>

          <Reveal className="job-detail__side">
            <div className="job-apply-card" id="apply">
              <h3>Apply for this role</h3>
              <p>Fill the form below — your resume PDF can prefill most of it automatically.</p>
              {closed ? (
                <p className="frm__err">This position is closed — applications are not being accepted.</p>
              ) : (
                <ApplyForm jobId={job.id} position={job.title} />
              )}
            </div>
          </Reveal>
        </div>
      </section>

      <CtaBand />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}
