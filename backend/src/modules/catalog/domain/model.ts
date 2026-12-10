export type SourceObject = Record<string, unknown>;

export interface CatalogDocument extends SourceObject {
  formato: string;
  paises: SourceObject[];
  jogadores_livres: SourceObject[];
}

export interface CatalogCounts {
  countries: number;
  divisions: number;
  clubs: number;
  linkedPlayers: number;
  freePlayers: number;
  playerOccurrences: number;
  stadiums: number;
  coaches: number;
  playerPositions: number;
}

export interface CatalogImportMetadata {
  sourceSha256: string;
  sourceFile: string;
  sourceBytes: number;
  format: string;
  counts: CatalogCounts;
}

export interface PlayerSearchFilters {
  namePrefix?: string;
  countryId?: string;
  divisionId?: string;
  clubId?: string;
  position?: string;
  minimumOverall?: number;
  maximumOverall?: number;
  minimumBaseAge2026?: number;
  maximumBaseAge2026?: number;
  isFree?: boolean;
  page?: number;
  pageSize?: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export const OFFICIAL_CATALOG_COUNTS = {
  countries: 96,
  divisions: 200,
  clubs: 3326,
  linkedPlayers: 78348,
  freePlayers: 57,
  playerOccurrences: 78405
} as const;
