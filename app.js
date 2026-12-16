import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, getDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { MACRO_GROUPS, fmtS, fmtDate, fmtTime, dayKey, prettyDayLabel, getPeriodRanges, getLastMonthSpend, initCharts, renderChartsTab, renderDonutTab } from './charts.js';

// 👇 PEGA AQUÍ TUS 6 CLAVES DE FIREBASE 👇
const firebaseConfig = {
  apiKey: "AIzaSyDTeetIh4lr6ixE3-Q0XgUGkzfW6d2cmZI",
  authDomain: "finanzas-js-d8c80.firebaseapp.com",
  projectId: "finanzas-js-d8c80",
  storageBucket: "finanzas-js-d8c80.firebasestorage.app",
  messagingSenderId: "529313213640",
  appId: "1:529313213640:web:4fb31cf6305f1726ee09fd",
  measurementId: "G-HE8WD6QQVK"
};

const IS_DEMO = firebaseConfig.apiKey === "PEGAR_AQUI_TU_API_KEY";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const PID = "shared_main";
const DEFAULT_CATS = [
  { id: "comida", emoji: "🍽️", name: "Comida", group: "diario", type: "expense", color: "#38bdf8" },
  { id: "pasajes", emoji: "🚌", name: "Pasajes", group: "diario", type: "expense", color: "#06b6d4" },
  { id: "mercado", emoji: "🛒", name: "Mercado", group: "diario", type: "expense", color: "#22d3ee" },
  { id: "cafe", emoji: "☕", name: "Antojos", group: "diario", type: "expense", color: "#60a5fa" },
  { id: "hogar", emoji: "🏠", name: "Hogar", group: "principal", type: "expense", color: "#f59e0b" },
  { id: "servicios", emoji: "💡", name: "Servicios", group: "principal", type: "expense", color: "#fb923c" },
  { id: "salud", emoji: "🏥", name: "Salud", group: "principal", type: "expense", color: "#f87171" },
  { id: "salidas", emoji: "🎉", name: "Salidas", group: "secundario", type: "expense", color: "#a855f7" },
  { id: "compras", emoji: "🛍️", name: "Compras", group: "secundario", type: "expense", color: "#ec4899" },
  { id: "otros", emoji: "📦", name: "Otros", group: "secundario", type: "expense", color: "#94a3b8" },
  { id: "sueldo", emoji: "💼", name: "Sueldo", group: "ingreso", type: "income", color: "#00e676" },
  { id: "extra", emoji: "💰", name: "Extra", group: "ingreso", type: "income", color: "#10b981" }
];

let app, auth, db, editingId = null, txType = "expense", selectedCatId = "comida", useKeypad = false;
const state = {
  user: null, usersMap: {}, timeframe: "month", pipStep: "auto", trendMode: "groups", distMode: "cats",
  activeTrendFilters: new Set(["diario", "principal", "secundario"]),
  initialCapital: 2500, stopLossReduce: 300, stopLossPrevOverride: null, categories: [...DEFAULT_CATS], movements: []
};

const $ = id => document.getElementById(id);
const toast = msg => { const e = $("toast"); e.textContent = msg; e.classList.remove("hidden"); clearTimeout(window._tt); window._tt = setTimeout(() => e.classList.add("hidden"), 3000); };
const normEmail = v => v.includes("@") ? v.trim().toLowerCase() : `${v.trim().toLowerCase().replace(/\s+/g, "")}@pareja.app`;
const toLocalISO = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

if (!IS_DEMO) {
  app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, async fbUser => {
    if (!fbUser) return showLogin();
    const ts = Number(localStorage.getItem("fv_login_ts") || 0);
    if (ts && Date.now() - ts > SEVEN_DAYS_MS) { localStorage.removeItem("fv_login_ts"); await signOut(auth); return toast("Pasaron 7 días. Ingresa de nuevo."); }
    if (!ts) localStorage.setItem("fv_login_ts", String(Date.now()));
    try { await startCloud(fbUser); } catch (e) { toast("❌ Error Firebase: " + e.message); }
  });
} else {
  $("demo-banner").classList.remove("hidden"); $("btn-demo-enter").classList.remove("hidden");
  $("sync-status").textContent = "● Modo Demo"; $("sync-status").style.color = "var(--amber)";
  localStorage.getItem("fv_demo_active") === "1" ? startDemo() : showLogin();
}

