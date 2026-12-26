const API_ENDPOINTS = [
  "https://functions.yandexcloud.net/d4e0k0cqqamgvd77vc4s",
  "https://zehdjfsfybbjuyvzsuvs.supabase.co/functions/v1/spora-api"
];
const DEVICE_IMAGE_PATH = "assets/device.png?v=12";

const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();
}

// ============================================================================
// Theme Switcher (Google Gradient Light Theme / Dark Theme)
// ============================================================================
function applyTheme(theme) {
  const mode = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", mode);
  try {
    localStorage.setItem("leicatec_theme", mode);
  } catch {}
  const icon = document.getElementById("themeIcon");
  if (icon) icon.textContent = mode === "light" ? "🌙" : "☀️";
  try {
    if (tg?.setHeaderColor) tg.setHeaderColor(mode === "light" ? "#f4f7fc" : "#0b0f14");
    if (tg?.setBackgroundColor) tg.setBackgroundColor(mode === "light" ? "#f4f7fc" : "#0b0f14");
  } catch {}
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem("leicatec_theme");
  } catch {}
  if (saved === "light" || saved === "dark") {
    applyTheme(saved);
  } else {
    // Default to crisp Google Gradient Light theme (presentation-ready!)
    applyTheme("light");
  }
}

function toggleTheme() {
  haptic("light");
  const cur = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(cur === "light" ? "dark" : "light");
}

initTheme();

// ============================================================================
// State & Presets
// ============================================================================
let state = {
  user: null,
  devices: [],
  models: [],
  firmwares: [],
  store_apps: []
};

let bindFolderOpen = false;
const openAccordions = new Set(); // Keeps expanded sections open across loadState() refreshes

const PROMPT_MODES = {
  study: { name: "Учёба", label: "Учёба", desc: "Быстрое решение задач и формул по фото." },
  translate: { name: "Перевод", label: "Перевод", desc: "Естественный перевод текста с фото на русский." },
  brief: { name: "Кратко", label: "Кратко", desc: "Короткий ответ по сути в 1-2 предложения." },
  graph: { name: "График", label: "График", desc: "Построение графиков, схем, фигур и диаграмм." },
  step: { name: "Шаг", label: "Пошагово", desc: "Подробное объяснение решения шаг за шагом." },
  custom: { name: "Свой", label: "Свой режим", desc: "Задайте своё короткое пожелание к стилю ответа." }
};

const DEFAULT_DEVICE_PROMPTS = [
  { name: "Учёба", mode: "study", custom_prompt: "" },
  { name: "Перевод", mode: "translate", custom_prompt: "" },
  { name: "Кратко", mode: "brief", custom_prompt: "" },
  { name: "График", mode: "graph", custom_prompt: "" }
];

const devicePromptDrafts = {};
const deviceActivePromptSlot = {};
const noteLatexPreviewEnabled = {};
const gifCoverModeDraft = {};
const gifSelectedDims = {};
const gifPrevBlobUrls = {};

const POWER_PRESETS = {
  eco: {
    label: "Эко",
    wifi_tx_power: "LOW",
    wifi_modem_sleep: true,
    viewfinder_fps: 6,
    auto_dim_sec: 15,
    camera_suspend: true,
    sleep_timeout_sec: 120,
    brightness: 60
  },
  balanced: {
    label: "Баланс",
    wifi_tx_power: "MID",
    wifi_modem_sleep: true,
    viewfinder_fps: 10,
    auto_dim_sec: 20,
    camera_suspend: true,
    sleep_timeout_sec: 180,
    brightness: 80
  },
  range: {
    label: "10м+ Дальность",
    wifi_tx_power: "HIGH",
    wifi_modem_sleep: false,
    viewfinder_fps: 15,
    auto_dim_sec: 60,
    camera_suspend: false,
    sleep_timeout_sec: 300,
    brightness: 100
  }
};

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
}

function haptic(type = "light") {
  try {
    tg?.HapticFeedback?.impactOccurred?.(type);
  } catch {}
}

function switchTab(tab) {
  haptic("light");
  if (tab === "devices") bindFolderOpen = false;
  const tabDevices = document.getElementById("tabDevices");
  const tabProfile = document.getElementById("tabProfile");
  const btnDevices = document.getElementById("tabBtnDevices");
  const btnProfile = document.getElementById("tabBtnProfile");
  if (tabDevices) tabDevices.classList.toggle("hidden", tab !== "devices");
  if (tabProfile) tabProfile.classList.toggle("hidden", tab !== "profile");
  if (btnDevices) btnDevices.classList.toggle("active", tab === "devices");
  if (btnProfile) btnProfile.classList.toggle("active", tab === "profile");
  if (tab === "devices") updateBindFolderVisibility();
}

