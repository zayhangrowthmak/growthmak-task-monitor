# Report PDF download

## Overview and user value

A "Download PDF" button on Reports saves the month's report as an A4 PDF that looks
exactly like the page: same type, colours, bars and logos. It is quicker to share or
file than a screenshot, and the same for everyone who downloads it.

Decisions (from the workshop, 1 Jan 2027):
- Always light, whatever theme the viewer uses.
- A4 portrait pages; a page never ends in the middle of a section or a table row.
- Made in the browser from the page itself: an exact look with nothing added to the
  server. The trade-off is that text in the PDF is an image, so it can't be searched
  or selected.

## Functional requirements (EARS)

1. When a month has at least one deliverable due, the Reports page shall show a "Download PDF" button next to the month picker.
2. When a month has nothing due, the Reports page shall not show the button.
3. When the user clicks "Download PDF", the system shall download `Growthmak-report-<YYYY-MM>.pdf` covering the whole report for the chosen month.
4. The PDF shall contain the same sections as the page the user sees: an admin gets every person and client, and a member gets only their own row.
5. The PDF shall use the light theme even when the viewer is in dark mode.
6. When the report is made, the system shall lay it out at a fixed 960px width so text stays readable on A4, whatever the screen size.
7. The system shall end pages only at the top of a section or between table rows, and shall cut a block only when it is taller than one page.
8. When a table continues onto a new page, the system shall repeat that table's column headings at the top of the page.
9. Each page shall carry a footer with the report title and month on the left and "Page n of N" on the right.
10. The PDF shall leave out the controls: the month picker and the button itself.
11. While the PDF is being made, the system shall show "Preparing…" on the button, disable it, and cover the screen so the brief change of theme isn't seen.
12. When the PDF is done or fails, the system shall restore the user's theme and layout.
13. If making the PDF fails, the system shall show "Couldn't make the PDF. Try again." under the button and log the error to the console.

## Non-functional requirements

- Speed: a typical month (2 pages) downloads in under 3 seconds on a laptop. The PDF libraries (modern-screenshot, jsPDF) load only on click, so the page's first load doesn't grow.
- Size: roughly 0.2 to 0.7 MB for a typical month (JPEG at quality 0.92, drawn at 2x).
- Limits: the canvas is kept under 16,000px per side, and the drawing scale drops for very long reports so no browser refuses it.
- Security: no new endpoint. The PDF is made from data the signed-in user is already looking at, so it follows the same access rule (members see only their own row). Nothing leaves the browser.

## Acceptance criteria

- Given an admin on Reports for December 2026 in dark mode, when they click "Download PDF", then `Growthmak-report-2026-12.pdf` downloads in the light theme with Client work, Where the slips went, By person and By client, and dark mode comes back afterwards.
- Given a member on the same month, when they click "Download PDF", then the PDF shows "Your monthly report" with only their own row, and no By client table.
- Given a By client table that runs past the first page, when the PDF is made, then page 2 starts with the Client / Set / Delivered / Slipped / Top slip reason headings and no row is split.
- Given January 2027 with nothing due, when the Reports page loads, then there is no Download PDF button.

## Error handling

| Case | What happens |
|---|---|
| The libraries fail to load (offline) | Error message under the button; theme restored |
| Drawing the page fails | Same message; error logged; theme and width restored |
| Report taller than the canvas limit | Drawn at a lower scale, still one complete PDF |
| A single block taller than one page | Cut at the page height |
| Double click | Ignored while busy |

## Implementation checklist

- [x] `components/ReportPdfButton.tsx`: capture, page packing, heading repeat, footer, error state
- [x] Reports page: `id="report"` root, `data-pdf-block` on sections, `data-pdf-hide` on the controls, button shown only when something is due
- [x] Dependencies: `modern-screenshot`, `jspdf` (loaded on click)
- [x] Checked in a browser: admin (2 pages) and member (1 page), dark mode restored, headings repeated
