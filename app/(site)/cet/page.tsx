import type { Metadata } from "next";
import { EnquiryForm } from "@/components/EnquiryForm";
import { TopperCard } from "@/components/Cards";
import { Reveal } from "@/components/Reveal";
import { SectionHead } from "@/components/Sections";
import { getCourses, getToppers } from "@/lib/queries";

export const metadata: Metadata = {
  alternates: { canonical: "/cet" },
  title: "MHT-CET Coaching & Free Counselling",
  description: "Book a free 30-minute MHT-CET counselling session with Ace Minds mentors and see our CET results.",
};

export default async function CetLandingPage() {
  const [courses, toppers] = await Promise.all([getCourses(), getToppers()]);
  const list = toppers.filter((t) => t.cat === "cet").slice(0, 8);
  return (
    <>
      <section className="section section-cream" id="counselling">
        <div className="container contact-grid">
          <Reveal>
            <span className="eyebrow">Free counselling</span>
            <h2 className="display section-title">Confused about <span className="tag">MHT-CET preparation?</span></h2>
            <p className="lead-p">Our mentors have helped thousands of families choose the right stream, exam and batch. Book a free 30-minute session — in person or on a call.</p>
            <div className="feature-list">
              {[
                ["Stream & exam selection", "Based on aptitude, interest and career goals."],
                ["Study plan", "A month-by-month plan for the student's current class."],
                ["Fee & batch planning", "Understand the fee structure and pick the right batch."],
              ].map(([t, d], i) => <div className="feature" key={t}><span className="ico">{i + 1}</span><div><h4>{t}</h4><p>{d}</p></div></div>)}
            </div>
          </Reveal>
          <Reveal className="form-card">
            <h3 style={{ fontSize: "1.6rem" }}>Book a counselling session</h3>
            <EnquiryForm id="cet" source="counselling" cta="Book my session" courses={courses} />
          </Reveal>
        </div>
      </section>

      {list.length > 0 && (
        <section className="section section-navy on-dark">
          <div className="container">
            <SectionHead eyebrow="Results" title={<>Our MHT-CET <span className="gold">toppers</span></>} text="MHT-CET rankers from our batches, year after year." />
            <Reveal stagger className="wall-grid">{list.map((t) => <TopperCard key={t.name + t.year} t={t} />)}</Reveal>
          </div>
        </section>
      )}
    </>
  );
}
