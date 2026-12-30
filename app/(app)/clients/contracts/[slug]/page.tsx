import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { contractTree } from "@/lib/branch";
import BranchView from "@/components/BranchView";

export default async function ContractMap({ params }: { params: Promise<{ slug: string }> }) {
  await requireUser();
  const { slug } = await params;
  const tree = await contractTree(decodeURIComponent(slug));
  if (!tree) notFound();
  const obligations = tree.root.obligations.length + tree.orders.reduce((n, c) => n + c.obligations.length, 0);
  const summary = `${tree.root.title}${tree.orders.length ? ` and ${tree.orders.length} service order${tree.orders.length === 1 ? "" : "s"}` : ""} · ${obligations} obligation${obligations === 1 ? "" : "s"}`;
  return <BranchView tree={tree} demo={config.demoMode} title={`${tree.client} · contract map`} summary={summary} backHref="/clients?view=cards" />;
}
