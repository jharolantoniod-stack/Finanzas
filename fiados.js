import { fmtS, fmtDate } from './charts.js';

const $ = id => document.getElementById(id);

export function renderFiadosUI(state, ctx) {
  const box = $("fiados-list");
  if (!box) return;
  const stores = state.fiadoStores && state.fiadoStores.length
    ? state.fiadoStores
    : [{ id: "tienda", emoji: "🏪", name: "Tienda" }];

  const pending = (state.movements || []).filter(m => m.fiado === true && m.type === "expense");
  box.innerHTML = "";

  stores.forEach(st => {
    const items = pending.filter(m => m.fiadoStoreId === st.id).sort((a, b) => b.timestamp - a.timestamp);
    const total = items.reduce((s, m) => s + Number(m.amount || 0), 0);
    const card = document.createElement("div");
    card.className = "day-group";
    card.style.borderColor = total > 0 ? "rgba(245,158,11,0.55)" : "var(--border)";

    card.innerHTML = `
      <div class="day-header" style="flex-wrap:wrap;gap:6px;border-bottom-color:var(--border);">
        <div style="display:flex;align-items:center;gap:6px;cursor:pointer;" class="fst-edit-trigger">
          <span style="font-size:19px;">${st.emoji}</span>
          <div>
            <div style="font-size:13.5px;color:var(--text);">${st.name} <span style="font-size:10.5px;color:var(--cyan);">✎</span></div>
            <div style="font-size:10.5px;color:var(--muted);">${items.length} apunte(s) pendiente(s)</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <strong class="tabular" style="font-size:14px;color:${total > 0 ? "var(--amber)" : "var(--green-bright)"};">${fmtS(total)}</strong>
          <button class="btn btn-ghost btn-sm btn-fst-add">+ Fiado</button>
          ${items.length ? `<button class="btn btn-green btn-sm btn-fst-payall">✅ Pagar</button>` : ""}
        </div>
      </div>
      <div class="fst-items"></div>`;

    card.querySelector(".fst-edit-trigger").onclick = () => openFiadoStoreModal(st, state, ctx);
    card.querySelector(".btn-fst-add").onclick = () => ctx.openTxFiado(st.id);
    if (items.length) card.querySelector(".btn-fst-payall").onclick = () => ctx.payFiadoItems(items.map(i => i.id), st.name, total);

    const listEl = card.querySelector(".fst-items");
    if (!items.length) {
      listEl.innerHTML = `<div style="font-size:11.5px;color:var(--muted);padding:6px 4px;">✔ Sin deuda pendiente en ${st.name}</div>`;
    } else {
      items.forEach(m => {
        const cat = state.categories.find(c => c.id === m.catId) || { emoji: "📦", name: "Otros" };
        const row = document.createElement("div"); row.className = "tx-item";
        row.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;">
            <div class="tx-emoji" style="width:32px;height:32px;font-size:16px;">${cat.emoji}</div>
            <div style="min-width:0;">
              <div style="font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.desc || cat.name}</div>
              <div style="font-size:10.5px;color:var(--muted);">${fmtDate(m.timestamp)} · ${cat.name}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <span class="tabular" style="font-size:13px;font-weight:800;color:var(--amber);">${fmtS(m.amount)}</span>
            <button class="btn btn-green btn-sm btn-pay-one">✅</button>
          </div>`;
        row.onclick = e => { if (e.target.tagName !== "BUTTON") ctx.editTx(m); };
        row.querySelector(".btn-pay-one").onclick = () => ctx.payFiadoItems([m.id], m.desc || cat.name, Number(m.amount));
        listEl.appendChild(row);
      });
    }
    box.appendChild(card);
  });
}

export function openFiadoStoreModal(ex, state, ctx) {
  const m = $("modal-fiado-store"); if (!m) return;
  $("fs-store-title").textContent = ex ? "✏️ Editar Tienda / Comercio" : "🏪 Nueva Tienda";
  $("fst-emoji").value = ex ? ex.emoji : "🏪";
  $("fst-name").value = ex ? ex.name : "";
  $("btn-del-fstore").classList.toggle("hidden", !ex);
  $("btn-close-fstore").onclick = () => m.classList.add("hidden");

  $("btn-del-fstore").onclick = async () => {
    if (!ex) return;
    if ((state.fiadoStores || []).length <= 1) return ctx.toast("Deja al menos 1 tienda");
    state.fiadoStores = state.fiadoStores.filter(x => x.id !== ex.id);
    m.classList.add("hidden"); await ctx.saveConfig(); ctx.toast("🗑️ Tienda eliminada");
  };
  $("btn-save-fstore").onclick = async () => {
    const emoji = $("fst-emoji").value.trim() || "🏪", name = $("fst-name").value.trim();
    if (!name) return ctx.toast("Escribe el nombre de la tienda");
    if (!Array.isArray(state.fiadoStores)) state.fiadoStores = [{ id: "tienda", emoji: "🏪", name: "Tienda" }];
    if (ex) {
      const idx = state.fiadoStores.findIndex(x => x.id === ex.id);
      if (idx >= 0) state.fiadoStores[idx] = { ...state.fiadoStores[idx], emoji, name };
    } else state.fiadoStores.push({ id: "st_" + Date.now(), emoji, name });
    m.classList.add("hidden"); await ctx.saveConfig(); ctx.toast("✅ Tienda guardada");
  };
  m.classList.remove("hidden");
}
