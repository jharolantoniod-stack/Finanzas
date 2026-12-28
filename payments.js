import { fmtS, getPeriodRanges } from './charts.js';

const $ = id => document.getElementById(id);
const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
const pad = n => String(n).padStart(2, "0");

export const DEFAULT_PAY_METHODS = [
  { id: "efectivo", emoji: "💵", name: "Efectivo", kind: "debit", owner: "Ambos", creditLimit: 0, initialUsed: 0, paidOff: 0, payDay: null, color: "#089981" }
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

export function getNextDueDateFromDay(dayNum, fromNextMonth = false) {
  const dNum = Math.min(31, Math.max(1, Math.round(Number(dayNum))));
  const now = new Date();
  let y = now.getFullYear(), m = now.getMonth() + (fromNextMonth ? 1 : 0);
  if (m > 11) { y++; m -= 12; }
  const makeDate = (yr, mo) => `${yr}-${pad(mo + 1)}-${pad(Math.min(dNum, new Date(yr, mo + 1, 0).getDate()))}`;
  const candidate = makeDate(y, m);
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (!fromNextMonth && candidate < today) {
    m++; if (m > 11) { y++; m = 0; }
    return makeDate(y, m);
  }
  return candidate;
}

function diffDays(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number), due = new Date(y, m - 1, d).getTime();
  const n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.round((due - today) / 86400000);
}