function showLogin() { $("login-screen").classList.remove("hidden"); $("app-shell").classList.add("hidden"); }
function showApp() { $("login-screen").classList.add("hidden"); $("app-shell").classList.remove("hidden"); initCharts(); renderAll(); }

$("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (IS_DEMO) return startDemo($("login-user").value || "Pareja");
  try {
    localStorage.setItem("fv_login_ts", String(Date.now()));
    await signInWithEmailAndPassword(auth, normEmail($("login-user").value), $("login-pass").value);
  } catch (err) {
    toast(err.code === "auth/invalid-credential" ? "❌ Usuario o contraseña incorrectos" : "❌ " + (err.code || err.message));
  }
});
$("btn-demo-enter").onclick = () => startDemo("Pareja Demo");

async function startCloud(fbUser) {
  const uRef = doc(db, "portfolios", PID, "users", fbUser.uid), snap = await getDoc(uRef);
  const prof = snap.exists() ? snap.data() : { uid: fbUser.uid, name: fbUser.email.split("@")[0], email: fbUser.email, color: "#38bdf8" };
  if (!snap.exists()) await setDoc(uRef, prof);
  state.user = prof; $("active-user-name").textContent = prof.name; $("active-user-pill").querySelector(".dot").style.background = prof.color || "#38bdf8";

  onSnapshot(doc(db, "portfolios", PID, "meta", "config"), s => {
    if (s.exists()) {
      const d = s.data();
      if (d.initialCapital !== undefined) state.initialCapital = Number(d.initialCapital);
      if (d.stopLossReduce !== undefined) state.stopLossReduce = Number(d.stopLossReduce);
      if (d.stopLossPrevOverride !== undefined) state.stopLossPrevOverride = d.stopLossPrevOverride;
      if (Array.isArray(d.categories) && d.categories.length) state.categories = d.categories;
    } else setDoc(doc(db, "portfolios", PID, "meta", "config"), { initialCapital: state.initialCapital, stopLossReduce: state.stopLossReduce, categories: state.categories });
    renderAll();
  });
  onSnapshot(collection(db, "portfolios", PID, "users"), s => { state.usersMap = {}; s.forEach(d => state.usersMap[d.id] = d.data()); renderAll(); });
  onSnapshot(query(collection(db, "portfolios", PID, "movements"), orderBy("timestamp", "asc")), s => { state.movements = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); });
  showApp();
}

function startDemo(name = "Esposo") {
  localStorage.setItem("fv_demo_active", "1");
  const saved = JSON.parse(localStorage.getItem("fv_demo_data") || "null");
  if (saved) Object.assign(state, saved);
  else {
    const now = Date.now(), day = 86400000;
    state.usersMap = { u1: { uid: "u1", name: "Él", color: "#38bdf8" }, u2: { uid: "u2", name: "Ella", color: "#ec4899" } };
    state.movements = [
      { id: "m1", type: "income", amount: 3200, catId: "sueldo", desc: "Sueldo", timestamp: now - 10*day, userId: "u1", userName: "Él", userColor: "#38bdf8" },
      { id: "m2", type: "expense", amount: 650, catId: "hogar", desc: "Departamento", timestamp: now - 9*day, userId: "u1", userName: "Él", userColor: "#38bdf8" },
      { id: "m3", type: "expense", amount: 38.5, catId: "comida", desc: "Almuerzo", timestamp: now - 2*day, userId: "u2", userName: "Ella", userColor: "#ec4899" },
      { id: "m4", type: "expense", amount: 8.5, catId: "pasajes", desc: "Corredor", timestamp: now - day, userId: "u1", userName: "Él", userColor: "#38bdf8" }
    ];
    saveDemo();
  }
  state.user = state.usersMap.u1 || { uid: "u1", name, color: "#38bdf8" };
  $("active-user-name").textContent = state.user.name; showApp();
}

function saveDemo() {
  if (IS_DEMO) localStorage.setItem("fv_demo_data", JSON.stringify({ initialCapital: state.initialCapital, stopLossReduce: state.stopLossReduce, stopLossPrevOverride: state.stopLossPrevOverride, categories: state.categories, movements: state.movements, usersMap: state.usersMap }));
}
async function saveConfig() {
  if (IS_DEMO) { saveDemo(); return renderAll(); }
  await setDoc(doc(db, "portfolios", PID, "meta", "config"), { initialCapital: state.initialCapital, stopLossReduce: state.stopLossReduce, stopLossPrevOverride: state.stopLossPrevOverride, categories: state.categories }, { merge: true });
}

