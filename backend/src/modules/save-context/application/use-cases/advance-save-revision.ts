import { assertSaveContext, type SaveContext } from "../../domain/model.js";
import type { UnitOfWork } from "../ports.js";

export function createAdvanceSaveRevision(unitOfWork: UnitOfWork) {
  return async (context: SaveContext, expectedRevision: bigint): Promise<bigint> => {
    assertSaveContext(context);
    if (expectedRevision < 0n) {
      throw new Error("A revisão esperada não pode ser negativa.");
    }
    return unitOfWork.execute((transaction) =>
      transaction.saves.advanceRevision(context, expectedRevision)
    );
  };
}
