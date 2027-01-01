import { renderCapitalReport } from './report.js';
import { getPendingMonthBills } from './sched.js';
import { fmtS, dayKey, fmtTime, toDayKeyFromChart, formatCrosshairLabel, getThemeChartColors, baseOpts, applyChartRange, applyPipGrid } from './fullscreen.js';

export { fmtS, dayKey, fmtTime };
export const MACRO_GROUPS = { diario: { name: "Día a día", color: "#38bdf8" }, principal: { name: "Gastos Principales", color: "#f59e0b" }, secundario: { name: "Gastos Secundarios", color: "#a855f7" }, ingreso: { name: "Ingresos", color: "#00e676" } };
const pad = n => String(n).padStart(2, "0");
export const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
export const prettyDayLabel = dk => {
  if (dk === dayKey(Date.now())) return "Hoy";
  if (dk === dayKey(Date.now() - 86400000)) return "Ayer";
  const [y, m, d] = dk.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
};

const CAP_COLORS = {
  up:   { lineColor: "#10B981", topColor: "rgba(16, 185, 129, 0.24)", bottomColor: "rgba(16, 185, 129, 0.01)" },
  down: { lineColor: "#F23645", topColor: "rgba(242, 54, 69, 0.22)",  bottomColor: "rgba(242, 54, 69, 0.01)" },
  flat: { lineColor: "#8B5CF6", topColor: "rgba(139, 92, 246, 0.16)", bottomColor: "rgba(139, 92, 246, 0.01)" }
};

function colorizeCapitalPoints(pts) {
  if (!pts.length) return pts;
  let lastStyle = CAP_COLORS.flat;
  return pts.map((p, i) => {
    if (i < pts.length - 1) {
      const diff = pts[i + 1].value - p.value;
      lastStyle = diff > 0.005 ? CAP_COLORS.up : diff < -0.005 ? CAP_COLORS.down : CAP_COLORS.flat;
    }
    return { ...p, ...lastStyle };
  });
}

class MonthBreaksPrimitive {
  constructor(chart) {
    this._chart = chart;
    this._times = [];
    this._reqUpdate = null;
    this._paneViews = [{
      zOrder: () => "bottom",
      update: () => {},
      renderer: () => ({
        draw: target => {
          if (!this._times.length) return;
          target.useBitmapCoordinateSpace(scope => {
            const ctx = scope.context;
            const ts = this._chart.timeScale();
            const h = scope.bitmapSize.height;
            const pr = scope.horizontalPixelRatio;
            ctx.save();
            ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
            ctx.lineWidth = Math.max(1, Math.round(1.5 * pr));
            ctx.setLineDash([4 * pr, 4 * pr]);
            for (const t of this._times) {
              const x = ts.timeToCoordinate(t);
              if (x === null) continue;
              const xp = Math.round(x * pr);
              ctx.beginPath();
              ctx.moveTo(xp, 0);
              ctx.lineTo(xp, h);
              ctx.stroke();
            }
            ctx.restore();
          });
        }
      })
    }];
  }
  attached(param) { this._reqUpdate = param.requestUpdate; }
  detached() { this._reqUpdate = null; }
  setTimes(times) { this._times = times || []; this._reqUpdate?.(); }
  paneViews() { return this._paneViews; }
}

function getMonthBoundaryTimes(pts, hourly) {
  const seen = new Set(), out = [];
  pts.forEach(p => {
    const dk = hourly ? dayKey(p.time * 1000) : String(p.time);
    const ym = dk.slice(0, 7);
    if (!seen.has(ym)) { seen.add(ym); out.push(p.time); }
  });
  return out;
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
  } else if (tf === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3 + offset * 3, d = new Date(now.getFullYear(), q, 1, 0, 0, 0);
    start = d.getTime(); end = offset === 0 ? Date.now() : new Date(d.getFullYear(), d.getMonth() + 3, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(d.getFullYear(), d.getMonth() - 3, 1, 0, 0, 0).getTime(); prevEnd = start - 1;
    label = "el trimestre"; prevLabel = "el trim. ant."; title = `T${Math.floor(d.getMonth()/3)+1} ${d.getFullYear()}`;
  } else if (tf === "year") {
    const y = now.getFullYear() + offset;
    start = new Date(y, 0, 1, 0, 0, 0).getTime(); end = offset === 0 ? Date.now() : new Date(y + 1, 0, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(y - 1, 0, 1, 0, 0, 0).getTime(); prevEnd = start - 1; label = "el año"; prevLabel = "el año ant."; title = String(y);
  } else {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1, 0, 0, 0);
    start = d.getTime(); end = offset === 0 ? Date.now() : new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0).getTime() - 1;
    prevStart = new Date(d.getFullYear(), d.getMonth() - 1, 1, 0, 0, 0).getTime(); prevEnd = start - 1;
    label = "el mes"; prevLabel = "el mes ant."; title = d.toLocaleDateString("es-PE", { month: "short", year: "numeric" }).toUpperCase();
  }
  return { start, end, prevStart, prevEnd, label, prevLabel, title };
}

export function getMonthCloseAndBalance(state) {
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
  let mStartBal = state.initialCapital, curBal = state.initialCapital;
  state.movements.forEach(m => { const d = m.type === "income" ? Number(m.amount) : -Number(m.amount); curBal += d; if (m.timestamp < mStart) mStartBal += d; });
  return { mStartBal, curBal };
}

function advanceSafeDate(dateStr, freq, origDay) {
  const [y, m] = dateStr.split("-").map(Number);
  const ty = freq === "yearly" ? y + 1 : (m === 12 ? y + 1 : y), tm = freq === "yearly" ? m : (m === 12 ? 1 : m + 1);
  return `${ty}-${pad(tm)}-${pad(Math.min(origDay, new Date(ty, tm, 0).getDate()))}`;
}

