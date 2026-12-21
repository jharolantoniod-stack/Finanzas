import { MACRO_GROUPS, fmtS, getPeriodRanges } from './charts.js';

const $ = id => document.getElementById(id);
const MONTHS_SHORT = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];

export function renderDonutTab(state, onCatClick) {
  const { start, end, title } = getPeriodRanges(state.timeframe, state.periodOffset);
  $("lbl-period-d").textContent = title;
  $("btn-next-d").style.opacity = state.periodOffset >= 0 ? "0.3" : "1";

  const movs = state.movements.filter(m => m.timestamp >= start && m.timestamp <= end);
  const expMovs = movs.filter(m => m.type === "expense");
  const incMovs = movs.filter(m => m.type === "income");
  const totalExp = expMovs.reduce((s, m) => s + Number(m.amount), 0);
  const totalInc = incMovs.reduce((s, m) => s + Number(m.amount), 0);

  const ut = {};
  expMovs.forEach(m => { const k = m.userName || "Usuario"; ut[k] = (ut[k] || 0) + Number(m.amount); });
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
    if (!buckets[k]) {
      buckets[k] = state.distMode === "cats"
        ? { id: c.id, label: `${c.emoji} ${c.name}`, color: c.color, val: 0, clickable: true }
        : { id: c.group, label: MACRO_GROUPS[c.group]?.name || c.group, color: MACRO_GROUPS[c.group]?.color || "#94a3b8", val: 0, clickable: false };
    }
    buckets[k].val += Number(m.amount);
  });

  const list = Object.values(buckets).sort((a, b) => b.val - a.val);
  if (state.donutMode === "inc" && totalInc > totalExp) list.push({ id: "_libre", label: "💚 Libre / Ahorrado", color: "#00e676", val: totalInc - totalExp, clickable: false });

  const svg = $("donut-svg"); svg.innerHTML = `<circle cx="21" cy="21" r="15.915" fill="transparent" stroke="var(--panel-2)" stroke-width="5.6"></circle>`;
  let off = 0; const svgDenom = state.donutMode === "inc" ? Math.max(totalInc, totalExp) : baseTotal;
  list.forEach(b => {
    const pct = svgDenom > 0 ? (b.val / svgDenom) * 100 : 0, c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("cx", "21"); c.setAttribute("cy", "21"); c.setAttribute("r", "15.915");
    c.setAttribute("fill", "transparent"); c.setAttribute("stroke", b.color); c.setAttribute("stroke-width", "5.6");
    c.setAttribute("stroke-dasharray", `${pct} ${100 - pct}`); c.setAttribute("stroke-dashoffset", String(-off));
    svg.appendChild(c); off += pct;
  });

  const dl = $("dist-list"); dl.innerHTML = list.length ? "" : `<div style="text-align:center;color:var(--muted);padding:16px;">Sin movimientos en este periodo</div>`;
  list.forEach(b => {
    const pct = baseTotal > 0 ? (b.val / baseTotal) * 100 : 0, row = document.createElement("div"); row.className = "cat-row";
    row.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;"><span>${b.label}</span><span class="tabular">${fmtS(b.val)} <span style="color:var(--cyan);">(${pct.toFixed(1)}%)</span></span></div><div class="discreet-track"><div class="discreet-fill" style="width:${Math.min(100, pct)}%;background:${b.color};"></div></div>`;
    if (b.clickable && state.distMode === "cats") row.onclick = () => onCatClick(b.id);
    dl.appendChild(row);
  });

  renderAnnualBars(state);
}

export function renderAnnualBars(state) {
  const grid = $("yr-bars-grid"), infoEl = $("yr-bar-info"), yrLbl = $("yr-title-lbl");
  if (!grid) return;
  const yr = state.annualYear || new Date().getFullYear();
  if (yrLbl) yrLbl.textContent = `📊 Comparativa ${yr} (Ene - Dic)`;

  const incM = Array(12).fill(0), expM = Array(12).fill(0);
  state.movements.forEach(m => {
    const d = new Date(m.timestamp);
    if (d.getFullYear() === yr) {
      if (m.type === "income") incM[d.getMonth()] += Number(m.amount);
      else expM[d.getMonth()] += Number(m.amount);
    }
  });
  const maxVal = Math.max(1, ...incM, ...expM);
  grid.innerHTML = "";

  MONTHS_SHORT.forEach((lbl, idx) => {
    const hi = Math.round((incM[idx] / maxVal) * 100), he = Math.round((expM[idx] / maxVal) * 100);
    const col = document.createElement("div"); col.className = "yr-col";
    col.innerHTML = `<div class="yr-bars"><div class="yr-bar" style="height:${hi}%;background:var(--green-bright);"></div><div class="yr-bar" style="height:${he}%;background:var(--red);"></div></div><div class="yr-lbl">${lbl[0]}</div>`;
    col.onclick = () => {
      const bal = incM[idx] - expM[idx];
      infoEl.innerHTML = `<strong>${lbl} ${yr}:</strong> <span style="color:var(--green-bright);">+${fmtS(incM[idx])}</span> · <span style="color:var(--red);">-${fmtS(expM[idx])}</span> · Ahorro: <strong style="color:${bal>=0?"var(--cyan)":"var(--red)"};">${fmtS(bal)}</strong>`;
    };
    grid.appendChild(col);
  });
  const totInc = incM.reduce((a,b)=>a+b,0), totExp = expM.reduce((a,b)=>a+b,0);
  if (infoEl && !infoEl.dataset.touched) {
    infoEl.innerHTML = `Año ${yr}: <span style="color:var(--green-bright);">+${fmtS(totInc)}</span> · <span style="color:var(--red);">-${fmtS(totExp)}</span> (toca un mes)`;
  }
}
