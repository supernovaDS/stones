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

  // 1. All relative href/src="./..." point to existing files (ignoring cache-busting query strings)
  const localRefRegex = /\b(?:href|src)="\.\/([^"?#]+)(?:[?#][^"]*)?"/g;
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
  for (const m of html.matchAll(/data-open-drawer="([^"]+)"/g)) {
    assert.ok(ids.has(m[1]), `Missing drawer target #${m[1]}`);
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

test("design-system CSS guards [hidden], chip specificity, Tailwind v4 layers, and optimized logo", () => {
  const compCss = readDs("components.css");
  const futureCss = readDs("future-components.css");
  const docsCss = readDs("docs.css");
  const html = readDs("index.html");

  // 1. Global [hidden] guard prevents display:flex/grid/inline-flex from overriding HTML hidden
  assert.match(compCss, /\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
  assert.ok(futureCss.includes(".st-empty[hidden]"));
  assert.ok(futureCss.includes(".st-chip[hidden]"));
  assert.ok(futureCss.includes(".st-slash-item[hidden]"));
  assert.ok(futureCss.includes(".st-drawer-backdrop[hidden]"));
  assert.ok(futureCss.includes(".st-dropdown-menu[hidden]"));
  assert.ok(futureCss.includes(".st-undo-bar[hidden]"));
  assert.ok(docsCss.includes(".ds-hero[hidden]"));

  // 2. .st-chip[aria-pressed="true"] must appear AFTER .st-chip.mint/.cyan so toggles visually apply
  const mintIdx = futureCss.indexOf(".st-chip.mint");
  const cyanIdx = futureCss.indexOf(".st-chip.cyan");
  const pressedIdx = futureCss.indexOf('.st-chip[aria-pressed="true"]');
  assert.ok(mintIdx > -1 && cyanIdx > -1 && pressedIdx > mintIdx && pressedIdx > cyanIdx);

  // 3. future-components.css is wrapped in @layer components for Tailwind CSS v4 utility compatibility
  assert.ok(futureCss.includes("@layer components {"));

  // 4. Head contains pre-paint theme/density restore script to eliminate Dark Mode FOUC on reload
  const headHtml = html.slice(0, html.indexOf("</head>"));
  assert.ok(headHtml.includes("stones-ds-theme"));
  assert.ok(headHtml.includes("stones-ds-density"));

  // 5. Principles section renders all 6 principle items
  assert.ok(html.includes("Design Principles"));
  const principlesStart = html.indexOf("Design Principles");
  const principlesEnd = html.indexOf("</section>", principlesStart);
  const principlesSlice = html.slice(principlesStart, principlesEnd);
  const principleCards = [...principlesSlice.matchAll(/<article class="ds-principle"/g)];
  assert.equal(principleCards.length, 6);

  // 6. Logo asset is compressed (< 100 KB) for fast GitHub Pages paint
  const logoBytes = fs.statSync(path.join(dsRoot, "assets/stones_logo_2.png")).size;
  assert.ok(logoBytes > 0 && logoBytes < 100 * 1024, `Expected logo < 100 KB, got ${logoBytes} bytes`);
});

test("GitHub Pages workflow stages only static web assets and uses Node 24 official actions", () => {
  const workflow = fs.readFileSync(
    path.join(repoRoot, ".github/workflows/design-system-pages.yml"),
    "utf8"
  );
  assert.ok(workflow.includes("actions/checkout@v7"));
  assert.ok(workflow.includes("actions/configure-pages@v6"));
  assert.ok(workflow.includes("actions/upload-pages-artifact@v5"));
  assert.ok(workflow.includes("actions/deploy-pages@v5"));
  assert.ok(workflow.includes("path: \"./_site\""));
  assert.ok(workflow.includes("design-system/404.html"));
  assert.ok(workflow.includes("design-system/robots.txt"));
  assert.ok(workflow.includes("design-system/sitemap.xml"));
  assert.ok(workflow.includes("design-system/site.webmanifest"));
  assert.ok(!workflow.includes("design-system/tests"), "Workflow must not copy tests into _site");
});

test("design-system ships SEO metadata, favicons, OG image, 404, robots/sitemap, sticky mobile topbar, and error input CSS", () => {
  const html = readDs("index.html");
  const docsCss = readDs("docs.css");
  const compCss = readDs("components.css");

  assert.ok(html.includes('rel="canonical"'));
  assert.ok(html.includes('property="og:image"'));
  assert.ok(html.includes('name="twitter:card"'));
  assert.ok(html.includes('rel="apple-touch-icon"'));
  assert.ok(html.includes('rel="manifest"'));

  for (const rel of [
    "404.html",
    "robots.txt",
    "sitemap.xml",
    "site.webmanifest",
    "assets/og-image.png",
    "assets/favicon.ico",
    "assets/favicon-32x32.png",
    "assets/favicon-16x16.png",
    "assets/apple-touch-icon.png",
    "assets/icon-192.png",
    "assets/icon-512.png"
  ]) {
    assert.ok(fs.existsSync(path.join(dsRoot, rel)), `Missing design-system asset: ${rel}`);
  }

  // Mobile breakpoint <= 640px keeps .ds-topbar sticky
  const mobileSlice = docsCss.slice(docsCss.indexOf("@media (max-width: 640px)"));
  assert.match(mobileSlice, /\.ds-topbar\s*\{[^}]*position:\s*sticky;/);

  // Input validation error styles exist
  assert.ok(compCss.includes('.nb-input[aria-invalid="true"]'));
  assert.ok(compCss.includes(".st-field-error"));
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

    // Animated Component #11: Slide-Over Drawer opens and closes on Escape
    const drawer = doc.getElementById("demo-drawer");
    assert.equal(drawer.hidden, true);
    doc.querySelector('[data-open-drawer="demo-drawer"]').click();
    assert.equal(drawer.hidden, false);
    doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.equal(drawer.hidden, true);

    // Animated Component #12: Dropdown Menu opens, updates label, and closes
    const ddTrigger = doc.getElementById("demo-dropdown-trigger");
    const ddMenu = doc.getElementById("demo-dropdown-menu");
    assert.equal(ddMenu.hidden, true);
    ddTrigger.click();
    assert.equal(ddMenu.hidden, false);
    doc.querySelector('[data-dropdown-value="Sort: Priority"]').click();
    assert.equal(ddMenu.hidden, true);
    assert.ok(ddTrigger.textContent.includes("Sort: Priority"));

    // Animated Component #13: State button enters loading state on click
    const stateBtn = doc.getElementById("demo-state-btn");
    assert.equal(stateBtn.dataset.state, "idle");
    stateBtn.click();
    assert.equal(stateBtn.dataset.state, "loading");

    // Animated Component #15: Countdown Undo Bar dismisses on Undo and restarts on trigger
    const undoBar = doc.getElementById("demo-undo-bar");
    doc.getElementById("undo-bar-action-btn").click();
    assert.equal(undoBar.hidden, true);
    doc.getElementById("trigger-undo-bar-btn").click();
    assert.equal(undoBar.hidden, false);
    assert.equal(undoBar.classList.contains("is-running"), true);

    // Animated Component #16: Reorderable List moves items and re-indexes
    const firstRowBefore = doc.querySelector("#demo-sortable-list .st-sortable-item");
    assert.equal(firstRowBefore.dataset.sortItem, "outline");
    firstRowBefore.querySelector('[data-move-dir="1"]').click();
    const firstRowAfter = doc.querySelector("#demo-sortable-list .st-sortable-item");
    assert.equal(firstRowAfter.dataset.sortItem, "sync");
    assert.equal(firstRowAfter.querySelector(".st-sortable-idx").textContent, "1");

    // Animated Component #17: Focus Timer Ring presets, custom time, and Start/Pause toggle
    const preset1m = doc.querySelector('[data-timer-preset="60"]');
    preset1m.click();
    assert.equal(doc.getElementById("timer-readout").textContent, "01:00");
    doc.getElementById("timer-custom-min").value = "3";
    doc.getElementById("timer-custom-sec").value = "15";
    doc.getElementById("timer-custom-form").dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true })
    );
    assert.equal(doc.getElementById("timer-readout").textContent, "03:15");
    const timerToggle = doc.getElementById("timer-toggle-btn");
    timerToggle.click();
    assert.equal(timerToggle.textContent, "Pause");
    timerToggle.click();
    assert.equal(timerToggle.textContent, "Start");

    // Upgraded transitions: Toggle Squash, Skeleton Handoff, Origin-Aware right menu
    const firstSwitchInput = doc.querySelector('.st-switch input[type="checkbox"]');
    const firstSwitchLabel = firstSwitchInput.closest(".st-switch");
    firstSwitchInput.checked = !firstSwitchInput.checked;
    firstSwitchInput.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    assert.ok(
      firstSwitchLabel.classList.contains("is-squashing-on") ||
        firstSwitchLabel.classList.contains("is-squashing-off")
    );

    const handoffRoot = doc.getElementById("demo-handoff");
    const handoffBtn = doc.getElementById("replay-handoff-btn");
    assert.equal(handoffRoot.classList.contains("is-revealed"), false);
    handoffBtn.click();
    assert.equal(handoffRoot.classList.contains("is-revealed"), true);
    assert.equal(handoffBtn.textContent, "Reset to skeleton");
    handoffBtn.click();
    assert.equal(handoffRoot.classList.contains("is-revealed"), false);

    const actionsTrigger = doc.getElementById("demo-actions-trigger");
    const actionsMenu = doc.getElementById("demo-actions-menu");
    assert.equal(actionsMenu.hidden, true);
    actionsTrigger.click();
    assert.equal(actionsMenu.hidden, false);
    assert.equal(actionsMenu.dataset.align, "right");
    actionsMenu.querySelector(".st-dropdown-item").click();
    assert.equal(actionsMenu.hidden, true);

    // Animated Component #20: Button to Progress Morph enters running phase
    const morphBtn = doc.getElementById("demo-morph-btn");
    assert.equal(morphBtn.dataset.phase, "idle");
    morphBtn.click();
    assert.equal(morphBtn.dataset.phase, "running");

    // Animated Component #21: Search Expand opens & closes cleanly
    const searchExpand = doc.getElementById("demo-search-expand");
    assert.equal(searchExpand.classList.contains("is-open"), false);
    doc.getElementById("search-expand-trigger").click();
    assert.equal(searchExpand.classList.contains("is-open"), true);
    doc.getElementById("search-expand-close").click();
    assert.equal(searchExpand.classList.contains("is-open"), false);

    // Animated Component #22: Liquid Heart toggles aria-pressed and increments count
    const heartBtn = doc.getElementById("demo-liquid-heart");
    const heartCount = doc.getElementById("liquid-heart-count");
    assert.equal(heartBtn.getAttribute("aria-pressed"), "false");
    assert.equal(heartCount.textContent, "24");
    heartBtn.click();
    assert.equal(heartBtn.getAttribute("aria-pressed"), "true");
    assert.equal(heartCount.textContent, "25");
    heartBtn.click();
    assert.equal(heartBtn.getAttribute("aria-pressed"), "false");
    assert.equal(heartCount.textContent, "24");

    // Sidebar section search filter handles empty results, clear button & nav-link reset
    const navFilter = doc.getElementById("nav-filter");
    const emptyState = doc.getElementById("filter-empty-state");
    navFilter.value = "slash";
    navFilter.dispatchEvent(new dom.window.Event("input"));
    assert.equal(doc.getElementById("colors").hidden, true);
    assert.equal(doc.getElementById("future-components").hidden, false);
    assert.equal(emptyState.hidden, true);

    // Clicking a sidebar nav link for a filtered-out section clears the filter and unhides it
    doc.querySelector('#ds-nav a[data-nav="colors"]').click();
    assert.equal(navFilter.value, "");
    assert.equal(doc.getElementById("colors").hidden, false);

    navFilter.value = "zzzz-nonexistent-token-xyz";
    navFilter.dispatchEvent(new dom.window.Event("input"));
    assert.equal(emptyState.hidden, false);

    doc.getElementById("clear-nav-filter-btn").click();
    assert.equal(navFilter.value, "");
    assert.equal(emptyState.hidden, true);
    assert.equal(doc.getElementById("colors").hidden, false);

    // Theme-aware heatmap button copies dark hex in Dark Mode and light hex in Light Mode
    const copiedValues = [];
    Object.defineProperty(dom.window.navigator, "clipboard", {
      value: {
        writeText: async (txt) => {
          copiedValues.push(txt);
        }
      },
      configurable: true
    });
    const l4Btn = doc.querySelector(".ds-heat-btn.l4");
    l4Btn.click();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(copiedValues.at(-1), "#2ef2a6");
    themeBtn.click(); // switch back to light mode
    l4Btn.click();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(copiedValues.at(-1), "#081c15");

    // Toasts are capped at max 3 simultaneous elements
    for (let i = 0; i < 6; i++) {
      doc.getElementById("hero-toast-btn").click();
    }
    assert.ok(doc.querySelectorAll("#toast-region .st-toast").length <= 3);
    assert.ok(doc.querySelectorAll("#toast-region .st-toast").length > 0);

    // Core Primitives: Input Validation Error State toggles cleanly
    const errInput = doc.getElementById("demo-error-input");
    const errMsg = doc.getElementById("demo-error-msg");
    const errToggle = doc.getElementById("demo-error-toggle");
    assert.equal(errInput.getAttribute("aria-invalid"), "true");
    assert.equal(errMsg.hidden, false);
    errToggle.click();
    assert.equal(errInput.getAttribute("aria-invalid"), "false");
    assert.equal(errMsg.hidden, true);
    errInput.value = "bad-email";
    errInput.dispatchEvent(new dom.window.Event("input"));
    assert.equal(errInput.getAttribute("aria-invalid"), "true");
    assert.equal(errMsg.hidden, false);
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