export function computeMonthProjection(state, curBal) {
  const now = new Date(), todayStr = dayKey(Date.now()), endMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const monthEndStr = `${endMonth.getFullYear()}-${pad(endMonth.getMonth()+1)}-${pad(endMonth.getDate())}`;
  const simDates = (state.simulated || []).map(s => s.date || todayStr).filter(d => d <= "2030-12-31");
  const maxSimDate = simDates.length ? simDates.sort().slice(-1)[0] : monthEndStr;
  const projEndStr = maxSimDate > monthEndStr ? maxSimDate : monthEndStr;

  const allEvents = [];
  if (state.includeSchedInProj !== false) {
    (state.scheduled || []).filter(s => s.active !== false && !s.isCardBill && Number(s.amount || 0) > 0 && s.dueDate).forEach(s => {
      const origDay = Number(s.dueDate.split("-")[2]), freq = s.freq || "monthly";
      const maxOcc = freq === "once" ? 1 : freq === "count" ? Math.max(1, Number(s.totalCount || 1) - Number(s.paidCount || 0)) : 24;
      let occDate = s.dueDate, count = 0;
      while (occDate <= projEndStr && count < maxOcc) {
        allEvents.push({ id: s.id, title: s.title, amount: Number(s.amount), type: "expense", date: occDate < todayStr ? todayStr : occDate, isAuto: true });
        count++; if (freq === "once") break; occDate = advanceSafeDate(occDate, freq, origDay);
      }
    });
  }
  (state.simulated || []).forEach(s => { const raw = s.date || todayStr; allEvents.push({ id: s.id, title: s.title, amount: Number(s.amount), type: s.type, date: raw < todayStr ? todayStr : raw, isAuto: false, userName: s.userName }); });
  allEvents.sort((a, b) => a.date.localeCompare(b.date) || (a.isAuto ? -1 : 1));

  const dailyDelta = {}, projLblMap = {};
  allEvents.forEach(ev => { const d = ev.type === "income" ? ev.amount : -ev.amount; dailyDelta[ev.date] = (dailyDelta[ev.date] || 0) + d; (projLblMap[ev.date] = projLblMap[ev.date] || []).push(`${ev.title} (${d>=0?"+":"-"}${fmtS(ev.amount)})`); });

  const [ey, em, ed] = projEndStr.split("-").map(Number), endProjMs = new Date(ey, em - 1, ed, 23, 59, 59).getTime();
  let bal = curBal + (dailyDelta[todayStr] || 0);
  const projPts = [{ time: todayStr, value: Number(bal.toFixed(2)) }];
  let monthEndBal = todayStr === monthEndStr ? bal : curBal;

  const cur = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0);
  while (cur.getTime() <= endProjMs) {
    const dk = dayKey(cur.getTime()); bal += (dailyDelta[dk] || 0);
    projPts.push({ time: dk, value: Number(bal.toFixed(2)) }); if (dk === monthEndStr) monthEndBal = bal; cur.setDate(cur.getDate() + 1);
  }
  const autoThisM = allEvents.filter(e => e.isAuto && e.date <= monthEndStr);
  return {
    projPts, monthEndBal, projectedEndBal: bal, projEndStr, monthEndStr, allEvents, autoItems: autoThisM,
    autoTotal: autoThisM.reduce((a, e) => a + e.amount, 0),
    simNet: allEvents.filter(e => !e.isAuto && e.date <= monthEndStr).reduce((a, e) => a + (e.type === "income" ? e.amount : -e.amount), 0),
    totalAutoAll: allEvents.filter(e => e.isAuto).reduce((a, e) => a + e.amount, 0),
    totalSimAll: allEvents.filter(e => !e.isAuto).reduce((a, e) => a + (e.type === "income" ? e.amount : -e.amount), 0),
    dailyDelta, projLblMap
  };
}

