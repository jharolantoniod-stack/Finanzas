export const MACRO_GROUPS = {
  diario: { name: "Día a día", color: "#38bdf8" },
  principal: { name: "Gastos Principales", color: "#f59e0b" },
  secundario: { name: "Gastos Secundarios", color: "#a855f7" },
  ingreso: { name: "Ingresos", color: "#00e676" }
};

export const fmtS = n => `S/ ${Number(n || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
export const fmtTime = ms => new Date(ms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
export const dayKey = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; };
export const prettyDayLabel = dk => {
  if (dk === dayKey(Date.now())) return "Hoy";
  if (dk === dayKey(Date.now() - 86400000)) return "Ayer";
  const [y, m, d] = dk.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
};

export function getPeriodRanges(tf) {
  const now = new Date();
  let start, prevStart, prevEnd, label, prevLabel;
  if (tf === "week") {
    const day = (now.getDay() + 6) % 7;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day, 0, 0, 0).getTime();
    prevStart = start - 7 * 86400000; prevEnd = start - 1; label = "esta semana"; prevLabel = "la semana anterior";
  } else if (tf === "month") {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
    prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0).getTime();
    prevEnd = start - 1; label = "este mes"; prevLabel = "el mes anterior";
  } else if (tf === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3;
    start = new Date(now.getFullYear(), q, 1, 0, 0, 0).getTime();
    prevStart = new Date(now.getFullYear(), q - 3, 1, 0, 0, 0).getTime();
    prevEnd = start - 1; label = "este trimestre"; prevLabel = "el trimestre anterior";
  } else {
    start = new Date(now.getFullYear(), 0, 1, 0, 0, 0).getTime();
    prevStart = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0).getTime();
    prevEnd = start - 1; label = "este año"; prevLabel = "el año anterior";
  }
  return { start, end: Date.now(), prevStart, prevEnd, label, prevLabel };
}

export function getLastMonthSpend(state) {
  const now = new Date();
  const s = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const e = new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1;
  const calc = state.movements.filter(m => m.type === "expense" && m.timestamp >= s && m.timestamp <= e).reduce((a, m) => a + Number(m.amount), 0);
  return calc > 0 ? calc : (state.stopLossPrevOverride !== null ? Number(state.stopLossPrevOverride) : 2000);
}

const $ = id => document.getElementById(id);
let mainChart, mainSeries, slChart, slSeries, trendChart, mainPL = [], slPL = [];

export function initCharts() {
  if (mainChart) return;
  const opts = {
    layout: { background: { color: "#131722" }, textColor: "#848e9c", fontSize: 11 },
    grid: { vertLines: { color: "rgba(42,46,57,0.45)" }, horzLines: { color: "rgba(42,46,57,0.45)" } },
    rightPriceScale: { borderColor: "#2a2e39", scaleMargins: { top: 0.14, bottom: 0.12 } },
    timeScale: { borderColor: "#2a2e39", timeVisible: true, secondsVisible: false },
    crosshair: { mode: 1 },
    localization: { priceFormatter: p => `S/ ${p.toFixed(0)}`, timeFormatter: t => typeof t === "string" ? t : `${fmtDate(t*1000)} ${fmtTime(t*1000)}` }
  };
  mainChart = LightweightCharts.createChart($("tv-main-chart"), { ...opts, width: $("tv-main-chart").clientWidth, height: 220 });
  mainSeries = mainChart.addAreaSeries({ lineColor: "#089981", topColor: "rgba(8,153,129,0.38)", bottomColor: "rgba(8,153,129,0.02)", lineWidth: 2 });
  mainChart.subscribeCrosshairMove(p => {
    const v = p.time && p.seriesData ? p.seriesData.get(mainSeries) : null;
    $("crosshair-val").textContent = v ? fmtS(v.value) : "--";
  });
  slChart = LightweightCharts.createChart($("tv-sl-chart"), { ...opts, width: $("tv-sl-chart").clientWidth, height: 130 });
  slSeries = slChart.addAreaSeries({ lineColor: "#f23645", topColor: "rgba(242,54,69,0.3)", bottomColor: "rgba(242,54,69,0.02)", lineWidth: 2 });
  trendChart = LightweightCharts.createChart($("tv-trend-chart"), { ...opts, width: $("tv-trend-chart").clientWidth, height: 190, timeScale: { borderColor: "#2a2e39", timeVisible: false } });
  window.addEventListener("resize", () => {
    if ($("tv-main-chart").clientWidth) mainChart.applyOptions({ width: $("tv-main-chart").clientWidth });
    if ($("tv-sl-chart").clientWidth) slChart.applyOptions({ width: $("tv-sl-chart").clientWidth });
    if ($("tv-trend-chart").clientWidth) trendChart.applyOptions({ width: $("tv-trend-chart").clientWidth });
  });
}

function applyPipGrid(chart, series, plArr, data, step) {
  plArr.forEach(pl => series.removePriceLine(pl)); plArr.length = 0;
  if (step === "auto" || !data.length) { chart.applyOptions({ grid: { horzLines: { visible: true, color: "rgba(42,46,57,0.45)" } } }); return; }
  let ef = Number(step), vals = data.map(d => d.value), min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= ef; max += ef; }
  while ((max - min) / ef > 28) ef *= 2;
  chart.applyOptions({ grid: { horzLines: { visible: false } } });
  for (let v = Math.floor(min / ef) * ef; v <= Math.ceil(max / ef) * ef; v += ef) {
    plArr.push(series.createPriceLine({ price: v, color: "rgba(132,142,156,0.25)", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" }));
  }
}

export function renderChartsTab(state) {
  const { start, prevStart, prevEnd, label, prevLabel } = getPeriodRanges(state.timeframe);
  const sorted = [...state.movements].sort((a, b) => a.timestamp - b.timestamp);
  let startBal = state.initialCapital, curBal = state.initialCapital, pInc = 0, pExp = 0, prevExp = 0, cumSpend = 0, prevT = 0;
  const eqPts = [], slPts = [], periodExpMovs = [];

  sorted.forEach(m => {
    const amt = Number(m.amount), delta = m.type === "income" ? amt : -amt;
    curBal += delta;
    if (m.timestamp < start) startBal += delta;
    if (m.timestamp >= start) {
      if (m.type === "income") pInc += amt; else { pExp += amt; cumSpend += amt; periodExpMovs.push(m); }
      let t = Math.floor(m.timestamp / 1000); if (t <= prevT) t = prevT + 1; prevT = t;
      if (!eqPts.length) { eqPts.push({ time: t - 1, value: startBal }); slPts.push({ time: t - 1, value: 0 }); }
      eqPts.push({ time: t, value: Number(curBal.toFixed(2)) });
      slPts.push({ time: t, value: Number(cumSpend.toFixed(2)) });
    } else if (m.timestamp >= prevStart && m.timestamp <= prevEnd && m.type === "expense") prevExp += amt;
  });

  if (!eqPts.length) {
    const t = Math.floor(Date.now() / 1000);
    eqPts.push({ time: t - 3600, value: startBal }, { time: t, value: curBal });
    slPts.push({ time: t - 3600, value: 0 }, { time: t, value: 0 });
  }

  const net = pInc - pExp, capDiff = curBal - startBal, capPct = startBal > 0 ? (capDiff / startBal) * 100 : 0;
  $("kpi-balance").textContent = fmtS(curBal);
  $("lbl-period-net").textContent = `Ahorro (${label})`;
  $("kpi-net").textContent = `${net >= 0 ? "+" : ""}${fmtS(net)}`;
  $("kpi-net").style.color = net >= 0 ? "var(--green-bright)" : "var(--red)";
  $("kpi-net-pct").textContent = `${capPct >= 0 ? "+" : ""}${capPct.toFixed(1)}% vs inicio`;
  $("kpi-inc").textContent = `+${fmtS(pInc)}`; $("kpi-exp").textContent = `-${fmtS(pExp)}`;

  if (Math.abs(capPct) < 1 && Math.abs(capDiff) < 20) $("kpi-growth-badge").innerHTML = `<span class="badge-flat">⚖️ Te mantienes</span>`;
  else if (capDiff >= 0) $("kpi-growth-badge").innerHTML = `<span class="badge-up">▲ Subiste +${capPct.toFixed(1)}%</span>`;
  else $("kpi-growth-badge").innerHTML = `<span class="badge-down">▼ Bajaste ${capPct.toFixed(1)}%</span>`;

  $("prev-spend-ref").textContent = fmtS(prevExp);
  if (!prevExp) $("period-vs-prev").textContent = "Sin cierre previo";
  else { const c = ((prevExp - pExp) / prevExp) * 100; $("period-vs-prev").textContent = c >= 0 ? `Gastando ${c.toFixed(0)}% menos` : `Gastando ${Math.abs(c).toFixed(0)}% más`; }

  if (mainSeries) {
    mainSeries.applyOptions({ lineColor: curBal >= startBal ? "#089981" : "#f23645", topColor: curBal >= startBal ? "rgba(8,153,129,0.35)" : "rgba(242,54,69,0.35)" });
    mainSeries.setData(eqPts); applyPipGrid(mainChart, mainSeries, mainPL, eqPts, state.pipStep); mainChart.timeScale().fitContent();
  }

  const lastMonthSpend = getLastMonthSpend(state);
  const stopLossLimit = Math.max(0, lastMonthSpend - Number(state.stopLossReduce || 0));
  const mStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const curMonthSpend = state.movements.filter(m => m.type === "expense" && m.timestamp >= mStart).reduce((s, m) => s + Number(m.amount), 0);
  const pctUsed = stopLossLimit > 0 ? (curMonthSpend / stopLossLimit) * 100 : 0;

  $("sl-subtext").innerHTML = `Límite: <strong style="color:#fff;">${fmtS(stopLossLimit)}</strong> (${fmtS(lastMonthSpend)} - ${fmtS(state.stopLossReduce)}) · Llevan: <strong>${pctUsed.toFixed(0)}%</strong>`;
  const fill = $("sl-progress"); fill.style.width = `${Math.min(100, pctUsed)}%`;
  fill.style.background = pctUsed >= 100 ? "var(--red)" : pctUsed >= 80 ? "var(--amber)" : "var(--green)";

  if (slSeries) {
    slSeries.setData(slPts); slPL.forEach(p => slSeries.removePriceLine(p)); slPL = [];
    if (stopLossLimit > 0) slPL.push(slSeries.createPriceLine({ price: stopLossLimit, color: "#f23645", lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: "LÍMITE" }));
    slChart.timeScale().fitContent();
  }

  if (trendChart && $("tv-trend-chart").clientWidth) {
    $("tv-trend-chart").innerHTML = "";
    trendChart = LightweightCharts.createChart($("tv-trend-chart"), {
      layout: { background: { color: "#131722" }, textColor: "#848e9c", fontSize: 11 },
      grid: { vertLines: { color: "rgba(42,46,57,0.45)" }, horzLines: { color: "rgba(42,46,57,0.45)" } },
      rightPriceScale: { borderColor: "#2a2e39" }, timeScale: { borderColor: "#2a2e39", timeVisible: false },
      localization: { priceFormatter: p => `S/ ${p.toFixed(0)}` }, width: $("tv-trend-chart").clientWidth, height: 190
    });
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
      const s = trendChart.addLineSeries({ color: item.color, lineWidth: 2 }); let run = 0, dt = {};
      periodExpMovs.forEach(m => {
        const c = state.categories.find(x => x.id === m.catId);
        if (state.trendMode === "groups" ? (c && c.group === item.id) : (m.catId === item.id)) dt[dayKey(m.timestamp)] = (dt[dayKey(m.timestamp)] || 0) + Number(m.amount);
      });
      s.setData(days.map(d => { run += (dt[d] || 0); return { time: d, value: Number(run.toFixed(2)) }; }));
    });
    trendChart.timeScale().fitContent();
  }

  // Informe automático de capital
  const pill = $("report-status-pill"), lines = [];
  if (Math.abs(capPct) < 1 && Math.abs(capDiff) < 20) {
    pill.className = "badge-flat"; pill.textContent = "⚖️ TE MANTIENES";
    lines.push({ icon: "⚖️", text: `<strong>Capital estable:</strong> En ${label} te mantienes igual respecto al cierre de ${prevLabel} (${capDiff >= 0 ? "+" : ""}${fmtS(capDiff)}).` });
  } else if (capDiff > 0) {
    pill.className = "badge-up"; pill.textContent = `▲ SUBISTE +${capPct.toFixed(1)}%`;
    lines.push({ icon: "📈", text: `<strong>Subiste en capital:</strong> Creciste <span style="color:var(--green-bright);font-weight:700;">+${fmtS(capDiff)} (+${capPct.toFixed(1)}%)</span> respecto al cierre de ${prevLabel}.` });
  } else {
    pill.className = "badge-down"; pill.textContent = `▼ BAJASTE ${capPct.toFixed(1)}%`;
    lines.push({ icon: "📉", text: `<strong>Bajaste en capital:</strong> Disminuiste <span style="color:var(--red);font-weight:700;">${fmtS(capDiff)} (${capPct.toFixed(1)}%)</span> frente al cierre de ${prevLabel}.` });
  }

  if (periodExpMovs.length) {
    const maxTx = periodExpMovs.reduce((a, b) => Number(b.amount) > Number(a.amount) ? b : a);
    const mc = state.categories.find(c => c.id === maxTx.catId) || { emoji: "📦", name: "Otros" };
    lines.push({ icon: "💥", text: `<strong>Gasto más fuerte de ${label}:</strong> Fue el <strong>${fmtDate(maxTx.timestamp)}</strong> por <strong style="color:var(--red);">${fmtS(maxTx.amount)}</strong> en ${mc.emoji} ${mc.name}${maxTx.desc ? ` ("${maxTx.desc}")` : ""}.` });
    const catT = {}; periodExpMovs.forEach(m => catT[m.catId] = (catT[m.catId] || 0) + Number(m.amount));
    const topE = Object.entries(catT).sort((a, b) => b[1] - a[1])[0];
    const tc = state.categories.find(c => c.id === topE[0]) || { emoji: "📦", name: "Otros" };
    lines.push({ icon: tc.emoji, text: `<strong>Mayor peso del gasto:</strong> ${tc.name} representa el <strong>${(pExp > 0 ? (topE[1]/pExp)*100 : 0).toFixed(0)}%</strong> (${fmtS(topE[1])}).` });
    const daysEl = Math.max(1, Math.ceil((Date.now() - start) / 86400000)), avg = pExp / daysEl;
    const now = new Date(), proj = (curMonthSpend / Math.max(1, now.getDate())) * new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    let sug = `Ritmo diario de <strong>${fmtS(avg)}/día</strong>.`;
    if (stopLossLimit > 0 && curMonthSpend >= stopLossLimit) sug = `Superaron su Stop Loss (${fmtS(stopLossLimit)}). Sugerencia: frenar salidas y gustos hasta el cierre.`;
    else if (stopLossLimit > 0 && proj > stopLossLimit) sug += ` A este ritmo cerrarían el mes en ~${fmtS(proj)}, superando el Stop Loss (${fmtS(stopLossLimit)}). Moderen ${tc.name}.`;
    else if (prevExp > 0 && pExp < prevExp * 0.9) sug += ` ¡Excelente! Gastan ${(((prevExp - pExp)/prevExp)*100).toFixed(0)}% menos que ${prevLabel}.`;
    lines.push({ icon: "💡", text: `<strong>Sugerencia:</strong> ${sug}`, isSug: true });
  }
  $("report-lines").innerHTML = lines.map(l => `<div class="report-row ${l.isSug ? "suggestion" : ""}"><span class="report-icon">${l.icon}</span><div>${l.text}</div></div>`).join("");
}

export function renderDonutTab(state, onCatClick) {
  const { start } = getPeriodRanges(state.timeframe);
  const exp = state.movements.filter(m => m.type === "expense" && m.timestamp >= start);
  const total = exp.reduce((s, m) => s + Number(m.amount), 0);
  $("dist-total").textContent = fmtS(total);

  const ut = {}; exp.forEach(m => { const k = m.userName || "Usuario"; ut[k] = (ut[k] || 0) + Number(m.amount); });
  $("user-split-summary").innerHTML = Object.entries(ut).map(([u, v]) => `<span>👤 <strong>${u}:</strong> ${fmtS(v)} (${(total?v/total*100:0).toFixed(0)}%)</span>`).join("") || "<span>Sin gastos</span>";

  const buckets = {};
  exp.forEach(m => {
    const c = state.categories.find(x => x.id === m.catId) || { id: m.catId, emoji: "📦", name: "Otros", group: "secundario", color: "#94a3b8" };
    const k = state.distMode === "cats" ? c.id : c.group;
    if (!buckets[k]) buckets[k] = state.distMode === "cats" ? { id: c.id, label: `${c.emoji} ${c.name}`, color: c.color, val: 0 } : { id: c.group, label: MACRO_GROUPS[c.group]?.name || c.group, color: MACRO_GROUPS[c.group]?.color || "#94a3b8", val: 0 };
    buckets[k].val += Number(m.amount);
  });
  const list = Object.values(buckets).sort((a, b) => b.val - a.val);
  const svg = $("donut-svg"); svg.innerHTML = `<circle cx="21" cy="21" r="15.915" fill="transparent" stroke="#1a2030" stroke-width="5.8"></circle>`;
  let off = 0;
  list.forEach(b => {
    const pct = total > 0 ? (b.val / total) * 100 : 0, c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("cx", "21"); c.setAttribute("cy", "21"); c.setAttribute("r", "15.915");
    c.setAttribute("fill", "transparent"); c.setAttribute("stroke", b.color); c.setAttribute("stroke-width", "5.8");
    c.setAttribute("stroke-dasharray", `${pct} ${100 - pct}`); c.setAttribute("stroke-dashoffset", String(-off));
    svg.appendChild(c); off += pct;
  });
  const dl = $("dist-list"); dl.innerHTML = list.length ? "" : `<div style="text-align:center;color:var(--muted);padding:16px;">No hay gastos en este periodo</div>`;
  list.forEach(b => {
    const pct = total > 0 ? (b.val / total) * 100 : 0, row = document.createElement("div");
    row.className = "cat-row";
    row.innerHTML = `<div style="flex:1;"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;"><span>${b.label}</span><span class="tabular">${fmtS(b.val)} <span style="color:var(--cyan);">(${pct.toFixed(1)}%)</span></span></div><div class="progress-track" style="height:5px;margin-top:6px;"><div class="progress-fill" style="width:${pct}%;background:${b.color};"></div></div></div>`;
    if (state.distMode === "cats") row.onclick = () => onCatClick(b.id);
    dl.appendChild(row);
  });
}
