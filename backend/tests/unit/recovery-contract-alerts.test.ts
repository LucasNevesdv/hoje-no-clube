import { describe, expect, it } from "vitest";
import { diagnoseSnapshot, type RecoverySnapshot } from "../../src/modules/save-context/domain/recovery-snapshot.js";

const alert = {
  account_id: "account", save_id: "save", occurrence_id: "player", term_key: "a".repeat(64),
  threshold_date: "2027-01-01", ends_on: "2027-04-01", created_game_date: "2027-01-01", active: true
};
function snapshot(record: typeof alert): RecoverySnapshot {
  return { database: "test", formatVersion: 2, sourceFormatVersion: 2, transformations: [],
    save: { account_id: "account", id: "save", lifecycle_state: "ready", manager_name: "QA",
      world_date: "2027-01-01", catalog_version_sha256: "fixture", club_id: "club", revision: "1" },
    tables: { save_contract_expiry_alerts: [record] } };
}

describe("diagnostico de alertas contratuais na copia de recuperacao", () => {
  it("rejeita alerta atribuido a outra conta ou save", () => {
    expect(diagnoseSnapshot(snapshot({ ...alert, account_id: "other" })))
      .toContain("CROSS_SAVE_REFERENCE:save_contract_expiry_alerts");
    expect(diagnoseSnapshot(snapshot({ ...alert, save_id: "other" })))
      .toContain("CROSS_SAVE_REFERENCE:save_contract_expiry_alerts");
  });
  it("valida datas, chave e vigencia ativa sem rejeitar alerta integro", () => {
    expect(diagnoseSnapshot(snapshot(alert))).not.toContain("CONTRACT_ALERT_INVALID");
    expect(diagnoseSnapshot(snapshot({ ...alert, ends_on: "2026-12-31", threshold_date: "2026-10-01",
      created_game_date: "2026-10-01", active: false }))).not.toContain("CONTRACT_ALERT_INVALID");
    expect(diagnoseSnapshot(snapshot({ ...alert, created_game_date: "2027-01-02" })))
      .toContain("CONTRACT_ALERT_INVALID");
    expect(diagnoseSnapshot(snapshot({ ...alert, threshold_date: "2027-04-01" })))
      .toContain("CONTRACT_ALERT_INVALID");
    expect(diagnoseSnapshot(snapshot({ ...alert, term_key: "invalid" })))
      .toContain("CONTRACT_ALERT_INVALID");
  });
});
