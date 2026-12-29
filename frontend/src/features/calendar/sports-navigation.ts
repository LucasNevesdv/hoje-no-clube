import { useLayoutEffect, type MouseEvent } from "react";
import type { SportsCompetition, SportsMatch } from "./sports-contract.js";

const eventName = "futebas:navigate";
interface RestoreTarget { scroll: number; focus: string }
function regularClick(event: MouseEvent<HTMLAnchorElement>) {
  return !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
}

export function sportsHref(saveId: string, screen: "calendar" | "competitions", params?: URLSearchParams) {
  const search = params?.toString();
  return "/career/" + saveId + "/" + screen + (search ? "?" + search : "");
}

export function competitionArea(competition: SportsCompetition) {
  const area = new URLSearchParams();
  if (competition.scope) area.set("scope", competition.scope);
  if (competition.scope === "national" && competition.countryId) area.set("countryId", competition.countryId);
  if (competition.scope === "continental" && competition.region) area.set("region", competition.region);
  return area;
}

export function editionParams(competition: SportsCompetition, tab: "results" | "table",
  selection?: Pick<SportsMatch, "phaseId" | "groupId">) {
  const params = competitionArea(competition);
  if (competition.editionId) params.set("edition", competition.editionId);
  params.set("tab", tab);
  if (selection?.phaseId) params.set("phaseId", selection.phaseId);
  if (selection?.groupId) params.set("groupId", selection.groupId);
  return params;
}

export function changeSportsUrl(href: string, replace = false) {
  if (href === location.pathname + location.search) return;
  if (replace) history.replaceState(history.state, "", href);
  else history.pushState({}, "", href);
  window.dispatchEvent(new Event(eventName));
}

export function sportLink(event: MouseEvent<HTMLAnchorElement>) {
  if (!regularClick(event)) return;
  event.preventDefault();
  const target = event.currentTarget;
  const previous: RestoreTarget = { scroll: window.scrollY, focus: target.id };
  history.replaceState({ ...history.state, sportsRestore: previous }, "");
  changeSportsUrl(target.pathname + target.search);
  window.scrollTo(0, 0);
}

export function matchHref(saveId: string, editionId: string, matchId: string, returnTo: string) {
  return sportsHref(saveId,"competitions") + "/" + editionId + "/matches/" + matchId +
    "?" + new URLSearchParams({ from: returnTo });
}

export function sportsBack(event: MouseEvent<HTMLAnchorElement>) {
  if (!regularClick(event)) return;
  const opener = history.state?.sportsSource;
  if (typeof opener === "string" && opener === event.currentTarget.pathname + event.currentTarget.search) {
    event.preventDefault();
    history.back();
  } else sportLink(event);
}

export function jumpToSportsSection(event: MouseEvent<HTMLAnchorElement>, id: string) {
  if (!regularClick(event)) return;
  const target = event.currentTarget;
  if (location.pathname === target.pathname && location.search === target.search) {
    event.preventDefault();
    const heading = document.getElementById(id);
    heading?.focus();
    return;
  }
  rememberSportsLink(event);
  history.replaceState({ ...history.state, sportsJump: id }, "");
}

export function rememberSportsLink(event: MouseEvent<HTMLAnchorElement>) {
  if (!regularClick(event)) return;
  const previous = location.pathname + location.search;
  sportLink(event);
  history.replaceState({ ...history.state, sportsSource: previous }, "");
}

export function resolveReturn(saveId: string, supplied: string | null, edition: URLSearchParams) {
  const calendar = sportsHref(saveId,"calendar");
  const competitions = sportsHref(saveId,"competitions");
  if (supplied && [calendar,competitions].includes(supplied.split("?")[0]!) && !supplied.includes("#")) return supplied;
  return sportsHref(saveId, "competitions", edition);
}

export function useSportsFocus(ready: boolean, identity: string) {
  useLayoutEffect(() => {
    if (!ready) return;
    const target = history.state?.sportsRestore as RestoreTarget | undefined;
    if (!target) {
      const jump = history.state?.sportsJump;
      if (typeof jump === "string") {
        document.getElementById(jump)?.focus();
        const state = { ...history.state };
        delete state.sportsJump;
        history.replaceState(state,"");
      }
      return;
    }
    const focus = document.getElementById(target.focus);
    focus?.focus({ preventScroll: true });
    window.scrollTo(0,target.scroll);
    const state = { ...history.state };
    delete state.sportsRestore;
    history.replaceState(state,"");
  }, [ready,identity]);
}
