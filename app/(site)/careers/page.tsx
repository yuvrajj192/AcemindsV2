import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/Reveal";
import { CtaBand, PageHero } from "@/components/Sections";
import { Icon } from "@/components/Icons";
import { getJobs } from "@/lib/queries";

export const metadata: Metadata = {
  alternates: { canonical: "/careers" },
  title: "Careers · Teach & work at Ace Minds",
  description:
    "Open roles at Ace Minds Private Tutorials — faculty, counsellors and staff positions for an IIT alumni-run coaching institute. Apply online with your resume.",
};

function fmtDeadline(d: string | null): string | null {
  if (!d) return null;
  const dt = new Date(`${d}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

export default async function CareersPage() {
  const jobs = await getJobs();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: jobs.map((j, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "JobPosting",
        title: j.title,
        description: j.description,
        datePosted: undefined,
        employmentType: j.employmentType.toUpperCase().replace(/-/g, "_"),
        hiringOrganization: { "@type": "Organization", name: "Ace Minds Private Tutorials" },
        jobLocation: {
          "@type": "Place",
          address: { "@type": "PostalAddress", addressLocality: j.location || "Nashik, Maharashtra", addressCountry: "IN" },
        },
        ...(j.deadline ? { validThrough: j.deadline } : {}),
      },
    })),
  };

  return (
    <>
      <PageHero
        crumb="Careers"
        title={<>Build futures <span className="gold">with us</span></>}
        text="Join an IIT alumni-run team that keeps batches small and teaching personal. Open roles across academics, counselling and operations."
        big="★"
        hand="we're hiring"
      />

      <section className="section">
        <div className="container">
          {jobs.length === 0 ? (
            <Reveal className="help-card" style={{ maxWidth: 640, margin: "0 auto", textAlign: "center", padding: "46px 34px" }}>
              <span className="eyebrow">No open roles right now</span>
              <h2 className="display section-title" style={{ justifyContent: "center" }}>
                We’re not hiring <span className="tag">at the moment</span>
              </h2>
              <p style={{ color: "var(--ink-soft)", margin: "0 auto 22px", maxWidth: 460 }}>
                Every position we post appears here first. Leave your resume anyway — when a seat opens on
                our faculty or counselling team, we reach out to candidates from our list before advertising.
              </p>
              <Link className="btn btn-gold" href="/contact">
                <Icon.mail /> Send us your resume
              </Link>
            </Reveal>
          ) : (
            <>
              <Reveal style={{ textAlign: "center", marginBottom: 40 }}>
                <span className="eyebrow">{jobs.length} open position{jobs.length === 1 ? "" : "s"}</span>
                <h2 className="display section-title" style={{ justifyContent: "center" }}>
                  Find your <span className="tag">next role</span>
                </h2>
              </Reveal>

              <div className="job-list">
                {jobs.map((j) => {
                  const deadline = fmtDeadline(j.deadline);
                  return (
                    <Reveal key={j.slug} className="job-card">
                      <div className="job-card__head">
                        <div>
                          <span className="eyebrow">{j.department || "Ace Minds"}</span>
                          <h3>{j.title}</h3>
                        </div>
                        <Link className="btn btn-gold btn-sm" href={`/careers/${j.slug}`}>Apply Now</Link>
                      </div>

                      <ul className="job-meta">
                        <li><Icon.pin /> {j.location || "On-site"}</li>
                        <li><Icon.clock /> {j.employmentType}</li>
                        <li><Icon.users /> {j.experience || "Experience as required"}</li>
                        {deadline ? <li><Icon.clipboard /> Apply by {deadline}</li> : null}
                      </ul>

                      {j.description ? <p className="job-card__desc">{j.description}</p> : null}

                      {j.skills.length ? (
                        <div className="job-chips">
                          {j.skills.map((s) => <span key={s} className="job-chip">{s}</span>)}
                        </div>
                      ) : null}

                      {j.responsibilities.length ? (
                        <ul className="tick-list" style={{ marginTop: 16 }}>
                          {j.responsibilities.slice(0, 4).map((r) => <li key={r}>{r}</li>)}
                        </ul>
                      ) : null}

                      <div className="job-card__foot">
                        <Link className="btn btn-ghost btn-sm" href={`/careers/${j.slug}`}>
                          View details <Icon.arrow />
                        </Link>
                      </div>
                    </Reveal>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      <CtaBand />
      {jobs.length ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} /> : null}
    </>
  );
}
