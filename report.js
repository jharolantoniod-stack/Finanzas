const fmtS = n => `S/ ${Number(n || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = ms => new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });

export function renderCapitalReport({ state, start, startBal, curBal, pInc, pExp, prevExp, label, prevLabel, periodExpMovs, stopLossLimit, curMonthSpend }) {
  const pill = document.getElementById("report-status-pill");
  const box = document.getElementById("report-lines");
  if (!pill || !box) return;

  const capDiff = curBal - startBal;
  const capPct = startBal > 0 ? (capDiff / startBal) * 100 : 0;
  const lines = [];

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

    const catT = {};
    periodExpMovs.forEach(m => { catT[m.catId] = (catT[m.catId] || 0) + Number(m.amount); });
    const topE = Object.entries(catT).sort((a, b) => b[1] - a[1])[0];
    const tc = state.categories.find(c => c.id === topE[0]) || { emoji: "📦", name: "Otros" };
    lines.push({ icon: tc.emoji, text: `<strong>Mayor peso del gasto:</strong> ${tc.name} representa el <strong>${(pExp > 0 ? (topE[1] / pExp) * 100 : 0).toFixed(0)}%</strong> (${fmtS(topE[1])}).` });

    const daysEl = Math.max(1, Math.ceil((Date.now() - start) / 86400000));
    const avg = pExp / daysEl;
    const now = new Date();
    const proj = (curMonthSpend / Math.max(1, now.getDate())) * new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

    let sug = `Ritmo diario de <strong>${fmtS(avg)}/día</strong>.`;
    if (stopLossLimit > 0 && curMonthSpend >= stopLossLimit) sug = `Superaron su Stop Loss (${fmtS(stopLossLimit)}). Sugerencia: frenar salidas y gustos hasta el cierre.`;
    else if (stopLossLimit > 0 && proj > stopLossLimit) sug += ` A este ritmo cerrarían el mes en ~${fmtS(proj)}, superando el Stop Loss (${fmtS(stopLossLimit)}). Moderen ${tc.name}.`;
    else if (prevExp > 0 && pExp < prevExp * 0.9) sug += ` ¡Excelente! Gastan ${(((prevExp - pExp) / prevExp) * 100).toFixed(0)}% menos que ${prevLabel}.`;
    else if (pInc > pExp) sug += ` Están reteniendo un ${((1 - pExp / pInc) * 100).toFixed(0)}% de sus ingresos.`;

    lines.push({ icon: "💡", text: `<strong>Sugerencia:</strong> ${sug}`, isSug: true });
  } else {
    lines.push({ icon: "💡", text: `<strong>Sugerencia:</strong> Aún no registran gastos en ${label}. Toca <strong>+</strong> para empezar.`, isSug: true });
  }

  box.innerHTML = lines.map(l => `<div class="report-row ${l.isSug ? "suggestion" : ""}"><span class="report-icon">${l.icon}</span><div>${l.text}</div></div>`).join("");
}
