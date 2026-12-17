import { renderCapitalReport } from './report.js';
import { getPendingMonthBills } from './sched.js';

export const MACRO_GROUPS = { diario: { name: "Día a día", color: "#38bdf8" }, principal: { name: "Gastos Principales", color: "#f59e0b" }, secundario: { name: "Gastos Secundarios", color: "#a855f7" }, ingreso: { name: "Ingresos", color: "#00e676" } };
export const fmtS = n => { const v = Number(n || 0); return `${v < 0 ? "-" : ""}S/ ${Math.abs(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
export const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
export const fmtTime = ms => new Date(ms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
export const dayKey = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; };
export const prettyDayLabel = dk => {
  if (dk === dayKey(Date.now())) return "Hoy";
  if (dk === dayKey(Date.now() - 86400000)) return "Ayer";
  const [y, m, d] = dk.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
};

export function getPeriodRanges(tf, offset = 0) {
  const now = new Date();
  let start, end, prevStart, prevEnd, label, prevLabel, title;
  if (tf === "day") {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 0, 0, 0);
    start = d.getTime(); end = offset === 0 ? Date.now() : start + 86400000 - 1;
    prevStart = start - 86400000; prevEnd = start - 1; label = "hoy"; prevLabel = "ayer";
    title = offset === 0 ? "Hoy 📅" : offset === -1 ? "Ayer 📅" : `${d.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" })} 📅`;
  } else if (tf === "week") {
    const day = (now.getDay() + 6) % 7;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + offset * 7, 0, 0, 0).getTime();
    end = offset === 0 ? Date.now() : start + 7 * 86400000 - 1;
    prevStart = start - 7 * 86400000; prevEnd = start - 1; label = "la semana"; prevLabel = "la sem. ant.";
    title = offset === 0 ? "Esta Semana" : `Sem ${fmtDate(start).slice(0,5)} - ${fmtDate(start + 6*86400000).slice(0,5)}`;
  } else if (tf === "month") {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1, 0, 0, 0);
    start = d.getTime(); end = offset === 0 ? Date.now() : new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(d.getFullYear(), d.getMonth() - 1, 1, 0, 0, 0).getTime(); prevEnd = start - 1;
    label = "el mes"; prevLabel = "el mes ant.";
    title = d.toLocaleDateString("es-PE", { month: "short", year: "numeric" }).toUpperCase();
  } else if (tf === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3 + offset * 3, d = new Date(now.getFullYear(), q, 1, 0, 0, 0);
    start = d.getTime(); end = offset === 0 ? Date.now() : new Date(d.getFullYear(), d.getMonth() + 3, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(d.getFullYear(), d.getMonth() - 3, 1, 0, 0, 0).getTime(); prevEnd = start - 1;
    label = "el trimestre"; prevLabel = "el trim. ant."; title = `T${Math.floor(d.getMonth()/3)+1} ${d.getFullYear()}`;
  } else {
    const y = now.getFullYear() + offset;
    start = new Date(y, 0, 1, 0, 0, 0).getTime(); end = offset === 0 ? Date.now() : new Date(y + 1, 0, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(y - 1, 0, 1, 0, 0, 0).getTime(); prevEnd = start - 1;
    label = "el año"; prevLabel = "el año ant."; title = String(y);
  }
  return { start, end, prevStart, prevEnd, label, prevLabel, title };
}

export function getMonthCloseAndBalance(state) {
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
  let mStartBal = state.initialCapital, curBal = state.initialCapital;
  state.movements.forEach(m => {
    const d = m.type === "income" ? Number(m.amount) : -Number(m.amount);
    curBal += d;
    if (m.timestamp < mStart) mStartBal += d;
  });
  return { mStartBal, curBal };
}

const $ = id => document.getElementById(id);
let mainChart, mainSeries, trendChart, fsChart, mainPL = [], slLine = null;
let lastEqPts = [], lastMarkers = [], lastTrendSeries = [], currentHorizon = null;

const baseOpts = (w, h, timeVis = true) => ({
  width: w, height: h,
  layout: { attributionLogo: false, background: { color: "#131722" }, textColor: "#848e9c", fontSize: 11 },
  grid: { vertLines: { color: "rgba(42,46,57,0.45)" }, horzLines: { color: "rgba(42,46,57,0.45)" } },
  rightPriceScale: { borderColor: "#2a2e39", scaleMargins: { top: 0.14, bottom: 0.14 } },
  timeScale: { borderColor: "#2a2e39", timeVisible: timeVis, secondsVisible: false },
  crosshair: { mode: 1 },
  localization: { priceFormatter: p => `${p < 0 ? "-" : ""}S/ ${Math.abs(p).toFixed(0)}`, timeFormatter: t => typeof t === "string" ? t : `${fmtDate(t*1000)} ${fmtTime(t*1000)}` }
});

export function initCharts() {
  if (mainChart || typeof LightweightCharts === "undefined") return;
  mainChart = LightweightCharts.createChart($("tv-main-chart"), baseOpts($("tv-main-chart").clientWidth, 310, true));
  mainSeries = mainChart.addAreaSeries({
    lineColor: "#089981", topColor: "rgba(8,153,129,0.38)", bottomColor: "rgba(8,153,129,0.02)",
    lineWidth: 2, title: "Capital", lastValueVisible: true,
    autoscaleInfoProvider: orig => {
      const res = orig();
      if (res && currentHorizon !== null) {
        res.priceRange.minValue = Math.min(res.priceRange.minValue, currentHorizon - 50);
        res.priceRange.maxValue = Math.max(res.priceRange.maxValue, currentHorizon + 50);
      }
      return res;
    }
  });
  mainChart.subscribeCrosshairMove(p => { const v = p.time && p.seriesData ? p.seriesData.get(mainSeries) : null; $("crosshair-val").textContent = v ? fmtS(v.value) : "--"; });
  trendChart = LightweightCharts.createChart($("tv-trend-chart"), baseOpts($("tv-trend-chart").clientWidth, 190, false));
  $("btn-close-fs").onclick = () => { $("modal-fs-chart").classList.add("hidden"); if (fsChart) { fsChart.remove(); fsChart = null; } };
  window.addEventListener("resize", () => {
    if ($("tv-main-chart").clientWidth) mainChart.applyOptions({ width: $("tv-main-chart").clientWidth });
    if ($("tv-trend-chart").clientWidth) trendChart.applyOptions({ width: $("tv-trend-chart").clientWidth });
    if (fsChart && $("fs-chart-box").clientWidth) fsChart.applyOptions({ width: $("fs-chart-box").clientWidth, height: $("fs-chart-box").clientHeight });
  });
}

function applyPipGrid(chart, series, plArr, data, step) {
  plArr.forEach(pl => series.removePriceLine(pl)); plArr.length = 0;
  if (step === "auto" || !data.length) { chart.applyOptions({ grid: { horzLines: { visible: true, color: "rgba(42,46,57,0.45)" } } }); return; }
  let ef = Number(step), vals = data.map(d => d.value), min = Math.min(...vals), max = Math.max(...vals);
  if (currentHorizon !== null) { min = Math.min(min, currentHorizon); max = Math.max(max, currentHorizon); }
  if (min === max) { min -= ef; max += ef; }
  while ((max - min) / ef > 28) ef *= 2;
  chart.applyOptions({ grid: { horzLines: { visible: false } } });
  for (let v = Math.floor(min / ef) * ef; v <= Math.ceil(max / ef) * ef; v += ef) {
    plArr.push(series.createPriceLine({ price: v, color: "rgba(132,142,156,0.22)", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" }));
  }
}

export function renderChartsTab(state) {
  const { start, prevStart, prevEnd, label, prevLabel } = getPeriodRanges(state.timeframe, 0);
  const sorted = [...state.movements].sort((a, b) => a.timestamp - b.timestamp);
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();

  let startBal = state.initialCapital, curBal = state.initialCapital, mStartBal = state.initialCapital;
  let pInc = 0, pExp = 0, prevExp = 0, prevT = 0;
  const eqPts = [], periodExpMovs = [];
  let maxExpMov = null, maxIncMov = null, maxExpT = 0, maxIncT = 0;

  sorted.forEach(m => {
    const amt = Number(m.amount), delta = m.type === "income" ? amt : -amt;
    curBal += delta;
    if (m.timestamp < start) startBal += delta;
    if (m.timestamp < mStart) mStartBal += delta;

    if (m.timestamp >= start) {
      let t = Math.floor(m.timestamp / 1000); if (t <= prevT) t = prevT + 1; prevT = t;
      if (m.type === "income") { pInc += amt; if (!maxIncMov || amt > Number(maxIncMov.amount)) { maxIncMov = m; maxIncT = t; } }
      else { pExp += amt; periodExpMovs.push(m); if (!maxExpMov || amt > Number(maxExpMov.amount)) { maxExpMov = m; maxExpT = t; } }
      if (!eqPts.length) eqPts.push({ time: t - 1, value: startBal });
      eqPts.push({ time: t, value: Number(curBal.toFixed(2)) });
    } else if (m.timestamp >= prevStart && m.timestamp <= prevEnd && m.type === "expense") prevExp += amt;
  });

  if (!eqPts.length) { const t = Math.floor(Date.now() / 1000); eqPts.push({ time: t - 3600, value: startBal }, { time: t, value: curBal }); }
  lastEqPts = eqPts; lastMarkers = [];
  if (maxIncMov) lastMarkers.push({ time: maxIncT, position: "aboveBar", color: "#00e676", shape: "arrowUp", text: `+${fmtS(maxIncMov.amount)}` });
  if (maxExpMov) lastMarkers.push({ time: maxExpT, position: "belowBar", color: "#f23645", shape: "arrowDown", text: `-${fmtS(maxExpMov.amount)}` });
  lastMarkers.sort((a, b) => a.time - b.time);

  const net = pInc - pExp, capDiff = curBal - startBal, capPct = Math.abs(startBal) > 0 ? (capDiff / Math.abs(startBal)) * 100 : 0;
  $("kpi-balance").textContent = fmtS(curBal);
  $("kpi-balance").style.color = curBal < 0 ? "var(--red)" : "var(--text)";
  $("lbl-period-net").textContent = `Balance (${label})`;
  $("kpi-net").textContent = `${net >= 0 ? "+" : ""}${fmtS(net)}`; $("kpi-net").style.color = net >= 0 ? "var(--green-bright)" : "var(--red)";
  $("kpi-net-pct").textContent = `${capPct >= 0 ? "+" : ""}${capPct.toFixed(1)}% vs inicio`;
  $("kpi-inc").textContent = `+${fmtS(pInc)}`; $("kpi-exp").textContent = `-${fmtS(pExp)}`;

  if (Math.abs(capPct) < 1 && Math.abs(capDiff) < 20) $("kpi-growth-badge").innerHTML = `<span class="badge-flat">⚖️ Te mantienes</span>`;
  else if (capDiff >= 0) $("kpi-growth-badge").innerHTML = `<span class="badge-up">▲ Subiste +${capPct.toFixed(1)}%</span>`;
  else $("kpi-growth-badge").innerHTML = `<span class="badge-down">▼ Bajaste ${capPct.toFixed(1)}%</span>`;

  const pendBills = getPendingMonthBills(state), freeReal = curBal - pendBills;
  $("kpi-free-real").innerHTML = pendBills > 0 ? `Por pagar: ${fmtS(pendBills)} · Libre: <strong style="color:${freeReal>=0?"var(--cyan)":"var(--red)"};">${fmtS(freeReal)}</strong>` : `Cierre mes ant.: <strong style="color:var(--cyan);">${fmtS(mStartBal)}</strong>`;
  if (!prevExp) $("period-vs-prev").textContent = "Sin cierre ant.";
  else { const c = ((prevExp - pExp) / prevExp) * 100; $("period-vs-prev").textContent = c >= 0 ? `-${c.toFixed(0)}% gasto vs ant.` : `+${Math.abs(c).toFixed(0)}% gasto`; }

  // LÓGICA INTELIGENTE DE HORIZONTE STOP LOSS (POSITIVO Y NEGATIVO)
  const hasH = state.stopLossLimit !== null && state.stopLossLimit !== undefined && !isNaN(state.stopLossLimit);
  currentHorizon = hasH ? Number(state.stopLossLimit) : null;
  const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);
  const fill = $("sl-progress");

  if (!hasH) {
    $("sl-subtext").textContent = "Sin horizonte fijado (toca ⚙️ Fijar)";
    $("sl-daily-left").textContent = "";
    fill.style.width = "0%";
    $("main-chart-card").style.borderColor = "var(--border)";
  } else {
    const diff = curBal - currentHorizon;
    const isRecoveryGoal = currentHorizon > mStartBal;
    if (diff > 0) {
      const daily = diff / daysLeft;
      $("sl-subtext").innerHTML = `Horizonte: <strong style="color:#fff;">${fmtS(currentHorizon)}</strong> · Colchón: <strong style="color:var(--green-bright);">+${fmtS(diff)}</strong>`;
      $("sl-daily-left").innerHTML = `✅ Te permites gastar: <strong>${fmtS(diff)}</strong> (${fmtS(daily)}/día por ${daysLeft}d)`;
      const span = Math.max(1, mStartBal - currentHorizon);
      const pct = mStartBal > currentHorizon ? Math.min(100, Math.max(0, ((mStartBal - curBal) / span) * 100)) : 0;
      fill.style.width = `${pct}%`;
      fill.style.background = pct >= 80 ? "var(--amber)" : "var(--green)";
      $("main-chart-card").style.borderColor = "var(--border)";
    } else {
      const shortfall = Math.abs(diff), needDaily = shortfall / daysLeft;
      if (isRecoveryGoal) {
        const span = Math.max(1, currentHorizon - mStartBal);
        const recPct = Math.min(100, Math.max(0, ((curBal - mStartBal) / span) * 100));
        $("sl-subtext").innerHTML = `Meta horizonte: <strong style="color:#fff;">${fmtS(currentHorizon)}</strong> · Avance: ${recPct.toFixed(0)}%`;
        $("sl-daily-left").innerHTML = `<span style="color:var(--amber);">🎯 Faltan ingresos/aportes: <strong>+${fmtS(shortfall)}</strong> (${fmtS(needDaily)}/día en ${daysLeft}d)</span>`;
        fill.style.width = `${recPct}%`;
        fill.style.background = "var(--cyan)";
        $("main-chart-card").style.borderColor = "var(--border)";
      } else {
        $("sl-subtext").innerHTML = `Horizonte: <strong style="color:#fff;">${fmtS(currentHorizon)}</strong> · Pasado por ${fmtS(shortfall)}`;
        $("sl-daily-left").innerHTML = `<span style="color:var(--red);font-weight:700;">🚨 Tocaron/pasaron el límite. Recuperar ${fmtS(needDaily)}/día</span>`;
        fill.style.width = "100%"; fill.style.background = "var(--red)";
        $("main-chart-card").style.borderColor = "var(--red)";
      }
    }
  }

  if (mainSeries) {
    mainSeries.applyOptions({ lineColor: curBal >= startBal ? "#089981" : "#f23645", topColor: curBal >= startBal ? "rgba(8,153,129,0.35)" : "rgba(242,54,69,0.35)" });
    if (slLine) { mainSeries.removePriceLine(slLine); slLine = null; }
    if (currentHorizon !== null) {
      slLine = mainSeries.createPriceLine({ price: currentHorizon, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: `HORIZONTE ${fmtS(currentHorizon)}` });
    }
    mainSeries.setData(eqPts); mainSeries.setMarkers(lastMarkers);
    applyPipGrid(mainChart, mainSeries, mainPL, eqPts, state.pipStep); mainChart.timeScale().fitContent();
  }

  lastTrendSeries = [];
  if (trendChart && $("tv-trend-chart").clientWidth && typeof LightweightCharts !== "undefined") {
    $("tv-trend-chart").innerHTML = "";
    trendChart = LightweightCharts.createChart($("tv-trend-chart"), baseOpts($("tv-trend-chart").clientWidth, 190, false));
    const items = state.trendMode === "groups"
      ? ["diario", "principal", "secundario"].map(k => ({ id: k, name: MACRO_GROUPS[k].name, color: MACRO_GROUPS[k].color }))
      : state.categories.filter(c => c.type === "expense").map(c => ({ id: c.id, name: `${c.emoji} ${c.name}`, color: c.color }));
    const valid = new Set(items.map(i => i.id));
    if (![...state.activeTrendFilters].some(id => valid.has(id))) state.activeTrendFilters = new Set(items.slice(0, 4).map(i => i.id));
    const cw = $("trend-chips"); cw.innerHTML = "";
    items.forEach(item => {
      const act = state.activeTrendFilters.has(item.id), b = document.createElement("button");
      b.className = `chip ${act ? "active" : ""}`; b.style.color = act ? item.color : "";
      b.innerHTML = `<span class="dot" style="background:${item.color}"></span>${item.name}`;
      b.onclick = () => { act ? state.activeTrendFilters.delete(item.id) : state.activeTrendFilters.add(item.id); renderChartsTab(state); };
      cw.appendChild(b);
    });
    const days = [], cur = new Date(start), endMs = Date.now();
    while (cur.getTime() <= endMs) { days.push(dayKey(cur.getTime())); cur.setDate(cur.getDate() + 1); }
    if (!days.length) days.push(dayKey(endMs));
    items.filter(i => state.activeTrendFilters.has(i.id)).forEach(item => {
      const s = trendChart.addLineSeries({ color: item.color, lineWidth: 2, title: item.name, lastValueVisible: true, priceLineVisible: false });
      let run = 0, dt = {};
      periodExpMovs.forEach(m => {
        const c = state.categories.find(x => x.id === m.catId);
        if (state.trendMode === "groups" ? (c && c.group === item.id) : (m.catId === item.id)) dt[dayKey(m.timestamp)] = (dt[dayKey(m.timestamp)] || 0) + Number(m.amount);
      });
      const pts = days.map(d => { run += (dt[d] || 0); return { time: d, value: Number(run.toFixed(2)) }; });
      s.setData(pts); lastTrendSeries.push({ name: item.name, color: item.color, data: pts });
    });
    trendChart.timeScale().fitContent();
  }
  renderCapitalReport({ state, start, startBal, curBal, mStartBal, pInc, pExp, prevExp, label, prevLabel, periodExpMovs, horizon: currentHorizon });
}

export function openFullscreenChart(mode, state) {
  $("modal-fs-chart").classList.remove("hidden");
  $("fs-chart-title").textContent = mode === "main" ? "📈 Línea de Capital y Horizonte" : "📉 Tendencias por Categoría";
  const box = $("fs-chart-box"); box.innerHTML = "";
  requestAnimationFrame(() => {
    fsChart = LightweightCharts.createChart(box, baseOpts(box.clientWidth, box.clientHeight || 400, mode === "main"));
    if (mode === "main") {
      const s = fsChart.addAreaSeries({
        lineColor: "#089981", topColor: "rgba(8,153,129,0.35)", bottomColor: "rgba(8,153,129,0.02)", lineWidth: 2, title: "Capital", lastValueVisible: true,
        autoscaleInfoProvider: orig => { const r = orig(); if (r && currentHorizon !== null) { r.priceRange.minValue = Math.min(r.priceRange.minValue, currentHorizon - 50); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, currentHorizon + 50); } return r; }
      });
      if (currentHorizon !== null) s.createPriceLine({ price: currentHorizon, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: "HORIZONTE" });
      s.setData(lastEqPts); s.setMarkers(lastMarkers);
      applyPipGrid(fsChart, s, [], lastEqPts, state.pipStep);
    } else {
      lastTrendSeries.forEach(item => fsChart.addLineSeries({ color: item.color, lineWidth: 2, title: item.name, lastValueVisible: true }).setData(item.data));
    }
    fsChart.timeScale().fitContent();
  });
}
