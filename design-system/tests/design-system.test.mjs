import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dsRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(dsRoot, "..");
const requireFromFrontend = createRequire(path.join(repoRoot, "frontend/package.json"));

const readDs = (rel) => fs.readFileSync(path.join(dsRoot, rel), "utf8");

test("design-system/tokens.json is valid JSON with all required token groups", () => {
  const tokens = JSON.parse(readDs("tokens.json"));
  assert.equal(tokens.name, "Stones Design System");
  assert.ok(tokens.color?.light?.canvas?.base?.$value);
  assert.ok(tokens.color?.dark?.surface?.base?.$value);
  assert.ok(tokens.color?.accent?.primary?.light?.$value);
  assert.ok(tokens.color?.metricScale?.yellow?.light);
  assert.ok(tokens.color?.heatmap?.level4?.dark);
  assert.equal(tokens.color?.richTextSwatches?.length, 9);
  assert.ok(tokens.typography?.fontFamily?.display?.$value.includes("Space Grotesk"));
  assert.ok(tokens.typography?.fontFamily?.body?.$value.includes("Inter"));
  assert.ok(tokens.shadow?.light?.xl);
  assert.ok(tokens.breakpoints?.mobile === "640px");
});

test("design-system tokens match live frontend CSS color & font tokens", () => {
  const baseCss = fs.readFileSync(path.join(repoRoot, "frontend/src/styles/base.css"), "utf8");
  const compCss = fs.readFileSync(path.join(repoRoot, "frontend/src/styles/components.css"), "utf8");
  const tokensCss = readDs("tokens.css");
  const tokensJson = JSON.parse(readDs("tokens.json"));

  const darkVars = [
    ["--dark-text", tokensJson.color.dark.ink.primary.$value],
    ["--dark-text-muted", tokensJson.color.dark.ink.muted.$value],
    ["--dark-surface", tokensJson.color.dark.surface.base.$value],
    ["--dark-surface-raised", tokensJson.color.dark.surface.raised.$value],
    ["--dark-surface-overlay", tokensJson.color.dark.surface.overlay.$value],
    ["--dark-border", tokensJson.color.dark.border.default.$value],
    ["--dark-shadow", tokensJson.color.dark.shadow.default.$value],
    ["--dark-highlight", tokensJson.color.dark.surface.highlight.$value],
    ["--dark-accent-yellow", tokensJson.color.accent.primary.darkBg.$value],
    ["--dark-accent-green", tokensJson.color.accent.action.darkBg.$value],
    ["--dark-accent-red", tokensJson.color.accent.danger.darkBg.$value]
  ];

  for (const [varName, hex] of darkVars) {
    assert.ok(
      baseCss.includes(`${varName}: ${hex};`),
      `frontend base.css should contain ${varName}: ${hex}`
    );
    assert.ok(
      tokensCss.includes(`${varName}: ${hex};`),
      `design-system tokens.css should contain ${varName}: ${hex}`
    );
  }

  for (const accentHex of ["#ffdc4a", "#2ef2a6", "#ff5a5f", "#ffb84d", "#fffdf6", "#fff7e8"]) {
    assert.ok(
      baseCss.includes(accentHex) || compCss.includes(accentHex),
      `frontend CSS should reference ${accentHex}`
    );
    assert.ok(tokensCss.includes(accentHex), `tokens.css should reference ${accentHex}`);
  }
});

test("design-system/index.html local assets, internal anchors, and code toggles all resolve", () => {
  const html = readDs("index.html");

  // 1. All relative href/src="./..." point to existing files
  const localRefRegex = /\b(?:href|src)="\.\/([^"]+)"/g;
  const localRefs = [...html.matchAll(localRefRegex)].map((m) => m[1]);
  assert.ok(localRefs.length >= 6, "Expected local CSS, JS, asset, and token links");
  for (const relPath of localRefs) {
    const abs = path.join(dsRoot, relPath);
    assert.ok(fs.existsSync(abs), `Referenced local asset missing: ./${relPath}`);
  }

  // 2. All internal #anchor links resolve to real element IDs
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const hashRefs = [...html.matchAll(/\bhref="#([^"]+)"/g)].map((m) => m[1]);
  assert.ok(hashRefs.length >= 8, "Expected sidebar & CTA hash navigation links");
  for (const targetId of hashRefs) {
    assert.ok(ids.has(targetId), `Broken internal anchor #${targetId}`);
  }

  // 3. All data-toggle-code and data-open-modal targets resolve to real IDs
  for (const m of html.matchAll(/data-toggle-code="([^"]+)"/g)) {
    assert.ok(ids.has(m[1]), `Missing code drawer target #${m[1]}`);
  }
  for (const m of html.matchAll(/data-open-modal="([^"]+)"/g)) {
    assert.ok(ids.has(m[1]), `Missing modal target #${m[1]}`);
  }
  for (const m of html.matchAll(/data-tab-target="([^"]+)"/g)) {
    assert.ok(ids.has(m[1]), `Missing tab panel target #${m[1]}`);
  }
});

test("design-system/app.js passes Node syntax check", () => {
  execFileSync(process.execPath, ["--check", path.join(dsRoot, "app.js")], {
    stdio: "pipe"
  });
});

test("GitHub Pages workflow points to ./design-system and uses official actions", () => {
  const workflow = fs.readFileSync(
    path.join(repoRoot, ".github/workflows/design-system-pages.yml"),
    "utf8"
  );
  assert.ok(workflow.includes("path: \"./design-system\""));
  assert.ok(workflow.includes("actions/configure-pages@v5"));
  assert.ok(workflow.includes("actions/upload-pages-artifact@v3"));
  assert.ok(workflow.includes("actions/deploy-pages@v4"));
});

