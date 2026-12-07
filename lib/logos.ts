// Client logos (files in public/logos). Matched to the client name from Zoho Projects;
// a client without a logo shows its initials.
const LOGOS: [RegExp, string][] = [
  [/hydrosox/i, "hydrosox"],
  [/eurofins/i, "eurofins"],
  [/moori/i, "moori"],
  [/pickl\.?d/i, "pickld"],
  [/lash/i, "amazing-lash"],
  [/connectora/i, "connectora"],
  [/csafi|cyber\s*security association of food/i, "csafi"],
  [/kinetic/i, "kinetic"],
  [/lighting\s*souq/i, "lighting-souq"],
  [/technobriq/i, "technobriq"],
  [/fragrance/i, "fragrance-secrets"],
  [/zuve/i, "zuve"],
  [/^growthmak$/i, "growthmak"],
];

export function logoFor(name: string): string | null {
  const hit = LOGOS.find(([re]) => re.test(name));
  return hit ? `/logos/${hit[1]}.webp` : null;
}
