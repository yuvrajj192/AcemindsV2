"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { submitApplication, requestResumeUpload } from "@/lib/actions/applications";
import { extractPdfText } from "@/lib/client/pdf-parse";
import { hintsFromResume } from "@/lib/client/resume-prefill";
import { Icon } from "@/components/Icons";

const MAX_PDF_BYTES = 5 * 1024 * 1024;

/* ---------- repeatable entry shape ---------- */

type WorkEntry = {
  id: string;
  company: string;
  title: string;
  type: string;
  start: string;
  current: string; // "" | "yes" | "no"
  end: string;
  responsibilities: string;
  skills: string;
};
type EduEntry = {
  id: string;
  qualification: string;
  college: string;
  specialization: string;
  startYear: string;
  gradYear: string;
  current: string; // "" | "yes" | "no"
};

const workActive = (w: WorkEntry) => !!(w.company || w.title || w.type || w.start || w.current || w.end || w.responsibilities || w.skills);
const eduActive = (e: EduEntry) => !!(e.qualification || e.college || e.specialization || e.startYear || e.gradYear || e.current);

/* ---------- small helpers ---------- */

function F({ id, label, req, full, children }: { id: string; label: string; req?: boolean; full?: boolean; children: ReactNode }) {
  return (
    <div className={`af-field${full ? " af-field--full" : ""}`}>
      <label htmlFor={id}>{label}{req ? " *" : ""}</label>
      {children}
    </div>
  );
}