export function getCardDueInfo(pm, state) {
  const linked = (state.scheduled || []).find(s => s.isCardBill && s.cardPayId === pm.id && s.active !== false);
  const dueDate = linked ? linked.dueDate : (pm.payDay ? getNextDueDateFromDay(pm.payDay) : null);
  if (!dueDate) return null;
  const diff = diffDays(dueDate), ddmm = dueDate.split("-").reverse().slice(0, 2).join("/");
  if (diff < 0) return { dueDate, diff, linked, col: "var(--red)", txt: `🚨 Vencido ${Math.abs(diff)}d (${ddmm})` };
  if (diff === 0) return { dueDate, diff, linked, col: "var(--red)", txt: `⏰ ¡Último día HOY!` };
  if (diff <= 3) return { dueDate, diff, linked, col: "var(--amber)", txt: `⏳ Faltan ${diff}d (${ddmm})` };
  return { dueDate, diff, linked, col: "var(--cyan)", txt: `🗓️ Faltan ${diff}d (${ddmm})` };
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

export function drawDonutSvg(svg, rows, denom) {
  const cx = 21, cy = 21, r = 15.915;
  svg.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="var(--panel-2)" stroke-width="5.6"></circle>`;
  const valid = rows.filter(b => b.val > 0 && denom > 0);
  if (!valid.length) return;
  if (valid.length === 1 && valid[0].val >= denom * 0.999) {
    const ci = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    ci.setAttribute("cx", cx); ci.setAttribute("cy", cy); ci.setAttribute("r", r);
    ci.setAttribute("fill", "transparent"); ci.setAttribute("stroke", valid[0].color); ci.setAttribute("stroke-width", "5.6");
    svg.appendChild(ci); return;
  }
  let angle = 0;
  valid.forEach(b => {
    const sweep = Math.min(359.99, (b.val / denom) * 360);
    const a1 = angle * Math.PI / 180, a2 = (angle + sweep) * Math.PI / 180;
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", `M ${x1.toFixed(4)} ${y1.toFixed(4)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x2.toFixed(4)} ${y2.toFixed(4)}`);
    p.setAttribute("fill", "transparent"); p.setAttribute("stroke", b.color); p.setAttribute("stroke-width", "5.6");
    svg.appendChild(p);
    angle += sweep;
  });
}

export function renderPaySettingsList(state, ctx) {
  const wrap = $("settings-pay-list"); if (!wrap) return;
  const list = ensurePayMethods(state); wrap.innerHTML = "";
  list.forEach(pm => {
    const isCr = pm.kind === "credit", box = document.createElement("div"); box.className = "pay-card-box";
    if (isCr) {
      const st = getCardStats(state, pm), due = getCardDueInfo(pm, state);
      const col = st.pct >= 85 ? "var(--red)" : st.pct >= 60 ? "var(--amber)" : "var(--green-bright)";
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div style="font-size:13px;"><span style="font-size:17px;margin-right:5px;">${pm.emoji}</span><strong>${pm.name}</strong> <span style="font-size:10.5px;color:var(--muted);">· Crédito · ${pm.owner||"Ambos"}</span></div>
          <div style="display:flex;gap:5px;"><button class="btn btn-green btn-sm btn-abonar">💸 Abonar</button><button class="btn btn-ghost btn-sm btn-edit-pm">✎</button></div>
        </div>
        ${due ? `<div style="font-size:11px;font-weight:700;color:${due.col};margin-top:4px;">${due.txt}</div>` : ""}
        <div style="display:flex;justify-content:space-between;font-size:11px;margin-top:5px;" class="tabular">
          <span>Consumido: <strong style="color:${col};">${fmtS(st.used)}</strong></span>
          <span>Disp.: <strong style="color:var(--cyan);">${fmtS(st.avail)}</strong> / ${fmtS(st.limit)}</span>
        </div>
        <div class="progress-track" style="height:4px;margin-top:5px;"><div class="progress-fill" style="width:${st.pct}%;background:${col};"></div></div>`;
      box.querySelector(".btn-abonar").onclick = () => openPayCardModal(pm, state, ctx, due?.linked || null);
    } else {
      const label = pm.id === "efectivo" ? "Por defecto" : (pm.owner || "Ambos");
      box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;"><div style="font-size:13px;"><span style="font-size:17px;margin-right:5px;">${pm.emoji}</span><strong>${pm.name}</strong> <span style="font-size:10.5px;color:var(--muted);">· Débito/Efect. · ${label}</span></div><button class="btn btn-ghost btn-sm btn-edit-pm">✎</button></div>`;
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
  $("pm-emoji").value = ex ? ex.emoji : "💳"; $("pm-name").value = ex ? ex.name : "";
  $("pm-kind").value = ex ? ex.kind : "debit"; $("pm-owner").value = ex ? (ex.owner || "Ambos") : "Ambos";
  $("pm-color").value = ex ? (ex.color || "#38bdf8") : "#38bdf8";
  $("pm-limit").value = ex ? (ex.creditLimit || "") : ""; $("pm-used").value = ex ? (ex.initialUsed || "") : "";
  if ($("pm-pay-day")) $("pm-pay-day").value = ex && ex.payDay ? ex.payDay : "";
  $("pm-kind").onchange = toggleCr; toggleCr();

  const canDel = ex && ex.id !== "efectivo";
  $("btn-del-pm")?.classList.toggle("hidden", !canDel);
  on("btn-close-pm", () => $("modal-pay").classList.add("hidden"));
  on("btn-del-pm", async () => {
    if (!canDel) return;
    const linked = (state.scheduled || []).find(s => s.isCardBill && s.cardPayId === ex.id);
    if (linked) await ctx.deleteSched(linked.id);
    state.paymentMethods = list.filter(x => x.id !== ex.id);
    $("modal-pay").classList.add("hidden");
    await ctx.saveConfig(); ctx.toast("🗑️ Método eliminado");
  });
  on("btn-save-pm", async () => {
    const name = $("pm-name").value.trim(), kind = $("pm-kind").value;
    if (!name) return ctx.toast("Escribe un nombre");
    const rawDay = Number($("pm-pay-day")?.value || 0);
    const payDay = kind === "credit" && rawDay >= 1 && rawDay <= 31 ? Math.round(rawDay) : null;
    const id = ex ? ex.id : "pm_" + Date.now();
    const obj = {
      id, emoji: $("pm-emoji").value.trim() || (kind === "credit" ? "💳" : "🏦"), name, kind,
      owner: $("pm-owner").value || "Ambos", color: $("pm-color").value || "#38bdf8",
      creditLimit: kind === "credit" ? Math.max(0, Number($("pm-limit").value || 0)) : 0,
      initialUsed: kind === "credit" ? Math.max(0, Number($("pm-used").value || 0)) : 0,
      paidOff: ex ? Number(ex.paidOff || 0) : 0, payDay
    };
    if (ex) { const i = list.findIndex(x => x.id === ex.id); if (i >= 0) list[i] = obj; } else list.push(obj);
    state.paymentMethods = list;
    $("modal-pay").classList.add("hidden");
    await ctx.saveConfig();

    const linked = (state.scheduled || []).find(s => s.isCardBill && s.cardPayId === id);
    if (kind === "credit" && payDay) {
      const st = getCardStats(state, obj);
      await ctx.saveSched({
        kind: "pay", isCardBill: true, cardPayId: id, title: `Abonar tarjeta ${name}`,
        amount: Number(st.used.toFixed(2)), dueDate: getNextDueDateFromDay(payDay),
        catId: "otros", freq: "monthly", paidCount: linked ? (linked.paidCount || 0) : 0, active: true
      }, linked ? linked.id : null);
    } else if (linked) {
      await ctx.deleteSched(linked.id);
    }
    ctx.toast("✅ Método de pago guardado");
  });
  $("modal-pay").style.zIndex = "105"; $("modal-pay").classList.remove("hidden");
}

export function openPayCardModal(pm, state, ctx, linkedSched = null) {
  if (!$("modal-pay-card")) return;
  const st = getCardStats(state, pm);
  $("pc-title").textContent = `💸 Abonar a ${pm.emoji} ${pm.name}`;
  $("pc-info").textContent = `Consumido actual: ${fmtS(st.used)} · Disponible: ${fmtS(st.avail)}`;
  $("pc-amount").value = st.used > 0 ? st.used.toFixed(2) : "";
  const advWrap = $("pc-adv-wrap"), advChk = $("pc-adv-sched");
  if (advWrap && advChk) { advWrap.classList.toggle("hidden", !linkedSched); advChk.checked = Boolean(linkedSched); }

  on("btn-close-pc", () => $("modal-pay-card").classList.add("hidden"));
  on("btn-save-pc", async () => {
    const amt = Math.max(0, Number($("pc-amount").value || 0));
    if (amt <= 0) return ctx.toast("Ingresa un monto válido");
    const i = ensurePayMethods(state).findIndex(x => x.id === pm.id);
    if (i >= 0) state.paymentMethods[i].paidOff = Number(state.paymentMethods[i].paidOff || 0) + amt;
    $("modal-pay-card").classList.add("hidden");
    await ctx.saveConfig();
    if (linkedSched && advChk?.checked) {
      const nextDate = getNextDueDateFromDay(pm.payDay || Number(linkedSched.dueDate.split("-")[2]), true);
      const newSt = getCardStats(state, state.paymentMethods[i]);
      await ctx.saveSched({ ...linkedSched, amount: Number(newSt.used.toFixed(2)), dueDate: nextDate, paidCount: (linkedSched.paidCount || 0) + 1, active: true }, linkedSched.id);
    }
    ctx.toast(`✅ Abono de ${fmtS(amt)} liberó línea en ${pm.name}`);
  });
  $("modal-pay-card").style.zIndex = "106"; $("modal-pay-card").classList.remove("hidden");
  setTimeout(() => $("pc-amount")?.focus(), 100);
}

export function openPickPayModal(title, amount, state, onChoose) {
  if (!$("modal-pick-pay")) { onChoose("efectivo"); return; }
  $("pp-title").textContent = `¿Con qué pagaste "${title}" (${fmtS(amount)})?`;
  const box = $("pp-options"); box.innerHTML = "";
  ensurePayMethods(state).forEach(pm => {
    const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-ghost";
    b.style.cssText = `justify-content:flex-start;border-left:4px solid ${pm.color||"var(--cyan)"};`;
    const sub = pm.kind === "credit" ? `Disp. ${fmtS(getCardStats(state, pm).avail)}` : "Débito / Efect.";
    b.innerHTML = `<span style="font-size:18px;">${pm.emoji}</span><span style="flex:1;text-align:left;"><strong>${pm.name}</strong><br/><span style="font-size:10.5px;color:var(--muted);">${sub}</span></span>`;
    b.onclick = () => { $("modal-pick-pay").classList.add("hidden"); onChoose(pm.id); };
    box.appendChild(b);
  });
  on("btn-close-pp", () => $("modal-pick-pay").classList.add("hidden"));
  $("modal-pick-pay").style.zIndex = "107"; $("modal-pick-pay").classList.remove("hidden");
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
  const allChip = document.createElement("button"); allChip.className = `chip ${activeF === "all" ? "active" : ""}`; allChip.textContent = "Todos (Métodos)";
  allChip.onclick = () => { state.payDonutFilter = "all"; renderPayDonutSection(state, onCatClick); }; chipsBox.appendChild(allChip);
  methods.forEach(pm => {
    const ch = document.createElement("button"); ch.className = `chip ${activeF === pm.id ? "active" : ""}`;
    ch.style.color = activeF === pm.id ? pm.color : ""; ch.textContent = `${pm.emoji} ${pm.name}`;
    ch.onclick = () => { state.payDonutFilter = pm.id; renderPayDonutSection(state, onCatClick); }; chipsBox.appendChild(ch);
  });

  const activePm = activeF === "all" ? null : getPayMethod(state, activeF);

  if (activePm && activePm.kind === "credit") {
    const st = getCardStats(state, activePm), due = getCardDueInfo(activePm, state);
    const col = st.pct >= 85 ? "var(--red)" : st.pct >= 60 ? "var(--amber)" : "var(--green-bright)";
    const denom = Math.max(st.limit, st.used);
    $("pay-donut-center-lbl").textContent = "Consumido"; $("pay-donut-total").textContent = fmtS(st.used);

    const rows = [], remInit = Math.max(0, st.initUsed - st.paid);
    if (st.paid > st.initUsed && st.used > 0) {
      rows.push({ id: "_used", label: "💳 Consumo actual neto", sub: `Abonos: -${fmtS(st.paid)}`, color: "#f59e0b", val: st.used, clickable: false });
    } else {
      if (remInit > 0) rows.push({ id: "_init", label: "📌 Saldo consumido inicial", sub: st.paid > 0 ? `Abonado: -${fmtS(st.paid)}` : "Base", color: "#f59e0b", val: remInit, clickable: false });
      const cb = {};
      st.cardMovs.forEach(m => { const c = state.categories.find(x => x.id === m.catId) || { id: m.catId, emoji: "📦", name: "Otros", color: "#94a3b8" }; if (!cb[c.id]) cb[c.id] = { id: c.id, label: `${c.emoji} ${c.name}`, sub: "", color: c.color || "#94a3b8", val: 0, clickable: true }; cb[c.id].val += Number(m.amount); });
      Object.values(cb).sort((a, b) => b.val - a.val).forEach(r => rows.push(r));
    }
    if (st.avail > 0) rows.push({ id: "_avail", label: "✅ Saldo disponible", sub: `de ${fmtS(st.limit)}`, color: "#089981", val: st.avail, clickable: false });
    drawDonutSvg(svg, rows, denom);

    const infoCard = document.createElement("div"); infoCard.className = "pay-card-box"; infoCard.style.cssText = "background:var(--bg);margin-bottom:8px;";
    infoCard.innerHTML = `
      ${due ? `<div style="font-size:11.5px;font-weight:800;color:${due.col};margin-bottom:5px;">${due.txt}</div>` : ""}
      <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:5px;" class="tabular"><span>Consumido: <strong style="color:${col};">${fmtS(st.used)}</strong> (${st.pct.toFixed(1)}%)</span><span>Queda: <strong style="color:var(--cyan);">${fmtS(st.avail)}</strong></span></div>
      <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted);" class="tabular"><span>Línea: ${fmtS(st.limit)}${st.paid>0?` · Abonado: ${fmtS(st.paid)}`:""}</span><span>Inicial: ${fmtS(st.initUsed)}</span></div>
      <div class="progress-track" style="height:4px;margin-top:6px;"><div class="progress-fill" style="width:${st.pct}%;background:${col};"></div></div>`;
    listEl.innerHTML = ""; listEl.appendChild(infoCard);
    if (!rows.length) { listEl.innerHTML += `<div style="text-align:center;color:var(--muted);padding:12px;font-size:12px;">Sin línea ni consumos</div>`; return; }
    rows.forEach(b => {
      const pct = denom > 0 ? (b.val / denom) * 100 : 0, row = document.createElement("div"); row.className = "cat-row";
      row.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;"><span>${b.label}${b.sub?` <span style="font-size:10px;color:var(--muted);">(${b.sub})</span>`:""}</span><span class="tabular">${fmtS(b.val)} <span style="color:var(--cyan);">(${pct.toFixed(1)}%)</span></span></div><div class="discreet-track"><div class="discreet-fill" style="width:${Math.min(100, pct)}%;background:${b.color};"></div></div>`;
      if (b.clickable) row.onclick = () => onCatClick(b.id); listEl.appendChild(row);
    });
    return;
  }

  const scoped = activeF === "all" ? exp : exp.filter(m => (m.payId || "efectivo") === activeF);
  const total = scoped.reduce((s, m) => s + Number(m.amount), 0);
  $("pay-donut-center-lbl").textContent = activeF === "all" ? "Por Método" : activePm.name;
  $("pay-donut-total").textContent = fmtS(total);

  const buckets = {};
  scoped.forEach(m => {
    if (activeF === "all") {
      const pm = getPayMethod(state, m.payId);
      if (!buckets[pm.id]) {
        const due = pm.kind === "credit" ? getCardDueInfo(pm, state) : null;
        const sub = pm.kind === "credit" ? `Cons.: ${fmtS(getCardStats(state, pm).used)} · Disp.: ${fmtS(getCardStats(state, pm).avail)}${due?` · ${due.txt}`:""}` : "Déb./Efect.";
        buckets[pm.id] = { id: pm.id, label: `${pm.emoji} ${pm.name}`, sub, color: pm.color || "#38bdf8", val: 0 };
      }
      buckets[pm.id].val += Number(m.amount);
    } else {
      const c = state.categories.find(x => x.id === m.catId) || { id: m.catId, emoji: "📦", name: "Otros", color: "#94a3b8" };
      if (!buckets[c.id]) buckets[c.id] = { id: c.id, label: `${c.emoji} ${c.name}`, sub: "", color: c.color || "#94a3b8", val: 0 };
      buckets[c.id].val += Number(m.amount);
    }
  });
  if (activeF === "all") {
    crCards.forEach(pm => {
      if (!buckets[pm.id]) {
        const st = getCardStats(state, pm), due = getCardDueInfo(pm, state);
        if (st.used > 0 || due) buckets[pm.id] = { id: pm.id, label: `${pm.emoji} ${pm.name}`, sub: `Cons.: ${fmtS(st.used)} · Disp.: ${fmtS(st.avail)}${due?` · ${due.txt}`:""}`, color: pm.color || "#f59e0b", val: 0 };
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
