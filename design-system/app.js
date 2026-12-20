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
      scrollSpyRaf = window.requestAnimationFrame(syncActiveSectionFromScroll);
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

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAllModals();
      setMobileSidebar(false);
    }
  });

  // 13. Future Component #1: Tabs Bar (click + ArrowLeft/ArrowRight keyboard support)
  document.querySelectorAll("[data-tabs]").forEach((tabsRoot) => {
    const tabs = Array.from(tabsRoot.querySelectorAll('[role="tab"]'));
    const panels = Array.from(tabsRoot.querySelectorAll('[role="tabpanel"]'));

    const activateTab = (tab) => {
      const targetId = tab.dataset.tabTarget;
      tabs.forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      panels.forEach((p) => {
        p.hidden = p.id !== targetId;
      });
    };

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

  // 18. Demo Heatmap
  renderDemoHeatmap();
}

if (typeof document !== "undefined" && document.readyState !== "loading") {
  initDesignSystem();
} else if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initDesignSystem);
}
