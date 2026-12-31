"use client";
// Pick an image and it uploads straight away; shows progress and any problem inline.
import { useRef, useState, useTransition } from "react";
import { uploadClientLogo, removeClientLogo } from "@/app/actions";
import { Icon } from "./Icon";

export function LogoUploader({ client, uploaded }: { client: string; uploaded: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const pick = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    const fd = new FormData();
    fd.set("client", client);
    fd.set("file", f);
    start(async () => {
      const r = await uploadClientLogo(fd);
      if (r?.error) setError(r.error);
      if (input.current) input.current.value = "";
    });
  };
  const remove = () => {
    const fd = new FormData();
    fd.set("client", client);
    start(async () => { await removeClientLogo(fd); });
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={`Logo for ${client}`} onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" className="btn !min-h-[30px] text-[13px]" disabled={pending} onClick={() => input.current?.click()}>
          <Icon name="upload" size={13} />{pending ? "Saving…" : uploaded ? "Replace" : "Upload"}
        </button>
        {uploaded && <button type="button" className="btn !min-h-[30px] text-[13px] text-ink-2" disabled={pending} onClick={remove}>Remove</button>}
      </div>
      {error && <p role="alert" className="max-w-[16rem] text-right text-xs text-crit">{error}</p>}
    </div>
  );
}
