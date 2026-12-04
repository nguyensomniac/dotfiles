#!/usr/bin/env node
/**
 * Cropped, Retina, pixel-aligned UI screenshot helper for agents.
 *
 * Usage:
 *   node capture.mjs \
 *     --url http://127.0.0.1:5173 \
 *     --selector '[role="combobox"],[role="listbox"]' \
 *     --click '[role="combobox"]' \
 *     --padding 44 \
 *     --out /tmp/after.png
 *
 * Optional flags:
 *   --viewport 560x720      Viewport size (default: 560x720; use 1280x800 for desktop layouts)
 *   --dpr 2                 Device scale factor (default: 2)
 *   --theme light|dark      Emulate colorScheme + data-agua-theme/data-theme
 *   --hide <selector>       Hide dev overlays (e.g. .dialkit-root) before shooting
 *   --click <selector>      Click selector before measuring/shooting (repeatable)
 *   --hover <selector>      Hover selector before shooting
 *   --focus-visible <sel>   Trigger :focus-visible on selector via keyboard
 *   --selector <s1,s2,...>  Comma-separated selectors to union-crop around
 *   --padding <px>          Breathing room around union rect (default: 40)
 *   --clip x,y,w,h          Explicit clip rect (locks camera for before/after)
 *   --wait-ms <ms>          Wait after actions for transitions to settle (default: 320)
 *   --out <path>            Output PNG path (required)
 */

import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

function parseArgs(argv) {
  const args = {
    clicks: [],
    hides: [],
    viewport: "560x720",
    dpr: 2,
    padding: 24,
    waitMs: 320,
  };
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    const next = argv[i + 1];
    switch (flag) {
      case "--url": args.url = next; i++; break;
      case "--out": args.out = next; i++; break;
      case "--selector": args.selector = next; i++; break;
      case "--click": args.clicks.push(next); i++; break;
      case "--hide": args.hides.push(next); i++; break;
      case "--hover": args.hover = next; i++; break;
      case "--focus-visible": args.focusVisible = next; i++; break;
      case "--padding": args.padding = Number(next); i++; break;
      case "--clip": args.clip = next; i++; break;
      case "--viewport": args.viewport = next; i++; break;
      case "--dpr": args.dpr = Number(next); i++; break;
      case "--theme": args.theme = next; i++; break;
      case "--wait-ms": args.waitMs = Number(next); i++; break;
      default:
        throw new Error(`Unknown flag: ${flag}`);
    }
  }
  if (!args.url || !args.out) {
    throw new Error("Required: --url <url> --out <path.png>");
  }
  return args;
}

async function loadPlaywright() {
  try {
    const req = createRequire(join(process.cwd(), "package.json"));
    return req("playwright");
  } catch {
    // Fall back to ESM resolution
  }
  try {
    return await import("playwright");
  } catch {
    throw new Error(
      "Playwright is not installed in the current resolution path. Install `playwright` in this project or run from a directory with playwright installed.",
    );
  }
}

async function main() {
  const opts = parseArgs(process.argv);
  const [vw, vh] = opts.viewport.split("x").map(Number);
  const { chromium } = await loadPlaywright();

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: vw, height: vh },
    deviceScaleFactor: opts.dpr,
    colorScheme: opts.theme === "dark" ? "dark" : "light",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);

  try {
    await page.goto(opts.url, { waitUntil: "networkidle" });
    if (opts.hides.length > 0) {
      await page.addStyleTag({
        content: `${opts.hides.join(", ")} { display: none !important; }`,
      });
    }
    await page.evaluate(async (theme) => {
      if (theme) {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.aguaTheme = theme;
      }
      await document.fonts.ready;
    }, opts.theme ?? null);

    for (const sel of opts.clicks) {
      await page.locator(sel).first().click();
    }

    if (opts.hover) {
      await page.locator(opts.hover).first().hover();
    }

    if (opts.focusVisible) {
      // Trigger keyboard modality first so Chromium applies :focus-visible
      await page.keyboard.press("Tab");
      await page.locator(opts.focusVisible).first().focus();
    }

    if (opts.waitMs > 0) {
      await page.waitForTimeout(opts.waitMs);
    }

    let clip;
    if (opts.clip) {
      const [x, y, width, height] = opts.clip.split(",").map(Number);
      clip = { x, y, width, height };
    } else if (opts.selector) {
      const selectors = opts.selector.split(",").map((s) => s.trim()).filter(Boolean);
      const boxes = [];
      for (const sel of selectors) {
        const box = await page.locator(sel).first().boundingBox();
        if (box) boxes.push(box);
      }
      if (boxes.length === 0) {
        throw new Error(`No visible elements matched --selector "${opts.selector}"`);
      }
      const minX = Math.min(...boxes.map((b) => b.x));
      const minY = Math.min(...boxes.map((b) => b.y));
      const maxX = Math.max(...boxes.map((b) => b.x + b.width));
      const maxY = Math.max(...boxes.map((b) => b.y + b.height));
      const pad = opts.padding;
      const x = Math.max(0, Math.floor(minX - pad));
      const y = Math.max(0, Math.floor(minY - pad));
      const right = Math.min(vw, Math.ceil(maxX + pad));
      const bottom = Math.min(vh, Math.ceil(maxY + pad));
      clip = {
        x,
        y,
        width: Math.max(1, right - x),
        height: Math.max(1, bottom - y),
      };
    }

    await mkdir(dirname(opts.out), { recursive: true });
    await page.screenshot({
      path: opts.out,
      ...(clip ? { clip } : {}),
    });

    console.log(
      JSON.stringify({
        out: opts.out,
        clip: clip ? `${clip.x},${clip.y},${clip.width},${clip.height}` : null,
        width: clip?.width ?? vw,
        height: clip?.height ?? vh,
        dpr: opts.dpr,
      }),
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
