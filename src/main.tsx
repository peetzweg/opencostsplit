import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./platform/viewport";
import "./platform/system-bars";
import "./platform/tier";
import "./platform/keys";
// Before the router reads the address: the installed app's first one carries the handoff's secret.
import { keepHandoff, takeHandoffs } from "./platform/handoff";
import { arrive } from "./platform/handover";
import { loadingParts } from "./platform/pwa";
import { leaveOldOrigin, onOldOrigin } from "./platform/move";
import "./icon";
import "./platform/push";
import "./identity/me";
import "./styles/index.css";
import { App } from "./ui/App";
import { preloadLater } from "./ui/later";
import { acceptTransferLink } from "./ui/FromSafari";
import { taught } from "./pictures/pictures";
import { rulesToLink } from "./pictures/taught";
import { toast } from "./ui/toast";
import { t } from "./i18n";

// iOS only applies :active to what you touch once the page listens for touches at all.
document.addEventListener("touchstart", () => {}, { passive: true });

// On the address the app moved from, with nothing to move: the same address on the new one, and nothing drawn here.
// (A new version never holds the launch up: it takes over in the background, src/platform/pwa.ts.)
if (!(await leaveOldOrigin())) {
  // Brought here by a handover to a new version: the app comes in like a fresh launch.
  arrive();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  // The trays, People, Settings, the install guide: fetched once the first screen is up and the page has a moment.
  // Once they're all in, a downloaded version may take over: this page needs nothing more from the old one.
  loadingParts(preloadLater());
  // The groups go along when the app is added to the Home Screen on iOS: Safari keeps them ready, the app takes them.
  // (Not where the app used to live: that's not to be added to a Home Screen again.)
  if (!onOldOrigin) keepHandoff(() => rulesToLink(taught.get().rules));
  takeHandoffs(acceptTransferLink, (n) => toast(t("safari.arrived", { n })), (other) => toast(other, 6000));
  // Development only (left out of a production build): a switch between groups of demo and worst-case data (src/dev).
  if (import.meta.env.DEV) void import("./dev/DataToggle").then((m) => m.mountDataToggle());
}
