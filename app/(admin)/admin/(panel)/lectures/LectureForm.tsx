"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ImagePicker, type PickedMedia } from "@/components/admin/ImagePicker";
import { saveLecture } from "@/lib/actions/lectures";

type LectureRow = {
  id: string;
  mediaId: string | null;
  imageUrl: string | null;
  title: string;
  subtitle: string;
  badge: string;
  videoUrl: string;
  sortOrder: number;
  published: boolean;
};

export function LectureForm({ initial }: { initial: LectureRow | null }) {
  const router = useRouter();
  const [img, setImg] = useState<PickedMedia | null>(
    initial?.mediaId && initial.imageUrl ? { id: initial.mediaId, url: initial.imageUrl } : null
  );
  const [err, setErr] = useState("");
  const [pending, startTransition] = useTransition();

  const onSubmit = (fd: FormData) => {
    setErr("");
    fd.set("mediaId", img?.id ?? "");
    if (initial) fd.set("id", initial.id);
    startTransition(async () => {
      const res = await saveLecture(fd);
      if (!res.ok) setErr(res.error);
      else router.push("/admin/lectures");
    });
  };

  return (
    <form className="frm" action={onSubmit}>
      <div className="frm__top">
        <Link className="frm__back" href="/admin/lectures">← Back to lectures</Link>
        <span className="frm__hint">{initial ? "Editing lecture" : "New lecture"}</span>
      </div>
      {err ? <p className="frm__err">{err}</p> : null}
      <div className="frm__grid">
        <label className="frm__field frm__field--full">
          <span>Title *</span>
          <input name="title" defaultValue={initial?.title} placeholder="Equation of Trajectory" required />
        </label>
        <label className="frm__field">
          <span>Subtitle</span>
          <input name="subtitle" defaultValue={initial?.subtitle} placeholder="Projectile motion · JEE / NEET" maxLength={160} />
        </label>
        <label className="frm__field">
          <span>Badge (optional)</span>
          <input name="badge" defaultValue={initial?.badge} placeholder="Physics" maxLength={40} />
        </label>
        <label className="frm__field frm__field--full">
          <span>YouTube link (opens the player when the card is clicked)</span>
          <input name="videoUrl" defaultValue={initial?.videoUrl} placeholder="https://www.youtube.com/watch?v=… or https://youtu.be/…" />
        </label>
        <label className="frm__field">
          <span>Sort order</span>
          <input name="sortOrder" type="number" defaultValue={initial?.sortOrder ?? 0} />
        </label>
        <div className="frm__field">
          <span className="frm__checks">
            <label>
              <input name="published" type="checkbox" defaultChecked={initial ? initial.published : true} /> Published
            </label>
          </span>
        </div>
        <div className="frm__field frm__field--full">
          <ImagePicker value={img} onChange={setImg} label="Template image (16:9)" aspect={16 / 9} aspectLabel="16:9" />
        </div>
      </div>
      <div className="frm__actions">
        <button className="btn-gold btn-gold--sm" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
