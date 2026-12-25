/* ==========================================================================
   STONES DESIGN SYSTEM — INTERACTIVE STUDIO RUNTIME
   ========================================================================== */

const THEME_KEY = "stones-ds-theme";
const DENSITY_KEY = "stones-ds-density";

const SYNC_STATES = [
  { key: "synced", label: "Synced", danger: false },
  { key: "syncing", label: "Syncing...", danger: false },
  { key: "pending", label: "3 pending", danger: false },
  { key: "offline", label: "Offline", danger: false },
  { key: "error", label: "Sync error (2)", danger: true }
];

const SUN_ICON = '<svg class="ds-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
const MOON_ICON = '<svg class="ds-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

const HEATMAP_MONTHS = [
  {
    label: "Oct",
    counts: [0, 1, 2, 0, 3, 1, 0, 2, 4, 1, 0, 2, 3, 1, 0, 1, 2, 4, 2, 1, 0, 1, 3, 2, 1, 0, 2, 1]
  },
  {
    label: "Nov",
    counts: [1, 2, 3, 1, 0, 2, 4, 3, 2, 1, 0, 1, 2, 4, 3, 1, 2, 0, 1, 3, 4, 2, 1, 0, 2, 3, 2, 1]
  },
  {
    label: "Dec",
    counts: [2, 3, 4, 2, 1, 0, 3, 4, 2, 1, 3, 4, 2, 1, 0, 2, 4, 3, 4, 0, 0]
  }
];

let themeTransitionTimer = null;

const scheduleFrame = (cb) =>
  typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame(cb)
    : window.setTimeout(() => cb(performance.now()), 16);

const cancelFrame = (id) => {
  if (id === null || id === undefined) return;
  if (typeof window.cancelAnimationFrame === "function") {
    window.cancelAnimationFrame(id);
  } else {
    window.clearTimeout(id);
  }
};

export function showToast(message, variant = "success") {
  const region = document.getElementById("toast-region");
  if (!region || !message) return;

  while (region.children.length >= 3) {
    region.firstElementChild?.remove();
  }

  const toast = document.createElement("div");
  toast.className = `st-toast ${variant === "error" ? "error" : "success"}`;
  toast.textContent = variant === "error" ? `⚠ ${message}` : `✓ ${message}`;
  region.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 2600);
}

export function applyTheme(theme) {
  const isDark = theme === "dark";
  const root = document.documentElement;
  if (themeTransitionTimer !== null) {
    window.clearTimeout(themeTransitionTimer);
  }
  root.classList.add("disable-transitions");
  root.classList.toggle("dark", isDark);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", isDark ? "#08090b" : "#faf7f2");
  }

  const toggleBtn = document.getElementById("theme-toggle-btn");
  if (toggleBtn) {
    toggleBtn.innerHTML = isDark ? `${SUN_ICON}<span>Light mode</span>` : `${MOON_ICON}<span>Dark mode</span>`;
    toggleBtn.setAttribute("aria-pressed", String(isDark));
  }

  try {
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  } catch {
    // ignore storage restriction
  }

  themeTransitionTimer = window.setTimeout(() => {
    themeTransitionTimer = null;
    root.classList.remove("disable-transitions");
  }, 50);
}

export function applyDensity(density) {
  const mode = density === "compact" ? "compact" : "comfortable";
  document.documentElement.dataset.density = mode;

  document.querySelectorAll("[data-density-btn]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.densityBtn === mode));
  });

  try {
    localStorage.setItem(DENSITY_KEY, mode);
  } catch {
    // ignore storage restriction
  }
}

