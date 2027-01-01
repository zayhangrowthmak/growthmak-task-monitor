"use client";

// Downloads the report on screen as an A4 PDF that looks exactly like the page.
// The page is drawn in the browser (always in the light theme), then cut into
// A4 pages at section and table-row edges so nothing is split mid-block.
// Text in the PDF is an image: chosen on purpose for an exact look with no
// server-side browser.
import { useState } from "react";
import { Icon } from "./Icon";

const A4 = { w: 210, h: 297 }; // mm
const MARGIN = 12; // mm
const FOOTER = 8; // mm kept free for the footer line
const PAGE_WIDTH = 960; // px the report is laid out at for the PDF
const MAX_CANVAS = 16000; // px per side, under every browser's canvas limit

export default function ReportPdfButton({ rootId, label, filename }: { rootId: string; label: string; filename: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    const root = document.getElementById(rootId);
    if (!root || busy) return;
    setBusy(true);
    setError("");

    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    // Freeze transitions so the switch to light is captured finished, and
    // cover the screen so the brief theme change isn't seen.
    const freeze = document.createElement("style");
    freeze.textContent = "*,*::before,*::after{transition:none!important;animation:none!important}";
    const cover = document.createElement("div");
    cover.setAttribute("aria-hidden", "true");
    cover.style.cssText = `position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:${getComputedStyle(document.body).backgroundColor};color:${getComputedStyle(document.body).color};font:500 14px/1 var(--font-geist-sans),system-ui`;
    cover.textContent = "Preparing PDF…";

    try {
      const [{ domToCanvas }, { jsPDF }] = await Promise.all([import("modern-screenshot"), import("jspdf")]);
      document.head.appendChild(freeze);
      document.body.appendChild(cover);
      html.classList.remove("dark");
      // A fixed layout width keeps the text a readable size on A4 on any screen.
      root.style.width = `${PAGE_WIDTH}px`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const bg = getComputedStyle(document.body).backgroundColor;
      const box = root.getBoundingClientRect();
      const widthPx = box.width;
      const heightPx = root.scrollHeight;

      // Where a page may end: the top of each marked block and each table row.
      const breaks = new Set<number>([heightPx]);
      root.querySelectorAll<HTMLElement>("[data-pdf-block], tbody tr:not(:first-child)").forEach((el) => {
        const top = el.getBoundingClientRect().top - box.top;
        if (top > 0) breaks.add(Math.round(top));
      });
      const stops = [...breaks].sort((a, b) => a - b);
      // Table headings, repeated at the top of a page that continues a table.
      const heads = [...root.querySelectorAll<HTMLElement>("table")].flatMap((t) => {
        const th = t.querySelector("thead");
        if (!th) return [];
        const h = th.getBoundingClientRect(), tb = t.getBoundingClientRect();
        return [{ top: h.top - box.top, bottom: h.bottom - box.top, end: tb.bottom - box.top }];
      });
      const headFor = (y: number) => heads.find((h) => y > h.bottom + 1 && y < h.end - 1);

      const scale = Math.min(2, MAX_CANVAS / Math.max(widthPx, heightPx));
      const canvas = await domToCanvas(root, {
        scale,
        backgroundColor: bg,
        filter: (node) => !(node instanceof HTMLElement && node.dataset.pdfHide !== undefined),
      });

      const mmPerPx = (A4.w - MARGIN * 2) / widthPx;
      const pageHpx = (A4.h - MARGIN * 2 - FOOTER) / mmPerPx;

      // Pack blocks onto pages; a block taller than a page is cut at page height.
      const pages: { from: number; to: number; head?: { top: number; bottom: number } }[] = [];
      let start = 0;
      while (start < heightPx - 1) {
        const head = headFor(start);
        const limit = start + pageHpx - (head ? head.bottom - head.top : 0);
        let end = limit >= heightPx ? heightPx : Math.max(...stops.filter((s) => s > start + 1 && s <= limit), 0);
        if (end <= start) end = Math.min(limit, heightPx);
        pages.push({ from: start, to: end, head });
        start = end;
      }

      const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
      const [r, g, b] = (bg.match(/\d+/g) ?? ["255", "255", "255"]).map(Number);
      const slice = document.createElement("canvas");
      const ctx = slice.getContext("2d")!;

      pages.forEach(({ from, to, head }, i) => {
        if (i) pdf.addPage();
        pdf.setFillColor(r, g, b);
        pdf.rect(0, 0, A4.w, A4.h, "F");
        const headPx = head ? head.bottom - head.top : 0;
        const bodyH = Math.max(1, Math.round((to - from) * scale));
        const headH = Math.round(headPx * scale);
        slice.width = canvas.width;
        slice.height = headH + bodyH;
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, slice.width, slice.height);
        if (head) ctx.drawImage(canvas, 0, Math.round(head.top * scale), canvas.width, headH, 0, 0, canvas.width, headH);
        ctx.drawImage(canvas, 0, Math.round(from * scale), canvas.width, bodyH, 0, headH, canvas.width, bodyH);
        pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN, MARGIN, A4.w - MARGIN * 2, (headPx + to - from) * mmPerPx, undefined, "FAST");
        pdf.setFontSize(8);
        pdf.setTextColor(140, 140, 146);
        pdf.text(`Growthmak · ${label}`, MARGIN, A4.h - MARGIN / 2 - 2);
        pdf.text(`Page ${i + 1} of ${pages.length}`, A4.w - MARGIN, A4.h - MARGIN / 2 - 2, { align: "right" });
      });

      pdf.save(filename);
    } catch (e) {
      console.error(e);
      setError("Couldn't make the PDF. Try again.");
    } finally {
      root.style.width = "";
      if (wasDark) html.classList.add("dark");
      await new Promise((r) => requestAnimationFrame(r));
      freeze.remove();
      cover.remove();
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1" data-pdf-hide>
      <button type="button" className="btn" onClick={download} disabled={busy} aria-busy={busy}>
        <Icon name="download" size={15} />
        {busy ? "Preparing…" : "Download PDF"}
      </button>
      {error && <span role="alert" className="text-xs text-[var(--st-overdue)]">{error}</span>}
    </span>
  );
}
