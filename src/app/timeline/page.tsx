import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { GET as teamsGET } from "@/app/api/teams/route";
import { GET as postsGET } from "@/app/api/posts/route";
import { GET as tagsGET } from "@/app/api/tags/route";
import { GET as groupsGET } from "@/app/api/groups/route";
import { ACTIVE_TEAM_COOKIE } from "@/lib/team";
import Board, { type BoardData } from "./Board";

// The board's data goes out with the page (the same answers as its APIs give), instead of the browser asking for the
// teams and then for the posts, tags and groups: every round trip passes through the schedule app's server, and on a slow
// day each one adds seconds.
async function boardData(): Promise<BoardData | null> {
  try {
    const t = await teamsGET();
    if (!t.ok) return null;
    const teams: BoardData["teams"] = await t.json();
    if (!teams.length) return { teams, teamId: null, posts: [], tags: [], groups: [] };
    const activeId = (await cookies()).get(ACTIVE_TEAM_COOKIE)?.value;
    const teamId = teams.find((x) => x.id === activeId)?.id ?? teams[0].id;
    const ask = (k: string) => new NextRequest(`http://localhost/api/${k}?teamId=${teamId}`);
    const all = await Promise.all([postsGET(ask("posts")), tagsGET(ask("tags")), groupsGET(ask("groups"))]);
    if (all.some((r) => !r.ok)) return null;
    const [posts, tags, groups] = await Promise.all(all.map((r) => r.json()));
    return { teams, teamId, posts, tags, groups };
  } catch {
    return null; // the board asks for it itself
  }
}

export default async function TimelinePage() {
  return <Board initial={await boardData()} />;
}