function openBindFolder() {
  haptic("light");
  bindFolderOpen = true;
  updateBindFolderVisibility();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function closeBindFolder() {
  haptic("light");
  bindFolderOpen = false;
  resetClaimFlow(false);
  updateBindFolderVisibility();
}

function updateBindFolderVisibility() {
  const hasDevices = Array.isArray(state.devices) && state.devices.length > 0;
  const claimView = document.getElementById("claimFolderView");
  const backRow = document.getElementById("claimBackRow");
  const listEl = document.getElementById("devicesList");
  const openBtn = document.getElementById("openBindFolderBtn");

  if (!hasDevices) {
    // 0 devices -> show claim card directly on main screen
    claimView?.classList.remove("hidden");
    backRow?.classList.add("hidden");
    listEl?.classList.remove("hidden");
    openBtn?.classList.add("hidden");
    return;
  }

  if (bindFolderOpen) {
    // Separate folder mode for adding an extra camera
    claimView?.classList.remove("hidden");
    backRow?.classList.remove("hidden");
    listEl?.classList.add("hidden");
    openBtn?.classList.add("hidden");
  } else {
    // Normal view with >=1 device: hide binding clutter behind compact folder button
    claimView?.classList.add("hidden");
    backRow?.classList.add("hidden");
    listEl?.classList.remove("hidden");
    openBtn?.classList.remove("hidden");
  }
}

function toggleAccordion(accKey) {
  haptic("light");
  const el = document.getElementById(`acc-${accKey}`);
  if (!el) return;
  const isOpen = el.classList.toggle("open");
  if (isOpen) openAccordions.add(accKey);
  else openAccordions.delete(accKey);
}

// ============================================================================
// Network API
// ============================================================================
function buildApiUrl(base, route) {
  const cleanBase = String(base || "").replace(/\/+$/, "");
  const cleanRoute = route.startsWith("/") ? route : `/${route}`;
  const qIdx = cleanRoute.indexOf("?");
  const pathPart = qIdx >= 0 ? cleanRoute.slice(0, qIdx) : cleanRoute;
  const queryPart = qIdx >= 0 ? cleanRoute.slice(qIdx + 1) : "";
  if (cleanBase.includes("functions.yandexcloud.net")) {
    return `${cleanBase}?p=${encodeURIComponent(pathPart)}${queryPart ? `&${queryPart}` : ""}`;
  }
  return `${cleanBase}${pathPart}${queryPart ? `?${queryPart}` : ""}`;
}

async function apiFetch(path, options = {}) {
  const initData = tg?.initData || "";
  const reqInit = {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Init-Data": initData,
      ...(options.headers || {})
    }
  };

  const bases = API_ENDPOINTS.filter(Boolean);

  let lastNetErr = null;
  for (let i = 0; i < bases.length; i++) {
    let res;
    try {
      res = await fetch(buildApiUrl(bases[i], path), reqInit);
    } catch (err) {
      lastNetErr = err;
      continue;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if ((res.status === 502 || res.status === 503 || res.status === 504) && i + 1 < bases.length) {
        lastNetErr = new Error(data.error || `Сервер временно недоступен (${res.status})`);
        continue;
      }
      const err = new Error(data.error || `Ошибка сервера (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  throw new Error(lastNetErr?.message || "Не удалось подключиться к серверу");
}

function formatDate(iso) {
  if (!iso) return "не выходило в сеть";
  const d = new Date(iso);
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function isRecentlyOnline(iso) {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < 5 * 60 * 1000;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatStorageSize(kb) {
  const n = Math.max(0, Number(kb) || 0);
  if (n >= 1024) return `${(n / 1024).toFixed(1)} МБ`;
  return `${Math.round(n)} КБ`;
}

// ============================================================================
// Mode Slots & Power Helpers
// ============================================================================
function getDevicePrompts(dev) {
  const cfg = dev?.config_json || {};
  const raw = Array.isArray(cfg.prompt_presets) ? cfg.prompt_presets : null;
  return DEFAULT_DEVICE_PROMPTS.map((def, idx) => {
    const src = raw && raw[idx] && typeof raw[idx] === "object" ? raw[idx] : null;
    const rawName = String(src?.name ?? def.name).trim();
    const name = Array.from(rawName).slice(0, 7).join("").trim() || def.name;
    const rawMode = String(src?.mode || "").toLowerCase();
    const mode = PROMPT_MODES[rawMode] ? rawMode : def.mode;
    const custom_prompt = mode === "custom" ? String(src?.custom_prompt || "").trim().slice(0, 600) : "";
    return { name, mode, custom_prompt };
  });
}

function updatePromptSlotUi(devId) {
  const drafts = devicePromptDrafts[devId];
  const idx = deviceActivePromptSlot[devId] ?? 0;
  const cur = drafts?.[idx];
  if (!cur) return;

  const modeInfo = PROMPT_MODES[cur.mode] || PROMPT_MODES.study;
  const nameInput = document.getElementById(`cfg-pname-${devId}`);
  const descEl = document.getElementById(`cfg-pmode-desc-${devId}`);
  const customWrap = document.getElementById(`cfg-pcustom-wrap-${devId}`);
  const customInput = document.getElementById(`cfg-prompt-${devId}`);
  const badge = document.getElementById(`cfg-pslot-badge-${devId}`);

  if (nameInput) nameInput.value = cur.name;
  if (badge) badge.textContent = `Слот ${idx + 1} из 4`;
  if (descEl) descEl.textContent = modeInfo.desc;
  if (customWrap) customWrap.classList.toggle("hidden", cur.mode !== "custom");
  if (customInput) customInput.value = cur.custom_prompt || "";

  for (let i = 0; i < 4; i++) {
    const btn = document.getElementById(`pslot-btn-${devId}-${i}`);
    if (btn) {
      btn.classList.toggle("active", i === idx);
      btn.textContent = drafts[i].name || DEFAULT_DEVICE_PROMPTS[i].name;
    }
  }
  Object.keys(PROMPT_MODES).forEach(k => {
    const chip = document.getElementById(`pmode-chip-${devId}-${k}`);
    if (chip) chip.classList.toggle("active", cur.mode === k);
  });
}

function selectPromptSlot(devId, slotIdx) {
  const drafts = devicePromptDrafts[devId];
  if (!drafts || slotIdx < 0 || slotIdx >= 4) return;
  haptic("light");

  const prevIdx = deviceActivePromptSlot[devId] ?? 0;
  const nameInput = document.getElementById(`cfg-pname-${devId}`);
  const customInput = document.getElementById(`cfg-prompt-${devId}`);
  if (drafts[prevIdx]) {
    if (nameInput) drafts[prevIdx].name = Array.from(nameInput.value.trim()).slice(0, 7).join("");
    if (customInput && drafts[prevIdx].mode === "custom") {
      drafts[prevIdx].custom_prompt = customInput.value.slice(0, 600);
    }
  }

  deviceActivePromptSlot[devId] = slotIdx;
  updatePromptSlotUi(devId);
}

function onPromptNameInput(devId) {
  const drafts = devicePromptDrafts[devId];
  const idx = deviceActivePromptSlot[devId] ?? 0;
  const nameInput = document.getElementById(`cfg-pname-${devId}`);
  if (!drafts || !drafts[idx] || !nameInput) return;
  const clean = Array.from(nameInput.value).slice(0, 7).join("");
  if (clean !== nameInput.value) nameInput.value = clean;
  drafts[idx].name = clean;
  const btn = document.getElementById(`pslot-btn-${devId}-${idx}`);
  if (btn) btn.textContent = clean.trim() || DEFAULT_DEVICE_PROMPTS[idx].name;
}

function onPromptTextInput(devId) {
  const drafts = devicePromptDrafts[devId];
  const idx = deviceActivePromptSlot[devId] ?? 0;
  const customInput = document.getElementById(`cfg-prompt-${devId}`);
  if (!drafts || !drafts[idx] || !customInput) return;
  if (drafts[idx].mode === "custom") {
    drafts[idx].custom_prompt = customInput.value.slice(0, 600);
  }
}

function applyPreset(devId, key) {
  const drafts = devicePromptDrafts[devId];
  const idx = deviceActivePromptSlot[devId] ?? 0;
  const modeInfo = PROMPT_MODES[key];
  if (!drafts || !drafts[idx] || !modeInfo) return;
  haptic("light");

  drafts[idx].mode = key;
  if (key !== "custom") {
    drafts[idx].name = modeInfo.name;
    drafts[idx].custom_prompt = "";
  } else if (!drafts[idx].name || Object.values(PROMPT_MODES).some(m => m.name === drafts[idx].name)) {
    drafts[idx].name = "Свой";
  }
  updatePromptSlotUi(devId);
  showToast(`Режим «${modeInfo.label}» выбран для слота ${idx + 1}`);
}

function toggleGraphSettingsRow(devId) {
  const on = Boolean(document.getElementById(`cfg-graphs-${devId}`)?.checked);
  const row = document.getElementById(`cfg-graph-opts-${devId}`);
  if (row) {
    row.style.opacity = on ? "1" : "0.45";
    row.style.pointerEvents = on ? "auto" : "none";
  }
}

function toggleSuperModeRow(devId) {
  const on = Boolean(document.getElementById(`cfg-super-${devId}`)?.checked);
  const wrap = document.getElementById(`cfg-qual-wrap-${devId}`);
  if (wrap) {
    wrap.style.opacity = on ? "0.45" : "1";
    wrap.style.pointerEvents = on ? "none" : "auto";
  }
}

function estimateBatteryMinutes(cfg) {
  const USABLE_MAH = 470;
  const tx = String(cfg.wifi_tx_power || "MID").toUpperCase();
  const msleep = cfg.wifi_modem_sleep !== false;
  const csusp = cfg.camera_suspend !== false;
  const fps = Math.max(5, Math.min(25, Number(cfg.viewfinder_fps ?? 10)));
  const dim = Math.max(0, Number(cfg.auto_dim_sec ?? 20));
  const bright = Math.max(10, Math.min(100, Number(cfg.brightness ?? 80)));

  const baseMa = 75;
  const dimFactor = dim === 0 ? 1.0 : dim <= 15 ? 0.55 : dim <= 20 ? 0.62 : dim <= 30 ? 0.72 : 0.85;
  const blMa = (bright / 100) * 45 * dimFactor;
  const camMa = (csusp ? 42 : 95) + Math.max(0, fps - 6) * 2.2;
  const wifiMa = (msleep ? 36 : 108) + (tx === "LOW" ? 0 : tx === "MID" ? 10 : 22);

  const totalMa = baseMa + blMa + camMa + wifiMa;
  return Math.max(30, Math.round((USABLE_MAH / totalMa) * 60));
}

function formatRuntimeShort(mins) {
  const m = Math.max(1, Math.round(mins));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r > 0 ? `~${m} мин (${h} ч ${r} м)` : `~${m} мин (${h} ч)`;
  }
  return `~${m} мин`;
}

function detectPowerMode(cfg) {
  const tx = (cfg.wifi_tx_power || "MID").toUpperCase();
  const ms = cfg.wifi_modem_sleep !== false;
  const cs = cfg.camera_suspend !== false;
  if (tx === "HIGH" && !ms) return { key: "range", badge: "10м+ Wi-Fi", cls: "pill-warn" };
  if (tx === "LOW" && ms && cs && Number(cfg.viewfinder_fps ?? 10) <= 8) {
    return { key: "eco", badge: "Эко", cls: "pill-ok" };
  }
  return { key: "balanced", badge: "Баланс", cls: "pill-blue" };
}

function updateBrightnessLabel(devId, value) {
  const el = document.getElementById(`cfg-bright-val-${devId}`);
  if (el) el.textContent = `${value}%`;
  updatePowerBadgeFromForm(devId);
}

function updatePowerBadgeFromForm(devId) {
  const cfg = {
    wifi_tx_power: document.getElementById(`cfg-tx-${devId}`)?.value || "MID",
    wifi_modem_sleep: Boolean(document.getElementById(`cfg-msleep-${devId}`)?.checked),
    viewfinder_fps: Number(document.getElementById(`cfg-fps-${devId}`)?.value || 10),
    auto_dim_sec: Number(document.getElementById(`cfg-dim-${devId}`)?.value ?? 20),
    camera_suspend: Boolean(document.getElementById(`cfg-csusp-${devId}`)?.checked),
    brightness: Number(document.getElementById(`cfg-bright-${devId}`)?.value || 80)
  };
  const info = detectPowerMode(cfg);
  const estMin = estimateBatteryMinutes(cfg);
  const badge = document.getElementById(`power-badge-${devId}`);
  if (badge) {
    badge.textContent = `${info.badge} · ~${estMin} мин`;
    badge.className = `pill ${info.cls}`;
  }
  const estVal = document.getElementById(`power-est-val-${devId}`);
  if (estVal) estVal.textContent = formatRuntimeShort(estMin);

  const estBar = document.getElementById(`power-est-bar-${devId}`);
  if (estBar) {
    const barPct = Math.min(100, Math.max(18, Math.round((estMin / 180) * 100)));
    estBar.style.width = `${barPct}%`;
    estBar.className = `battery-est-fill ${info.key}`;
  }

  const msleepSave = Math.max(
    5,
    estimateBatteryMinutes({ ...cfg, wifi_modem_sleep: true }) -
      estimateBatteryMinutes({ ...cfg, wifi_modem_sleep: false })
  );
  const msleepEl = document.getElementById(`cfg-msleep-save-${devId}`);
  if (msleepEl) {
    msleepEl.textContent = `Продлевает работу примерно на +${msleepSave} мин; отключите при слабом сигнале`;
  }

  const csuspSave = Math.max(
    5,
    estimateBatteryMinutes({ ...cfg, camera_suspend: true }) -
      estimateBatteryMinutes({ ...cfg, camera_suspend: false })
  );
  const csuspEl = document.getElementById(`cfg-csusp-save-${devId}`);
  if (csuspEl) {
    csuspEl.textContent = `Снижает расход заряда при чтении ответов (+${csuspSave} мин)`;
  }

  ["eco", "balanced", "range"].forEach(k => {
    const btn = document.getElementById(`pwr-preset-${devId}-${k}`);
    if (btn) btn.classList.toggle("active", info.key === k);
  });
}

function applyPowerPreset(devId, presetKey) {
  const p = POWER_PRESETS[presetKey];
  if (!p) return;
  haptic("medium");
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = String(val); };
  const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };

  setVal(`cfg-tx-${devId}`, p.wifi_tx_power);
  setChk(`cfg-msleep-${devId}`, p.wifi_modem_sleep);
  setVal(`cfg-fps-${devId}`, p.viewfinder_fps);
  setVal(`cfg-dim-${devId}`, p.auto_dim_sec);
  setChk(`cfg-csusp-${devId}`, p.camera_suspend);
  setVal(`cfg-sleep-${devId}`, p.sleep_timeout_sec);
  setVal(`cfg-bright-${devId}`, p.brightness);
  updateBrightnessLabel(devId, p.brightness);
  updatePowerBadgeFromForm(devId);
  showToast(`Режим «${p.label}» выбран. Нажмите «Сохранить настройки».`);
}

// ============================================================================
// Formula Preview
// ============================================================================
const LATEX_SYMBOLS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ",
  rho: "ρ", varrho: "ϱ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "ϕ",
  varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", ast: "∗",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠",
  approx: "≈", equiv: "≡", sim: "∼", propto: "∝",
  to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐",
  leftrightarrow: "↔", Leftrightarrow: "⇔", mapsto: "↦",
  infty: "∞", partial: "∂", nabla: "∇", forall: "∀", exists: "∃",
  in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", supset: "⊃", cup: "∪", cap: "∩", empty: "∅", varnothing: "∅",
  angle: "∠", perp: "⊥", parallel: "∥", circ: "°", degree: "°", triangle: "△",
  cdots: "⋯", ldots: "…", dots: "…", prime: "′",
  sum: '<span class="ltx-bigop">∑</span>',
  prod: '<span class="ltx-bigop">∏</span>',
  int: '<span class="ltx-bigop">∫</span>',
  iint: '<span class="ltx-bigop">∬</span>',
  oint: '<span class="ltx-bigop">∮</span>',
  lim: "lim", sin: "sin", cos: "cos", tan: "tan", cot: "cot", tg: "tg", ctg: "ctg",
  arcsin: "arcsin", arccos: "arccos", arctan: "arctan", ln: "ln", log: "log", lg: "lg", exp: "exp"
};

function readBraceGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && str[i] === " ") i++;
  if (i >= str.length) return { content: "", next: i };
  if (str[i] === "{") {
    let depth = 0;
    const from = i + 1;
    for (; i < str.length; i++) {
      if (str[i] === "\\" && i + 1 < str.length) { i++; continue; }
      if (str[i] === "{") depth++;
      else if (str[i] === "}") {
        depth--;
        if (depth === 0) return { content: str.slice(from, i), next: i + 1 };
      }
    }
    return { content: str.slice(from), next: str.length };
  }
  if (str[i] === "\\") {
    const m = str.slice(i).match(/^\\([a-zA-Z]+|.)/);
    if (m) return { content: m[0], next: i + m[0].length };
  }
  return { content: str[i], next: i + 1 };
}

function renderLatexExpr(expr, depth = 0) {
  if (depth > 8) return escapeHtml(expr);
  let out = "";
  let i = 0;
  const s = String(expr || "");

  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\") {
      const m = s.slice(i + 1).match(/^([a-zA-Z]+|[^a-zA-Z])/);
      if (!m) { i++; continue; }
      const cmd = m[1];
      i += 1 + cmd.length;

      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
        const g1 = readBraceGroup(s, i);
        const g2 = readBraceGroup(s, g1.next);
        i = g2.next;
        out += `<span class="ltx-frac"><span class="ltx-num">${renderLatexExpr(g1.content, depth + 1)}</span><span class="ltx-den">${renderLatexExpr(g2.content, depth + 1)}</span></span>`;
      } else if (cmd === "sqrt") {
        let degHtml = "";
        while (i < s.length && s[i] === " ") i++;
        if (s[i] === "[") {
          const close = s.indexOf("]", i + 1);
          if (close > i) {
            degHtml = `<span class="ltx-sqrt-deg">${renderLatexExpr(s.slice(i + 1, close), depth + 1)}</span>`;
            i = close + 1;
          }
        }
        const g = readBraceGroup(s, i);
        i = g.next;
        out += `<span class="ltx-sqrt">${degHtml}√<span class="ltx-sqrt-body">${renderLatexExpr(g.content, depth + 1)}</span></span>`;
      } else if (cmd === "text" || cmd === "mathrm" || cmd === "operatorname") {
        const g = readBraceGroup(s, i);
        i = g.next;
        out += `<span style="font-family:inherit;font-style:normal">${escapeHtml(g.content)}</span>`;
      } else if (cmd === "mathbf" || cmd === "textbf" || cmd === "boldsymbol") {
        const g = readBraceGroup(s, i);
        i = g.next;
        out += `<strong>${renderLatexExpr(g.content, depth + 1)}</strong>`;
      } else if (cmd === "overline" || cmd === "bar") {
        const g = readBraceGroup(s, i);
        i = g.next;
        out += `<span class="ltx-over">${renderLatexExpr(g.content, depth + 1)}</span>`;
      } else if (cmd === "vec") {
        const g = readBraceGroup(s, i);
        i = g.next;
        out += `${renderLatexExpr(g.content, depth + 1)}&#x20D7;`;
      } else if (cmd === "hat") {
        const g = readBraceGroup(s, i);
        i = g.next;
        out += `${renderLatexExpr(g.content, depth + 1)}&#x0302;`;
      } else if (cmd === "left" || cmd === "right" || cmd === "displaystyle" || cmd === "limits") {
        continue;
      } else if (cmd === "," || cmd === ";" || cmd === ":" || cmd === " " || cmd === "quad" || cmd === "qquad") {
        out += cmd === "quad" || cmd === "qquad" ? "&ensp;" : " ";
      } else if (cmd === "\\") {
        out += "<br/>";
      } else if (cmd === "{" || cmd === "}" || cmd === "%" || cmd === "$" || cmd === "_") {
        out += escapeHtml(cmd);
      } else if (LATEX_SYMBOLS[cmd]) {
        out += LATEX_SYMBOLS[cmd];
      } else {
        out += escapeHtml(cmd);
      }
      continue;
    }

    if (ch === "^" || ch === "_") {
      const tag = ch === "^" ? "sup" : "sub";
      const g = readBraceGroup(s, i + 1);
      i = g.next;
      out += `<${tag}>${renderLatexExpr(g.content, depth + 1)}</${tag}>`;
      continue;
    }

    if (ch === "{" || ch === "}") {
      i++;
      continue;
    }

    if (ch === "-") {
      out += "−";
      i++;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }
  return out;
}

function renderLocalLatexHtml(rawText) {
  const src = String(rawText || "");
  if (!src.trim()) {
    return `<div class="latex-preview-empty">Введите текст или формулу (например: $x = \\frac{-b \\pm \\sqrt{D}}{2a}$), и она сразу отрисуется здесь.</div>`;
  }

  const tokenRe = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)/g;
  let html = "";
  let lastIdx = 0;
  let m;

  const formatPlain = (segment) => {
    let safe = escapeHtml(segment);
    safe = safe.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    safe = safe.replace(/\n/g, "<br/>");
    return safe;
  };

  while ((m = tokenRe.exec(src)) !== null) {
    if (m.index > lastIdx) {
      html += formatPlain(src.slice(lastIdx, m.index));
    }
    const disp = m[1] ?? m[2];
    const inl = m[3] ?? m[4];
    if (disp !== undefined) {
      html += `<div class="ltx-block">${renderLatexExpr(disp.trim())}</div>`;
    } else if (inl !== undefined) {
      html += `<span class="ltx-inline">${renderLatexExpr(inl.trim())}</span>`;
    }
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < src.length) {
    html += formatPlain(src.slice(lastIdx));
  }
  return html;
}

