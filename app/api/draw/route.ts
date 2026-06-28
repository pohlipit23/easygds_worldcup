import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { enrichKnockoutBracket } from "@/lib/bracket";
import { maybeSync } from "@/lib/fd";
import { allMatches, groupStandings } from "@/lib/queries";
import { isKnockout } from "@/lib/rules";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await maybeSync();
  const matches = allMatches();
  const koMatches = enrichKnockoutBracket(matches.filter((m) => isKnockout(m.stage)));
  const groups = groupStandings();

  return NextResponse.json({
    koMatches,
    groups: [...groups.entries()],
  });
}
