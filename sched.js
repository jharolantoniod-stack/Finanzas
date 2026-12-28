import { fmtS } from './charts.js';
import { openCalendar } from './calendar.js';
import { openPickPayModal, openPayCardModal, getCardStats, getPayMethod } from './payments.js';

const $ = id => document.getElementById(id);
const todayStr = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; };

function daysDiff(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number), due = new Date(y, m - 1, d).getTime();
  const n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.round((due - today) / 86400000);
}

function advanceDate(dateStr, freq) {
  const [y, m, d] = dateStr.split("-").map(Number), p = n => String(n).padStart(2, "0");
  const nx = freq === "yearly" ? new Date(y + 1, m - 1, d) : new Date(y, m, d);
  return `${nx.getFullYear()}-${p(nx.getMonth()+1)}-${p(nx.getDate())}`;
}

export function getPaymentAlertLevel(state) {
  const pays = (state.scheduled || []).filter(s => s.active !== false && s.kind !== "event" && s.dueDate);
  if (!pays.length) return null;
  const minDiff = Math.min(...pays.map(s => daysDiff(s.dueDate)));
  return minDiff <= 0 ? "red" : minDiff <= 3 ? "amber" : null;
}

export function getPendingMonthBills(state) {
  const n = new Date(), endM = `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,"0")}-31`;
  return (state.scheduled || []).filter(s => s.active !== false && !s.isCardBill && s.kind !== "event" && s.dueDate <= endM).reduce((a, s) => a + Number(s.amount || 0), 0);
}

export function openCalReminder(s) {
  const [y, m, d] = s.dueDate.split("-").map(Number), rem = new Date(y, m - 1, d - 3);
  const p = n => String(n).padStart(2, "0"), ds = `${rem.getFullYear()}${p(rem.getMonth()+1)}${p(rem.getDate())}`;
  const ico = s.kind === "event" ? "🎉" : "💳";
  window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${ico} ${s.title}${Number(s.amount)>0?" ("+fmtS(s.amount)+")":""}`)}&dates=${ds}T090000/${ds}T093000&details=${encodeURIComponent("Fecha: " + s.dueDate + " — Finanzas de Pareja")}`, "_blank");
}

function getLiveAmount(state, s) {
  if (s.isCardBill && s.cardPayId) {
    const pm = getPayMethod(state, s.cardPayId);
    if (pm && pm.id === s.cardPayId) return getCardStats(state, pm).used;
  }
  return Number(s.amount || 0);
}

