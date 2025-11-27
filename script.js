const defaultState = {
  initialDelay: 1000,
  retries: 5,
  multiplier: 2,
  jitter: false,
  maxDelay: ""
};

const ids = {
  initialDelay: document.getElementById("initialDelay"),
  retries: document.getElementById("retries"),
  multiplier: document.getElementById("multiplier"),
  jitter: document.getElementById("jitter"),
  maxDelay: document.getElementById("maxDelay")
};

const metricEls = {
  total: document.getElementById("totalTimeValue"),
  average: document.getElementById("avgDelayValue"),
  median: document.getElementById("medianDelayValue"),
  max: document.getElementById("maxDelayValue")
};

const tableBody = document.getElementById("tableBody");
const copyBtn = document.getElementById("copyLink");
const toast = document.getElementById("toast");
let currentState = { ...defaultState };

function parseNumber(value, fallback) {
  const num = Number.parseFloat(value);
  return Number.isFinite(num) ? num : fallback;
}

function readStateFromQuery() {
  const params = new URLSearchParams(window.location.search);
  const maxDelayParam = params.get("maxDelay");
  const parsedMax = parseNumber(maxDelayParam, NaN);
  const maxDelay = maxDelayParam === null || maxDelayParam === "" || !Number.isFinite(parsedMax) ? "" : parsedMax;
  return {
    initialDelay: parseNumber(params.get("initialDelay"), defaultState.initialDelay),
    retries: parseInt(params.get("retries") ?? defaultState.retries, 10) || defaultState.retries,
    multiplier: parseNumber(params.get("multiplier"), defaultState.multiplier),
    jitter: params.get("jitter") === "true",
    maxDelay
  };
}

function applyStateToInputs(state) {
  ids.initialDelay.value = state.initialDelay;
  ids.retries.value = state.retries;
  ids.multiplier.value = state.multiplier;
  ids.jitter.checked = state.jitter;
  ids.maxDelay.value = state.maxDelay ?? "";
}

function getStateFromInputs() {
  return {
    initialDelay: Math.max(0, parseNumber(ids.initialDelay.value, defaultState.initialDelay)),
    retries: Math.max(0, parseInt(ids.retries.value, 10) || defaultState.retries),
    multiplier: Math.max(1, parseNumber(ids.multiplier.value, defaultState.multiplier)),
    jitter: ids.jitter.checked,
    maxDelay: ids.maxDelay.value === "" ? "" : Math.max(0, parseNumber(ids.maxDelay.value, 0))
  };
}

function seededRandom(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeSchedule(state) {
  const delays = [];
  const cumulative = [];
  const cap = state.maxDelay === "" ? Infinity : state.maxDelay;
  const seed = Math.floor(
    (state.initialDelay + 17) * (state.retries + 3) * 0.71 +
      state.multiplier * 991 +
      (state.maxDelay || 0) * 13 +
      (state.jitter ? 97 : 7)
  );
  const rand = seededRandom(seed);

  let total = 0;
  for (let i = 0; i < state.retries; i += 1) {
    const base = state.initialDelay * Math.pow(state.multiplier, i);
    const capped = Math.min(base, cap);
    let jittered = state.jitter ? capped * (0.5 + rand() * 0.5) : capped; // 50-100% of capped
    jittered = Math.max(0, Math.min(jittered, cap)); // keep within bounds
    const delay = jittered;
    delays.push(delay);
    total += delay;
    cumulative.push(total);
  }
  return { delays, cumulative };
}

function deriveMetrics(delays, cumulative) {
  const total = delays.reduce((acc, d) => acc + d, 0);
  const average = delays.length ? total / delays.length : 0;
  const sorted = [...delays].sort((a, b) => a - b);
  const median =
    sorted.length === 0
      ? 0
      : sorted.length % 2 === 1
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const max = delays.length ? Math.max(...delays) : 0;
  const maxCumulative = cumulative.length ? Math.max(...cumulative) : 0;
  return { total, average, median, max, maxCumulative };
}

function formatMs(ms) {
  if (!Number.isFinite(ms)) return "0 ms";
  if (ms >= 1000) {
    const seconds = ms / 1000;
    return `${seconds.toFixed(seconds >= 10 ? 1 : 2)} s`;
  }
  return `${Math.round(ms)} ms`;
}

function flash(el) {
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
}

function renderMetrics(metrics) {
  metricEls.total.textContent = formatMs(metrics.total);
  metricEls.average.textContent = formatMs(metrics.average);
  metricEls.median.textContent = formatMs(metrics.median);
  metricEls.max.textContent = formatMs(metrics.max);
  Object.values(metricEls).forEach(flash);
}

function renderTable(delays, cumulative, maxCumulative) {
  tableBody.innerHTML = "";
  if (!delays.length) {
    const empty = document.createElement("div");
    empty.className = "table-row";
    empty.innerHTML = `<span>—</span><span>No retries</span><span>—</span><span class="badge">Adjust parameters above</span>`;
    tableBody.appendChild(empty);
    return;
  }

  delays.forEach((delay, idx) => {
    const row = document.createElement("div");
    row.className = "table-row";

    const attempt = document.createElement("span");
    attempt.textContent = `#${idx + 1}`;

    const delayCell = document.createElement("span");
    delayCell.textContent = formatMs(delay);

    const cumulativeCell = document.createElement("span");
    cumulativeCell.textContent = formatMs(cumulative[idx]);

    const progressCell = document.createElement("span");
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    bar.appendChild(fill);
    progressCell.appendChild(bar);

    row.append(attempt, delayCell, cumulativeCell, progressCell);
    tableBody.appendChild(row);

    const percent = maxCumulative ? (cumulative[idx] / maxCumulative) * 100 : 0;
    requestAnimationFrame(() => {
      fill.style.width = `${percent}%`;
    });
  });
}

function syncUrl(state) {
  const params = new URLSearchParams();
  params.set("initialDelay", String(state.initialDelay));
  params.set("retries", String(state.retries));
  params.set("multiplier", String(state.multiplier));
  params.set("jitter", String(state.jitter));
  if (state.maxDelay !== "" && Number.isFinite(state.maxDelay)) {
    params.set("maxDelay", String(state.maxDelay));
  }
  const newUrl = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState({}, "", newUrl);
}

function recalc() {
  currentState = getStateFromInputs();
  syncUrl(currentState);
  const { delays, cumulative } = computeSchedule(currentState);
  const metrics = deriveMetrics(delays, cumulative);
  renderMetrics(metrics);
  renderTable(delays, cumulative, metrics.maxCumulative);
}

async function copyShareLink() {
  const url = window.location.href;
  const showToast = () => {
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 1400);
  };

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      showToast();
      return;
    } catch (err) {
      console.error("Clipboard API failed, falling back", err);
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = url;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    const ok = document.execCommand("copy");
    if (ok) showToast();
  } catch (err) {
    console.error("Legacy copy failed", err);
  } finally {
    document.body.removeChild(textarea);
  }
}

function setupListeners() {
  document.getElementById("configForm").addEventListener("input", recalc);
  copyBtn.addEventListener("click", copyShareLink);
}

function init() {
  const initial = readStateFromQuery();
  applyStateToInputs(initial);
  currentState = initial;
  recalc();
  setupListeners();
}

init();
