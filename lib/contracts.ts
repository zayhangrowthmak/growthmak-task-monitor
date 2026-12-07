// Client contracts from Zoho Contracts (contracts.zoho.in/growthmak), for the Clients page.
//
// PREVIEW DATA: a read-only snapshot taken on 7 Dec 2026 so the contract visuals can be reviewed.
// Nothing here is written back to Zoho Contracts. Later this will come from Zoho Contracts directly,
// with each contract mapped to its Zoho project; until then `match` links a contract to a client by name.

export type ObligationStatus = "COMPLETED" | "IN PROGRESS" | "NOT STARTED" | "Scheduled" | string;
export type Obligation = {
  title: string;
  desc: string;
  category: string; // Delivery, Asset Releases, Payment…
  owner: string;
  priority: string;
  recurrence: "One-Time" | "Recurring" | string;
  due: string | null; // as shown in Zoho, e.g. "01-Jan-2027"; null when not scheduled yet
  status: ObligationStatus;
  overdueTask: boolean; // Zoho shows an overdue task on this obligation
  dueNo: string | null; // e.g. "DUE #2" for recurring obligations
};
export type Contract = {
  slug: string;
  id: string;
  title: string;
  status: string; // DRAFT, DRAFT COMPLETED, ACTIVE…
  type: string;
  counterparty: string;
  owner: string;
  createdOn: string;
  amount?: string;
  match: RegExp; // which dashboard client this contract belongs to
  obligations: Obligation[];
};

const ZOHO_CONTRACTS = "https://contracts.zoho.in/growthmak#/contract";
export const contractUrl = (c: Contract, tab: "summary" | "obligations" = "summary") => `${ZOHO_CONTRACTS}/${c.slug}/${tab}`;
export const CONTRACTS_SNAPSHOT_DATE = "7 Dec 2026";

const SH = "Sandeep Halemani";
const MSH = "Mohammed Shahul Hameed";
const ob = (title: string, desc: string, recurrence: string, due: string | null, status: string, extra: Partial<Obligation> = {}): Obligation => ({
  title,
  desc,
  category: "Delivery",
  owner: SH,
  priority: "High",
  recurrence,
  due,
  status,
  overdueTask: false,
  dueNo: null,
  ...extra,
});
const AMC_OVERDUE = { overdueTask: true, dueNo: "DUE #2" };