function renderAll() {
  if (!state.user) return;
  renderChartsTab(state);
  renderDonutTab(state, openCategoryLedger);
  renderRecords();
  renderSettings();
}

function renderRecords() {
  const { start } = getPeriodRanges(state.timeframe), cSel = $("filter-cat"), uSel = $("filter-user"), cv = cSel.value, uv = uSel.value;
  cSel.innerHTML = `<option value="all">Todas las categorías</option>` + state.categories.map(c => `<option value="${c.id}">${c.emoji} ${c.name}</option>`).join("");
  cSel.value = cv || "all";
  const names = [...new Set(state.movements.map(m => m.userName).filter(Boolean))];
  uSel.innerHTML = `<option value="all">Todos los usuarios</option>` + names.map(n => `<option value="${n}">👤 ${n}</option>`).join("");
  uSel.value = uv || "all";
  const q = ($("filter-search").value || "").toLowerCase();
  const list = [...state.movements].filter(m => m.timestamp >= start).sort((a, b) => b.timestamp - a.timestamp).filter(m => (cSel.value === "all" || m.catId === cSel.value) && (uSel.value === "all" || m.userName === uSel.value) && (!q || `${m.desc||""} ${m.amount} ${m.userName||""}`.toLowerCase().includes(q)));

  $("rec-inc").textContent = `+${fmtS(list.filter(m => m.type === "income").reduce((s, m) => s + Number(m.amount), 0))}`;
  $("rec-exp").textContent = `-${fmtS(list.filter(m => m.type === "expense").reduce((s, m) => s + Number(m.amount), 0))}`;
  const byDay = {}; list.forEach(m => { const k = dayKey(m.timestamp); (byDay[k] = byDay[k] || []).push(m); });
  const box = $("history-list"); box.innerHTML = Object.keys(byDay).length ? "" : `<div style="text-align:center;color:var(--muted);padding:20px;font-size:13px;">Sin registros</div>`;

  Object.entries(byDay).forEach(([dk, items]) => {
    const dExp = items.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);
    const dInc = items.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
    const g = document.createElement("div"); g.className = "day-group";
    g.innerHTML = `<div class="day-header"><span>📅 ${prettyDayLabel(dk)} (${dk.split("-").reverse().slice(0,2).join("/")})</span><span class="tabular" style="font-size:11px;">${dInc?`<span style="color:var(--green-bright);">+${fmtS(dInc)}</span> `:""}${dExp?`<span style="color:var(--red);">-${fmtS(dExp)}</span>`:""}</span></div>`;
    items.forEach(m => {
      const c = state.categories.find(x => x.id === m.catId) || { emoji: "📦", name: "Otros" }, el = document.createElement("div");
      el.className = "tx-item";
      el.innerHTML = `<div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;"><div class="tx-emoji">${c.emoji}</div><div style="min-width:0;"><div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.name}${m.desc?` <span style="font-weight:400;color:var(--muted);">· ${m.desc}</span>`:""}</div><div style="font-size:11px;color:var(--muted);margin-top:2px;">${fmtTime(m.timestamp)} · <span style="color:${m.userColor||"var(--cyan)"};font-weight:600;">${m.userName||"Pareja"}</span></div></div></div><div style="text-align:right;flex-shrink:0;"><div class="tabular" style="font-size:14px;font-weight:800;color:${m.type==="income"?"var(--green-bright)":"var(--red)"};">${m.type==="income"?"+":"-"}${fmtS(m.amount)}</div><div style="font-size:10px;color:var(--muted);">Editar ✎</div></div>`;
      el.onclick = () => openTxModal(m); g.appendChild(el);
    });
    box.appendChild(g);
  });
}

