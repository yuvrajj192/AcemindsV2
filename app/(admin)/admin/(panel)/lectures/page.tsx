import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { deleteLecture } from "@/lib/actions/lectures";
import { DeleteButton } from "@/components/admin/DeleteButton";

export const metadata: Metadata = { title: "Lectures", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function LecturesAdminPage() {
  const rows = await db.query.lectures.findMany({
    orderBy: asc(schema.lectures.sortOrder),
    with: { image: true },
  });
  return (
    <div className="adm-list">
      <div className="adm-list__bar">
        <p>
          {rows.length} lecture{rows.length === 1 ? "" : "s"}
        </p>
        <Link className="btn-gold btn-gold--sm" href="/admin/lectures/new">
          + Add lecture
        </Link>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>Image</th>
            <th>Title</th>
            <th>YouTube</th>
            <th>Order</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id}>
              <td>
                {l.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="tbl__thumb tbl__thumb--wide" src={l.image.url} alt="" />
                ) : (
                  <span className="tbl__noimg" aria-hidden>
                    —
                  </span>
                )}
              </td>
              <td>{l.title}</td>
              <td>{l.videoUrl ? "Linked" : "—"}</td>
              <td>{l.sortOrder}</td>
              <td>{l.published ? "Published" : "Draft"}</td>
              <td className="tbl__row-actions">
                <Link className="btn-s" href={`/admin/lectures/${l.id}`}>
                  Edit
                </Link>
                <DeleteButton action={deleteLecture.bind(null, l.id)} confirmText="Delete this lecture?" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