export function renderStopLoss3Cards(el, state, curBal, horizon, mStartBal) {
  if (!el) return;
  if (horizon === null || horizon === undefined || isNaN(horizon)) { el.innerHTML = ""; return; }
  const now = new Date(), daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);
  const pendBills = getPendingMonthBills(state), endM = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`;
  const simNetMonth = (state.simulated || []).filter(s => (s.date || endM) <= endM).reduce((a, s) => a + (s.type === "income" ? Number(s.amount) : -Number(s.amount)), 0);
  const items = [{ lbl: "🔮 Proy.+Prog.", val: curBal - pendBills + simNetMonth }, { lbl: "📅 Con Prog.", val: curBal - pendBills }, { lbl: "💵 Sin Prog.", val: curBal }];
  el.innerHTML = items.map(it => {
    const margin = it.val - horizon, daily = margin / daysLeft;
    let col = "var(--green-bright)", dayTxt = `${fmtS(daily)}/d`, subTxt = `+${fmtS(margin)} (${daysLeft}d)`;
    if (margin <= 0) {
      if (horizon > mStartBal) { col = "var(--amber)"; dayTxt = `Falta ${fmtS(Math.abs(daily))}/d`; subTxt = `Meta -${fmtS(Math.abs(margin))}`; }
      else { col = "var(--red)"; dayTxt = `-${fmtS(Math.abs(daily))}/d`; subTxt = `Pasado ${fmtS(Math.abs(margin))}`; }
    }
    return `<div class="sl-mini"><div class="sl-mini-lbl">${it.lbl}</div><div class="sl-mini-day tabular" style="color:${col};">${dayTxt}</div><div class="sl-mini-sub tabular">${subTxt}</div></div>`;
  }).join("");
}

const $ = id => document.getElementById(id);
const dailyInfoMap = {};
let mainChart, mainSeries, projSeries, maSeries, mainMonthPrim, trendChart, trendMonthPrim, fsChart, mainPL = [], slLine = null, onDayTapCb = null, lastHourly = false;
let lastEqPts = [], lastProjPts = [], lastMaPts = [], lastMarkers = [], lastProjMarkers = [], lastTrendSeries = [], currentHorizon = null, projBounds = null;
let lastMonthEndStr = "", lastProjEndStr = "", lastEarliestStr = "", lastStartMs = 0, lastMonthTimes = [], lastTrendMonthTimes = [];

export function applyThemeToCharts() {
  const c = getThemeChartColors();
  const patch = { layout: { background: { color: c.bg }, textColor: c.txt }, grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } }, rightPriceScale: { borderColor: c.border }, timeScale: { borderColor: c.border } };
  if (mainChart) mainChart.applyOptions(patch); if (trendChart) trendChart.applyOptions(patch); if (fsChart) fsChart.applyOptions(patch);
}

export function initCharts(onDayTap, hourly = false) {
  if (onDayTap) onDayTapCb = onDayTap;
  if (typeof LightweightCharts === "undefined") return;
  if (!mainChart) {
    lastHourly = hourly;
    mainChart = LightweightCharts.createChart($("tv-main-chart"), baseOpts($("tv-main-chart").clientWidth, $("tv-main-chart").clientHeight || 310, false, dailyInfoMap, hourly));
    mainSeries = mainChart.addAreaSeries({
      lineColor: CAP_COLORS.up.lineColor, topColor: CAP_COLORS.up.topColor, bottomColor: CAP_COLORS.up.bottomColor, lineWidth: 3, title: "Capital", lastValueVisible: true,
      autoscaleInfoProvider: orig => {
        const r = orig();
        if (r) {
          if (currentHorizon !== null) { r.priceRange.minValue = Math.min(r.priceRange.minValue, currentHorizon - 50); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, currentHorizon + 50); }
          if (projBounds) { r.priceRange.minValue = Math.min(r.priceRange.minValue, projBounds.min - 40); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, projBounds.max + 40); }
        }
        return r;
      }
    });
    mainMonthPrim = new MonthBreaksPrimitive(mainChart);
    mainSeries.attachPrimitive(mainMonthPrim);
    projSeries = mainChart.addLineSeries({ color: "#f59e0b", lineWidth: 2, lineStyle: 2, title: "Proyección", lastValueVisible: true, priceLineVisible: false });
    maSeries = mainChart.addLineSeries({ color: "rgba(168, 85, 247, 0.72)", lineWidth: 1.5, title: "MA", lastValueVisible: true, priceLineVisible: false });
    mainChart.subscribeCrosshairMove(p => {
      const v = p.time && p.seriesData ? (p.seriesData.get(mainSeries) || p.seriesData.get(projSeries)) : null;
      $("crosshair-date").textContent = p.time ? formatCrosshairLabel(p.time, dailyInfoMap, lastHourly) : "Desliza o toca un día";
      $("crosshair-val").textContent = v ? fmtS(v.value) : "--";
    });
    mainChart.subscribeClick(p => { if (p.time && onDayTapCb) onDayTapCb(toDayKeyFromChart(p.time)); });
  }
  if (!trendChart) {
    trendChart = LightweightCharts.createChart($("tv-trend-chart"), baseOpts($("tv-trend-chart").clientWidth, 190, false, dailyInfoMap, false));
    const closeFs = $("btn-close-fs"); if (closeFs) closeFs.onclick = () => { $("modal-fs-chart").classList.add("hidden"); if (fsChart) { fsChart.remove(); fsChart = null; } };
    window.addEventListener("resize", () => {
      if (mainChart && $("tv-main-chart").clientWidth) mainChart.applyOptions({ width: $("tv-main-chart").clientWidth, height: $("tv-main-chart").clientHeight || 310 });
      if (trendChart && $("tv-trend-chart").clientWidth) trendChart.applyOptions({ width: $("tv-trend-chart").clientWidth });
      if (fsChart && $("fs-chart-box") && $("fs-chart-box").clientWidth) fsChart.applyOptions({ width: $("fs-chart-box").clientWidth, height: $("fs-chart-box").clientHeight });
    });
  }
}

function setSafeDailyRange(chart, fromStr, toStr, earliestStr) {
  let f = fromStr;
  if (f >= toStr) {
    const [y, m, d] = toStr.split("-").map(Number);
    const back = dayKey(new Date(y, m - 1, d - 5, 12, 0).getTime());
    f = earliestStr && back < earliestStr ? earliestStr : back;
  }
  if (f < toStr) {
    try { chart.timeScale().setVisibleRange({ from: f, to: toStr }); return; } catch {}
  }
  chart.timeScale().fitContent();
}

function fitMainView(chart, tfMode, startMs, showProj, hourly, monthEndStr, earliestStr, projEndStr) {
  const todayStr = dayKey(Date.now());
  if (!hourly) {
    if (tfMode === "days") return setSafeDailyRange(chart, dayKey(Date.now() - 6 * 86400000), showProj ? dayKey(Date.now() + 3 * 86400000) : todayStr, earliestStr);
    if (tfMode === "auto" || tfMode === "month") return setSafeDailyRange(chart, dayKey(startMs), showProj ? monthEndStr : todayStr, earliestStr);
    if (tfMode === "week") return setSafeDailyRange(chart, dayKey(startMs), showProj ? dayKey(Math.max(Date.now(), startMs + 6 * 86400000)) : todayStr, earliestStr);
    if (tfMode === "quarter" || tfMode === "year") return setSafeDailyRange(chart, dayKey(startMs), showProj ? (projEndStr || monthEndStr) : todayStr, earliestStr);
  } else {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      if (tfMode === "days") { chart.timeScale().setVisibleRange({ from: nowSec - 2 * 86400, to: nowSec + (showProj ? 2 * 86400 : 3600) }); return; }
      const fromSec = Math.min(Math.floor(startMs / 1000), nowSec - 3 * 86400);
      let toSec = nowSec + 3600;
      if (showProj) {
        const [ey, em, ed] = (tfMode === "quarter" || tfMode === "year" ? (projEndStr || monthEndStr) : monthEndStr).split("-").map(Number);
        toSec = Math.max(toSec, Math.floor(new Date(ey, em - 1, ed, 12, 0).getTime() / 1000));
      }
      chart.timeScale().setVisibleRange({ from: fromSec, to: toSec }); return;
    } catch {}
  }
  applyChartRange(chart, tfMode, startMs, showProj, hourly);
}

function buildDailyMaMap(sorted, state, historyStartMs, projPts, showProjActive, maDays) {
  const N = Math.max(2, Number(maDays || 7)), preStartMs = historyStartMs - N * 86400000;
  let bal = state.initialCapital; const preDelta = {};
  sorted.forEach(m => {
    const d = m.type === "income" ? Number(m.amount) : -Number(m.amount);
    if (m.timestamp < preStartMs) bal += d;
    else if (m.timestamp <= Date.now()) { const dk = dayKey(m.timestamp); preDelta[dk] = (preDelta[dk] || 0) + d; }
  });
  const combined = [], cur = new Date(preStartMs), endT = new Date().setHours(23, 59, 59, 999);
  while (cur.getTime() <= endT) { const dk = dayKey(cur.getTime()); bal += (preDelta[dk] || 0); combined.push({ dk, val: bal }); cur.setDate(cur.getDate() + 1); }
  if (showProjActive && projPts.length > 1) projPts.slice(1).forEach(p => combined.push({ dk: p.time, val: p.value }));

  const maMap = {}, startDk = dayKey(historyStartMs), dailyPts = [];
  for (let i = 0; i < combined.length; i++) {
    const from = Math.max(0, i - N + 1); let sum = 0;
    for (let j = from; j <= i; j++) sum += combined[j].val;
    const avg = Number((sum / (i - from + 1)).toFixed(2));
    maMap[combined[i].dk] = avg;
    if (combined[i].dk >= startDk) dailyPts.push({ time: combined[i].dk, value: avg });
  }
  return { maMap, dailyPts };
}

export function renderChartsTab(state) {
  const hourly = Boolean(state.hourlyMode);
  $("btn-toggle-hourly")?.classList.toggle("active", hourly);
  const maBtn = $("btn-toggle-ma");
  if (maBtn) { maBtn.classList.toggle("active", Boolean(state.maEnabled)); maBtn.textContent = state.maEnabled ? `〰️ MA ${state.maDays||7}d` : "〰️ MA"; }
  if (mainChart && lastHourly !== hourly) { mainChart.remove(); mainChart = null; mainSeries = null; projSeries = null; maSeries = null; mainMonthPrim = null; slLine = null; mainPL = []; }
  initCharts(null, hourly);
  if (mainChart && $("tv-main-chart").clientWidth) mainChart.applyOptions({ width: $("tv-main-chart").clientWidth, height: $("tv-main-chart").clientHeight || 310 });

  const tf = state.chartTf === "auto" || state.chartTf === "days" ? "month" : state.chartTf;
  const { start, prevStart, prevEnd, label, prevLabel } = getPeriodRanges(tf, 0);
  lastStartMs = start;
  const sorted = [...state.movements].sort((a, b) => a.timestamp - b.timestamp);
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();

  const firstMovTs = sorted.length ? sorted[0].timestamp : start;
  const earliestRef = new Date(Math.min(firstMovTs, start));
  const historyStart = new Date(earliestRef.getFullYear(), earliestRef.getMonth(), 1, 0, 0, 0).getTime();
  lastEarliestStr = dayKey(historyStart);

  let histStartBal = state.initialCapital, startBal = state.initialCapital, curBal = state.initialCapital, mStartBal = state.initialCapital, pInc = 0, pExp = 0, prevExp = 0;
  const periodExpMovs = [], periodIncMovs = [], allExpMovs = [], dailyDeltaAll = {}, rawMovPts = [];
  const maxExpByM = {}, maxIncByM = {};
  for (const k in dailyInfoMap) delete dailyInfoMap[k];

  sorted.forEach(m => {
    const amt = Number(m.amount), delta = m.type === "income" ? amt : -amt;
    curBal += delta;
    if (m.timestamp < historyStart) histStartBal += delta;
    if (m.timestamp < start) startBal += delta;
    if (m.timestamp < mStart) mStartBal += delta;
    if (m.timestamp >= historyStart) {
      const dk = dayKey(m.timestamp), ym = dk.slice(0, 7);
      dailyDeltaAll[dk] = (dailyDeltaAll[dk] || 0) + delta;
      if (!dailyInfoMap[dk]) dailyInfoMap[dk] = { inc: 0, exp: 0, count: 0, projLabels: [] };
      dailyInfoMap[dk].count++;
      if (m.type === "income") {
        dailyInfoMap[dk].inc += amt;
        if (!maxIncByM[ym] || amt > Number(maxIncByM[ym].amount)) maxIncByM[ym] = m;
      } else {
        dailyInfoMap[dk].exp += amt;
        allExpMovs.push(m);
        if (!maxExpByM[ym] || amt > Number(maxExpByM[ym].amount)) maxExpByM[ym] = m;
      }
      rawMovPts.push({ ts: m.timestamp, val: Number(curBal.toFixed(2)), id: m.id });
    }
    if (m.timestamp >= start) {
      if (m.type === "income") { pInc += amt; periodIncMovs.push(m); }
      else { pExp += amt; periodExpMovs.push(m); }
    } else if (m.timestamp >= prevStart && m.timestamp <= prevEnd && m.type === "expense") prevExp += amt;
  });

  let eqPts = []; lastMarkers = [];
  if (hourly) {
    const pts = [{ ts: historyStart, val: Number(histStartBal.toFixed(2)), id: null }, ...rawMovPts, { ts: Date.now(), val: Number(curBal.toFixed(2)), id: null }];
    let curM = new Date(earliestRef.getFullYear(), earliestRef.getMonth() + 1, 1, 0, 0, 0);
    const nowMs = Date.now();
    while (curM.getTime() <= nowMs) {
      const ms = curM.getTime();
      if (!pts.some(p => Math.abs(p.ts - ms) < 1000)) {
        let balAtMs = histStartBal;
        for (const m of sorted) { if (m.timestamp >= historyStart && m.timestamp < ms) balAtMs += (m.type === "income" ? Number(m.amount) : -Number(m.amount)); else if (m.timestamp >= ms) break; }
        pts.push({ ts: ms, val: Number(balAtMs.toFixed(2)), id: null });
      }
      curM = new Date(curM.getFullYear(), curM.getMonth() + 1, 1, 0, 0, 0);
    }
    pts.sort((a, b) => a.ts - b.ts);
    const incIds = new Map(Object.values(maxIncByM).map(m => [m.id, m]));
    const expIds = new Map(Object.values(maxExpByM).map(m => [m.id, m]));
    let prevT = 0;
    eqPts = pts.map(p => {
      let t = Math.floor(p.ts / 1000); if (t <= prevT) t = prevT + 1; prevT = t;
      if (p.id && incIds.has(p.id)) lastMarkers.push({ time: t, position: "aboveBar", color: "#10B981", shape: "arrowUp", text: `+${fmtS(incIds.get(p.id).amount)}` });
      if (p.id && expIds.has(p.id)) lastMarkers.push({ time: t, position: "belowBar", color: "#F23645", shape: "arrowDown", text: `-${fmtS(expIds.get(p.id).amount)}` });
      return { time: t, value: p.val };
    });
    lastMarkers.sort((a, b) => a.time - b.time);
  } else {
    let run = histStartBal; const curD = new Date(historyStart), endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
    while (curD.getTime() <= endToday) { const dk = dayKey(curD.getTime()); run += (dailyDeltaAll[dk] || 0); eqPts.push({ time: dk, value: Number(run.toFixed(2)) }); curD.setDate(curD.getDate() + 1); }
    if (!eqPts.length) eqPts.push({ time: dayKey(Date.now()), value: Number(curBal.toFixed(2)) });
    Object.values(maxIncByM).forEach(m => lastMarkers.push({ time: dayKey(m.timestamp), position: "aboveBar", color: "#10B981", shape: "arrowUp", text: `+${fmtS(m.amount)}` }));
    Object.values(maxExpByM).forEach(m => lastMarkers.push({ time: dayKey(m.timestamp), position: "belowBar", color: "#F23645", shape: "arrowDown", text: `-${fmtS(m.amount)}` }));
    lastMarkers.sort((a, b) => a.time.localeCompare(b.time));
  }
  eqPts = colorizeCapitalPoints(eqPts);
  lastEqPts = eqPts;

  const net = pInc - pExp, capDiff = curBal - startBal, capPct = Math.abs(startBal) > 0 ? (capDiff / Math.abs(startBal)) * 100 : 0;
  $("kpi-balance").textContent = fmtS(curBal); $("kpi-balance").style.color = curBal < 0 ? "var(--red)" : "var(--text)";
  $("lbl-period-net").textContent = `Balance (${label})`; $("kpi-net").textContent = `${net >= 0 ? "+" : ""}${fmtS(net)}`; $("kpi-net").style.color = net >= 0 ? "var(--green-bright)" : "var(--red)";
  $("kpi-net-pct").textContent = `${capPct >= 0 ? "+" : ""}${capPct.toFixed(1)}% vs inicio`; $("kpi-inc").textContent = `+${fmtS(pInc)}`; $("kpi-exp").textContent = `-${fmtS(pExp)}`;
  if (Math.abs(capPct) < 1 && Math.abs(capDiff) < 20) $("kpi-growth-badge").innerHTML = `<span class="badge-flat">⚖️ Te mantienes</span>`;
  else if (capDiff >= 0) $("kpi-growth-badge").innerHTML = `<span class="badge-up">▲ Subiste +${capPct.toFixed(1)}%</span>`;
  else $("kpi-growth-badge").innerHTML = `<span class="badge-down">▼ Bajaste ${capPct.toFixed(1)}%</span>`;

  const pendBills = getPendingMonthBills(state), freeReal = curBal - pendBills;
  $("kpi-free-real").innerHTML = pendBills > 0 ? `Por pagar: ${fmtS(pendBills)} · Libre: <strong style="color:${freeReal>=0?"var(--cyan)":"var(--red)"};">${fmtS(freeReal)}</strong>` : `Cierre mes ant.: <strong style="color:var(--cyan);">${fmtS(mStartBal)}</strong>`;
  if (!prevExp) $("period-vs-prev").textContent = "Sin cierre ant."; else { const c = ((prevExp - pExp) / prevExp) * 100; $("period-vs-prev").textContent = c >= 0 ? `-${c.toFixed(0)}% gasto vs ant.` : `+${Math.abs(c).toFixed(0)}% gasto`; }

  const hasH = state.stopLossLimit !== null && state.stopLossLimit !== undefined && !isNaN(state.stopLossLimit);
  currentHorizon = hasH ? Number(state.stopLossLimit) : null;
  const fill = $("sl-progress");
  if (!hasH) { $("sl-subtext").textContent = "Sin límite fijado (toca ⚙️ Fijar)"; $("sl-daily-left").innerHTML = ""; fill.style.width = "0%"; $("main-chart-card").style.borderColor = "var(--border)"; }
  else {
    const diff = curBal - currentHorizon, isRec = currentHorizon > mStartBal;
    if (diff > 0) { $("sl-subtext").innerHTML = `Límite: <strong>${fmtS(currentHorizon)}</strong> · Colchón hoy: <strong style="color:var(--green-bright);">+${fmtS(diff)}</strong>`; const pct = mStartBal > currentHorizon ? Math.min(100, Math.max(0, ((mStartBal - curBal) / Math.max(1, mStartBal - currentHorizon)) * 100)) : 0; fill.style.width = `${pct}%`; fill.style.background = pct >= 80 ? "var(--amber)" : "var(--green)"; $("main-chart-card").style.borderColor = "var(--border)"; }
    else if (isRec) { const rp = Math.min(100, Math.max(0, ((curBal - mStartBal) / Math.max(1, currentHorizon - mStartBal)) * 100)); $("sl-subtext").innerHTML = `Meta límite: <strong>${fmtS(currentHorizon)}</strong> · Avance: ${rp.toFixed(0)}%`; fill.style.width = `${rp}%`; fill.style.background = "var(--cyan)"; $("main-chart-card").style.borderColor = "var(--border)"; }
    else { $("sl-subtext").innerHTML = `Límite: <strong>${fmtS(currentHorizon)}</strong> · Pasado por <strong style="color:var(--red);">${fmtS(Math.abs(diff))}</strong>`; fill.style.width = "100%"; fill.style.background = "var(--red)"; $("main-chart-card").style.borderColor = "var(--red)"; }
    renderStopLoss3Cards($("sl-daily-left"), state, curBal, currentHorizon, mStartBal);
  }

  $("btn-toggle-proj").classList.toggle("active", state.showProjection);
  const projData = computeMonthProjection(state, curBal);
  const { projPts, monthEndBal, projectedEndBal, projEndStr, monthEndStr, allEvents, dailyDelta: pDelta, projLblMap } = projData;
  lastMonthEndStr = monthEndStr; lastProjEndStr = projEndStr;
  Object.entries(projLblMap).forEach(([dk, lbls]) => { if (!dailyInfoMap[dk]) dailyInfoMap[dk] = { inc: 0, exp: 0, count: 0, projLabels: [] }; dailyInfoMap[dk].projLabels = lbls; });

  const showProjActive = state.showProjection && allEvents.length > 0;
  lastProjMarkers = [];
  if (showProjActive) {
    if (hourly) {
      let pt = eqPts[eqPts.length - 1].time;
      lastProjPts = projPts.map((p, idx) => {
        if (idx === 0) return { time: pt, value: p.value };
        const [y, m, d] = p.time.split("-").map(Number), t = Math.max(Math.floor(new Date(y, m - 1, d, 12, 0).getTime() / 1000), pt + 1); pt = t;
        const dd = pDelta[p.time];
        if (dd) lastProjMarkers.push({ time: t, position: dd >= 0 ? "aboveBar" : "belowBar", color: dd >= 0 ? "#10B981" : "#f59e0b", shape: dd >= 0 ? "arrowUp" : "arrowDown", text: `${dd>=0?"+":"-"}${fmtS(Math.abs(dd))}` });
        return { time: t, value: p.value };
      });
    } else {
      lastProjPts = projPts;
      Object.entries(pDelta).sort((a, b) => a[0].localeCompare(b[0])).forEach(([dk, dd]) => {
        if (dd) lastProjMarkers.push({ time: dk, position: dd >= 0 ? "aboveBar" : "belowBar", color: dd >= 0 ? "#10B981" : "#f59e0b", shape: dd >= 0 ? "arrowUp" : "arrowDown", text: `${dd>=0?"+":"-"}${fmtS(Math.abs(dd))}` });
      });
    }
    const pVals = lastProjPts.map(p => p.value); projBounds = { min: Math.min(...pVals), max: Math.max(...pVals) };
    const multiM = projEndStr > monthEndStr, slMsg = currentHorizon !== null ? (monthEndBal >= currentHorizon ? `<span style="color:var(--green-bright);">+${fmtS(monthEndBal - currentHorizon)} vs SL</span>` : `<span style="color:var(--red);">${fmtS(monthEndBal - currentHorizon)} bajo SL</span>`) : "";
    $("proj-summary").innerHTML = multiM ? `<span>🔮 Cierre mes: <strong class="tabular">${fmtS(monthEndBal)}</strong> · Al ${projEndStr.split("-").reverse().slice(0,2).join("/")}: <strong class="tabular" style="color:var(--amber);">${fmtS(projectedEndBal)}</strong></span><span>${slMsg}</span>` : `<span>🔮 Cierre fin de mes: <strong class="tabular">${fmtS(monthEndBal)}</strong></span><span>${slMsg}</span>`;
    $("proj-summary").classList.remove("hidden");
  } else { lastProjPts = []; projBounds = null; $("proj-summary").classList.add("hidden"); }

  lastMaPts = [];
  if (state.maEnabled) {
    const { maMap, dailyPts } = buildDailyMaMap(sorted, state, historyStart, projPts, showProjActive, state.maDays || 7);
    if (hourly) {
      const seen = new Set();
      [...eqPts, ...(lastProjPts.slice(1))].forEach(p => { if (seen.has(p.time)) return; seen.add(p.time); const dk = dayKey(p.time * 1000); if (maMap[dk] !== undefined) lastMaPts.push({ time: p.time, value: maMap[dk] }); });
    } else lastMaPts = dailyPts;
  }

  lastMonthTimes = getMonthBoundaryTimes([...eqPts, ...(lastProjPts.slice(1))], hourly);

  if (mainSeries) {
    const lastSt = eqPts.length ? eqPts[eqPts.length - 1] : CAP_COLORS.flat;
    mainSeries.applyOptions({ lineColor: lastSt.lineColor, topColor: lastSt.topColor, bottomColor: lastSt.bottomColor });
    if (slLine) { mainSeries.removePriceLine(slLine); slLine = null; }
    if (currentHorizon !== null) slLine = mainSeries.createPriceLine({ price: currentHorizon, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: `LÍMITE ${fmtS(currentHorizon)}` });
    mainMonthPrim?.setTimes(lastMonthTimes);
    mainSeries.setData(eqPts); mainSeries.setMarkers(lastMarkers);
    if (projSeries) { projSeries.setData(lastProjPts); projSeries.setMarkers(lastProjMarkers); }
    if (maSeries) { maSeries.applyOptions({ title: `MA ${state.maDays||7}d` }); maSeries.setData(lastMaPts); }
    applyPipGrid(mainChart, mainSeries, mainPL, eqPts, state.pipStep, currentHorizon, projBounds);
    fitMainView(mainChart, state.chartTf, start, showProjActive, hourly, monthEndStr, lastEarliestStr, projEndStr);
  }

  lastTrendSeries = []; lastTrendMonthTimes = [];
  if (trendChart && $("tv-trend-chart").clientWidth && typeof LightweightCharts !== "undefined") {
    $("tv-trend-chart").innerHTML = "";
    trendChart = LightweightCharts.createChart($("tv-trend-chart"), baseOpts($("tv-trend-chart").clientWidth, 190, false, dailyInfoMap, false));
    const items = state.trendMode === "groups" ? ["diario", "principal", "secundario"].map(k => ({ id: k, name: MACRO_GROUPS[k].name, color: MACRO_GROUPS[k].color })) : state.categories.filter(c => c.type === "expense").map(c => ({ id: c.id, name: `${c.emoji} ${c.name}`, color: c.color }));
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
    const days = [], cur = new Date(historyStart), endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
    while (cur.getTime() <= endToday) { days.push(dayKey(cur.getTime())); cur.setDate(cur.getDate() + 1); }
    if (!days.length) days.push(dayKey(Date.now()));
    lastTrendMonthTimes = days.filter(d => d.endsWith("-01"));

    const monthBuckets = [];
    days.forEach(d => {
      const ym = d.slice(0, 7);
      let b = monthBuckets[monthBuckets.length - 1];
      if (!b || b.ym !== ym) { b = { ym, days: [] }; monthBuckets.push(b); }
      b.days.push(d);
    });
    const currentYm = dayKey(Date.now()).slice(0, 7);

    let firstTrendSeries = null;
    items.filter(i => state.activeTrendFilters.has(i.id)).forEach(item => {
      const dt = {};
      allExpMovs.forEach(m => { const c = state.categories.find(x => x.id === m.catId); if (state.trendMode === "groups" ? (c && c.group === item.id) : (m.catId === item.id)) dt[dayKey(m.timestamp)] = (dt[dayKey(m.timestamp)] || 0) + Number(m.amount); });
      monthBuckets.forEach(b => {
        let runT = 0;
        const pts = b.days.map(d => { runT += (dt[d] || 0); return { time: d, value: Number(runT.toFixed(2)) }; });
        const isCurrentMonth = b.ym === currentYm;
        const closeVal = pts.length ? pts[pts.length - 1].value : 0;
        const closeTime = pts.length ? pts[pts.length - 1].time : null;
        const s = trendChart.addLineSeries({ color: item.color, lineWidth: 2, title: isCurrentMonth ? item.name : "", lastValueVisible: isCurrentMonth, priceLineVisible: false });
        if (!firstTrendSeries) firstTrendSeries = s;
        s.setData(pts);
        if (!isCurrentMonth && closeTime && closeVal > 0) {
          s.setMarkers([{ time: closeTime, position: "aboveBar", color: item.color, shape: "circle", text: fmtS(closeVal) }]);
        }
        lastTrendSeries.push({ name: isCurrentMonth ? item.name : "", color: item.color, data: pts, isCurrentMonth, closeTime, closeVal });
      });
    });
    if (firstTrendSeries) {
      trendMonthPrim = new MonthBreaksPrimitive(trendChart);
      firstTrendSeries.attachPrimitive(trendMonthPrim);
      trendMonthPrim.setTimes(lastTrendMonthTimes);
    }
    setSafeDailyRange(trendChart, dayKey(start), dayKey(Date.now()), lastEarliestStr);
  }
  renderCapitalReport({ state, start, startBal, curBal, mStartBal, pInc, pExp, prevExp, label, prevLabel, periodExpMovs, periodIncMovs, horizon: currentHorizon, projData, pendBills });
}

export function openFullscreenChart(mode, state) {
  const hourly = mode === "main" && Boolean(state.hourlyMode);
  const startMs = lastStartMs || getPeriodRanges("month", 0).start;
  $("modal-fs-chart").classList.remove("hidden");
  $("fs-chart-title").textContent = mode === "main" ? `📈 Capital${hourly?" (Horas)":""}` : "📉 Tendencias";
  $("fs-date-lbl").textContent = "Desliza o toca un día"; $("fs-val-lbl").textContent = "--";
  const box = $("fs-chart-box"); box.innerHTML = "";
  requestAnimationFrame(() => {
    fsChart = LightweightCharts.createChart(box, baseOpts(box.clientWidth, box.clientHeight || 400, true, dailyInfoMap, hourly));
    let mainS = null, projS = null;
    if (mode === "main") {
      const lastSt = lastEqPts.length ? lastEqPts[lastEqPts.length - 1] : CAP_COLORS.flat;
      mainS = fsChart.addAreaSeries({
        lineColor: lastSt.lineColor, topColor: lastSt.topColor, bottomColor: lastSt.bottomColor, lineWidth: 3, title: "Capital", lastValueVisible: true,
        autoscaleInfoProvider: orig => { const r = orig(); if (r) { if (currentHorizon !== null) { r.priceRange.minValue = Math.min(r.priceRange.minValue, currentHorizon - 50); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, currentHorizon + 50); } if (projBounds) { r.priceRange.minValue = Math.min(r.priceRange.minValue, projBounds.min - 40); r.priceRange.maxValue = Math.max(r.priceRange.maxValue, projBounds.max + 40); } } return r; }
      });
      const fsPrim = new MonthBreaksPrimitive(fsChart);
      mainS.attachPrimitive(fsPrim);
      fsPrim.setTimes(lastMonthTimes);
      if (currentHorizon !== null) mainS.createPriceLine({ price: currentHorizon, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: "LÍMITE" });
      mainS.setData(lastEqPts); mainS.setMarkers(lastMarkers);
      if (lastProjPts.length) { projS = fsChart.addLineSeries({ color: "#f59e0b", lineWidth: 2, lineStyle: 2, title: "Proyección", lastValueVisible: true }); projS.setData(lastProjPts); projS.setMarkers(lastProjMarkers); }
      if (lastMaPts.length) fsChart.addLineSeries({ color: "rgba(168, 85, 247, 0.72)", lineWidth: 1.5, title: `MA ${state.maDays||7}d`, lastValueVisible: true, priceLineVisible: false }).setData(lastMaPts);
      applyPipGrid(fsChart, mainS, [], lastEqPts, state.pipStep, currentHorizon, projBounds);
      fsChart.subscribeCrosshairMove(p => {
        const v = p.time && p.seriesData ? (p.seriesData.get(mainS) || (projS && p.seriesData.get(projS))) : null;
        $("fs-date-lbl").textContent = p.time ? formatCrosshairLabel(p.time, dailyInfoMap, hourly) : "Desliza o toca un día";
        $("fs-val-lbl").textContent = v ? fmtS(v.value) : "--";
      });
      fsChart.subscribeClick(p => { if (p.time && onDayTapCb) onDayTapCb(toDayKeyFromChart(p.time)); });
      fitMainView(fsChart, state.chartTf, startMs, lastProjPts.length > 0, hourly, lastMonthEndStr, lastEarliestStr, lastProjEndStr);
    } else {
      let firstFsTrend = null;
      lastTrendSeries.forEach(seg => {
        const s = fsChart.addLineSeries({ color: seg.color, lineWidth: 2, title: seg.name, lastValueVisible: seg.isCurrentMonth, priceLineVisible: false });
        if (!firstFsTrend) firstFsTrend = s;
        s.setData(seg.data);
        if (!seg.isCurrentMonth && seg.closeTime && seg.closeVal > 0) {
          s.setMarkers([{ time: seg.closeTime, position: "aboveBar", color: seg.color, shape: "circle", text: fmtS(seg.closeVal) }]);
        }
      });
      if (firstFsTrend) {
        const fsTrendPrim = new MonthBreaksPrimitive(fsChart);
        firstFsTrend.attachPrimitive(fsTrendPrim);
        fsTrendPrim.setTimes(lastTrendMonthTimes);
      }
      setSafeDailyRange(fsChart, dayKey(startMs), dayKey(Date.now()), lastEarliestStr);
    }
    document.querySelectorAll("[data-fsz]").forEach(b => {
      b.onclick = () => {
        document.querySelectorAll("[data-fsz]").forEach(x => x.classList.toggle("active", x.dataset.fsz === b.dataset.fsz));
        const z = b.dataset.fsz;
        if (mode === "main") {
          if (z === "days") fitMainView(fsChart, "days", startMs, lastProjPts.length > 0, hourly, lastMonthEndStr, lastEarliestStr, lastProjEndStr);
          else if (z === "real") fitMainView(fsChart, "month", startMs, false, hourly, lastMonthEndStr, lastEarliestStr, lastProjEndStr);
          else fitMainView(fsChart, "month", startMs, lastProjPts.length > 0, hourly, lastMonthEndStr, lastEarliestStr, lastProjEndStr);
        } else {
          if (z === "days") setSafeDailyRange(fsChart, dayKey(Date.now() - 6 * 86400000), dayKey(Date.now()), lastEarliestStr);
          else if (z === "real") setSafeDailyRange(fsChart, dayKey(startMs), dayKey(Date.now()), lastEarliestStr);
          else fsChart.timeScale().fitContent();
        }
      };
    });
  });
}