export const CONTRACTS: Contract[] = [
  {
    slug: "kinetic-motorcycles-service-agreement",
    id: "24697000000199039",
    title: "Kinetic Motorcycles Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Kinetic Motorcycles",
    owner: MSH,
    createdOn: "28 Nov 2026",
    match: /kinetic/i,
    obligations: [
      ob("Meta Ads - 2 Campaigns", "Ads management for GM-Sales-Creative-USA-10102025 and GM_DPA_Catalog_22082025. USD 75 per campaign per month.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
      ob("SEO and AI Search Optimised Blogs - 4 per Month", "", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
      ob("Google Ads - 1 Campaign", "Ads management for PMax: ShoppingAds_AllProducts_29102024. USD 75 per campaign per month.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
      ob("Data Infrastructure Setup", "Google Ads and Meta Ads conversion tracking; GA4, Search Console, Clarity; Merchant Center feed and dashboard. Delivered at onboarding (Oct 2024).", "One-Time", "28-Nov-2026", "NOT STARTED"),
    ],
  },
  {
    slug: "kinetic-motorcycles-service-order-e-commerce-website",
    id: "24697000000200327",
    title: "Kinetic Motorcycles - Service Order 1",
    status: "DRAFT",
    type: "Service Order",
    counterparty: "Kinetic Motorcycles",
    owner: MSH,
    createdOn: "28 Nov 2026",
    amount: "USD 5,199.06",
    match: /kinetic/i,
    obligations: [
      ob("E-commerce Website Development", "Shopify store, product templates, cart, checkout, payments; on-page SEO for key pages. On hold for client inputs; reset due date on restart.", "One-Time", "28-Nov-2026", "IN PROGRESS"),
    ],
  },
  {
    slug: "sheily-haroon-architects-service-agreement",
    id: "24697000000197897",
    title: "Sheily Haroon Architects Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Sheily Haroon Architects",
    owner: MSH,
    createdOn: "28 Nov 2026",
    match: /haroon/i,
    obligations: [
      ob("Business Website Development", "", "One-Time", "28-Nov-2026", "COMPLETED"),
      ob("Annual Maintenance (AMC)", "Keep the website working as delivered; updates, fixes and minor content changes.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
      ob("WordPress Hosting - Annual Renewal", "Renew WordPress hosting for the website.", "Recurring", "01-Aug-2027", "NOT STARTED", { dueNo: "DUE #1" }),
    ],
  },
  {
    slug: "hans-knutzen-associates-service-agreement",
    id: "24697000000196771",
    title: "Hans Knutzen Associates - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Hans Knutzen Associates, Inc.",
    owner: MSH,
    createdOn: "28 Nov 2026",
    match: /knutzen/i,
    obligations: [
      ob("Business Website Development", "Webflow website (Home, About, Contact, Projects, Project Gallery, Privacy Policy), sitemap and wireframes, responsive design, client CMS access and training materials.", "One-Time", "28-Nov-2026", "COMPLETED"),
      ob("Annual Maintenance (AMC)", "Monthly check of pages, project gallery, search and contact form; fix issues; minor content and CMS help.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
      ob("Webflow Hosting - Annual Renewal", "Renew the Webflow site plan before it expires; confirm the site stays live on the client's domain.", "Recurring", null, "Scheduled"),
    ],
  },
  {
    slug: "technobriq-solutions-service-agreement",
    id: "24697000000195714",
    title: "TechnobriQ Solutions - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "TechnobriQ Solutions",
    owner: MSH,
    createdOn: "28 Nov 2026",
    match: /technobriq/i,
    obligations: [
      ob("Landing Page Development", "1 CRO-optimised landing page (LCD/LED displays, kiosks); Zoho CRM lead form and routing; lead magnet flow.", "One-Time", "28-Nov-2026", "COMPLETED"),
      ob("Google Ads - 1 Campaign", "Campaign setup and daily optimisation (Qatar B2B); Tier 1 keywords: LCD/LED displays and kiosks; ad copy and sitelinks.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
    ],
  },
  {
    slug: "shubh-healing-service-agreement",
    id: "24697000000192636",
    title: "Shubh Healing - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Dr. Shubhda Jha",
    owner: MSH,
    createdOn: "27 Nov 2026",
    match: /shubh/i,
    obligations: [
      ob("Social Media Management", "Instagram and Facebook: monthly content calendar, 12-16 feed posts per month, 8-12 stories per week, captions.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
      ob("Meta Ads - 1 Campaign", "Campaign setup, daily optimisation, weekly reporting.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
    ],
  },
  {
    slug: "decoding-wisdom-service-agreement",
    id: "24697000000190056",
    title: "Decoding Wisdom - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Sachin Jha",
    owner: MSH,
    createdOn: "27 Nov 2026",
    match: /decoding\s*wisdom/i,
    obligations: [
      ob("Business Website Build", "Custom design and copy structure (up to 8 pages), podcast episode listing, custom-coded CMS backend, mobile-first.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Google Search Console Setup", "Domain verification, sitemap submission, indexing review.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("On-Page SEO", "Title tags, meta descriptions, H1 hierarchy for core pages.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Ad Platform Tag Integration / Data Infrastructure Setup", "GTM container, Meta Pixel, Google Ads tag, LinkedIn Insight Tag.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Monitoring + Reporting Setup", "GA4 configuration, Microsoft Clarity (heatmaps, recordings).", "One-Time", "27-Nov-2026", "IN PROGRESS"),
      ob("Training and Handover", "GitHub repository handover; client set as owner of GA4, Search Console and CMS.", "One-Time", "14-May-2027", "NOT STARTED", { category: "Asset Releases" }),
      ob("First Year Annual Maintenance Charge (AMC)", "Monthly check of pages, episode listings, CMS, forms, tracking; fixes and minor changes.", "Recurring", null, "Scheduled"),
    ],
  },
  {
    slug: "urban-precision-service-agreement",
    id: "24697000000185556",
    title: "Urban Precision - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Urban Precision Pty Ltd",
    owner: MSH,
    createdOn: "27 Nov 2026",
    match: /urban\s*precision/i,
    obligations: [
      ob("Website Development Project", "UX and conversion planning, desktop and mobile layouts, core pages and project detail pages, CMS setup.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Google Search Console Setup", "GSC account, ownership verification, sitemap submission.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("On-Page SEO", "Title tags and meta descriptions, H1 hierarchy, image alt text, sitemap and indexability.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Ad Platform Tag Integration / Data Infrastructure Setup", "GTM container, Meta Pixel, Google Ads tag, LinkedIn Insight Tag.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Monitoring + Reporting Setup", "GA4 configuration, Microsoft Clarity, tracking of form submissions, contact clicks and project engagement.", "One-Time", "27-Nov-2026", "COMPLETED"),
      ob("Training and Handover", "Recorded CMS walkthrough, GitHub handover, client set as owner of GA4, Search Console and CMS.", "One-Time", "04-Dec-2026", "NOT STARTED", { category: "Asset Releases" }),
      ob("Business Website Annual Maintenance", "Monthly CMS and form checks, platform health review, backup verification, minor fixes and CMS help.", "Recurring", "07-Dec-2026", "NOT STARTED", { dueNo: "DUE #1" }),
    ],
  },
  {
    slug: "go-green-international-service-agreement",
    id: "24697000000184380",
    title: "Go Green International - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Go Green International W.L.L",
    owner: MSH,
    createdOn: "27 Nov 2026",
    match: /go\s*green/i,
    obligations: [
      ob("Shopify Ecommerce Development and Setup", "Platform migration (products, images, collections, customers), custom Shopify theme, CRO product pages, on-page SEO and AEO.", "One-Time", "31-Dec-2026", "IN PROGRESS"),
      ob("Data Infrastructure Setup", "GTM, Meta Pixel and conversion tracking, Google Ads conversions, GA4, Clarity and reporting dashboard, event tracking.", "One-Time", "31-Dec-2026", "IN PROGRESS"),
      ob("Ecommerce Website Annual Maintenance", "Monthly check of checkout, payments, shipping, search, tracking; fixes and backend help.", "Recurring", "01-Jan-2027", "NOT STARTED", AMC_OVERDUE),
    ],
  },
  {
    slug: "moori-interiors-service-agreement-5",
    id: "24697000000179012",
    title: "Moori Interiors - Service Agreement",
    status: "DRAFT COMPLETED",
    type: "Service Agreement",
    counterparty: "Moori Interiors",
    owner: MSH,
    createdOn: "27 Nov 2026",
    match: /moori/i,
    obligations: [
      ob("Consultation Landing Page", "Mobile-first landing page, qualifying consultation form, portfolio and trust signals, WhatsApp and tap-to-call.", "One-Time", "14-Dec-2026", "IN PROGRESS"),
      ob("Google Ads - 1 Campaign", "", "Recurring", null, "Scheduled"),
      ob("Meta Ads - 1 Campaign", "", "Recurring", null, "Scheduled"),
    ],
  },
];

/** Contracts that belong to a dashboard client (by name, until contracts are mapped to projects). */
export function contractsFor(clientName: string): Contract[] {
  return CONTRACTS.filter((c) => c.match.test(clientName));
}

/** Contracts no dashboard client matched (so they still show on the page). */
export function unmatchedContracts(clientNames: string[]): Contract[] {
  return CONTRACTS.filter((c) => !clientNames.some((n) => c.match.test(n)));
}

/** "01-Jan-2027" → Date (local midnight) */
export function parseZohoDate(s: string | null): Date | null {
  if (!s) return null;
  const m = s.match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return null;
  const mon = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[2].toLowerCase());
  return mon < 0 ? null : new Date(Number(m[3]), mon, Number(m[1]));
}

export function obligationSummary(c: Contract) {
  const done = c.obligations.filter((o) => o.status === "COMPLETED").length;
  const active = c.obligations.filter((o) => o.status === "IN PROGRESS").length;
  const attention = c.obligations.filter((o) => o.overdueTask).length;
  return { total: c.obligations.length, done, active, attention };
}
