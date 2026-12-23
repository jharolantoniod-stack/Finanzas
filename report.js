const fmtS = n => { const v = Number(n || 0); return `${v < 0 ? "-" : ""}S/ ${Math.abs(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
const dayKey = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; };

export function renderCapitalReport({ state, start, startBal, curBal, mStartBal, pInc, pExp, prevExp, label, prevLabel, periodExpMovs, periodIncMovs, horizon, projData, pendBills }) {
  const pill = document.getElementById("report-status-pill");
  const box = document.getElementById("report-lines");
  if (!pill || !box) return;

  const capDiff = curBal - startBal, capPct = Math.abs(startBal) > 0 ? (capDiff / Math.abs(startBal)) * 100 : 0, lines = [];

  if (Math.abs(capPct) < 1 && Math.abs(capDiff) < 20) {
    pill.className = "badge-flat"; pill.textContent = "⚖️ TE MANTIENES";
    lines.push({ icon: "⚖️", text: `<strong>Capital estable:</strong> En ${label} te mantienes similar al cierre de ${prevLabel} (${capDiff >= 0 ? "+" : ""}${fmtS(capDiff)}).` });
  } else if (capDiff > 0) {
    pill.className = "badge-up"; pill.textContent = `▲ SUBISTE +${capPct.toFixed(1)}%`;
    lines.push({ icon: "📈", text: `<strong>Subiste en capital:</strong> Mejoraste <span style="color:var(--green-bright);font-weight:700;">+${fmtS(capDiff)} (+${capPct.toFixed(1)}%)</span> frente a ${prevLabel}.` });
  } else {
    pill.className = "badge-down"; pill.textContent = `▼ BAJASTE ${capPct.toFixed(1)}%`;
    lines.push({ icon: "📉", text: `<strong>Bajaste en capital:</strong> Disminuiste <span style="color:var(--red);font-weight:700;">${fmtS(capDiff)} (${capPct.toFixed(1)}%)</span> frente a ${prevLabel}.` });
  }

  let topCat = { emoji: "📦", name: "Otros" };
  if (periodIncMovs.length) {
    const maxInc = periodIncMovs.reduce((a, b) => Number(b.amount) > Number(a.amount) ? b : a);
    lines.push({ icon: "💚", text: `<strong>Ingreso más fuerte de ${label}:</strong> El <strong>${fmtDate(maxInc.timestamp)}</strong> por <strong style="color:var(--green-bright);">+${fmtS(maxInc.amount)}</strong>${maxInc.desc ? ` ("${maxInc.desc}")` : ""}.` });
  }
  if (periodExpMovs.length) {
    const maxTx = periodExpMovs.reduce((a, b) => Number(b.amount) > Number(a.amount) ? b : a);
    const mc = state.categories.find(c => c.id === maxTx.catId) || topCat;
    lines.push({ icon: "💥", text: `<strong>Gasto más fuerte de ${label}:</strong> El <strong>${fmtDate(maxTx.timestamp)}</strong> por <strong style="color:var(--red);">${fmtS(maxTx.amount)}</strong> en ${mc.emoji} ${mc.name}${maxTx.desc ? ` ("${maxTx.desc}")` : ""}.` });

    const dayT = {}; periodExpMovs.forEach(m => { const k = dayKey(m.timestamp); dayT[k] = (dayT[k] || 0) + Number(m.amount); });
    const peakD = Object.entries(dayT).sort((a, b) => b[1] - a[1])[0];
    if (peakD && peakD[1] > Number(maxTx.amount) + 0.01) {
      const [y, m, d] = peakD[0].split("-");
      lines.push({ icon: "📅", text: `<strong>Día de mayor salida:</strong> El <strong>${d}/${m}/${y}</strong> sumaron <strong>${fmtS(peakD[1])}</strong> en varios gastos.` });
    }

    const catT = {}; periodExpMovs.forEach(m => catT[m.catId] = (catT[m.catId] || 0) + Number(m.amount));
    const topE = Object.entries(catT).sort((a, b) => b[1] - a[1])[0];
    topCat = state.categories.find(c => c.id === topE[0]) || topCat;
    lines.push({ icon: topCat.emoji, text: `<strong>Categoría principal:</strong> ${topCat.name} representa el <strong>${(pExp > 0 ? (topE[1] / pExp) * 100 : 0).toFixed(0)}%</strong> (${fmtS(topE[1])}).` });
  }

  const { monthEndBal, projectedEndBal, projEndStr, monthEndStr, autoItems, autoTotal, simNet } = projData;
  const simMonthCount = (state.simulated || []).filter(s => (s.date || monthEndStr) <= monthEndStr).length;
  if (autoItems.length || simMonthCount || projEndStr > monthEndStr) {
    const pmDiff = monthEndBal - mStartBal, pmPct = Math.abs(mStartBal) > 0 ? (pmDiff / Math.abs(mStartBal)) * 100 : 0;
    let pTxt = `<strong>Cierre proyectado de este mes:</strong> Con ${autoItems.length} pagos prog. (-${fmtS(autoTotal)}) y ${simMonthCount} simulados (${simNet>=0?"+":""}${fmtS(simNet)}), cerrarían en <strong style="color:var(--cyan);">${fmtS(monthEndBal)}</strong> (${pmDiff>=0?"+":""}${fmtS(pmDiff)} / ${pmPct>=0?"+":""}${pmPct.toFixed(1)}%).`;
    if (projEndStr > monthEndStr) pTxt += ` Al <strong>${projEndStr.split("-").reverse().join("/")}</strong> llegarían a <strong style="color:var(--amber);">${fmtS(projectedEndBal)}</strong>.`;
    lines.push({ icon: "🔮", text: pTxt });
  }

  const daysEl = Math.max(1, Math.ceil((Date.now() - start) / 86400000)), avgDaily = pExp / daysEl;
  const maxSimExp = (state.simulated || []).filter(s => s.type === "expense").sort((a, b) => Number(b.amount) - Number(a.amount))[0];
  let sug = `Ritmo diario actual: <strong>${fmtS(avgDaily)}/día</strong>.`;

  if (horizon !== null) {
    if (curBal > horizon && monthEndBal <= horizon) {
      sug = `⚠️ <strong>Alerta temprana:</strong> Hoy están ${fmtS(curBal - horizon)} arriba del límite, pero con sus pagos pendientes/simulados de este mes cerrarían debajo (${fmtS(monthEndBal)}).`;
      if (maxSimExp) sug += ` Si posponen "${maxSimExp.title}" (${fmtS(maxSimExp.amount)}), mejorarían el cierre.`;
    } else if (monthEndBal <= horizon && horizon > mStartBal) {
      sug = `Con la proyección de este mes faltarían ${fmtS(horizon - monthEndBal)} para su meta (${fmtS(horizon)}). Prioricen reducir ${topCat.name} o sumar ingresos.`;
    } else if (monthEndBal <= horizon) {
      sug = `La proyección del mes cierra por debajo del límite (${fmtS(horizon)}). Conviene recortar en ${topCat.name}${maxSimExp ? ` o quitar "${maxSimExp.title}"` : ""}.`;
    } else {
      const daysLeft = Math.max(1, new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate() + 1);
      const realMargen = (curBal - pendBills) - horizon;
      sug = `✅ ¡Buen panorama! Este mes cerrarían ${fmtS(monthEndBal - horizon)} arriba del límite. Margen real hoy (sin pagos prog.): <strong>${fmtS(Math.max(0, realMargen) / daysLeft)}/día</strong>.`;
    }
  } else if (prevExp > 0 && pExp < prevExp * 0.9) sug += ` ¡Llevan un ${(((prevExp - pExp) / prevExp) * 100).toFixed(0)}% menos de gasto que ${prevLabel}!`;
  else if (pInc > pExp) sug += ` Están ahorrando el ${((1 - pExp / pInc) * 100).toFixed(0)}% de lo ingresado.`;

  lines.push({ icon: "💡", text: `<strong>Sugerencia:</strong> ${sug}`, isSug: true });
  box.innerHTML = lines.map(l => `<div class="report-row ${l.isSug ? "suggestion" : ""}"><span class="report-icon">${l.icon}</span><div>${l.text}</div></div>`).join("");
}