function renderSettings() {
  $("input-init-capital").value = state.initialCapital;
  const cw = $("settings-cat-list"); cw.innerHTML = "";
  state.categories.forEach(c => {
    const d = document.createElement("div"); d.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:8px;background:var(--panel-2);border-radius:8px;margin-bottom:6px;";
    d.innerHTML = `<div style="font-size:13px;"><span style="font-size:18px;margin-right:6px;">${c.emoji}</span><strong>${c.name}</strong> <span style="font-size:11px;color:var(--muted);">(${MACRO_GROUPS[c.group]?.name||c.group})</span></div><button class="btn btn-ghost btn-sm" style="color:var(--red);">✕</button>`;
    d.querySelector("button").onclick = async () => { if (state.categories.length <= 2) return toast("Deja al menos 2"); state.categories = state.categories.filter(x => x.id !== c.id); await saveConfig(); };
    cw.appendChild(d);
  });
  const fw = $("family-list"); fw.innerHTML = "";
  Object.values(state.usersMap).forEach(u => {
    const d = document.createElement("div"); d.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px;background:var(--panel-2);border-radius:8px;margin-bottom:6px;font-size:13px;";
    d.innerHTML = `<span class="dot" style="background:${u.color||"#38bdf8"};width:10px;height:10px;"></span><strong>${u.name}</strong><span style="color:var(--muted);font-size:11px;">${u.email||""}</span>`;
    fw.appendChild(d);
  });
}

document.querySelectorAll(".wheel-col").forEach(col => {
  col.innerHTML = `<div class="wheel-pad"></div>` + Array.from({ length: 10 }, (_, d) => `<div class="wheel-digit">${d}</div>`).join("") + `<div class="wheel-pad"></div>`;
  col.addEventListener("scroll", () => $("wheel-preview").textContent = fmtS(getWheelAmt()));
});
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
  const g = $("tx-cat-grid"), cats = state.categories.filter(c => c.type === txType);
  if (!cats.some(c => c.id === selectedCatId) && cats.length) selectedCatId = cats[0].id;
  g.innerHTML = "";
  cats.forEach(c => {
    const b = document.createElement("button"); b.type = "button"; b.className = `emoji-cat-btn ${c.id === selectedCatId ? "active" : ""}`;
    b.innerHTML = `<span>${c.emoji}</span><span>${c.name}</span>`; b.onclick = () => { selectedCatId = c.id; renderTxCats(); }; g.appendChild(b);
  });
}
function openTxModal(ex = null) {
  editingId = ex ? ex.id : null; txType = ex ? ex.type : "expense"; selectedCatId = ex ? ex.catId : "comida";
  $("tx-modal-title").textContent = ex ? "Editar Registro" : "Anotar Movimiento";
  $("btn-delete-tx").classList.toggle("hidden", !ex);
  $("tx-desc").value = ex ? (ex.desc || "") : ""; $("tx-datetime").value = toLocalISO(ex ? ex.timestamp : Date.now());
  setTxType(txType); useKeypad = ex && Number(ex.amount) > 9999;
  $("wheel-box").classList.toggle("hidden", useKeypad); $("keypad-box").classList.toggle("hidden", !useKeypad);
  $("direct-amount").value = ex ? ex.amount : ""; $("modal-tx").classList.remove("hidden"); setWheels(ex ? ex.amount : 0);
}
function setTxType(t) {
  txType = t; $("type-expense").style.cssText = t === "expense" ? "background:var(--red);color:#fff;" : "";
  $("type-income").style.cssText = t === "income" ? "background:var(--green);color:#fff;" : ""; renderTxCats();
}
$("type-expense").onclick = () => setTxType("expense"); $("type-income").onclick = () => setTxType("income");
$("btn-open-add").onclick = () => openTxModal(null); $("btn-close-tx").onclick = () => $("modal-tx").classList.add("hidden");
$("btn-toggle-keypad").onclick = () => {
  const cur = getWheelAmt(); useKeypad = !useKeypad;
  $("wheel-box").classList.toggle("hidden", useKeypad); $("keypad-box").classList.toggle("hidden", !useKeypad);
  $("btn-toggle-keypad").textContent = useKeypad ? "🎡 Rueditas" : "⌨️ Digitar";
  if (useKeypad) { $("direct-amount").value = cur > 0 ? cur : ""; $("direct-amount").focus(); } else setWheels(cur);
};
$("direct-amount").oninput = () => $("wheel-preview").textContent = fmtS(getWheelAmt());
$("btn-save-tx").onclick = async () => {
  const amount = getWheelAmt(); if (amount <= 0) return toast("Ingresa un monto mayor a 0");
  const p = { type: txType, amount, catId: selectedCatId, desc: $("tx-desc").value.trim(), timestamp: new Date($("tx-datetime").value).getTime() || Date.now(), userId: state.user.uid, userName: state.user.name, userColor: state.user.color || "#38bdf8" };
  if (IS_DEMO) { editingId ? Object.assign(state.movements.find(m => m.id === editingId), p) : state.movements.push({ id: "m_" + Date.now(), ...p }); saveDemo(); renderAll(); }
  else { editingId ? await updateDoc(doc(db, "portfolios", PID, "movements", editingId), p) : await addDoc(collection(db, "portfolios", PID, "movements"), p); }
  $("modal-tx").classList.add("hidden"); toast("✅ Guardado");
};
$("btn-delete-tx").onclick = async () => {
  if (!editingId) return;
  if (IS_DEMO) { state.movements = state.movements.filter(m => m.id !== editingId); saveDemo(); renderAll(); }
  else await deleteDoc(doc(db, "portfolios", PID, "movements", editingId));
  $("modal-tx").classList.add("hidden"); toast("🗑️ Eliminado");
};

