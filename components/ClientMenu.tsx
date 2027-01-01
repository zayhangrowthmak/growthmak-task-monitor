"use client";
// Three-dot menu on a client card or tile (managers): add, replace or remove the client's logo,
// plus a link to the client's Zoho project. Picking an image uploads it straight away.
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { uploadClientLogo, removeClientLogo } from "@/app/actions";
import { Icon } from "./Icon";

export function ClientMenu({ client, uploaded, hasLogo, zohoUrl, className = "" }: { client: string; uploaded: boolean; hasLogo: boolean; zohoUrl?: string | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const firstItem = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItem.current?.focus();
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); root.current?.querySelector<HTMLButtonElement>("[data-trigger]")?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const upload = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    const fd = new FormData();
    fd.set("client", client);
    fd.set("file", f);
    start(async () => {
      const r = await uploadClientLogo(fd);
      if (r?.error) setError(r.error);
      else router.refresh();
      if (file.current) file.current.value = "";
    });
  };
  const remove = () => {
    setOpen(false);
    const fd = new FormData();
    fd.set("client", client);
    start(async () => { await removeClientLogo(fd); router.refresh(); });
  };

  return (
    <div ref={root} className={`relative ${className}`} onClick={(e) => e.stopPropagation()}>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => upload(e.target.files?.[0])} />
      <button
        type="button"
        data-trigger
        aria-label={`More for ${client}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={pending}
        onClick={(e) => { e.preventDefault(); setOpen((v) => !v); }}
        className="flex h-8 w-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-ink/[.06] hover:text-ink focus-visible:text-ink disabled:opacity-60"
      >
        {pending ? <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-ink-3/40 border-t-ink-2" /> : <Icon name="more" size={16} />}
        {pending && <span className="sr-only">Saving logo</span>}
      </button>

      {open && (
        <div role="menu" aria-label={client} className="menu-pop absolute right-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-lg border border-line bg-surface p-1 text-left shadow-[0_12px_32px_-12px_rgb(0_0_0/.3)]">
          <button ref={firstItem} type="button" role="menuitem" className="menu-item" onClick={(e) => { e.preventDefault(); setOpen(false); file.current?.click(); }}>
            <Icon name="upload" size={14} />{hasLogo ? "Change logo" : "Add logo"}
          </button>
          {uploaded && (
            <button type="button" role="menuitem" className="menu-item" onClick={(e) => { e.preventDefault(); remove(); }}>
              <Icon name="x" size={14} />Remove uploaded logo
            </button>
          )}
          {zohoUrl && (
            <a role="menuitem" href={zohoUrl} target="_blank" rel="noreferrer" className="menu-item" onClick={() => setOpen(false)}>
              <Icon name="external" size={14} />Open in Zoho Projects
            </a>
          )}
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] leading-snug text-ink-3">PNG, JPG or WebP, up to 1 MB. Square works best.</p>
        </div>
      )}

      {error && (
        <div role="alert" className="absolute right-0 top-full z-30 mt-1 w-60 rounded-lg border border-line bg-surface p-2.5 text-left text-xs text-ink shadow-[0_12px_32px_-12px_rgb(0_0_0/.3)]">
          <span className="text-crit">Logo not saved.</span> {error}
          <button type="button" className="mt-1.5 block text-ink-2 underline" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
    </div>
  );
}
