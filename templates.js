export function injectModals() {
  const root = document.getElementById("modals-root");
  if (!root || root.dataset.done) return;
  root.dataset.done = "1";
  root.innerHTML = `
<div id="modal-ma" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;"><div style="font-size:16px;font-weight:800;">〰️ Media Móvil (MA)</div><button class="btn btn-ghost btn-sm" id="btn-close-ma">✕</button></div>
  <p style="font-size:12px;color:var(--muted);margin:0 0 10px;">Línea lila sutil que suaviza tu Capital real y Proyección. Queda fija hasta que la edites o apagues.</p>
  <div class="quick-amt-bar" style="margin-bottom:10px;">
    <button type="button" class="quick-amt-pill ma-preset" data-d="7">7 días</button>
    <button type="button" class="quick-amt-pill ma-preset" data-d="14">14 días</button>
    <button type="button" class="quick-amt-pill ma-preset" data-d="21">21 días</button>
    <button type="button" class="quick-amt-pill ma-preset" data-d="30">30 días</button>
  </div>
  <div style="margin-bottom:12px;"><label style="font-size:11.5px;color:var(--muted);display:block;margin-bottom:4px;">Rango de días (ej. 7)</label><input id="ma-days-input" type="number" inputmode="numeric" min="2" max="180" value="7" style="font-size:20px;font-weight:800;text-align:center;" /></div>
  <div style="display:flex;gap:8px;"><button id="btn-ma-off" class="btn btn-red" style="flex:1;">Apagar</button><button id="btn-ma-save" class="btn btn-primary" style="flex:2;">Aplicar Media</button></div>
</div></div>

<div id="modal-manual" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><div style="font-size:16px;font-weight:800;">📖 Manual Rápido de Uso</div><button class="btn btn-ghost btn-sm" id="btn-close-manual">✕</button></div>
  <details class="manual-item" open><summary>1. ⚡ Registrar rápido (+) y botones frecuentes</summary><p>Toca <strong>+</strong>, digita el monto y descripción arriba (con sugerencias del historial), elige emoji y toca <strong>✔ Guardar</strong>.</p></details>
  <details class="manual-item"><summary>2. 📈 Gráfico diario, Media Móvil y Stop Loss</summary><p>Cada punto muestra el cierre del día. Toca un día para ver sus gastos con flechas ◀ ▶. Activa <strong>〰️ MA</strong> para ver la tendencia promedio en lila sobre tu capital y proyección.</p></details>
  <details class="manual-item"><summary>3. 🔮 Proyección Mensual y botón ✅ Realizar</summary><p>Descuenta automáticamente tus Pagos Programados según su periodo (mensual/anual/cuotas) y suma tus simulados en <strong>🔮 Simular</strong>.</p></details>
  <details class="manual-item"><summary>4. 📅 Pagos, Eventos y 💬 Notas entre usuarios</summary><p>Los Pagos Programados tiñen la app de amarillo (3 días antes) o rojo (hoy/vencido) hasta marcar <strong>✅ Pagado</strong>. Con <strong>💬 Notas</strong> puedes preguntar y confirmar con <strong>👍 OK</strong>.</p></details>
  <details class="manual-item"><summary>5. 🍩 3 Donas, Comparativa Anual y Telegram</summary><p>En <strong>Porcentajes</strong> ves tus 3 donas y la gráfica <strong>Ene - Dic</strong>. En <strong>Registros</strong> puedes enviar tu resumen en 1 toque por <strong>✈️ TG</strong>, <strong>💬 WA</strong> o <strong>📋 Excel</strong>.</p></details>
  <details class="manual-item"><summary>6. 📱 Instalar en Celular y Laptop / PC</summary><p>En Android/iPhone: Chrome/Safari → <em>Agregar a pantalla de inicio</em>. En Laptop/PC: abre el link en Chrome/Edge y se ajusta a 2 columnas.</p></details>
</div></div>

<div id="modal-notes" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;"><div style="font-size:16px;font-weight:800;">💬 Notas y Preguntas</div><button class="btn btn-ghost btn-sm" id="btn-close-notes">✕</button></div>
  <div style="display:grid;grid-template-columns:115px 1fr;gap:7px;margin-bottom:7px;"><select id="note-to"></select><input id="note-text" type="text" placeholder="Escribe una nota o pregunta..." maxlength="160" /></div>
  <button id="btn-send-note" class="btn btn-primary" style="width:100%;margin-bottom:12px;">Enviar Nota</button>
  <div id="notes-list"></div>
</div></div>

<div id="modal-sl" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;"><div style="font-size:16px;font-weight:800;">🛑 Límite Stop Loss</div><button class="btn btn-ghost btn-sm" id="btn-close-sl">✕</button></div>
  <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:9px 11px;font-size:12px;margin-bottom:10px;display:flex;justify-content:space-between;"><span>Cierre mes ant.: <strong id="sl-prev-close" class="tabular">S/ 0</strong></span><span>Hoy: <strong id="sl-cur-bal" class="tabular">S/ 0</strong></span></div>
  <div class="seg-bar" style="margin-bottom:8px;"><button type="button" class="seg-btn active" id="sl-dir-down" style="background:var(--red);color:#fff;">▼ Abajo (-)</button><button type="button" class="seg-btn" id="sl-dir-up">▲ Arriba (+)</button></div>
  <div style="margin-bottom:8px;"><label style="font-size:11.5px;color:var(--muted);display:block;margin-bottom:4px;">¿Por cuánto?</label><input id="sl-delta" type="number" inputmode="decimal" step="10" placeholder="Ej. 500" /></div>
  <div style="margin-bottom:10px;"><label style="font-size:11.5px;color:var(--muted);display:block;margin-bottom:4px;">Límite exacto en el gráfico (S/)</label><input id="sl-direct-limit" type="number" step="10" style="font-size:21px;font-weight:800;text-align:center;color:var(--red);" /></div>
  <div style="font-size:11px;color:var(--muted);margin-bottom:4px;">Vista previa de tu gasto diario permitido con este límite:</div>
  <div id="sl-modal-3cards" class="sl-3grid" style="margin-bottom:12px;"></div>
  <button id="btn-save-sl" class="btn btn-red" style="width:100%;">Marcar Límite</button>
</div></div>

<div id="modal-sched" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;"><div id="sched-modal-title" style="font-size:16px;font-weight:800;">📅 Programar</div><button class="btn btn-ghost btn-sm" id="btn-close-sched">✕</button></div>
  <div class="seg-bar" style="margin-bottom:9px;"><button class="seg-btn active" id="sc-kind-pay">💳 Pago Programado</button><button class="seg-btn" id="sc-kind-event" style="color:var(--green-bright);">🎉 Evento / Agenda</button></div>
  <div style="margin-bottom:8px;"><input id="sc-title" type="text" placeholder="Ej. Luz / Cumpleaños de mamá" /></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;"><input id="sc-amount" type="number" inputmode="decimal" step="0.01" placeholder="Monto S/ (opcional)" /><button type="button" id="btn-sc-date" class="btn btn-ghost" style="font-size:13px;">📅 Fecha</button></div>
  <div id="sc-cat-wrap" style="margin-bottom:8px;"><label style="font-size:11px;color:var(--muted);">Categoría</label><select id="sc-cat"></select></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;"><div><label style="font-size:11px;color:var(--muted);">Frecuencia</label><select id="sc-freq"><option value="monthly">Todos los meses</option><option value="yearly">Todos los años</option><option value="once">Solo 1 vez</option><option value="count">Por cuotas (X veces)</option></select></div><div id="sc-count-wrap" class="hidden"><label style="font-size:11px;color:var(--muted);">¿Cuántas veces?</label><input id="sc-count" type="number" min="1" value="2" /></div></div>
  <div style="display:flex;gap:8px;"><button id="btn-del-sched" class="btn btn-red hidden">🗑️</button><button id="btn-cal-sched" class="btn btn-ghost">📅 Calendar</button><button id="btn-save-sched" class="btn btn-primary" style="flex:1;">Guardar</button></div>
</div></div>

<div id="modal-cat-ledger" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;"><div style="display:flex;align-items:center;gap:6px;"><button id="btn-ledger-prev" class="btn btn-ghost btn-sm hidden">◀</button><div id="ledger-title" style="font-size:15px;font-weight:800;"></div><button id="btn-ledger-next" class="btn btn-ghost btn-sm hidden">▶</button></div><button class="btn btn-ghost btn-sm" id="btn-close-ledger">✕</button></div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><span id="ledger-total" class="tabular" style="font-size:14px;font-weight:700;color:var(--cyan);"></span><button id="btn-copy-cat-excel" class="btn btn-green btn-sm">📋 Excel</button></div>
  <div id="ledger-list"></div>
</div></div>

<div id="modal-excel" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><div id="excel-modal-title" style="font-size:15px;font-weight:800;">📋 Texto</div><button class="btn btn-ghost btn-sm" id="btn-close-excel">✕</button></div>
  <textarea id="excel-textarea" rows="9" readonly style="width:100%;background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:10px;padding:10px;font-family:monospace;font-size:11px;"></textarea>
  <button id="btn-copy-textarea" class="btn btn-primary" style="width:100%;margin-top:10px;">Copiar Todo</button>
</div></div>

<div id="modal-new-cat" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><div id="nc-modal-title" style="font-size:16px;font-weight:800;">🏷️ Categoría</div><button class="btn btn-ghost btn-sm" id="btn-close-new-cat">✕</button></div>
  <div style="display:flex;gap:8px;margin-bottom:10px;"><input id="nc-emoji" type="text" placeholder="🚕" style="width:85px;text-align:center;font-size:20px;" maxlength="4" /><input id="nc-name" type="text" placeholder="Nombre" /></div>
  <div style="margin-bottom:10px;"><select id="nc-group"><option value="diario">Día a día</option><option value="principal">Gastos Principales</option><option value="secundario">Gastos Secundarios</option><option value="ingreso">Ingresos (+)</option></select></div>
  <div style="margin-bottom:14px;"><input id="nc-color" type="color" value="#38bdf8" style="height:44px;padding:4px;" /></div>
  <div style="display:flex;gap:8px;"><button id="btn-del-cat" class="btn btn-red hidden">🗑️</button><button id="btn-save-new-cat" class="btn btn-green" style="flex:1;">Guardar</button></div>
</div></div>

<div id="modal-member" class="modal-backdrop hidden"><div class="modal-sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><div style="font-size:16px;font-weight:800;">👨‍👩‍👧 Agregar Integrante</div><button class="btn btn-ghost btn-sm" id="btn-close-member">✕</button></div>
  <div style="margin-bottom:8px;"><input id="mem-name" type="text" placeholder="Nombre (ej. Ana o Hija)" /></div>
  <div style="margin-bottom:8px;"><input id="mem-user" type="text" placeholder="Usuario o Correo" /></div>
  <div style="margin-bottom:8px;"><input id="mem-pass" type="password" placeholder="Contraseña (6+ caracteres)" /></div>
  <div style="margin-bottom:14px;"><input id="mem-color" type="color" value="#ec4899" style="height:42px;padding:4px;" /></div>
  <button id="btn-save-member" class="btn btn-primary" style="width:100%;">Crear Usuario</button>
</div></div>

<div id="modal-fs-chart" class="fs-overlay hidden">
  <div class="fs-bar"><strong id="fs-chart-title" style="font-size:13.5px;">📈 Pantalla Completa</strong><div style="display:flex;gap:5px;align-items:center;"><button class="pip-btn" data-fsz="days">Días</button><button class="pip-btn" data-fsz="real">Hasta Hoy</button><button class="pip-btn active" data-fsz="all">Mes/Proy.</button><button id="btn-close-fs" class="btn btn-red btn-sm">✕</button></div></div>
  <div id="fs-readout" style="padding:5px 12px;font-size:11.5px;color:var(--cyan);background:var(--bg);border-bottom:1px solid var(--border);display:flex;justify-content:space-between;"><span id="fs-date-lbl">Desliza o toca un día</span><strong id="fs-val-lbl" class="tabular">--</strong></div>
  <div id="fs-chart-box"></div>
</div>`;
}
