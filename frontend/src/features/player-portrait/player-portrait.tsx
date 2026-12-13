import { useState } from "react";
import { portraitIdentity } from "./portrait-identity.js";
import "./player-portrait.css";

// Avoid requesting the same unavailable photo again when moving list → profile → list.
// Memory only; a new URL can load immediately. No writes to the career or browser storage.
const failedPhotos = new Set<string>();

export function PlayerPortrait({ occurrenceId, size = 56 }: { occurrenceId: string; size?: number }) {
  const { avatarId, avatar, photo } = portraitIdentity(occurrenceId);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const src = photo && photo !== failedPhoto && !failedPhotos.has(photo) ? photo : avatar;
  return <img className="player-portrait" data-avatar-id={avatarId} data-player-id={occurrenceId}
    src={src} alt="" width={size} height={size} decoding="async" draggable={false}
    onError={src === photo ? () => { failedPhotos.add(src); setFailedPhoto(src); } : undefined} />;
}
