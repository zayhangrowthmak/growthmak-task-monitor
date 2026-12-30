// Zoho Cliq: personal cards from the Task Monitor bot (no shared channel).
// Uses the bot's message endpoint with a webhook token (zapikey) and `userids`, which delivers the
// card to each named person's chat with the bot. A person gets cards once they have the bot in
// their Cliq (they open it once, or an admin adds the bot for the whole organisation).
import { config } from "./config";
import { prisma } from "./db";
import { getSettings } from "./settings";
import { outsideQuietHours } from "./workdays";

export const cliqConfigured = () => Boolean(config.cliq.botName && config.cliq.webhookToken);

/** What a card looks like on the wire (Cliq message object). */
export type CliqCard = {
  text: string;
  card?: { title?: string; theme?: string; thumbnail?: string };
  slides?: { type: "table" | "label" | "text" | "list"; title?: string; data: unknown }[];
  buttons?: { label: string; type?: "+" | "-"; action: { type: "open.url"; data: { web: string } } }[];
};

/** The address Cliq knows a person by: their Cliq email from Settings, else their Zoho email. */
export const cliqAddress = (u: { email: string; cliqEmail?: string | null }) => (u.cliqEmail || u.email).trim().toLowerCase();

const botUrl = () => {
  const url = new URL(`${config.cliq.apiBase}/api/v2/bots/${encodeURIComponent(config.cliq.botName)}/message`);
  url.searchParams.set("zapikey", config.cliq.webhookToken);
  return url;
};

/** Send one card to these people (their chat with the bot). */
export async function sendToPeople(to: string[], msg: CliqCard): Promise<{ ok: boolean; error?: string }> {
  if (!cliqConfigured()) return { ok: false, error: "Cliq not configured (CLIQ_BOT_NAME / CLIQ_WEBHOOK_TOKEN)" };
  const ids = [...new Set(to.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")))];
  if (!ids.length) return { ok: false, error: "no recipients" };
  const body = { ...msg, text: msg.text.slice(0, 4900), userids: ids.join(",") };
  try {
    const res = await fetch(botUrl(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
}

/** Mention a person in card text. */
export const mention = (u: { email: string; cliqEmail?: string | null; name: string }) => (u.email.includes("@") || u.cliqEmail ? `{@${cliqAddress(u)}}` : u.name);

/**
 * Queue a personal card. Quiet hours (default 20:00–09:00 IST) hold it until the morning
 * unless ignoreQuiet. The outbox row keeps the recipients and the card as JSON in `text`.
 */
export async function enqueue(p: { kind: string; to: string[]; card: CliqCard; taskId?: string; month?: string; state?: string; at?: Date; ignoreQuiet?: boolean }) {
  if (!p.to.length) return null;
  const s = await getSettings();
  const at = p.at ?? new Date();
  const notBefore = p.ignoreQuiet ? at : outsideQuietHours(at, s.quietStart, s.quietEnd);
  return prisma.cliqOutbox.create({ data: { kind: p.kind, text: JSON.stringify({ to: p.to, card: p.card }), taskId: p.taskId, month: p.month, state: p.state, notBefore } });
}

/** Send what's due. Old channel posts still waiting in the outbox (plain text, no recipients) are dropped. */
export async function flushOutbox(): Promise<number> {
  if (!cliqConfigured()) return 0;
  const due = await prisma.cliqOutbox.findMany({ where: { sentAt: null, notBefore: { lte: new Date() }, attempts: { lt: 5 } }, orderBy: { createdAt: "asc" }, take: 20 });
  let sent = 0;
  for (const m of due) {
    let parsed: { to: string[]; card: CliqCard } | null = null;
    try {
      const j = JSON.parse(m.text);
      if (Array.isArray(j?.to) && j?.card?.text) parsed = j;
    } catch {}
    if (!parsed) {
      await prisma.cliqOutbox.update({ where: { id: m.id }, data: { attempts: 5, error: "dropped: old channel post (the shared channel is no longer used)" } });
      continue;
    }
    const res = await sendToPeople(parsed.to, parsed.card);
    if (res.ok) sent++;
    await prisma.cliqOutbox.update({ where: { id: m.id }, data: res.ok ? { sentAt: new Date(), attempts: { increment: 1 }, error: null } : { attempts: { increment: 1 }, error: res.error ?? "failed" } });
  }
  return sent;
}
