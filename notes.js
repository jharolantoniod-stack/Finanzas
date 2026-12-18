import { fmtDate, fmtTime } from './charts.js';

const $ = id => document.getElementById(id);

export function renderNotesUI(state, ctx) {
  const myUid = state.user?.uid;
  const all = [...(state.notes || [])].sort((a, b) => b.timestamp - a.timestamp);
  const unreadForMe = all.filter(n => !n.readAt && (n.toUid === myUid || (n.toUid === "all" && n.fromUid !== myUid)));

  const badge = $("nav-notes-badge");
  if (badge) {
    badge.textContent = String(unreadForMe.length);
    badge.classList.toggle("hidden", unreadForMe.length === 0);
  }

  const banner = $("notes-alert-banner");
  if (banner) {
    banner.innerHTML = "";
    unreadForMe.forEach(n => {
      const div = document.createElement("div");
      div.className = "alert-banner alert-note";
      div.innerHTML = `
        <div style="flex:1;min-width:0;">
          <div>💬 <strong style="color:${n.fromColor||"#d8b4fe"};">De ${n.fromName}:</strong> ${n.text}</div>
          <div style="font-size:10px;opacity:0.75;margin-top:2px;">${fmtDate(n.timestamp)} ${fmtTime(n.timestamp)}</div>
        </div>
        <div style="display:flex;gap:5px;flex-shrink:0;">
          <button class="btn btn-ghost btn-sm btn-n-reply" title="Responder">↩️</button>
          <button class="btn btn-green btn-sm btn-n-ok">👍 OK</button>
        </div>`;
      div.querySelector(".btn-n-ok").onclick = () => ctx.markNoteOk(n.id);
      div.querySelector(".btn-n-reply").onclick = async () => { await ctx.markNoteOk(n.id); openNotesModal(state, ctx, n.fromUid); };
      banner.appendChild(div);
    });
  }

  const listBox = $("notes-list");
  if (!listBox || $("modal-notes").classList.contains("hidden")) return;
  listBox.innerHTML = all.length ? "" : `<div style="text-align:center;color:var(--muted);padding:16px;font-size:12.5px;">Aún no hay notas enviadas</div>`;

  all.forEach(n => {
    const isMine = n.fromUid === myUid;
    const isForMe = !n.readAt && (n.toUid === myUid || (n.toUid === "all" && !isMine));
    const status = n.readAt
      ? `<span style="color:var(--green-bright);font-weight:700;">✅ OK · Leído por ${n.okByName || n.toName} (${fmtTime(n.readAt)})</span>`
      : `<span style="color:var(--amber);font-weight:600;">⏳ Pendiente de leer</span>`;

    const row = document.createElement("div");
    row.className = "tx-item";
    row.style.borderColor = isForMe ? "var(--purple)" : "var(--border)";
    row.innerHTML = `
      <div style="flex:1;min-width:0;">
        <div style="font-size:11px;color:var(--muted);margin-bottom:2px;">
          <strong style="color:${n.fromColor||"var(--cyan)"};">${n.fromName}</strong> → <strong>${n.toName}</strong> · ${fmtDate(n.timestamp)} ${fmtTime(n.timestamp)}
        </div>
        <div style="font-size:13px;font-weight:600;margin-bottom:4px;">${n.text}</div>
        <div style="font-size:11px;">${status}</div>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0;">
        ${isForMe ? `<button class="btn btn-green btn-sm btn-ok">👍 OK</button><button class="btn btn-ghost btn-sm btn-rep">↩️</button>` : ""}
        <button class="btn btn-ghost btn-sm btn-del" style="color:var(--red);">🗑️</button>
      </div>`;
    if (isForMe) {
      row.querySelector(".btn-ok").onclick = () => ctx.markNoteOk(n.id);
      row.querySelector(".btn-rep").onclick = async () => { await ctx.markNoteOk(n.id); $("note-to").value = n.fromUid; $("note-text").focus(); };
    }
    row.querySelector(".btn-del").onclick = () => ctx.deleteNote(n.id);
    listBox.appendChild(row);
  });
}

export function openNotesModal(state, ctx, preselectUid = null) {
  const sel = $("note-to");
  const others = Object.values(state.usersMap || {}).filter(u => u.uid !== state.user?.uid);
  sel.innerHTML = others.map(u => `<option value="${u.uid}">Para: ${u.name}</option>`).join("") + `<option value="all">Para: Todos</option>`;
  if (preselectUid && [...sel.options].some(o => o.value === preselectUid)) sel.value = preselectUid;
  $("btn-close-notes").onclick = () => $("modal-notes").classList.add("hidden");
  $("btn-send-note").onclick = async () => {
    const text = $("note-text").value.trim(), toUid = sel.value;
    const toName = toUid === "all" ? "Todos" : (state.usersMap[toUid]?.name || "Pareja");
    if (!text) return ctx.toast("Escribe una nota primero");
    await ctx.addNote(toUid, toName, text);
    $("note-text").value = "";
  };
  $("modal-notes").classList.remove("hidden");
  renderNotesUI(state, ctx);
  setTimeout(() => $("note-text").focus(), 120);
}
