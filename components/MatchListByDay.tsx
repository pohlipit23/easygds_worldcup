"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { MatchRow, PredictionRow } from "@/lib/db";
import { dayKeyInTz } from "@/lib/format";
import { isKnockout, isLocked } from "@/lib/rules";
import { MatchCard } from "./MatchCard";
import { Kickoff, kickoffTimeZone, useMounted, useTzMode } from "./time";

function groupKey(match: MatchRow, mode: ReturnType<typeof useTzMode>, mounted: boolean): string {
  const tz = kickoffTimeZone(mode, match.venue_tz, mounted);
  const day = dayKeyInTz(match.kickoff, tz);
  // In stadium mode, keep separate sections per venue timezone.
  return mode === "venue" ? `${day}|${tz ?? "UTC"}` : day;
}

function isTodaySection(
  dayMatches: MatchRow[],
  sectionDay: string,
  mode: ReturnType<typeof useTzMode>,
  mounted: boolean
): boolean {
  const ref = dayMatches[0];
  const tz = kickoffTimeZone(mode, ref.venue_tz, mounted);
  return sectionDay === dayKeyInTz(new Date().toISOString(), tz);
}

function sortByKickoffDesc(a: MatchRow, b: MatchRow): number {
  return b.kickoff.localeCompare(a.kickoff) || b.id - a.id;
}

function sortByKickoffAsc(a: MatchRow, b: MatchRow): number {
  return a.kickoff.localeCompare(b.kickoff) || a.id - b.id;
}

function groupByDay(
  list: MatchRow[],
  mode: ReturnType<typeof useTzMode>,
  mounted: boolean,
  descending: boolean
): [string, MatchRow[]][] {
  const map = new Map<string, MatchRow[]>();
  for (const m of list) {
    const k = groupKey(m, mode, mounted);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(m);
  }
  const sortDay = descending ? sortByKickoffDesc : sortByKickoffAsc;
  const sortMatch = descending ? sortByKickoffDesc : sortByKickoffAsc;
  return [...map.entries()]
    .sort(([, a], [, b]) => sortDay(a[0], b[0]))
    .map(([k, dayMatches]) => [k, [...dayMatches].sort(sortMatch)] as [string, MatchRow[]]);
}

function knockoutHasStarted(matches: MatchRow[]): boolean {
  return matches.some((m) => isKnockout(m.stage) && isLocked(m));
}

function StageSection({
  title,
  defaultOpen,
  matchCount,
  children,
}: {
  title: string;
  defaultOpen: boolean;
  matchCount: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="stagegroup">
      <button
        type="button"
        className="stagehead"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="stagehead-chevron" aria-hidden="true">
          {open ? "▾" : "▸"}
        </span>
        <h2>{title}</h2>
        <span className="mono" style={{ fontSize: 10 }}>
          {matchCount} match{matchCount === 1 ? "" : "es"}
        </span>
      </button>
      {open ? children : null}
    </section>
  );
}

function DaySections({
  dayGroups,
  predictions,
  counts,
  mode,
  mounted,
}: {
  dayGroups: [string, MatchRow[]][];
  predictions: Map<number, PredictionRow>;
  counts: Record<number, number>;
  mode: ReturnType<typeof useTzMode>;
  mounted: boolean;
}) {
  return (
    <>
      {dayGroups.map(([k, dayMatches]) => {
        const sectionDay = k.split("|")[0];
        const today = isTodaySection(dayMatches, sectionDay, mode, mounted);
        return (
          <section key={k}>
            <div className="dayhead">
              <h2>
                {today ? (
                  "Today"
                ) : (
                  <Kickoff
                    iso={dayMatches[0].kickoff}
                    venueTz={dayMatches[0].venue_tz}
                    kind="day"
                  />
                )}
              </h2>
              <span className="mono" style={{ fontSize: 10 }}>
                {dayMatches.length} match{dayMatches.length === 1 ? "" : "es"}
              </span>
            </div>
            <div className="matchlist">
              {dayMatches.map((m) => (
                <MatchCard
                  key={m.id}
                  match={m}
                  myPrediction={predictions.get(m.id)}
                  betCount={counts[m.id] ?? 0}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

export function MatchListByDay({
  matches,
  view,
  myPredictions,
  counts,
}: {
  matches: MatchRow[];
  view: "upcoming" | "results" | "all";
  myPredictions: PredictionRow[];
  counts: Record<number, number>;
}) {
  const mode = useTzMode();
  const mounted = useMounted();
  const predictions = useMemo(
    () => new Map(myPredictions.map((p) => [p.match_id, p])),
    [myPredictions]
  );

  const visible = useMemo(() => {
    let list = matches;
    if (view === "upcoming") {
      const nowIso = new Date().toISOString();
      list = matches.filter((m) => {
        if (m.status === "FINISHED") return false;
        const tz = kickoffTimeZone(mode, m.venue_tz, mounted);
        const matchDay = dayKeyInTz(m.kickoff, tz);
        const today = dayKeyInTz(nowIso, tz);
        return matchDay >= today;
      });
    } else if (view === "results") {
      list = matches.filter((m) => m.status === "FINISHED").sort(sortByKickoffDesc);
    }
    return list;
  }, [matches, view, mode, mounted]);

  const byDay = useMemo(
    () => groupByDay(visible, mode, mounted, view === "results"),
    [visible, mode, mounted, view]
  );

  const resultsByStage = useMemo(() => {
    if (view !== "results") return null;
    const group = visible.filter((m) => !isKnockout(m.stage));
    const knockout = visible.filter((m) => isKnockout(m.stage));
    return {
      group: groupByDay(group, mode, mounted, true),
      knockout: groupByDay(knockout, mode, mounted, true),
      knockoutStarted: knockoutHasStarted(matches),
    };
  }, [visible, view, mode, mounted, matches]);

  if (visible.length === 0) {
    return <div className="empty">Nothing here yet.</div>;
  }

  if (view === "results" && resultsByStage) {
    const { group, knockout, knockoutStarted } = resultsByStage;
    const dayProps = { predictions, counts, mode, mounted };

    return (
      <>
        {knockout.length > 0 ? (
          <StageSection title="Knockout stage" defaultOpen matchCount={knockout.flatMap(([, ms]) => ms).length}>
            <DaySections dayGroups={knockout} {...dayProps} />
          </StageSection>
        ) : null}
        {group.length > 0 ? (
          <StageSection
            title="Group stage"
            defaultOpen={!knockoutStarted}
            matchCount={group.flatMap(([, ms]) => ms).length}
          >
            <DaySections dayGroups={group} {...dayProps} />
          </StageSection>
        ) : null}
      </>
    );
  }

  return <DaySections dayGroups={byDay} predictions={predictions} counts={counts} mode={mode} mounted={mounted} />;
}
