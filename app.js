const PRIMARY_API = "https://functions.yandexcloud.net/d4e0k0cqqamgvd77vc4s";
const FALLBACK_API = "https://zehdjfsfybbjuyvzsuvs.supabase.co/functions/v1/spora-api";
const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();
}

let state = {
  user: null,
  devices: [],
  models: [],
  firmwares: []
};

const DEFAULT_SHOP_CATALOG = [
  {
    code: "preorder_deposit",
    title: "Spora CAM — бронь предзаказа (1-й этап)",
    short_title: "Предзаказ (бронь 1 500 ₽)",
    order_type: "preorder_deposit",
    amount_rub: 1500,
    total_price_rub: 3700,
    remainder_rub: 2200,
    badge: "Хит · цена 3 700 ₽",
    lead_time: "до 35 дней",
    description:
      "Предоплата 1 500 ₽ фиксирует место в партии и цену 3 700 ₽ (вместо 4 000 ₽ в наличии). Остаток 2 200 ₽ — после видео-проверки вашего собранного устройства.",
    note: "Предоплата идёт на закупку комплектующих под заказ (ст. 32 ЗоЗПП)."
  },
  {
    code: "preorder_full",
    title: "Spora CAM — предзаказ (полная оплата)",
    short_title: "Предзаказ (100% · 3 700 ₽)",
    order_type: "preorder_full",
    amount_rub: 3700,
    total_price_rub: 3700,
    remainder_rub: 0,
    badge: "Выгодно · без доплат",
    lead_time: "до 35 дней",
    description:
      "Полная оплата предзаказа сразу со скидкой 300 ₽. Приоритет в сборке и индивидуальная видео-проверка перед отправкой.",
    note: "Доставка оплачивается при получении по тарифу выбранной службы."
  },
  {
    code: "instock",
    title: "Spora CAM — покупка из наличия",
    short_title: "Из наличия (4 000 ₽)",
    order_type: "instock",
    amount_rub: 4000,
    total_price_rub: 4000,
    remainder_rub: 0,
    badge: "Быстрая отправка",
    lead_time: "1–3 рабочих дня",
    description:
      "Готовый собранный и проверенный портативный ИИ-сканер текста Spora CAM в 3D-печатном корпусе. Гарантия 14 дней.",
    note: "Отправка в течение 1–3 рабочих дней после подтверждения оплаты."
  },
  {
    code: "preorder_final",
    title: "Spora CAM — доплата 2-го этапа предзаказа",
    short_title: "Доплата 2-го этапа (2 200 ₽)",
    order_type: "preorder_final",
    amount_rub: 2200,
    total_price_rub: 3700,
    remainder_rub: 0,
    badge: "После видео-проверки",
    lead_time: "Отправка 1–3 дня",
    description:
      "Окончательный расчёт 2 200 ₽ для покупателей, ранее оплативших бронь 1 500 ₽. Укажите номер брони в комментарии.",
    note: "После оплаты передаём посылку в доставку и высылаем трек-номер."
  }
];

let shopState = {
  products: DEFAULT_SHOP_CATALOG,
  selectedCode: "preorder_deposit",
  plategaEnabled: false,
  orders: [],
  ordersLoaded: false
};

const ORDER_STATUS_UI = {
  awaiting_payment: { label: "Ожидает оплаты", cls: "pill-warn" },
  awaiting_manager: { label: "Заявка принята", cls: "pill-blue" },
  paid: { label: "Оплачен", cls: "pill-ok" },
  assembled: { label: "Собран и проверен", cls: "pill-ok" },
  shipped: { label: "Отправлен", cls: "pill-ok" },
  canceled: { label: "Отменён", cls: "pill-off" },
  disputed: { label: "На проверке", cls: "pill-warn" },
  refunded: { label: "Возврат", cls: "pill-off" }
};

const LOCAL_CAMERA_ENABLED = false; // Отключено до лучших времён

const PROMPT_PRESETS = {
  study: "Отвечай максимально кратко, по делу, без лишних вступлений, на русском языке. Для математических и физических формул используй чистый LaTeX ($...$ в строке и $$...$$ для основных формул). Не используй эмодзи и таблицы. Если на фото задача или вопрос — дай сразу решение и ответ.",
  translate: "Переведи весь текст с изображения на естественный русский язык. Выводи только перевод без комментариев, эмодзи и Markdown.",
  brief: "Опиши одним-двумя короткими предложениями на русском языке, что изображено на фото или ответь на главный вопрос на снимке. Без разметки и спецсимволов.",
  step: "Подробно и понятно объясни решение задачи или тему с фото по шагам на русском языке. Для формул используй LaTeX ($...$ и $$...$$), без эмодзи."
};

const DEFAULT_DEVICE_PROMPTS = [
  { name: "Учёба", prompt: PROMPT_PRESETS.study },
  { name: "Перевод", prompt: PROMPT_PRESETS.translate },
  { name: "Кратко", prompt: PROMPT_PRESETS.brief },
  { name: "Шаг", prompt: PROMPT_PRESETS.step }
];

const devicePromptDrafts = {};
const deviceActivePromptSlot = {};

