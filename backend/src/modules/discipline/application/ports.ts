import type { DisciplineState } from "../domain/model.js";
/** Shared snapshot dimension used by the atomic health and discipline batch. */
export interface DisciplineSnapshot { readonly discipline: readonly DisciplineState[] }
