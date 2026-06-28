"use client";

import { useCallback, useEffect, useState } from "react";
import type { MatchRow } from "@/lib/db";
import type { GroupStanding } from "@/lib/queries";
import { Bracket } from "./Bracket";
import { TeamBadge } from "./TeamBadge";

const POLL_MS = 60 * 1000;

export function DrawBracket({
  initialKo,
  initialGroups,
  hasFixtures,
}: {
  initialKo: MatchRow[];
  initialGroups: [string, GroupStanding[]][];
  hasFixtures: boolean;
}) {
  const [koMatches, setKoMatches] = useState(initialKo);
  const [groups, setGroups] = useState(initialGroups);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/draw", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        koMatches: MatchRow[];
        groups: [string, GroupStanding[]][];
      };
      setKoMatches(data.koMatches);
      setGroups(data.groups);
    } catch {
      // Keep showing the last good snapshot.
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  return (
    <>
      {koMatches.length === 0 && hasFixtures ? (
        <p style={{ color: "var(--text-muted)", fontSize: 14.5 }}>
          The bracket fills in as the knockout draw is decided.
        </p>
      ) : null}
      <Bracket matches={koMatches} />

      <div className="dayhead" style={{ marginTop: 28 }}>
        <h2>Groups</h2>
      </div>
      {groups.length === 0 ? (
        <div className="empty">Group tables appear once fixtures are loaded.</div>
      ) : (
        <div className="groups-grid">
          {groups.map(([name, standings]) => (
            <div className="card" key={name} style={{ padding: "10px 14px" }}>
              <p className="mono" style={{ margin: "0 0 6px" }}>
                {name}
              </p>
              <table className="grouptable">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th>P</th>
                    <th>GD</th>
                    <th>Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((s, i) => (
                    <tr key={s.team} className={i < 2 ? "q" : ""}>
                      <td className="t" title={s.team}>
                        <span className="team">
                          <TeamBadge crest={s.crest} tla={s.tla} name={s.team} />
                          <span className="name">{s.tla ?? s.team}</span>
                        </span>
                      </td>
                      <td>{s.played}</td>
                      <td>
                        {s.gf - s.ga > 0 ? "+" : ""}
                        {s.gf - s.ga}
                      </td>
                      <td style={{ fontWeight: 700 }}>{s.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
