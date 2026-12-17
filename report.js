const fmtS = n => `S/ ${Number(n || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });

export function renderCapitalReport({ state, start, startBal, curBal, mStartBal, pInc, pExp, prevExp, label, prevLabel, periodExpMovs, horizon }) {
  const pill = document.getElementById("report-status-pill");
  const box = document.getElementById("report-lines");
  if (!pill || !box) return;

  const capDiff = curBal - startBal, capPct = Math.abs(startBal) > 0 ? (capDiff / Math.abs(startBal)) * 100 : 0, lines = [];
  if (Math.abs(capPct) < 1 && Math.abs(capDiff) < 20) {
    pill.className = "badge-flat"; pill.textContent = "⚖️ TE MANTIENES";
    lines.push({ icon: "⚖️", text: `<strong>Capital estable:</strong> En ${label} te mantienes igual respecto a ${prevLabel} (${capDiff >= 0 ? "+" : ""}${fmtS(capDiff)}).` });
  } else if (capDiff > 0) {
    pill.className = "badge-up"; pill.textContent = `▲ SUBISTE +${capPct.toFixed(1)}%`;
    lines.push({ icon: "📈", text: `<strong>Subiste en capital:</strong> Mejoraste <span style="color:var(--green-bright);font-weight:700;">+${fmtS(capDiff)} (+${capPct.toFixed(1)}%)</span> frente a ${prevLabel}.` });
  } else {
    pill.className = "badge-down"; pill.textContent = `▼ BAJASTE ${capPct.toFixed(1)}%`;
    lines.push({ icon: "📉", text: `<strong>Bajaste en capital:</strong> Variaste <span style="color:var(--red);font-weight:700;">${fmtS(capDiff)} (${capPct.toFixed(1)}%)</span> frente a ${prevLabel}.` });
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
    let sug = `Ritmo diario de gasto: <strong>${fmtS(avg)}/día</strong>.`;
    if (horizon !== null) {
      if (curBal <= horizon && horizon > mStartBal) sug = `Aún faltan ${fmtS(horizon - curBal)} de ingresos netos para llegar a tu meta (${fmtS(horizon)}). Prioricen reducir ${tc.name}.`;
      else if (curBal <= horizon) sug = `Están debajo del horizonte (${fmtS(horizon)}). Toca frenar gastos secundarios y esperar ingresos.`;
      else if (prevExp > 0 && pExp < prevExp * 0.9) sug += ` ¡Bien! Gastan ${(((prevExp - pExp)/prevExp)*100).toFixed(0)}% menos que ${prevLabel}.`;
    } else if (pInc > pExp) sug += ` Están reteniendo el ${((1 - pExp/pInc)*100).toFixed(0)}% de sus ingresos.`;
    lines.push({ icon: "💡", text: `<strong>Sugerencia:</strong> ${sug}`, isSug: true });
  } else {
    lines.push({ icon: "💡", text: `<strong>Sugerencia:</strong> Sin gastos en ${label}. Toca <strong>+</strong> para anotar.`, isSug: true });
  }
  box.innerHTML = lines.map(l => `<div class="report-row ${l.isSug ? "suggestion" : ""}"><span class="report-icon">${l.icon}</span><div>${l.text}</div></div>`).join("");
}
