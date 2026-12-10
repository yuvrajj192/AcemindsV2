import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/Sections";
import { getJobBySlug } from "@/lib/queries";
import { ApplyForm } from "./ApplyForm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) return { title: "Job not found" };
  return {
    title: `Apply · ${job.title}`,
    description: `Application form for the ${job.title} role at Ace Minds Private Tutorials.`,
    alternates: { canonical: `/careers/${job.slug}/apply` },
    robots: { index: false, follow: false },
  };
}

export default async function ApplyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) notFound();

  return (
    <>
      <PageHero
        crumb="Apply"
        title={<>Application <span className="gold">form</span></>}
        text={
          <>
            You’re applying for <b>{job.title}</b>
            {job.location ? <> · {job.location}</> : null} · {job.employmentType}
          </>
        }
        big="★"
        hand="apply now"
        crumbs={[{ href: "/careers", label: "Careers" }, { href: `/careers/${job.slug}`, label: job.title }]}
      />

      <section className="section">
        <div className="container apply-wrap">
          <ApplyForm jobId={job.id} position={job.title} />
        </div>
      </section>
    </>
  );
}
