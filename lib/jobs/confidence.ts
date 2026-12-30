import { prisma } from "../db";
import { computeConfidence } from "../confidence";

/** Re-score every open task (time moves even when Zoho doesn't). Cliq alerts live in lib/jobs/alerts.ts. */
export async function refreshConfidence(opts: { silent?: boolean; taskIds?: string[] } = {}): Promise<{ changed: number; alerts: number }> {
  const tasks = await prisma.task.findMany({
    where: {
      deleted: false,
      NOT: { AND: [{ assignees: { some: {} } }, { assignees: { every: { user: { active: false } } } }] },
      ...(opts.taskIds ? { id: { in: opts.taskIds } } : {}),
    },
    include: { project: true, assignees: { include: { user: true } } },
  });
  const now = new Date();
  let changed = 0;

  for (const t of tasks) {
    const r = computeConfidence(
      {
        bucket: t.bucket,
        isClosed: t.isClosed,
        startDate: t.startDate,
        dueDate: t.dueDate,
        createdAt: t.createdAtZoho,
        completedAt: t.completedAt,
        completionPct: t.completionPct,
        flaggedAtRisk: t.flaggedAtRisk,
      },
      now
    );
    if (r.level === t.confidence && r.reason === t.confidenceReason) continue;
    changed++;
    await prisma.task.update({
      where: { id: t.id },
      data: { confidence: r.level, confidenceReason: r.reason, confidenceAt: now, ...(r.level === "DONE" ? { flaggedAtRisk: false } : {}) },
    });

  }
  return { changed, alerts: 0 };
}
