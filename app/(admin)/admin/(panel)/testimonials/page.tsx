import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { deleteReview, reorderReviews } from "@/lib/actions/reviews";
import { deleteVideoStory, reorderVideoStories } from "@/lib/actions/videoStories";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { DragTable } from "@/components/admin/DragTable";

export const metadata: Metadata = { title: "Testimonials", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TestimonialsAdminPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  const tab = t === "stories" ? "stories" : "reviews";
  const [reviews, stories] = await Promise.all(
    tab === "stories"
      ? [
          Promise.resolve([]),
          db.query.videoStories.findMany({ orderBy: [asc(schema.videoStories.sortOrder), asc(schema.videoStories.createdAt)] }),
        ]
      : [db.query.reviews.findMany({ orderBy: [asc(schema.reviews.sortOrder), asc(schema.reviews.createdAt)] }), Promise.resolve([])]
  );

  return (
    <div className="adm-list">
      <div className="adm-tabs">
        <Link className={tab === "stories" ? "adm-tabs__link active" : "adm-tabs__link"} href="/admin/testimonials?t=stories">
          Video stories
        </Link>
        <Link className={tab === "reviews" ? "adm-tabs__link active" : "adm-tabs__link"} href="/admin/testimonials">
          Text reviews
        </Link>
      </div>

      {tab === "stories" ? (
        <>
          <div className="adm-list__bar">
            <p>
              {stories.length} video stor{stories.length === 1 ? "y" : "ies"} · drag the ⠿ handle to reposition · shown on Home,
              Results &amp; Testimonials
            </p>
            <Link className="btn-gold btn-gold--sm" href="/admin/testimonials/videos/new">
              + Add video story
            </Link>
          </div>
          <DragTable
            headers={["Name", "Batch", "Headline", "Video", "Status", ""]}
            emptyText="No video stories yet — add one to play student videos on the site."
            onReorder={reorderVideoStories}
            rows={stories.map((s) => {
              const yt = s.videoUrl.includes("youtube.com/embed/")
                ? s.videoUrl.split("/embed/")[1]?.split(/[?&]/)[0]
                : null;
              const uploaded = !yt && /^https:\/\//.test(s.videoUrl);
              return {
                id: s.id,
                cells: [
                  s.name,
                  s.batch || "—",
                  s.headline || "—",
                  yt ? (
                    <a key="v" href={`https://www.youtube.com/watch?v=${yt}`} target="_blank" rel="noopener">
                      YouTube ↗
                    </a>
                  ) : uploaded ? (
                    <a key="v" href={s.videoUrl} target="_blank" rel="noopener">
                      Uploaded file ↗
                    </a>
                  ) : (
                    <span key="v" style={{ opacity: 0.55 }}>
                      {s.videoUrl || "—"}
                    </span>
                  ),
                  s.published ? "Published" : "Draft",
                  <div className="tbl__row-actions" key="a">
                    <Link className="btn-s" href={`/admin/testimonials/videos/${s.id}`}>
                      Edit
                    </Link>
                    <DeleteButton action={deleteVideoStory.bind(null, s.id)} confirmText="Delete this video story?" />
                  </div>,
                ],
              };
            })}
          />
        </>
      ) : (
        <>
          <div className="adm-list__bar">
            <p>
              {reviews.length} testimonial{reviews.length === 1 ? "" : "s"} · drag the ⠿ handle to reposition
            </p>
            <Link className="btn-gold btn-gold--sm" href="/admin/testimonials/new">
              + Add testimonial
            </Link>
          </div>
          <DragTable
            headers={["Name", "Role / line", "Review", "Status", ""]}
            emptyText="No testimonials yet."
            onReorder={reorderReviews}
            rows={reviews.map((r) => ({
              id: r.id,
              cells: [
                r.name,
                r.role,
                r.body.length > 90 ? `${r.body.slice(0, 90)}…` : r.body,
                r.published ? "Published" : "Draft",
                <div className="tbl__row-actions" key="a">
                  <Link className="btn-s" href={`/admin/testimonials/${r.id}`}>
                    Edit
                  </Link>
                  <DeleteButton action={deleteReview.bind(null, r.id)} confirmText="Delete this testimonial?" />
                </div>,
              ],
            }))}
          />
        </>
      )}
    </div>
  );
}
