import { MACRO_GROUPS, fmtS, fmtDate, fmtTime, getPeriodRanges, getLastMonthSpend } from './charts.js';

const $ = id => document.getElementById(id);
const toLocalISO = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

let ctx, editingId = null, txType = "expense", selectedCatId = "comida", useKeypad = false;

export function initModals(appCtx) {
  ctx = appCtx;
  document.querySelectorAll(".wheel-col").forEach(col => {
    col.innerHTML = `<div class="wheel-pad"></div>` + Array.from({ length: 10 }, (_, d) => `<div class="wheel-digit">${d}</div>`).join("") + `<div class="wheel-pad"></div>`;
    col.addEventListener("scroll", () => $("wheel-preview").textContent = fmtS(getWheelAmt()));
  });

  $("type-expense").onclick = () => setTxType("expense");
  $("type-income").onclick = () => setTxType("income");
  $("btn-open-add").onclick = () => openTxModal(null);
  $("btn-close-tx").onclick = () => $("modal-tx").classList.add("hidden");
  $("btn-toggle-keypad").onclick = () => {
    const cur = getWheelAmt(); useKeypad = !useKeypad;
    $("wheel-box").classList.toggle("hidden", useKeypad); $("keypad-box").classList.toggle("hidden", !useKeypad);
    $("btn-toggle-keypad").textContent = useKeypad ? "🎡 Rueditas" : "⌨️ Digitar";
    if (useKeypad) { $("direct-amount").value = cur > 0 ? cur : ""; $("direct-amount").focus(); } else setWheels(cur);
  };
  $("direct-amount").oninput = () => $("wheel-preview").textContent = fmtS(getWheelAmt());
  $("btn-save-tx").onclick = async () => {
    const amount = getWheelAmt(); if (amount <= 0) return ctx.toast("Ingresa un monto mayor a 0");
    const payload = { type: txType, amount, catId: selectedCatId, desc: $("tx-desc").value.trim(), timestamp: new Date($("tx-datetime").value).getTime() || Date.now(), userId: ctx.state.user.uid, userName: ctx.state.user.name, userColor: ctx.state.user.color || "#38bdf8" };
    await ctx.saveTx(payload, editingId);
    $("modal-tx").classList.add("hidden");
  };
  $("btn-delete-tx").onclick = async () => { if (editingId) { await ctx.deleteTx(editingId); $("modal-tx").classList.add("hidden"); } };

  $("btn-config-sl").onclick = () => {
    $("sl-prev-month").value = getLastMonthSpend(ctx.state).toFixed(2);
    $("sl-reduce").value = ctx.state.stopLossReduce || 300;
    const upd = () => $("sl-preview-limit").textContent = fmtS(Math.max(0, Number($("sl-prev-month").value||0) - Number($("sl-reduce").value||0)));
    $("sl-prev-month").oninput = upd; $("sl-reduce").oninput = upd; upd();
    $("modal-sl").classList.remove("hidden");
  };
  $("btn-close-sl").onclick = () => $("modal-sl").classList.add("hidden");
  $("btn-save-sl").onclick = async () => {
    ctx.state.stopLossPrevOverride = Number($("sl-prev-month").value || 0);
    ctx.state.stopLossReduce = Number($("sl-reduce").value || 0);
    await ctx.saveConfig(); $("modal-sl").classList.add("hidden"); ctx.toast("🛑 Límite actualizado");
  };

  $("btn-close-ledger").onclick = () => $("modal-cat-ledger").classList.add("hidden");
  $("btn-close-excel").onclick = () => $("modal-excel").classList.add("hidden");
  $("btn-export-all-text").onclick = () => { const { start } = getPeriodRanges(ctx.state.timeframe); showExcel(buildExcel(ctx.state.movements.filter(m => m.timestamp >= start))); };
  $("btn-export-settings-excel").onclick = () => showExcel(buildExcel(ctx.state.movements));
  $("btn-copy-textarea").onclick = async () => {
    try { await navigator.clipboard.writeText($("excel-textarea").value); ctx.toast("📋 ¡Copiado!"); }
    catch { $("excel-textarea").select(); document.execCommand("copy"); ctx.toast("📋 Copiado"); }
  };

  $("btn-new-cat").onclick = () => $("modal-new-cat").classList.remove("hidden");
  $("btn-close-new-cat").onclick = () => $("modal-new-cat").classList.add("hidden");
  $("btn-save-new-cat").onclick = async () => {
    const emoji = $("nc-emoji").value.trim() || "🏷️", name = $("nc-name").value.trim(), group = $("nc-group").value, color = $("nc-color").value;
    if (!name) return ctx.toast("Escribe el nombre");
    ctx.state.categories.push({ id: "cat_" + Date.now(), emoji, name, group, type: group === "ingreso" ? "income" : "expense", color });
    await ctx.saveConfig(); $("nc-emoji").value = ""; $("nc-name").value = ""; $("modal-new-cat").classList.add("hidden"); ctx.toast("✅ Categoría creada");
  };

  $("btn-new-member").onclick = () => $("modal-member").classList.remove("hidden");
  $("btn-close-member").onclick = () => $("modal-member").classList.add("hidden");
  $("btn-save-member").onclick = async () => {
    const name = $("mem-name").value.trim(), userVal = $("mem-user").value.trim(), pass = $("mem-pass").value, color = $("mem-color").value;
    if (!name || !userVal || pass.length < 6) return ctx.toast("Completa todos los campos (clave 6+ caracteres)");
    await ctx.addMember({ name, userVal, pass, color });
    $("modal-member").classList.add("hidden");
  };
}

