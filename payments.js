import { fmtS, getPeriodRanges } from './charts.js';

const $ = id => document.getElementById(id);
const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };

export const DEFAULT_PAY_METHODS = [
  { id: "efectivo", emoji: "💵", name: "Efectivo", kind: "debit", owner: "Ambos", creditLimit: 0, initialUsed: 0, paidOff: 0, color: "#089981" }
];

export function ensurePayMethods(state) {
  if (!Array.isArray(state.paymentMethods) || !state.paymentMethods.length) {
    state.paymentMethods = DEFAULT_PAY_METHODS.map(x => ({ ...x }));
  } else if (!state.paymentMethods.some(p => p.id === "efectivo")) {
    state.paymentMethods.unshift({ ...DEFAULT_PAY_METHODS[0] });
  }
  return state.paymentMethods;
}

export function getPayMethod(state, payId) {
  const list = ensurePayMethods(state);
  return list.find(p => p.id === (payId || "efectivo")) || list[0];
}

export function getCardStats(state, pm) {
  const cardMovs = (state.movements || []).filter(m => m.type === "expense" && (m.payId || "efectivo") === pm.id);
  const spent = cardMovs.reduce((s, m) => s + Number(m.amount || 0), 0);
  const paid = Number(pm.paidOff || 0);
  const initUsed = Math.max(0, Number(pm.initialUsed || 0));
  const used = Math.max(0, initUsed + spent - paid);
  const limit = Math.max(0, Number(pm.creditLimit || 0));
  const avail = limit - used;
  const pct = limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  return { cardMovs, spent, paid, initUsed, used, limit, avail, pct };
}

export function renderPaySettingsList(state, ctx) {
  const wrap = $("settings-pay-list");
  if (!wrap) return;
  const list = ensurePayMethods(state);
  wrap.innerHTML = "";
  list.forEach(pm => {
    const isCr = pm.kind === "credit";
    const box = document.createElement("div");
    box.className = "pay-card-box";
    if (isCr) {
      const st = getCardStats(state, pm);
      const col = st.pct >= 85 ? "var(--red)" : st.pct >= 60 ? "var(--amber)" : "var(--green-bright)";
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div style="font-size:13px;"><span style="font-size:17px;margin-right:5px;">${pm.emoji}</span><strong>${pm.name}</strong> <span style="font-size:10.5px;color:var(--muted);">· Crédito · ${pm.owner||"Ambos"}</span></div>
          <div style="display:flex;gap:5px;"><button class="btn btn-green btn-sm btn-abonar">💸 Abonar</button><button class="btn btn-ghost btn-sm btn-edit-pm">✎</button></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;margin-top:6px;" class="tabular">
          <span>Consumido: <strong style="color:${col};">${fmtS(st.used)}</strong></span>
          <span>Disp.: <strong style="color:var(--cyan);">${fmtS(st.avail)}</strong> / ${fmtS(st.limit)}</span>
        </div>
        <div class="progress-track" style="height:4px;margin-top:5px;"><div class="progress-fill" style="width:${st.pct}%;background:${col};"></div></div>`;
      box.querySelector(".btn-abonar").onclick = () => openPayCardModal(pm, state, ctx);
    } else {
      const label = pm.id === "efectivo" ? "Por defecto" : (pm.owner || "Ambos");
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div style="font-size:13px;"><span style="font-size:17px;margin-right:5px;">${pm.emoji}</span><strong>${pm.name}</strong> <span style="font-size:10.5px;color:var(--muted);">· Débito/Efect. · ${label}</span></div>
          <button class="btn btn-ghost btn-sm btn-edit-pm">✎</button>
        </div>`;
    }
    box.querySelector(".btn-edit-pm").onclick = () => openPayModal(pm, state, ctx);
    wrap.appendChild(box);
  });
}

