import { fmtS } from './charts.js';

const $ = id => document.getElementById(id);
const todayStr = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; };

function daysDiff(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number), due = new Date(y, m - 1, d).getTime();
  const n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.round((due - today) / 86400000);
}

function nextMonthDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number), next = new Date(y, m, d);
  const p = n => String(n).padStart(2, "0");
  return `${next.getFullYear()}-${p(next.getMonth()+1)}-${p(next.getDate())}`;
}

export function getPendingMonthBills(state) {
  const n = new Date(), endM = `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,"0")}-31`;
  return (state.scheduled || []).filter(s => s.active !== false && s.dueDate <= endM).reduce((a, s) => a + Number(s.amount || 0), 0);
}

export function openCalReminder(s) {
  const [y, m, d] = s.dueDate.split("-").map(Number), rem = new Date(y, m - 1, d - 3);
  const p = n => String(n).padStart(2, "0"), ds = `${rem.getFullYear()}${p(rem.getMonth()+1)}${p(rem.getDate())}`;
  const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent("💳 Pagar " + s.title + " (" + fmtS(s.amount) + ")")}&dates=${ds}T090000/${ds}T093000&details=${encodeURIComponent("Vence el " + s.dueDate + " — Finanzas de Pareja")}`;
  window.open(url, "_blank");
}

export function renderScheduledUI(state, ctx) {
  const items = (state.scheduled || []).filter(s => s.active !== false).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const alerts = items.filter(s => daysDiff(s.dueDate) <= 3);
  const badge = $("nav-sched-badge");
  const monthPending = items.filter(s => daysDiff(s.dueDate) <= 30).length;
  badge.textContent = String(monthPending);
  badge.classList.toggle("hidden", monthPending === 0);

  const banner = $("sched-alert-banner");
  banner.innerHTML = "";
  alerts.forEach(s => {
    const diff = daysDiff(s.dueDate), isOver = diff < 0;
    const msg = isOver ? `🚨 <strong>VENCIDO hace ${Math.abs(diff)}d:</strong>` : diff === 0 ? `⏰ <strong>VENCE HOY:</strong>` : `⏰ <strong>En ${diff}d:</strong>`;
    const div = document.createElement("div");
    div.className = `alert-banner ${isOver ? "alert-overdue" : "alert-warn"}`;
    div.innerHTML = `<div>${msg} ${s.title} <strong class="tabular">${fmtS(s.amount)}</strong></div><button class="btn btn-green btn-sm">✅ Pagado</button>`;
    div.querySelector("button").onclick = () => markPaid(s, ctx);
    banner.appendChild(div);
  });

  const listBox = $("sched-list");
  if (!listBox) return;
  const all = [...(state.scheduled || [])].sort((a, b) => (b.active !== false) - (a.active !== false) || a.dueDate.localeCompare(b.dueDate));
  listBox.innerHTML = all.length ? "" : `<div style="text-align:center;color:var(--muted);padding:18px;font-size:13px;">No hay pagos programados aún</div>`;

  all.forEach(s => {
    const diff = daysDiff(s.dueDate), cat = state.categories.find(c => c.id === s.catId) || { emoji: "💳", name: "Pago" };
    const active = s.active !== false;
    let statusTag = !active ? `<span class="badge-up">✔ Completado</span>` : diff < 0 ? `<span class="badge-down">VENCIDO (${Math.abs(diff)}d)</span>` : diff <= 3 ? `<span class="badge-flat">En ${diff}d</span>` : `<span style="color:var(--muted);font-size:11px;">${s.dueDate.split("-").reverse().join("/")}</span>`;
    const freqTxt = s.freq === "monthly" ? "Mensual" : s.freq === "count" ? `Cuota ${(s.paidCount||0)+1}/${s.totalCount||1}` : "1 vez";
    const row = document.createElement("div");
    row.className = "tx-item";
    row.innerHTML = `<div style="display:flex;align-items:center;gap:9px;flex:1;min-width:0;"><div class="tx-emoji">${cat.emoji}</div><div style="min-width:0;"><div style="font-size:13px;font-weight:700;">${s.title}</div><div style="font-size:11px;color:var(--muted);">${freqTxt} · ${statusTag}</div></div></div><div style="display:flex;align-items:center;gap:6px;"><div class="tabular" style="font-weight:800;font-size:13px;">${fmtS(s.amount)}</div>${active ? `<button class="btn btn-green btn-sm">✅</button>` : ""}</div>`;
    row.onclick = (e) => { if (e.target.tagName === "BUTTON") return; openSchedModal(s, state, ctx); };
    if (active) row.querySelector("button").onclick = () => markPaid(s, ctx);
    listBox.appendChild(row);
  });
}

async function markPaid(s, ctx) {
  await ctx.saveTx({ type: "expense", amount: Number(s.amount), catId: s.catId || "servicios", desc: `Pago: ${s.title}`, timestamp: Date.now(), userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" }, null);
  const paid = (s.paidCount || 0) + 1;
  const done = s.freq === "once" || (s.freq === "count" && paid >= Number(s.totalCount || 1));
  await ctx.saveSched({ ...s, paidCount: paid, active: !done, dueDate: done ? s.dueDate : nextMonthDate(s.dueDate) }, s.id);
}

export function openSchedModal(ex, state, ctx) {
  const scCat = $("sc-cat");
  scCat.innerHTML = state.categories.filter(c => c.type === "expense").map(c => `<option value="${c.id}">${c.emoji} ${c.name}</option>`).join("");
  $("sched-modal-title").textContent = ex ? "Editar Pago Programado" : "📅 Programar Pago";
  $("sc-title").value = ex ? ex.title : "";
  $("sc-amount").value = ex ? ex.amount : "";
  $("sc-date").value = ex ? ex.dueDate : todayStr();
  $("sc-cat").value = ex ? ex.catId : "servicios";
  $("sc-freq").value = ex ? (ex.freq || "monthly") : "monthly";
  $("sc-count").value = ex ? (ex.totalCount || 2) : 2;
  $("sc-count-wrap").classList.toggle("hidden", $("sc-freq").value !== "count");
  $("btn-del-sched").classList.toggle("hidden", !ex);

  $("sc-freq").onchange = () => $("sc-count-wrap").classList.toggle("hidden", $("sc-freq").value !== "count");
  $("btn-close-sched").onclick = () => $("modal-sched").classList.add("hidden");
  $("btn-cal-sched").onclick = () => openCalReminder({ title: $("sc-title").value || "Pago", amount: $("sc-amount").value || 0, dueDate: $("sc-date").value || todayStr() });
  $("btn-del-sched").onclick = async () => { if (ex) { await ctx.deleteSched(ex.id); $("modal-sched").classList.add("hidden"); } };
  $("btn-save-sched").onclick = async () => {
    const title = $("sc-title").value.trim(), amount = Number($("sc-amount").value || 0), dueDate = $("sc-date").value;
    if (!title || amount <= 0 || !dueDate) return ctx.toast("Completa nombre, monto y fecha");
    await ctx.saveSched({ title, amount, dueDate, catId: $("sc-cat").value, freq: $("sc-freq").value, totalCount: Number($("sc-count").value || 2), paidCount: ex ? (ex.paidCount || 0) : 0, active: true }, ex ? ex.id : null);
    $("modal-sched").classList.add("hidden");
  };
  $("modal-sched").classList.remove("hidden");
}
