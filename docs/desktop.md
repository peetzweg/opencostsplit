# Open Cost Split on a computer

Written 2026-11-26, round 5. The app was a phone layout. This is what it does in a desktop browser (Chrome, Safari, Firefox, 1280 to 1920 px wide, a mouse and a keyboard), and why. The code is `src/styles/wide.css`, `src/platform/wide.ts`, `src/platform/keys.ts`, and a few lines each in `App.tsx`, `router.ts`, `tray.tsx`, `keypad.tsx`, `ExpenseTray.tsx`.

## What the references say

| Source | What it says | What we took |
| --- | --- | --- |
| **shadcn**, Drawer docs, "Responsive Dialog" | "This renders a `Dialog` component on desktop and a `Drawer` on mobile." | The same surface is a sheet on a phone and a dialog on a computer. One component, two presentations |
| **Rauno Freiberg**, Web Interface Guidelines | "Hover states should not be visible on touch press, use `@media (hover: hover)`." "Animation duration should not be more than 200ms for interactions to feel immediate." Don't scale dialogs from 0. Lists are navigable with ↑ ↓. Inputs sit in a form so Enter submits. Interactive elements don't select as text | Hover only behind `(hover: hover) and (pointer: fine)`. The dialog arrives in 180 ms from `scale(0.96)`. Arrow keys in lists and tabs. Enter is the tray's button |
| **Emil Kowalski**, "Great Animations" | "never animate keyboard initiated actions. These actions are repeated sometimes hundreds of times a day." UI animation under 300 ms, ease-out | Escape closes a dialog with no animation. Nothing slides across a wide window |
| **Family** | iOS only. Its rule is that things have a place and move between places | Kept as a rule, not as a look: on a computer the list has a place (left) and never leaves it |

## The decisions

1. **Two panes from 900 px: the list of groups on the left, the group beside it.** A 560 px column in a 1440 px window leaves two thirds of it empty and makes changing group a round trip (back, pick, forward). List and detail is how every list-and-thing app on a computer works (Mail, Notes, Things), and this app is exactly a list and a thing. The group's column stays narrow (640 px) and its type stays big: the design is the typography, and a wider measure would thin it out.
   - The list's own address (`/`) names no group, so the pane keeps showing the last one (remembered in `localStorage`), or the first. Nothing is ever "not selected".
   - With no group yet, and on the way in through an invite, there's one thing to show, so there's one column.
   - Below 900 px it's the phone layout, centred.
2. **A tray is a dialog, from 700 px.** A bottom sheet is for a thumb. In a wide window it would be a long way from the pointer, and "drag down to dismiss" means nothing to a mouse.
   - It sits a fixed distance from the top and grows downwards. Centred, its title and close button would move every time a step changed its height.
   - It's in line with the group's column, not the window: it belongs to what it's about.
   - It doesn't travel: 180 ms of fade and a little scale. No drag.
3. **Changing group: the list's mark slides, the old group fades over the new one; nothing slides across the window.** The push and pop of a phone are about one screen replacing another. Here nothing is replaced: the list holds still. The group's name doesn't fly either, since the row and the title are both on screen. (Changed 2026-11-27: until then the pane cross-faded through a view transition and the selection jumped. The owner: "very stiff. Feels like web links".)
   - The mark behind the open group's row is one element that slides to the chosen row, on the tabs' curve and in the tabs' time (260 ms, `--ease-out`). It only slides for a choice; when the list changes under it, it's put in place at once.
   - The group that was there stays in the pane for its fade (110 ms), over the one arriving (fades in and rises 4 px in 180 ms, 40 ms in). The bar and the button at the bottom are the same on every group, so they hold still.
   - The first time a group is shown since the app was opened, its parts arrive in a stagger: name, figure, tabs, the first rows, 30 ms apart. A group already shown gets the short fade only. Opened or reloaded on a group, nothing moves.
   - It's CSS on the real screens, not a view transition, so five quick clicks never queue or jump: `Pane` in `App.tsx`, `Entrance` in `router.ts`, `src/styles/arriving.css`.
4. **The number pad stays, and the keyboard types into it.** The owner's words: "typing digits straight into the pad". Digits, the number pad's digits, either decimal mark, Backspace and Delete go to the amount, wherever the pad is (an expense, each person's amount, settling up, another payment); the key on screen gives as its key goes down, so it's plain where the typing went. The pad's keys never take the focus, so Enter after a click on one is still the tray's button (handbook `pwa/keyboard.md`). A letter starts the description. Enter is the tray's one button (Next, then Add). Escape closes. So `42.5` Enter `Dinner` Enter adds an expense. An amount can be pasted.
   - The pad no longer disappears while the description is being typed: that was to make room for a software keyboard, and there isn't one.
   - Keys are 48 px tall instead of 54, and 42 in a window under 800 px high, so the dialog's button is always in the window.
5. **Typed digits still roll.** This is the one place we don't follow "never animate keyboard-initiated actions": the rolling figure is what the owner said feels great, and it's feedback on the amount, not a transition to wait for.
6. **Hover, focus, cursor.**
   - Hover: rows fill to their width and a little beyond; buttons, chips and keys darken a step. Only with a mouse.
   - Focus: a 2 px ring on whatever the keyboard reaches (`:focus-visible`), a caret in text fields. Closing a tray puts the focus back on what opened it (Safari doesn't focus a clicked button, so "what opened it" is the last thing pressed).
   - Tab reaches everything; ↑ ↓ move within a list, ← → between tabs.
   - The pointer is a hand over anything that can be pressed, including the date chip and the menus.
7. **Words.** "Phone" became "device" everywhere. On a computer "Add to Home Screen" reads "Install Open Cost Split", and Safari on a Mac no longer gets the iPhone's install hint.

## Checked

`scripts/ui-smoke.ts`, section 17c, runs the same 21 checks in Chrome, Firefox and WebKit at 1440 × 900, then at 1280 × 720 and 1920 × 1080: the two panes, the dialog's place, an expense added by keyboard alone, focus returning, Escape, paste, hover, the ring, arrow keys, a second group, and falling back to one column when the window is made narrow.

## Not done

- **No keyboard shortcuts beyond these** (no `N` for a new expense, no `⌘K`). They'd need a way to be discovered, and half a shortcut system is worse than none.
- **A window between 560 and 900 px** gets the phone column, centred. Fine for a narrow window; not designed for a tablet in landscape.
- **Real Safari and real Firefox by hand.** Checked through Playwright's WebKit and Firefox builds, which are the same engines without the browsers' own chrome.