test("interactive design-system studio works end-to-end in JSDOM", async () => {
  const { JSDOM } = requireFromFrontend("jsdom");
  const html = readDs("index.html");
  const dom = new JSDOM(html, { url: "https://supernovads.github.io/stones/" });

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevLocalStorage = globalThis.localStorage;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
    writable: true
  });

  try {
    const appUrl = pathToFileURL(path.join(dsRoot, "app.js")).href;
    await import(appUrl);

    const doc = dom.window.document;

    // Heatmap rendered 3 months
    const heatMonths = doc.querySelectorAll("#demo-heatmap .ds-heat-month");
    assert.equal(heatMonths.length, 3);

    // Theme toggle switches dark class and meta theme-color
    const themeBtn = doc.getElementById("theme-toggle-btn");
    assert.equal(doc.documentElement.classList.contains("dark"), false);
    themeBtn.click();
    assert.equal(doc.documentElement.classList.contains("dark"), true);
    assert.equal(
      doc.querySelector('meta[name="theme-color"]').getAttribute("content"),
      "#08090b"
    );

    // Density toggle switches data-density="compact"
    const compactBtn = doc.getElementById("density-compact");
    compactBtn.click();
    assert.equal(doc.documentElement.dataset.density, "compact");
    assert.equal(compactBtn.getAttribute("aria-pressed"), "true");

    // Modal opens via trigger and closes via Escape
    const modal = doc.getElementById("demo-modal");
    assert.equal(modal.hidden, true);
    doc.querySelector('[data-open-modal="demo-modal"]').click();
    assert.equal(modal.hidden, false);
    doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.equal(modal.hidden, true);

    // Sync status indicator cycles all 5 states
    const syncBtn = doc.getElementById("sync-cycle-btn");
    syncBtn.click();
    assert.ok(syncBtn.textContent.includes("Syncing"));
    syncBtn.click();
    syncBtn.click();
    syncBtn.click();
    assert.equal(syncBtn.classList.contains("danger"), true);

    // Future Component #1: Tabs Bar switches panels via click and ArrowRight
    const activityTab = doc.querySelector('[data-tab-target="tab-activity"]');
    activityTab.click();
    assert.equal(activityTab.getAttribute("aria-selected"), "true");
    assert.equal(doc.getElementById("tab-activity").hidden, false);
    assert.equal(doc.getElementById("tab-overview").hidden, true);
    activityTab.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    assert.equal(doc.getElementById("tab-backlinks").hidden, false);
    assert.equal(doc.getElementById("tab-activity").hidden, true);

    // Future Component #4: Chips remove and restore
    const removableChip = doc.querySelector("[data-removable-chip]");
    removableChip.querySelector(".st-chip-remove").click();
    assert.equal(removableChip.hidden, true);
    doc.getElementById("reset-chips-btn").click();
    assert.equal(removableChip.hidden, false);

    // Future Component #5: Progress slider & stepper
    const slider = doc.getElementById("progress-slider");
    slider.value = "90";
    slider.dispatchEvent(new dom.window.Event("input"));
    assert.equal(doc.getElementById("progress-value-label").textContent, "90%");
    assert.equal(doc.getElementById("progress-demo-fill").style.width, "90%");

    const step3 = doc.querySelector('[data-step="3"]');
    step3.click();
    assert.equal(step3.classList.contains("current"), true);
    assert.equal(doc.querySelector('[data-step="2"]').classList.contains("done"), true);

    // Future Component #6: Accordion toggles
    const accTrigger = doc.querySelector("[data-accordion-trigger]");
    const wasExpanded = accTrigger.getAttribute("aria-expanded") === "true";
    accTrigger.click();
    assert.equal(accTrigger.getAttribute("aria-expanded"), String(!wasExpanded));

    // Future Component #10: Slash menu filters items
    const slashInput = doc.getElementById("slash-filter-input");
    slashInput.value = "callout";
    slashInput.dispatchEvent(new dom.window.Event("input"));
    const visibleSlash = [...doc.querySelectorAll("[data-slash-item]")].filter((el) => !el.hidden);
    assert.equal(visibleSlash.length, 1);
    assert.ok(visibleSlash[0].textContent.includes("Callout Banner"));

    // Sidebar section search filter handles empty results & clear button
    const navFilter = doc.getElementById("nav-filter");
    const emptyState = doc.getElementById("filter-empty-state");
    navFilter.value = "slash";
    navFilter.dispatchEvent(new dom.window.Event("input"));
    assert.equal(doc.getElementById("colors").hidden, true);
    assert.equal(doc.getElementById("future-components").hidden, false);
    assert.equal(emptyState.hidden, true);

    navFilter.value = "zzzz-nonexistent-token-xyz";
    navFilter.dispatchEvent(new dom.window.Event("input"));
    assert.equal(emptyState.hidden, false);

    doc.getElementById("clear-nav-filter-btn").click();
    assert.equal(navFilter.value, "");
    assert.equal(emptyState.hidden, true);
    assert.equal(doc.getElementById("colors").hidden, false);

    // Toasts appeared during interactions
    assert.ok(doc.querySelectorAll("#toast-region .st-toast").length > 0);
  } finally {
    dom.window.close();
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.localStorage = prevLocalStorage;
    if (prevNavigator) {
      Object.defineProperty(globalThis, "navigator", prevNavigator);
    }
  }
});