function getDevicePrompts(dev) {
  const cfg = dev?.config_json || {};
  const raw = Array.isArray(cfg.prompt_presets) ? cfg.prompt_presets : null;
  return DEFAULT_DEVICE_PROMPTS.map((def, idx) => {
    const src = raw && raw[idx] && typeof raw[idx] === "object" ? raw[idx] : null;
    const rawName = String(src?.name ?? def.name).trim();
    const name = Array.from(rawName).slice(0, 7).join("").trim() || def.name;
    const fallbackPrompt = idx === 0 && cfg.system_prompt ? String(cfg.system_prompt) : def.prompt;
    const prompt = String(src?.prompt ?? fallbackPrompt).trim() || fallbackPrompt;
    return { name, prompt };
  });
}

function selectPromptSlot(devId, slotIdx) {
  const drafts = devicePromptDrafts[devId];
  if (!drafts || slotIdx < 0 || slotIdx >= 4) return;
  haptic("light");

  // Save current inputs into draft before switching slot
  const prevIdx = deviceActivePromptSlot[devId] ?? 0;
  const nameInput = document.getElementById(`cfg-pname-${devId}`);
  const promptInput = document.getElementById(`cfg-prompt-${devId}`);
  if (drafts[prevIdx]) {
    if (nameInput) drafts[prevIdx].name = Array.from(nameInput.value.trim()).slice(0, 7).join("");
    if (promptInput) drafts[prevIdx].prompt = promptInput.value;
  }

  deviceActivePromptSlot[devId] = slotIdx;
  if (nameInput) nameInput.value = drafts[slotIdx].name;
  if (promptInput) promptInput.value = drafts[slotIdx].prompt;
  const badge = document.getElementById(`cfg-pslot-badge-${devId}`);
  if (badge) badge.textContent = `Слот ${slotIdx + 1} из 4`;

  for (let i = 0; i < 4; i++) {
    const btn = document.getElementById(`pslot-btn-${devId}-${i}`);
    if (btn) {
      btn.classList.toggle("active", i === slotIdx);
      btn.textContent = drafts[i].name || DEFAULT_DEVICE_PROMPTS[i].name;
    }
  }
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
  const promptInput = document.getElementById(`cfg-prompt-${devId}`);
  if (!drafts || !drafts[idx] || !promptInput) return;
  drafts[idx].prompt = promptInput.value;
}

