# Growthmak Task Monitor — design system

Direction: **the month, measured**. Swiss International Typographic Style applied to a working tool: strict flush-left type, sections as headings over rules, large tabular figures, and one signature graphic, the month ruler. Built code-led; no generated images ship.

## Shell
- Black bar (`#0c0c0d`) in both themes, Growthmak logo (light version), tabs as text with a 2px blue underline on the active one. Buttons on the bar are ghost (`.btn-shell`).
- Content max width 1600px, page padding 16–32px.

## Colour
- Ground: light `#fafafa` page, `#fff` surfaces; dark `#141415` page, `#19191b` surfaces. Ink ramp: primary, secondary, muted (`--ink`, `--ink-2`, `--ink-3`), hairlines `--line`.
- One accent: Growthmak blue `#246cc6` (dark `#60a0f0`) for delivered work, today, selection, links and the live dot.
- State colour is an identifier only: red `#d03b3b` = overdue, orange `#f07b16` = at risk. Never used for anything else, never fills a card. Deltas vs last month are ink with an up/down arrow.

## Type
- Geist Sans for everything; Geist Mono only for task IDs. Weights 400/500.
- Page title 32px/1.1, -0.025em. Section heading 18px over a 2px ink rule. Figures: 40px (stat), 48px (report), 64px (pace %), tight tracking, tabular numerals. Labels 12–14px sentence case; no uppercase tracking.

## Layout and components
- Sections: `SectionTitle` (2px ink rule + heading) or `.panel` (1px rule) — no boxes around analysis. Tables are hairline (`.tbl`) on the ground, horizontal scroll with an edge fade on small screens.
- Stat figures (`Kpi`): rule on top, label, figure, sub-line, delta. No icons, no mini charts.
- Boxes (`.card`, 6px radius, hairline) only for things you act on as objects: kanban task cards, client tiles, forms, contract pages.
- Status: `StatePill` = small dot + word; only overdue/at-risk dots are coloured.
- Charts: one accent series, others in greys, labels 11px Geist tabular.

## Signature: month at a glance (`components/MonthPulse.tsx`)
Answers the morning check in one row. Left: delivered of what was due so far (a fair pace: work due later in the month is not counted against the team), with three action counts underneath (overdue, at risk, due in the next two working days) that jump to the attention list. Right: the month by week, one horizontal bar per week, segmented blue delivered, faded blue delivered late, red overdue, orange at risk, grey open; bar length is the week's deliverables, so a month-end crunch reads as a long bar instead of a tower. The current week's label is blue. Used on Overview and each person's board. (Replaced the earlier day-by-day ruler, which left most of the area empty when work bunched on the last day.)

## Motion
150–200ms colour/transform transitions, one easing `cubic-bezier(.22,1,.36,1)`; numbers count up once; skeleton on route change; everything rests under reduced motion.

## Contract map (`components/BranchView.tsx`)
A near full-screen sheet over the app (8–12px margin, dimmed page behind) with a top bar: Back (also Esc), title and summary, status key, Branch all / Fold all / back-to-contract. The canvas is the page ground with a faint dot grid; drag the empty background to pan (mouse and pen; touch scrolls). Cards are plain surfaces with a small kind label (Obligation, Parent task, Subtask); kinds are not colour-coded. Lines are quiet ink curves; the lines touching the open card turn blue. Status dots: blue completed, ink in progress, red overdue task, grey not started.
