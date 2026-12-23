import { MACRO_GROUPS, fmtS, fmtDate, fmtTime, dayKey, getPeriodRanges, getMonthCloseAndBalance, computeMonthProjection, renderStopLoss3Cards } from './charts.js';
import { openCalendar } from './calendar.js';

const $ = id => document.getElementById(id);

let ctx, editingId = null, editingCatId = null, txType = "expense", selectedCatId = "comida", txDateStr = "", slDir = -1;
let simType = "expense", simDateStr = dayKey(Date.now()), isSavingTx = false, isSavingSim = false;

export function initModals(appCtx) {
  ctx = appCtx;
  $("type-expense").onclick = () => setTxType("expense");
  $("type-income").onclick = () => setTxType("income");
  $("btn-open-add").onclick = () => openTxModal(null);
  $("btn-close-tx").onclick = () => $("modal-tx").classList.add("hidden");
  $("btn-pick-date").onclick = () => openCalendar(txDateStr, ds => { txDateStr = ds; updateDateBtn(); });
  $("tx-desc").addEventListener("input", renderDescSuggestions);
  $("tx-desc").addEventListener("focus", renderDescSuggestions);

  $("btn-save-tx").onclick = () => {
    if (isSavingTx) return;
    const amount = Math.max(0, Number($("direct-amount").value || 0));
    if (amount <= 0) return ctx.toast("Ingresa un monto mayor a 0");
    isSavingTx = true;
    const [y, m, d] = txDateStr.split("-").map(Number), [hh, mm] = ($("tx-time").value || "12:00").split(":").map(Number);
    const payload = { type: txType, amount, catId: selectedCatId, desc: $("tx-desc").value.trim(), timestamp: new Date(y, m - 1, d, hh || 0, mm || 0).getTime(), userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" };
    const eid = editingId;
    $("modal-tx").classList.add("hidden");
    ctx.saveTx(payload, eid, false).finally(() => { isSavingTx = false; });
  };

  $("btn-repeat-tx").onclick = () => {
    if (isSavingTx) return;
    const amount = Math.max(0, Number($("direct-amount").value || 0)); if (amount <= 0) return;
    isSavingTx = true;
    const payload = { type: txType, amount, catId: selectedCatId, desc: $("tx-desc").value.trim(), timestamp: Date.now(), userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" };
    $("modal-tx").classList.add("hidden");
    ctx.saveTx(payload, null, true).finally(() => { isSavingTx = false; });
  };
  $("btn-delete-tx").onclick = () => { if (!editingId) return; const id = editingId; $("modal-tx").classList.add("hidden"); ctx.deleteTx(id); };

  // Media Móvil (MA) Compartida
  $("btn-toggle-ma").onclick = () => {
    $("ma-days-input").value = ctx.state.maDays || 7;
    $("btn-ma-off").classList.toggle("hidden", !ctx.state.maEnabled);
    $("modal-ma").classList.remove("hidden");
  };
  $("btn-close-ma").onclick = () => $("modal-ma").classList.add("hidden");
  document.querySelectorAll(".ma-preset").forEach(b => b.onclick = () => { $("ma-days-input").value = b.dataset.d; });
  $("btn-ma-save").onclick = async () => {
    const d = Math.max(2, Math.min(180, Math.round(Number($("ma-days-input").value || 7))));
    ctx.state.maEnabled = true; ctx.state.maDays = d;
    $("modal-ma").classList.add("hidden");
    await ctx.saveConfig(); ctx.toast(`〰️ Media Móvil (${d} días) activada`);
  };
  $("btn-ma-off").onclick = async () => {
    ctx.state.maEnabled = false;
    $("modal-ma").classList.add("hidden");
    await ctx.saveConfig(); ctx.toast("Media Móvil apagada");
  };

  const setSimType = t => { simType = t; $("sim-type-exp").style.cssText = t === "expense" ? "background:var(--red);color:#fff;" : ""; $("sim-type-inc").style.cssText = t === "income" ? "background:var(--green);color:#fff;" : ""; };
  $("sim-type-exp").onclick = () => setSimType("expense"); $("sim-type-inc").onclick = () => setSimType("income");
  $("btn-sim-date").onclick = () => openCalendar(simDateStr, ds => { simDateStr = ds; $("btn-sim-date").textContent = `📅 ${ds.split("-").reverse().join("/")}`; });
  $("btn-open-sim").onclick = () => {
    simDateStr = dayKey(Date.now()); $("btn-sim-date").textContent = "📅 Hoy";
    $("sim-include-sched").checked = ctx.state.includeSchedInProj !== false;
    setSimType("expense"); renderSimModal(); $("modal-sim").classList.remove("hidden");
  };
  $("btn-close-sim").onclick = () => $("modal-sim").classList.add("hidden");
  $("sim-include-sched").onchange = () => { ctx.state.includeSchedInProj = $("sim-include-sched").checked; ctx.refreshCharts(); renderSimModal(); renderProjectionPanel($("rec-proj-summary"), $("rec-proj-list")); };
  $("btn-add-sim").onclick = () => {
    if (isSavingSim) return;
    const title = $("sim-title").value.trim(), amount = Math.max(0, Number($("sim-amount").value || 0));
    if (!title || amount <= 0) return ctx.toast("Escribe concepto y monto");
    isSavingSim = true; $("sim-title").value = ""; $("sim-amount").value = "";
    if (!ctx.state.showProjection) { ctx.state.showProjection = true; ctx.refreshCharts(); }
    ctx.addSim({ title, amount, type: simType, date: simDateStr, userName: ctx.state.user.name }).finally(() => { isSavingSim = false; });
  };
  $("btn-clear-sim").onclick = () => { ctx.clearSim(); renderSimModal(); };

  const updateSlModalPreview = () => {
    const { mStartBal, curBal } = getMonthCloseAndBalance(ctx.state), val = Number($("sl-direct-limit").value);
    renderStopLoss3Cards($("sl-modal-3cards"), ctx.state, curBal, isNaN(val) ? null : val, mStartBal);
  };
  const setSlDir = d => {
    slDir = d; $("sl-dir-down").style.cssText = d < 0 ? "background:var(--red);color:#fff;" : ""; $("sl-dir-up").style.cssText = d > 0 ? "background:var(--green);color:#fff;" : "";
    const { mStartBal } = getMonthCloseAndBalance(ctx.state), delta = Math.abs(Number($("sl-delta").value || 0));
    $("sl-direct-limit").value = (mStartBal + slDir * delta).toFixed(2); updateSlModalPreview();
  };
  $("sl-dir-down").onclick = () => setSlDir(-1); $("sl-dir-up").onclick = () => setSlDir(1);
  $("sl-delta").oninput = () => setSlDir(slDir); $("sl-direct-limit").oninput = updateSlModalPreview;

  $("btn-config-sl").onclick = () => {
    const { mStartBal, curBal } = getMonthCloseAndBalance(ctx.state);
    $("sl-prev-close").textContent = fmtS(mStartBal); $("sl-cur-bal").textContent = fmtS(curBal);
    const curH = ctx.state.stopLossLimit !== null && ctx.state.stopLossLimit !== undefined ? Number(ctx.state.stopLossLimit) : (mStartBal - 500);
    const diff = curH - mStartBal; slDir = diff > 0 ? 1 : -1;
    $("sl-dir-down").style.cssText = slDir < 0 ? "background:var(--red);color:#fff;" : ""; $("sl-dir-up").style.cssText = slDir > 0 ? "background:var(--green);color:#fff;" : "";
    $("sl-delta").value = Math.abs(diff).toFixed(0); $("sl-direct-limit").value = curH;
    updateSlModalPreview(); $("modal-sl").classList.remove("hidden");
  };
  $("btn-close-sl").onclick = () => $("modal-sl").classList.add("hidden");
  $("btn-save-sl").onclick = async () => {
    const val = Number($("sl-direct-limit").value); if (isNaN(val)) return ctx.toast("Número inválido");
    ctx.state.stopLossLimit = val; $("modal-sl").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("🛑 Límite fijado");
  };

  $("btn-open-manual").onclick = () => $("modal-manual").classList.remove("hidden");
  $("btn-close-manual").onclick = () => $("modal-manual").classList.add("hidden");
  $("btn-close-ledger").onclick = () => $("modal-cat-ledger").classList.add("hidden");
  $("btn-close-excel").onclick = () => $("modal-excel").classList.add("hidden");
  $("btn-export-all-text").onclick = () => { const { start, end } = getPeriodRanges(ctx.state.recTimeframe, ctx.state.recOffset); showExcel(buildExcel(ctx.state.movements.filter(m => m.timestamp >= start && m.timestamp <= end)), "📋 Texto para Excel"); };
  $("btn-export-settings-excel").onclick = () => showExcel(buildExcel(ctx.state.movements), "📋 Todo el año (Excel)");
  $("btn-copy-textarea").onclick = async () => { try { await navigator.clipboard.writeText($("excel-textarea").value); ctx.toast("📋 ¡Copiado!"); } catch { $("excel-textarea").select(); document.execCommand("copy"); ctx.toast("📋 Copiado"); } };

  $("btn-new-cat").onclick = () => openCatModal(null); $("btn-close-new-cat").onclick = () => $("modal-new-cat").classList.add("hidden");
  $("btn-del-cat").onclick = async () => {
    if (!editingCatId || ctx.state.categories.length <= 2) return ctx.toast("Deja al menos 2");
    ctx.state.categories = ctx.state.categories.filter(x => x.id !== editingCatId);
    $("modal-new-cat").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("🗑️ Eliminada");
  };
  $("btn-save-new-cat").onclick = async () => {
    const emoji = $("nc-emoji").value.trim() || "🏷️", name = $("nc-name").value.trim(), group = $("nc-group").value, color = $("nc-color").value;
    if (!name) return ctx.toast("Escribe el nombre");
    if (editingCatId) { const i = ctx.state.categories.findIndex(x => x.id === editingCatId); if (i >= 0) ctx.state.categories[i] = { ...ctx.state.categories[i], emoji, name, group, type: group === "ingreso" ? "income" : "expense", color }; }
    else ctx.state.categories.push({ id: "cat_" + Date.now(), emoji, name, group, type: group === "ingreso" ? "income" : "expense", color });
    $("modal-new-cat").classList.add("hidden"); await ctx.saveConfig(); ctx.toast("✅ Guardada");
  };

  $("btn-new-member").onclick = () => $("modal-member").classList.remove("hidden"); $("btn-close-member").onclick = () => $("modal-member").classList.add("hidden");
  $("btn-save-member").onclick = async () => {
    const name = $("mem-name").value.trim(), userVal = $("mem-user").value.trim(), pass = $("mem-pass").value, color = $("mem-color").value;
    if (!name || !userVal || pass.length < 6) return ctx.toast("Completa todos los campos (clave 6+)");
    await ctx.addMember({ name, userVal, pass, color }); $("modal-member").classList.add("hidden");
  };
}

function renderDescSuggestions() {
  const box = $("desc-suggest"); if (!box || !ctx) return;
  const q = ($("tx-desc").value || "").trim().toLowerCase(), map = {};
  (ctx.state.movements || []).forEach(m => {
    const d = (m.desc || "").trim(); if (!d || d === "-") return;
    const k = d.toLowerCase(); if (!map[k]) map[k] = { text: d, count: 0, same: 0, last: 0 };
    map[k].count++; if (m.type === txType) map[k].same++;
    if (m.timestamp > map[k].last) { map[k].last = m.timestamp; map[k].text = d; }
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

  $("btn-ledger-prev").classList.remove("hidden"); $("btn-ledger-next").classList.remove("hidden");
  $("btn-ledger-prev").onclick = () => openDayLedger(shiftDay(dk, -1)); $("btn-ledger-next").onclick = () => openDayLedger(shiftDay(dk, 1));
  $("ledger-title").textContent = `📅 ${tag}${titleDate}`;
  $("ledger-total").innerHTML = `${inc > 0 ? `<span style="color:var(--green-bright);">+${fmtS(inc)}</span> ` : ""}<span style="color:var(--red);">-${fmtS(exp)}</span>`;

  const w = $("ledger-list"); w.innerHTML = "";
  list.forEach(mov => {
    const c = ctx.state.categories.find(x => x.id === mov.catId) || { emoji: "📦", name: "Otros" }, r = document.createElement("div"); r.className = "tx-item";
    r.innerHTML = `<div style="display:flex;align-items:center;gap:9px;flex:1;min-width:0;"><div class="tx-emoji">${c.emoji}</div><div style="min-width:0;"><div style="font-size:13px;font-weight:700;">${c.name}${mov.desc ? ` · <span style="font-weight:400;color:var(--muted);">${mov.desc}</span>` : ""}</div><div style="font-size:11px;color:var(--muted);">${fmtTime(mov.timestamp)} · ${mov.userName || "Pareja"}</div></div></div><div class="tabular" style="font-weight:800;color:${mov.type === "income" ? "var(--green-bright)" : "var(--red)"};">${mov.type === "income" ? "+" : "-"}${fmtS(mov.amount)}</div>`;
    r.onclick = () => { $("modal-cat-ledger").classList.add("hidden"); openTxModal(mov); }; w.appendChild(r);
  });
  const { curBal } = getMonthCloseAndBalance(ctx.state), { allEvents } = computeMonthProjection(ctx.state, curBal), dayEvs = allEvents.filter(e => e.date === dk);
  dayEvs.forEach(e => { const r = document.createElement("div"); r.className = "tx-item"; r.style.borderColor = e.isAuto ? "rgba(56,189,248,0.4)" : "rgba(245,158,11,0.45)"; r.innerHTML = `<div><div style="font-size:13px;font-weight:700;">${e.isAuto ? "📅" : "🔮"} ${e.title}</div><div style="font-size:11px;color:var(--muted);">${e.isAuto ? "Programado" : "Simulado"}</div></div><div class="tabular" style="font-weight:700;color:${e.type==="income"?"var(--green-bright)":"var(--cyan)"};">${e.type==="income"?"+":"-"}${fmtS(e.amount)}</div>`; w.appendChild(r); });
  if (!list.length && !dayEvs.length) w.innerHTML = `<div style="text-align:center;color:var(--muted);padding:16px;font-size:12.5px;">Sin gastos ni ingresos registrados este día</div>`;

  $("btn-copy-cat-excel").onclick = () => showExcel(buildExcel(list), `📋 ${titleDate}`);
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
    r.innerHTML = `<div style="min-width:0;flex:1;"><div style="font-size:13px;font-weight:700;">${item.isAuto ? "📅" : "🔮"} ${item.title}</div><div style="font-size:11px;color:var(--muted);">${item.date.split("-").reverse().join("/")} · ${item.isAuto ? "Pago programado" : `Simulado (${item.userName||"Pareja"})`}</div><div style="font-size:11px;color:var(--cyan);margin-top:2px;" class="tabular">Saldo proyectado: <strong>${fmtS(runningBal)}</strong></div></div><div style="display:flex;align-items:center;gap:5px;"><span class="tabular" style="font-weight:800;font-size:13px;color:${item.type==="income"?"var(--green-bright)":"var(--red)"};">${item.type==="income"?"+":"-"}${fmtS(item.amount)}</span>${item.isAuto ? "" : `<button class="btn btn-green btn-sm btn-realize" title="Pasar a real">✅</button><button class="btn btn-ghost btn-sm btn-del-s" style="color:var(--red);">✕</button>`}</div>`;
    if (!item.isAuto) { r.querySelector(".btn-realize").onclick = () => ctx.realizeSim(item); r.querySelector(".btn-del-s").onclick = () => ctx.deleteSim(item.id); }
    listEl.appendChild(r);
  });
  if (!allEvents.length) listEl.innerHTML = `<div style="text-align:center;color:var(--muted);font-size:12px;padding:14px;">Sin pagos ni gastos simulados</div>`;
}

export function renderSimModal() { if (ctx && !$("modal-sim").classList.contains("hidden")) renderProjectionPanel($("sim-modal-summary"), $("sim-list")); }

function updateDateBtn() { $("btn-pick-date").textContent = txDateStr === dayKey(Date.now()) ? "📅 Hoy" : `📅 ${txDateStr.split("-").reverse().join("/")}`; }
function renderQuickAmounts() {
  const bar = $("quick-amt-bar"); bar.innerHTML = "";
  (ctx.state.quickAmounts || [2.5, 10, 20, 50]).forEach(val => {
    const b = document.createElement("button"); b.type = "button"; b.className = "quick-amt-pill tabular";
    b.textContent = `S/ ${Number(val)}`; b.onclick = () => { $("direct-amount").value = Number(val); }; bar.appendChild(b);
  });
}
function renderTxCats() {
  const g = $("tx-cat-grid"), cats = ctx.state.categories.filter(c => c.type === txType);
  if (!cats.some(c => c.id === selectedCatId) && cats.length) selectedCatId = cats[0].id;
  g.innerHTML = "";
  cats.forEach(c => {
    const b = document.createElement("button"); b.type = "button"; b.className = `emoji-cat-btn ${c.id === selectedCatId ? "active" : ""}`;
    b.innerHTML = `<span>${c.emoji}</span><span>${c.name}</span>`; b.onclick = () => { selectedCatId = c.id; renderTxCats(); }; g.appendChild(b);
  });
}
function setTxType(t) { txType = t; $("type-expense").style.cssText = t === "expense" ? "background:var(--red);color:#fff;" : ""; $("type-income").style.cssText = t === "income" ? "background:var(--green);color:#fff;" : ""; renderTxCats(); renderDescSuggestions(); }

export function openTxModal(ex = null) {
  isSavingTx = false; editingId = ex ? ex.id : null; txType = ex ? ex.type : "expense"; selectedCatId = ex ? ex.catId : "comida";
  const ts = ex ? ex.timestamp : Date.now(); txDateStr = dayKey(ts);
  $("tx-modal-title").textContent = ex ? "Editar Registro" : "Anotar Movimiento";
  $("btn-delete-tx").classList.toggle("hidden", !ex); $("btn-repeat-tx").classList.toggle("hidden", !ex);
  $("tx-desc").value = ex ? (ex.desc || "") : ""; $("tx-time").value = fmtTime(ts); $("direct-amount").value = ex ? ex.amount : "";
  $("desc-suggest").classList.add("hidden"); updateDateBtn(); renderQuickAmounts(); setTxType(txType);
  $("modal-tx").style.zIndex = "101"; $("modal-tx").classList.remove("hidden");
  if (!ex) setTimeout(() => $("direct-amount").focus(), 100);
}
export function openCatModal(cat = null) {
  editingCatId = cat ? cat.id : null; $("nc-modal-title").textContent = cat ? "✏️ Editar Categoría" : "🏷️ Nueva Categoría";
  $("nc-emoji").value = cat ? cat.emoji : ""; $("nc-name").value = cat ? cat.name : "";
  $("nc-group").value = cat ? cat.group : "diario"; $("nc-color").value = cat ? cat.color : "#38bdf8";
  $("btn-del-cat").classList.toggle("hidden", !cat); $("modal-new-cat").classList.remove("hidden");
}
function buildExcel(movs) {
  return ["Fecha\tHora\tCategoría\tGrupo\tTipo\tDescripción\tMonto (S/)\tUsuario", ...[...movs].sort((a,b)=>a.timestamp-b.timestamp).map(m => {
    const c = ctx.state.categories.find(x => x.id === m.catId) || { emoji: "📦", name: "Otros", group: "secundario" };
    return `${fmtDate(m.timestamp)}\t${fmtTime(m.timestamp)}\t${c.emoji} ${c.name}\t${MACRO_GROUPS[c.group]?.name||c.group}\t${m.type==="income"?"Ingreso":"Gasto"}\t${(m.desc||"-").replace(/\t|\n/g," ")}\t${Number(m.amount).toFixed(2)}\t${m.userName||"Pareja"}`;
  })].join("\n");
}
export function showExcel(txt, title = "📋 Texto") { $("excel-modal-title").textContent = title; $("excel-textarea").value = txt; $("modal-excel").style.zIndex = "102"; $("modal-excel").classList.remove("hidden"); }
export function openCategoryLedger(catId) {
  const c = ctx.state.categories.find(x => x.id === catId) || { emoji: "📦", name: "Otros" }, { start, end } = getPeriodRanges(ctx.state.timeframe, ctx.state.periodOffset);
  const list = ctx.state.movements.filter(m => m.catId === catId && m.timestamp >= start && m.timestamp <= end).sort((a,b) => b.timestamp - a.timestamp);
  $("btn-ledger-prev").classList.add("hidden"); $("btn-ledger-next").classList.add("hidden");
  $("ledger-title").textContent = `${c.emoji} ${c.name}`; $("ledger-total").textContent = `Total: ${fmtS(list.reduce((s,m)=>s+Number(m.amount),0))}`;
  const w = $("ledger-list"); w.innerHTML = "";
  list.forEach(m => {
    const r = document.createElement("div"); r.className = "tx-item";
    r.innerHTML = `<div><div style="font-size:13px;font-weight:700;">${m.desc||c.name}</div><div style="font-size:11px;color:var(--muted);">${fmtDate(m.timestamp)} ${fmtTime(m.timestamp)} · ${m.userName||"Pareja"}</div></div><div class="tabular" style="font-weight:800;color:${m.type==="income"?"var(--green-bright)":"var(--red)"};">${m.type==="income"?"+":"-"}${fmtS(m.amount)}</div>`;
    r.onclick = () => { $("modal-cat-ledger").classList.add("hidden"); openTxModal(m); }; w.appendChild(r);
  });
  $("btn-copy-cat-excel").onclick = () => showExcel(buildExcel(list), `📋 ${c.name} (Excel)`); $("modal-cat-ledger").style.zIndex = "100"; $("modal-cat-ledger").classList.remove("hidden");
}
