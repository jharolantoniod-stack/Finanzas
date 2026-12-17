const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const pad = n => String(n).padStart(2, "0");
export const fmtS = n => { const v = Number(n || 0); return `${v < 0 ? "-" : ""}S/ ${Math.abs(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
export const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };

export function toDayKeyFromChart(t) {
  if (typeof t === "string") return t;
  if (t && t.year) return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
  return dayKey(typeof t === "number" ? t * 1000 : Date.now());
}

export function formatAxisLabel(t, full) {
  const dk = toDayKeyFromChart(t), [y, m, d] = dk.split("-").map(Number), dt = new Date(y, m - 1, d);
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
  if (dk === today) return full ? `Hoy ${pad(d)}/${pad(m)}` : `Hoy ${d}`;
  if (dk === yest) return full ? `Ayer ${pad(d)}/${pad(m)}` : `Ayer ${d}`;
  return full ? `${DOW[dt.getDay()]} ${pad(d)}/${pad(m)}` : `${DOW[dt.getDay()]} ${d}`;
}

export function formatCrosshairLabel(t, dailyInfoMap) {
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

export function baseOpts(w, h, fullAxis, dailyInfoMap) {
  return {
    width: w, height: h,
    layout: { attributionLogo: false, background: { color: "#131722" }, textColor: "#848e9c", fontSize: 11 },
    grid: { vertLines: { color: "rgba(42,46,57,0.45)" }, horzLines: { color: "rgba(42,46,57,0.45)" } },
    rightPriceScale: { borderColor: "#2a2e39", scaleMargins: { top: 0.14, bottom: 0.14 } },
    timeScale: { borderColor: "#2a2e39", timeVisible: false, secondsVisible: false, tickMarkFormatter: t => formatAxisLabel(t, fullAxis) },
    crosshair: { mode: 1 },
    localization: { priceFormatter: p => `${p < 0 ? "-" : ""}S/ ${Math.abs(p).toFixed(0)}`, timeFormatter: t => formatCrosshairLabel(t, dailyInfoMap) }
  };
}

export function applyChartRange(chart, tfMode, startMs, hasProj) {
  if (!chart) return;
  try {
    if (tfMode === "days") {
      chart.timeScale().setVisibleRange({ from: dayKey(Date.now() - 6 * 86400000), to: hasProj ? dayKey(Date.now() + 3 * 86400000) : dayKey(Date.now()) });
    } else if (tfMode === "real") {
      chart.timeScale().setVisibleRange({ from: dayKey(startMs), to: dayKey(Date.now()) });
    } else chart.timeScale().fitContent();
  } catch { chart.timeScale().fitContent(); }
}

export function applyPipGrid(chart, series, plArr, data, step, currentHorizon, projBounds) {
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
