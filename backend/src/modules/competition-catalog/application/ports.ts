import type { ActiveCatalogCoverageSnapshot, ActiveCatalogReferenceSnapshot } from "../domain/model.js";

export interface ActiveCatalogCoverageReader {
  readActiveCatalog(): Promise<ActiveCatalogCoverageSnapshot | null>;
}

export interface ActiveCatalogReferenceReader {
  readActiveReferenceIndex(): Promise<ActiveCatalogReferenceSnapshot | null>;
}
