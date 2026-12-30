import { opposite, type FieldChange, type MatchEvent, type MatchInput, type MatchTeam, type Side } from "./model.js";
import { activePlayer, emergencyKeeper, penaltyOrder } from "./profiles.js";
import { chronologicalChanges } from "./validate-input.js";

function initialParticipants(team: MatchTeam) {
  const keeperSlot = team.starters.find(slot => slot.position === "GK")!;
  return {
    active: new Map(team.starters.map(slot => [slot.occurrenceId!, slot])),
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
  const inferredStarters = { home: 0, away: 0 };
  const removed = new Set<string>();
  const remaining = { home: 11, away: 11 };
  const takers: Record<Side, string[]> = { home: [], away: [] };
  const observedKeepers: Partial<Record<Side, string>> = {};
  const observedOutfield = new Set<string>();
  const possibleKeeperRemoval: Partial<Record<Side, number>> = {};
  const inferSide = (id: string, side: Side, starting = true): boolean => {
    const prior = sideByAthlete.get(id);
    if (prior !== undefined) return prior === side;
    if (starting && ++inferredStarters[side] > 11) return false;
    sideByAthlete.set(id, side);
    return true;
  };
  const active = (id: string, side: Side): boolean => roster ? roster[side].active.has(id) :
    !removed.has(id) && inferSide(id, side);
  const outfield = (id: string, side: Side): boolean => {
    if (!active(id, side)) return false;
    if (roster) return roster[side].keeper !== id;
    if (observedKeepers[side] === id) return false;
    observedOutfield.add(id);
    return true;
  };
  const keeper = (id: string | null, side: Side): boolean => {
    if (roster) return roster[side].keeper === id;
    const known = observedKeepers[side];
    if (id === null) return known === undefined;
    if ((known !== undefined && known !== id) || observedOutfield.has(id) || !active(id, side)) return false;
    observedKeepers[side] = id;
    return true;
  };

  function matchesChange(event: Extract<MatchEvent, { type: "field_change" }>, change?: FieldChange): boolean {
    return change?.minute === event.minute && change.side === event.side && change.reason === event.reason &&
      change.outOccurrenceId === event.outOccurrenceId && change.inOccurrenceId === event.inOccurrenceId;
  }

  return {
    check(event: MatchEvent): boolean {
      switch (event.type) {
        case "foul": return active(event.playerId, event.side) && active(event.victimId, opposite(event.side));
        case "card":
        case "injury": return active(event.playerId, event.side);
        case "player_removed": {
          if (!active(event.playerId, event.side)) return false;
          removed.add(event.playerId);
          if (roster) {
            const team = roster[event.side];
            team.active.delete(event.playerId);
            if (team.keeper === event.playerId) team.keeper = null;
            return team.active.size >= 7;
          }
          if (observedKeepers[event.side] === event.playerId || !observedOutfield.has(event.playerId)) {
            possibleKeeperRemoval[event.side] = event.minute;
            delete observedKeepers[event.side];
          }
          return --remaining[event.side] >= 7;
        }
        case "possession":
          return legacy || !roster || (roster.home.keeper !== null && roster.away.keeper !== null);
        case "field_change": {
          const { side, outOccurrenceId, inOccurrenceId } = event;
          if (!active(outOccurrenceId, side)) return false;
          if (roster) {
            if (!matchesChange(event, changes[nextChange++])) return false;
            const team = roster[side];
            const slot = team.active.get(outOccurrenceId)!;
            team.active.delete(outOccurrenceId);
            if (inOccurrenceId !== undefined) {
              if (!team.bench.delete(inOccurrenceId)) return false;
              team.active.set(inOccurrenceId, { ...slot, occurrenceId: inOccurrenceId });
            }
            if (team.keeper === outOccurrenceId) team.keeper = inOccurrenceId ?? null;
            return team.active.size >= 7;
          }
          removed.add(outOccurrenceId);
          const knownKeeper = observedKeepers[side];
          if (inOccurrenceId === undefined && (knownKeeper === outOccurrenceId ||
              (knownKeeper === undefined && !observedOutfield.has(outOccurrenceId)))) possibleKeeperRemoval[side] = event.minute;
          if (knownKeeper === outOccurrenceId) observedKeepers[side] = inOccurrenceId;
          if (inOccurrenceId !== undefined && observedOutfield.has(outOccurrenceId)) observedOutfield.add(inOccurrenceId);
          // A replacement cannot have appeared before its first entrance, even if the initial line-up is absent.
          return inOccurrenceId === undefined ? --remaining[side] >= 7 :
            !sideByAthlete.has(inOccurrenceId) && inferSide(inOccurrenceId, side, false);
        }
        case "keeper_reassigned": {
          if (!active(event.playerId, event.side)) return false;
          if (!roster) {
            if (observedKeepers[event.side] !== undefined || possibleKeeperRemoval[event.side] !== event.minute) return false;
            delete possibleKeeperRemoval[event.side];
            observedKeepers[event.side] = event.playerId;
            observedOutfield.delete(event.playerId);
            return true;
          }
          const team = roster[event.side];
          if (team.keeper !== null) return false;
          const candidate = emergencyKeeper(team.active.keys(), team.players, team.keeperSlot);
          if (candidate?.id !== event.playerId) return false;
          team.active.set(candidate.id, candidate.slot);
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
        default:
          return true;
      }
    },
    checkPenalty(event: Extract<MatchEvent, { type: "penalty" }>, index: number): boolean {
      const { side, playerId, keeperId } = event;
      if (!active(playerId, side) || !keeper(keeperId, opposite(side))) return false;
      if (roster && index === 0) {
        const team = roster[side];
        takers[side] = penaltyOrder([...team.active].map(([id, slot]) => activePlayer(team.players.get(id)!, slot)))
          .map(player => player.id);
      }
      const order = takers[side];
      if (!roster && index < remaining[side]) {
        if (order.includes(playerId)) return false;
        order.push(playerId);
      }
      return playerId === order[index % (roster ? order.length : remaining[side])];
    },
    completed(lastMinute: number): boolean {
      return changes[nextChange] === undefined || changes[nextChange]!.minute > lastMinute;
    }
  };
}