function renderButtonsGuideHtml() {
  const groups = [
    {
      title: "В любом режиме",
      rows: [
        ["Средняя + Низ (2 сек)", "Открыть меню приложений"],
        ["Верх + Средняя (2 сек)", "Меню выключения (работает и в чате)"],
        ["Верх (3 сек)", "Меню выключения (вне чата и заметок)"],
        ["Низ (1.5 сек)", "Синхронизация настроек и заметок"],
        ["Средняя (1.5 сек)", "Режим настройки Wi-Fi"]
      ]
    },
    {
      title: "Камера и предпросмотр",
      rows: [
        ["Средняя (в камере)", "Сделать фото"],
        ["Низ (в камере)", "Переключить зум (1× / 1.5× / 2×)"],
        ["Верх (в камере)", "Открыть чат с ответами ИИ"],
        ["Средняя (на фото)", "Отправить фото в нейросеть"],
        ["Низ (на фото)", "Переключить быстрый режим (4 слота)"],
        ["Верх (на фото)", "Переснять фото"]
      ]
    },
    {
      title: "Чат, заметки и приложения",
      rows: [
        ["Верх / Низ (клик или удержание)", "Прокрутка текста или выбор пункта"],
        ["Средняя", "Назад к камере / открыть пункт / действие в играх"],
        ["Низ (удержать в списке)", "Удалить заметку или прошлую сессию"],
        ["Верх (в играх)", "Выход обратно в меню приложений"],
        ["Низ (при подтверждении привязки)", "Отклонить чужой запрос и сменить код"]
      ]
    }
  ];

  return groups.map(g => `
    <div class="guide-group">
      <div class="guide-group-title">${escapeHtml(g.title)}</div>
      <div class="guide-rows">
        ${g.rows.map(([key, desc]) => `
          <div class="guide-row">
            <span class="guide-key">${escapeHtml(key)}</span>
            <span class="guide-desc">${escapeHtml(desc)}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `).join("");
}

// ============================================================================
// State Load & Rendering
// ============================================================================
async function loadState(forceRefresh = false) {
  const guideEl = document.getElementById("profileButtonsGuide");
  if (guideEl && !guideEl.innerHTML) {
    guideEl.innerHTML = renderButtonsGuideHtml();
  }

  if (!tg?.initData) {
    document.getElementById("authWarning").classList.remove("hidden");
    document.getElementById("userBadge").textContent = "Нет сессии TG";
    updateBindFolderVisibility();
    return;
  }

  try {
    const tzMin = -new Date().getTimezoneOffset();
    const qs = `tz=${encodeURIComponent(tzMin)}${forceRefresh ? "&refresh=1" : ""}`;
    state = await apiFetch(`/api/me?${qs}`);
    renderAll();
  } catch (err) {
    showToast(err.message);
  }
}

function renderAll() {
  const u = state.user;
  document.getElementById("userBadge").textContent = u.username ? `@${u.username}` : `ID: ${u.tg_id}`;

  document.getElementById("keyBanner").classList.toggle("hidden", u.has_api_key);
  const keyBadge = document.getElementById("keyStatusBadge");
  keyBadge.textContent = u.has_api_key ? "Активен" : "Не задан";
  keyBadge.className = `pill ${u.has_api_key ? "pill-ok" : "pill-off"}`;
  document.getElementById("deleteKeyBtn").classList.toggle("hidden", !u.has_api_key);

  renderDevices();
  updateBindFolderVisibility();
}

const CHEVRON_SVG = `<svg class="acc-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;

function renderAccordion(key, iconHtml, icoCls, title, pillHtml, bodyHtml) {
  const isOpen = openAccordions.has(key);
  return `
    <div id="acc-${escapeHtml(key)}" class="acc ${isOpen ? "open" : ""}">
      <button type="button" class="acc-head" onclick="toggleAccordion('${escapeHtml(key)}')">
        <div class="acc-head-left">
          <div class="section-ico ${icoCls}">${iconHtml}</div>
          <span class="acc-title">${escapeHtml(title)}</span>
        </div>
        <div class="acc-head-right">
          ${pillHtml}
          ${CHEVRON_SVG}
        </div>
      </button>
      <div class="acc-body">${bodyHtml}</div>
    </div>
  `;
}

function renderDevices() {
  const container = document.getElementById("devicesList");
  if (!state.devices.length) {
    container.innerHTML = `<div class="card"><p class="muted" style="margin:0;text-align:center">У вас пока нет привязанных камер Leicatec AI CAM.</p></div>`;
    return;
  }

  const catalog = Array.isArray(state.store_apps) ? state.store_apps : [];

  container.innerHTML = state.devices.map(dev => {
    const cfg = dev.config_json || {};
    const txPower = (cfg.wifi_tx_power || "MID").toUpperCase();
    const modemSleep = cfg.wifi_modem_sleep !== false;
    const autoDim = Number(cfg.auto_dim_sec ?? 20);
    const vfFps = Number(cfg.viewfinder_fps ?? 10);
    const camSuspend = cfg.camera_suspend !== false;
    const sleepSec = Number(cfg.sleep_timeout_sec ?? 180);
    const bright = Number(cfg.brightness ?? 100);
    const powerCfg = {
      wifi_tx_power: txPower,
      wifi_modem_sleep: modemSleep,
      viewfinder_fps: vfFps,
      auto_dim_sec: autoDim,
      camera_suspend: camSuspend,
      brightness: bright
    };
    const pwr = detectPowerMode(powerCfg);
    const estMinutes = estimateBatteryMinutes(powerCfg);
    const estBarPct = Math.min(100, Math.max(18, Math.round((estMinutes / 180) * 100)));
    const msleepSaveMin = Math.max(
      5,
      estimateBatteryMinutes({ ...powerCfg, wifi_modem_sleep: true }) -
        estimateBatteryMinutes({ ...powerCfg, wifi_modem_sleep: false })
    );
    const csuspSaveMin = Math.max(
      5,
      estimateBatteryMinutes({ ...powerCfg, camera_suspend: true }) -
        estimateBatteryMinutes({ ...powerCfg, camera_suspend: false })
    );
    const ecoPresetMin = estimateBatteryMinutes(POWER_PRESETS.eco);
    const balPresetMin = estimateBatteryMinutes(POWER_PRESETS.balanced);
    const rngPresetMin = estimateBatteryMinutes(POWER_PRESETS.range);

    const installedApps = Array.isArray(dev.installed_apps) ? dev.installed_apps : ["notes"];
    const hasNotesInstalled = installedApps.includes("notes");
    const hasGifInstalled = installedApps.includes("gif");

    // Storage
    const totalKb = Math.max(64, Number(dev.storage_total_kb || 7936));
    const reportedUsedKb = Number(dev.storage_used_kb || 0);
    // Estimate baseline if device hasn't synced telemetry yet
    const estAppsKb = catalog
      .filter(a => installedApps.includes(a.id))
      .reduce((sum, a) => sum + Number(a.size_kb || 16), 0);
    const usedKb = reportedUsedKb > 0 ? reportedUsedKb : Math.min(totalKb, 64 + estAppsKb);
    const pctRaw = (usedKb / totalKb) * 100;
    const pctDisplay = pctRaw > 0 && pctRaw < 1 ? "< 1" : String(Math.min(100, Math.round(pctRaw)));
    const pctBar = Math.min(100, Math.max(2, pctRaw));

    const modelOptions = state.models.map(m =>
      `<option value="${escapeHtml(m.model_id)}" ${cfg.model_id === m.model_id ? "selected" : ""}>${escapeHtml(m.display_name)}</option>`
    ).join("");
    const activeModelObj = state.models.find(m => m.model_id === cfg.model_id);
    const modelShortPill = (activeModelObj?.display_name || cfg.model_id || "ИИ").split(" ")[0].slice(0, 12);

    const fwOptions = state.firmwares.map(fw =>
      `<option value="${escapeHtml(fw.id)}" ${dev.target_fw_id === fw.id ? "selected" : ""}>${escapeHtml(fw.version)} (${escapeHtml(fw.channel)}): ${escapeHtml(fw.title)}</option>`
    ).join("");

    const otaStatus = dev.target_fw_id
      ? `<span class="pill pill-warn">Обновление</span>`
      : `<span class="pill pill-ok">v${escapeHtml(dev.current_fw_version || "1.0")}</span>`;

    const online = isRecentlyOnline(dev.last_seen_at);
    const prompts = getDevicePrompts(dev);
    devicePromptDrafts[dev.id] = prompts.map(p => ({ ...p }));
    const activeSlot = Math.min(3, Math.max(0, deviceActivePromptSlot[dev.id] ?? 0));
    deviceActivePromptSlot[dev.id] = activeSlot;
    const curSlot = prompts[activeSlot];
    const curModeInfo = PROMPT_MODES[curSlot.mode] || PROMPT_MODES.study;

    const aiBody = `
      <div style="margin-bottom:10px">
        <label>Режим нейросети</label>
        <select id="cfg-model-${dev.id}">${modelOptions}</select>
      </div>
      <label>Быстрые режимы (переключение нижней кнопкой на фото)</label>
      <div class="prompt-slots">
        ${prompts.map((p, idx) => `
          <button type="button" id="pslot-btn-${dev.id}-${idx}" class="prompt-slot-btn ${idx === activeSlot ? "active" : ""}" onclick="selectPromptSlot('${dev.id}', ${idx})">${escapeHtml(p.name)}</button>
        `).join("")}
      </div>
      <div class="prompt-name-row">
        <span id="cfg-pslot-badge-${dev.id}" class="prompt-slot-badge">Слот ${activeSlot + 1} из 4</span>
        <input id="cfg-pname-${dev.id}" type="text" maxlength="7" placeholder="Имя (до 7 букв)" value="${escapeHtml(curSlot.name)}" oninput="onPromptNameInput('${dev.id}')" />
      </div>
      <div class="presets">
        ${Object.entries(PROMPT_MODES).map(([k, m]) => `
          <button type="button" id="pmode-chip-${dev.id}-${k}" class="chip ${curSlot.mode === k ? "active" : ""}" onclick="applyPreset('${dev.id}', '${k}')">${escapeHtml(m.label)}</button>
        `).join("")}
      </div>
      <p id="cfg-pmode-desc-${dev.id}" class="muted" style="margin:6px 0 0;font-size:12px">${escapeHtml(curModeInfo.desc)}</p>
      <div id="cfg-pcustom-wrap-${dev.id}" class="${curSlot.mode === "custom" ? "" : "hidden"}" style="margin-top:8px">
        <textarea id="cfg-prompt-${dev.id}" maxlength="600" placeholder="Напишите короткое пожелание (например: отвечай на английском или проверяй ошибки)..." oninput="onPromptTextInput('${dev.id}')">${escapeHtml(curSlot.custom_prompt || "")}</textarea>
      </div>
    `;

    // 2. Cloud App Store Accordion (with Refresh button)
    const storeToolbar = `
      <div class="store-toolbar">
        <p class="muted">
          После выбора зажмите <strong>Низ (1.5с)</strong> на камере, чтобы скачать модули.
        </p>
        <button id="store-ref-btn-${dev.id}" type="button" class="btn-refresh" onclick="refreshAppStore('${dev.id}')">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          <span>Обновить</span>
        </button>
      </div>
    `;
    const storeBody = storeToolbar + (catalog.length ? `
      <div class="store-list">
        ${catalog.map(app => {
          const isInst = installedApps.includes(app.id);
          return `
            <div class="store-item">
              <div class="store-item-info">
                <div class="store-item-head">
                  <span class="store-item-name">${escapeHtml(app.name)}</span>
                  <span class="pill ${isInst ? "pill-ok" : "pill-off"}" style="padding:1px 7px;font-size:10px">${escapeHtml(app.category || "Модуль")}</span>
                </div>
                <div class="store-item-desc">${escapeHtml(app.description || "")}</div>
                <div class="store-item-meta">v${escapeHtml(app.version || "1.0")} · ~${Number(app.size_kb || 16)} КБ</div>
              </div>
              <button type="button" id="app-btn-${dev.id}-${escapeHtml(app.id)}" class="btn-store ${isInst ? "remove" : "install"}" onclick="toggleDeviceApp('${dev.id}', '${escapeHtml(app.id)}', '${isInst ? "uninstall" : "install"}')">
                ${isInst ? "Удалить" : "Скачать"}
              </button>
            </div>
          `;
        }).join("")}
      </div>
    ` : `<p class="muted" style="margin:0">Каталог пока пуст. Нажмите «Обновить» выше.</p>`);

    // Notes
    const notes = Array.isArray(dev.notes_meta) ? dev.notes_meta : [];
    const latexPreviewOn = Boolean(noteLatexPreviewEnabled[dev.id]);
    const notesRows = notes.length
      ? `<div class="notes-list">${notes.map(n => `
          <div class="note-row">
            <div class="note-row-info">
              <div class="note-row-title">${escapeHtml(n.title)}</div>
              <div class="note-row-meta">
                <span>${Number(n.chars || 0)} симв.</span>
                <span class="pill ${n.status === "synced" ? "pill-ok" : "pill-warn"}" style="padding:1px 6px;font-size:10px">${n.status === "synced" ? "На камере" : "Ждет синхр."}</span>
              </div>
            </div>
            <button type="button" class="btn-mini-del" onclick="deleteDeviceNote('${dev.id}', '${escapeHtml(n.id)}')">Удалить</button>
          </div>
        `).join("")}</div>`
      : `<p class="muted" style="margin:0 0 9px;font-size:12px">Заметок пока нет.</p>`;

    const notesAddForm = notes.length < 5 ? `
      <input id="note-title-${dev.id}" type="text" maxlength="48" placeholder="Заголовок заметки" style="margin-bottom:7px" />
      <textarea id="note-body-${dev.id}" maxlength="5000" rows="3" placeholder="Текст заметки до 5000 символов (поддерживаются формулы)..." oninput="updateNoteCounter('${dev.id}')"></textarea>
      <div class="latex-bar">
        <label class="latex-switch-label" for="note-ltx-chk-${dev.id}">
          <span class="switch switch-sm">
            <input id="note-ltx-chk-${dev.id}" type="checkbox" ${latexPreviewOn ? "checked" : ""} onchange="toggleNoteLatexPreview('${dev.id}')" />
            <span class="slider"></span>
          </span>
          <span>Предпросмотр формул</span>
        </label>
        <div id="note-cnt-${dev.id}" class="char-counter" style="margin:0">0 / 5000 симв.</div>
      </div>
      <div id="note-ltx-win-${dev.id}" class="latex-preview-win ${latexPreviewOn ? "" : "hidden"}">
        ${renderLocalLatexHtml("")}
      </div>
      <button id="note-save-btn-${dev.id}" type="button" class="btn secondary full" onclick="saveDeviceNote('${dev.id}')">Записать заметку на камеру</button>
    ` : `<p class="muted" style="margin:0;font-size:12px">Заполнено 5/5 заметок. Удалите лишнюю, чтобы добавить новую.</p>`;

    // 3b. Remote Wi-Fi Networks Accordion
    const wifiNets = Array.isArray(dev.wifi_meta) ? dev.wifi_meta : [];
    const wifiRows = wifiNets.length
      ? `<div class="notes-list">${wifiNets.map(w => `
          <div class="note-row">
            <div class="note-row-info">
              <div class="note-row-title">${escapeHtml(w.ssid)}</div>
              <div class="note-row-meta">
                ${w.active ? `<span class="pill pill-ok" style="padding:1px 6px;font-size:10px">Подключено</span>` : ""}
                <span class="pill ${w.status === "synced" ? "pill-blue" : "pill-warn"}" style="padding:1px 6px;font-size:10px">${w.status === "synced" ? "На камере" : "Ждет синхр."}</span>
              </div>
            </div>
            <button type="button" class="btn-mini-del" onclick="deleteDeviceWifi('${dev.id}', '${escapeHtml(w.ssid).replace(/'/g, "&#39;")}')">Удалить</button>
          </div>
        `).join("")}</div>`
      : `<p class="muted" style="margin:0 0 9px;font-size:12px">Сохраненные сети появятся здесь после синхронизации с камерой, или добавьте новую ниже.</p>`;

    const wifiAddForm = wifiNets.length < 5 ? `
      <input id="wifi-ssid-${dev.id}" type="text" maxlength="32" placeholder="Имя сети Wi-Fi (SSID)" autocomplete="off" style="margin-bottom:7px" />
      <div class="pass-wrap">
        <input id="wifi-pass-${dev.id}" type="password" maxlength="63" placeholder="Пароль (пусто, если сеть открытая)" autocomplete="off" />
        <button id="wifi-eye-${dev.id}" type="button" class="btn-pass-eye" onclick="toggleWifiPassVis('${dev.id}')">Показать</button>
      </div>
      <button id="wifi-add-btn-${dev.id}" type="button" class="btn secondary full" onclick="addDeviceWifi('${dev.id}')">Добавить сеть на камеру</button>
      <p class="muted" style="margin:8px 0 0;font-size:11px">Для применения зажмите <strong>Низ (1.5с)</strong> на камере.</p>
    ` : `<p class="muted" style="margin:0;font-size:12px">Сохранено 5/5 сетей. Удалите старую, чтобы добавить новую.</p>`;
    const wifiBody = wifiRows + wifiAddForm;

    // 3c. GIF Frame Accordion (1 GIF slot, max 3 uploads/day, auto-purged from server on camera sync)
    const gifMeta = dev.gif_meta || null;
    const gifRem = Number(dev.gif_remaining_today ?? 3);
    const gifLimit = Number(dev.gif_daily_limit ?? 3);
    const gifCov = gifCoverModeDraft[dev.id] !== undefined ? gifCoverModeDraft[dev.id] : true;
    const gifCurrentRow = gifMeta
      ? `<div class="notes-list"><div class="note-row">
          <div class="note-row-info">
            <div class="note-row-title">${escapeHtml(gifMeta.name || "GIF")}</div>
            <div class="note-row-meta">
              <span>${Math.max(1, Math.round(Number(gifMeta.size || 0) / 1024))} КБ · ${gifMeta.cover ? "Обрезка" : "Целиком"}</span>
              <span class="pill ${gifMeta.status === "synced" ? "pill-ok" : "pill-warn"}" style="padding:1px 6px;font-size:10px">${gifMeta.status === "synced" ? "На камере" : "Ждёт синхр."}</span>
            </div>
          </div>
          <button type="button" class="btn-mini-del" onclick="deleteDeviceGif('${dev.id}')">Удалить</button>
        </div></div>`
      : `<p class="muted" style="margin:0 0 8px;font-size:12px">GIF пока не загружена (хранится 1 файл, новая заменяет старую).</p>`;

    const gifUploadForm = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span class="muted" style="margin:0;font-size:12px">Загрузок сегодня осталось:</span>
        <span class="pill ${gifRem > 0 ? "pill-blue" : "pill-warn"}">${gifRem} / ${gifLimit}</span>
      </div>
      <input id="gif-file-${dev.id}" class="gif-file-input" type="file" accept="image/gif,image/*,.gif" ${gifRem <= 0 ? "disabled" : ""} onchange="onGifFileSelect('${dev.id}')" />
      <div class="gif-preview-box">
        <div id="gif-ph-${dev.id}" class="gif-preview-ph">Предпросмотр экрана 320×172 (до 480px, до 1.5 МБ)</div>
        <img id="gif-prev-${dev.id}" class="${gifCov ? "cover" : "contain"}" alt="" />
      </div>
      <div class="gif-seg">
        <button type="button" id="gif-cov-1-${dev.id}" class="chip ${gifCov ? "active" : ""}" onclick="setGifCover('${dev.id}', true)">Обрезать по экрану</button>
        <button type="button" id="gif-cov-0-${dev.id}" class="chip ${!gifCov ? "active" : ""}" onclick="setGifCover('${dev.id}', false)">Вместить целиком</button>
      </div>
      <div id="gif-msg-${dev.id}" class="muted" style="margin:4px 0 8px;font-size:12px"></div>
      <input id="gif-name-${dev.id}" type="text" maxlength="22" placeholder="Короткое название (необязательно)" style="margin-bottom:8px" ${gifRem <= 0 ? "disabled" : ""} />
      <button id="gif-up-btn-${dev.id}" type="button" class="btn secondary full" ${gifRem <= 0 ? "disabled" : ""} onclick="uploadDeviceGif('${dev.id}')">
        ${gifRem > 0 ? "Отправить GIF на камеру" : "Лимит на сегодня исчерпан (3 из 3)"}
      </button>
      <p class="muted" style="margin:8px 0 0;font-size:11px">После отправки откройте на камере <strong>GIF-рамка → Загрузить с телефона</strong> или зажмите <strong>Низ (1.5с)</strong>. После скачивания файл сразу удаляется с сервера.</p>
    `;
    const gifBody = gifCurrentRow + gifUploadForm;

    const powerBody = `
      <div class="battery-est-box">
        <div class="battery-est-head">
          <span class="battery-est-label">Прогноз автономной работы</span>
          <span id="power-est-val-${dev.id}" class="battery-est-val">${formatRuntimeShort(estMinutes)}</span>
        </div>
        <div class="battery-est-track">
          <div id="power-est-bar-${dev.id}" class="battery-est-fill ${pwr.key}" style="width:${estBarPct}%"></div>
        </div>
      </div>
      <div class="power-presets">
        <button type="button" id="pwr-preset-${dev.id}-eco" class="chip chip-power ${pwr.key === "eco" ? "active" : ""}" onclick="applyPowerPreset('${dev.id}', 'eco')">
          <span>Эко</span>
          <small>~${ecoPresetMin} мин</small>
        </button>
        <button type="button" id="pwr-preset-${dev.id}-balanced" class="chip chip-power ${pwr.key === "balanced" ? "active" : ""}" onclick="applyPowerPreset('${dev.id}', 'balanced')">
          <span>Баланс</span>
          <small>~${balPresetMin} мин</small>
        </button>
        <button type="button" id="pwr-preset-${dev.id}-range" class="chip chip-power ${pwr.key === "range" ? "active" : ""}" onclick="applyPowerPreset('${dev.id}', 'range')">
          <span>10м+ Wi-Fi</span>
          <small>~${rngPresetMin} мин</small>
        </button>
      </div>
      <div class="grid-2">
        <div>
          <label>Уровень сигнала Wi-Fi</label>
          <select id="cfg-tx-${dev.id}" onchange="updatePowerBadgeFromForm('${dev.id}')">
            <option value="LOW" ${txPower === "LOW" ? "selected" : ""}>Эко (+12 мин)</option>
            <option value="MID" ${txPower === "MID" ? "selected" : ""}>Баланс (+6 мин)</option>
            <option value="HIGH" ${txPower === "HIGH" ? "selected" : ""}>Макс (10м+)</option>
          </select>
        </div>
        <div>
          <label>Плавность экрана</label>
          <select id="cfg-fps-${dev.id}" onchange="updatePowerBadgeFromForm('${dev.id}')">
            <option value="6" ${vfFps === 6 ? "selected" : ""}>Эко (+18 мин)</option>
            <option value="10" ${vfFps === 10 ? "selected" : ""}>Баланс (+12 мин)</option>
            <option value="15" ${vfFps === 15 ? "selected" : ""}>Плавно (+5 мин)</option>
            <option value="20" ${vfFps === 20 ? "selected" : ""}>Макс</option>
          </select>
        </div>
        <div>
          <label>Автозатемнение</label>
          <select id="cfg-dim-${dev.id}" onchange="updatePowerBadgeFromForm('${dev.id}')">
            <option value="0" ${autoDim === 0 ? "selected" : ""}>Выкл (всегда ярко)</option>
            <option value="15" ${autoDim === 15 ? "selected" : ""}>Через 15 сек (+15 мин)</option>
            <option value="20" ${autoDim === 20 ? "selected" : ""}>Через 20 сек (+12 мин)</option>
            <option value="30" ${autoDim === 30 ? "selected" : ""}>Через 30 сек (+8 мин)</option>
            <option value="60" ${autoDim === 60 ? "selected" : ""}>Через 60 сек (+4 мин)</option>
          </select>
        </div>
        <div>
          <label>Автовыключение</label>
          <select id="cfg-sleep-${dev.id}">
            <option value="0" ${sleepSec === 0 ? "selected" : ""}>Выкл</option>
            <option value="60" ${sleepSec === 60 ? "selected" : ""}>1 минута</option>
            <option value="120" ${sleepSec === 120 ? "selected" : ""}>2 минуты</option>
            <option value="180" ${sleepSec === 180 ? "selected" : ""}>3 минуты</option>
            <option value="300" ${sleepSec === 300 ? "selected" : ""}>5 минут</option>
            <option value="600" ${sleepSec === 600 ? "selected" : ""}>10 минут</option>
          </select>
        </div>
      </div>
      <div class="toggle-list">
        <label class="toggle-row" for="cfg-msleep-${dev.id}">
          <div class="toggle-info">
            <strong>Экономия Wi-Fi</strong>
            <span id="cfg-msleep-save-${dev.id}">Продлевает работу примерно на +${msleepSaveMin} мин; отключите при слабом сигнале</span>
          </div>
          <span class="switch">
            <input id="cfg-msleep-${dev.id}" type="checkbox" ${modemSleep ? "checked" : ""} onchange="updatePowerBadgeFromForm('${dev.id}')" />
            <span class="slider"></span>
          </span>
        </label>
        <label class="toggle-row" for="cfg-csusp-${dev.id}">
          <div class="toggle-info">
            <strong>Энергосбережение при чтении</strong>
            <span id="cfg-csusp-save-${dev.id}">Снижает расход заряда при чтении ответов (+${csuspSaveMin} мин)</span>
          </div>
          <span class="switch">
            <input id="cfg-csusp-${dev.id}" type="checkbox" ${camSuspend ? "checked" : ""} onchange="updatePowerBadgeFromForm('${dev.id}')" />
            <span class="slider"></span>
          </span>
        </label>
      </div>
    `;

    const camBody = `
      <div class="grid-2" style="margin-bottom:9px">
        <div>
          <label>Название</label>
          <input id="cfg-name-${dev.id}" type="text" maxlength="32" value="${escapeHtml(dev.name)}" />
        </div>
        <div>
          <label>Модуль камеры</label>
          <select id="cfg-sensor-${dev.id}">
            <option value="AUTO" ${(cfg.camera_sensor || "AUTO") === "AUTO" ? "selected" : ""}>Авто</option>
            <option value="OV3660" ${cfg.camera_sensor === "OV3660" ? "selected" : ""}>3 МП</option>
            <option value="OV2640" ${cfg.camera_sensor === "OV2640" ? "selected" : ""}>2 МП</option>
            <option value="OV5640" ${cfg.camera_sensor === "OV5640" ? "selected" : ""}>5 МП</option>
          </select>
        </div>
        <div id="cfg-qual-wrap-${dev.id}" style="${cfg.super_mode ? "opacity:0.45;pointer-events:none;" : ""}">
          <label>Качество фото (1×)</label>
          <select id="cfg-quality-${dev.id}">
            <option value="SXGA" ${cfg.photo_quality === "SXGA" ? "selected" : ""}>Высокое (стандарт)</option>
            <option value="XGA" ${cfg.photo_quality === "XGA" ? "selected" : ""}>Среднее</option>
            <option value="SVGA" ${cfg.photo_quality === "SVGA" ? "selected" : ""}>Быстрое</option>
          </select>
        </div>
        <div>
          <label>Поворот экрана</label>
          <select id="cfg-srot-${dev.id}">
            <option value="3" ${Number(cfg.screen_rotation ?? 3) === 3 ? "selected" : ""}>Перевёрнутый (180°)</option>
            <option value="1" ${Number(cfg.screen_rotation) === 1 ? "selected" : ""}>Обычный (0°)</option>
          </select>
        </div>
      </div>
      <div class="grid-2" style="margin-bottom:9px">
        <div>
          <label>Поворот камеры</label>
          <select id="cfg-crot-${dev.id}">
            <option value="90" ${Number(cfg.cam_rotation ?? 90) === 90 ? "selected" : ""}>90° по часовой</option>
            <option value="270" ${Number(cfg.cam_rotation) === 270 ? "selected" : ""}>270° (90° против)</option>
            <option value="0" ${Number(cfg.cam_rotation) === 0 ? "selected" : ""}>0° без поворота</option>
            <option value="180" ${Number(cfg.cam_rotation) === 180 ? "selected" : ""}>180°</option>
          </select>
        </div>
        <div>
          <label>Размер текста</label>
          <select id="cfg-tsize-${dev.id}">
            <option value="SMALL" ${(cfg.text_size || "MEDIUM").toUpperCase() === "SMALL" ? "selected" : ""}>Мелкий</option>
            <option value="MEDIUM" ${(cfg.text_size || "MEDIUM").toUpperCase() === "MEDIUM" ? "selected" : ""}>Средний</option>
            <option value="LARGE" ${(cfg.text_size || "MEDIUM").toUpperCase() === "LARGE" ? "selected" : ""}>Крупный</option>
          </select>
        </div>
      </div>
      <div style="margin-bottom:10px">
        <label>Тема экрана камеры</label>
        <select id="cfg-uitheme-${dev.id}">
          <option value="DARK" ${(cfg.ui_theme || "DARK").toUpperCase() !== "LIGHT" ? "selected" : ""}>Тёмная (классическая)</option>
          <option value="LIGHT" ${(cfg.ui_theme || "DARK").toUpperCase() === "LIGHT" ? "selected" : ""}>Светлая</option>
        </select>
      </div>
      <div class="range-wrap">
        <div class="range-top">
          <label style="margin:0">Яркость экрана</label>
          <span id="cfg-bright-val-${dev.id}" class="range-val">${bright}%</span>
        </div>
        <input id="cfg-bright-${dev.id}" type="range" min="10" max="100" step="10" value="${bright}" oninput="updateBrightnessLabel('${dev.id}', this.value)" />
      </div>
      <div class="toggle-list">
        <label class="toggle-row" for="cfg-super-${dev.id}">
          <div class="toggle-info">
            <strong>Супер-режим фото</strong>
            <span>Полное разрешение камеры на 1× (~3,15 Мп); на 1.5× и 2× работает честный кроп</span>
          </div>
          <span class="switch">
            <input id="cfg-super-${dev.id}" type="checkbox" ${cfg.super_mode ? "checked" : ""} onchange="toggleSuperModeRow('${dev.id}')" />
            <span class="slider"></span>
          </span>
        </label>
        <label class="toggle-row" for="cfg-latex-${dev.id}">
          <div class="toggle-info">
            <strong>Оформление формул</strong>
            <span>Аккуратное отображение математических формул на экране</span>
          </div>
          <span class="switch">
            <input id="cfg-latex-${dev.id}" type="checkbox" ${cfg.render_latex !== false ? "checked" : ""} />
            <span class="slider"></span>
          </span>
        </label>
        <label class="toggle-row" for="cfg-graphs-${dev.id}">
          <div class="toggle-info">
            <strong>Графики и схемы</strong>
            <span>Показ графиков, схем и диаграмм в ответах</span>
          </div>
          <span class="switch">
            <input id="cfg-graphs-${dev.id}" type="checkbox" ${cfg.render_graphs !== false ? "checked" : ""} onchange="toggleGraphSettingsRow('${dev.id}')" />
            <span class="slider"></span>
          </span>
        </label>
      </div>
      <div id="cfg-graph-opts-${dev.id}" class="grid-2" style="margin-top:9px;${cfg.render_graphs === false ? "opacity:0.45;pointer-events:none;" : ""}">
        <div>
          <label>Когда строить графики</label>
          <select id="cfg-gmode-${dev.id}">
            <option value="AUTO" ${(cfg.graph_mode || "AUTO").toUpperCase() === "AUTO" ? "selected" : ""}>Авто + режим «График»</option>
            <option value="SLOT_ONLY" ${(cfg.graph_mode || "AUTO").toUpperCase() === "SLOT_ONLY" ? "selected" : ""}>Только режим «График»</option>
          </select>
        </div>
        <div>
          <label>Размер графиков</label>
          <select id="cfg-gsize-${dev.id}">
            <option value="ADAPTIVE" ${(cfg.graph_size || "ADAPTIVE").toUpperCase() === "ADAPTIVE" ? "selected" : ""}>Адаптивный</option>
            <option value="COMPACT" ${(cfg.graph_size || "ADAPTIVE").toUpperCase() === "COMPACT" ? "selected" : ""}>Компактный</option>
            <option value="LARGE" ${(cfg.graph_size || "ADAPTIVE").toUpperCase() === "LARGE" ? "selected" : ""}>Крупный</option>
          </select>
        </div>
      </div>
    `;

    const otaHtml = state.firmwares.length
      ? renderAccordion(
          `${dev.id}-ota`,
          `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
          "ico-amber",
          "Обновление системы",
          otaStatus,
          `<div class="row" style="margin-bottom:0"><select id="fw-select-${dev.id}">${fwOptions}</select><button class="btn secondary" onclick="requestOta('${dev.id}')">Установить</button></div>`
        )
      : "";

    return `
      <section class="card" id="dev-${dev.id}">
        <!-- HERO: Картинка устройства + Статус + Заполненность памяти -->
        <div class="device-hero">
          <div class="device-hero-top">
            <div>
              <h2>${escapeHtml(dev.name || "Leicatec AI CAM")}</h2>
              <div class="device-meta">
                <span class="status-dot ${online ? "online" : ""}"></span>
                <span>${online ? "В сети" : formatDate(dev.last_seen_at)}</span>
                <span>·</span>
                <span>${escapeHtml(dev.mac_address)}</span>
              </div>
            </div>
            ${otaStatus}
          </div>

          <div class="device-hero-visual">
            <img class="device-hero-img" src="${DEVICE_IMAGE_PATH}" alt="Leicatec AI CAM"
                 onerror="this.style.display='none';" />
          </div>

          <div class="storage-box">
            <div class="storage-head">
              <span class="storage-label">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
                <span>Память устройства</span>
              </span>
              <span class="storage-pct">${pctDisplay}%</span>
            </div>
            <div class="storage-track">
              <div class="storage-fill" style="width:${pctBar}%"></div>
            </div>
            <div class="storage-sub">
              <span>Занято: ${formatStorageSize(usedKb)}</span>
              <span>Всего: ${formatStorageSize(totalKb)}</span>
            </div>
          </div>
        </div>

        <!-- СВОРАЧИВАЕМЫЕ РАЗДЕЛЫ -->
        <div class="acc-list">
          ${renderAccordion(
            `${dev.id}-ai`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
            "ico-blue",
            "Нейросеть и режимы",
            `<span class="pill pill-blue">${escapeHtml(modelShortPill)} · 4</span>`,
            aiBody
          )}

          ${renderAccordion(
            `${dev.id}-store`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>`,
            "ico-purple",
            "Магазин приложений",
            `<span class="pill pill-blue">${installedApps.length} устан.</span>`,
            storeBody
          )}

          ${hasNotesInstalled ? renderAccordion(
            `${dev.id}-notes`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
            "ico-cyan",
            "Заметки на камере",
            `<span class="pill pill-blue">${notes.length} / 5</span>`,
            notesRows + notesAddForm
          ) : ""}

          ${hasGifInstalled ? renderAccordion(
            `${dev.id}-gif`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 15 12 10 15 10 9"/></svg>`,
            "ico-purple",
            "GIF-рамка на камере",
            `<span class="pill ${gifMeta ? "pill-ok" : "pill-off"}">${gifMeta ? "1 / 1" : "Пусто"}</span>`,
            gifBody
          ) : ""}

          ${renderAccordion(
            `${dev.id}-wifi`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`,
            "ico-blue",
            "Сети Wi-Fi",
            `<span class="pill pill-blue">${wifiNets.length} / 5</span>`,
            wifiBody
          )}

          ${renderAccordion(
            `${dev.id}-power`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="6" width="18" height="12" rx="2" ry="2"/><line x1="23" y1="13" x2="23" y2="11"/></svg>`,
            "ico-green",
            "Энергосбережение и связь",
            `<span id="power-badge-${dev.id}" class="pill ${pwr.cls}">${pwr.badge} · ~${estMinutes} мин</span>`,
            powerBody
          )}

          ${renderAccordion(
            `${dev.id}-cam`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
            "ico-cyan",
            "Камера и экран",
            `<span class="pill ${cfg.super_mode ? "pill-ok" : "pill-off"}">${cfg.super_mode ? "Супер · " : ""}${bright}%</span>`,
            camBody
          )}

          ${otaHtml}

          ${renderAccordion(
            `${dev.id}-guide`,
            `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
            "ico-blue",
            "Инструкция по кнопкам",
            `<span class="pill pill-off">Справка</span>`,
            renderButtonsGuideHtml()
          )}
        </div>

        <div class="actions-bar">
          <button class="btn primary full" onclick="saveDeviceConfig('${dev.id}')">Сохранить настройки</button>
          <button id="unbind-btn-${dev.id}" class="btn danger outline" onclick="unbindDevice('${dev.id}')">Отвязать</button>
        </div>
      </section>
    `;
  }).join("");
}

// ============================================================================
// Device Actions
// ============================================================================
let pendingClaimDeviceId = null;

function resetClaimFlow(clearCode = false) {
  pendingClaimDeviceId = null;
  document.getElementById("claimStep1")?.classList.remove("hidden");
  document.getElementById("claimConfirmBox")?.classList.add("hidden");
  const confirmEl = document.getElementById("claimConfirmInput");
  if (confirmEl) confirmEl.value = "";
  if (clearCode) {
    const codeEl = document.getElementById("claimCodeInput");
    if (codeEl) codeEl.value = "";
  }
}

async function claimDevice() {
  const raw = document.getElementById("claimCodeInput").value || "";
  const code = raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const name = document.getElementById("claimNameInput").value.trim() || "Leicatec AI CAM";
  if (code.length !== 6) return showToast("Введите ровно 6 символов кода (буквы и цифры)");

  const btn = document.getElementById("claimBtn");
  btn.disabled = true;
  try {
    const res = await apiFetch("/api/devices/claim", {
      method: "POST",
      body: JSON.stringify({ claim_code: code, name })
    });
    if (res.step === "confirm" && res.device_id) {
      pendingClaimDeviceId = res.device_id;
      const tgEl = document.getElementById("claimConfirmTg");
      if (tgEl) tgEl.textContent = res.tg_label || "ваш аккаунт";
      document.getElementById("claimStep1")?.classList.add("hidden");
      document.getElementById("claimConfirmBox")?.classList.remove("hidden");
      const confirmEl = document.getElementById("claimConfirmInput");
      if (confirmEl) {
        confirmEl.value = "";
        setTimeout(() => confirmEl.focus(), 60);
      }
      haptic("medium");
      showToast("Код найден! Введите 4 английские буквы с экрана камеры");
      return;
    }
    document.getElementById("claimCodeInput").value = "";
    document.getElementById("claimNameInput").value = "";
    resetClaimFlow(true);
    bindFolderOpen = false;
    haptic("medium");
    showToast("Камера Leicatec AI CAM привязана!");
    await loadState();
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
}

async function confirmClaimDevice() {
  if (!pendingClaimDeviceId) {
    resetClaimFlow(false);
    return;
  }
  const raw = document.getElementById("claimConfirmInput").value || "";
  const letters = raw.replace(/[^a-zA-Z]/g, "").toUpperCase();
  if (letters.length !== 4) return showToast("Введите ровно 4 английские буквы с экрана камеры");

  const btn = document.getElementById("claimConfirmBtn");
  btn.disabled = true;
  try {
    await apiFetch("/api/devices/claim-confirm", {
      method: "POST",
      body: JSON.stringify({ device_id: pendingClaimDeviceId, confirm_code: letters })
    });
    document.getElementById("claimCodeInput").value = "";
    document.getElementById("claimNameInput").value = "";
    resetClaimFlow(true);
    bindFolderOpen = false;
    haptic("medium");
    showToast("Камера Leicatec AI CAM успешно привязана!");
    await loadState();
  } catch (err) {
    showToast(err.message);
    if (err.data?.reset || err.status === 409 || err.status === 410 || err.status === 404) {
      resetClaimFlow(true);
    }
  } finally {
    btn.disabled = false;
  }
}

async function cancelClaimDevice() {
  const devId = pendingClaimDeviceId;
  resetClaimFlow(false);
  haptic("light");
  if (devId) {
    apiFetch("/api/devices/claim-cancel", {
      method: "POST",
      body: JSON.stringify({ device_id: devId })
    }).catch(() => {});
  }
  showToast("Подтверждение отменено");
}

async function refreshAppStore(devId) {
  const btn = document.getElementById(`store-ref-btn-${devId}`);
  if (btn) {
    btn.disabled = true;
    btn.classList.add("loading");
  }
  haptic("light");
  openAccordions.add(`${devId}-store`);
  try {
    await loadState(true);
    showToast("Магазин приложений обновлен");
  } finally {
    const freshBtn = document.getElementById(`store-ref-btn-${devId}`);
    if (freshBtn) {
      freshBtn.disabled = false;
      freshBtn.classList.remove("loading");
    }
  }
}

async function toggleDeviceApp(devId, appId, action) {
  const btn = document.getElementById(`app-btn-${devId}-${appId}`);
  if (btn) {
    btn.disabled = true;
    btn.textContent = action === "install" ? "..." : "...";
  }
  haptic("medium");
  try {
    await apiFetch("/api/devices/apps/toggle", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, app_id: appId, action })
    });
    openAccordions.add(`${devId}-store`);
    showToast(
      action === "install"
        ? "Приложение добавлено! Зажмите Низ (1.5с) на камере."
        : "Приложение удалено (обновится при синхронизации)."
    );
    await loadState();
  } catch (err) {
    showToast(err.message);
    if (btn) btn.disabled = false;
  }
}