async function copyText(text) {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    document.body.appendChild(area);
    area.select();
    const ok = typeof document.execCommand === "function" ? Boolean(document.execCommand("copy")) : false;
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function renderDemoHeatmap() {
  const container = document.getElementById("demo-heatmap");
  const readout = document.getElementById("heatmap-readout");
  if (!container) return;

  container.innerHTML = "";
  for (const month of HEATMAP_MONTHS) {
    const monthEl = document.createElement("div");
    monthEl.className = "ds-heat-month";

    const weeksEl = document.createElement("div");
    weeksEl.className = "ds-heat-weeks";

    for (let i = 0; i < month.counts.length; i += 7) {
      const colEl = document.createElement("div");
      colEl.className = "ds-heat-col";
      const slice = month.counts.slice(i, i + 7);
      slice.forEach((count, dayIdx) => {
        const dayNum = i + dayIdx + 1;
        const level = Math.min(4, Math.max(0, count));
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `ds-heat-cell l${level}`;
        const label = `${count} task completion${count === 1 ? "" : "s"} on ${month.label} ${dayNum}`;
        cell.title = label;
        cell.setAttribute("aria-label", label);
        cell.addEventListener("mouseenter", () => {
          if (readout) readout.textContent = label;
        });
        cell.addEventListener("focus", () => {
          if (readout) readout.textContent = label;
        });
        colEl.appendChild(cell);
      });
      weeksEl.appendChild(colEl);
    }

    const labelEl = document.createElement("span");
    labelEl.style.fontSize = "11px";
    labelEl.style.fontWeight = "900";
    labelEl.style.textTransform = "uppercase";
    labelEl.style.fontFamily = "var(--st-font-display)";
    labelEl.textContent = month.label;

    monthEl.appendChild(weeksEl);
    monthEl.appendChild(labelEl);
    container.appendChild(monthEl);
  }
}

export function initDesignSystem() {
  // 1. Restore saved Theme & Density
  let savedTheme = "light";
  let savedDensity = "comfortable";
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || "light";
    savedDensity = localStorage.getItem(DENSITY_KEY) || "comfortable";
  } catch {
    // ignore storage errors
  }
  applyTheme(savedTheme);
  applyDensity(savedDensity);

  // 2. Theme Toggle
  const themeBtn = document.getElementById("theme-toggle-btn");
  themeBtn?.addEventListener("click", () => {
    const next = document.documentElement.classList.contains("dark") ? "light" : "dark";
    applyTheme(next);
    showToast(`Switched to ${next === "dark" ? "Dark" : "Light"} Mode`);
  });

  // 3. Density Toggle
  document.querySelectorAll("[data-density-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.densityBtn;
      applyDensity(mode);
      showToast(`Density: ${mode === "compact" ? "Compact" : "Comfortable"}`);
    });
  });

  // 4. Mobile Sidebar Drawer
  const sidebar = document.getElementById("ds-sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const menuBtn = document.getElementById("menu-toggle-btn");
  const closeBtn = document.getElementById("sidebar-close-btn");

  const setMobileSidebar = (open) => {
    sidebar?.classList.toggle("is-open", open);
    backdrop?.classList.toggle("is-visible", open);
    menuBtn?.setAttribute("aria-expanded", String(open));
  };

  menuBtn?.addEventListener("click", () => setMobileSidebar(true));
  closeBtn?.addEventListener("click", () => setMobileSidebar(false));
  backdrop?.addEventListener("click", () => setMobileSidebar(false));

  // 4B. Dynamic Sticky Topbar Scroll Offset (prevents anchor clipping at wrapped widths)
  const topbar = document.querySelector(".ds-topbar");
  const syncTopbarOffset = () => {
    if (!topbar) return;
    const pos = typeof window.getComputedStyle === "function"
      ? window.getComputedStyle(topbar).position
      : "sticky";
    if (pos === "sticky") {
      const rect = topbar.getBoundingClientRect();
      if (rect.height > 0) {
        document.documentElement.style.setProperty(
          "--ds-topbar-offset",
          `${Math.ceil(rect.height + 28)}px`
        );
      }
    } else {
      document.documentElement.style.setProperty("--ds-topbar-offset", "1rem");
    }
  };
  syncTopbarOffset();
  window.addEventListener("resize", syncTopbarOffset);
  if (typeof ResizeObserver !== "undefined" && topbar) {
    const topbarObserver = new ResizeObserver(syncTopbarOffset);
    topbarObserver.observe(topbar);
  }

  // 5. Sidebar Filter & Navigation Active State + Mobile Close
  const activeHeading = document.getElementById("active-section-heading");
  const navLinks = Array.from(document.querySelectorAll("#ds-nav a[data-nav]"));
  const navFilter = document.getElementById("nav-filter");
  const filterEmptyState = document.getElementById("filter-empty-state");

  const applyNavFilter = () => {
    const q = (navFilter?.value || "").trim().toLowerCase();
    let visibleCount = 0;
    document.querySelectorAll("section[data-keywords]").forEach((sec) => {
      const hay = `${sec.dataset.keywords || ""} ${sec.textContent || ""}`.toLowerCase();
      const hidden = Boolean(q && !hay.includes(q));
      sec.hidden = hidden;
      if (!hidden) visibleCount += 1;
    });
    if (filterEmptyState) {
      filterEmptyState.hidden = !q || visibleCount > 0;
    }
  };

  const setActiveNav = (id, text) => {
    navLinks.forEach((link) => {
      link.classList.toggle("active", link.dataset.nav === id);
    });
    if (activeHeading && text) {
      activeHeading.textContent = text;
    }
  };

  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      if (navFilter && navFilter.value.trim()) {
        navFilter.value = "";
        applyNavFilter();
      }
      setActiveNav(link.dataset.nav, link.textContent.trim());
      setMobileSidebar(false);
    });
  });

  const observedSections = Array.from(document.querySelectorAll("section[data-section]"));
  let scrollSpyRaf = null;
  const syncActiveSectionFromScroll = () => {
    scrollSpyRaf = null;
    const visible = observedSections.filter((sec) => !sec.hidden);
    if (!visible.length) return;
    const threshold = (topbar?.getBoundingClientRect?.().height || 60) + 48;
    let activeSec = visible[0];
    for (const sec of visible) {
      const top = sec.getBoundingClientRect().top;
      if (top <= threshold) {
        activeSec = sec;
      } else {
        break;
      }
    }
    const id = activeSec.dataset.section;
    const matching = navLinks.find((l) => l.dataset.nav === id);
    if (matching) {
      setActiveNav(id, matching.textContent.trim());
    }
  };

  window.addEventListener(
    "scroll",
    () => {
      if (scrollSpyRaf !== null) return;
      scrollSpyRaf = scheduleFrame(syncActiveSectionFromScroll);
    },
    { passive: true }
  );

  navFilter?.addEventListener("input", applyNavFilter);
  document.getElementById("clear-nav-filter-btn")?.addEventListener("click", () => {
    if (navFilter) navFilter.value = "";
    applyNavFilter();
    navFilter?.focus();
  });

  // 7. Click-to-Copy Swatches & Theme-Aware Tokens
  document.querySelectorAll("[data-copy], [data-copy-light]").forEach((el) => {
    el.addEventListener("click", async () => {
      const isDark = document.documentElement.classList.contains("dark");
      const value = el.dataset.copyLight
        ? (isDark ? el.dataset.copyDark : el.dataset.copyLight)
        : el.dataset.copy;
      if (!value) return;
      const copied = await copyText(value);
      if (copied) {
        showToast(`Copied ${value}`);
      } else {
        showToast(`Clipboard blocked — value: ${value}`, "error");
      }
    });
  });

  // 8. Code Snippet Drawers (click drawer to copy unless selecting text)
  document.querySelectorAll("[data-toggle-code]").forEach((btn) => {
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.toggleCode);
      if (!target) return;
      target.hidden = !target.hidden;
      const isOpen = !target.hidden;
      btn.classList.toggle("is-active", isOpen);
      btn.setAttribute("aria-expanded", String(isOpen));
    });
  });
  document.querySelectorAll(".ds-code-drawer").forEach((drawer) => {
    drawer.title = "Click to copy snippet";
    drawer.style.cursor = "pointer";
    drawer.addEventListener("click", async () => {
      const selected = typeof window.getSelection === "function"
        ? window.getSelection()?.toString().trim()
        : "";
      if (selected) return;
      const copied = await copyText(drawer.textContent?.trim() || "");
      if (copied) {
        showToast("Copied code snippet");
      } else {
        showToast("Clipboard blocked — select snippet to copy", "error");
      }
    });
  });

  // 9. Demo Toast Buttons
  document.getElementById("hero-toast-btn")?.addEventListener("click", () => {
    showToast("Changes saved locally");
  });
  document.querySelectorAll("[data-demo-toast]").forEach((btn) => {
    btn.addEventListener("click", () => showToast(btn.dataset.demoToast, "success"));
  });
  document.querySelectorAll("[data-demo-toast-error]").forEach((btn) => {
    btn.addEventListener("click", () => showToast(btn.dataset.demoToastError, "error"));
  });

  // 10. Sync Status Indicator State Cycler
  const syncBtn = document.getElementById("sync-cycle-btn");
  const syncCaption = document.getElementById("sync-state-caption");
  let syncIdx = 0;
  syncBtn?.addEventListener("click", () => {
    syncIdx = (syncIdx + 1) % SYNC_STATES.length;
    const state = SYNC_STATES[syncIdx];
    syncBtn.textContent = state.label;
    syncBtn.classList.toggle("danger", state.danger);
    if (syncCaption) {
      syncCaption.textContent = `${syncIdx + 1}/${SYNC_STATES.length} · ${state.key}`;
    }
  });

  // 11. Segmented Controls & Weekday Pills
  document.querySelectorAll("[data-segmented]").forEach((group) => {
    const buttons = Array.from(group.querySelectorAll("button"));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      });
    });
  });

  document.querySelectorAll("[data-day-pill]").forEach((pill) => {
    pill.addEventListener("click", () => {
      const next = pill.getAttribute("aria-pressed") !== "true";
      pill.setAttribute("aria-pressed", String(next));
    });
  });

  // 12. Modal Dialog Open / Close (with focus restore)
  let lastModalTrigger = null;

  const closeAllModals = () => {
    let closedAny = false;
    document.querySelectorAll(".modal-backdrop").forEach((m) => {
      if (!m.hidden) {
        m.hidden = true;
        closedAny = true;
      }
    });
    if (closedAny && lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
      lastModalTrigger = null;
    }
  };

  document.querySelectorAll("[data-open-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const modal = document.getElementById(btn.dataset.openModal);
      if (modal) {
        lastModalTrigger = btn;
        modal.hidden = false;
        const firstFocusable = modal.querySelector("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
        firstFocusable?.focus();
      }
    });
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", closeAllModals);
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdropEl) => {
    backdropEl.addEventListener("click", (event) => {
      if (event.target === backdropEl) closeAllModals();
    });
  });

  const closeAllDrawers = () => {
    let closedAny = false;
    document.querySelectorAll(".st-drawer-backdrop").forEach((d) => {
      if (!d.hidden) {
        d.hidden = true;
        closedAny = true;
      }
    });
    if (closedAny && lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
      lastModalTrigger = null;
    }
  };

  const closeAllDropdowns = () => {
    document.querySelectorAll("[data-dropdown]").forEach((root) => {
      const trigger = root.querySelector(".st-dropdown-trigger");
      const menu = root.querySelector(".st-dropdown-menu");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
      if (menu) menu.hidden = true;
    });
  };

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAllModals();
      closeAllDrawers();
      closeAllDropdowns();
      setMobileSidebar(false);
    }
  });

  // 13. Future Component #1: Tabs Bar with Elastic Pill Glide (leading edge first, trailing catches up)
  document.querySelectorAll("[data-tabs]").forEach((tabsRoot) => {
    const tablist = tabsRoot.querySelector(".st-tablist");
    const glider = tabsRoot.querySelector(".st-tab-glider");
    const tabs = Array.from(tabsRoot.querySelectorAll('[role="tab"]'));
    const panels = Array.from(tabsRoot.querySelectorAll('[role="tabpanel"]'));
    let activeIdx = Math.max(
      0,
      tabs.findIndex((t) => t.getAttribute("aria-selected") === "true")
    );

    const syncGlider = (nextIdx, animate = true) => {
      if (!tablist || !glider) return;
      const tab = tabs[nextIdx];
      if (!tab || tablist.clientWidth <= 0) return;

      const left = tab.offsetLeft;
      const right = Math.max(0, tablist.clientWidth - (tab.offsetLeft + tab.offsetWidth));

      tablist.classList.remove("dir-left", "dir-right");
      if (animate && nextIdx !== activeIdx) {
        tablist.classList.add(nextIdx > activeIdx ? "dir-right" : "dir-left");
      }
      tablist.style.setProperty("--glider-left", `${left}px`);
      tablist.style.setProperty("--glider-right", `${right}px`);
      tablist.classList.add("has-glider");
    };

    const activateTab = (tab) => {
      const nextIdx = tabs.indexOf(tab);
      const targetId = tab.dataset.tabTarget;
      tabs.forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      panels.forEach((p) => {
        p.hidden = p.id !== targetId;
      });
      syncGlider(nextIdx, true);
      activeIdx = nextIdx;
    };

    syncGlider(activeIdx, false);
    window.addEventListener("resize", () => syncGlider(activeIdx, false));

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => activateTab(tab));
      tab.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const delta = event.key === "ArrowRight" ? 1 : -1;
        const nextTab = tabs[(index + delta + tabs.length) % tabs.length];
        activateTab(nextTab);
        nextTab.focus();
      });
    });
  });

  // 13B. Future Component #2: Toggle Switch Squash-and-Stretch
  document.querySelectorAll(".st-switch").forEach((switchLabel) => {
    const input = switchLabel.querySelector('input[type="checkbox"]');
    let squashTimer = null;
    input?.addEventListener("change", () => {
      window.clearTimeout(squashTimer);
      switchLabel.classList.remove("is-squashing-on", "is-squashing-off");
      void switchLabel.offsetWidth;
      switchLabel.classList.add(input.checked ? "is-squashing-on" : "is-squashing-off");
      squashTimer = window.setTimeout(() => {
        switchLabel.classList.remove("is-squashing-on", "is-squashing-off");
      }, 290);
    });
  });

  // 13C. Future Component #8B: Skeleton Handoff Shimmer Wipe
  const handoffRoot = document.getElementById("demo-handoff");
  const handoffBtn = document.getElementById("replay-handoff-btn");
  let handoffSweepTimer = null;

  handoffBtn?.addEventListener("click", () => {
    if (!handoffRoot) return;
    window.clearTimeout(handoffSweepTimer);

    if (handoffRoot.classList.contains("is-revealed")) {
      handoffRoot.classList.add("is-resetting");
      handoffRoot.classList.remove("is-revealed", "is-sweeping");
      void handoffRoot.offsetWidth;
      handoffRoot.classList.remove("is-resetting");
      handoffBtn.textContent = "Reveal content";
      return;
    }

    handoffRoot.classList.remove("is-sweeping");
    void handoffRoot.offsetWidth;
    handoffRoot.classList.add("is-sweeping", "is-revealed");
    handoffBtn.textContent = "Reset to skeleton";
    handoffSweepTimer = window.setTimeout(() => {
      handoffRoot.classList.remove("is-sweeping");
    }, 740);
  });

  // 14. Future Component #4: Chips Toggle & Remove / Restore
  const chipsContainer = document.getElementById("demo-chips");
  const removedChips = [];

  chipsContainer?.querySelectorAll("[data-chip-toggle]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const active = chip.getAttribute("aria-pressed") !== "true";
      chip.setAttribute("aria-pressed", String(active));
    });
  });

  chipsContainer?.querySelectorAll("[data-removable-chip]").forEach((chip) => {
    chip.querySelector(".st-chip-remove")?.addEventListener("click", () => {
      chip.hidden = true;
      removedChips.push(chip);
      showToast("Tag removed");
    });
  });

  document.getElementById("reset-chips-btn")?.addEventListener("click", () => {
    while (removedChips.length > 0) {
      const chip = removedChips.pop();
      chip.hidden = false;
    }
    showToast("Restored tag chips");
  });

  // 15. Future Component #5: Progress Slider & Stepper
  const slider = document.getElementById("progress-slider");
  const progressFill = document.getElementById("progress-demo-fill");
  const progressLabel = document.getElementById("progress-value-label");
  slider?.addEventListener("input", () => {
    const val = Number(slider.value);
    if (progressFill) progressFill.style.width = `${val}%`;
    if (progressLabel) progressLabel.textContent = `${val}%`;
  });

  document.querySelectorAll("[data-stepper]").forEach((stepper) => {
    const steps = Array.from(stepper.querySelectorAll("[data-step]"));
    steps.forEach((stepBtn) => {
      stepBtn.addEventListener("click", () => {
        const currentStep = Number(stepBtn.dataset.step);
        steps.forEach((s) => {
          const num = Number(s.dataset.step);
          const badge = s.querySelector(".st-step-num");
          s.classList.toggle("done", num < currentStep);
          s.classList.toggle("current", num === currentStep);
          if (badge) badge.textContent = num < currentStep ? "✓" : String(num);
        });
      });
    });
  });

  // 16. Future Component #6: Accordion
  document.querySelectorAll("[data-accordion-trigger]").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const expanded = trigger.getAttribute("aria-expanded") === "true";
      trigger.setAttribute("aria-expanded", String(!expanded));
      const content = trigger.nextElementSibling;
      if (content) content.hidden = expanded;
    });
  });

  // 17. Future Component #10: Slash Menu Filter
  const slashInput = document.getElementById("slash-filter-input");
  const slashItems = Array.from(document.querySelectorAll("[data-slash-item]"));
  slashInput?.addEventListener("input", () => {
    const q = slashInput.value.trim().toLowerCase();
    let firstVisible = true;
    slashItems.forEach((item) => {
      const hay = `${item.dataset.slashItem || ""} ${item.textContent || ""}`.toLowerCase();
      const match = !q || hay.includes(q);
      item.hidden = !match;
      item.classList.toggle("is-highlighted", match && firstVisible);
      if (match) firstVisible = false;
    });
  });

  // 18. Animated Component #11: Slide-Over Drawer
  document.querySelectorAll("[data-open-drawer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const drawer = document.getElementById(btn.dataset.openDrawer);
      if (drawer) {
        lastModalTrigger = btn;
        drawer.hidden = false;
        const firstFocusable = drawer.querySelector("button, [href], input, select, textarea");
        firstFocusable?.focus();
      }
    });
  });

  document.querySelectorAll("[data-close-drawer]").forEach((btn) => {
    btn.addEventListener("click", closeAllDrawers);
  });

  document.querySelectorAll(".st-drawer-backdrop").forEach((backdropEl) => {
    backdropEl.addEventListener("click", (event) => {
      if (event.target === backdropEl) closeAllDrawers();
    });
  });

  // 19. Animated Component #12: Dropdown Menu
  document.querySelectorAll("[data-dropdown]").forEach((root) => {
    const trigger = root.querySelector(".st-dropdown-trigger");
    const menu = root.querySelector(".st-dropdown-menu");
    const labelEl = root.querySelector("[data-dropdown-label]");
    const items = Array.from(root.querySelectorAll(".st-dropdown-item"));

    trigger?.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = Boolean(menu?.hidden);
      closeAllDropdowns();
      if (menu && trigger) {
        menu.hidden = !willOpen;
        trigger.setAttribute("aria-expanded", String(willOpen));
      }
    });

    items.forEach((item) => {
      item.addEventListener("click", () => {
        if (item.getAttribute("role") === "menuitemradio") {
          items.forEach((el) => el.setAttribute("aria-checked", String(el === item)));
        }
        if (labelEl && item.dataset.dropdownValue) {
          labelEl.textContent = item.dataset.dropdownValue;
        }
        closeAllDropdowns();
        trigger?.focus();
      });
    });
  });

  document.addEventListener("click", (event) => {
    if (!event.target?.closest?.("[data-dropdown]")) {
      closeAllDropdowns();
    }
  });

  // 20. Animated Component #13: Morphing Multi-State Button
  const stateBtn = document.getElementById("demo-state-btn");
  const stateCaption = document.getElementById("state-btn-caption");
  let stateTimers = [];
  stateBtn?.addEventListener("click", () => {
    if (stateBtn.dataset.state !== "idle") return;
    stateTimers.forEach((t) => window.clearTimeout(t));
    stateTimers = [];

    stateBtn.dataset.state = "loading";
    stateBtn.innerHTML = '<span class="st-spinner" aria-hidden="true"></span><span>Syncing...</span>';
    if (stateCaption) stateCaption.textContent = "state: loading";

    stateTimers.push(
      window.setTimeout(() => {
        stateBtn.dataset.state = "done";
        stateBtn.innerHTML =
          '<svg class="st-check-svg" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>Saved</span>';
        if (stateCaption) stateCaption.textContent = "state: done";
      }, 900)
    );

    stateTimers.push(
      window.setTimeout(() => {
        stateBtn.dataset.state = "idle";
        stateBtn.textContent = "Sync workspace";
        if (stateCaption) stateCaption.textContent = "Click to run sequence";
      }, 2400)
    );
  });

  // 21. Animated Component #14: Hold-to-Confirm Button (with smooth drain-back)
  const holdBtn = document.getElementById("demo-hold-btn");
  const holdCaption = document.getElementById("hold-btn-caption");
  const HOLD_DURATION_MS = 900;
  const DRAIN_DURATION_MS = 380;
  let holdProgress = 0;
  let isHolding = false;
  let holdRaf = null;
  let holdLastTs = 0;
  let holdResetTimer = null;

  const setHoldVisual = (val) => {
    holdProgress = Math.max(0, Math.min(1, val));
    holdBtn?.style.setProperty("--hold-progress", holdProgress.toFixed(4));
  };

  const stepHold = (now) => {
    const dt = holdLastTs ? Math.min(64, now - holdLastTs) : 16;
    holdLastTs = now;

    if (isHolding) {
      setHoldVisual(holdProgress + dt / HOLD_DURATION_MS);
      if (holdProgress >= 1) {
        isHolding = false;
        holdRaf = null;
        holdBtn?.classList.remove("is-holding");
        holdBtn?.classList.add("is-confirmed");
        const label = holdBtn?.querySelector(".st-hold-label");
        if (label) label.textContent = "Recycle bin emptied";
        if (holdCaption) holdCaption.textContent = "Confirmed";
        showToast("Recycle bin emptied", "error");

        window.clearTimeout(holdResetTimer);
        holdResetTimer = window.setTimeout(() => {
          holdBtn?.classList.remove("is-confirmed");
          setHoldVisual(0);
          if (label) label.textContent = "Hold to empty bin";
          if (holdCaption) holdCaption.textContent = "Release early to cancel";
        }, 1600);
        return;
      }
      holdRaf = scheduleFrame(stepHold);
    } else if (holdProgress > 0) {
      setHoldVisual(holdProgress - dt / DRAIN_DURATION_MS);
      if (holdProgress > 0) {
        holdRaf = scheduleFrame(stepHold);
      } else {
        holdRaf = null;
      }
    } else {
      holdRaf = null;
    }
  };

  const startHold = () => {
    if (!holdBtn || isHolding || holdBtn.classList.contains("is-confirmed")) return;
    isHolding = true;
    holdBtn.classList.add("is-holding");
    if (holdCaption) holdCaption.textContent = "Holding...";
    holdLastTs = performance.now();
    if (holdRaf === null) {
      holdRaf = scheduleFrame(stepHold);
    }
  };

  const cancelHold = (showCancelMsg = false) => {
    if (!isHolding) return;
    isHolding = false;
    holdBtn?.classList.remove("is-holding");
    if (showCancelMsg && holdCaption) {
      holdCaption.textContent = "Cancelled — draining back";
    }
    holdLastTs = performance.now();
    if (holdRaf === null && holdProgress > 0) {
      holdRaf = scheduleFrame(stepHold);
    }
  };

  holdBtn?.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    startHold();
  });
  holdBtn?.addEventListener("pointerup", () => cancelHold(true));
  holdBtn?.addEventListener("pointerleave", () => cancelHold(true));
  holdBtn?.addEventListener("pointercancel", () => cancelHold(false));
  holdBtn?.addEventListener("blur", () => cancelHold(false));
  holdBtn?.addEventListener("keydown", (event) => {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) {
      event.preventDefault();
      startHold();
    }
  });
  holdBtn?.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") {
      cancelHold(true);
    }
  });

  // 22. Animated Component #15: Countdown Undo Bar
  const undoBar = document.getElementById("demo-undo-bar");
  const triggerUndoBtn = document.getElementById("trigger-undo-bar-btn");
  const undoActionBtn = document.getElementById("undo-bar-action-btn");
  let undoTimer = null;

  triggerUndoBtn?.addEventListener("click", () => {
    if (!undoBar) return;
    window.clearTimeout(undoTimer);
    undoBar.hidden = false;
    undoBar.classList.remove("is-running");
    void undoBar.offsetWidth;
    undoBar.classList.add("is-running");
    undoTimer = window.setTimeout(() => {
      undoBar.hidden = true;
      undoBar.classList.remove("is-running");
    }, 5000);
  });

  undoActionBtn?.addEventListener("click", () => {
    window.clearTimeout(undoTimer);
    if (undoBar) {
      undoBar.hidden = true;
      undoBar.classList.remove("is-running");
    }
    showToast('Restored "Sprint Notes"');
  });

  // 23. Animated Component #16: FLIP-Animated Reorderable List
  const sortableList = document.getElementById("demo-sortable-list");
  const refreshSortableIndices = () => {
    if (!sortableList) return;
    const rows = Array.from(sortableList.querySelectorAll(".st-sortable-item"));
    rows.forEach((row, idx) => {
      const badge = row.querySelector(".st-sortable-idx");
      if (badge) badge.textContent = String(idx + 1);
      const upBtn = row.querySelector('[data-move-dir="-1"]');
      const downBtn = row.querySelector('[data-move-dir="1"]');
      if (upBtn) upBtn.disabled = idx === 0;
      if (downBtn) downBtn.disabled = idx === rows.length - 1;
    });
  };
  refreshSortableIndices();

  sortableList?.addEventListener("click", (event) => {
    const moveBtn = event.target?.closest?.("[data-move-dir]");
    if (!moveBtn) return;
    const item = moveBtn.closest(".st-sortable-item");
    if (!item) return;
    const dir = Number(moveBtn.dataset.moveDir);
    const sibling = dir < 0 ? item.previousElementSibling : item.nextElementSibling;
    if (!sibling) return;

    const rows = Array.from(sortableList.querySelectorAll(".st-sortable-item"));
    const beforeTops = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));

    if (dir < 0) {
      sortableList.insertBefore(item, sibling);
    } else {
      sortableList.insertBefore(sibling, item);
    }
    refreshSortableIndices();

    rows.forEach((r) => {
      const deltaY = (beforeTops.get(r) ?? 0) - r.getBoundingClientRect().top;
      if (deltaY !== 0) {
        r.style.transition = "none";
        r.style.transform = `translateY(${deltaY}px)`;
        void r.offsetHeight;
        r.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        r.style.transform = "translateY(0)";
      }
    });

    item.classList.remove("just-moved");
    void item.offsetWidth;
    item.classList.add("just-moved");
  });

  // 24. Animated Component #17: Focus Timer Ring
  const timerRoot = document.getElementById("demo-timer");
  const timerCircle = document.getElementById("timer-progress-circle");
  const timerReadout = document.getElementById("timer-readout");
  const timerToggleBtn = document.getElementById("timer-toggle-btn");
  const timerResetBtn = document.getElementById("timer-reset-btn");
  const timerPresetBtns = Array.from(document.querySelectorAll("[data-timer-preset]"));
  const timerCustomForm = document.getElementById("timer-custom-form");
  const timerCustomMin = document.getElementById("timer-custom-min");
  const timerCustomSec = document.getElementById("timer-custom-sec");
  const RING_CIRCUMFERENCE = 2 * Math.PI * 42;
  let timerTotalSec = 1500;
  let timerRemainingSec = 1500;
  let timerInterval = null;

  const syncCustomInputs = (seconds) => {
    if (timerCustomMin) timerCustomMin.value = String(Math.floor(seconds / 60));
    if (timerCustomSec) timerCustomSec.value = String(seconds % 60).padStart(2, "0");
  };

  const applyTimerDuration = (seconds) => {
    const safeSec = Math.max(1, Math.min(180 * 60 + 59, Math.floor(seconds)));
    stopTimer();
    timerTotalSec = safeSec;
    timerRemainingSec = safeSec;
    timerPresetBtns.forEach((b) =>
      b.setAttribute("aria-pressed", String(Number(b.dataset.timerPreset) === safeSec))
    );
    syncCustomInputs(safeSec);
    renderTimer();
  };

  const renderTimer = () => {
    const mins = Math.floor(timerRemainingSec / 60);
    const secs = timerRemainingSec % 60;
    if (timerReadout) {
      timerReadout.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    if (timerCircle) {
      const fraction = timerTotalSec > 0 ? timerRemainingSec / timerTotalSec : 0;
      timerCircle.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));
    }
  };

  const stopTimer = () => {
    if (timerInterval !== null) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
    timerRoot?.classList.remove("is-running");
    if (timerToggleBtn) timerToggleBtn.textContent = "Start";
  };

  timerToggleBtn?.addEventListener("click", () => {
    if (timerInterval !== null) {
      stopTimer();
      return;
    }
    if (timerRemainingSec <= 0) {
      timerRemainingSec = timerTotalSec;
    }
    timerRoot?.classList.add("is-running");
    timerToggleBtn.textContent = "Pause";
    timerInterval = window.setInterval(() => {
      timerRemainingSec -= 1;
      renderTimer();
      if (timerRemainingSec <= 0) {
        stopTimer();
        showToast("Focus session complete");
      }
    }, 1000);
  });

  timerResetBtn?.addEventListener("click", () => {
    stopTimer();
    timerRemainingSec = timerTotalSec;
    renderTimer();
  });

  timerPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextSec = Number(btn.dataset.timerPreset) || 1500;
      applyTimerDuration(nextSec);
    });
  });

  timerCustomForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const mins = Math.max(0, Math.min(180, parseInt(timerCustomMin?.value ?? "0", 10) || 0));
    const secs = Math.max(0, Math.min(59, parseInt(timerCustomSec?.value ?? "0", 10) || 0));
    const total = mins * 60 + secs;
    if (total <= 0) {
      showToast("Enter at least 1 second", "error");
      return;
    }
    applyTimerDuration(total);
  });

  renderTimer();

  // 25. Animated Component #18: Eased Stat Counters
  const counterEls = Array.from(document.querySelectorAll("[data-count-target]"));
  const replayCountersBtn = document.getElementById("replay-counters-btn");

  const runCounterAnimation = () => {
    const duration = 650;
    const start = performance.now();
    counterEls.forEach((el) => el.closest(".st-counter-card")?.classList.remove("is-complete"));

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      counterEls.forEach((el) => {
        const target = Number(el.dataset.countTarget) || 0;
        const suffix = el.dataset.countSuffix || "";
        el.textContent = `${Math.round(target * eased)}${suffix}`;
      });
      if (progress < 1) {
        scheduleFrame(step);
      } else {
        counterEls.forEach((el) => el.closest(".st-counter-card")?.classList.add("is-complete"));
      }
    };
    scheduleFrame(step);
  };

  replayCountersBtn?.addEventListener("click", runCounterAnimation);

  // 26. Animated Component #19: Magnetic Button
  document.querySelectorAll("[data-magnetic]").forEach((btn) => {
    const label = btn.querySelector(".st-magnetic-label");
    btn.addEventListener("pointermove", (event) => {
      const rect = btn.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
      btn.classList.add("is-tracking");
      btn.style.transform = `translate(${(nx * 9).toFixed(2)}px, ${(ny * 6).toFixed(2)}px)`;
      if (label) {
        label.style.transform = `translate(${(nx * 5).toFixed(2)}px, ${(ny * 3.5).toFixed(2)}px)`;
      }
    });
    const resetMagnet = () => {
      btn.classList.remove("is-tracking");
      btn.style.transform = "";
      if (label) label.style.transform = "";
    };
    btn.addEventListener("pointerleave", resetMagnet);
    btn.addEventListener("blur", resetMagnet);
  });

  // 27. Animated Component #20: Button to Progress Morph
  const morphWrap = document.getElementById("demo-morph-wrap");
  const morphBtn = document.getElementById("demo-morph-btn");
  const morphFill = document.getElementById("demo-morph-fill");
  const morphText = document.getElementById("demo-morph-text");
  const morphPct = document.getElementById("demo-morph-pct");
  const MORPH_IDLE_HTML = morphText ? morphText.innerHTML : "";
  let morphRaf = null;
  let morphResetTimer = null;

  morphBtn?.addEventListener("click", () => {
    if (morphBtn.dataset.phase !== "idle") return;
    cancelFrame(morphRaf);
    window.clearTimeout(morphResetTimer);

    morphBtn.dataset.phase = "running";
    morphWrap?.classList.add("is-running");
    if (morphFill) morphFill.style.transform = "scaleX(0)";
    if (morphPct) morphPct.textContent = "0%";

    const duration = 1450;
    const start = performance.now();

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      // Slight organic deceleration toward 100%
      const eased = 1 - Math.pow(1 - t, 2.2);
      if (morphFill) morphFill.style.transform = `scaleX(${eased.toFixed(4)})`;
      if (morphPct) morphPct.textContent = `${Math.round(eased * 100)}%`;

      if (t < 1) {
        morphRaf = scheduleFrame(tick);
      } else {
        morphRaf = null;
        morphWrap?.classList.remove("is-running");
        morphBtn.dataset.phase = "done";
        if (morphText) {
          morphText.innerHTML =
            '<svg class="st-check-svg" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>Uploaded</span>';
        }
        morphResetTimer = window.setTimeout(() => {
          morphBtn.dataset.phase = "idle";
          if (morphFill) morphFill.style.transform = "scaleX(0)";
          if (morphText) morphText.innerHTML = MORPH_IDLE_HTML;
        }, 1500);
      }
    };
    morphRaf = scheduleFrame(tick);
  });

  // 28. Animated Component #21: Search Expand
  const searchExpand = document.getElementById("demo-search-expand");
  const searchExpandTrigger = document.getElementById("search-expand-trigger");
  const searchExpandInput = document.getElementById("search-expand-input");
  const searchExpandClose = document.getElementById("search-expand-close");

  const setSearchExpanded = (open) => {
    if (!searchExpand) return;
    searchExpand.classList.toggle("is-open", open);
    searchExpandTrigger?.setAttribute("aria-expanded", String(open));
    if (open) {
      window.setTimeout(() => searchExpandInput?.focus(), 60);
    }
  };

  searchExpandTrigger?.addEventListener("click", () => {
    const isOpen = searchExpand?.classList.contains("is-open");
    if (isOpen) {
      searchExpandInput?.focus();
    } else {
      setSearchExpanded(true);
    }
  });

  searchExpandClose?.addEventListener("click", () => {
    if (searchExpandInput) searchExpandInput.value = "";
    setSearchExpanded(false);
    searchExpandTrigger?.focus();
  });

  searchExpandInput?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      searchExpandInput.value = "";
      setSearchExpanded(false);
      searchExpandTrigger?.focus();
    }
  });

  document.addEventListener("click", (event) => {
    if (
      searchExpand?.classList.contains("is-open") &&
      !searchExpand.contains(event.target) &&
      !searchExpandInput?.value.trim()
    ) {
      setSearchExpanded(false);
    }
  });

  // 29. Animated Component #22: Liquid Heart
  const heartBtn = document.getElementById("demo-liquid-heart");
  const heartCount = document.getElementById("liquid-heart-count");
  let heartPopTimer = null;
  heartBtn?.addEventListener("click", () => {
    const liked = heartBtn.getAttribute("aria-pressed") !== "true";
    heartBtn.setAttribute("aria-pressed", String(liked));
    if (heartCount) {
      heartCount.textContent = String(liked ? 25 : 24);
    }
    window.clearTimeout(heartPopTimer);
    heartBtn.classList.remove("is-popping");
    if (liked) {
      void heartBtn.offsetWidth;
      heartBtn.classList.add("is-popping");
      heartPopTimer = window.setTimeout(() => {
        heartBtn.classList.remove("is-popping");
      }, 300);
    }
  });

  // 30. Demo Heatmap
  renderDemoHeatmap();

  // 31. Core Primitives: Input Validation Error State demo
  const errorInput = document.getElementById("demo-error-input");
  const errorMsg = document.getElementById("demo-error-msg");
  const errorToggle = document.getElementById("demo-error-toggle");

  const setDemoInputError = (invalid) => {
    if (!errorInput || !errorMsg) return;
    errorInput.classList.toggle("is-error", invalid);
    errorInput.setAttribute("aria-invalid", String(invalid));
    errorMsg.hidden = !invalid;
    if (errorToggle) {
      errorToggle.textContent = invalid ? "Mark valid" : "Trigger error";
    }
  };

  errorToggle?.addEventListener("click", () => {
    const isInvalid = errorInput?.getAttribute("aria-invalid") === "true";
    if (isInvalid) {
      if (errorInput) errorInput.value = "team@stones.app";
      setDemoInputError(false);
    } else {
      if (errorInput) errorInput.value = "not-an-email";
      setDemoInputError(true);
    }
  });

  errorInput?.addEventListener("input", () => {
    const val = errorInput.value.trim();
    const looksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
    setDemoInputError(!looksValid);
  });
}

if (typeof document !== "undefined" && document.readyState !== "loading") {
  initDesignSystem();
} else if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initDesignSystem);
}
