import { serverTx } from "@/lib/lang";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isTeamAdmin } from "@/lib/team";
import { parseBlocks } from "@/lib/tags";
import type { Block } from "@/lib/types";
import { NextRequest } from "next/server";

/**
 * Merges threads that were posted separately (staff post the same practice in different ways) into one.
 * The kept thread's blocks stay first; each other thread follows as a set of its own, headed by its title,
 * and brings its comments along (re-pointed at the blocks' new positions) and its tags. The other threads
 * are then removed. Their media is still referenced by the kept thread, so nothing is parked for deletion.
 * Team admins only (staff), and every thread must be in the same team.
 */
export async function POST(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Login required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { targetId?: unknown; sourceIds?: unknown } | null;
  const targetId = typeof body?.targetId === "string" ? body.targetId : "";
  const sourceIds = Array.isArray(body?.sourceIds)
    ? [...new Set(body.sourceIds.filter((x): x is string => typeof x === "string" && x !== targetId))]
    : [];
  if (!targetId || sourceIds.length === 0) {
    return Response.json({ error: await serverTx("統合するスレッドを2つ以上選んでください", "Choose 2 or more threads to merge") }, { status: 400 });
  }

  const posts = await prisma.post.findMany({
    where: { id: { in: [targetId, ...sourceIds] } },
    include: { tags: { select: { id: true } } },
  });
  const target = posts.find((p) => p.id === targetId);
  if (!target || posts.length !== sourceIds.length + 1) {
    return Response.json({ error: await serverTx("スレッドが見つかりません", "Thread not found") }, { status: 404 });
  }
  if (posts.some((p) => p.teamId !== target.teamId)) {
    return Response.json({ error: await serverTx("別のチームのスレッドは統合できません", "Threads of different teams can’t be merged") }, { status: 400 });
  }
  if (!(await isTeamAdmin(userId, target.teamId))) {
    return Response.json({ error: await serverTx("スレッドを統合できるのはスタッフのみです", "Only staff can merge threads") }, { status: 403 });
  }

  // The others in the order they were posted.
  const sources = posts
    .filter((p) => p.id !== targetId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const blocks: Block[] = parseBlocks(target.blocks);
  const moves: { postId: string; offset: number }[] = [];
  for (const s of sources) {
    const sb = parseBlocks(s.blocks);
    moves.push({ postId: s.id, offset: blocks.length });
    sb.forEach((b, i) =>
      blocks.push(i === 0 ? { ...b, groupStart: true, groupTitle: b.groupTitle || s.title } : b)
    );
  }
  const tagIds = [...new Set(posts.flatMap((p) => p.tags.map((t) => t.id)))];

  await prisma.$transaction(async (tx) => {
    for (const { postId, offset } of moves) {
      const msgs = await tx.message.findMany({ where: { postId }, select: { id: true, blockRef: true } });
      for (const m of msgs) {
        await tx.message.update({
          where: { id: m.id },
          data: { postId: targetId, blockRef: m.blockRef == null ? null : m.blockRef + offset },
        });
      }
    }
    await tx.post.update({
      where: { id: targetId },
      data: {
        blocks: JSON.stringify(blocks),
        groupId: target.groupId ?? sources.find((s) => s.groupId)?.groupId ?? null,
        tags: { set: tagIds.map((id) => ({ id })) },
      },
    });
    await tx.post.deleteMany({ where: { id: { in: sources.map((s) => s.id) } } });
  });

  return Response.json({ ok: true, id: targetId });
}
