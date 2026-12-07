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
  return (
    <div>
      <Link href="/clients?view=cards" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
        <Icon name="arrowRight" size={14} className="rotate-180" />Clients
      </Link>
      <div className="mt-2 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{tree.client} · contract map</h1>
          <p className="mt-1 text-sm text-ink-2">
            {tree.root.title}
            {tree.orders.length ? ` and ${tree.orders.length} service order${tree.orders.length === 1 ? "" : "s"}` : ""} · {obligations} obligation{obligations === 1 ? "" : "s"}. Hover a card for its details and links; click it to grow the next branch.
          </p>
        </div>
      </div>
      <BranchView tree={tree} demo={config.demoMode} />
    </div>
  );
}