async function saveDeviceConfig(devId) {
  haptic("medium");
  onPromptNameInput(devId);
  onPromptTextInput(devId);
  const rawDrafts = devicePromptDrafts[devId] || DEFAULT_DEVICE_PROMPTS;
  const promptPresets = DEFAULT_DEVICE_PROMPTS.map((def, idx) => {
    const src = rawDrafts[idx] || def;
    const name = Array.from(String(src.name || "").trim()).slice(0, 7).join("").trim() || def.name;
    const mode = PROMPT_MODES[src.mode] ? src.mode : def.mode;
    const custom_prompt = mode === "custom" ? String(src.custom_prompt || "").trim().slice(0, 600) : "";
    return { name, mode, custom_prompt };
  });

  try {
    await apiFetch("/api/devices/config", {
      method: "POST",
      body: JSON.stringify({
        device_id: devId,
        name: document.getElementById(`cfg-name-${devId}`).value,
        config: {
          model_id: document.getElementById(`cfg-model-${devId}`).value,
          prompt_presets: promptPresets,
          camera_sensor: document.getElementById(`cfg-sensor-${devId}`).value,
          photo_quality: document.getElementById(`cfg-quality-${devId}`).value,
          super_mode: Boolean(document.getElementById(`cfg-super-${devId}`)?.checked),
          brightness: Number(document.getElementById(`cfg-bright-${devId}`).value),
          ui_theme: document.getElementById(`cfg-uitheme-${devId}`)?.value || "DARK",
          text_size: document.getElementById(`cfg-tsize-${devId}`).value,
          sleep_timeout_sec: Number(document.getElementById(`cfg-sleep-${devId}`).value),
          screen_rotation: Number(document.getElementById(`cfg-srot-${devId}`).value),
          cam_rotation: Number(document.getElementById(`cfg-crot-${devId}`).value),
          wifi_tx_power: document.getElementById(`cfg-tx-${devId}`).value,
          wifi_modem_sleep: Boolean(document.getElementById(`cfg-msleep-${devId}`).checked),
          auto_dim_sec: Number(document.getElementById(`cfg-dim-${devId}`).value),
          viewfinder_fps: Number(document.getElementById(`cfg-fps-${devId}`).value),
          camera_suspend: Boolean(document.getElementById(`cfg-csusp-${devId}`).checked),
          render_latex: Boolean(document.getElementById(`cfg-latex-${devId}`)?.checked ?? true),
          render_graphs: Boolean(document.getElementById(`cfg-graphs-${devId}`)?.checked ?? true),
          graph_mode: document.getElementById(`cfg-gmode-${devId}`)?.value || "AUTO",
          graph_size: document.getElementById(`cfg-gsize-${devId}`)?.value || "ADAPTIVE",
          tz_offset_min: -new Date().getTimezoneOffset()
        }
      })
    });
    showToast("Настройки сохранены (удерживайте Низ 1.5с на камере или перезагрузите)");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

function updateNoteCounter(devId) {
  const ta = document.getElementById(`note-body-${devId}`);
  const el = document.getElementById(`note-cnt-${devId}`);
  if (ta && el) el.textContent = `${ta.value.length} / 5000 симв.`;
  if (noteLatexPreviewEnabled[devId]) {
    updateNoteLatexPreview(devId);
  }
}

function toggleNoteLatexPreview(devId) {
  const chk = document.getElementById(`note-ltx-chk-${devId}`);
  const win = document.getElementById(`note-ltx-win-${devId}`);
  const on = Boolean(chk?.checked);
  noteLatexPreviewEnabled[devId] = on;
  haptic("light");
  if (win) {
    win.classList.toggle("hidden", !on);
    if (on) updateNoteLatexPreview(devId);
  }
}

function updateNoteLatexPreview(devId) {
  const ta = document.getElementById(`note-body-${devId}`);
  const win = document.getElementById(`note-ltx-win-${devId}`);
  if (!win) return;
  win.innerHTML = renderLocalLatexHtml(ta ? ta.value : "");
}

function toggleWifiPassVis(devId) {
  const inp = document.getElementById(`wifi-pass-${devId}`);
  const btn = document.getElementById(`wifi-eye-${devId}`);
  if (!inp || !btn) return;
  const show = inp.type === "password";
  inp.type = show ? "text" : "password";
  btn.textContent = show ? "Скрыть" : "Показать";
}

async function addDeviceWifi(devId) {
  const ssidEl = document.getElementById(`wifi-ssid-${devId}`);
  const passEl = document.getElementById(`wifi-pass-${devId}`);
  const ssid = (ssidEl?.value || "").trim();
  const password = passEl?.value || "";
  if (!ssid) return showToast("Введите имя сети Wi-Fi (SSID)");
  if (password.length > 0 && password.length < 4) {
    return showToast("Пароль слишком короткий (или оставьте пустым для открытой сети)");
  }

  const btn = document.getElementById(`wifi-add-btn-${devId}`);
  if (btn) btn.disabled = true;
  haptic("medium");
  try {
    await apiFetch("/api/devices/wifi/add", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, ssid, password })
    });
    if (ssidEl) ssidEl.value = "";
    if (passEl) passEl.value = "";
    openAccordions.add(`${devId}-wifi`);
    showToast("Сеть сохранена! Зажмите Низ (1.5с) на камере.");
    await loadState();
  } catch (err) {
    showToast(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function deleteDeviceWifi(devId, ssid) {
  haptic("light");
  try {
    await apiFetch("/api/devices/wifi/delete", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, ssid })
    });
    openAccordions.add(`${devId}-wifi`);
    showToast("Сеть удалена (пропадет с камеры при синхронизации)");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

async function saveDeviceNote(devId) {
  const titleEl = document.getElementById(`note-title-${devId}`);
  const bodyEl = document.getElementById(`note-body-${devId}`);
  const title = (titleEl?.value || "").trim();
  const body = (bodyEl?.value || "").trim();
  if (!title) return showToast("Введите заголовок заметки");
  if (!body) return showToast("Введите текст заметки");
  if (body.length > 5000) return showToast("Максимум 5000 символов");

  const btn = document.getElementById(`note-save-btn-${devId}`);
  if (btn) btn.disabled = true;
  haptic("medium");
  try {
    await apiFetch("/api/devices/notes/save", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, title, body })
    });
    if (titleEl) titleEl.value = "";
    if (bodyEl) bodyEl.value = "";
    openAccordions.add(`${devId}-notes`);
    showToast("Заметка сохранена! Зажмите Низ (1.5с) на камере или «Обновить» в Заметках.");
    await loadState();
  } catch (err) {
    showToast(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function deleteDeviceNote(devId, noteId) {
  haptic("light");
  try {
    await apiFetch("/api/devices/notes/delete", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, id: noteId })
    });
    openAccordions.add(`${devId}-notes`);
    showToast("Заметка удалена (удалится с камеры при синхронизации)");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

function setGifCover(devId, isCover) {
  gifCoverModeDraft[devId] = Boolean(isCover);
  const b1 = document.getElementById(`gif-cov-1-${devId}`);
  const b0 = document.getElementById(`gif-cov-0-${devId}`);
  const img = document.getElementById(`gif-prev-${devId}`);
  if (b1) b1.classList.toggle("active", isCover);
  if (b0) b0.classList.toggle("active", !isCover);
  if (img) img.className = isCover ? "cover" : "contain";
}

async function onGifFileSelect(devId) {
  const input = document.getElementById(`gif-file-${devId}`);
  const img = document.getElementById(`gif-prev-${devId}`);
  const ph = document.getElementById(`gif-ph-${devId}`);
  const msg = document.getElementById(`gif-msg-${devId}`);
  const nameEl = document.getElementById(`gif-name-${devId}`);
  const f = input?.files?.[0];
  if (!f) return;

  gifSelectedDims[devId] = { w: 0, h: 0, isGif: false };

  // Quick magic-bytes check (GIF87a / GIF89a) so non-GIF files are caught immediately
  let isGif = false;
  try {
    const hdr = new Uint8Array(await f.slice(0, 6).arrayBuffer());
    const sig = String.fromCharCode(...hdr);
    isGif = sig === "GIF87a" || sig === "GIF89a";
  } catch {}
  gifSelectedDims[devId].isGif = isGif;

  if (gifPrevBlobUrls[devId]) {
    try { URL.revokeObjectURL(gifPrevBlobUrls[devId]); } catch {}
  }
  const url = URL.createObjectURL(f);
  gifPrevBlobUrls[devId] = url;

  if (img) {
    img.onload = () => {
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      gifSelectedDims[devId] = { w, h, isGif };
      const kb = Math.max(1, Math.round(f.size / 1024));
      if (msg) {
        if (!isGif) {
          msg.className = "gif-hint-err";
          msg.textContent = "Нужен именно GIF-файл (.gif), а не обычное фото/видео.";
        } else if (f.size > 1550000) {
          msg.className = "gif-hint-err";
          msg.textContent = `Файл слишком большой (${kb} КБ). Максимум 1.5 МБ.`;
        } else if (w > 480 || h > 640) {
          msg.className = "gif-hint-err";
          msg.textContent = `Размер ${w}×${h}px (макс 480×640px). Уменьшите ширину до <=480px.`;
        } else {
          msg.className = "gif-hint-ok";
          msg.textContent = `Готово: ${w}×${h}px, ${kb} КБ. Нажмите «Отправить GIF на камеру».`;
        }
      }
    };
    img.src = url;
    img.style.display = "block";
  }
  if (ph) ph.style.display = "none";
  if (nameEl && !nameEl.value.trim()) {
    nameEl.value = f.name.replace(/\.gif$/i, "").slice(0, 22);
  }
}

async function uploadDeviceGif(devId) {
  const input = document.getElementById(`gif-file-${devId}`);
  const nameEl = document.getElementById(`gif-name-${devId}`);
  const btn = document.getElementById(`gif-up-btn-${devId}`);
  const f = input?.files?.[0];
  if (!f) return showToast("Сначала выберите GIF-файл");
  if (f.size > 1550000) return showToast("GIF больше 1.5 МБ — выберите файл поменьше");
  const dims = gifSelectedDims[devId] || { w: 0, h: 0, isGif: true };
  if (dims.isGif === false) return showToast("Нужен настоящий GIF-файл (.gif)");
  if (dims.w > 480 || dims.h > 640) {
    return showToast(`Размер GIF ${dims.w}×${dims.h}px (максимум 480×640px)`);
  }

  haptic("medium");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Загрузка...";
  }
  try {
    const buf = await f.arrayBuffer();
    const cover = gifCoverModeDraft[devId] !== undefined ? gifCoverModeDraft[devId] : true;
    const name = (nameEl?.value || f.name || "GIF").trim();
    const qs = `device_id=${encodeURIComponent(devId)}&name=${encodeURIComponent(name)}&cover=${cover ? "1" : "0"}`;
    await apiFetch(`/api/devices/gif/upload?${qs}`, {
      method: "POST",
      headers: { "Content-Type": "image/gif" },
      body: buf
    });
    openAccordions.add(`${devId}-gif`);
    showToast("GIF отправлена! Откройте GIF-рамку на камере → Загрузить с телефона.");
    await loadState();
  } catch (err) {
    showToast(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Отправить GIF на камеру";
    }
  }
}

