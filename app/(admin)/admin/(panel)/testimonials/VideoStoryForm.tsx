"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { saveVideoStory, requestStoryVideoUpload } from "@/lib/actions/videoStories";
import { ImagePicker, type PickedMedia } from "@/components/admin/ImagePicker";
import { Icon } from "@/components/Icons";

type VideoStoryRow = {
  id: string;
  name: string;
  batch: string;
  headline: string;
  designation: string;
  lines: string[];
  videoUrl: string;
  coverId: string | null;
  coverUrl: string | null;
  sortOrder: number;
  published: boolean;
};

const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export function VideoStoryForm({ initial }: { initial: VideoStoryRow | null }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [pending, startTransition] = useTransition();

  // cover (media library) + video file
  const [cover, setCover] = useState<PickedMedia | null>(
    initial?.coverId && initial.coverUrl ? { id: initial.coverId, url: initial.coverUrl } : null
  );
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // live preview fields
  const [name, setName] = useState(initial?.name ?? "");
  const [batch, setBatch] = useState(initial?.batch ?? "");
  const [headline, setHeadline] = useState(initial?.headline ?? "");
  const [lines, setLines] = useState(initial?.lines.join("\n") ?? "");
  const [youtube, setYoutube] = useState(
    initial?.videoUrl.includes("youtube") ? initial.videoUrl : ""
  );

  const isDirect = !!initial && !initial.videoUrl.includes("youtube");
  const hasVideo = !!videoFile || isDirect || !!youtube;

  useEffect(() => {
    if (!videoFile) {
      setVideoPreview("");
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErr("");
    const f = e.target.files?.[0] ?? null;
    if (!f) {
      setVideoFile(null);
      return;
    }
    const okType = ["video/mp4", "video/webm", "video/quicktime"].includes(f.type) || /\.(mp4|webm|mov)$/i.test(f.name);
    if (!okType) {
      setErr("Please choose an MP4, WebM or MOV video file.");
      e.target.value = "";
      return;
    }
    if (f.size > MAX_VIDEO_BYTES) {
      setErr("Video is larger than 300 MB — compress it first (MP4 H.264 works great).");
      e.target.value = "";
      return;
    }
    setVideoFile(f);
  };

  const onSubmit = (fd: FormData) => {
    setErr("");
    if (initial) fd.set("id", initial.id);
    fd.set("coverId", cover?.id ?? "");
    fd.set("videoKey", ""); // set below when a new file is uploaded
    startTransition(async () => {
      try {
        if (videoFile) {
          setUploading(true);
          const ticket = await requestStoryVideoUpload(videoFile.name, videoFile.type, videoFile.size);
          if (!ticket.ok) {
            setErr(ticket.error);
            setUploading(false);
            return;
          }
          const put = await fetch(ticket.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": videoFile.type },
            body: videoFile,
          });
          if (!put.ok) {
            setErr(`Video upload failed (${put.status}) — please try again.`);
            setUploading(false);
            return;
          }
          fd.set("videoKey", ticket.key);
          fd.set("videoUrl", "");
        }
        const res = await saveVideoStory(fd);
        if (!res.ok) setErr(res.error);
        else router.push("/admin/testimonials?t=stories");
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Upload failed.");
      } finally {
        setUploading(false);
      }
    });
  };

  const previewLines = lines.split("\n").map((l) => l.trim()).filter(Boolean);

  return (
    <form className="frm" action={onSubmit}>
      <div className="frm__top">
        <Link className="frm__back" href="/admin/testimonials?t=stories">← Back to video stories</Link>
        <span className="frm__hint">{initial ? "Editing video story" : "New video story"}</span>
      </div>
      {err ? <p className="frm__err">{err}</p> : null}
      <div className="frm__grid">
        <label className="frm__field">
          <span>Student name *</span>
          <input name="name" defaultValue={initial?.name} placeholder="Aarav Sharma" required
            onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="frm__field">
          <span>Batch / year</span>
          <input name="batch" defaultValue={initial?.batch} placeholder="2026 Batch"
            onChange={(e) => setBatch(e.target.value)} />
        </label>
        <label className="frm__field">
          <span>Headline (big result)</span>
          <input name="headline" defaultValue={initial?.headline} placeholder="IIT Bombay"
            onChange={(e) => setHeadline(e.target.value)} />
        </label>
        <label className="frm__field">
          <span>Designation / description</span>
          <input name="designation" defaultValue={initial?.designation ?? ""}
            placeholder="e.g. NEET 680 · Now at GMC" />
        </label>
        <label className="frm__field frm__field--full">
          <span>Result lines (one per line)</span>
          <textarea name="lines" rows={3} defaultValue={initial?.lines.join("\n")}
            placeholder={"JEE Adv AIR 1,284\nJEE Main 99.62 %ile"}
            onChange={(e) => setLines(e.target.value)} />
        </label>

        {/* ---- video source ---- */}
        <div className="frm__field frm__field--full">
          <span>Video file (MP4 / WebM / MOV, max 300 MB){initial ? "" : " *"}</span>
          <input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={onFile}
            style={{ border: "1.5px dashed var(--line)", borderRadius: 12, padding: "12px 14px", background: "var(--cream-50)" }} />
          <small>
            {uploading
              ? "Uploading video — please keep this tab open…"
              : videoFile
                ? `Selected: ${videoFile.name} (${(videoFile.size / 1024 / 1024).toFixed(1)} MB) — it uploads when you press Save.`
                : isDirect
                  ? `Currently serving an uploaded file. Choose a new file to replace it.`
                  : "Direct upload — the video is stored on our CDN and plays natively in the site (no YouTube)."}
          </small>
        </div>
        <label className="frm__field frm__field--full">
          <span>…or keep / paste a YouTube link</span>
          <input name="videoUrl" value={youtube} onChange={(e) => setYoutube(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=… (ignored when a file above is chosen)" />
          <small>Legacy rows may still use YouTube — those keep playing in the modal player.</small>
        </label>

        {/* ---- cover image ---- */}
        <div className="frm__field frm__field--full">
          <span>Cover / thumbnail image (16:9)</span>
          <ImagePicker value={cover} onChange={setCover} label="Choose cover image" aspect={16 / 9} aspectLabel="16:9" />
          <small>Shown as the card thumbnail; the video loads only when clicked.</small>
        </div>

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
          <small>Unpublish to preview privately before showing it on the site.</small>
        </div>
      </div>

      {/* ---- live preview ---- */}
      <div className="story-preview">
        <span className="frm__hint">Preview — exactly how the card appears on the site</span>
        <div className={`story-card${cover ? " story-card--cover" : ""}`}
          style={cover ? ({ ["--cover" as string]: `url(${cover.url})` } as React.CSSProperties) : undefined}>
          <span className="story-head">Student story</span>
          <span className="story-stat">
            {headline ? <b>{headline}</b> : null}
            {(previewLines.length ? previewLines : ["Result line"]).map((l) => <span key={l}>{l}</span>)}
          </span>
          {!cover ? (
            <span className="story-face">{(name || "S").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
          ) : null}
          <span className="play-btn"><Icon.play /></span>
          <span className="story-name">{name || "Student name"}{batch ? <> <small>{batch}</small></> : null}</span>
        </div>
        {videoPreview ? (
          <video className="story-preview__video" src={videoPreview} controls preload="metadata" />
        ) : null}
      </div>

      <div className="frm__actions">
        <button className="btn-gold btn-gold--sm" type="submit" disabled={pending || uploading}>
          {uploading ? "Uploading…" : pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
