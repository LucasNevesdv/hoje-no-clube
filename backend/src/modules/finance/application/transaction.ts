import type { SaveTransaction } from "../../save-context/application/ports.js";
import type { FinanceStore } from "./ports.js";

export interface FinanceTransaction extends SaveTransaction {
  finance: FinanceStore;
}