export function openPayModal(ex, state, ctx) {
  if (!$("modal-pay")) return;
  const list = ensurePayMethods(state);
  const toggleCr = () => $("pm-credit-fields")?.classList.toggle("hidden", $("pm-kind").value !== "credit");
  $("pm-modal-title").textContent = ex ? "✏️ Editar Método de Pago" : "💳 Nuevo Método de Pago";
  $("pm-emoji").value = ex ? ex.emoji : "💳";
  $("pm-name").value = ex ? ex.name : "";
  $("pm-kind").value = ex ? ex.kind : "debit";
  $("pm-owner").value = ex ? (ex.owner || "Ambos") : "Ambos";
  $("pm-color").value = ex ? (ex.color || "#38bdf8") : "#38bdf8";
  $("pm-limit").value = ex ? (ex.creditLimit || "") : "";
  $("pm-used").value = ex ? (ex.initialUsed || "") : "";
  $("pm-kind").onchange = toggleCr;
  toggleCr();

  const canDel = ex && ex.id !== "efectivo";
  $("btn-del-pm")?.classList.toggle("hidden", !canDel);
  on("btn-close-pm", () => $("modal-pay").classList.add("hidden"));
  on("btn-del-pm", async () => {
    if (!canDel) return;
    state.paymentMethods = list.filter(x => x.id !== ex.id);
    $("modal-pay").classList.add("hidden");
    await ctx.saveConfig(); ctx.toast("🗑️ Método eliminado");
  });
  on("btn-save-pm", async () => {
    const name = $("pm-name").value.trim(), kind = $("pm-kind").value;
    if (!name) return ctx.toast("Escribe un nombre");
    const obj = {
      id: ex ? ex.id : "pm_" + Date.now(),
      emoji: $("pm-emoji").value.trim() || (kind === "credit" ? "💳" : "🏦"),
      name, kind, owner: $("pm-owner").value || "Ambos",
      color: $("pm-color").value || "#38bdf8",
      creditLimit: kind === "credit" ? Math.max(0, Number($("pm-limit").value || 0)) : 0,
      initialUsed: kind === "credit" ? Math.max(0, Number($("pm-used").value || 0)) : 0,
      paidOff: ex ? Number(ex.paidOff || 0) : 0
    };
    if (ex) { const i = list.findIndex(x => x.id === ex.id); if (i >= 0) list[i] = obj; }
    else list.push(obj);
    state.paymentMethods = list;
    $("modal-pay").classList.add("hidden");
    await ctx.saveConfig(); ctx.toast("✅ Método de pago guardado");
  });
  $("modal-pay").style.zIndex = "105";
  $("modal-pay").classList.remove("hidden");
}

function openPayCardModal(pm, state, ctx) {
  if (!$("modal-pay-card")) return;
  const st = getCardStats(state, pm);
  $("pc-title").textContent = `💸 Abonar a ${pm.emoji} ${pm.name}`;
  $("pc-info").textContent = `Consumido actual: ${fmtS(st.used)} · Disponible: ${fmtS(st.avail)}`;
  $("pc-amount").value = "";
  on("btn-close-pc", () => $("modal-pay-card").classList.add("hidden"));
  on("btn-save-pc", async () => {
    const amt = Math.max(0, Number($("pc-amount").value || 0));
    if (amt <= 0) return ctx.toast("Ingresa un monto válido");
    const i = ensurePayMethods(state).findIndex(x => x.id === pm.id);
    if (i >= 0) state.paymentMethods[i].paidOff = Number(state.paymentMethods[i].paidOff || 0) + amt;
    $("modal-pay-card").classList.add("hidden");
    await ctx.saveConfig(); ctx.toast(`✅ Abono de ${fmtS(amt)} liberó línea en ${pm.name}`);
  });
  $("modal-pay-card").style.zIndex = "106";
  $("modal-pay-card").classList.remove("hidden");
  setTimeout(() => $("pc-amount")?.focus(), 100);
}

