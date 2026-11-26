import { useEffect, useState } from "react";
import { store } from "@peetzweg/spaces-kit/client";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { APP_NAME } from "../../app.config";
import { applyUpdate, checkForUpdate, usePwa } from "../pwa";
import { DeviceLink, InstallHint, Screen } from "./bits";

const mb = (bytes?: number) => (bytes === undefined ? "?" : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** The app itself: installing it, moving to another device, updates, and what this device stores. */
export function Settings() {
  const { spaces } = useSpaces();
  const update = usePwa((s) => s.update);
  const [storage, setStorage] = useState<{ persisted?: boolean; usage?: number; quota?: number }>({});
  const [name, setName] = useState(() => store.lastName());
  const refreshStorage = async () => setStorage({ persisted: await navigator.storage?.persisted?.(), ...(await navigator.storage?.estimate?.()) });
  useEffect(() => void refreshStorage(), []);
  return (
    <Screen title="Settings" backTo="/">
      <section className="card">
        <h2>Install</h2>
        <InstallHint always />
      </section>

      {spaces?.some((s) => s.shared && s.key && !s.denied) ? (
        <DeviceLink />
      ) : (
        <section className="card">
          <h2>Use on another device or CLI</h2>
          <p className="muted">Once you've shared a group, you can make a link here that brings your groups to another phone, the installed app, or the command line.</p>
        </section>
      )}

      <section className="card">
        <h2>Your name</h2>
        <p className="muted">Suggested when you make or join a group. Each group keeps its own; change it there under People.</p>
        <input value={name} onChange={(e) => (setName(e.target.value), store.setLastName(e.target.value.trim()))} placeholder="e.g. Anna" maxLength={40} aria-label="Your name" />
      </section>

      <section className="card">
        <h2>Updates</h2>
        <p className="muted">
          {update === "ready"
            ? "A new version is downloaded. It's used the next time the app starts fresh, or now:"
            : update === "checking"
              ? "Looking for a new version…"
              : update === "current"
                ? "You're on the latest version."
                : update === "failed"
                  ? "Couldn't check. Are you online?"
                  : `${APP_NAME} updates itself when you open it, never while you're in the middle of something.`}
        </p>
        {update === "ready" ? (
          <button className="primary" onClick={applyUpdate}>
            Restart with the new version
          </button>
        ) : (
          <button className="secondary" disabled={update === "checking"} onClick={() => void checkForUpdate()}>
            Check for updates
          </button>
        )}
      </section>

      <section className="card">
        <h2>On this device</h2>
        <p className="muted">
          Your groups and the keys to them are stored in this browser, not in an account. {storage.persisted ? "The browser has promised to keep them." : "The browser may clear them if it runs low on space or, in Safari, after a week unused; installing the app prevents that."}
        </p>
        <p className="muted small">
          {spaces?.length ?? 0} {spaces?.length === 1 ? "group" : "groups"} · {mb(storage.usage)} used{storage.quota ? ` of ${mb(storage.quota)}` : ""} · {storage.persisted ? "protected" : "not protected"}
        </p>
        {!storage.persisted && typeof navigator.storage?.persist === "function" && (
          <button className="secondary" onClick={() => void navigator.storage.persist().then(refreshStorage)}>
            Ask the browser to keep it
          </button>
        )}
      </section>

      <p className="muted small center build" data-testid="build">
        {APP_NAME} · build {__COMMIT__} · {__BUILT_AT__.slice(0, 16).replace("T", " ")} UTC
      </p>
    </Screen>
  );
}
