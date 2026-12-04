---
name: ui-diff-shot
description: "Capture crisp, cropped, pixel-aligned UI screenshots and before/after visual diffs. Use when illustrating a UI change, verifying a component state (dropdown, modal, focus ring, hover, loading), or producing before/after images for a visual diff scrubber."
---

# UI Diff Shot

Take screenshots that actually show what changed—framed tightly on the subject, in the exact interactive state that changed, and pixel-aligned between Before and After.

Never hand back a 1440×900 full-page screenshot when the change is a 48px control or a popup menu.

## 1. Frame the subject, not the page

- Always shoot at **`deviceScaleFactor: 2`** (Retina crispness).
- **Match the viewport to the subject** so it displays at ~1:1 native scale inside a feed card instead of shrinking a wide letterbox strip:
  - Controls, forms, dropdowns, cards, small modals → **`--viewport 560x720`** (the script default).
  - Multi-column layouts, desktop nav, wide tables → **`--viewport 1280x800`**.
- Clip to the **bounding box of the changed element(s) + 20–24px of breathing room** (`padding`), not `fullPage: true`. Keep margins tight enough that neighboring inputs/toggles aren't sliced in half at the frame edge (or frame the whole containing card if neighbors add context).
- If a change involves a trigger + floating surface (e.g. `Select` trigger + open menu, button + tooltip), compute the **union bounding box** of both elements plus padding so neither gets clipped.
- For modals/dialogs, clip the modal popup + 48–64px of backdrop around it so the shadow and edge contrast read cleanly.

## 2. Capture the state that changed

Do not screenshot an idle page when you changed an interactive state:

- **Dropdown / Select / Popover**: click the trigger to open the popup before shooting.
- **Focus ring (`:focus-visible`)**: focus with keyboard (`Tab` or `.focus()` after a keyboard event) — plain `.focus()` in Chromium often does not trigger `:focus-visible`.
- **Hover**: call `locator.hover()` before shooting.
- **Loading / Transition**: trigger the action and capture while `aria-busy="true"` or at the settled state you intend to show.
- **Dark & light**: if the change touches colors, borders, or contrast, capture both themes using the exact same clip rect.

## 3. Lock the camera for Before & After

For a before/after scrubber or side-by-side comparison to align without jumping:

1. Use the **exact same viewport**, **DPR (2)**, **theme**, **route**, and **scroll position**.
2. Compute the crop rect once (or take the **union** of the Before and After subject rects), then pass that **exact same `clip` (`x, y, width, height`)** to both captures.
3. Prefer a **cached baseline** over preview builds: capture `before.png` on the local dev server before editing (or against a clean `git worktree`), save the `clip` JSON, make your edit, and capture `after.png` with the same `--clip`.

## 4. Make the frame deterministic

Before calling `page.screenshot`:

- Wait for fonts: `await page.evaluate(() => document.fonts.ready)`.
- Wait for enter transitions to finish (at least `300ms` after opening a popup/modal), or pass `animations: "disabled"` when motion isn't the subject.
- Move the mouse off unrelated elements unless capturing a hover state.
- Avoid volatile elements (blinking carets, live seconds) inside the crop when possible.

## 5. Use the helper script

This skill ships a Playwright helper at [scripts/capture.mjs](scripts/capture.mjs).

```bash
# 1. Capture BEFORE (prints JSON with exact clip rect)
node /Users/lily/dotfiles/skills/ui-diff-shot/scripts/capture.mjs \
  --url http://127.0.0.1:5173 \
  --click '[role="combobox"]' \
  --selector '[role="combobox"],[role="listbox"]' \
  --padding 44 \
  --out /tmp/select-before.png

# 2. Capture AFTER using the exact same --clip from step 1
node /Users/lily/dotfiles/skills/ui-diff-shot/scripts/capture.mjs \
  --url http://127.0.0.1:5173 \
  --click '[role="combobox"]' \
  --clip 312,180,340,260 \
  --out /tmp/select-after.png
```

## 6. Inspect before handing off

Always open the captured PNG(s) and check:
- Does the changed detail fill at least ~40–70% of the frame with clean margins?
- Is the popup/focus/hover state actually visible and settled (not mid-blur or clipped)?
- Do Before and After share identical dimensions and anchor alignment?

If not, tighten the selector/padding or adjust the wait and reshoot.
