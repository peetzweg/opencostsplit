import { useEffect, useRef, useState } from "react";
import { store } from "@peetzweg/spaces-kit/client";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { APP_NAME } from "../../app.config";
import { applyUpdate, checkForUpdate, promptInstall, usePwa } from "../pwa";
import { DeviceLink, FormRow, InstallSteps } from "./bits";
import { PasteLink } from "./Home";
import { ChevronIcon } from "./icons";
import { Tray } from "./tray";

/** Asked once, ahead of time: a row that turns up while the tray is still sliding in makes it grow on the way. */
let persistedBefore: boolean | undefined;
void navigator.storage?.persisted?.().then((yes) => (persistedBefore = yes));

type Step = "main" | "device" | "paste" | "install" | "about";
const TITLES: Record<Step, string> = { main: "Settings", device: "Another device", paste: "Open a link", install: "Add to Home Screen", about: `About ${APP_NAME}` };

/** The app itself, as a tray over the list of groups: your name, moving to another device, installing it, updates. */
export function SettingsTray({ onClose }: { onClose: () => void }) {
  const { spaces } = useSpaces();
  const update = usePwa((s) => s.update);
  const installed = usePwa((s) => s.installed);
  const canPrompt = usePwa((s) => s.canPrompt);
  const [persisted, setPersisted] = useState(persistedBefore);
  const [name, setName] = useState(() => store.lastName());
  const [step, setStep] = useState<Step>("main");
  const [build, setBuild] = useState(false);
  const press = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refreshStorage = async () => setPersisted((persistedBefore = await navigator.storage?.persisted?.()));
  useEffect(() => void refreshStorage(), []);
  const canMove = spaces?.some((s) => s.shared && s.key && !s.denied);
  const row = (label: string, onClick: () => void, value?: string) => (
    <li>
      <button className="row-link" onClick={onClick}>
        <span className="grow">{label}</span>
        {value !== undefined ? (
          <span className="row-value" role="status">
            {value}
          </span>
        ) : (
          <ChevronIcon />
        )}
      </button>
    </li>
  );
  return (
    <Tray title={TITLES[step]} step={step} onClose={onClose} onBack={step === "main" ? undefined : () => setStep("main")}>
      {step === "main" && (
        <>
          <ul className="list">
            <FormRow label="Your name">
              <input value={name} onChange={(e) => (setName(e.target.value), store.setLastName(e.target.value.trim()))} placeholder="Anna" maxLength={40} autoComplete="given-name" enterKeyHint="done" />
            </FormRow>
          </ul>
          <ul className="list">
            {canMove && row("Use on another device", () => setStep("device"))}
            {row("Open an invite link", () => setStep("paste"))}
            {!installed && row("Add to Home Screen", () => (canPrompt ? void promptInstall() : setStep("install")))}
            {persisted === false && typeof navigator.storage?.persist === "function" && row("Keep my groups on this phone", () => void navigator.storage.persist().then(refreshStorage), "")}
            {row(update === "ready" ? "Restart to update" : "Check for updates", () => (update === "ready" ? applyUpdate() : void checkForUpdate()), update === "checking" ? "Checking…" : update === "current" ? "Up to date" : update === "failed" ? "Couldn't check" : update === "ready" ? "Ready" : "")}
            {row(`About ${APP_NAME}`, () => setStep("about"))}
          </ul>
        </>
      )}
      {step === "device" && <DeviceLink />}
      {step === "paste" && <PasteLink onDone={onClose} />}
      {step === "install" && <InstallSteps />}
      {step === "about" && (
        <div className="about">
          {/* Which build this is sits behind a long press: nobody needs it until something is wrong. (From otomo.) */}
          <button
            aria-label={`${APP_NAME}: hold for the build`}
            onPointerDown={() => (press.current = setTimeout(() => setBuild(true), 600))}
            onPointerUp={() => clearTimeout(press.current)}
            onPointerLeave={() => clearTimeout(press.current)}
            onPointerCancel={() => clearTimeout(press.current)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <img src="/favicon.svg" alt="" width={64} height={64} />
          </button>
          <p className="tray-text">Your groups live on this phone, not in an account.</p>
          <p className="tray-text">
            The little objects are Microsoft's Fluent Emoji, used under the{" "}
            <a href="/objects/LICENSE.txt" target="_blank" rel="noreferrer">
              MIT licence
            </a>
            .
          </p>
          {build && (
            <p className="build" data-testid="build">
              build {__COMMIT__} · {__BUILT_AT__.slice(0, 16).replace("T", " ")} UTC
            </p>
          )}
        </div>
      )}
    </Tray>
  );
}