export function openPickPayModal(title, amount, state, onChoose) {
  if (!$("modal-pick-pay")) { onChoose("efectivo"); return; }
  $("pp-title").textContent = `¿Con qué pagaste "${title}" (${fmtS(amount)})?`;
  const box = $("pp-options"); box.innerHTML = "";
  ensurePayMethods(state).forEach(pm => {
    const b = document.createElement("button"); b.type = "button";
    b.className = "btn btn-ghost";
    b.style.cssText = `justify-content:flex-start;border-left:4px solid ${pm.color||"var(--cyan)"};`;
    const sub = pm.kind === "credit" ? `Disp. ${fmtS(getCardStats(state, pm).avail)}` : "Débito / Efect.";
    b.innerHTML = `<span style="font-size:18px;">${pm.emoji}</span><span style="flex:1;text-align:left;"><strong>${pm.name}</strong><br/><span style="font-size:10.5px;color:var(--muted);">${sub}</span></span>`;
    b.onclick = () => { $("modal-pick-pay").classList.add("hidden"); onChoose(pm.id); };
    box.appendChild(b);
  });
  on("btn-close-pp", () => $("modal-pick-pay").classList.add("hidden"));
  $("modal-pick-pay").style.zIndex = "107";
  $("modal-pick-pay").classList.remove("hidden");
}

function drawDonutSvg(svg, rows, denom) {
  svg.innerHTML = `<circle cx="21" cy="21" r="15.915" fill="transparent" stroke="var(--panel-2)" stroke-width="5.6"></circle>`;
  let off = 0;
  rows.forEach(b => {
    if (b.val <= 0 || denom <= 0) return;
    const pct = (b.val / denom) * 100;
    const ci = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    ci.setAttribute("cx", "21"); ci.setAttribute("cy", "21"); ci.setAttribute("r", "15.915");
    ci.setAttribute("fill", "transparent"); ci.setAttribute("stroke", b.color); ci.setAttribute("stroke-width", "5.6");
    ci.setAttribute("stroke-dasharray", `${pct} ${100 - pct}`); ci.setAttribute("stroke-dashoffset", String(-off));
    svg.appendChild(ci); off += pct;
  });
}

