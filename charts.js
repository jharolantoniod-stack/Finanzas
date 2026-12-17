import { renderCapitalReport } from './report.js';
import { getPendingMonthBills } from './sched.js';

export const MACRO_GROUPS = { diario: { name: "Día a día", color: "#38bdf8" }, principal: { name: "Gastos Principales", color: "#f59e0b" }, secundario: { name: "Gastos Secundarios", color: "#a855f7" }, ingreso: { name: "Ingresos", color: "#00e676" } };
const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const pad = n => String(n).padStart(2, "0");
export const fmtS = n => { const v = Number(n || 0); return `${v < 0 ? "-" : ""}S/ ${Math.abs(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
export const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
export const fmtTime = ms => new Date(ms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
export const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
export const prettyDayLabel = dk => {
  if (dk === dayKey(Date.now())) return "Hoy";
  if (dk === dayKey(Date.now() - 86400000)) return "Ayer";
  const [y, m, d] = dk.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
};

function parseChartTime(t) {
  if (typeof t === "number") return new Date(t * 1000);
  if (typeof t === "string") { const [y, m, d] = t.split("-").map(Number); return new Date(y, m - 1, d, 12, 0); }
  if (t && t.year) return new Date(t.year, t.month - 1, t.day, 12, 0);
  return new Date();
}

function formatAxisLabel(t, full) {
  const d = parseChartTime(t), dk = dayKey(d.getTime()), today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
  const ds = `${pad(d.getDate())}/${pad(d.getMonth()+1)}`;
  if (!full) return dk === today ? "Hoy" : dk === yest ? "Ayer" : ds;
  if (dk === today) return `Hoy ${ds}`;
  if (dk === yest) return `Ayer ${ds}`;
  return `${DOW[d.getDay()]} ${ds}`;
}

function formatCrosshairLabel(t) {
  const d = parseChartTime(t), dk = dayKey(d.getTime()), today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
  const tag = dk === today ? "Hoy · " : dk === yest ? "Ayer · " : "";
  const isFuture = d.getTime() > Date.now() + 60000;
  const fTxt = d.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
  return isFuture ? `${fTxt} (Proy.)` : `${tag}${fTxt} ${fmtTime(d.getTime())}`;
}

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
    label = "el mes"; prevLabel = "el mes ant."; title = d.toLocaleDateString("es-PE", { month: "short", year: "numeric" }).toUpperCase();
  } else if (tf === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3 + offset * 3, d = new Date(now.getFullYear(), q, 1, 0, 0, 0);
    start = d.getTime(); end = offset === 0 ? Date.now() : new Date(d.getFullYear(), d.getMonth() + 3, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(d.getFullYear(), d.getMonth() - 3, 1, 0, 0, 0).getTime(); prevEnd = start - 1;
    label = "el trimestre"; prevLabel = "el trim. ant."; title = `T${Math.floor(d.getMonth()/3)+1} ${d.getFullYear()}`;
  } else {
    const y = now.getFullYear() + offset;
    start = new Date(y, 0, 1, 0, 0, 0).getTime(); end = offset === 0 ? Date.now() : new Date(y + 1, 0, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(y - 1, 0, 1, 0, 0, 0).getTime(); prevEnd = start - 1; label = "el año"; prevLabel = "el año ant."; title = String(y);
  }
  return { start, end, prevStart, prevEnd, label, prevLabel, title };
}

export function getMonthCloseAndBalance(state) {
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
  let mStartBal = state.initialCapital, curBal = state.initialCapital;
  state.movements.forEach(m => {
    const d = m.type === "income" ? Number(m.amount) : -Number(m.amount);
    curBal += d; if (m.timestamp < mStart) mStartBal += d;
  });
  return { mStartBal, curBal };
}

export function computeMonthProjection(state, curBal, lastRealT) {
  const now = new Date(), todayStr = dayKey(Date.now());
  const endMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  const endStr = `${endMonth.getFullYear()}-${pad(endMonth.getMonth()+1)}-${pad(endMonth.getDate())}`;
  const events = [], autoItems = [];

  if (state.includeSchedInProj !== false) {
    (state.scheduled || []).filter(s => s.active !== false && Number(s.amount || 0) > 0 && s.dueDate <= endStr).forEach(s => {
      const dk = s.dueDate < todayStr ? todayStr : s.dueDate;
      events.push({ dk, delta: -Number(s.amount), label: s.title });
      autoItems.push(s);
    });
  }
  (state.simulated || []).forEach(s => {
    const raw = s.date || todayStr, dk = raw < todayStr ? todayStr : (raw > endStr ? endStr : raw);
    events.push({ dk, delta: s.type === "income" ? Number(s.amount) : -Number(s.amount), label: s.title });
  });

  const dailyDelta = {};
  events.forEach(ev => { dailyDelta[ev.dk] = (dailyDelta[ev.dk] || 0) + ev.delta; });

  let bal = curBal + (dailyDelta[todayStr] || 0), prevT = lastRealT || Math.floor(Date.now() / 1000);
  const projPts = [{ time: prevT, value: Number(curBal.toFixed(2)) }];
  if (dailyDelta[todayStr]) { prevT += 3600; projPts.push({ time: prevT, value: Number(bal.toFixed(2)) }); }

  const cur = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0);
  while (cur.getTime() <= endMonth.getTime()) {
    const dk = dayKey(cur.getTime());
    bal += (dailyDelta[dk] || 0);
    const t = Math.max(Math.floor(cur.getTime() / 1000), prevT + 1); prevT = t;
    projPts.push({ time: t, value: Number(bal.toFixed(2)) });
    cur.setDate(cur.getDate() + 1);
  }
  const autoTotal = autoItems.reduce((a, s) => a + Number(s.amount || 0), 0);
  const simNet = (state.simulated || []).reduce((a, s) => a + (s.type === "income" ? Number(s.amount) : -Number(s.amount)), 0);
  return { projPts, projectedEndBal: bal, autoItems, autoTotal, simNet };
}

const $ = id => document.getElementById(id);
let mainChart, mainSeries, projSeries, trendChart, fsChart, mainPL = [], slLine = null;
let lastEqPts = [], lastProjPts = [], lastMarkers = [], lastTrendSeries = [], currentHorizon = null, projBounds = null, lastStartMs = Date.now();

const baseOpts = (w, h, timeVis = true, fullAxis = false) => ({
  width: w, height: h,
  layout: { attributionLogo: false, background: { color: "#131722" }, textColor: "#848e9c", fontSize: 11 },
  grid: { vertLines: { color: "rgba(42,46,57,0.45)" }, horzLines: { color: "rgba(42,46,57,0.45)" } },
  rightPriceScale: { borderColor: "#2a2e39", scaleMargins: { top: 0.14, bottom: 0.14 } },
  timeScale: { borderColor: "#2a2e39", timeVisible: timeVis, secondsVisible: false, tickMarkFormatter: t => formatAxisLabel(t, fullAxis) },
  crosshair: { mode: 1 },
  localization: { priceFormatter: p => `${p < 0 ? "-" : ""}S/ ${Math.abs(p).toFixed(0)}`, timeFormatter: formatCrosshairLabel }
});

export function initCharts() {
  if (mainChart || typeof LightweightCharts === "undefined") return;
  mainChart = LightweightCharts.createChart($("tv-main-chart"), baseOpts($("tv-main-chart").clientWidth, 310, true, false));
  mainSeries = mainChart.addAreaSeries({
    lineColor: "#089981", topColor: "rgba(8,153,129,0.38)", bottomColor: "rgba(8,153,129,0.02)", lineWidth: 2, title: "Capital", lastValueVisible: true,
    autoscaleInfoProvider: orig => {
      const res = orig();
      if (res) {
        if (currentHorizon !== null) { res.priceRange.minValue = Math.min(res.priceRange.minValue, currentHorizon - 50); res.priceRange.maxValue = Math.max(res.priceRange.maxValue, currentHorizon + 50); }
        if (projBounds) { res.priceRange.minValue = Math.min(res.priceRange.minValue, projBounds.min - 40); res.priceRange.maxValue = Math.max(res.priceRange.maxValue, projBounds.max + 40); }
      }
      return res;
    }
  });
  projSeries = mainChart.addLineSeries({ color: "#f59e0b", lineWidth: 2, lineStyle: 2, title: "Proyección", lastValueVisible: true, priceLineVisible: false });
  mainChart.subscribeCrosshairMove(p => {
    const v = p.time && p.seriesData ? (p.seriesData.get(mainSeries) || p.seriesData.get(projSeries)) : null;
    $("crosshair-date").textContent = p.time ? formatCrosshairLabel(p.time) : "Desliza para ver día";
    $("crosshair-val").textContent = v ? fmtS(v.value) : "--";
  });
  trendChart = LightweightCharts.createChart($("tv-trend-chart"), baseOpts($("tv-trend-chart").clientWidth, 190, false, false));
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
  if (projBounds) { min = Math.min(min, projBounds.min); max = Math.max(max, projBounds.max); }
  if (min === max) { min -= ef; max += ef; }
  while ((max - min) / ef > 28) ef *= 2;
  chart.applyOptions({ grid: { horzLines: { visible: false } } });
  for (let v = Math.floor(min / ef) * ef; v <= Math.ceil(max / ef) * ef; v += ef) {
    plArr.push(series.createPriceLine({ price: v, color: "rgba(132,142,156,0.22)", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" }));
  }
}

export function applyZoom(chart, mode) {
  if (!chart) return;
  try {
    if (mode === "7d") chart.timeScale().setVisibleRange({ from: Math.floor((Date.now() - 7 * 86400000) / 1000), to: Math.floor((Date.now() + 3 * 86400000) / 1000) });
    else if (mode === "real") chart.timeScale().setVisibleRange({ from: Math.floor(lastStartMs / 1000), to: Math.floor(Date.now() / 1000) + 7200 });
    else chart.timeScale().fitContent();
  } catch { chart.timeScale().fitContent(); }
}

export function setChartZoom(mode) { applyZoom(mainChart, mode); }

export function renderChartsTab(state) {
  const { start, prevStart, prevEnd, label, prevLabel } = getPeriodRanges(state.timeframe, 0);
  lastStartMs = start;
  const sorted = [...state.movements].sort((a, b) => a.timestamp - b.timestamp);
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
  let startBal = state.initialCapital, curBal = state.initialCapital, mStartBal = state.initialCapital, pInc = 0, pExp = 0, prevExp = 0;
  const periodExpMovs = [], periodIncMovs = [], movPts = [];
  let maxExpMov = null, maxIncMov = null;

  sorted.forEach(m => {
    const amt = Number(m.amount), delta = m.type === "income" ? amt : -amt;
    curBal += delta; if (m.timestamp < start) startBal += delta; if (m.timestamp < mStart) mStartBal += delta;
    if (m.timestamp >= start) {
      if (m.type === "income") { pInc += amt; periodIncMovs.push(m); if (!maxIncMov || amt > Number(maxIncMov.amount)) maxIncMov = m; }
      else { pExp += amt; periodExpMovs.push(m); if (!maxExpMov || amt > Number(maxExpMov.amount)) maxExpMov = m; }
      movPts.push({ ts: m.timestamp, val: Number(curBal.toFixed(2)), id: m.id });
    } else if (m.timestamp >= prevStart && m.timestamp <= prevEnd && m.type === "expense") prevExp += amt;
  });

  // Rellenar anclas diarias para que todos los días (Dom, Lun, Ayer, Hoy...) existan en el eje
  const allRaw = [{ ts: start, val: Number(startBal.toFixed(2)) }, ...movPts];
  const dayHasPt = new Set(allRaw.map(p => dayKey(p.ts)));
  let runBal = startBal, mIdx = 0;
  const curDay = new Date(start);
  while (curDay.getTime() <= Date.now()) {
    const dk = dayKey(curDay.getTime()), endDayMs = new Date(curDay.getFullYear(), curDay.getMonth(), curDay.getDate(), 12, 0, 0).getTime();
    while (mIdx < movPts.length && movPts[mIdx].ts <= endDayMs) { runBal = movPts[mIdx].val; mIdx++; }
    if (!dayHasPt.has(dk) && endDayMs <= Date.now()) allRaw.push({ ts: endDayMs, val: Number(runBal.toFixed(2)) });
    curDay.setDate(curDay.getDate() + 1);
  }
  allRaw.push({ ts: Date.now(), val: Number(curBal.toFixed(2)) });
  allRaw.sort((a, b) => a.ts - b.ts);

  let prevT = 0, maxExpT = 0, maxIncT = 0;
  const eqPts = allRaw.map(p => {
    let t = Math.floor(p.ts / 1000); if (t <= prevT) t = prevT + 1; prevT = t;
    if (maxIncMov && p.id === maxIncMov.id) maxIncT = t;
    if (maxExpMov && p.id === maxExpMov.id) maxExpT = t;
    return { time: t, value: p.val };
  });

  lastEqPts = eqPts; lastMarkers = [];
  if (maxIncMov && maxIncT) lastMarkers.push({ time: maxIncT, position: "aboveBar", color: "#00e676", shape: "arrowUp", text: `+${fmtS(maxIncMov.amount)}` });
  if (maxExpMov && maxExpT) lastMarkers.push({ time: maxExpT, position: "belowBar", color: "#f23645", shape: "arrowDown", text: `-${fmtS(maxExpMov.amount)}` });
  lastMarkers.sort((a, b) => a.time - b.time);

  const net = pInc - pExp, capDiff = curBal - startBal, capPct = Math.abs(startBal) > 0 ? (capDiff / Math.abs(startBal)) * 100 : 0;
  $("kpi-balance").textContent = fmtS(curBal); $("kpi-balance").style.color = curBal < 0 ? "var(--red)" : "var(--text)";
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

  const hasH = state.stopLossLimit !== null && state.stopLossLimit !== undefined && !isNaN(state.stopLossLimit);
  currentHorizon = hasH ? Number(state.stopLossLimit) : null;
  const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1), fill = $("sl-progress");

  if (!hasH) { $("sl-subtext").textContent = "Sin horizonte fijado (toca ⚙️ Fijar)"; $("sl-daily-left").textContent = ""; fill.style.width = "0%"; $("main-chart-card").style.borderColor = "var(--border)"; }
  else {
    const diff = curBal - currentHorizon, realMargin = freeReal - currentHorizon, isRec = currentHorizon > mStartBal;
    if (diff > 0) {
      $("sl-subtext").innerHTML = `Horizonte: <strong style="color:#fff;">${fmtS(currentHorizon)}</strong> · Colchón hoy: <strong style="color:var(--green-bright);">+${fmtS(diff)}</strong>`;
      if (pendBills > 0 && realMargin <= 0) {
        $("sl-daily-left").innerHTML = `<span style="color:var(--amber);">⚠️ Al descontar ${fmtS(pendBills)} de pagos prog. quedarían ${fmtS(Math.abs(realMargin))} debajo.</span>`;
      } else {
        const useM = pendBills > 0 ? realMargin : diff;
        $("sl-daily-left").innerHTML = `✅ Disponible${pendBills>0?" (sin pagos prog.)":""}: <strong>${fmtS(useM)}</strong> (${fmtS(useM / daysLeft)}/día)`;
      }
      const pct = mStartBal > currentHorizon ? Math.min(100, Math.max(0, ((mStartBal - curBal) / Math.max(1, mStartBal - currentHorizon)) * 100)) : 0;
      fill.style.width = `${pct}%`; fill.style.background = pct >= 80 ? "var(--amber)" : "var(--green)"; $("main-chart-card").style.borderColor = "var(--border)";
    } else {
      const sh = Math.abs(diff), nd = sh / daysLeft;
      if (isRec) {
        const rp = Math.min(100, Math.max(0, ((curBal - mStartBal) / Math.max(1, currentHorizon - mStartBal)) * 100));
        $("sl-subtext").innerHTML = `Meta horizonte: <strong style="color:#fff;">${fmtS(currentHorizon)}</strong> · Avance: ${rp.toFixed(0)}%`;
        $("sl-daily-left").innerHTML = `<span style="color:var(--amber);">🎯 Faltan ingresos: <strong>+${fmtS(sh)}</strong> (${fmtS(nd)}/día en ${daysLeft}d)</span>`;
        fill.style.width = `${rp}%`; fill.style.background = "var(--cyan)"; $("main-chart-card").style.borderColor = "var(--border)";
      } else {
        $("sl-subtext").innerHTML = `Horizonte: <strong style="color:#fff;">${fmtS(currentHorizon)}</strong> · Pasado por ${fmtS(sh)}`;
        $("sl-daily-left").innerHTML = `<span style="color:var(--red);font-weight:700;">🚨 Tocaron/pasaron límite. Recuperar ${fmtS(nd)}/día</span>`;
        fill.style.width = "100%"; fill.style.background = "var(--red)"; $("main-chart-card").style.borderColor = "var(--red)";
      }
    }
  }

  $("btn-toggle-proj").classList.toggle("active", state.showProjection);
  const projData = computeMonthProjection(state, curBal, eqPts[eqPts.length - 1].time);
  const { projPts, projectedEndBal, autoItems } = projData;
  const hasAnyProj = autoItems.length > 0 || (state.simulated || []).length > 0;

  if (state.showProjection && hasAnyProj) {
    lastProjPts = projPts;
    const pVals = projPts.map(p => p.value); projBounds = { min: Math.min(...pVals), max: Math.max(...pVals) };
    const slMsg = currentHorizon !== null ? (projectedEndBal >= currentHorizon ? `<span style="color:var(--green-bright);">+${fmtS(projectedEndBal - currentHorizon)} vs SL</span>` : `<span style="color:var(--red);">${fmtS(projectedEndBal - currentHorizon)} bajo SL</span>`) : "";
    $("proj-summary").innerHTML = `<span>🔮 Cierre fin de mes: <strong class="tabular" style="color:#fff;">${fmtS(projectedEndBal)}</strong></span><span>${slMsg}</span>`;
    $("proj-summary").classList.remove("hidden");
  } else { lastProjPts = []; projBounds = null; $("proj-summary").classList.add("hidden"); }

  if (mainSeries) {
    mainSeries.applyOptions({ lineColor: curBal >= startBal ? "#089981" : "#f23645", topColor: curBal >= startBal ? "rgba(8,153,129,0.35)" : "rgba(242,54,69,0.35)" });
    if (slLine) { mainSeries.removePriceLine(slLine); slLine = null; }
    if (currentHorizon !== null) slLine = mainSeries.createPriceLine({ price: currentHorizon, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: `HORIZONTE ${fmtS(currentHorizon)}` });
    mainSeries.setData(eqPts); mainSeries.setMarkers(lastMarkers);
    if (projSeries) projSeries.setData(lastProjPts);
    applyPipGrid(mainChart, mainSeries, mainPL, eqPts, state.pipStep);
    applyZoom(mainChart, state.zoomMode || "all");
  }

  lastTrendSeries = [];
  if (trendChart && $("tv-trend-chart").clientWidth && typeof LightweightCharts !== "undefined") {
    $("tv-trend-chart").innerHTML = "";
    trendChart = LightweightCharts.createChart($("tv-trend-chart"), baseOpts($("tv-trend-chart").clientWidth, 190, false, false));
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
    const days = [], cur = new Date(start);
    while (cur.getTime() <= Date.now()) { days.push(dayKey(cur.getTime())); cur.setDate(cur.getDate() + 1); }
    if (!days.length) days.push(dayKey(Date.now()));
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
  renderCapitalReport({ state, start, startBal, curBal, mStartBal, pInc, pExp, prevExp, label, prevLabel, periodExpMovs, periodIncMovs, horizon: currentHorizon, projData, pendBills });
}

export function openFullscreenChart(mode, state) {
  $("modal-fs-chart").classList.remove("hidden");
  $("fs-chart-title").textContent = mode === "main" ? "📈 Capital y Proyección" : "📉 Tendencias";
  $("fs-date-lbl").textContent = "Desliza sobre la línea"; $("fs-val-lbl").textContent = "--";
  const box = $("fs-chart-box"); box.innerHTML = "";
  requestAnimationFrame(() => {
    fsChart = LightweightCharts.createChart(box, baseOpts(box.clientWidth, box.clientHeight || 400, mode === "main", true));
    let mainS = null, projS = null;
    if (mode === "main") {
      mainS = fsChart.addAreaSeries({
        lineColor: "#089981", topColor: "rgba(8,153,129,0.35)", bottomColor: "rgba(8,153,129,0.02)", lineWidth: 2, title: "Capital", lastValueVisible: true,
        autoscaleInfoProvider: orig => {
          const r = orig();
          if (r) {
            if (currentHorizon !== null) { r.priceRange.minValue = Math.min(r.priceRange.minValue, currentHorizon - 50); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, currentHorizon + 50); }
            if (projBounds) { r.priceRange.minValue = Math.min(r.priceRange.minValue, projBounds.min - 40); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, projBounds.max + 40); }
          }
          return r;
        }
      });
      if (currentHorizon !== null) mainS.createPriceLine({ price: currentHorizon, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: "HORIZONTE" });
      mainS.setData(lastEqPts); mainS.setMarkers(lastMarkers);
      if (lastProjPts.length) { projS = fsChart.addLineSeries({ color: "#f59e0b", lineWidth: 2, lineStyle: 2, title: "Proyección", lastValueVisible: true }); projS.setData(lastProjPts); }
      applyPipGrid(fsChart, mainS, [], lastEqPts, state.pipStep);
      fsChart.subscribeCrosshairMove(p => {
        const v = p.time && p.seriesData ? (p.seriesData.get(mainS) || (projS && p.seriesData.get(projS))) : null;
        $("fs-date-lbl").textContent = p.time ? formatCrosshairLabel(p.time) : "Desliza sobre la línea";
        $("fs-val-lbl").textContent = v ? fmtS(v.value) : "--";
      });
      applyZoom(fsChart, state.zoomMode || "all");
    } else {
      lastTrendSeries.forEach(item => fsChart.addLineSeries({ color: item.color, lineWidth: 2, title: item.name, lastValueVisible: true }).setData(item.data));
      fsChart.timeScale().fitContent();
    }
    document.querySelectorAll("[data-fsz]").forEach(b => {
      b.classList.toggle("active", b.dataset.fsz === (state.zoomMode || "all"));
      b.onclick = () => {
        document.querySelectorAll("[data-fsz]").forEach(x => x.classList.toggle("active", x.dataset.fsz === b.dataset.fsz));
        applyZoom(fsChart, b.dataset.fsz);
      };
    });
  });
}
