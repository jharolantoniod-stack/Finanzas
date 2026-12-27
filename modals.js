import { MACRO_GROUPS, fmtS, fmtDate, fmtTime, dayKey, getPeriodRanges, getMonthCloseAndBalance, computeMonthProjection, renderStopLoss3Cards } from './charts.js';
import { openCalendar } from './calendar.js';
import { askGeminiAdvisor } from './ai.js';

const $ = id => document.getElementById(id);
const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };

let ctx, editingId = null, editingCatId = null, txType = "expense", selectedCatId = "comida", txDateStr = "", slDir = -1;
let simType = "expense", simDateStr = dayKey(Date.now()), isSavingTx = false, isSavingSim = false;

export function initModals(appCtx) {
  ctx = appCtx;
  on("type-expense", () => setTxType("expense"));
  on("type-income", () => setTxType("income"));
  on("btn-open-add", () => openTxModal(null));
  on("btn-close-tx", () => $("modal-tx")?.classList.add("hidden"));
  on("btn-pick-date", () => openCalendar(txDateStr, ds => { txDateStr = ds; updateDateBtn(); }));
  if ($("chk-tx-fiado")) $("chk-tx-fiado").onchange = () => $("tx-fiado-store")?.classList.toggle("hidden", !$("chk-tx-fiado").checked);
  if ($("tx-desc")) { $("tx-desc").addEventListener("input", renderDescSuggestions); $("tx-desc").addEventListener("focus", renderDescSuggestions); }

  on("btn-save-tx", () => {
    if (isSavingTx) return;
    const amount = Math.max(0, Number($("direct-amount").value || 0));
    if (amount <= 0) return ctx.toast("Ingresa un monto mayor a 0");
    isSavingTx = true;
    const [y, m, d] = txDateStr.split("-").map(Number), [hh, mm] = ($("tx-time").value || "12:00").split(":").map(Number);
    const isFiado = txType === "expense" && Boolean($("chk-tx-fiado")?.checked);
    const storeId = isFiado ? ($("tx-fiado-store")?.value || "tienda") : null;
    const payload = { type: txType, amount, catId: selectedCatId, desc: $("tx-desc").value.trim(), timestamp: new Date(y, m - 1, d, hh || 0, mm || 0).getTime(), fiado: isFiado, fiadoStoreId: storeId, userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" };
    const eid = editingId;
    $("modal-tx").classList.add("hidden");
    ctx.saveTx(payload, eid, false).finally(() => { isSavingTx = false; });
  });

  on("btn-repeat-tx", () => {
    if (isSavingTx) return;
    const amount = Math.max(0, Number($("direct-amount").value || 0)); if (amount <= 0) return;
    isSavingTx = true;
    const isFiado = txType === "expense" && Boolean($("chk-tx-fiado")?.checked);
    const payload = { type: txType, amount, catId: selectedCatId, desc: $("tx-desc").value.trim(), timestamp: Date.now(), fiado: isFiado, fiadoStoreId: isFiado ? ($("tx-fiado-store")?.value || "tienda") : null, userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" };
    $("modal-tx").classList.add("hidden");
    ctx.saveTx(payload, null, true).finally(() => { isSavingTx = false; });
  });
  on("btn-delete-tx", () => { if (!editingId) return; const id = editingId; $("modal-tx").classList.add("hidden"); ctx.deleteTx(id); });

  // Asesor Financiero IA (Gemini)
  const runAi = async (q) => {
    const out = $("ai-response"); if (!out) return;
    out.textContent = "⏳ Analizando tus finanzas reales...";
    try { out.textContent = await askGeminiAdvisor(ctx.state, q); }
    catch (e) { out.textContent = "❌ " + e.message; }
  };
  on("btn-open-ai", () => $("modal-ai")?.classList.remove("hidden"));
  on("btn-close-ai", () => $("modal-ai")?.classList.add("hidden"));
  on("btn-ai-diagnose", () => runAi("Hazme un diagnóstico claro de mi mes actual, fugas de gasto, estado respecto a mi Stop Loss, fiados pendientes y cómo ves mi proyección multi-mes."));
  on("btn-ai-ask", () => { const q = ($("ai-question")?.value || "").trim(); if (q) { runAi(q); $("ai-question").value = ""; } });

  // Media Móvil (MA)
  on("btn-toggle-ma", () => { if (!$("modal-ma")) return; $("ma-days-input").value = ctx.state.maDays || 7; $("btn-ma-off")?.classList.toggle("hidden", !ctx.state.maEnabled); $("modal-ma").classList.remove("hidden"); });
  on("btn-close-ma", () => $("modal-ma")?.classList.add("hidden"));
  document.querySelectorAll(".ma-preset").forEach(b => { b.onclick = () => { if ($("ma-days-input")) $("ma-days-input").value = b.dataset.d; }; });
  on("btn-ma-save", async () => { const d = Math.max(2, Math.min(180, Math.round(Number($("ma-days-input").value || 7)))); ctx.state.maEnabled = true; ctx.state.maDays = d; $("modal-ma").classList.add("hidden"); await ctx.saveConfig(); ctx.toast(`〰️ Media Móvil (${d} días) activada`); });
  on("btn-ma-off", async () => { ctx.state.maEnabled = false; $("modal-ma").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("Media Móvil apagada"); });

  // Simulador
  const setSimType = t => { simType = t; if ($("sim-type-exp")) $("sim-type-exp").style.cssText = t === "expense" ? "background:var(--red);color:#fff;" : ""; if ($("sim-type-inc")) $("sim-type-inc").style.cssText = t === "income" ? "background:var(--green);color:#fff;" : ""; };
  on("sim-type-exp", () => setSimType("expense")); on("sim-type-inc", () => setSimType("income"));
  on("btn-sim-date", () => openCalendar(simDateStr, ds => { simDateStr = ds; $("btn-sim-date").textContent = `📅 ${ds.split("-").reverse().join("/")}`; }));
  on("btn-open-sim", () => { simDateStr = dayKey(Date.now()); $("btn-sim-date").textContent = "📅 Hoy"; $("sim-include-sched").checked = ctx.state.includeSchedInProj !== false; setSimType("expense"); renderSimModal(); $("modal-sim").classList.remove("hidden"); });
  on("btn-close-sim", () => $("modal-sim")?.classList.add("hidden"));
  if ($("sim-include-sched")) $("sim-include-sched").onchange = () => { ctx.state.includeSchedInProj = $("sim-include-sched").checked; ctx.refreshCharts(); renderSimModal(); renderProjectionPanel($("rec-proj-summary"), $("rec-proj-list")); };
  on("btn-add-sim", () => {
    if (isSavingSim) return; const title = $("sim-title").value.trim(), amount = Math.max(0, Number($("sim-amount").value || 0));
    if (!title || amount <= 0) return ctx.toast("Escribe concepto y monto");
    isSavingSim = true; $("sim-title").value = ""; $("sim-amount").value = "";
    if (!ctx.state.showProjection) { ctx.state.showProjection = true; ctx.refreshCharts(); }
    ctx.addSim({ title, amount, type: simType, date: simDateStr, userName: ctx.state.user.name }).finally(() => { isSavingSim = false; });
  });
  on("btn-clear-sim", () => { ctx.clearSim(); renderSimModal(); });

  // Stop Loss
  const updateSlPreview = () => { const { mStartBal, curBal } = getMonthCloseAndBalance(ctx.state), v = Number($("sl-direct-limit")?.value); renderStopLoss3Cards($("sl-modal-3cards"), ctx.state, curBal, isNaN(v) ? null : v, mStartBal); };
  const setSlDir = d => { slDir = d; $("sl-dir-down").style.cssText = d < 0 ? "background:var(--red);color:#fff;" : ""; $("sl-dir-up").style.cssText = d > 0 ? "background:var(--green);color:#fff;" : ""; const { mStartBal } = getMonthCloseAndBalance(ctx.state); $("sl-direct-limit").value = (mStartBal + slDir * Math.abs(Number($("sl-delta").value || 0))).toFixed(2); updateSlPreview(); };
  on("sl-dir-down", () => setSlDir(-1)); on("sl-dir-up", () => setSlDir(1));
  if ($("sl-delta")) $("sl-delta").oninput = () => setSlDir(slDir); if ($("sl-direct-limit")) $("sl-direct-limit").oninput = updateSlPreview;
  on("btn-config-sl", () => {
    const { mStartBal, curBal } = getMonthCloseAndBalance(ctx.state);
    $("sl-prev-close").textContent = fmtS(mStartBal); $("sl-cur-bal").textContent = fmtS(curBal);
    const curH = ctx.state.stopLossLimit !== null && ctx.state.stopLossLimit !== undefined ? Number(ctx.state.stopLossLimit) : (mStartBal - 500);
    slDir = (curH - mStartBal) > 0 ? 1 : -1;
    $("sl-dir-down").style.cssText = slDir < 0 ? "background:var(--red);color:#fff;" : ""; $("sl-dir-up").style.cssText = slDir > 0 ? "background:var(--green);color:#fff;" : "";
    $("sl-delta").value = Math.abs(curH - mStartBal).toFixed(0); $("sl-direct-limit").value = curH; updateSlPreview(); $("modal-sl").classList.remove("hidden");
  });
  on("btn-close-sl", () => $("modal-sl")?.classList.add("hidden"));
  on("btn-save-sl", async () => { const v = Number($("sl-direct-limit").value); if (isNaN(v)) return ctx.toast("Número inválido"); ctx.state.stopLossLimit = v; $("modal-sl").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("🛑 Límite fijado"); });

  on("btn-open-manual", () => $("modal-manual")?.classList.remove("hidden")); on("btn-close-manual", () => $("modal-manual")?.classList.add("hidden"));
  on("btn-close-ledger", () => $("modal-cat-ledger")?.classList.add("hidden")); on("btn-close-excel", () => $("modal-excel")?.classList.add("hidden"));
  on("btn-export-all-text", () => { const { start, end } = getPeriodRanges(ctx.state.recTimeframe, ctx.state.recOffset); showExcel(buildExcel(ctx.state.movements.filter(m => m.timestamp >= start && m.timestamp <= end)), "📋 Texto para Excel"); });
  on("btn-export-settings-excel", () => showExcel(buildExcel(ctx.state.movements), "📋 Todo el año (Excel)"));
  on("btn-copy-textarea", async () => { try { await navigator.clipboard.writeText($("excel-textarea").value); ctx.toast("📋 ¡Copiado!"); } catch { $("excel-textarea").select(); document.execCommand("copy"); ctx.toast("📋 Copiado"); } });

  on("btn-new-cat", () => openCatModal(null)); on("btn-close-new-cat", () => $("modal-new-cat")?.classList.add("hidden"));
  on("btn-del-cat", async () => { if (!editingCatId || ctx.state.categories.length <= 2) return ctx.toast("Deja al menos 2"); ctx.state.categories = ctx.state.categories.filter(x => x.id !== editingCatId); $("modal-new-cat").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("🗑️ Eliminada"); });
  on("btn-save-new-cat", async () => {
    const emoji = $("nc-emoji").value.trim() || "🏷️", name = $("nc-name").value.trim(), group = $("nc-group").value, color = $("nc-color").value;
    if (!name) return ctx.toast("Escribe el nombre");
    if (editingCatId) { const i = ctx.state.categories.findIndex(x => x.id === editingCatId); if (i >= 0) ctx.state.categories[i] = { ...ctx.state.categories[i], emoji, name, group, type: group === "ingreso" ? "income" : "expense", color }; }
    else ctx.state.categories.push({ id: "cat_" + Date.now(), emoji, name, group, type: group === "ingreso" ? "income" : "expense", color });
    $("modal-new-cat").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("✅ Guardada");
  });

  on("btn-new-member", () => $("modal-member")?.classList.remove("hidden")); on("btn-close-member", () => $("modal-member")?.classList.add("hidden"));
  on("btn-save-member", async () => {
    const name = $("mem-name").value.trim(), userVal = $("mem-user").value.trim(), pass = $("mem-pass").value, color = $("mem-color").value;
    if (!name || !userVal || pass.length < 6) return ctx.toast("Completa todos los campos (clave 6+)");
    await ctx.addMember({ name, userVal, pass, color }); $("modal-member").classList.add("hidden");
  });
}

function renderDescSuggestions() {
  const box = $("desc-suggest"); if (!box || !ctx) return;
  const q = ($("tx-desc").value || "").trim().toLowerCase(), map = {};
  (ctx.state.movements || []).forEach(m => {
    const d = (m.desc || "").trim(); if (!d || d === "-") return;
    const k = d.toLowerCase(); if (!map[k]) map[k] = { text: d, count: 0, same: 0, last: 0 };
    map[k].count++; if (m.type === txType) map[k].same++; if (m.timestamp > map[k].last) { map[k].last = m.timestamp; map[k].text = d; }
  });
  let list = Object.values(map).filter(it => it.text.toLowerCase() !== q && (!q || it.text.toLowerCase().includes(q)));
  list.sort((a, b) => ((q && b.text.toLowerCase().startsWith(q) ? 1 : 0) - (q && a.text.toLowerCase().startsWith(q) ? 1 : 0)) || (b.same - a.same) || (b.count - a.count) || (b.last - a.last));
  list = list.slice(0, 5);
  if (!list.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  box.innerHTML = "";
  list.forEach(it => { const b = document.createElement("button"); b.type = "button"; b.className = "desc-sug-btn"; b.textContent = it.text; b.onclick = () => { $("tx-desc").value = it.text; box.classList.add("hidden"); }; box.appendChild(b); });
  box.classList.remove("hidden");
}

const shiftDay = (dk, delta) => { const [y, m, d] = dk.split("-").map(Number); return dayKey(new Date(y, m - 1, d + delta, 12, 0).getTime()); };

export function openDayLedger(dk) {
  if (!ctx || !dk) return;
  const list = ctx.state.movements.filter(m => dayKey(m.timestamp) === dk).sort((a, b) => b.timestamp - a.timestamp);
  const inc = list.filter(m => m.type === "income").reduce((s, m) => s + Number(m.amount), 0), exp = list.filter(m => m.type === "expense").reduce((s, m) => s + Number(m.amount), 0);
  const [y, m, d] = dk.split("-").map(Number), titleDate = new Date(y, m - 1, d).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
  const tag = dk === dayKey(Date.now()) ? "Hoy · " : dk === dayKey(Date.now() - 86400000) ? "Ayer · " : "";
  $("btn-ledger-prev")?.classList.remove("hidden"); $("btn-ledger-next")?.classList.remove("hidden");
  on("btn-ledger-prev", () => openDayLedger(shiftDay(dk, -1))); on("btn-ledger-next", () => openDayLedger(shiftDay(dk, 1)));
  $("ledger-title").textContent = `📅 ${tag}${titleDate}`;
  $("ledger-total").innerHTML = `${inc > 0 ? `<span style="color:var(--green-bright);">+${fmtS(inc)}</span> ` : ""}<span style="color:var(--red);">-${fmtS(exp)}</span>`;

  const w = $("ledger-list"); w.innerHTML = "";
  list.forEach(mov => {
    const c = ctx.state.categories.find(x => x.id === mov.catId) || { emoji: "📦", name: "Otros" }, r = document.createElement("div"); r.className = "tx-item";
    r.innerHTML = `<div style="display:flex;align-items:center;gap:9px;flex:1;min-width:0;"><div class="tx-emoji">${c.emoji}</div><div style="min-width:0;"><div style="font-size:13px;font-weight:700;">${c.name}${mov.desc ? ` · <span style="font-weight:400;color:var(--muted);">${mov.desc}</span>` : ""}${mov.fiado?" <span class='badge-flat'>FIADO</span>":""}</div><div style="font-size:11px;color:var(--muted);">${fmtTime(mov.timestamp)} · ${mov.userName || "Pareja"}</div></div></div><div class="tabular" style="font-weight:800;color:${mov.type === "income" ? "var(--green-bright)" : "var(--red)"};">${mov.type === "income" ? "+" : "-"}${fmtS(mov.amount)}</div>`;
    r.onclick = () => { $("modal-cat-ledger").classList.add("hidden"); openTxModal(mov); }; w.appendChild(r);
  });
  const { curBal } = getMonthCloseAndBalance(ctx.state), { allEvents } = computeMonthProjection(ctx.state, curBal), dayEvs = allEvents.filter(e => e.date === dk);
  dayEvs.forEach(e => { const r = document.createElement("div"); r.className = "tx-item"; r.style.borderColor = e.isAuto ? "rgba(56,189,248,0.4)" : "rgba(245,158,11,0.45)"; r.innerHTML = `<div><div style="font-size:13px;font-weight:700;">${e.isAuto ? "📅" : "🔮"} ${e.title}</div><div style="font-size:11px;color:var(--muted);">${e.isAuto ? "Programado" : "Simulado"}</div></div><div class="tabular" style="font-weight:700;color:${e.type==="income"?"var(--green-bright)":"var(--cyan)"};">${e.type==="income"?"+":"-"}${fmtS(e.amount)}</div>`; w.appendChild(r); });
  if (!list.length && !dayEvs.length) w.innerHTML = `<div style="text-align:center;color:var(--muted);padding:16px;font-size:12.5px;">Sin gastos ni ingresos registrados este día</div>`;
  on("btn-copy-cat-excel", () => showExcel(buildExcel(list), `📋 ${titleDate}`));
  $("modal-cat-ledger").style.zIndex = "100"; $("modal-cat-ledger").classList.remove("hidden");
}

export function renderProjectionPanel(sumEl, listEl) {
  if (!ctx || !sumEl || !listEl) return;
  const { curBal } = getMonthCloseAndBalance(ctx.state);
  const { monthEndBal, projectedEndBal, projEndStr, monthEndStr, allEvents, totalAutoAll, totalSimAll } = computeMonthProjection(ctx.state, curBal);
  const h = ctx.state.stopLossLimit !== null && ctx.state.stopLossLimit !== undefined ? Number(ctx.state.stopLossLimit) : null;
  const slDiff = h !== null ? monthEndBal - h : null, multiM = projEndStr > monthEndStr;

  sumEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Saldo real hoy:</span><strong class="tabular">${fmtS(curBal)}</strong></div>
    <div style="display:flex;justify-content:space-between;margin-bottom:4px;color:var(--muted);"><span>Pagos prog. (${allEvents.filter(e=>e.isAuto).length}):</span><span class="tabular">-${fmtS(totalAutoAll)}</span></div>
    <div style="display:flex;justify-content:space-between;margin-bottom:6px;color:var(--muted);"><span>Simulados (${allEvents.filter(e=>!e.isAuto).length}):</span><span class="tabular">${totalSimAll>=0?"+":""}${fmtS(totalSimAll)}</span></div>
    <div style="border-top:1px solid var(--border);padding-top:6px;display:flex;justify-content:space-between;font-size:13px;"><strong>Cierre este mes:</strong><strong class="tabular" style="color:${slDiff!==null && slDiff<0?"var(--red)":"var(--cyan)"};">${fmtS(monthEndBal)}</strong></div>
    ${multiM ? `<div style="display:flex;justify-content:space-between;font-size:13px;margin-top:4px;"><strong>Al ${projEndStr.split("-").reverse().join("/")}:</strong><strong class="tabular" style="color:var(--amber);">${fmtS(projectedEndBal)}</strong></div>` : ""}
    ${slDiff !== null ? `<div style="text-align:right;font-size:11px;margin-top:2px;color:${slDiff>=0?"var(--green-bright)":"var(--red)"};">${slDiff>=0?`✅ Este mes ${fmtS(slDiff)} arriba de Stop Loss`:`🚨 Este mes ${fmtS(Math.abs(slDiff))} debajo de Stop Loss`}</div>` : ""}
  `;
  listEl.innerHTML = ""; let runningBal = curBal;
  allEvents.forEach(item => {
    runningBal += item.type === "income" ? item.amount : -item.amount;
    const r = document.createElement("div"); r.className = "tx-item"; r.style.borderColor = item.isAuto ? "rgba(56,189,248,0.28)" : "rgba(245,158,11,0.45)";
    r.innerHTML = `<div style="min-width:0;flex:1;"><div style="font-size:13px;font-weight:700;">${item.isAuto ? "📅" : "🔮"} ${item.title}</div><div style="font-size:11px;color:var(--muted);">${item.date.split("-").reverse().join("/")} · ${item.isAuto ? "Pago programado" : `Simulado (${item.userName||"Pareja"})`}</div><div style="font-size:11px;color:var(--cyan);margin-top:2px;" class="tabular">Saldo proyectado: <strong>${fmtS(runningBal)}</strong></div></div><div style="display:flex;align-items:center;gap:5px;"><span class="tabular" style="font-weight:800;font-size:13px;color:${item.type==="income"?"var(--green-bright)":"var(--red)"};">${item.type==="income"?"+":"-"}${fmtS(item.amount)}</span>${item.isAuto ? "" : `<button class="btn btn-green btn-sm btn-realize">✅</button><button class="btn btn-ghost btn-sm btn-del-s" style="color:var(--red);">✕</button>`}</div>`;
    if (!item.isAuto) { r.querySelector(".btn-realize").onclick = () => ctx.realizeSim(item); r.querySelector(".btn-del-s").onclick = () => ctx.deleteSim(item.id); }
    listEl.appendChild(r);
  });
  if (!allEvents.length) listEl.innerHTML = `<div style="text-align:center;color:var(--muted);font-size:12px;padding:14px;">Sin pagos ni gastos simulados</div>`;
}

export function renderSimModal() { if (ctx && $("modal-sim") && !$("modal-sim").classList.contains("hidden")) renderProjectionPanel($("sim-modal-summary"), $("sim-list")); }

function updateDateBtn() { $("btn-pick-date").textContent = txDateStr === dayKey(Date.now()) ? "📅 Hoy" : `📅 ${txDateStr.split("-").reverse().join("/")}`; }
function renderQuickAmounts() { const bar = $("quick-amt-bar"); bar.innerHTML = ""; (ctx.state.quickAmounts || [2.5, 10, 20, 50]).forEach(val => { const b = document.createElement("button"); b.type = "button"; b.className = "quick-amt-pill tabular"; b.textContent = `S/ ${Number(val)}`; b.onclick = () => { $("direct-amount").value = Number(val); }; bar.appendChild(b); }); }
function renderTxCats() { const g = $("tx-cat-grid"), cats = ctx.state.categories.filter(c => c.type === txType); if (!cats.some(c => c.id === selectedCatId) && cats.length) selectedCatId = cats[0].id; g.innerHTML = ""; cats.forEach(c => { const b = document.createElement("button"); b.type = "button"; b.className = `emoji-cat-btn ${c.id === selectedCatId ? "active" : ""}`; b.innerHTML = `<span>${c.emoji}</span><span>${c.name}</span>`; b.onclick = () => { selectedCatId = c.id; renderTxCats(); }; g.appendChild(b); }); }
function setTxType(t) {
  txType = t; $("type-expense").style.cssText = t === "expense" ? "background:var(--red);color:#fff;" : ""; $("type-income").style.cssText = t === "income" ? "background:var(--green);color:#fff;" : "";
  $("tx-fiado-row")?.classList.toggle("hidden", t !== "expense");
  renderTxCats(); renderDescSuggestions();
}

export function openTxModal(ex = null, presetFiadoStoreId = null) {
  isSavingTx = false; editingId = ex ? ex.id : null; txType = ex ? ex.type : "expense"; selectedCatId = ex ? ex.catId : "comida";
  const ts = ex ? ex.timestamp : Date.now(); txDateStr = dayKey(ts);
  $("tx-modal-title").textContent = ex ? "Editar Registro" : (presetFiadoStoreId ? "🏪 Anotar Fiado" : "Anotar Movimiento");
  $("btn-delete-tx").classList.toggle("hidden", !ex); $("btn-repeat-tx").classList.toggle("hidden", !ex);
  $("tx-desc").value = ex ? (ex.desc || "") : ""; $("tx-time").value = fmtTime(ts); $("direct-amount").value = ex ? ex.amount : "";

  const stores = ctx.state.fiadoStores && ctx.state.fiadoStores.length ? ctx.state.fiadoStores : [{ id: "tienda", emoji: "🏪", name: "Tienda" }];
  const selSt = $("tx-fiado-store"), chkF = $("chk-tx-fiado");
  if (selSt) selSt.innerHTML = stores.map(s => `<option value="${s.id}">${s.emoji} ${s.name}</option>`).join("");
  const isF = Boolean(presetFiadoStoreId || (ex && ex.fiado === true));
  if (chkF) chkF.checked = isF;
  if (selSt) { selSt.classList.toggle("hidden", !isF); selSt.value = presetFiadoStoreId || ex?.fiadoStoreId || stores[0].id; }

  $("desc-suggest")?.classList.add("hidden"); updateDateBtn(); renderQuickAmounts(); setTxType(txType);
  $("modal-tx").style.zIndex = "101"; $("modal-tx").classList.remove("hidden");
  if (!ex) setTimeout(() => $("direct-amount").focus(), 100);
}
export function openCatModal(cat = null) { editingCatId = cat ? cat.id : null; $("nc-modal-title").textContent = cat ? "✏️ Editar Categoría" : "🏷️ Nueva Categoría"; $("nc-emoji").value = cat ? cat.emoji : ""; $("nc-name").value = cat ? cat.name : ""; $("nc-group").value = cat ? cat.group : "diario"; $("nc-color").value = cat ? cat.color : "#38bdf8"; $("btn-del-cat").classList.toggle("hidden", !cat); $("modal-new-cat").classList.remove("hidden"); }
function buildExcel(movs) { return ["Fecha\tHora\tCategoría\tGrupo\tTipo\tDescripción\tMonto (S/)\tUsuario\tEstado", ...[...movs].sort((a,b)=>a.timestamp-b.timestamp).map(m => { const c = ctx.state.categories.find(x => x.id === m.catId) || { emoji: "📦", name: "Otros", group: "secundario" }; return `${fmtDate(m.timestamp)}\t${fmtTime(m.timestamp)}\t${c.emoji} ${c.name}\t${MACRO_GROUPS[c.group]?.name||c.group}\t${m.type==="income"?"Ingreso":"Gasto"}\t${(m.desc||"-").replace(/\t|\n/g," ")}\t${Number(m.amount).toFixed(2)}\t${m.userName||"Pareja"}\t${m.fiado?"FIADO":"Pagado"}`; })].join("\n"); }
export function showExcel(txt, title = "📋 Texto") { $("excel-modal-title").textContent = title; $("excel-textarea").value = txt; $("modal-excel").style.zIndex = "102"; $("modal-excel").classList.remove("hidden"); }
export function openCategoryLedger(catId) {
  const c = ctx.state.categories.find(x => x.id === catId) || { emoji: "📦", name: "Otros" }, { start, end } = getPeriodRanges(ctx.state.timeframe, ctx.state.periodOffset);
  const list = ctx.state.movements.filter(m => m.catId === catId && m.timestamp >= start && m.timestamp <= end).sort((a,b) => b.timestamp - a.timestamp);
  $("btn-ledger-prev")?.classList.add("hidden"); $("btn-ledger-next")?.classList.add("hidden");
  $("ledger-title").textContent = `${c.emoji} ${c.name}`; $("ledger-total").textContent = `Total: ${fmtS(list.reduce((s,m)=>s+Number(m.amount),0))}`;
  const w = $("ledger-list"); w.innerHTML = "";
  list.forEach(m => { const r = document.createElement("div"); r.className = "tx-item"; r.innerHTML = `<div><div style="font-size:13px;font-weight:700;">${m.desc||c.name}${m.fiado?" <span class='badge-flat'>FIADO</span>":""}</div><div style="font-size:11px;color:var(--muted);">${fmtDate(m.timestamp)} ${fmtTime(m.timestamp)} · ${m.userName||"Pareja"}</div></div><div class="tabular" style="font-weight:800;color:${m.type==="income"?"var(--green-bright)":"var(--red)"};">${m.type==="income"?"+":"-"}${fmtS(m.amount)}</div>`; r.onclick = () => { $("modal-cat-ledger").classList.add("hidden"); openTxModal(m); }; w.appendChild(r); });
  on("btn-copy-cat-excel", () => showExcel(buildExcel(list), `📋 ${c.name} (Excel)`)); $("modal-cat-ledger").style.zIndex = "100"; $("modal-cat-ledger").classList.remove("hidden");
}
