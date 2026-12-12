import registry from "../features/club-crest/registry.json" with { type: "json" };
import type { CrestIndex } from "../features/club-crest/crest-index.js";

const requests = new Map<string, Promise<CrestIndex | null>>();
export function loadCrestIndex(catalogVersion: string): Promise<CrestIndex | null> {
  const bundle = (registry as Record<string,string>)[catalogVersion];
  if (!bundle) return Promise.resolve(null);
  let request = requests.get(catalogVersion);
  if (!request) {
    request = fetch(`/club-crests/${bundle}/index.json`, { cache: "force-cache" }).then(async response => {
      if (!response.ok) throw new Error("Crest index unavailable");
      const index = await response.json() as CrestIndex;
      if (index.catalogVersion !== catalogVersion || index.bundle !== bundle) throw new Error("Incompatible crest index");
      return index;
    });
    requests.set(catalogVersion, request);
  }
  return request;
}