const POWER_PRESETS = {
  eco: {
    label: "Эко (500 mAh)",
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
  const tabDevices = document.getElementById("tabDevices");
  const tabProfile = document.getElementById("tabProfile");
  const btnDevices = document.getElementById("tabBtnDevices");
  const btnProfile = document.getElementById("tabBtnProfile");
  if (tabDevices) tabDevices.classList.toggle("hidden", tab !== "devices");
  if (tabProfile) tabProfile.classList.toggle("hidden", tab !== "profile");
  if (btnDevices) btnDevices.classList.toggle("active", tab === "devices");
  if (btnProfile) btnProfile.classList.toggle("active", tab === "profile");
}

function buildApiUrl(base, route) {
  const cleanBase = String(base || "").replace(/\/+$/, "");
  const cleanRoute = route.startsWith("/") ? route : `/${route}`;
  if (cleanBase.includes("functions.yandexcloud.net")) {
    return `${cleanBase}?p=${encodeURIComponent(cleanRoute)}`;
  }
  return `${cleanBase}${cleanRoute}`;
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

  const bases = [];
  if (PRIMARY_API && PRIMARY_API !== "YANDEX_URL_PLACEHOLDER") {
    bases.push(PRIMARY_API);
  }
  if (FALLBACK_API && !bases.includes(FALLBACK_API)) {
    bases.push(FALLBACK_API);
  }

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
      // Fail over from Yandex proxy to direct Supabase if proxy returns transient 502/503/504
      if ((res.status === 502 || res.status === 503 || res.status === 504) && i + 1 < bases.length) {
        lastNetErr = new Error(data.error || `Прокси вернул ${res.status}`);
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

function detectPowerMode(cfg) {
  const tx = (cfg.wifi_tx_power || "MID").toUpperCase();
  const ms = cfg.wifi_modem_sleep !== false;
  const cs = cfg.camera_suspend !== false;
  if (tx === "HIGH" && !ms) return { key: "range", badge: "Дальность 10м+", cls: "pill-warn" };
  if (tx === "LOW" && ms && cs && Number(cfg.viewfinder_fps ?? 10) <= 8) {
    return { key: "eco", badge: "Макс. батарея", cls: "pill-ok" };
  }
  return { key: "balanced", badge: "Баланс", cls: "pill-blue" };
}

function updateBrightnessLabel(devId, value) {
  const el = document.getElementById(`cfg-bright-val-${devId}`);
  if (el) el.textContent = `${value}%`;
}

function updatePowerBadgeFromForm(devId) {
  const cfg = {
    wifi_tx_power: document.getElementById(`cfg-tx-${devId}`)?.value || "MID",
    wifi_modem_sleep: Boolean(document.getElementById(`cfg-msleep-${devId}`)?.checked),
    viewfinder_fps: Number(document.getElementById(`cfg-fps-${devId}`)?.value || 10),
    camera_suspend: Boolean(document.getElementById(`cfg-csusp-${devId}`)?.checked)
  };
  const info = detectPowerMode(cfg);
  const badge = document.getElementById(`power-badge-${devId}`);
  if (badge) {
    badge.textContent = info.badge;
    badge.className = `pill ${info.cls}`;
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

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = String(val);
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setVal(`cfg-tx-${devId}`, p.wifi_tx_power);
  setChk(`cfg-msleep-${devId}`, p.wifi_modem_sleep);
  setVal(`cfg-fps-${devId}`, p.viewfinder_fps);
  setVal(`cfg-dim-${devId}`, p.auto_dim_sec);
  setChk(`cfg-csusp-${devId}`, p.camera_suspend);
  setVal(`cfg-sleep-${devId}`, p.sleep_timeout_sec);
  setVal(`cfg-bright-${devId}`, p.brightness);
  updateBrightnessLabel(devId, p.brightness);
  updatePowerBadgeFromForm(devId);
  showToast(`Режим «${p.label}» выбран — нажмите Сохранить`);
}

async function loadState() {
  if (!tg?.initData) {
    document.getElementById("authWarning").classList.remove("hidden");
    document.getElementById("userBadge").textContent = "Нет сессии TG";
    return;
  }

  try {
    state = await apiFetch("/api/me");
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
}

function renderDevices() {
  const container = document.getElementById("devicesList");
  if (!state.devices.length) {
    container.innerHTML = `<div class="card"><p class="muted" style="margin:0;text-align:center">У вас пока нет привязанных устройств.</p></div>`;
    return;
  }

  container.innerHTML = state.devices.map(dev => {
    const cfg = dev.config_json || {};
    const txPower = (cfg.wifi_tx_power || "MID").toUpperCase();
    const modemSleep = cfg.wifi_modem_sleep !== false;
    const autoDim = Number(cfg.auto_dim_sec ?? 20);
    const vfFps = Number(cfg.viewfinder_fps ?? 10);
    const camSuspend = cfg.camera_suspend !== false;
    const sleepSec = Number(cfg.sleep_timeout_sec ?? 180);
    const bright = Number(cfg.brightness ?? 100);
    const pwr = detectPowerMode({
      wifi_tx_power: txPower,
      wifi_modem_sleep: modemSleep,
      viewfinder_fps: vfFps,
      camera_suspend: camSuspend
    });

    const modelOptions = state.models.map(m =>
      `<option value="${escapeHtml(m.model_id)}" ${cfg.model_id === m.model_id ? "selected" : ""}>${escapeHtml(m.display_name)}</option>`
    ).join("");

    const fwOptions = state.firmwares.map(fw =>
      `<option value="${escapeHtml(fw.id)}" ${dev.target_fw_id === fw.id ? "selected" : ""}>${escapeHtml(fw.version)} — ${escapeHtml(fw.title)} (${fw.channel})</option>`
    ).join("");

    const otaStatus = dev.target_fw_id
      ? `<span class="pill pill-warn">Ждёт OTA</span>`
      : `<span class="pill pill-ok">v${escapeHtml(dev.current_fw_version || "1.0")}</span>`;

    const online = isRecentlyOnline(dev.last_seen_at);
    const prompts = getDevicePrompts(dev);
    devicePromptDrafts[dev.id] = prompts.map(p => ({ ...p }));
    const activeSlot = Math.min(3, Math.max(0, deviceActivePromptSlot[dev.id] ?? 0));
    deviceActivePromptSlot[dev.id] = activeSlot;

    return `
      <section class="card" id="dev-${dev.id}">
        <div class="card-header">
          <div>
            <h2>${escapeHtml(dev.name)}</h2>
            <div class="device-meta">
              <span class="status-dot ${online ? "online" : ""}"></span>
              <span>${escapeHtml(dev.mac_address)}</span>
              <span>·</span>
              <span>${formatDate(dev.last_seen_at)}</span>
            </div>
          </div>
          ${otaStatus}
        </div>

        <!-- НЕЙРОСЕТЬ И 4 ПРОМПТА -->
        <div class="subpanel">
          <div class="subpanel-head">
            <div class="subpanel-title">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
              <span>Нейросеть и промпты</span>
            </div>
            <span class="pill pill-blue">4 слота</span>
          </div>
          <div style="margin-bottom:10px">
            <label>Модель ИИ</label>
            <select id="cfg-model-${dev.id}">${modelOptions}</select>
          </div>
          <label>Быстрые промпты (переключение нижней кнопкой на фото)</label>
          <div class="prompt-slots">
            ${prompts.map((p, idx) => `
              <button type="button" id="pslot-btn-${dev.id}-${idx}" class="prompt-slot-btn ${idx === activeSlot ? "active" : ""}" onclick="selectPromptSlot('${dev.id}', ${idx})">${escapeHtml(p.name)}</button>
            `).join("")}
          </div>
          <div class="prompt-name-row">
            <span id="cfg-pslot-badge-${dev.id}" class="prompt-slot-badge">Слот ${activeSlot + 1} из 4</span>
            <input id="cfg-pname-${dev.id}" type="text" maxlength="7" placeholder="Имя (до 7 букв)" value="${escapeHtml(prompts[activeSlot].name)}" oninput="onPromptNameInput('${dev.id}')" />
          </div>
          <div class="presets">
            <button type="button" class="chip" onclick="applyPreset('${dev.id}', 'study')">Учёба</button>
            <button type="button" class="chip" onclick="applyPreset('${dev.id}', 'translate')">Перевод</button>
            <button type="button" class="chip" onclick="applyPreset('${dev.id}', 'brief')">Кратко</button>
            <button type="button" class="chip" onclick="applyPreset('${dev.id}', 'step')">Пошагово</button>
          </div>
          <textarea id="cfg-prompt-${dev.id}" oninput="onPromptTextInput('${dev.id}')">${escapeHtml(prompts[activeSlot].prompt)}</textarea>
        </div>

        <!-- ЭНЕРГОСБЕРЕЖЕНИЕ И ДАЛЬНОСТЬ -->
        <div class="subpanel subpanel-power">
          <div class="subpanel-head">
            <div class="subpanel-title">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="6" width="18" height="12" rx="2" ry="2"/><line x1="23" y1="13" x2="23" y2="11"/></svg>
              <span>Энергосбережение и связь</span>
            </div>
            <span id="power-badge-${dev.id}" class="pill ${pwr.cls}">${pwr.badge}</span>
          </div>

          <div class="power-presets">
            <button type="button" id="pwr-preset-${dev.id}-eco" class="chip chip-power ${pwr.key === "eco" ? "active" : ""}" onclick="applyPowerPreset('${dev.id}', 'eco')">
              <span>Эко</span>
              <small>макс. батарея</small>
            </button>
            <button type="button" id="pwr-preset-${dev.id}-balanced" class="chip chip-power ${pwr.key === "balanced" ? "active" : ""}" onclick="applyPowerPreset('${dev.id}', 'balanced')">
              <span>Баланс</span>
              <small>на каждый день</small>
            </button>
            <button type="button" id="pwr-preset-${dev.id}-range" class="chip chip-power ${pwr.key === "range" ? "active" : ""}" onclick="applyPowerPreset('${dev.id}', 'range')">
              <span>10м+ Wi-Fi</span>
              <small>дальний приём</small>
            </button>
          </div>

          <div class="grid-2">
            <div>
              <label>Мощность Wi-Fi</label>
              <select id="cfg-tx-${dev.id}" onchange="updatePowerBadgeFromForm('${dev.id}')">
                <option value="LOW" ${txPower === "LOW" ? "selected" : ""}>Эко — 15 dBm (до 4 м)</option>
                <option value="MID" ${txPower === "MID" ? "selected" : ""}>Баланс — 17 dBm (до 8 м)</option>
                <option value="HIGH" ${txPower === "HIGH" ? "selected" : ""}>Макс — 19.5 dBm (10м+)</option>
              </select>
            </div>
            <div>
              <label>Видоискатель (FPS)</label>
              <select id="cfg-fps-${dev.id}" onchange="updatePowerBadgeFromForm('${dev.id}')">
                <option value="6" ${vfFps === 6 ? "selected" : ""}>6 FPS (Эко)</option>
                <option value="10" ${vfFps === 10 ? "selected" : ""}>10 FPS (Баланс)</option>
                <option value="15" ${vfFps === 15 ? "selected" : ""}>15 FPS (Плавно)</option>
                <option value="20" ${vfFps === 20 ? "selected" : ""}>20 FPS (Макс)</option>
              </select>
            </div>
            <div>
              <label>Автозатемнение экрана</label>
              <select id="cfg-dim-${dev.id}">
                <option value="0" ${autoDim === 0 ? "selected" : ""}>Выкл (всегда ярко)</option>
                <option value="15" ${autoDim === 15 ? "selected" : ""}>Через 15 сек</option>
                <option value="20" ${autoDim === 20 ? "selected" : ""}>Через 20 сек</option>
                <option value="30" ${autoDim === 30 ? "selected" : ""}>Через 30 сек</option>
                <option value="60" ${autoDim === 60 ? "selected" : ""}>Через 60 сек</option>
              </select>
            </div>
            <div>
              <label>Автосон (Deep Sleep)</label>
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
                <strong>Сон Wi-Fi модема</strong>
                <span>Экономит ~80 мА; отключите на слабом сигнале 10м+</span>
              </div>
              <span class="switch">
                <input id="cfg-msleep-${dev.id}" type="checkbox" ${modemSleep ? "checked" : ""} onchange="updatePowerBadgeFromForm('${dev.id}')" />
                <span class="slider"></span>
              </span>
            </label>

            <label class="toggle-row" for="cfg-csusp-${dev.id}">
              <div class="toggle-info">
                <strong>Усыплять камеру в чате</strong>
                <span>Гасит сенсор при чтении (~100 мА экономии)</span>
              </div>
              <span class="switch">
                <input id="cfg-csusp-${dev.id}" type="checkbox" ${camSuspend ? "checked" : ""} onchange="updatePowerBadgeFromForm('${dev.id}')" />
                <span class="slider"></span>
              </span>
            </label>
          </div>
        </div>

        <!-- КАМЕРА И ЭКРАН -->
        <div class="subpanel">
          <div class="subpanel-head">
            <div class="subpanel-title">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <span>Камера и экран</span>
            </div>
          </div>

          <div class="grid-2" style="margin-bottom:9px">
            <div>
              <label>Название</label>
              <input id="cfg-name-${dev.id}" type="text" maxlength="32" value="${escapeHtml(dev.name)}" />
            </div>
            <div>
              <label>Сенсор камеры</label>
              <select id="cfg-sensor-${dev.id}">
                <option value="AUTO" ${(cfg.camera_sensor || "AUTO") === "AUTO" ? "selected" : ""}>Авто (по чипу)</option>
                <option value="OV3660" ${cfg.camera_sensor === "OV3660" ? "selected" : ""}>OV3660 (3 МП)</option>
                <option value="OV2640" ${cfg.camera_sensor === "OV2640" ? "selected" : ""}>OV2640 (2 МП)</option>
                <option value="OV5640" ${cfg.camera_sensor === "OV5640" ? "selected" : ""}>OV5640 (5 МП)</option>
              </select>
            </div>
            <div>
              <label>Качество фото</label>
              <select id="cfg-quality-${dev.id}">
                <option value="SXGA" ${cfg.photo_quality === "SXGA" ? "selected" : ""}>SXGA (1280×1024)</option>
                <option value="XGA" ${cfg.photo_quality === "XGA" ? "selected" : ""}>XGA (1024×768)</option>
                <option value="SVGA" ${cfg.photo_quality === "SVGA" ? "selected" : ""}>SVGA (800×600)</option>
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
                <option value="SMALL" ${(cfg.text_size || "MEDIUM").toUpperCase() === "SMALL" ? "selected" : ""}>Мелкий (5×8 — макс. текста)</option>
                <option value="MEDIUM" ${(cfg.text_size || "MEDIUM").toUpperCase() === "MEDIUM" ? "selected" : ""}>Средний (стандарт)</option>
                <option value="LARGE" ${(cfg.text_size || "MEDIUM").toUpperCase() === "LARGE" ? "selected" : ""}>Крупный (9×15)</option>
              </select>
            </div>
          </div>

          <div class="range-wrap">
            <div class="range-top">
              <label style="margin:0">Яркость</label>
              <span id="cfg-bright-val-${dev.id}" class="range-val">${bright}%</span>
            </div>
            <input id="cfg-bright-${dev.id}" type="range" min="10" max="100" step="10" value="${bright}" oninput="updateBrightnessLabel('${dev.id}', this.value)" />
          </div>
        </div>

        <!-- ЛОКАЛЬНЫЕ ЗАМЕТКИ (ДО 5 ШТ., ХРАНЯТСЯ НА УСТРОЙСТВЕ) -->
        ${(() => {
          const notes = Array.isArray(dev.notes_meta) ? dev.notes_meta : [];
          const notesRows = notes.length
            ? `<div class="notes-list">${notes.map(n => `
                <div class="note-row">
                  <div class="note-row-info">
                    <div class="note-row-title">${escapeHtml(n.title)}</div>
                    <div class="note-row-meta">
                      <span>${Number(n.chars || 0)} симв.</span>
                      <span class="pill ${n.status === "synced" ? "pill-ok" : "pill-warn"}" style="padding:1px 6px;font-size:10px">${n.status === "synced" ? "На камере" : "Ждёт синхр."}</span>
                    </div>
                  </div>
                  <button type="button" class="btn-mini-del" onclick="deleteDeviceNote('${dev.id}', '${escapeHtml(n.id)}')">Удалить</button>
                </div>
              `).join("")}</div>`
            : `<p class="muted" style="margin:0 0 9px;font-size:12px">Заметок пока нет. Текст передаётся в память камеры и сразу удаляется с сервера (остаются только заголовки).</p>`;

          const addForm = notes.length < 5 ? `
            <input id="note-title-${dev.id}" type="text" maxlength="48" placeholder="Заголовок заметки" style="margin-bottom:7px" />
            <textarea id="note-body-${dev.id}" maxlength="5000" rows="3" placeholder="Текст заметки до 5000 символов (поддерживается LaTeX $...$)..." oninput="updateNoteCounter('${dev.id}')"></textarea>
            <div id="note-cnt-${dev.id}" class="char-counter">0 / 5000 симв.</div>
            <button id="note-save-btn-${dev.id}" type="button" class="btn secondary full" onclick="saveDeviceNote('${dev.id}')">Записать заметку на камеру</button>
          ` : `<p class="muted" style="margin:0;font-size:12px">Заполнено 5/5 заметок. Удалите лишнюю, чтобы добавить новую.</p>`;

          return `
            <div class="subpanel">
              <div class="subpanel-head">
                <div class="subpanel-title">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                  <span>Заметки на камере</span>
                </div>
                <span class="pill pill-blue">${notes.length} / 5</span>
              </div>
              ${notesRows}
              ${addForm}
            </div>
          `;
        })()}

        <!-- ГАЛЕРЕЯ С ПРОСТОЙ КАМЕРЫ (ОТКЛЮЧЕНА ДО ЛУЧШИХ ВРЕМЁН) -->
        ${LOCAL_CAMERA_ENABLED ? (() => {
          const photos = Array.isArray(dev.gallery_meta) ? dev.gallery_meta : [];
          const grid = photos.length
            ? `<div class="gallery-grid">${photos.map(ph => `
                <div class="gallery-card">
                  ${ph.url ? `<img class="gallery-thumb" src="${escapeHtml(ph.url)}" alt="Фото" onclick="openExternalUrl('${escapeHtml(ph.url)}')" />` : `<div class="gallery-thumb"></div>`}
                  <div class="gallery-card-foot">
                    <div class="gallery-card-meta">
                      <span>${Math.max(1, Math.round((ph.size || 0) / 1024))} КБ</span>
                      <span>${ph.uploaded_at ? formatDate(ph.uploaded_at) : ""}</span>
                    </div>
                    <div class="gallery-card-actions">
                      ${ph.url ? `<button type="button" class="btn primary full" onclick="openExternalUrl('${escapeHtml(ph.url)}')">Сохранить</button>` : ""}
                      <button type="button" class="btn danger outline" onclick="deleteGalleryPhoto('${dev.id}', '${escapeHtml(ph.id)}')">✕</button>
                    </div>
                  </div>
                </div>
              `).join("")}</div>`
            : `<p class="muted" style="margin:0 0 9px;font-size:12px">Перенесённых снимков пока нет. Сделайте фото в приложении «Фотокамера» на устройстве (Средняя+Низ 2с) и нажмите «Отправить на телефон» или запросите выгрузку ниже.</p>`;

          return `
            <div class="subpanel">
              <div class="subpanel-head">
                <div class="subpanel-title">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  <span>Галерея камеры</span>
                </div>
                <span class="pill ${dev.gallery_pull_req ? "pill-warn" : "pill-off"}">${dev.gallery_pull_req ? "Ждёт выгрузку" : `${photos.length} / 5`}</span>
              </div>
              ${grid}
              <div class="row" style="margin-bottom:0">
                <button type="button" class="btn secondary full" onclick="requestGalleryPull('${dev.id}')">Запросить фото с камеры</button>
                <button type="button" class="btn secondary" onclick="loadState()">↻</button>
              </div>
            </div>
          `;
        })() : ""}

        <!-- OTA -->
        ${state.firmwares.length ? `
          <div class="subpanel">
            <div class="subpanel-head">
              <div class="subpanel-title">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                <span>Обновление прошивки (OTA)</span>
              </div>
            </div>
            <div class="row" style="margin-bottom:0">
              <select id="fw-select-${dev.id}">${fwOptions}</select>
              <button class="btn secondary" onclick="requestOta('${dev.id}')">Установить</button>
            </div>
          </div>
        ` : ""}

        <div class="actions-bar">
          <button class="btn primary full" onclick="saveDeviceConfig('${dev.id}')">Сохранить настройки</button>
          <button id="unbind-btn-${dev.id}" class="btn danger outline" onclick="unbindDevice('${dev.id}')">Отвязать</button>
        </div>
      </section>
    `;
  }).join("");
}

function applyPreset(devId, key) {
  haptic("light");
  const el = document.getElementById(`cfg-prompt-${devId}`);
  const nameEl = document.getElementById(`cfg-pname-${devId}`);
  const presetNames = { study: "Учёба", translate: "Перевод", brief: "Кратко", step: "Шаг" };
  if (el && PROMPT_PRESETS[key]) {
    el.value = PROMPT_PRESETS[key];
    onPromptTextInput(devId);
    if (nameEl && presetNames[key]) {
      nameEl.value = presetNames[key];
      onPromptNameInput(devId);
    }
    showToast(`Шаблон «${presetNames[key] || key}» подставлен в слот ${(deviceActivePromptSlot[devId] ?? 0) + 1}`);
  }
}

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
  const name = document.getElementById("claimNameInput").value.trim() || "Spora CAM";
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
    haptic("medium");
    showToast("Устройство успешно привязано!");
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
    haptic("medium");
    showToast("Устройство успешно привязано!");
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

async function saveDeviceConfig(devId) {
  haptic("medium");
  // Flush currently active prompt slot inputs into draft array
  onPromptNameInput(devId);
  onPromptTextInput(devId);
  const rawDrafts = devicePromptDrafts[devId] || DEFAULT_DEVICE_PROMPTS;
  const promptPresets = DEFAULT_DEVICE_PROMPTS.map((def, idx) => {
    const src = rawDrafts[idx] || def;
    const name = Array.from(String(src.name || "").trim()).slice(0, 7).join("").trim() || def.name;
    const prompt = String(src.prompt || "").trim() || def.prompt;
    return { name, prompt };
  });

  try {
    await apiFetch("/api/devices/config", {
      method: "POST",
      body: JSON.stringify({
        device_id: devId,
        name: document.getElementById(`cfg-name-${devId}`).value,
        config: {
          model_id: document.getElementById(`cfg-model-${devId}`).value,
          system_prompt: promptPresets[0].prompt,
          prompt_presets: promptPresets,
          camera_sensor: document.getElementById(`cfg-sensor-${devId}`).value,
          photo_quality: document.getElementById(`cfg-quality-${devId}`).value,
          brightness: Number(document.getElementById(`cfg-bright-${devId}`).value),
          text_size: document.getElementById(`cfg-tsize-${devId}`).value,
          sleep_timeout_sec: Number(document.getElementById(`cfg-sleep-${devId}`).value),
          screen_rotation: Number(document.getElementById(`cfg-srot-${devId}`).value),
          cam_rotation: Number(document.getElementById(`cfg-crot-${devId}`).value),
          wifi_tx_power: document.getElementById(`cfg-tx-${devId}`).value,
          wifi_modem_sleep: Boolean(document.getElementById(`cfg-msleep-${devId}`).checked),
          auto_dim_sec: Number(document.getElementById(`cfg-dim-${devId}`).value),
          viewfinder_fps: Number(document.getElementById(`cfg-fps-${devId}`).value),
          camera_suspend: Boolean(document.getElementById(`cfg-csusp-${devId}`).checked)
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
  if (ta && el) {
    el.textContent = `${ta.value.length} / 5000 симв.`;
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
    showToast("Заметка поставлена в очередь! Зажмите Низ (1.5с) на камере или «Обновить» в Заметках.");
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
    showToast("Заметка удалена (удалится с камеры при синхронизации)");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

async function requestGalleryPull(devId) {
  haptic("medium");
  try {
    await apiFetch("/api/devices/gallery/pull", {
      method: "POST",
      body: JSON.stringify({ device_id: devId })
    });
    showToast("Запрос отправлен! На камере зажмите Низ (1.5с) для выгрузки фото.");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteGalleryPhoto(devId, photoId) {
  haptic("light");
  try {
    await apiFetch("/api/devices/gallery/delete", {
      method: "POST",
      body: JSON.stringify({ device_id: devId, photo_id: photoId })
    });
    showToast("Фото удалено с сервера");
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
    showToast("Ключ проверен и зашифрован на сервере!");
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

// ============================================================================
// МАГАЗИН, ПРЕДЗАКАЗ И ЗАКАЗЫ
// ============================================================================
function formatRubUi(val) {
  return `${Math.round(Number(val) || 0).toLocaleString("ru-RU").replace(/,/g, " ")} ₽`;
}

function handlePaymentReturnQuery() {
  const params = new URLSearchParams(window.location.search);
  const payment = params.get("payment");
  const orderNum = params.get("order") || "";
  const banner = document.getElementById("paymentReturnBanner");
  if (!banner || !payment) return;

  if (payment === "success") {
    banner.className = "alert alert-ok";
    banner.innerHTML = `<div class="alert-body"><strong>Оплата принята${orderNum ? ` · #${escapeHtml(orderNum)}` : ""}</strong><span>Статус заказа обновится автоматически в течение минуты. Уведомление придёт в чат бота.</span></div>`;
  } else if (payment === "failed") {
    banner.className = "alert alert-error";
    banner.innerHTML = `<div class="alert-body"><strong>Оплата не завершена${orderNum ? ` · #${escapeHtml(orderNum)}` : ""}</strong><span>Вы можете повторить оплату из списка «Мои заказы» ниже или написать @G0LFT.</span></div>`;
  }
}

async function loadShopCatalog() {
  try {
    const data = await apiFetch("/api/shop/catalog");
    if (Array.isArray(data.products) && data.products.length) {
      shopState.products = data.products;
    }
    shopState.plategaEnabled = Boolean(data.platega_enabled);
    const pill = document.getElementById("gatewayStatusPill");
    if (pill) {
      pill.textContent = shopState.plategaEnabled ? "Онлайн-оплата" : "Предзаказ";
      pill.className = `pill ${shopState.plategaEnabled ? "pill-ok" : "pill-blue"}`;
    }
    renderCatalog();
  } catch {
    // Fallback catalog is already rendered
  }
}

function selectProduct(code) {
  haptic("light");
  shopState.selectedCode = code;
  renderCatalog();
}

function renderCatalog() {
  const container = document.getElementById("catalogList");
  if (!container) return;

  container.innerHTML = shopState.products
    .map(p => {
      const selected = p.code === shopState.selectedCode;
      return `
        <button type="button" class="product-card ${selected ? "selected" : ""}" onclick="selectProduct('${escapeHtml(p.code)}')">
          <div class="product-top">
            <div class="product-title">${escapeHtml(p.title)}</div>
            <div class="product-price">${formatRubUi(p.amount_rub)}</div>
          </div>
          <div class="product-badges">
            <span class="pill ${selected ? "pill-blue" : "pill-off"}">${escapeHtml(p.badge)}</span>
            <span class="pill pill-off">${escapeHtml(p.lead_time)}</span>
          </div>
          <div class="product-desc">${escapeHtml(p.description)}</div>
        </button>
      `;
    })
    .join("");

  updateOrderSummary();
}

function updateOrderSummary() {
  const product = shopState.products.find(p => p.code === shopState.selectedCode) || shopState.products[0];
  if (!product) return;

  const qty = Math.max(1, Math.min(5, Number(document.getElementById("ordQty")?.value || 1)));
  const amount = product.amount_rub * qty;
  const rem = (product.remainder_rub || 0) * qty;

  const titleEl = document.getElementById("ordSummaryTitle");
  const subEl = document.getElementById("ordSummarySub");
  const priceEl = document.getElementById("ordSummaryAmount");
  const btnEl = document.getElementById("submitOrderBtn");

  if (titleEl) titleEl.textContent = `${product.short_title}${qty > 1 ? ` × ${qty}` : ""}`;
  if (subEl) {
    subEl.textContent =
      rem > 0
        ? `Доплата после видео-проверки: ${formatRubUi(rem)} · всего ${formatRubUi(product.total_price_rub * qty)}`
        : product.note || `Срок: ${product.lead_time}`;
  }
  if (priceEl) priceEl.textContent = formatRubUi(amount);
  if (btnEl) {
    btnEl.textContent = shopState.plategaEnabled
      ? `Перейти к оплате — ${formatRubUi(amount)}`
      : `Оформить заказ — ${formatRubUi(amount)}`;
  }
}

function openExternalUrl(url) {
  if (!url) return;
  if (tg?.openLink) {
    tg.openLink(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
}

async function submitOrder(event) {
  event.preventDefault();
  if (!tg?.initData) {
    showToast("Откройте магазин внутри Telegram-бота @LeicaSPbot");
    openExternalUrl("https://t.me/LeicaSPbot?start=shop");
    return;
  }

  const name = document.getElementById("ordName").value.trim();
  const telegram = document.getElementById("ordTelegram").value.trim();
  const email = document.getElementById("ordEmail").value.trim();
  const quantity = Number(document.getElementById("ordQty").value || 1);
  const delivery = document.getElementById("ordDelivery").value;
  const paymentMethod = Number(document.getElementById("ordPayMethod").value || 2);
  const address = document.getElementById("ordAddress").value.trim();
  const wishes = document.getElementById("ordWishes").value.trim();
  const consent = document.getElementById("ordConsent").checked;

  if (name.length < 2) return showToast("Укажите ваше имя");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showToast("Укажите корректный Email для чека");
  if (!consent) return showToast("Примите Публичную оферту и Политику ПДн");

  const btn = document.getElementById("submitOrderBtn");
  btn.disabled = true;
  btn.textContent = "Оформляем заказ...";

  try {
    const res = await apiFetch("/api/orders/create", {
      method: "POST",
      body: JSON.stringify({
        product_code: shopState.selectedCode,
        quantity,
        customer_name: name,
        customer_telegram: telegram,
        customer_email: email,
        delivery_method: delivery,
        delivery_address: address,
        wishes,
        payment_method: paymentMethod,
        consent_accepted: true
      })
    });

    const order = res.order;
    haptic("medium");
    showToast(`Заказ #${order.order_number} создан!`);

    const box = document.getElementById("orderResultCard");
    if (box) {
      box.classList.remove("hidden");
      if (order.payment_url) {
        box.innerHTML = `
          <h3>Заказ #${escapeHtml(order.order_number)} создан</h3>
          <p>Нажмите кнопку ниже для перехода на защищённую страницу оплаты (${formatRubUi(order.amount_rub)}).</p>
          <button type="button" class="btn primary full" onclick="openExternalUrl('${escapeHtml(order.payment_url)}')">
            💳 Оплатить ${formatRubUi(order.amount_rub)}
          </button>
        `;
        openExternalUrl(order.payment_url);
      } else {
        box.innerHTML = `
          <h3>Заявка #${escapeHtml(order.order_number)} принята!</h3>
          <p>
            Позиция: <strong>${escapeHtml(order.product_title)}</strong> (${formatRubUi(order.amount_rub)}).<br/>
            Онлайн-шлюз находится на финальной активации банком — мы отправили детали заказа вам в чат бота.
            Для завершения оплаты напишите менеджеру <strong>@G0LFT</strong>.
          </p>
          <button type="button" class="btn primary full" onclick="openExternalUrl('https://t.me/G0LFT')">
            💬 Написать менеджеру @G0LFT
          </button>
        `;
      }
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    await loadOrders();
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
    updateOrderSummary();
  }
}

async function loadOrders() {
  const container = document.getElementById("ordersList");
  if (!container) return;
  if (!tg?.initData) return;

  try {
    const res = await apiFetch("/api/orders");
    shopState.orders = Array.isArray(res.orders) ? res.orders : [];
    shopState.ordersLoaded = true;
    renderOrders();
  } catch (err) {
    container.innerHTML = `<p class="muted" style="margin:0;text-align:center">${escapeHtml(err.message)}</p>`;
  }
}

function renderOrders() {
  const container = document.getElementById("ordersList");
  if (!container) return;

  if (!shopState.orders.length) {
    container.innerHTML = `<p class="muted" style="margin:0;text-align:center">У вас пока нет оформленных заказов.</p>`;
    return;
  }

  container.innerHTML = shopState.orders
    .map(o => {
      const ui = ORDER_STATUS_UI[o.status] || { label: o.status, cls: "pill-off" };
      const payBtn =
        o.payment_url && o.status === "awaiting_payment"
          ? `<button type="button" class="btn primary full" style="margin-top:8px" onclick="openExternalUrl('${escapeHtml(o.payment_url)}')">💳 Оплатить ${formatRubUi(o.amount_rub)}</button>`
          : "";
      return `
        <div class="order-item">
          <div class="order-item-head">
            <span class="order-item-num">#${escapeHtml(o.order_number)} · ${formatRubUi(o.amount_rub)}</span>
            <span class="pill ${ui.cls}">${escapeHtml(ui.label)}</span>
          </div>
          <div class="order-item-meta">
            <div>${escapeHtml(o.product_title)}${o.quantity > 1 ? ` ×${o.quantity}` : ""}</div>
            <div>Доставка: ${escapeHtml(o.delivery_method)}${o.delivery_address ? ` (${escapeHtml(o.delivery_address)})` : ""}</div>
            <div>Дата: ${formatDate(o.created_at)}</div>
          </div>
          ${payBtn}
        </div>
      `;
    })
    .join("");
}

loadState();
