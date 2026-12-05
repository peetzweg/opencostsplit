/**
 * A light tap from the phone's vibration motor, where the browser lets a page have one.
 *
 * Call it synchronously inside the tap's handler, before any `await`: since Safari 18.4 iOS only ticks while it is
 * handling a user gesture, and a store write or a fetch in between ends that.
 */
export function haptic() {
  // Android (and anything else with the Vibration API).
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(6);
    return;
  }
  // iOS Safari has no Vibration API, but since iOS 18 toggling a switch control ticks the Taptic Engine, even one that
  // isn't on screen. Clicking its label toggles it.
  switchLabel()?.click();
}

let label: HTMLLabelElement | undefined;

function switchLabel() {
  if (label?.isConnected) return label;
  if (!document.body || !("switch" in HTMLInputElement.prototype)) return;
  label = document.createElement("label");
  label.ariaHidden = "true";
  label.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.tabIndex = -1;
  // The page's own `input { appearance: none }` reset would stop it being a switch, and a plain checkbox doesn't tick.
  input.style.all = "initial";
  input.style.appearance = "auto";
  input.style.display = "none";
  label.appendChild(input);
  // Our synthetic clicks are nobody else's business: they stay out of the app's click handlers.
  label.addEventListener("click", (e) => e.stopPropagation());
  // In the body, like web-haptics and sonics: <head> isn't content, and a label there isn't one to rely on.
  document.body.appendChild(label);
  return label;
}