function getWheelAmt() {
  if (useKeypad) return Math.max(0, Number($("direct-amount").value || 0));
  const d = [...document.querySelectorAll(".wheel-col")].map(c => Math.min(9, Math.max(0, Math.round(c.scrollTop / 42))));
  return Number((Number(d.slice(0, 4).join("")) + Number(d.slice(4, 6).join("")) / 100).toFixed(2));
}
function setWheels(amt) {
  const [s, c] = Math.min(9999.99, Math.max(0, Number(amt || 0))).toFixed(2).split("."), str = s.padStart(4, "0") + c.padStart(2, "0");
  requestAnimationFrame(() => { document.querySelectorAll(".wheel-col").forEach((col, i) => col.scrollTop = Number(str[i]) * 42); $("wheel-preview").textContent = fmtS(getWheelAmt()); });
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
function setTxType(t) {
  txType = t; $("type-expense").style.cssText = t === "expense" ? "background:var(--red);color:#fff;" : "";
  $("type-income").style.cssText = t === "income" ? "background:var(--green);color:#fff;" : ""; renderTxCats();
}
export function openTxModal(ex = null) {
  editingId = ex ? ex.id : null; txType = ex ? ex.type : "expense"; selectedCatId = ex ? ex.catId : "comida";
  $("tx-modal-title").textContent = ex ? "Editar Registro" : "Anotar Movimiento";
  $("btn-delete-tx").classList.toggle("hidden", !ex);
  $("tx-desc").value = ex ? (ex.desc || "") : ""; $("tx-datetime").value = toLocalISO(ex ? ex.timestamp : Date.now());
  setTxType(txType); useKeypad = ex && Number(ex.amount) > 9999;
  $("wheel-box").classList.toggle("hidden", useKeypad); $("keypad-box").classList.toggle("hidden", !useKeypad);
  $("direct-amount").value = ex ? ex.amount : ""; $("modal-tx").classList.remove("hidden"); setWheels(ex ? ex.amount : 0);
}
function buildExcel(movs) {
  return ["Fecha\tHora\tCategoría\tGrupo\tTipo\tDescripción\tMonto (S/)\tUsuario", ...[...movs].sort((a,b)=>a.timestamp-b.timestamp).map(m => {
    const c = ctx.state.categories.find(x => x.id === m.catId) || { emoji: "📦", name: "Otros", group: "secundario" };
    return `${fmtDate(m.timestamp)}\t${fmtTime(m.timestamp)}\t${c.emoji} ${c.name}\t${MACRO_GROUPS[c.group]?.name||c.group}\t${m.type==="income"?"Ingreso":"Gasto"}\t${(m.desc||"-").replace(/\t|\n/g," ")}\t${Number(m.amount).toFixed(2)}\t${m.userName||"Pareja"}`;
  })].join("\n");
}
export function showExcel(txt) { $("excel-textarea").value = txt; $("modal-excel").classList.remove("hidden"); }
export function openCategoryLedger(catId) {
  const c = ctx.state.categories.find(x => x.id === catId) || { emoji: "📦", name: "Otros" }, { start } = getPeriodRanges(ctx.state.timeframe);
  const list = ctx.state.movements.filter(m => m.catId === catId && m.timestamp >= start).sort((a,b) => b.timestamp - a.timestamp);
  $("ledger-title").textContent = `${c.emoji} ${c.name}`; $("ledger-total").textContent = `Total: ${fmtS(list.reduce((s,m)=>s+Number(m.amount),0))}`;
  const w = $("ledger-list"); w.innerHTML = "";
  list.forEach(m => { const r = document.createElement("div"); r.className = "tx-item"; r.innerHTML = `<div><div style="font-size:13px;font-weight:700;">${m.desc||c.name}</div><div style="font-size:11px;color:var(--muted);">${fmtDate(m.timestamp)} ${fmtTime(m.timestamp)} · ${m.userName||"Pareja"}</div></div><div class="tabular" style="font-weight:800;color:var(--red);">-${fmtS(m.amount)}</div>`; r.onclick = () => { $("modal-cat-ledger").classList.add("hidden"); openTxModal(m); }; w.appendChild(r); });
  $("btn-copy-cat-excel").onclick = () => showExcel(buildExcel(list)); $("modal-cat-ledger").classList.remove("hidden");
}
