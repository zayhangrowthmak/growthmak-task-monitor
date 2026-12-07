import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { config } from "@/lib/config";
import { contractTree } from "@/lib/branch";
import { Icon } from "@/components/Icon";
import BranchView from "@/components/BranchView";

export default async function ContractMap({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdmin();
  const { slug } = await params;
  const tree = await contractTree(decodeURIComponent(slug));
  if (!tree) notFound();
  const obligations = tree.root.obligations.length + tree.orders.reduce((n, c) => n + c.obligations.length, 0);
  const summary = `${tree.root.title}${tree.orders.length ? ` and ${tree.orders.length} service order${tree.orders.length === 1 ? "" : "s"}` : ""} · ${obligations} obligation${obligations === 1 ? "" : "s"}`;
  return (
    <div className="-mt-3">
      <BranchView
        tree={tree}
        demo={config.demoMode}
        header={
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/clients?view=cards" aria-label="Back to Clients" title="Back to Clients" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-field text-ink-2 transition hover:bg-plane hover:text-ink active:scale-95">
              <Icon name="arrowRight" size={14} className="rotate-180" />
            </Link>
            <h1 className="shrink-0 text-base font-semibold tracking-tight">{tree.client} · contract map</h1>
            <span className="hidden min-w-0 truncate text-[13px] text-ink-3 xl:inline" title={summary}>{summary}</span>
          </div>
        }
      />
    </div>
  );
}
