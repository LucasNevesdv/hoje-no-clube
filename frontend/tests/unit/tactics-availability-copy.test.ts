import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { availabilityReason, type Slot } from "../../src/features/tactics/lineup-draft.js";
import { TacticsField } from "../../src/features/tactics/tactics-field.js";
describe("TASK030 availability labels", () => {
  beforeEach(() => { vi.stubGlobal("window", { innerWidth: 1440, innerHeight: 900 }); });
  afterEach(() => { vi.unstubAllGlobals(); });
  it.each(["health_state_unknown", "health_state_invalid", "health_condition_unknown", "health_condition_invalid", "health_injury_unknown", "health_injury_invalid",
    "discipline_state_unknown", "discipline_state_invalid", "discipline_edition_unknown", "future_unrecognized_reason"])("does not invent inactive club membership for %s", reason => {
    const slot: Slot = { id: "CM", bandId: "middle", label: "Meio-campista", position: "CM", sector: "midfield", side: "center", x: .5, y: .5,
      minimumX: .035, maximumX: .965, minimumY: .4, maximumY: .7, occurrenceId: null, blockedPlayerId: "qa-person", blockedPlayerName: "Alex", blockingReasons: [reason] };
    const html = renderToStaticMarkup(createElement(TacticsField, { slots: [slot], players: [], selectedPlayerId: null, selectedSlotId: null, disabled: false,
      onSelectSlot() {}, onMove() {}, onMessage() {} }));
    expect(html).toContain(availabilityReason(reason)); expect(html).not.toContain("Sem vínculo ativo");
    expect(html).not.toContain("Atleta transferido"); expect(html).not.toContain(reason);
  });
});
