import { describe, expect, it } from "vitest";
import { assignChosenClubContracts, drawOtherClubContractYears } from "../../src/modules/world-initialization/domain/initial-contracts.js";
import { resolveClubBalance, resolvePlayerContract, resolvePlayerState } from "../../src/modules/world-initialization/domain/world-state-resolution.js";

describe("estado de carreira resolvido sobre a base compartilhada", () => {
  it("distingue estado original, liberação para o mercado, transferência e salário zero", () => {
    const initial = { overall: 70, financialData: { salario_mensal: "12500.00" } };
    expect(resolvePlayerState(initial, "club-a")).toEqual({ ...initial, clubId: "club-a" });
    const released = resolvePlayerState(initial, "club-a", { clubOverridePresent: true, clubId: null, stateOverrides: {} });
    expect(released.clubId).toBeNull();
    expect(resolvePlayerContract({
      seed: "seed", selectedClubId: "club-a", occurrenceId: "player", originalClubId: "club-a", currentClubId: null,
      initialMonthlySalaryCents: "1250000", override: { state: "released", clubId: null, yearsRemaining: null, monthlySalaryCents: null }
    })).toBeNull();

    const transferred = resolvePlayerState(initial, "club-a", { clubOverridePresent: true, clubId: "club-b", stateOverrides: { overall: 71 } });
    expect(transferred).toEqual({ ...initial, overall: 71, clubId: "club-b" });
    expect(resolvePlayerContract({
      seed: "seed", selectedClubId: "club-a", occurrenceId: "player", originalClubId: "club-a", currentClubId: "club-b",
      initialMonthlySalaryCents: "1250000", override: { state: "active", clubId: "club-b", yearsRemaining: 3, monthlySalaryCents: "0" }
    })).toMatchObject({ clubId: "club-b", yearsRemaining: 3, monthlySalaryCents: "0", assignmentKind: "career-change" });
  });

  it("preserva saldo inicial quando não há patch e representa zero como alteração explícita", () => {
    expect(resolveClubBalance("15400")).toBe("15400");
    expect(resolveClubBalance("15400", {})).toBe("15400");
    expect(resolveClubBalance("15400", { balanceCents: "0" })).toBe("0");
  });

  it("mantém contratos iniciais determinísticos sem depender da ordem das consultas", () => {
    const players = ["a", "b", "c", "d", "e"];
    const forward = assignChosenClubContracts("f00d", "club", players);
    const reverse = assignChosenClubContracts("f00d", "club", [...players].reverse());
    expect(new Map(reverse.map((row) => [row.occurrenceId, row.yearsRemaining])))
      .toEqual(new Map(forward.map((row) => [row.occurrenceId, row.yearsRemaining])));
    const oneYear=forward.filter((row) => row.yearsRemaining === 1).length;
    expect([2,3]).toContain(oneYear);
    expect(Math.abs(oneYear-forward.filter((row) => row.yearsRemaining === 2).length)).toBe(1);
    expect(drawOtherClubContractYears("f00d", "other", "player")).toBe(drawOtherClubContractYears("f00d", "other", "player"));
  });

  it("distribui o excedente ímpar e os anos dos outros clubes entre todas as opções", () => {
    const extras = new Set<number>();
    const years = new Set<number>();
    const counts = new Map<number, number>([[2, 0], [3, 0], [4, 0]]);
    for (let index = 0; index < 1200; index += 1) {
      const seed = `distribution-${index}`;
      const odd = assignChosenClubContracts(seed, "club", ["a", "b", "c"]);
      extras.add(odd.filter((row) => row.yearsRemaining === 1).length);
      const other = drawOtherClubContractYears(seed, "other", "player");
      years.add(other);
      counts.set(other, (counts.get(other) ?? 0) + 1);
    }
    expect(extras).toEqual(new Set([1, 2]));
    expect(years).toEqual(new Set([2, 3, 4]));
    for (const count of counts.values()) expect(count).toBeGreaterThan(300);
  });
});