$("btn-config-sl").onclick = () => {
  $("sl-prev-month").value = getLastMonthSpend(state).toFixed(2); $("sl-reduce").value = state.stopLossReduce || 300;
  const upd = () => $("sl-preview-limit").textContent = fmtS(Math.max(0, Number($("sl-prev-month").value||0) - Number($("sl-reduce").value||0)));
  $("sl-prev-month").oninput = upd; $("sl-reduce").oninput = upd; upd(); $("modal-sl").classList.remove("hidden");
};
$("btn-close-sl").onclick = () => $("modal-sl").classList.add("hidden");
$("btn-save-sl").onclick = async () => { state.stopLossPrevOverride = Number($("sl-prev-month").value||0); state.stopLossReduce = Number($("sl-reduce").value||0); await saveConfig(); $("modal-sl").classList.add("hidden"); toast("🛑 Límite actualizado"); };

function buildExcel(movs) {
  return ["Fecha\tHora\tCategoría\tGrupo\tTipo\tDescripción\tMonto (S/)\tUsuario", ...[...movs].sort((a,b)=>a.timestamp-b.timestamp).map(m => {
    const c = state.categories.find(x => x.id === m.catId) || { emoji: "📦", name: "Otros", group: "secundario" };
    return `${fmtDate(m.timestamp)}\t${fmtTime(m.timestamp)}\t${c.emoji} ${c.name}\t${MACRO_GROUPS[c.group]?.name||c.group}\t${m.type==="income"?"Ingreso":"Gasto"}\t${(m.desc||"-").replace(/\t|\n/g," ")}\t${Number(m.amount).toFixed(2)}\t${m.userName||"Pareja"}`;
  })].join("\n");
}
function showExcel(txt) { $("excel-textarea").value = txt; $("modal-excel").classList.remove("hidden"); }
function openCategoryLedger(catId) {
  const c = state.categories.find(x => x.id === catId) || { emoji: "📦", name: "Otros" }, { start } = getPeriodRanges(state.timeframe);
  const list = state.movements.filter(m => m.catId === catId && m.timestamp >= start).sort((a,b) => b.timestamp - a.timestamp);
  $("ledger-title").textContent = `${c.emoji} ${c.name}`; $("ledger-total").textContent = `Total: ${fmtS(list.reduce((s,m)=>s+Number(m.amount),0))}`;
  const w = $("ledger-list"); w.innerHTML = "";
  list.forEach(m => { const r = document.createElement("div"); r.className = "tx-item"; r.innerHTML = `<div><div style="font-size:13px;font-weight:700;">${m.desc||c.name}</div><div style="font-size:11px;color:var(--muted);">${fmtDate(m.timestamp)} ${fmtTime(m.timestamp)} · ${m.userName||"Pareja"}</div></div><div class="tabular" style="font-weight:800;color:var(--red);">-${fmtS(m.amount)}</div>`; r.onclick = () => { $("modal-cat-ledger").classList.add("hidden"); openTxModal(m); }; w.appendChild(r); });
  $("btn-copy-cat-excel").onclick = () => showExcel(buildExcel(list)); $("modal-cat-ledger").classList.remove("hidden");
}
$("btn-close-ledger").onclick = () => $("modal-cat-ledger").classList.add("hidden");
$("btn-close-excel").onclick = () => $("modal-excel").classList.add("hidden");
$("btn-export-all-text").onclick = () => { const { start } = getPeriodRanges(state.timeframe); showExcel(buildExcel(state.movements.filter(m => m.timestamp >= start))); };
$("btn-export-settings-excel").onclick = () => showExcel(buildExcel(state.movements));
$("btn-copy-textarea").onclick = async () => { try { await navigator.clipboard.writeText($("excel-textarea").value); toast("📋 ¡Copiado!"); } catch { $("excel-textarea").select(); document.execCommand("copy"); toast("📋 Copiado"); } };

