"use client";

/**
 * Client-side resume (PDF) text extraction used to prefill the apply form.
 * Runs entirely in the browser — the file is never sent anywhere until the
 * candidate actually submits. Works for text-based PDFs; scanned/image-only
 * PDFs simply yield no text, which the caller reports gracefully.
 */

import * as pdfjs from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.mjs",
  import.meta.url
).toString();

export type ParsedResume = {
  text: string;
  lines: string[];
  pages: number;
};

export async function extractPdfText(file: File): Promise<ParsedResume> {
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // group items by their y coordinate so a line reads as one string
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5]);
      const x = item.transform[4];
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y)!.push({ x, s: item.str });
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      const line = rows
        .get(y)!
        .sort((a, b) => a.x - b.x)
        .map((i) => i.s)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (line) lines.push(line);
    }
  }
  await doc.cleanup();
  return { text: lines.join("\n"), lines, pages: doc.numPages };
}