export function renderScheduledUI(state, ctx) {
  const items = (state.scheduled || []).filter(s => s.active !== false).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const alerts = items.filter(s => { const diff = daysDiff(s.dueDate); return s.kind === "event" ? (diff >= 0 && diff <= 3) : (diff <= 3); });
  const badge = $("nav-sched-badge"), monthPending = items.filter(s => daysDiff(s.dueDate) <= 30 && (s.kind !== "event" || daysDiff(s.dueDate) >= 0)).length;
  if (badge) { badge.textContent = String(monthPending); badge.classList.toggle("hidden", monthPending === 0); }

  const banner = $("sched-alert-banner");
  if (banner) {
    banner.innerHTML = "";
    alerts.forEach(s => {
      const diff = daysDiff(s.dueDate), liveAmt = getLiveAmount(state, s), div = document.createElement("div");
      if (s.kind === "event") {
        div.className = "alert-banner alert-event";
        div.innerHTML = `<div>${diff===0?"🎉 <strong>¡ES HOY!:</strong>":"🎉 <strong>En "+diff+"d:</strong>"} ${s.title}${liveAmt>0?` (${fmtS(liveAmt)})`:""}</div><button class="btn btn-green btn-sm">✔ Listo</button>`;
        div.querySelector("button").onclick = () => completeEvent(s, ctx);
      } else {
        const isOver = diff < 0;
        div.className = `alert-banner ${isOver ? "alert-overdue" : "alert-warn"}`;
        div.innerHTML = `<div>${isOver?"🚨 <strong>VENCIDO hace "+Math.abs(diff)+"d:</strong>":diff===0?"⏰ <strong>PAGO HOY:</strong>":"⏰ <strong>En "+diff+"d:</strong>"} ${s.title} <strong class="tabular">${fmtS(liveAmt)}</strong></div><button class="btn btn-green btn-sm">${s.isCardBill?"💸 Abonar":"✅ Pagado"}</button>`;
        div.querySelector("button").onclick = () => s.isCardBill ? payCardBill(s, state, ctx) : markPaid(s, ctx);
      }
      banner.appendChild(div);
    });
  }

  const listBox = $("sched-list"); if (!listBox) return;
  const all = [...(state.scheduled || [])].sort((a, b) => (b.active !== false) - (a.active !== false) || a.dueDate.localeCompare(b.dueDate));
  listBox.innerHTML = all.length ? "" : `<div style="text-align:center;color:var(--muted);padding:18px;font-size:13px;">No hay pagos ni eventos aún</div>`;
  all.forEach(s => {
    const diff = daysDiff(s.dueDate), isEv = s.kind === "event", active = s.active !== false, liveAmt = getLiveAmount(state, s);
    const pm = s.isCardBill ? getPayMethod(state, s.cardPayId) : null;
    const cat = state.categories.find(c => c.id === s.catId) || { emoji: isEv ? "🎉" : "💳" };
    const emoji = isEv ? "🎉" : (pm ? pm.emoji : cat.emoji);
    let tag = !active ? `<span class="badge-up">✔ Listo</span>` : isEv ? (diff === 0 ? `<span class="badge-up">HOY</span>` : diff > 0 && diff <= 3 ? `<span class="badge-up">En ${diff}d</span>` : `<span style="color:var(--muted);font-size:11px;">${s.dueDate.split("-").reverse().join("/")}</span>`)
      : (diff < 0 ? `<span class="badge-down">VENCIDO (${Math.abs(diff)}d)</span>` : diff <= 3 ? `<span class="badge-flat">En ${diff}d</span>` : `<span style="color:var(--muted);font-size:11px;">${s.dueDate.split("-").reverse().join("/")}</span>`);
    const freqTxt = s.isCardBill ? "Tarjeta (Mensual)" : (s.freq === "monthly" ? "Mensual" : s.freq === "yearly" ? "Anual" : s.freq === "count" ? `Cuota ${(s.paidCount||0)+1}/${s.totalCount||1}` : "1 vez");
    const row = document.createElement("div"); row.className = "tx-item";
    row.style.borderColor = isEv && active && diff <= 3 && diff >= 0 ? "rgba(0,230,118,0.5)" : "";
    row.innerHTML = `<div style="display:flex;align-items:center;gap:9px;flex:1;min-width:0;"><div class="tx-emoji">${emoji}</div><div style="min-width:0;"><div style="font-size:13px;font-weight:700;">${s.title}</div><div style="font-size:11px;color:var(--muted);">${freqTxt} · ${tag}</div></div></div><div style="display:flex;align-items:center;gap:6px;">${liveAmt>0?`<div class="tabular" style="font-weight:800;font-size:13px;">${fmtS(liveAmt)}</div>`:""}${active ? `<button class="btn btn-green btn-sm">${isEv?"✔":s.isCardBill?"💸":"✅"}</button>` : ""}</div>`;
    row.onclick = e => { if (e.target.tagName !== "BUTTON") openSchedModal(s, state, ctx); };
    if (active) row.querySelector("button").onclick = () => isEv ? completeEvent(s, ctx) : (s.isCardBill ? payCardBill(s, state, ctx) : markPaid(s, ctx));
    listBox.appendChild(row);
  });
}

function payCardBill(s, state, ctx) {
  const pm = getPayMethod(state, s.cardPayId);
  if (pm && pm.id === s.cardPayId) openPayCardModal(pm, state, ctx, s);
}

