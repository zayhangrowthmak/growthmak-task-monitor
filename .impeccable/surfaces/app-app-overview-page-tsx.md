---
version: 1
slug: "app-app-overview-page-tsx"
primary_target: "app/(app)/overview/page.tsx"
related_targets: ["app/(app)/layout.tsx"]
---

# Surface: Task Monitor app shell and Overview (operate)

Scope: every signed-in screen (Overview, Individual, Clients, Reports, Settings); Overview is the reference surface.
Audience: Growthmak managers each morning and before client calls; team members view-only.
Job: see how the month is going against what was due, find overdue / at-risk work and its owner.

## Direction contract
THESIS: The month, measured. Swiss International Typographic Style lends type, palette, density and one move: the month drawn as a ruler with every deliverable placed on its due day. Refuses the category default of a grid of equal rounded KPI cards on a tinted ground.
OWN-WORLD: Black shell bar in both themes; white (light) / #141415 (dark) ground; ink black, one blue (Growthmak #246cc6) for delivered, today and selection; red only overdue, orange only at risk. Sections are flush-left headings over a 2px ink rule, not boxes; figures large, tight-tracked, tabular; hairline tables; 4-6px radii.
STORY: Manager opens Overview, reads the delivered % and the ruler in one glance (where we are vs today, which days slipped), scans "needs attention", then drills into a person or client.
FIRST VIEWPORT: Black bar (logo, tabs, account). Title "Team overview" + month, month picker right. Full-width pace block: 56px delivered % left; to its right the month ruler spanning the width, day ticks, stacked squares per deliverable, blue today rule. Below, a row of six rule-topped figures. Primary action: month picker.
FORM: candidate 5 of 7 (Swiss International Style), seed:003e7584f68dbe8a. Raise from gate board: change colour reserved for state changes only. Raise from data-sublime field: all figures tabular, data density over decoration.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