export function ApplyForm({ jobId, position }: { jobId: string; position: string }) {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState("");
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [pending, startTransition] = useTransition();

  // useId gives handler-created entries unique ids; the FIRST entry of each
  // section uses a fixed literal id so server and client markup match exactly
  // (no hydration mismatch from a module-level counter)
  const uidBase = useId();
  const uidSeq = useRef(0);
  const uid = () => `${uidBase}${++uidSeq.current}`;
  const blankWork = (): WorkEntry => ({ id: uid(), company: "", title: "", type: "", start: "", current: "", end: "", responsibilities: "", skills: "" });
  const blankEdu = (): EduEntry => ({ id: uid(), qualification: "", college: "", specialization: "", startYear: "", gradYear: "", current: "" });

  const [work, setWork] = useState<WorkEntry[]>([{ id: "w0", company: "", title: "", type: "", start: "", current: "", end: "", responsibilities: "", skills: "" }]);
  const [edu, setEdu] = useState<EduEntry[]>([{ id: "d0", qualification: "", college: "", specialization: "", startYear: "", gradYear: "", current: "" }]);

  const formRef = useRef<HTMLFormElement>(null);
  const filledRef = useRef<Set<string>>(new Set());
  // once the candidate edits an entry themselves, the resume never rewrites it
  const workTouchedRef = useRef(false);
  const eduTouchedRef = useRef(false);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const updateWork = (id: string, k: keyof WorkEntry, v: string) => {
    workTouchedRef.current = true;
    setWork((rows) => rows.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  };
  const updateEdu = (id: string, k: keyof EduEntry, v: string) => {
    eduTouchedRef.current = true;
    setEdu((rows) => rows.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  };

  /* ---------- resume selection: validate, preview, then prefill untouched fields ---------- */
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setErr("");
    setNote(null);
    setPreview(false);
    const file = e.target.files?.[0];
    if (previewUrl) { URL.revokeObjectURL(previewUrl); setPreviewUrl(""); }
    if (!file) {
      setFileName("");
      setFileSize("");
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setErr("Please upload your resume as a PDF file.");
      e.target.value = "";
      setFileName("");
      setFileSize("");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setErr("That PDF is larger than 5 MB — please compress it and try again.");
      e.target.value = "";
      setFileName("");
      setFileSize("");
      return;
    }
    setFileName(file.name);
    setFileSize(`${(file.size / 1024 / 1024).toFixed(1)} MB`);
    setPreviewUrl(URL.createObjectURL(file));
    setReading(true);
    try {
      const parsed = await extractPdfText(file);
      const hints = hintsFromResume(parsed);
      const form = formRef.current;
      if (!form) return;

      let filled = 0;
      const flat = ["name", "email", "phone", "location", "linkedin", "portfolio", "experience", "company", "designation", "skills", "certifications"] as const;
      for (const k of flat) {
        const el = form.elements.namedItem(k) as HTMLInputElement | null;
        // never overwrite something the candidate already typed
        if (!el || el.value.trim() || !hints[k]) continue;
        el.value = hints[k];
        filledRef.current.add(k);
        filled++;
      }

      let addedWork = 0;
      let addedEdu = 0;
      if (!workTouchedRef.current && hints.work.length) {
        setWork(hints.work.map((w) => ({ ...w, id: uid(), current: w.current ? "yes" : "no" })));
        addedWork = hints.work.length;
      }
      if (!eduTouchedRef.current && hints.education.length) {
        setEdu(hints.education.map((d) => ({ ...d, id: uid(), current: d.current ? "yes" : "no" })));
        addedEdu = hints.education.length;
      }

      const bits: string[] = [];
      if (filled) bits.push(`filled ${filled} field${filled === 1 ? "" : "s"}`);
      if (addedWork) bits.push(`added ${addedWork} work experience ${addedWork === 1 ? "entry" : "entries"}`);
      if (addedEdu) bits.push(`added ${addedEdu} education ${addedEdu === 1 ? "entry" : "entries"}`);

      if (bits.length) {
        setNote({
          kind: "ok",
          text: `Read your resume (${parsed.pages} page${parsed.pages === 1 ? "" : "s"}) and ${bits.join(", ")}. Everything is editable — please review it all before submitting.`,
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

  const clearFile = () => {
    const input = formRef.current?.elements.namedItem("resume") as HTMLInputElement | null;
    if (input) input.value = "";
    setFileName("");
    setFileSize("");
    setPreview(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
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

    // entries the candidate left blank are dropped; anything else must be complete
    const activeWork = work.filter(workActive);
    for (const w of activeWork) {
      if (!w.company) { setErr("Please fill the company name in every work experience entry, or remove it."); return; }
      if (!w.title) { setErr(`Please fill the job title for your role at ${w.company}.`); return; }
      if (!w.start) { setErr(`Please pick a start date for your role at ${w.company}.`); return; }
      if (w.current !== "yes" && !w.end) { setErr(`Please add an end date for your role at ${w.company}, or choose “Currently working here? Yes”.`); return; }
    }
    const activeEdu = edu.filter(eduActive);
    for (const d of activeEdu) {
      if (!d.qualification) { setErr("Please fill the degree/qualification in every education entry, or remove it."); return; }
      if (!d.college) { setErr(`Please fill the college/university for ${d.qualification}.`); return; }
    }

    const fd = new FormData(form);
    fd.set(
      "experienceEntries",
      JSON.stringify(
        activeWork.map((w) => ({
          company: w.company.trim(),
          title: w.title.trim(),
          type: w.type,
          start: w.start,
          end: w.current === "yes" ? "" : w.end,
          current: w.current === "yes",
          responsibilities: w.responsibilities.trim(),
          skills: w.skills.trim(),
        }))
      )
    );
    fd.set(
      "educationEntries",
      JSON.stringify(
        activeEdu.map((d) => ({
          qualification: d.qualification.trim(),
          college: d.college.trim(),
          specialization: d.specialization.trim(),
          startYear: d.startYear,
          gradYear: d.gradYear,
          current: d.current === "yes",
        }))
      )
    );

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
      <div className="apply-form apply-success" role="status">
        <div className="af-tick"><Icon.check /></div>
        <h2>Application received!</h2>
        <p>
          Thanks for applying to <b>{position}</b>. Our team will review your resume and get back to you by email.
        </p>
        <Link className="af-submit af-submit--ghost" href="/careers">Back to all roles</Link>
      </div>
    );
  }

  return (
    <form className="apply-form" ref={formRef} onSubmit={onSubmit} noValidate={false}>
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="position" value={position} />
      {/* honeypot — bots fill it, humans never see it */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true"
        style={{ position: "absolute", left: "-9999px", opacity: 0, height: 0, width: 0 }} />

      {/* ---------- 1. Personal information ---------- */}
      <div className="af-sec" id="sec-1">
        <h2 className="af-sec__title"><span className="af-num">1</span> Personal information</h2>
        <div className="af-grid">
          <F id="af-name" label="Full name" req>
            <input id="af-name" name="name" autoComplete="name" required />
          </F>
          <F id="af-email" label="Email address" req>
            <input id="af-email" name="email" type="email" autoComplete="email" required />
          </F>
          <F id="af-phone" label="Phone number" req>
            <input id="af-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required
              onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^\d+ -]/g, "").slice(0, 16); }} />
          </F>
          <F id="af-location" label="Current location (City, State)" req>
            <input id="af-location" name="location" autoComplete="address-level2" placeholder="City, State" required />
          </F>
          <F id="af-linkedin" label="LinkedIn profile">
            <input id="af-linkedin" name="linkedin" type="url" placeholder="https://linkedin.com/in/…" />
          </F>
          <F id="af-portfolio" label="Portfolio / GitHub">
            <input id="af-portfolio" name="portfolio" type="url" placeholder="https://…" />
          </F>
        </div>
      </div>

      {/* ---------- 2. Professional information ---------- */}
      <div className="af-sec" id="sec-2">
        <h2 className="af-sec__title"><span className="af-num">2</span> Professional information</h2>
        <div className="af-grid">
          <F id="af-position" label="Applying for" full>
            <input id="af-position" value={position} readOnly />
          </F>
          <F id="af-employment" label="Current employment status" req>
            <select id="af-employment" name="employmentStatus" required defaultValue="">
              <option value="" disabled>Select…</option>
              <option>Employed</option>
              <option>Self-employed</option>
              <option>Unemployed</option>
              <option>Fresher</option>
              <option>Student</option>
            </select>
          </F>
          <F id="af-experience" label="Total work experience" req>
            <input id="af-experience" name="experience" placeholder="e.g. 4 years" required />
          </F>
          <F id="af-company" label="Current company">
            <input id="af-company" name="company" placeholder="If employed" />
          </F>
          <F id="af-designation" label="Current designation">
            <input id="af-designation" name="designation" placeholder="If employed" />
          </F>
          <F id="af-notice" label="Notice period">
            <input id="af-notice" name="noticePeriod" placeholder="e.g. 30 days" />
          </F>
          <F id="af-exp-ctc" label="Expected salary / CTC">
            <input id="af-exp-ctc" name="expectedCtc" placeholder="e.g. ₹6 LPA" />
          </F>
          <F id="af-cur-ctc" label="Current salary / CTC">
            <input id="af-cur-ctc" name="currentCtc" placeholder="e.g. ₹4.5 LPA" />
          </F>
        </div>
      </div>

      {/* ---------- 3. Work experience ---------- */}
      <div className="af-sec" id="sec-3">
        <h2 className="af-sec__title"><span className="af-num">3</span> Work experience</h2>
        <p className="af-sec__hint">Add each role separately — use “Add Another Experience” for previous employment.</p>
        {work.map((w, i) => {
          const active = workActive(w);
          return (
            <div className="af-entry" key={w.id}>
              <div className="af-entry__head">
                <span>Experience {i + 1}</span>
                {active || work.length > 1 ? (
                  <button type="button" className="af-remove"
                    onClick={() => setWork((rows) => {
                      const next = rows.filter((r) => r.id !== w.id);
                      return next.length ? next : [blankWork()];
                    })}>
                    Remove
                  </button>
                ) : null}
              </div>
              <div className="af-grid">
                <F id={`w-${w.id}-company`} label="Company name" req={active}>
                  <input id={`w-${w.id}-company`} value={w.company} required={active}
                    onChange={(e) => updateWork(w.id, "company", e.target.value)} />
                </F>
                <F id={`w-${w.id}-title`} label="Job title / Designation" req={active}>
                  <input id={`w-${w.id}-title`} value={w.title} required={active}
                    onChange={(e) => updateWork(w.id, "title", e.target.value)} />
                </F>
                <F id={`w-${w.id}-type`} label="Employment type">
                  <select id={`w-${w.id}-type`} value={w.type} onChange={(e) => updateWork(w.id, "type", e.target.value)}>
                    <option value="">Select…</option>
                    <option>Full-time</option>
                    <option>Part-time</option>
                    <option>Internship</option>
                    <option>Contract</option>
                  </select>
                </F>
                <F id={`w-${w.id}-start`} label="Start date" req={active}>
                  <input id={`w-${w.id}-start`} type="month" value={w.start} required={active}
                    onChange={(e) => updateWork(w.id, "start", e.target.value)} />
                </F>
                <F id={`w-${w.id}-current`} label="Currently working here?" req={active}>
                  <select id={`w-${w.id}-current`} value={w.current} required={active}
                    onChange={(e) => updateWork(w.id, "current", e.target.value)}>
                    <option value="" disabled>Select…</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </F>
                {w.current === "yes" ? null : (
                  <F id={`w-${w.id}-end`} label="End date" req={active}>
                    <input id={`w-${w.id}-end`} type="month" value={w.end} required={active}
                      onChange={(e) => updateWork(w.id, "end", e.target.value)} />
                  </F>
                )}
                <F id={`w-${w.id}-resp`} label="Job responsibilities / Description" full>
                  <textarea id={`w-${w.id}-resp`} rows={3} value={w.responsibilities}
                    onChange={(e) => updateWork(w.id, "responsibilities", e.target.value)} />
                </F>
                <F id={`w-${w.id}-skills`} label="Key skills used" full>
                  <input id={`w-${w.id}-skills`} value={w.skills} placeholder="Comma separated"
                    onChange={(e) => updateWork(w.id, "skills", e.target.value)} />
                </F>
              </div>
            </div>
          );
        })}
        <button type="button" className="af-add" onClick={() => setWork((rows) => [...rows, blankWork()])}>
          + Add Another Experience
        </button>
      </div>

      {/* ---------- 4. Education ---------- */}
      <div className="af-sec" id="sec-4">
        <h2 className="af-sec__title"><span className="af-num">4</span> Education</h2>
        <p className="af-sec__hint">Add each qualification separately — use “Add Another Education” for more.</p>
        {edu.map((d, i) => {
          const active = eduActive(d);
          return (
            <div className="af-entry" key={d.id}>
              <div className="af-entry__head">
                <span>Education {i + 1}</span>
                {active || edu.length > 1 ? (
                  <button type="button" className="af-remove"
                    onClick={() => setEdu((rows) => {
                      const next = rows.filter((r) => r.id !== d.id);
                      return next.length ? next : [blankEdu()];
                    })}>
                    Remove
                  </button>
                ) : null}
              </div>
              <div className="af-grid">
                <F id={`d-${d.id}-qual`} label="Qualification / Degree" req={active}>
                  <input id={`d-${d.id}-qual`} value={d.qualification} required={active}
                    onChange={(e) => updateEdu(d.id, "qualification", e.target.value)} />
                </F>
                <F id={`d-${d.id}-college`} label="College / University name" req={active}>
                  <input id={`d-${d.id}-college`} value={d.college} required={active}
                    onChange={(e) => updateEdu(d.id, "college", e.target.value)} />
                </F>
                <F id={`d-${d.id}-spec`} label="Specialization / Field of study">
                  <input id={`d-${d.id}-spec`} value={d.specialization}
                    onChange={(e) => updateEdu(d.id, "specialization", e.target.value)} />
                </F>
                <F id={`d-${d.id}-start`} label="Start year">
                  <input id={`d-${d.id}-start`} inputMode="numeric" maxLength={4} placeholder="2019" value={d.startYear}
                    onChange={(e) => updateEdu(d.id, "startYear", e.target.value.replace(/[^\d]/g, "").slice(0, 4))} />
                </F>
                <F id={`d-${d.id}-grad`} label="Graduation year">
                  <input id={`d-${d.id}-grad`} inputMode="numeric" maxLength={4} placeholder="2023" value={d.gradYear}
                    onChange={(e) => updateEdu(d.id, "gradYear", e.target.value.replace(/[^\d]/g, "").slice(0, 4))} />
                </F>
                <F id={`d-${d.id}-current`} label="Currently studying?">
                  <select id={`d-${d.id}-current`} value={d.current}
                    onChange={(e) => updateEdu(d.id, "current", e.target.value)}>
                    <option value="" disabled>Select…</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </F>
              </div>
            </div>
          );
        })}
        <button type="button" className="af-add" onClick={() => setEdu((rows) => [...rows, blankEdu()])}>
          + Add Another Education
        </button>
      </div>

      {/* ---------- 5. Skills and additional information ---------- */}
      <div className="af-sec" id="sec-5">
        <h2 className="af-sec__title"><span className="af-num">5</span> Skills and additional information</h2>
        <div className="af-grid">
          <F id="af-skills" label="Key skills" req full>
            <input id="af-skills" name="skills" required placeholder="e.g. Physics, JEE mentoring, Python, classroom management" />
          </F>
          <F id="af-tech" label="Technical skills (where applicable)" full>
            <input id="af-tech" name="technicalSkills" placeholder="Comma separated" />
          </F>
          <F id="af-certs" label="Certifications" full>
            <input id="af-certs" name="certifications" placeholder="e.g. CBSE Teacher Training" />
          </F>
          <F id="af-cover" label="Cover letter" full>
            <textarea id="af-cover" name="coverLetter" rows={4} placeholder="A few lines on why you'd be a great fit…" />
          </F>
          <F id="af-extra" label="Additional information" full>
            <textarea id="af-extra" name="additionalInfo" rows={3} placeholder="Anything else you'd like us to know (optional)" />
          </F>
        </div>
      </div>

      {/* ---------- 6. Resume upload ---------- */}
      <div className="af-sec" id="sec-6">
        <h2 className="af-sec__title"><span className="af-num">6</span> Resume upload</h2>
        <div className="af-field af-field--full">
          <label htmlFor="af-resume">Upload CV / Resume (PDF) *</label>
          <input id="af-resume" name="resume" type="file" accept="application/pdf,.pdf" required onChange={onFile} />
        </div>
        {fileName ? (
          <div className="af-file">
            <b>{fileName}</b>
            <span>{fileSize}</span>
            <button type="button" className="af-btn-s" onClick={() => setPreview((p) => !p)}>
              {preview ? "Hide preview" : "Preview PDF"}
            </button>
            <button type="button" className="af-btn-s" onClick={clearFile}>Remove</button>
          </div>
        ) : (
          <p className="af-sec__hint" style={{ marginTop: 10 }}>PDF only · maximum 5 MB.</p>
        )}
        {reading ? <p className="af-sec__hint" style={{ marginTop: 10 }}>Reading your PDF…</p> : null}
        {preview && previewUrl ? (
          <iframe className="af-pdf" src={`${previewUrl}#toolbar=0`} title="Resume preview" />
        ) : null}
      </div>

      {/* ---------- 7. Smart resume autofill ---------- */}
      <div className="af-sec af-sec--info" id="sec-7">
        <h2 className="af-sec__title"><span className="af-num">7</span> Smart resume autofill</h2>
        <p>
          Upload your PDF above and we’ll read it to fill the sections on this page — personal details, work
          experience (company, designation and dates), education and skills, including multiple entries.
          Everything stays editable, and nothing is submitted until you press <b>Submit application</b>.
        </p>
        {note ? (
          <div className={`af-note${note.kind === "warn" ? " af-note--warn" : ""}`} role="status">
            {note.text}{" "}
            {note.kind === "ok" ? <a href="#sec-1">Review the filled sections ↑</a> : null}
          </div>
        ) : null}
        {err ? <p className="af-err" role="alert">{err}</p> : null}
      </div>

      <button className="af-submit" type="submit" disabled={pending || reading}>
        {pending ? "Submitting…" : "Submit application"}
      </button>
      <p className="af-fine">Your resume is stored securely and only shared with our hiring team.</p>
    </form>
  );
}
