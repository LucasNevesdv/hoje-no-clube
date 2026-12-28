import { expect, it } from "vitest";
import { diagnoseSnapshot, loadSaveSnapshot, upgradeRecoveryCopy, type RecoverySnapshot } from "../../src/modules/save-context/domain/recovery-snapshot.js";

const snapshot = (formatVersion: number, sourceFormatVersion: number, saveSchemaVersion: number): RecoverySnapshot => ({
  database: "test", formatVersion, sourceFormatVersion, transformations: [],
  save: { save_schema_version: saveSchemaVersion }, tables: {}
});

it.each([
  { copy: snapshot(999, 2, 2), diagnostic: "formato 999" },
  { copy: snapshot(3, 999, 2), diagnostic: "versão de origem 999" },
  { copy: snapshot(3, 2, 999), diagnostic: "versão da carreira 999" }
])("distingue envelope, origem e versão do save na recuperação de $diagnostic", ({ copy, diagnostic }) => {
  expect(diagnoseSnapshot(copy)).toEqual([`UNSUPPORTED_SAVE_FORMAT: ${diagnostic}; original preservado.`]);
  expect(() => loadSaveSnapshot(copy)).toThrow("UNSUPPORTED_SAVE_FORMAT");
});

it("não disfarça uma versão de carreira desconhecida ao atualizar o envelope v1", () => {
  const copy = upgradeRecoveryCopy(snapshot(1, 1, 999));
  expect(copy.save.save_schema_version).toBe(999);
  expect(() => loadSaveSnapshot(copy)).toThrow("UNSUPPORTED_SAVE_FORMAT");
});
