import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { enrichKnockoutBracket } from "@/lib/bracket";
import { maybeSync } from "@/lib/fd";
import { allMatches, groupStandings } from "@/lib/queries";
import { isKnockout } from "@/lib/rules";
import { DrawBracket } from "@/components/DrawBracket";

export const dynamic = "force-dynamic";

export default async function DrawPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  await maybeSync();

  const matches = allMatches();
  const koMatches = enrichKnockoutBracket(matches.filter((m) => isKnockout(m.stage)));
  const groups = groupStandings();

  return (
    <div className="shell-wide" style={{ margin: "0 auto" }}>
      <div className="dayhead">
        <h2>The road to the final</h2>
      </div>
      <DrawBracket
        initialKo={koMatches}
        initialGroups={[...groups.entries()]}
        hasFixtures={matches.length > 0}
      />
      <p className="mono" style={{ fontSize: 10, marginTop: 10 }}>
        Top two of each group qualify directly · best thirds advance to the round of 32
      </p>
    </div>
  );
}