export function renderPayDonutSection(state, onCatClick) {
  const sumBox = $("pay-summary-totals"), chipsBox = $("pay-donut-chips"), svg = $("pay-donut-svg"), listEl = $("pay-donut-list");
  if (!sumBox || !svg || !listEl) return;

  const { start, end } = getPeriodRanges(state.timeframe, state.periodOffset);
  const exp = (state.movements || []).filter(m => m.type === "expense" && m.timestamp >= start && m.timestamp <= end);
  const methods = ensurePayMethods(state);

  let debSum = 0, credSum = 0;
  exp.forEach(m => { const pm = getPayMethod(state, m.payId); if (pm.kind === "credit") credSum += Number(m.amount); else debSum += Number(m.amount); });
  const crCards = methods.filter(p => p.kind === "credit");
  const totLim = crCards.reduce((a, p) => a + Number(p.creditLimit || 0), 0);
  const totUsed = crCards.reduce((a, p) => a + getCardStats(state, p).used, 0);

  sumBox.innerHTML = `
    <div class="kpi-box"><div class="kpi-label">💵 Débito / Efect.</div><div class="kpi-val tabular" style="color:var(--green-bright);">${fmtS(debSum)}</div></div>
    <div class="kpi-box"><div class="kpi-label">💳 Crédito (Periodo)</div><div class="kpi-val tabular" style="color:var(--amber);">${fmtS(credSum)}</div></div>
    ${crCards.length ? `<div style="grid-column:1/-1;font-size:11px;color:var(--muted);text-align:center;" class="tabular">Línea total crédito usada: <strong style="color:var(--text);">${fmtS(totUsed)}</strong> / ${fmtS(totLim)} (Disp.: <strong style="color:var(--cyan);">${fmtS(totLim - totUsed)}</strong>)</div>` : ""}`;

  const curFilter = state.payDonutFilter || "all";
  if (curFilter !== "all" && !methods.some(p => p.id === curFilter)) state.payDonutFilter = "all";
  const activeF = state.payDonutFilter || "all";

  chipsBox.innerHTML = "";
  const allChip = document.createElement("button");
  allChip.className = `chip ${activeF === "all" ? "active" : ""}`;
  allChip.textContent = "Todos (Métodos)";
  allChip.onclick = () => { state.payDonutFilter = "all"; renderPayDonutSection(state, onCatClick); };
  chipsBox.appendChild(allChip);
  methods.forEach(pm => {
    const ch = document.createElement("button");
    ch.className = `chip ${activeF === pm.id ? "active" : ""}`;
    ch.style.color = activeF === pm.id ? pm.color : "";
    ch.textContent = `${pm.emoji} ${pm.name}`;
    ch.onclick = () => { state.payDonutFilter = pm.id; renderPayDonutSection(state, onCatClick); };
    chipsBox.appendChild(ch);
  });

  const activePm = activeF === "all" ? null : getPayMethod(state, activeF);

  // DONA INDEPENDIENTE DE TARJETA DE CRÉDITO (Saldo inicial + consumos - abonos + disponible)
  if (activePm && activePm.kind === "credit") {
    const st = getCardStats(state, activePm);
    const col = st.pct >= 85 ? "var(--red)" : st.pct >= 60 ? "var(--amber)" : "var(--green-bright)";
    const denom = Math.max(st.limit, st.used);
    $("pay-donut-center-lbl").textContent = "Consumido";
    $("pay-donut-total").textContent = fmtS(st.used);

    const rows = [];
    const remInit = Math.max(0, st.initUsed - st.paid);
    if (st.paid > st.initUsed && st.used > 0) {
      rows.push({ id: "_used", label: "💳 Consumo actual neto", sub: `Abonos: -${fmtS(st.paid)}`, color: "#f59e0b", val: st.used, clickable: false });
    } else {
      if (remInit > 0) {
        rows.push({ id: "_init", label: "📌 Saldo consumido inicial", sub: st.paid > 0 ? `Abonado: -${fmtS(st.paid)}` : "Base", color: "#f59e0b", val: remInit, clickable: false });
      }
      const catBuckets = {};
      st.cardMovs.forEach(m => {
        const c = state.categories.find(x => x.id === m.catId) || { id: m.catId, emoji: "📦", name: "Otros", color: "#94a3b8" };
        if (!catBuckets[c.id]) catBuckets[c.id] = { id: c.id, label: `${c.emoji} ${c.name}`, sub: "", color: c.color || "#94a3b8", val: 0, clickable: true };
        catBuckets[c.id].val += Number(m.amount);
      });
      Object.values(catBuckets).sort((a, b) => b.val - a.val).forEach(r => rows.push(r));
    }
    if (st.avail > 0) {
      rows.push({ id: "_avail", label: "✅ Saldo disponible", sub: `de ${fmtS(st.limit)}`, color: "#089981", val: st.avail, clickable: false });
    }

    drawDonutSvg(svg, rows, denom);

    const infoCard = document.createElement("div");
    infoCard.className = "pay-card-box";
    infoCard.style.cssText = "background:var(--bg);margin-bottom:8px;";
    infoCard.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-bottom:5px;" class="tabular">
        <span>Consumido: <strong style="color:${col};">${fmtS(st.used)}</strong> (${st.pct.toFixed(1)}%)</span>
        <span>Queda: <strong style="color:var(--cyan);">${fmtS(st.avail)}</strong></span>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:10.5px;color:var(--muted);" class="tabular">
        <span>Línea: ${fmtS(st.limit)}${st.paid > 0 ? ` · Abonado: ${fmtS(st.paid)}` : ""}</span>
        <span>Inicial: ${fmtS(st.initUsed)}</span>
      </div>
      <div class="progress-track" style="height:4px;margin-top:6px;"><div class="progress-fill" style="width:${st.pct}%;background:${col};"></div></div>`;

    listEl.innerHTML = "";
    listEl.appendChild(infoCard);
    if (!rows.length) {
      listEl.innerHTML += `<div style="text-align:center;color:var(--muted);padding:12px;font-size:12px;">Sin línea ni consumos registrados</div>`;
      return;
    }
    rows.forEach(b => {
      const pct = denom > 0 ? (b.val / denom) * 100 : 0, row = document.createElement("div"); row.className = "cat-row";
      row.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;"><span>${b.label}${b.sub?` <span style="font-size:10px;color:var(--muted);">(${b.sub})</span>`:""}</span><span class="tabular">${fmtS(b.val)} <span style="color:var(--cyan);">(${pct.toFixed(1)}%)</span></span></div><div class="discreet-track"><div class="discreet-fill" style="width:${Math.min(100, pct)}%;background:${b.color};"></div></div>`;
      if (b.clickable) row.onclick = () => onCatClick(b.id);
      listEl.appendChild(row);
    });
    return;
  }

  // VISTA "TODOS (MÉTODOS)" O DÉBITO / EFECTIVO
  const scoped = activeF === "all" ? exp : exp.filter(m => (m.payId || "efectivo") === activeF);
  const total = scoped.reduce((s, m) => s + Number(m.amount), 0);
  $("pay-donut-center-lbl").textContent = activeF === "all" ? "Por Método" : activePm.name;
  $("pay-donut-total").textContent = fmtS(total);

  const buckets = {};
  scoped.forEach(m => {
    if (activeF === "all") {
      const pm = getPayMethod(state, m.payId);
      if (!buckets[pm.id]) {
        let sub = pm.kind === "credit" ? `Cons.: ${fmtS(getCardStats(state, pm).used)} · Disp.: ${fmtS(getCardStats(state, pm).avail)}` : "Déb./Efect.";
        buckets[pm.id] = { id: pm.id, label: `${pm.emoji} ${pm.name}`, sub, color: pm.color || "#38bdf8", val: 0 };
      }
      buckets[pm.id].val += Number(m.amount);
    } else {
      const c = state.categories.find(x => x.id === m.catId) || { id: m.catId, emoji: "📦", name: "Otros", color: "#94a3b8" };
      if (!buckets[c.id]) buckets[c.id] = { id: c.id, label: `${c.emoji} ${c.name}`, sub: "", color: c.color || "#94a3b8", val: 0 };
      buckets[c.id].val += Number(m.amount);
    }
  });

  // Mostrar también tarjetas de crédito con saldo inicial aunque aún no tengan gastos en este periodo
  if (activeF === "all") {
    crCards.forEach(pm => {
      if (!buckets[pm.id]) {
        const st = getCardStats(state, pm);
        if (st.used > 0) {
          buckets[pm.id] = { id: pm.id, label: `${pm.emoji} ${pm.name}`, sub: `Cons.: ${fmtS(st.used)} · Disp.: ${fmtS(st.avail)}`, color: pm.color || "#f59e0b", val: 0 };
        }
      }
    });
  }

  const rows = Object.values(buckets).sort((a, b) => b.val - a.val);
  drawDonutSvg(svg, rows, total);

  listEl.innerHTML = rows.length ? "" : `<div style="text-align:center;color:var(--muted);padding:12px;font-size:12px;">Sin gastos registrados con este filtro</div>`;
  rows.forEach(b => {
    const pct = total > 0 ? (b.val / total) * 100 : 0, row = document.createElement("div"); row.className = "cat-row";
    row.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;gap:6px;"><span>${b.label}${b.sub?`<br/><span style="font-size:10px;font-weight:400;color:var(--muted);">${b.sub}</span>`:""}</span><span class="tabular" style="white-space:nowrap;">${fmtS(b.val)} <span style="color:var(--cyan);">(${pct.toFixed(1)}%)</span></span></div><div class="discreet-track"><div class="discreet-fill" style="width:${Math.min(100, pct)}%;background:${b.color};"></div></div>`;
    row.onclick = () => { if (activeF === "all") { state.payDonutFilter = b.id; renderPayDonutSection(state, onCatClick); } else onCatClick(b.id); };
    listEl.appendChild(row);
  });
}
