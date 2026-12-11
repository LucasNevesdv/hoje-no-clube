import type {
  CatalogCounts,
  CatalogDocument,
  CatalogImportMetadata,
  Page,
  PlayerSearchFilters,
  SourceObject
} from "../domain/model.js";

export interface CatalogImportStore {
  beginImport(metadata: CatalogImportMetadata): Promise<boolean>;
  writeCatalog(metadata: CatalogImportMetadata, document: CatalogDocument): Promise<void>;
  publishImport(metadata: CatalogImportMetadata): Promise<void>;
  failImport(sourceSha256: string, detail: string): Promise<void>;
}

export interface CatalogDivisionSummary extends SourceObject {
  id: string;
  name: string;
  competitionSeason: string | number;
  pyramidLevel: number;
  sourceOrder: number;
}

export interface CatalogCountrySummary extends SourceObject {
  id: string;
  name: string;
  sourceSeason: string | number;
  divisions: CatalogDivisionSummary[];
}

export interface ClubListFilters {
  countryId: string;
  divisionId?: string;
  nameContains?: string;
  page: number;
  pageSize: number;
}

export interface CatalogClubCalendarReference {
  clubId: string;
  clubName: string;
  countryId: string;
  countryName: string;
  divisionId: string;
  divisionName: string;
  competitionSeason: string | number;
  extraFields: SourceObject;
}

export interface CatalogClubSummary extends SourceObject {
  id: string;
  name: string;
  countryId: string;
  divisionId: string;
  sourceOrder: number;
  reputation: number | null;
  top18RosterStrength: number | null;
}

export interface CatalogPlayerSummary extends SourceObject {
  id: string;
  occurrenceId: string;
  personId: string | null;
  name: string;
  clubId: string | null;
  countryId: string | null;
  divisionId: string | null;
  isFree: boolean;
  sourceIndex: number;
  baseAge2026: number | null;
  primaryPosition: string;
  secondaryPositions: string[];
  overall: number;
  attributes: SourceObject;
  summaryAttributes: SourceObject;
  overallByPosition: SourceObject;
  potential: SourceObject;
  financialData: SourceObject;
}

export interface CatalogPlayerSearch extends PlayerSearchFilters {
  page: number;
  pageSize: number;
}

export interface CatalogQueryStore {
  getActiveCatalogVersion(): Promise<string | null>;
  listCountriesWithDivisions(): Promise<CatalogCountrySummary[]>;
  listClubs(filters: ClubListFilters): Promise<Page<CatalogClubSummary>>;
  getClubCalendarReference(clubId: string): Promise<CatalogClubCalendarReference | null>;
  getClubProfile(clubId: string): Promise<SourceObject | null>;
  getPlayerById(playerId: string): Promise<CatalogPlayerSummary | null>;
  searchPlayers(filters: CatalogPlayerSearch): Promise<Page<CatalogPlayerSummary>>;
}

export interface CatalogImportResult {
  sourceSha256: string;
  counts: CatalogCounts;
  alreadyImported: boolean;
}
