import { describe, it, expect } from "vitest";
import { portraitIdentity, playerPhotos } from "../../src/features/player-portrait/portrait-identity.js";

describe("stable portrait identity v1", () => {
  it("is independent of list order, names, transfer, save and reload", async () => {
    const players = [
      { occurrenceId:"fixture-player-homonym-a", name:"Alex Example", clubId:"A", saveId:"one" },
      { occurrenceId:"squad-player-2", name:"Alex Example", clubId:"A", saveId:"one" }
    ];
    const initial = Object.fromEntries(players.map(p => [p.occurrenceId,portraitIdentity(p.occurrenceId)]));
    // Literal contract: changing the algorithm must not silently change existing identities.
    expect(initial[players[0].occurrenceId].avatarId).toBe("25");
    expect(initial[players[1].occurrenceId].avatarId).toBe("01");
    const reopened = await import("../../src/features/player-portrait/portrait-identity.js");
    for (const player of players.reverse().map(p => ({...p,clubId:"B",saveId:"two",name:"Updated name"}))) {
      expect(reopened.portraitIdentity(player.occurrenceId)).toEqual(initial[player.occurrenceId]);
    }
    expect(Object.keys(initial)).toHaveLength(2);
    expect(playerPhotos).toEqual({});
  });
  it("resolves an individual photo without changing the habitual avatar", () => {
    const original = portraitIdentity("fixture-player-homonym-a");
    expect(portraitIdentity("fixture-player-homonym-a", {"fixture-player-homonym-a":"/fixture/photo.webp"}))
      .toEqual({...original,photo:"/fixture/photo.webp"});
  });
});
