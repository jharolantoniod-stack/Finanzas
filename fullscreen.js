const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const pad = n => String(n).padStart(2, "0");
export const fmtS = n => { const v = Number(n || 0); return `${v < 0 ? "-" : ""}S/ ${Math.abs(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
export const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
export const fmtTime = ms => new Date(ms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });

export function toDayKeyFromChart(t) {
  if (typeof t === "string") return t;
  if (t && t.year) return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
  return dayKey(typeof t === "number" ? t * 1000 : Date.now());
}

export function formatAxisLabel(t, full, hourly) {
  if (hourly && typeof t === "number") {
    const d = new Date(t * 1000), dk = dayKey(d.getTime()), today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000), hm = fmtTime(d.getTime());
    if (dk === today) return full ? `Hoy ${hm}` : hm;
    if (dk === yest) return full ? `Ayer ${hm}` : `Ay ${hm}`;
    return full ? `${DOW[d.getDay()]} ${d.getDate()} ${hm}` : `${pad(d.getDate())}/${pad(d.getMonth()+1)}`;
  }
  const dk = toDayKeyFromChart(t), [y, m, d] = dk.split("-").map(Number), dt = new Date(y, m - 1, d);
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
  if (dk === today) return full ? `Hoy ${pad(d)}/${pad(m)}` : `Hoy ${d}`;
  if (dk === yest) return full ? `Ayer ${pad(d)}/${pad(m)}` : `Ayer ${d}`;
  return full ? `${DOW[dt.getDay()]} ${pad(d)}/${pad(m)}` : `${DOW[dt.getDay()]} ${d}`;
}

export function formatCrosshairLabel(t, dailyInfoMap, hourly) {
  if (hourly && typeof t === "number") {
    const d = new Date(t * 1000), dk = dayKey(d.getTime()), today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
    const tag = dk === today ? "Hoy · " : dk === yest ? "Ayer · " : "";
    return `${tag}${d.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" })} ${fmtTime(d.getTime())}`;
  }
  const dk = toDayKeyFromChart(t), [y, m, d] = dk.split("-").map(Number), dt = new Date(y, m - 1, d);
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
  const tag = dk === today ? "Hoy · " : dk === yest ? "Ayer · " : "";
  const base = `${tag}${dt.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" })}`;
  const info = dailyInfoMap[dk];
  if (info && info.count > 0) {
    const p = []; if (info.inc > 0) p.push(`+${fmtS(info.inc)}`); if (info.exp > 0) p.push(`-${fmtS(info.exp)}`);
    return `${base} (${info.count} mov: ${p.join(" ")})`;
  }
  if (info && info.projLabels.length) return `${base} (Proy: ${info.projLabels.join(", ")})`;
  return base;
}

export function getThemeChartColors() {
  const cs = getComputedStyle(document.documentElement);
  const th = document.documentElement.dataset.theme || "";
  const isLight = th === "light" || th === "pastel" || th.endsWith("-light");
  return {
    bg: cs.getPropertyValue("--panel").trim() || "#131722",
    txt: cs.getPropertyValue("--muted").trim() || "#848e9c",
    grid: isLight ? "rgba(15,23,42,0.09)" : "rgba(255,255,255,0.07)",
    border: cs.getPropertyValue("--border").trim() || "#2a2e39"
  };
}

export function baseOpts(w, h, fullAxis, dailyInfoMap, hourly = false) {
  const c = getThemeChartColors();
  return {
    width: w, height: h,
    layout: { attributionLogo: false, background: { color: c.bg }, textColor: c.txt, fontSize: 11 },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
    rightPriceScale: { borderColor: c.border, scaleMargins: { top: 0.14, bottom: 0.14 } },
    timeScale: { borderColor: c.border, timeVisible: hourly, secondsVisible: false, tickMarkFormatter: t => formatAxisLabel(t, fullAxis, hourly) },
    crosshair: { mode: 1 },
    localization: { priceFormatter: p => `${p < 0 ? "-" : ""}S/ ${Math.abs(p).toFixed(0)}`, timeFormatter: t => formatCrosshairLabel(t, dailyInfoMap, hourly) }
  };
}

export function applyChartRange(chart, tfMode, startMs, hasProj, hourly = false) {
  if (!chart) return;
  try {
    if (hourly) {
      if (tfMode === "days") chart.timeScale().setVisibleRange({ from: Math.floor((Date.now() - 2 * 86400000) / 1000), to: Math.floor((Date.now() + (hasProj ? 2 * 86400000 : 3600000)) / 1000) });
      else if (tfMode === "real") chart.timeScale().setVisibleRange({ from: Math.floor(startMs / 1000), to: Math.floor(Date.now() / 1000) + 3600 });
      else chart.timeScale().fitContent();
      return;
    }
    if (tfMode === "days") chart.timeScale().setVisibleRange({ from: dayKey(Date.now() - 6 * 86400000), to: hasProj ? dayKey(Date.now() + 3 * 86400000) : dayKey(Date.now()) });
    else if (tfMode === "real") chart.timeScale().setVisibleRange({ from: dayKey(startMs), to: dayKey(Date.now()) });
    else chart.timeScale().fitContent();
  } catch { chart.timeScale().fitContent(); }
}

export function applyPipGrid(chart, series, plArr, data, step, currentHorizon, projBounds) {
  plArr.forEach(pl => series.removePriceLine(pl)); plArr.length = 0;
  if (step === "auto" || !data.length) { const c = getThemeChartColors(); chart.applyOptions({ grid: { horzLines: { visible: true, color: c.grid } } }); return; }
  let ef = Number(step), vals = data.map(d => d.value), min = Math.min(...vals), max = Math.max(...vals);
  if (currentHorizon !== null) { min = Math.min(min, currentHorizon); max = Math.max(max, currentHorizon); }
  if (projBounds) { min = Math.min(min, projBounds.min); max = Math.max(max, projBounds.max); }
  if (min === max) { min -= ef; max += ef; }
  while ((max - min) / ef > 28) ef *= 2;
  chart.applyOptions({ grid: { horzLines: { visible: false } } });
  for (let v = Math.floor(min / ef) * ef; v <= Math.ceil(max / ef) * ef; v += ef) {
    plArr.push(series.createPriceLine({ price: v, color: "rgba(132,142,156,0.25)", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" }));
  }
}
