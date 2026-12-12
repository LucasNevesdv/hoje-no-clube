export interface CrestIndex { catalogVersion: string; bundle: string; clubs: Record<string, string | null> }
export type CrestReference = { status: "available"; url: string } | { status: "pending" | "unmapped"; url: null };
export function resolveCrest(index: CrestIndex, catalogVersion: string, clubId: string): CrestReference {
  if (index.catalogVersion !== catalogVersion || !Object.hasOwn(index.clubs, clubId)) return { status: "unmapped", url: null };
  const path = index.clubs[clubId];
  return path === null ? { status: "pending", url: null } : {
    status: "available", url: `/club-crests/${index.bundle}/${path.split("/").map(encodeURIComponent).join("/")}`
  };
}