function markPaid(s, ctx) {
  openPickPayModal(s.title, s.amount, ctx.state, async payId => {
    await ctx.saveTx({ type: "expense", amount: Number(s.amount), catId: s.catId || "servicios", payId: payId || "efectivo", desc: `Pago: ${s.title}`, timestamp: Date.now(), userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" }, null, false);
    const paid = (s.paidCount || 0) + 1, done = s.freq === "once" || (s.freq === "count" && paid >= Number(s.totalCount || 1));
    await ctx.saveSched({ ...s, paidCount: paid, active: !done, dueDate: done ? s.dueDate : advanceDate(s.dueDate, s.freq) }, s.id);
  });
}

async function completeEvent(s, ctx) {
  const done = s.freq === "once";
  await ctx.saveSched({ ...s, active: !done, dueDate: done ? s.dueDate : advanceDate(s.dueDate, s.freq) }, s.id);
}

export function openSchedModal(ex, state, ctx) {
  let kind = ex ? (ex.kind || "pay") : "pay", scDate = ex ? ex.dueDate : todayStr();
  $("sc-cat").innerHTML = state.categories.filter(c => c.type === "expense").map(c => `<option value="${c.id}">${c.emoji} ${c.name}</option>`).join("");
  const setKind = k => { kind = k; $("sc-kind-pay").classList.toggle("active", k === "pay"); $("sc-kind-event").classList.toggle("active", k === "event"); $("sc-cat-wrap").classList.toggle("hidden", k === "event"); $("sc-amount").placeholder = k === "event" ? "Monto opcional (S/)" : "Monto S/"; };
  setKind(kind);
  $("sched-modal-title").textContent = ex ? "Editar Agenda" : "📅 Programar Pago o Evento";
  $("sc-title").value = ex ? ex.title : ""; $("sc-amount").value = ex ? (ex.amount || "") : "";
  $("btn-sc-date").textContent = `📅 ${scDate.split("-").reverse().join("/")}`;
  $("sc-cat").value = ex ? (ex.catId || "servicios") : "servicios";
  $("sc-freq").value = ex ? (ex.freq || "monthly") : "monthly";
  $("sc-count").value = ex ? (ex.totalCount || 2) : 2;
  $("sc-count-wrap").classList.toggle("hidden", $("sc-freq").value !== "count");
  $("btn-del-sched").classList.toggle("hidden", !ex);

  $("sc-kind-pay").onclick = () => setKind("pay"); $("sc-kind-event").onclick = () => setKind("event");
  $("btn-sc-date").onclick = () => openCalendar(scDate, ds => { scDate = ds; $("btn-sc-date").textContent = `📅 ${ds.split("-").reverse().join("/")}`; });
  $("sc-freq").onchange = () => $("sc-count-wrap").classList.toggle("hidden", $("sc-freq").value !== "count");
  $("btn-close-sched").onclick = () => $("modal-sched").classList.add("hidden");
  $("btn-cal-sched").onclick = () => openCalReminder({ kind, title: $("sc-title").value || "Agenda", amount: $("sc-amount").value || 0, dueDate: scDate });
  $("btn-del-sched").onclick = async () => { if (ex) { await ctx.deleteSched(ex.id); $("modal-sched").classList.add("hidden"); } };
  $("btn-save-sched").onclick = async () => {
    const title = $("sc-title").value.trim(), amount = Number($("sc-amount").value || 0);
    if (!title || (kind === "pay" && !ex?.isCardBill && amount <= 0)) return ctx.toast(kind === "pay" ? "Pon nombre y monto" : "Pon el nombre del evento");
    $("modal-sched").classList.add("hidden");
    const extra = ex?.isCardBill ? { isCardBill: true, cardPayId: ex.cardPayId } : {};
    await ctx.saveSched({ ...extra, kind, title, amount, dueDate: scDate, catId: $("sc-cat").value, freq: $("sc-freq").value, totalCount: Number($("sc-count").value || 2), paidCount: ex ? (ex.paidCount || 0) : 0, active: true }, ex ? ex.id : null);
  };
  $("modal-sched").classList.remove("hidden");
}
