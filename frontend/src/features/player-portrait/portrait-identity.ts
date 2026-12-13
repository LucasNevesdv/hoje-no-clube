// Fixed v1 identities: never reorder or change the modulo when adding a future set.
export const portraitIds = [
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
  "21", "22", "23", "24", "25"
] as const;

// The sole association point for future individual photos. Empty in production.
// Key by occurrenceId, never by name, club, save, position or list index.
export const playerPhotos: Readonly<Record<string, string>> = {};

export function portraitIdentity(occurrenceId: string, photos = playerPhotos) {
  // FNV-1a over UTF-16 code units. Stable across reloads, transfers and saves.
  let hash = 2166136261;
  for (let index = 0; index < occurrenceId.length; index++) {
    hash = Math.imul(hash ^ occurrenceId.charCodeAt(index), 16777619) >>> 0;
  }
  const avatarId = portraitIds[hash % 25]!;
  return { avatarId, avatar: `/player-portraits/v1/${avatarId}.webp`, photo: photos[occurrenceId] ?? null };
}
