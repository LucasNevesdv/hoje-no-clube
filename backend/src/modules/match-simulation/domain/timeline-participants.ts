import { opposite, type FieldChange, type MatchEvent, type MatchInput, type MatchTeam, type Side } from "./model.js";
import { emergencyKeeper } from "./profiles.js";
import { chronologicalChanges } from "./validate-input.js";

function initialParticipants(team: MatchTeam) {
  const keeperSlot = team.starters.find(slot => slot.position === "GK")!;
  return {
    active: new Set(team.starters.map(slot => slot.occurrenceId!)),
    bench: new Set(team.reserves),
    players: new Map(team.players.map(player => [player.occurrenceId, player])),
    keeperSlot,
    keeper: keeperSlot.occurrenceId
  };
}

export function trackTimelineParticipants(legacy: boolean, input?: MatchInput) {
  const roster = input && { home: initialParticipants(input.home), away: initialParticipants(input.away) };
  const changes = chronologicalChanges(input?.changes ?? []);
  let nextChange = 0;
  const sideByAthlete = new Map<string, Side>();
  const removed = new Set<string>();
  const inferSide = (id: string, side: Side): boolean => {
    const prior = sideByAthlete.get(id);
    if (prior !== undefined) return prior === side;
    sideByAthlete.set(id, side);
    return true;
  };
  const active = (id: string, side: Side): boolean => roster ? roster[side].active.has(id) :
    !removed.has(id) && inferSide(id, side);
  const outfield = (id: string, side: Side): boolean => active(id, side) && (!roster || roster[side].keeper !== id);
  const keeper = (id: string | null, side: Side): boolean => roster ? roster[side].keeper === id :
    id === null || active(id, side);

  function matchesChange(event: Extract<MatchEvent, { type: "field_change" }>, change?: FieldChange): boolean {
    return change?.minute === event.minute && change.side === event.side && change.reason === event.reason &&
      change.outOccurrenceId === event.outOccurrenceId && change.inOccurrenceId === event.inOccurrenceId;
  }

  return {
    check(event: MatchEvent): boolean {
      switch (event.type) {
        case "possession":
          return legacy || !roster || (roster.home.keeper !== null && roster.away.keeper !== null);
        case "field_change": {
          const { side, outOccurrenceId, inOccurrenceId } = event;
          if (!active(outOccurrenceId, side)) return false;
          if (roster) {
            if (!matchesChange(event, changes[nextChange++])) return false;
            const team = roster[side];
            team.active.delete(outOccurrenceId);
            if (inOccurrenceId !== undefined) {
              if (!team.bench.delete(inOccurrenceId)) return false;
              team.active.add(inOccurrenceId);
            }
            if (team.keeper === outOccurrenceId) team.keeper = inOccurrenceId ?? null;
            return team.active.size >= 7;
          }
          removed.add(outOccurrenceId);
          // A replacement cannot have appeared before its first entrance, even if the initial line-up is absent.
          return inOccurrenceId === undefined || (!sideByAthlete.has(inOccurrenceId) && inferSide(inOccurrenceId, side));
        }
        case "keeper_reassigned": {
          if (!active(event.playerId, event.side)) return false;
          if (!roster) return true;
          const team = roster[event.side];
          if (team.keeper !== null) return false;
          if (emergencyKeeper(team.active, team.players, team.keeperSlot)?.id !== event.playerId) return false;
          team.keeper = event.playerId;
          return true;
        }
        case "progression":
          return event.passerId !== event.receiverId && outfield(event.passerId, event.side) && outfield(event.receiverId, event.side);
        case "turnover":
          return outfield(event.playerId, event.side) && outfield(event.recoveredById, opposite(event.side));
        case "chance":
          return outfield(event.playerId, event.side);
        case "shot":
          return outfield(event.playerId, event.side) && keeper(event.keeperId, opposite(event.side)) &&
            (event.assistId === null || event.outcome === "goal" && event.assistId !== event.playerId && outfield(event.assistId, event.side));
        case "penalty":
          return active(event.playerId, event.side) && keeper(event.keeperId, opposite(event.side));
        default:
          return true;
      }
    },
    completed(lastMinute: number): boolean {
      return changes[nextChange] === undefined || changes[nextChange]!.minute > lastMinute;
    }
  };
}
