import { useEffect, useRef, useState } from "react";
import { store } from "@peetzweg/spaces-kit/client";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { APP_NAME } from "../../app.config";
import { applyUpdate, checkForUpdate, promptInstall, usePwa } from "../pwa";
import { DeviceLink, FormRow, InstallSteps, Screen } from "./bits";
import { PasteLink } from "./Home";
import { ChevronIcon } from "./icons";
import { Sheet, Sheets } from "./sheet";

/** The app itself: your name, moving to another device (once there's a shared group to move), installing it, updates. */
export function Settings() {
  const { spaces } = useSpaces();
  const update = usePwa((s) => s.update);
  const installed = usePwa((s) => s.installed);
  const canPrompt = usePwa((s) => s.canPrompt);
  const [persisted, setPersisted] = useState<boolean>();
  const [name, setName] = useState(() => store.lastName());
  const [sheet, setSheet] = useState<"device" | "paste" | "install">();
  const [about, setAbout] = useState(false);
  const press = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refreshStorage = async () => setPersisted(await navigator.storage?.persisted?.());
  useEffect(() => void refreshStorage(), []);
  const close = () => setSheet(undefined);
  const canMove = spaces?.some((s) => s.shared && s.key && !s.denied);
  return (
    <Screen title="Settings" backTo="/">
      <section>
        <ul className="list">
          <FormRow label="Your name">
            <input value={name} onChange={(e) => (setName(e.target.value), store.setLastName(e.target.value.trim()))} placeholder="Anna" maxLength={40} autoComplete="given-name" enterKeyHint="done" />
          </FormRow>
        </ul>
        <p className="footnote">Suggested when you start or join a group.</p>
      </section>

      <section>
        <ul className="list">
          {canMove && (
            <li>
              <button className="row-link" onClick={() => setSheet("device")}>
                <span className="grow">Use on another device</span>
                <ChevronIcon />
              </button>
            </li>
          )}
          <li>
            <button className="row-link" onClick={() => setSheet("paste")}>
              <span className="grow">Open an invite link</span>
              <ChevronIcon />
            </button>
          </li>
          {!installed && (
            <li>
              <button className="row-link" onClick={() => (canPrompt ? void promptInstall() : setSheet("install"))}>
                <span className="grow">Add to Home Screen</span>
                <ChevronIcon />
              </button>
            </li>
          )}
        </ul>
      </section>

      <section>
        <ul className="list">
          <li>
            <button className="row-link" disabled={update === "checking"} onClick={() => (update === "ready" ? applyUpdate() : void checkForUpdate())}>
              <span className="grow">{update === "ready" ? "Restart to update" : "Check for updates"}</span>
              <span className="row-value" role="status">
                {update === "checking" ? "Checking…" : update === "current" ? "Up to date" : update === "failed" ? "Couldn't check" : update === "ready" ? "Ready" : ""}
              </span>
            </button>
          </li>
          {persisted === false && typeof navigator.storage?.persist === "function" && (
            <li>
              <button className="row-link" onClick={() => void navigator.storage.persist().then(refreshStorage)}>
                <span className="grow">Keep my groups on this device</span>
              </button>
            </li>
          )}
        </ul>
        <p className="footnote">Your groups live on this device, not in an account.</p>
      </section>

      {/* Which build this is sits behind a long press: nobody needs it until something is wrong. (From otomo.) */}
      <button
        className="about"
        aria-label={`About ${APP_NAME}`}
        onPointerDown={() => (press.current = setTimeout(() => setAbout(true), 600))}
        onPointerUp={() => clearTimeout(press.current)}
        onPointerLeave={() => clearTimeout(press.current)}
        onPointerCancel={() => clearTimeout(press.current)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <img src="/favicon.svg" alt="" width={28} height={28} />
        <span>{APP_NAME}</span>
        {about && (
          <span className="build" data-testid="build">
            build {__COMMIT__} · {__BUILT_AT__.slice(0, 16).replace("T", " ")} UTC
          </span>
        )}
      </button>

      <Sheets>
        {sheet === "device" && (
          <Sheet key="device" title="Another device" onClose={close}>
            <DeviceLink />
          </Sheet>
        )}
        {sheet === "paste" && <PasteLink key="paste" onClose={close} />}
        {sheet === "install" && (
          <Sheet key="install" title="Add to Home Screen" onClose={close}>
            <InstallSteps />
          </Sheet>
        )}
      </Sheets>
    </Screen>
  );
}
