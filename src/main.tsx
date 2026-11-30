import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./platform/viewport";
import "./platform/system-bars";
import "./platform/tier";
import "./platform/keys";
import { arrive } from "./platform/handover";
import { swapAtBoot } from "./platform/pwa";
import "./icon";
import "./identity/me";
import "./styles/index.css";
import { App } from "./ui/App";
import { preloadLater } from "./ui/later";

// iOS only applies :active to what you touch once the page listens for touches at all.
document.addEventListener("touchstart", () => {}, { passive: true });

// A new version that was already waiting takes over before anything is drawn: only the page colour shows.
if (!(await swapAtBoot())) {
  // Brought here by a handover to a new version: the app comes in like a fresh launch.
  arrive();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  // The trays, People, Settings, the install guide: fetched once the first screen is up and the page has a moment.
  preloadLater();
}
