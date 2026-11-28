import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./viewport";
import "./tier";
import "./keys";
import "./pwa";
import "./icon";
import "./identity/me";
import "./styles.css";
import { App } from "./ui/App";

// iOS only applies :active to what you touch once the page listens for touches at all.
document.addEventListener("touchstart", () => {}, { passive: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
