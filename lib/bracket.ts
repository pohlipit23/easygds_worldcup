import type { MatchRow } from "./db";

type TeamSide = { team: string; tla: string | null; crest: string | null };

const STAGE_CHAIN = ["LAST_32", "LAST_16", "QUARTER_FINALS", "SEMI_FINALS"] as const;

function sortStage(matches: MatchRow[]): MatchRow[] {
  return [...matches].sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id - b.id);
}

function winningSide(match: MatchRow): TeamSide | null {
  if (match.status !== "FINISHED" || !match.winner || match.winner === "DRAW") return null;
  if (match.winner === "HOME_TEAM") {
    return match.home_team
      ? { team: match.home_team, tla: match.home_tla, crest: match.home_crest }
      : null;
  }
  return match.away_team
    ? { team: match.away_team, tla: match.away_tla, crest: match.away_crest }
    : null;
}

function losingSide(match: MatchRow): TeamSide | null {
  if (match.status !== "FINISHED" || !match.winner || match.winner === "DRAW") return null;
  if (match.winner === "HOME_TEAM") {
    return match.away_team
      ? { team: match.away_team, tla: match.away_tla, crest: match.away_crest }
      : null;
  }
  return match.home_team
    ? { team: match.home_team, tla: match.home_tla, crest: match.home_crest }
    : null;
}

function applyTeamSide(match: MatchRow, side: "home" | "away", team: TeamSide): MatchRow {
  if (side === "home") {
    if (match.home_team) return match;
    return { ...match, home_team: team.team, home_tla: team.tla, home_crest: team.crest };
  }
  if (match.away_team) return match;
  return { ...match, away_team: team.team, away_tla: team.tla, away_crest: team.crest };
}

/** Fill later-round TBD slots from finished earlier-round winners. */
export function enrichKnockoutBracket(matches: MatchRow[]): MatchRow[] {
  const byStage = new Map<string, MatchRow[]>();
  for (const m of matches) {
    if (!byStage.has(m.stage)) byStage.set(m.stage, []);
    byStage.get(m.stage)!.push(m);
  }

  const enriched = new Map<number, MatchRow>(matches.map((m) => [m.id, { ...m }]));

  for (let si = 1; si < STAGE_CHAIN.length; si++) {
    const stage = STAGE_CHAIN[si];
    const prevStage = STAGE_CHAIN[si - 1];
    const current = sortStage(byStage.get(stage) ?? []);
    const previous = sortStage(
      (byStage.get(prevStage) ?? []).map((m) => enriched.get(m.id)!)
    );

    for (let i = 0; i < current.length; i++) {
      let updated = enriched.get(current[i].id)!;
      const prevHome = previous[2 * i];
      const prevAway = previous[2 * i + 1];
      const homeWinner = prevHome ? winningSide(prevHome) : null;
      const awayWinner = prevAway ? winningSide(prevAway) : null;
      if (homeWinner) updated = applyTeamSide(updated, "home", homeWinner);
      if (awayWinner) updated = applyTeamSide(updated, "away", awayWinner);
      enriched.set(updated.id, updated);
    }
  }

  const semis = sortStage((byStage.get("SEMI_FINALS") ?? []).map((m) => enriched.get(m.id)!));
  for (const stage of ["FINAL", "THIRD_PLACE"] as const) {
    const round = sortStage(byStage.get(stage) ?? []);
    if (round.length === 0) continue;
    let updated = enriched.get(round[0].id)!;
    const sf0 = semis[0];
    const sf1 = semis[1];
    if (stage === "FINAL") {
      if (sf0) {
        const w = winningSide(sf0);
        if (w) updated = applyTeamSide(updated, "home", w);
      }
      if (sf1) {
        const w = winningSide(sf1);
        if (w) updated = applyTeamSide(updated, "away", w);
      }
    } else {
      if (sf0) {
        const l = losingSide(sf0);
        if (l) updated = applyTeamSide(updated, "home", l);
      }
      if (sf1) {
        const l = losingSide(sf1);
        if (l) updated = applyTeamSide(updated, "away", l);
      }
    }
    enriched.set(updated.id, updated);
  }

  return matches.map((m) => enriched.get(m.id) ?? m);
}