async function deleteDeviceGif(devId) {
  haptic("light");
  try {
    await apiFetch("/api/devices/gif/delete", {
      method: "POST",
      body: JSON.stringify({ device_id: devId })
    });
    openAccordions.add(`${devId}-gif`);
    showToast("GIF удалена (обновится на камере при синхронизации)");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

async function requestOta(devId) {
  const fwId = document.getElementById(`fw-select-${devId}`).value;
  try {
    const res = await apiFetch("/api/devices/ota", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, firmware_id: fwId })
    });
    haptic("medium");
    showToast(`Обновление ${res.target_version} назначено! Перезагрузите камеру.`);
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

async function unbindDevice(devId) {
  const btn = document.getElementById(`unbind-btn-${devId}`);
  if (btn.dataset.confirm !== "1") {
    haptic("light");
    btn.dataset.confirm = "1";
    btn.textContent = "Точно?";
    setTimeout(() => {
      if (btn) {
        btn.dataset.confirm = "0";
        btn.textContent = "Отвязать";
      }
    }, 3500);
    return;
  }

  try {
    await apiFetch("/api/devices/unbind", {
      method: "POST",
      body: JSON.stringify({ device_id: devId })
    });
    haptic("medium");
    showToast("Устройство отвязано и готово к передаче новому владельцу");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

async function saveApiKey() {
  const key = document.getElementById("apiKeyInput").value.trim();
  if (!key) return showToast("Вставьте API ключ");

  const btn = document.getElementById("saveKeyBtn");
  btn.disabled = true;
  btn.textContent = "Проверяем...";
  try {
    await apiFetch("/api/settings/key", {
      method: "POST",
      body: JSON.stringify({ api_key: key })
    });
    document.getElementById("apiKeyInput").value = "";
    haptic("medium");
    showToast("Ключ проверен и сохранён!");
    await loadState();
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Сохранить и проверить";
  }
}

async function deleteApiKey() {
  try {
    await apiFetch("/api/settings/key", {
      method: "POST",
      body: JSON.stringify({ api_key: "" })
    });
    showToast("API ключ удалён");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

loadState();
