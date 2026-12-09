"use client";

import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { submitApplication, requestResumeUpload } from "@/lib/actions/applications";
import { extractPdfText } from "@/lib/client/pdf-parse";
import { hintsFromResume } from "@/lib/client/resume-prefill";
import { Icon } from "@/components/Icons";

const MAX_PDF_BYTES = 10 * 1024 * 1024;

type HintField = "name" | "email" | "phone" | "location" | "skills" | "experience";

export function ApplyForm({ jobId, position }: { jobId: string; position: string }) {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const filledRef = useRef<Set<HintField>>(new Set());

  /* ---------- resume selection: validate, then prefill untouched fields ---------- */
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setErr("");
    setNote(null);
    const file = e.target.files?.[0];
    if (!file) {
      setFileName("");
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setErr("Please upload your resume as a PDF file.");
      e.target.value = "";
      setFileName("");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setErr("That PDF is larger than 10 MB — please compress it and try again.");
      e.target.value = "";
      setFileName("");
      return;
    }
    setFileName(file.name);
    setReading(true);
    try {
      const parsed = await extractPdfText(file);
      const hints = hintsFromResume(parsed);
      const form = formRef.current;
      if (!form) return;
      let filled = 0;
      (Object.keys(hints) as HintField[]).forEach((k) => {
        const el = form.elements.namedItem(k) as HTMLInputElement | null;
        // never overwrite something the candidate already typed
        if (!el || el.value.trim() || !hints[k]) return;
        el.value = hints[k];
        filledRef.current.add(k);
        filled++;
      });
      if (filled) {
        setNote({
          kind: "ok",
          text: `Read your resume (${parsed.pages} page${parsed.pages === 1 ? "" : "s"}) and filled in ${filled} field${filled === 1 ? "" : "s"} — please review them before submitting.`,
        });
      } else {
        setNote({
          kind: "warn",
          text: "Your resume is attached, but we couldn't read its text (it may be a scanned PDF). Please fill the form manually.",
        });
      }
    } catch {
      setNote({
        kind: "warn",
        text: "Your resume is attached, but the PDF couldn't be parsed. Please fill the form manually.",
      });
    } finally {
      setReading(false);
    }
  };

  /* ---------- submit: presign → upload PDF to R2 → store the application ---------- */
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr("");
    const form = e.currentTarget;
    const file = (form.elements.namedItem("resume") as HTMLInputElement).files?.[0];
    if (!file) {
      setErr("Please attach your resume (PDF).");
      return;
    }
    const fd = new FormData(form);

    startTransition(async () => {
      try {
        const ticket = await requestResumeUpload(file.name, file.type || "application/pdf", file.size);
        if (!ticket.ok) {
          setErr(ticket.error);
          return;
        }
        const put = await fetch(ticket.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "application/pdf" },
          body: file,
        });
        if (!put.ok) {
          setErr("Resume upload failed — please check your connection and try again.");
          return;
        }
        fd.set("resumeKey", ticket.key);
        fd.set("resumeUrl", ticket.publicUrl);
        const res = await submitApplication(fd);
        if (res.ok) setSent(true);
        else setErr(res.error);
      } catch {
        setErr("Submission failed — please try again.");
      }
    });
  };

  if (sent) {
    return (
      <div className="form-success" role="status" style={{ display: "block" }}>
        <div className="tick"><Icon.check /></div>
        <h3>Application received!</h3>
        <p style={{ color: "var(--ink-soft)" }}>
          Thanks for applying to <b>{position}</b>. Our team will review your resume and get back to you by email.
        </p>
      </div>
    );
  }

  return (
    <form className="enquiry-form" ref={formRef} noValidate onSubmit={onSubmit}>
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="position" value={position} />
      {/* honeypot — bots fill it, humans never see it */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true"
        style={{ position: "absolute", left: "-9999px", opacity: 0, height: 0, width: 0 }} />

      <div className="form-grid">
        <div className="field full">
          <label>Position</label>
          <input value={position} readOnly style={{ background: "var(--cream-100)", fontWeight: 700 }} />
        </div>
        <div className="field">
          <label htmlFor="ap-name">Full name *</label>
          <input id="ap-name" name="name" autoComplete="name" required />
        </div>
        <div className="field">
          <label htmlFor="ap-email">Email *</label>
          <input id="ap-email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="ap-phone">Phone *</label>
          <input id="ap-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required
            onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^\d+ -]/g, "").slice(0, 16); }} />
        </div>
        <div className="field">
          <label htmlFor="ap-location">Current location</label>
          <input id="ap-location" name="location" autoComplete="address-level2" placeholder="City, State" />
        </div>
        <div className="field">
          <label htmlFor="ap-exp">Total experience</label>
          <input id="ap-exp" name="experience" placeholder="e.g. 3 years" />
        </div>
        <div className="field">
          <label htmlFor="ap-skills">Skills</label>
          <input id="ap-skills" name="skills" placeholder="Comma separated" />
        </div>
        <div className="field">
          <label htmlFor="ap-linkedin">LinkedIn (optional)</label>
          <input id="ap-linkedin" name="linkedin" type="url" placeholder="https://linkedin.com/in/…" />
        </div>
        <div className="field">
          <label htmlFor="ap-portfolio">Portfolio / GitHub (optional)</label>
          <input id="ap-portfolio" name="portfolio" type="url" placeholder="https://…" />
        </div>
        <div className="field full">
          <label htmlFor="ap-cover">Cover letter (optional)</label>
          <textarea id="ap-cover" name="coverLetter" rows={4} placeholder="A few lines on why you'd be a great fit…" />
        </div>
        <div className="field full">
          <label htmlFor="ap-resume">Resume (PDF, max 10 MB) *</label>
          <input id="ap-resume" name="resume" type="file" accept="application/pdf,.pdf" required
            onChange={onFile} />
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {reading ? "Reading your PDF…" : fileName ? `Attached: ${fileName}` : "We'll try to prefill this form from your PDF."}
          </span>
        </div>
      </div>

      {note ? (
        <p role="status" style={{
          fontSize: 14, margin: "10px 0 0", padding: "10px 14px", borderRadius: 10,
          background: note.kind === "ok" ? "rgba(22,163,74,.09)" : "rgba(224,165,22,.12)",
          color: note.kind === "ok" ? "#15803d" : "#9a6b00",
        }}>
          {note.text}
        </p>
      ) : null}
      {err ? <p className="err" style={{ display: "block", marginTop: 10 }}>{err}</p> : null}

      <button className="btn btn-gold" type="submit" disabled={pending || reading} style={{ marginTop: 18, width: "100%" }}>
        {pending ? "Submitting…" : "Submit application"}
      </button>
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 10, textAlign: "center" }}>
        Your resume is stored securely and only shared with our hiring team.
      </p>
    </form>
  );
}
