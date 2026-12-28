import { MACRO_GROUPS, fmtS, getPeriodRanges } from './charts.js';
import { drawDonutSvg } from './payments.js';

const $ = id => document.getElementById(id);
const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export function renderDonutTab(state, onCatClick) {
  const { start, end, title } = getPeriodRanges(state.timeframe, state.periodOffset);
  $("lbl-period-d").textContent = title;
  $("btn-next-d").style.opacity = state.periodOffset >= 0 ? "0.3" : "1";

  const movs = state.movements.filter(m => m.timestamp >= start && m.timestamp <= end);
  const expMovs = movs.filter(m => m.type === "expense"), incMovs = movs.filter(m => m.type === "income");
  const totalExp = expMovs.reduce((s, m) => s + Number(m.amount), 0), totalInc = incMovs.reduce((s, m) => s + Number(m.amount), 0);

  const ut = {}; expMovs.forEach(m => { const k = m.userName || "Usuario"; ut[k] = (ut[k] || 0) + Number(m.amount); });
  $("user-split-summary").innerHTML = Object.entries(ut).map(([u, v]) => `<span>👤 <strong>${u}:</strong> ${fmtS(v)} (${(totalExp ? v / totalExp * 100 : 0).toFixed(0)}%)</span>`).join("") || "<span>Sin gastos</span>";

  let baseTotal = totalExp, sourceMovs = expMovs;
  $("dist-center-lbl").textContent = "Gastado";
  if (state.donutMode === "all") { sourceMovs = movs; baseTotal = totalExp + totalInc; $("dist-center-lbl").textContent = "Flujo Total"; }
  else if (state.donutMode === "inc") { sourceMovs = expMovs; baseTotal = totalInc > 0 ? totalInc : totalExp; $("dist-center-lbl").textContent = "Ingresos"; }
  $("dist-total").textContent = fmtS(baseTotal);

  const buckets = {};
  sourceMovs.forEach(m => {
    const c = state.categories.find(x => x.id === m.catId) || { id: m.catId, emoji: "📦", name: "Otros", group: "secundario", color: "#94a3b8" };
    const k = state.distMode === "cats" ? c.id : c.group;
    if (!buckets[k]) buckets[k] = state.distMode === "cats" ? { id: c.id, label: `${c.emoji} ${c.name}`, color: c.color, val: 0, clickable: true } : { id: c.group, label: MACRO_GROUPS[c.group]?.name || c.group, color: MACRO_GROUPS[c.group]?.color || "#94a3b8", val: 0, clickable: false };
    buckets[k].val += Number(m.amount);
  });

  const list = Object.values(buckets).sort((a, b) => b.val - a.val);
  if (state.donutMode === "inc" && totalInc > totalExp) list.push({ id: "_libre", label: "💚 Libre / Ahorrado", color: "#00e676", val: totalInc - totalExp, clickable: false });
  drawDonutSvg($("donut-svg"), list, state.donutMode === "inc" ? Math.max(totalInc, totalExp) : baseTotal);

  const dl = $("dist-list"); dl.innerHTML = list.length ? "" : `<div style="text-align:center;color:var(--muted);padding:16px;">Sin movimientos en este periodo</div>`;
  list.forEach(b => {
    const pct = baseTotal > 0 ? (b.val / baseTotal) * 100 : 0, row = document.createElement("div"); row.className = "cat-row";
    row.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;"><span>${b.label}</span><span class="tabular">${fmtS(b.val)} <span style="color:var(--cyan);">(${pct.toFixed(1)}%)</span></span></div><div class="discreet-track"><div class="discreet-fill" style="width:${Math.min(100, pct)}%;background:${b.color};"></div></div>`;
    if (b.clickable && state.distMode === "cats") row.onclick = () => onCatClick(b.id);
    dl.appendChild(row);
  });
}

export function renderAnnualBars(state) {
  const box = $("yr-bars-grid"), info = $("yr-bar-info"), title = $("yr-title-lbl");
  if (!box || !info) return;
  const yr = state.annualYear || new Date().getFullYear();
  if (title) title.textContent = `📊 Comparativa ${yr} (Ene - Dic)`;

  const inc = Array(12).fill(0), exp = Array(12).fill(0);
  (state.movements || []).forEach(m => {
    const d = new Date(m.timestamp);
    if (d.getFullYear() !== yr) return;
    if (m.type === "income") inc[d.getMonth()] += Number(m.amount); else exp[d.getMonth()] += Number(m.amount);
  });
  const maxV = Math.max(1, ...inc, ...exp);
  box.innerHTML = "";
  MONTHS_SHORT.forEach((lbl, idx) => {
    const col = document.createElement("div"); col.className = "yr-col";
    const hI = Math.round((inc[idx] / maxV) * 100), hE = Math.round((exp[idx] / maxV) * 100);
    col.innerHTML = `<div class="yr-bars"><div class="yr-bar" style="height:${inc[idx]?Math.max(4,hI):0}%;background:var(--green-bright);"></div><div class="yr-bar" style="height:${exp[idx]?Math.max(4,hE):0}%;background:var(--red);"></div></div><div class="yr-lbl">${lbl[0]}</div>`;
    col.onclick = () => { info.innerHTML = `<strong>${lbl} ${yr}:</strong> <span style="color:var(--green-bright);">+${fmtS(inc[idx])}</span> · <span style="color:var(--red);">-${fmtS(exp[idx])}</span> · Balance: <strong>${fmtS(inc[idx]-exp[idx])}</strong>`; };
    box.appendChild(col);
  });
  const totI = inc.reduce((a,b)=>a+b,0), totE = exp.reduce((a,b)=>a+b,0);
  if (!info.dataset.touched) info.innerHTML = `Total ${yr}: <span style="color:var(--green-bright);">+${fmtS(totI)}</span> · <span style="color:var(--red);">-${fmtS(totE)}</span> (toca un mes)`;
}