document.querySelectorAll(".nav-item").forEach(b => b.onclick = () => {
  const t = b.dataset.tab; document.querySelectorAll(".nav-item").forEach(x => x.classList.remove("active")); b.classList.add("active");
  ["charts","donuts","records","settings"].forEach(k => $(`tab-${k}`).classList.toggle("hidden", k !== t)); renderAll();
});
document.querySelectorAll(".seg-btn[data-tf]").forEach(b => b.onclick = () => {
  state.timeframe = b.dataset.tf; document.querySelectorAll(".seg-btn[data-tf]").forEach(x => x.classList.toggle("active", x.dataset.tf === state.timeframe)); renderAll();
});
document.querySelectorAll(".pip-btn").forEach(b => b.onclick = () => {
  state.pipStep = b.dataset.pip; document.querySelectorAll(".pip-btn").forEach(x => x.classList.toggle("active", x.dataset.pip === state.pipStep)); renderChartsTab(state);
});
$("trend-mode-groups").onclick = () => { state.trendMode = "groups"; $("trend-mode-groups").classList.add("active"); $("trend-mode-cats").classList.remove("active"); renderChartsTab(state); };
$("trend-mode-cats").onclick = () => { state.trendMode = "cats"; $("trend-mode-cats").classList.add("active"); $("trend-mode-groups").classList.remove("active"); renderChartsTab(state); };
$("dist-mode-cats").onclick = () => { state.distMode = "cats"; $("dist-mode-cats").classList.add("active"); $("dist-mode-groups").classList.remove("active"); renderDonutTab(state, openCategoryLedger); };
$("dist-mode-groups").onclick = () => { state.distMode = "groups"; $("dist-mode-groups").classList.add("active"); $("dist-mode-cats").classList.remove("active"); renderDonutTab(state, openCategoryLedger); };
["filter-cat","filter-user","filter-search"].forEach(id => $(id).addEventListener("input", renderRecords));

$("btn-save-capital").onclick = async () => { state.initialCapital = Number($("input-init-capital").value || 0); await saveConfig(); toast("🏦 Guardado"); };
$("btn-new-cat").onclick = () => $("modal-new-cat").classList.remove("hidden");
$("btn-close-new-cat").onclick = () => $("modal-new-cat").classList.add("hidden");
$("btn-save-new-cat").onclick = async () => {
  const emoji = $("nc-emoji").value.trim() || "🏷️", name = $("nc-name").value.trim(), group = $("nc-group").value, color = $("nc-color").value;
  if (!name) return toast("Escribe el nombre");
  state.categories.push({ id: "cat_" + Date.now(), emoji, name, group, type: group === "ingreso" ? "income" : "expense", color });
  await saveConfig(); $("nc-emoji").value = ""; $("nc-name").value = ""; $("modal-new-cat").classList.add("hidden"); toast("✅ Categoría creada");
};

$("btn-new-member").onclick = () => $("modal-member").classList.remove("hidden");
$("btn-close-member").onclick = () => $("modal-member").classList.add("hidden");
$("btn-save-member").onclick = async () => {
  const name = $("mem-name").value.trim(), uVal = $("mem-user").value.trim(), pass = $("mem-pass").value, color = $("mem-color").value;
  if (!name || !uVal || pass.length < 6) return toast("Completa todos los campos (clave 6+ caracteres)");
  if (IS_DEMO) { const uid = "u_" + Date.now(); state.usersMap[uid] = { uid, name, email: normEmail(uVal), color }; saveDemo(); renderSettings(); $("modal-member").classList.add("hidden"); return toast("✅ Agregado"); }
  try {
    const sApp = initializeApp(firebaseConfig, "Sec_" + Date.now()), sAuth = getAuth(sApp), cred = await createUserWithEmailAndPassword(sAuth, normEmail(uVal), pass);
    await setDoc(doc(db, "portfolios", PID, "users", cred.user.uid), { uid: cred.user.uid, name, email: normEmail(uVal), color });
    await signOut(sAuth); $("modal-member").classList.add("hidden"); toast(`✅ ${name} creado`);
  } catch (e) { toast("❌ " + e.message); }
};

$("btn-logout").onclick = async () => { localStorage.removeItem("fv_login_ts"); localStorage.removeItem("fv_demo_active"); if (!IS_DEMO && auth) await signOut(auth); showLogin(); };
