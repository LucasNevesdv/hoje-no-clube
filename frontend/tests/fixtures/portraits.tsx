// Test-only association. Not imported by the production application/build.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PlayerPortrait } from "../../src/features/player-portrait/player-portrait.js";
import { playerPhotos } from "../../src/features/player-portrait/portrait-identity.js";

Object.assign(playerPhotos, {
  "photo-present": "/player-portraits/v1/24.webp",
  "photo-missing": "/fixtures/unavailable-player-photo.webp"
});
function Fixture() {
  const [visible, setVisible] = useState(true);
  return <><button onClick={() => setVisible(v => !v)}>Alternar ficha</button>
    {visible && <><PlayerPortrait occurrenceId="photo-present" /><PlayerPortrait occurrenceId="photo-missing" /></>}
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
