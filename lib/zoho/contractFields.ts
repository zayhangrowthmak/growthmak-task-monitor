// The "Contract & CRM Link" custom fields on a Zoho Projects project (read-only).
// Zoho returns custom fields in several shapes depending on the API version, so this looks for
// each field by its api_name, label or column name wherever it sits in the project object.

export type ProjectContractFields = {
  contractId: string | null;
  contractLink: string | null;
  contractName: string | null;
  contractStart: Date | null;
  contractEnd: Date | null;
  crmDealLink: string | null;
};

// normalised names: lower case, letters and digits only, without a leading "cf"
const FIELDS: Record<keyof ProjectContractFields, string[]> = {
  contractId: ["contractid", "udfchar5"],
  contractLink: ["contractlink", "udfchar6"],
  contractName: ["contractname", "udfchar4"],
  contractStart: ["contractstart", "udfdate1"],
  contractEnd: ["contractend", "udfdate2"],
  crmDealLink: ["crmdeallink", "udfchar7"],
};
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^cf(?=[a-z])/, "");
const LABEL_KEYS = ["api_name", "label_name", "label", "display_name", "field_name", "column_name", "name"];
const VALUE_KEYS = ["value", "field_value", "content", "display_value"];

function scalar(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of [...VALUE_KEYS, "name", "url"]) if (typeof o[k] === "string" || typeof o[k] === "number") return scalar(o[k]);
  }
  return null;
}

/** Collect every (normalised name → value) pair found in the project object, up to a few levels deep. */
function pairs(raw: unknown, out = new Map<string, string>(), depth = 0): Map<string, string> {
  if (!raw || typeof raw !== "object" || depth > 4) return out;
  if (Array.isArray(raw)) {
    for (const x of raw) pairs(x, out, depth + 1);
    return out;
  }
  const o = raw as Record<string, unknown>;
  // a field entry: { label_name: "Contract ID", value: "…" } / { api_name: "contract_id", value: "…" }
  const value = VALUE_KEYS.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== "");
  if (value !== undefined) {
    for (const k of LABEL_KEYS) if (o[k]) { const n = norm(o[k]); const v = scalar(value); if (v && !out.has(n)) out.set(n, v); }
  }
  for (const [k, v] of Object.entries(o)) {
    const n = norm(k);
    const sv = typeof v === "object" ? null : scalar(v);
    if (sv && !out.has(n)) out.set(n, sv); // { "Contract ID": "…" } / { cf_contract_id: "…" } / { UDF_CHAR5: "…" }
    if (v && typeof v === "object") pairs(v, out, depth + 1);
  }
  return out;
}

/** Zoho Projects writes dates as MM-dd-yyyy; also accepts ISO and dd-MMM-yyyy. */
export function parseProjectDate(s: string | null): Date | null {
  if (!s) return null;
  let m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) return new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
  m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})$/);
  if (m) { const d = new Date(`${m[2]} ${m[1]} ${m[3]} UTC`); return isNaN(+d) ? null : d; }
  if (/^\d{10,13}$/.test(s)) return new Date(+s < 1e12 ? +s * 1000 : +s);
  const d = new Date(s);
  return isNaN(+d) ? null : d;
}

export function contractFieldsOf(raw: unknown): ProjectContractFields {
  const all = pairs(raw);
  const get = (k: keyof ProjectContractFields) => FIELDS[k].map((n) => all.get(n)).find(Boolean) ?? null;
  const id = get("contractId");
  return {
    // the key is the long numeric Contract ID; keep digits only, ignore anything that isn't one
    contractId: id && /\d{6,}/.test(id) ? id.match(/\d{6,}/)![0] : null,
    contractLink: get("contractLink"),
    contractName: get("contractName"),
    contractStart: parseProjectDate(get("contractStart")),
    contractEnd: parseProjectDate(get("contractEnd")),
    crmDealLink: get("crmDealLink"),
  };
}

export const hasContractFields = (f: ProjectContractFields) => Boolean(f.contractId || f.contractLink);

/** The contract apiName inside a Contract Link (…#/contract/{apiName}/summary). */
export function apiNameFromLink(link: string | null | undefined): string | null {
  return link?.match(/\/contract\/([^/?#]+)/)?.[1] ?? null;
}
