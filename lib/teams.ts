import type { MatchRow } from "./db";
import type { GroupStanding } from "./queries";

export type TeamSide = { team: string; tla: string | null; crest: string | null };

export type FdTeam = {
  id?: number | null;
  name?: string | null;
  shortName?: string | null;
  tla?: string | null;
  crest?: string | null;
};

export function isPlaceholderLabel(label: string | null | undefined): boolean {
  if (!label) return true;
  const s = label.trim();
  if (!s || s.toUpperCase() === "TBD") return true;
  return /winner|runner-up|runners-up|1st|2nd|3rd|third|fourth/i.test(s);
}

function apiSideLabel(side: FdTeam | null | undefined): string | null {
  if (!side) return null;
  const label = (side.shortName ?? side.name)?.trim();
  if (!label || label.toUpperCase() === "TBD") return null;
  return label;
}

function usableLabel(team: FdTeam | null | undefined): string | null {
  const label = apiSideLabel(team);
  if (!label || isPlaceholderLabel(label)) return null;
  return label;
}

/** football-data list responses often ship teams as id-only stubs — collect full rows first. */
export function buildTeamCacheFromApi(matches: { homeTeam?: FdTeam | null; awayTeam?: FdTeam | null }[]): Map<number, TeamSide> {
  const cache = new Map<number, TeamSide>();
  for (const m of matches) {
    for (const side of [m.homeTeam, m.awayTeam]) {
      if (!side?.id) continue;
      const label = usableLabel(side);
      if (!label) continue;
      const entry: TeamSide = {
        team: label,
        tla: side.tla ?? null,
        crest: side.crest ?? null,
      };
      const prev = cache.get(side.id);
      if (!prev || isPlaceholderLabel(prev.team)) cache.set(side.id, entry);
    }
  }
  return cache;
}

export function loadTeamCacheFromDb(
  rows: { home_team_id: number | null; away_team_id: number | null; home_team: string | null; away_team: string | null; home_tla: string | null; away_tla: string | null; home_crest: string | null; away_crest: string | null }[]
): Map<number, TeamSide> {
  const cache = new Map<number, TeamSide>();
  for (const r of rows) {
    if (r.home_team_id && r.home_team && !isPlaceholderLabel(r.home_team)) {
      cache.set(r.home_team_id, { team: r.home_team, tla: r.home_tla, crest: r.home_crest });
    }
    if (r.away_team_id && r.away_team && !isPlaceholderLabel(r.away_team)) {
      cache.set(r.away_team_id, { team: r.away_team, tla: r.away_tla, crest: r.away_crest });
    }
  }
  return cache;
}

export function resolveFdTeam(
  side: FdTeam | null | undefined,
  cache: Map<number, TeamSide>
): { team: TeamSide | null; teamId: number | null; placeholder: string | null } {
  if (!side) return { team: null, teamId: null, placeholder: null };
  const label = usableLabel(side);
  if (label) {
    return {
      teamId: side.id ?? null,
      team: { team: label, tla: side.tla ?? null, crest: side.crest ?? null },
      placeholder: null,
    };
  }
  if (side.id != null) {
    const cached = cache.get(side.id);
    if (cached) return { teamId: side.id, team: cached, placeholder: null };
  }
  const raw = apiSideLabel(side);
  return {
    teamId: side.id ?? null,
    team: null,
    placeholder: raw && isPlaceholderLabel(raw) ? raw : null,
  };
}

/** Parse football-data knockout placeholders like "Winner Group A" or "Runner-up Group B". */
export function parseGroupPlaceholder(label: string): { rank: 1 | 2 | 3; group: string } | null {
  const groupMatch = label.match(/Group\s+([A-L])\b/i);
  if (!groupMatch) return null;
  const group = groupMatch[1].toUpperCase();
  if (/winner|\b1st\b|first/i.test(label)) return { rank: 1, group };
  if (/runner-up|runners-up|\b2nd\b|second/i.test(label)) return { rank: 2, group };
  if (/\b3rd\b|third/i.test(label)) return { rank: 3, group };
  return null;
}

function groupIsComplete(table: GroupStanding[]): boolean {
  return table.length >= 4 && table.every((t) => t.played >= 3);
}

function applyTeamSide(match: MatchRow, side: "home" | "away", team: TeamSide): MatchRow {
  if (side === "home") {
    if (match.home_team && !isPlaceholderLabel(match.home_team)) return match;
    return { ...match, home_team: team.team, home_tla: team.tla, home_crest: team.crest };
  }
  if (match.away_team && !isPlaceholderLabel(match.away_team)) return match;
  return { ...match, away_team: team.team, away_tla: team.tla, away_crest: team.crest };
}

function resolveSideFromGroups(
  match: MatchRow,
  side: "home" | "away",
  groups: Map<string, GroupStanding[]>
): MatchRow {
  const label = side === "home" ? match.home_team : match.away_team;
  if (!isPlaceholderLabel(label)) return match;
  const parsed = label ? parseGroupPlaceholder(label) : null;
  if (!parsed) return match;
  const table = groups.get(`Group ${parsed.group}`);
  if (!table || !groupIsComplete(table)) return match;
  const row = table[parsed.rank - 1];
  if (!row) return match;
  return applyTeamSide(match, side, { team: row.team, tla: row.tla, crest: row.crest });
}

export function buildTeamCacheFromMatches(matches: MatchRow[]): Map<number, TeamSide> {
  const cache = new Map<number, TeamSide>();
  for (const m of matches) {
    for (const [id, team, tla, crest] of [
      [m.home_team_id, m.home_team, m.home_tla, m.home_crest],
      [m.away_team_id, m.away_team, m.away_tla, m.away_crest],
    ] as const) {
      if (id && team && !isPlaceholderLabel(team)) {
        const prev = cache.get(id);
        if (!prev || isPlaceholderLabel(prev.team)) {
          cache.set(id, { team, tla, crest });
        }
      }
    }
  }
  return cache;
}

/** Restore names from stored football-data team ids when labels were wiped by sync. */
export function resolveKnockoutTeamIds(koMatches: MatchRow[], allMatches: MatchRow[]): MatchRow[] {
  const cache = buildTeamCacheFromMatches(allMatches);
  return koMatches.map((m) => {
    let updated = m;
    if (isPlaceholderLabel(m.home_team) && m.home_team_id) {
      const t = cache.get(m.home_team_id);
      if (t) updated = applyTeamSide(updated, "home", t);
    }
    if (isPlaceholderLabel(m.away_team) && m.away_team_id) {
      const t = cache.get(m.away_team_id);
      if (t) updated = applyTeamSide(updated, "away", t);
    }
    return updated;
  });
}

/** Fill R32+ slots from completed group tables when the feed still has placeholders. */
export function resolveKnockoutFromGroups(
  koMatches: MatchRow[],
  groups: Map<string, GroupStanding[]>
): MatchRow[] {
  return koMatches.map((m) => {
    let updated = resolveSideFromGroups(m, "home", groups);
    updated = resolveSideFromGroups(updated, "away", groups);
    return updated;
  });
}

/** Resolve knockout team names from ids, placeholders, and group tables. */
export function resolveKnockoutMatches(
  matches: MatchRow[],
  groups: Map<string, GroupStanding[]>
): MatchRow[] {
  const ko = matches.filter((m) => m.stage !== "GROUP_STAGE");
  const resolved = resolveKnockoutFromGroups(resolveKnockoutTeamIds(ko, matches), groups);
  const byId = new Map(resolved.map((m) => [m.id, m]));
  return matches.map((m) => byId.get(m.id) ?? m);
}
