"use client";

import { useState, useTransition } from "react";
import { setApplicationStatus, type ApplicationStatus } from "@/lib/actions/applications";

const OPTS: [ApplicationStatus, string][] = [
  ["new", "New"],
  ["review", "Under Review"],
  ["shortlisted", "Shortlisted"],
  ["interview", "Interview Scheduled"],
  ["selected", "Selected"],
  ["rejected", "Rejected"],
];

export function ApplicationStatus({ id, status }: { id: string; status: ApplicationStatus }) {
  const [cur, setCur] = useState(status);
  const [pending, startTransition] = useTransition();

  const set = (next: ApplicationStatus) => {
    if (next === cur || pending) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", id);
      fd.set("status", next);
      await setApplicationStatus(fd);
      setCur(next);
    });
  };

  return (
    <div className="eq-status" role="group" aria-label="Application status">
      {OPTS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={`btn-s eq-status__btn${cur === key ? ` is-on pill--${key}` : ""}`}
          disabled={pending}
          aria-pressed={cur === key}
          onClick={() => set(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
