"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { saveJob } from "@/lib/actions/jobs";

type JobRow = {
  id: string;
  title: string;
  department: string;
  employmentType: string;
  location: string;
  experience: string;
  description: string;
  skills: string[];
  responsibilities: string[];
  deadline: string | null;
  sortOrder: number;
  published: boolean;
  closed: boolean;
};

export function JobForm({ initial }: { initial: JobRow | null }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [pending, startTransition] = useTransition();

  const onSubmit = (fd: FormData) => {
    setErr("");
    if (initial) fd.set("id", initial.id);
    startTransition(async () => {
      const res = await saveJob(fd);
      if (!res.ok) setErr(res.error);
      else router.push("/admin/jobs");
    });
  };

  return (
    <form className="frm" action={onSubmit}>
      <div className="frm__top">
        <Link className="frm__back" href="/admin/jobs">← Back to jobs</Link>
        <span className="frm__hint">{initial ? "Editing job" : "New job opening"}</span>
      </div>
      {err ? <p className="frm__err">{err}</p> : null}
      <div className="frm__grid">
        <label className="frm__field frm__field--full">
          <span>Job title *</span>
          <input name="title" defaultValue={initial?.title} placeholder="Physics Faculty (JEE)" required maxLength={160} />
        </label>
        <label className="frm__field">
          <span>Department</span>
          <input name="department" defaultValue={initial?.department} placeholder="Academics" maxLength={80} />
        </label>
        <label className="frm__field">
          <span>Employment type</span>
          <select name="employmentType" defaultValue={initial?.employmentType ?? "Full-time"}>
            {["Full-time", "Part-time", "Contract", "Internship", "Freelance"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="frm__field">
          <span>Location</span>
          <input name="location" defaultValue={initial?.location} placeholder="On-site · Nashik" maxLength={120} />
        </label>
        <label className="frm__field">
          <span>Experience required</span>
          <input name="experience" defaultValue={initial?.experience} placeholder="2–5 years" maxLength={120} />
        </label>
        <label className="frm__field frm__field--full">
          <span>Description</span>
          <textarea name="description" defaultValue={initial?.description} rows={5} placeholder="What the role is about…" />
        </label>
        <label className="frm__field frm__field--full">
          <span>Skills — one per line</span>
          <textarea
            name="skills"
            defaultValue={(initial?.skills ?? []).join("\n")}
            rows={4}
            placeholder={"JEE Physics\nConcept-first teaching\nClassroom management"}
          />
        </label>
        <label className="frm__field frm__field--full">
          <span>Responsibilities — one per line</span>
          <textarea
            name="responsibilities"
            defaultValue={(initial?.responsibilities ?? []).join("\n")}
            rows={5}
            placeholder={"Take JEE Physics batches\nDesign weekly tests"}
          />
        </label>
        <label className="frm__field">
          <span>Application deadline</span>
          <input name="deadline" type="date" defaultValue={initial?.deadline ?? ""} />
        </label>
        <label className="frm__field">
          <span>Sort order</span>
          <input name="sortOrder" type="number" defaultValue={initial?.sortOrder ?? 0} />
        </label>
        <div className="frm__field frm__field--full">
          <span className="frm__checks">
            <label>
              <input name="published" type="checkbox" defaultChecked={initial ? initial.published : true} /> Published
            </label>
            <label>
              <input name="closed" type="checkbox" defaultChecked={initial?.closed ?? false} /> Mark as closed
            </label>
          </span>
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
