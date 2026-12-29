import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, getDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { injectModals } from './templates.js';
import { MACRO_GROUPS, fmtS, fmtTime, dayKey, prettyDayLabel, getPeriodRanges, getMonthCloseAndBalance, initCharts, renderChartsTab, openFullscreenChart, applyThemeToCharts } from './charts.js';
import { renderDonutTab, renderAnnualBars } from './donuts.js';
import { renderScheduledUI, openSchedModal, getPaymentAlertLevel } from './sched.js';
import { renderNotesUI, openNotesModal } from './notes.js';
import { DEFAULT_PAY_METHODS, ensurePayMethods, getPayMethod, renderPaySettingsList, openPayModal, openPickPayModal, renderPayDonutSection } from './payments.js';
import { renderFiadosUI, openFiadoStoreModal } from './fiados.js';
import { initModals, openTxModal, openCategoryLedger, openDayLedger, openCatModal, showExcel, renderSimModal, renderProjectionPanel } from './modals.js';
import { openCalendar } from './calendar.js';
import { sendTg, notifyTgOthers } from './tg.js';

injectModals();

const IS_DEMO = !firebaseConfig.apiKey || firebaseConfig.apiKey === "PEGAR_AQUI_TU_API_KEY";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000, PID = "shared_main", APP_LINK = "https://jharolantoniod-stack.github.io/Finanzas/";
const FONTS = { sys: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif', round: '"Nunito",sans-serif', serif: '"Lora",Georgia,serif', mono: '"JetBrains Mono",monospace' };
const SCALE_MAP = { "14": "1", "16": "1.08", "18": "1.18", "1": "1", "1.08": "1.08", "1.18": "1.18" };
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

const $ = id => document.getElementById(id);
const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
const toast = msg => { const e = $("toast"); e.textContent = msg; e.classList.remove("hidden"); clearTimeout(window._tt); window._tt = setTimeout(() => e.classList.add("hidden"), 3500); };
const normEmail = v => v.includes("@") ? v.trim().toLowerCase() : `${v.trim().toLowerCase().replace(/\s+/g, "")}@pareja.app`;

function showBigConfirm(icon, title, sub, color = "var(--green-bright)") {
  const ov = $("big-confirm"), card = $("big-confirm-card");
  if (!ov) return toast(title);
  $("bc-icon").textContent = icon; $("bc-title").textContent = title; $("bc-sub").textContent = sub;
  card.style.borderColor = color; ov.classList.remove("hidden");
  clearTimeout(window._bct);
  const close = () => ov.classList.add("hidden");
  ov.onclick = close; window._bct = setTimeout(close, 1600);
}

let app, auth, db, capSign = 1, lastEffTheme = "";
const state = {
  user: null, usersMap: {}, chartTf: "auto", timeframe: "month", periodOffset: 0, recTimeframe: "month", recOffset: 0,
  annualYear: new Date().getFullYear(), pipStep: "auto", hourlyMode: false, maEnabled: false, maDays: 7,
  trendMode: "groups", distMode: "cats", donutMode: "exp", payDonutFilter: "all", showProjection: true, includeSchedInProj: true,
  activeTrendFilters: new Set(["diario", "principal", "secundario"]),
  initialCapital: 0, stopLossLimit: null, quickAmounts: [2.5, 10, 20, 50],
  tgToken: "", tgNotifyMovs: true, theme: { color: "dark", font: "sys", size: "1" },
  paymentMethods: DEFAULT_PAY_METHODS.map(x => ({ ...x })),
  fiadoStores: [{ id: "tienda", emoji: "🏪", name: "Tienda" }],
  categories: [...DEFAULT_CATS], movements: [], scheduled: [], simulated: [], notes: []
};

function applyUserTheme(th) {
  const t = th || state.theme || { color: "dark", font: "sys", size: "1" }, sc = SCALE_MAP[String(t.size)] || "1";
  state.theme = { color: t.color || "dark", font: t.font || "sys", size: sc };
  const alertLvl = getPaymentAlertLevel(state), isLightBase = state.theme.color === "light" || state.theme.color === "pastel";
  const effColor = alertLvl === "red" ? (isLightBase ? "alert-red-light" : "alert-red") : alertLvl === "amber" ? (isLightBase ? "alert-amber-light" : "alert-amber") : state.theme.color;
  if (effColor && effColor !== "dark") document.documentElement.dataset.theme = effColor;
  else delete document.documentElement.dataset.theme;
  document.documentElement.style.setProperty("--font-main", FONTS[state.theme.font] || FONTS.sys);
  document.documentElement.style.setProperty("--font-scale", sc);
  document.querySelectorAll(".swatch-btn").forEach(b => b.classList.toggle("active", b.dataset.th === state.theme.color));
  if ($("sel-font")) $("sel-font").value = state.theme.font;
  if ($("sel-fsize")) $("sel-fsize").value = sc;
  if (lastEffTheme !== effColor) { lastEffTheme = effColor; applyThemeToCharts(); }
}

async function saveUserTheme(th) {
  applyUserTheme(th);
  localStorage.setItem("fv_theme_" + (state.user?.uid || "local"), JSON.stringify(state.theme));
  if (state.user && !IS_DEMO) await setDoc(doc(db, "portfolios", PID, "users", state.user.uid), { theme: state.theme }, { merge: true });
  else saveDemo();
}

applyUserTheme(JSON.parse(localStorage.getItem("fv_theme_local") || "null") || state.theme);

function showLogin() { $("login-screen").classList.remove("hidden"); $("app-shell").classList.add("hidden"); }
function showApp() { $("login-screen").classList.add("hidden"); $("app-shell").classList.remove("hidden"); initCharts(openDayLedger, state.hourlyMode); renderAll(); }
function saveDemo() { if (IS_DEMO) localStorage.setItem("fv_demo_data", JSON.stringify({ initialCapital: state.initialCapital, stopLossLimit: state.stopLossLimit, quickAmounts: state.quickAmounts, tgToken: state.tgToken, tgNotifyMovs: state.tgNotifyMovs, maEnabled: state.maEnabled, maDays: state.maDays, theme: state.theme, paymentMethods: state.paymentMethods, fiadoStores: state.fiadoStores, categories: state.categories, movements: state.movements, scheduled: state.scheduled, simulated: state.simulated, notes: state.notes, usersMap: state.usersMap })); }

async function saveConfig() {
  if (IS_DEMO) { saveDemo(); return renderAll(); }
  await setDoc(doc(db, "portfolios", PID, "meta", "config"), { initialCapital: state.initialCapital, stopLossLimit: state.stopLossLimit, quickAmounts: state.quickAmounts, tgToken: state.tgToken, tgNotifyMovs: state.tgNotifyMovs, maEnabled: state.maEnabled, maDays: state.maDays, paymentMethods: ensurePayMethods(state), fiadoStores: state.fiadoStores, categories: state.categories }, { merge: true });
}

async function saveTx(payload, editingId, isRepeat = false) {
  const { curBal: balBefore } = getMonthCloseAndBalance(state);
  const c = state.categories.find(x => x.id === payload.catId) || { emoji: "📦", name: "Otros" };
  const pm = getPayMethod(state, payload.payId);
  const cleanPayload = { ...payload, payId: payload.fiado ? "efectivo" : pm.id };
  const payLabel = cleanPayload.fiado ? "🏪 Fiado" : `${pm.emoji} ${pm.name}`;
  const sub = `${c.emoji} ${c.name} · ${cleanPayload.type === "income" ? "+" : "-"}${fmtS(cleanPayload.amount)}`;
  if (isRepeat) showBigConfirm("🔁", "¡Repetido Hoy!", `${sub} · ${payLabel}`, "var(--cyan)");
  else if (editingId) showBigConfirm("✏️", "¡Editado!", `${sub} · ${payLabel}`, "var(--cyan)");
  else showBigConfirm(cleanPayload.fiado ? "🏪" : "✅", cleanPayload.fiado ? "¡Fiado Anotado!" : "¡Guardado!", `${sub} · ${payLabel}`, cleanPayload.fiado ? "var(--amber)" : (cleanPayload.type === "income" ? "var(--green-bright)" : "var(--green)"));

  try {
    if (IS_DEMO) { editingId ? Object.assign(state.movements.find(m => m.id === editingId), cleanPayload) : state.movements.push({ id: "m_" + Date.now(), ...cleanPayload }); saveDemo(); renderAll(); }
    else { editingId ? await updateDoc(doc(db, "portfolios", PID, "movements", editingId), cleanPayload) : await addDoc(collection(db, "portfolios", PID, "movements"), cleanPayload); }
  } catch (e) { toast("❌ Error al guardar: " + e.message); return; }

  if (!editingId && state.tgNotifyMovs !== false) notifyTgOthers(state, `${cleanPayload.type === "income" ? "📈 Ingreso" : (cleanPayload.fiado ? "🏪 Fiado" : "📉 Gasto")} de ${state.user.name}:\n${sub}\n${payLabel}${cleanPayload.desc ? ` · ${cleanPayload.desc}` : ""}`);
  const h = state.stopLossLimit !== null && state.stopLossLimit !== undefined ? Number(state.stopLossLimit) : null;
  const balAfter = balBefore + (cleanPayload.type === "income" ? Number(cleanPayload.amount) : -Number(cleanPayload.amount));
  if (!editingId && cleanPayload.type === "expense" && h !== null && state.tgToken && balBefore > h && balAfter <= h) {
    const slMsg = `🚨 ¡ALERTA STOP LOSS!\nCon el gasto de ${state.user.name} (${sub}), su capital bajó a ${fmtS(balAfter)} y cruzó su límite (${fmtS(h)}).`;
    Object.values(state.usersMap || {}).forEach(u => { if (u.tgChatId) sendTg(state.tgToken, u.tgChatId, slMsg); });
  }
}

function payFiadoItems(ids, label, total) {
  if (!ids || !ids.length) return;
  openPickPayModal(`Fiado: ${label}`, total, state, async payId => {
    const chosenPay = payId || "efectivo", pm = getPayMethod(state, chosenPay);
    showBigConfirm("✅", "¡Fiado Pagado!", `${label} · ${fmtS(total)} (${pm.emoji} ${pm.name})`, "var(--green-bright)");
    try {
      if (IS_DEMO) {
        ids.forEach(id => { const m = state.movements.find(x => x.id === id); if (m) { m.fiado = false; m.payId = chosenPay; m.fiadoPaidAt = Date.now(); } });
        saveDemo(); renderAll();
      } else {
        await Promise.all(ids.map(id => updateDoc(doc(db, "portfolios", PID, "movements", id), { fiado: false, payId: chosenPay, fiadoPaidAt: Date.now() })));
      }
      if (state.tgNotifyMovs !== false) notifyTgOthers(state, `✅ Fiado pagado por ${state.user.name}:\n🏪 ${label} · ${fmtS(total)}\n${pm.emoji} ${pm.name}`);
    } catch (e) { toast("❌ Error al pagar fiado: " + e.message); }
  });
}

async function deleteTx(id) {
  const mov = state.movements.find(m => m.id === id), c = mov ? (state.categories.find(x => x.id === mov.catId) || { emoji: "📦", name: "Otros" }) : null;
  showBigConfirm("🗑️", "¡Eliminado!", mov ? `${c.emoji} ${c.name} · ${fmtS(mov.amount)}` : "", "var(--red)");
  if (IS_DEMO) { state.movements = state.movements.filter(m => m.id !== id); saveDemo(); renderAll(); }
  else await deleteDoc(doc(db, "portfolios", PID, "movements", id));
}
async function saveSched(payload, id) {
  showBigConfirm("📅", id ? "¡Agenda Editada!" : "¡Agenda Guardada!", payload.title || "", "var(--cyan)");
  if (IS_DEMO) { id ? Object.assign(state.scheduled.find(s => s.id === id), payload) : state.scheduled.push({ id: "s_" + Date.now(), ...payload }); saveDemo(); renderAll(); }
  else { id ? await updateDoc(doc(db, "portfolios", PID, "scheduled", id), payload) : await addDoc(collection(db, "portfolios", PID, "scheduled"), payload); }
}
async function deleteSched(id) {
  showBigConfirm("🗑️", "¡Eliminado!", "Elemento de agenda borrado", "var(--red)");
  if (IS_DEMO) { state.scheduled = state.scheduled.filter(s => s.id !== id); saveDemo(); renderAll(); }
  else await deleteDoc(doc(db, "portfolios", PID, "scheduled", id));
}
async function addSim(payload) {
  if (IS_DEMO) { state.simulated.push({ id: "sim_" + Date.now(), ...payload }); saveDemo(); renderAll(); }
  else await addDoc(collection(db, "portfolios", PID, "simulated"), payload);
  toast("🔮 Agregado a proyección");
}
async function deleteSim(id) {
  if (IS_DEMO) { state.simulated = state.simulated.filter(s => s.id !== id); saveDemo(); renderAll(); }
  else await deleteDoc(doc(db, "portfolios", PID, "simulated", id));
}
async function realizeSim(item) {
  await saveTx({ type: item.type, amount: Number(item.amount), catId: item.type === "income" ? "extra" : "otros", payId: "efectivo", desc: item.title, timestamp: Date.now(), userId: state.user.uid, userName: state.user.name, userColor: state.user.color || "#38bdf8" }, null, false);
  await deleteSim(item.id);
}
async function clearSim() {
  showBigConfirm("🗑️", "¡Proyección Limpia!", "Se borraron los simulados", "var(--red)");
  if (IS_DEMO) { state.simulated = []; saveDemo(); renderAll(); }
  else await Promise.all((state.simulated || []).map(s => deleteDoc(doc(db, "portfolios", PID, "simulated", s.id))));
}
async function addNote(toUid, toName, text) {
  const n = { fromUid: state.user.uid, fromName: state.user.name, fromColor: state.user.color || "#38bdf8", toUid, toName, text, timestamp: Date.now(), readAt: null, okByName: null };
  if (IS_DEMO) { state.notes.push({ id: "n_" + Date.now(), ...n }); saveDemo(); renderAll(); }
  else await addDoc(collection(db, "portfolios", PID, "notes"), n);
  const msg = `💬 Nota de ${state.user.name}:\n"${text}"\n\n👉 Abrir app para dar OK:\n${APP_LINK}`;
  if (toUid === "all") notifyTgOthers(state, msg); else if (state.usersMap[toUid]?.tgChatId) sendTg(state.tgToken, state.usersMap[toUid].tgChatId, msg);
  toast("💬 Nota enviada");
}
async function markNoteOk(id) {
  const n = state.notes.find(x => x.id === id), upd = { readAt: Date.now(), okByName: state.user.name };
  if (IS_DEMO) { if (n) Object.assign(n, upd); saveDemo(); renderAll(); }
  else await updateDoc(doc(db, "portfolios", PID, "notes", id), upd);
  if (n && n.fromUid !== state.user.uid && state.usersMap[n.fromUid]?.tgChatId) sendTg(state.tgToken, state.usersMap[n.fromUid].tgChatId, `👍 ${state.user.name} tocó OK en tu nota:\n"${n.text}"`);
  toast("👍 Marcado como leído");
}
async function deleteNote(id) {
  if (IS_DEMO) { state.notes = state.notes.filter(n => n.id !== id); saveDemo(); renderAll(); }
  else await deleteDoc(doc(db, "portfolios", PID, "notes", id));
}
async function addMember({ name, userVal, pass, color }) {
  if (IS_DEMO) { const uid = "u_" + Date.now(); state.usersMap[uid] = { uid, name, email: normEmail(userVal), color }; saveDemo(); renderSettings(); return toast("✅ Agregado"); }
  try {
    const sApp = initializeApp(firebaseConfig, "Sec_" + Date.now()), sAuth = getAuth(sApp), cred = await createUserWithEmailAndPassword(sAuth, normEmail(userVal), pass);
    await setDoc(doc(db, "portfolios", PID, "users", cred.user.uid), { uid: cred.user.uid, name, email: normEmail(userVal), color });
    await signOut(sAuth); toast(`✅ ${name} creado`);
  } catch (e) { toast("❌ " + e.message); }
}

const ctxObj = {
  state, saveTx, deleteTx, saveSched, deleteSched, addSim, deleteSim, realizeSim, clearSim,
  addNote, markNoteOk, deleteNote, saveConfig, addMember, toast, refreshCharts: () => renderChartsTab(state),
  openTxFiado: storeId => openTxModal(null, { fiado: true, fiadoStoreId: storeId }),
  payFiadoItems,
  editTx: m => openTxModal(m)
};
initModals(ctxObj);

if (!IS_DEMO) {
  app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, async fbUser => {
    if (!fbUser) return showLogin();
    const ts = Number(localStorage.getItem("fv_login_ts") || 0);
    if (ts && Date.now() - ts > SEVEN_DAYS_MS) { localStorage.removeItem("fv_login_ts"); await signOut(auth); return toast("Pasaron 7 días. Ingresa de nuevo."); }
    if (!ts) localStorage.setItem("fv_login_ts", String(Date.now()));
    try { await startCloud(fbUser); } catch (e) { toast("❌ Error Firestore: " + e.message); }
  });
} else {
  $("demo-banner").classList.remove("hidden"); $("btn-demo-enter").classList.remove("hidden");
  $("sync-status").textContent = "● Modo Demo"; $("sync-status").style.color = "var(--amber)";
  localStorage.getItem("fv_demo_active") === "1" ? startDemo() : showLogin();
}

$("login-form")?.addEventListener("submit", async e => {
  e.preventDefault();
  if (IS_DEMO) return startDemo($("login-user").value || "Pareja");
  const btn = $("login-form").querySelector("button[type=submit]"); btn.textContent = "Ingresando...";
  try { localStorage.setItem("fv_login_ts", String(Date.now())); await signInWithEmailAndPassword(auth, normEmail($("login-user").value), $("login-pass").value); }
  catch (err) { toast(err.code === "auth/invalid-credential" ? "❌ Correo o clave incorrectos" : "❌ " + (err.code || err.message)); }
  finally { btn.textContent = "Ingresar"; }
});
on("btn-demo-enter", () => startDemo("Pareja Demo"));

async function startCloud(fbUser) {
  const uRef = doc(db, "portfolios", PID, "users", fbUser.uid), snap = await getDoc(uRef);
  const prof = snap.exists() ? snap.data() : { uid: fbUser.uid, name: fbUser.email.split("@")[0], email: fbUser.email, color: "#38bdf8" };
  if (!snap.exists()) await setDoc(uRef, prof);
  state.user = prof; $("active-user-name").textContent = prof.name; $("active-user-pill").querySelector(".dot").style.background = prof.color || "#38bdf8";
  applyUserTheme(prof.theme || JSON.parse(localStorage.getItem("fv_theme_" + prof.uid) || "null") || state.theme);

  onSnapshot(doc(db, "portfolios", PID, "meta", "config"), s => {
    if (s.exists()) {
      const d = s.data();
      if (d.initialCapital !== undefined) state.initialCapital = Number(d.initialCapital);
      if (d.stopLossLimit !== undefined) state.stopLossLimit = d.stopLossLimit === null ? null : Number(d.stopLossLimit);
      if (Array.isArray(d.quickAmounts) && d.quickAmounts.length === 4) state.quickAmounts = d.quickAmounts.map(Number);
      if (d.tgToken !== undefined) state.tgToken = d.tgToken; if (d.tgNotifyMovs !== undefined) state.tgNotifyMovs = d.tgNotifyMovs;
      if (d.maEnabled !== undefined) state.maEnabled = Boolean(d.maEnabled); if (d.maDays !== undefined) state.maDays = Number(d.maDays);
      if (Array.isArray(d.paymentMethods) && d.paymentMethods.length) state.paymentMethods = d.paymentMethods;
      if (Array.isArray(d.fiadoStores) && d.fiadoStores.length) state.fiadoStores = d.fiadoStores;
      if (Array.isArray(d.categories) && d.categories.length) state.categories = d.categories;
    } else setDoc(doc(db, "portfolios", PID, "meta", "config"), { initialCapital: state.initialCapital, stopLossLimit: state.stopLossLimit, quickAmounts: state.quickAmounts, paymentMethods: state.paymentMethods, fiadoStores: state.fiadoStores, categories: state.categories });
    renderAll();
  });
  onSnapshot(collection(db, "portfolios", PID, "users"), s => { state.usersMap = {}; s.forEach(d => { state.usersMap[d.id] = d.data(); if (d.id === state.user.uid) { state.user = d.data(); if (state.user.theme) state.theme = state.user.theme; } }); renderAll(); });
  onSnapshot(query(collection(db, "portfolios", PID, "movements"), orderBy("timestamp", "asc")), s => { state.movements = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); });
  onSnapshot(collection(db, "portfolios", PID, "scheduled"), s => { state.scheduled = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); });
  onSnapshot(collection(db, "portfolios", PID, "simulated"), s => { state.simulated = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); });
  onSnapshot(collection(db, "portfolios", PID, "notes"), s => { state.notes = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); });
  showApp();
}

function startDemo(name = "Esposo") {
  localStorage.setItem("fv_demo_active", "1");
  const saved = JSON.parse(localStorage.getItem("fv_demo_data") || "null");
  if (saved) Object.assign(state, saved);
  else {
    const now = Date.now(), day = 86400000, d2 = new Date(now + 2 * day), p = n => String(n).padStart(2, "0");
    state.initialCapital = 2500; state.stopLossLimit = 1800;
    state.paymentMethods = [
      { id: "efectivo", emoji: "💵", name: "Efectivo", kind: "debit", owner: "Ambos", creditLimit: 0, initialUsed: 0, paidOff: 0, color: "#089981" },
      { id: "yape", emoji: "📱", name: "Yape", kind: "debit", owner: "Ambos", creditLimit: 0, initialUsed: 0, paidOff: 0, color: "#a855f7" },
      { id: "cmr", emoji: "💳", name: "CMR Crédito", kind: "credit", owner: "Él", creditLimit: 4000, initialUsed: 800, paidOff: 0, color: "#f59e0b" }
    ];
    state.fiadoStores = [{ id: "tienda", emoji: "🏪", name: "Tienda" }];
    state.usersMap = { u1: { uid: "u1", name: "Él", color: "#38bdf8" }, u2: { uid: "u2", name: "Ella", color: "#ec4899" } };
    state.movements = [{ id: "m1", type: "expense", amount: 120, catId: "servicios", payId: "yape", desc: "Luz", timestamp: now - day, userId: "u1", userName: "Él", userColor: "#38bdf8" }, { id: "m2", type: "expense", amount: 85, catId: "compras", payId: "cmr", desc: "Zapatillas", timestamp: now - 7200000, userId: "u2", userName: "Ella", userColor: "#ec4899" }];
    state.scheduled = [{ id: "s1", kind: "pay", title: "Internet", amount: 89, dueDate: `${d2.getFullYear()}-${p(d2.getMonth()+1)}-${p(d2.getDate())}`, catId: "servicios", freq: "monthly", active: true }];
    state.simulated = []; state.notes = []; saveDemo();
  }
  state.user = state.usersMap.u1 || { uid: "u1", name, color: "#38bdf8" };
  $("active-user-name").textContent = state.user.name; showApp();
}

function renderAll() {
  if (!state.user) return;
  applyUserTheme(state.theme); ensurePayMethods(state);
  renderScheduledUI(state, ctxObj); renderNotesUI(state, ctxObj); renderChartsTab(state);
  renderDonutTab(state, openCategoryLedger); renderPayDonutSection(state, openCategoryLedger); renderAnnualBars(state);
  renderRecords(); renderFiadosSection(); renderSettings(); renderSimModal(); renderProjectionPanel($("rec-proj-summary"), $("rec-proj-list"));
}

function renderFiadosSection() {
  const pend = (state.movements || []).filter(m => m.fiado === true && m.type === "expense");
  const tot = pend.reduce((s, m) => s + Number(m.amount || 0), 0);
  if ($("fiados-badge")) { $("fiados-badge").textContent = String(pend.length); $("fiados-badge").classList.toggle("hidden", pend.length === 0); }
  if ($("fiados-total-sub")) $("fiados-total-sub").innerHTML = `Total pendiente: <strong class="tabular" style="color:${tot > 0 ? "var(--amber)" : "var(--green-bright)"};">${fmtS(tot)}</strong>`;
  renderFiadosUI(state, ctxObj);
}

function getFilteredRecords() {
  const { start, end } = getPeriodRanges(state.recTimeframe, state.recOffset), cv = $("filter-cat").value, uv = $("filter-user").value, q = ($("filter-search").value || "").toLowerCase();
  return [...state.movements].filter(m => m.timestamp >= start && m.timestamp <= end).sort((a, b) => b.timestamp - a.timestamp).filter(m => (cv === "all" || m.catId === cv) && (uv === "all" || m.userName === uv) && (!q || `${m.desc||""} ${m.amount} ${m.userName||""} ${m.fiado?"fiado":getPayMethod(state, m.payId).name}`.toLowerCase().includes(q)));
}

function renderRecords() {
  const { title } = getPeriodRanges(state.recTimeframe, state.recOffset);
  $("lbl-period-r").textContent = title; $("btn-next-r").style.opacity = state.recOffset >= 0 ? "0.3" : "1";
  const cSel = $("filter-cat"), uSel = $("filter-user"), cv = cSel.value, uv = uSel.value;
  cSel.innerHTML = `<option value="all">Todas las categorías</option>` + state.categories.map(c => `<option value="${c.id}">${c.emoji} ${c.name}</option>`).join("");
  cSel.value = cv || "all";
  const names = [...new Set(state.movements.map(m => m.userName).filter(Boolean))];
  uSel.innerHTML = `<option value="all">Todos los usuarios</option>` + names.map(n => `<option value="${n}">👤 ${n}</option>`).join("");
  uSel.value = uv || "all";

  const list = getFilteredRecords();
  $("rec-inc").textContent = `+${fmtS(list.filter(m => m.type === "income").reduce((s, m) => s + Number(m.amount), 0))}`;
  $("rec-exp").textContent = `-${fmtS(list.filter(m => m.type === "expense").reduce((s, m) => s + Number(m.amount), 0))}`;

  const byDay = {}; list.forEach(m => { const k = dayKey(m.timestamp); (byDay[k] = byDay[k] || []).push(m); });
  const box = $("history-list"); box.innerHTML = Object.keys(byDay).length ? "" : `<div style="text-align:center;color:var(--muted);padding:20px;font-size:13px;">Sin registros en este periodo</div>`;
  Object.entries(byDay).forEach(([dk, items], idx) => {
    const dExp = items.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0), dInc = items.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
    const g = document.createElement("div"); g.className = idx % 2 === 1 ? "day-group alt" : "day-group";
    g.innerHTML = `<div class="day-header"><span>📅 ${prettyDayLabel(dk)} (${dk.split("-").reverse().slice(0,2).join("/")})</span><span class="tabular" style="font-size:11px;">${dInc?`<span style="color:var(--green-bright);">+${fmtS(dInc)}</span> `:""}${dExp?`<span style="color:var(--red);">-${fmtS(dExp)}</span>`:""}</span></div>`;
    items.forEach(m => {
      const c = state.categories.find(x => x.id === m.catId) || { emoji: "📦", name: "Otros" }, pm = getPayMethod(state, m.payId), el = document.createElement("div"); el.className = "tx-item";
      const payTxt = m.fiado ? `<span style="color:var(--amber);font-weight:700;">🏪 Fiado</span>` : `${pm.emoji} ${pm.name}`;
      el.innerHTML = `<div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;"><div class="tx-emoji">${c.emoji}</div><div style="min-width:0;"><div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.name}${m.desc?` <span style="font-weight:400;color:var(--muted);">· ${m.desc}</span>`:""}</div><div style="font-size:11px;color:var(--muted);margin-top:2px;">${fmtTime(m.timestamp)} · ${payTxt} · <span style="color:${m.userColor||"var(--cyan)"};font-weight:600;">${m.userName||"Pareja"}</span></div></div></div><div style="text-align:right;flex-shrink:0;"><div class="tabular" style="font-size:14px;font-weight:800;color:${m.type==="income"?"var(--green-bright)":"var(--red)"};">${m.type==="income"?"+":"-"}${fmtS(m.amount)}</div><div style="font-size:10px;color:var(--muted);">Editar ✎</div></div>`;
      el.onclick = () => openTxModal(m); g.appendChild(el);
    });
    box.appendChild(g);
  });
}

function updateCapSignUI() {
  const b = $("btn-cap-sign"); if (!b) return;
  if (capSign < 0) { b.textContent = "- Deuda"; b.style.cssText = "min-width:86px;padding:10px 8px;background:rgba(242,54,69,0.18);border-color:var(--red);color:var(--red);"; }
  else { b.textContent = "+ A favor"; b.style.cssText = "min-width:86px;padding:10px 8px;background:rgba(8,153,129,0.18);border-color:var(--green);color:var(--green-bright);"; }
}

function renderSettings() {
  renderPaySettingsList(state, ctxObj);
  capSign = state.initialCapital < 0 ? -1 : 1; updateCapSignUI();
  $("input-init-capital").value = Math.abs(state.initialCapital);
  if (document.activeElement !== $("input-tg-token")) $("input-tg-token").value = state.tgToken || "";
  if (document.activeElement !== $("input-tg-chat")) $("input-tg-chat").value = state.user?.tgChatId || "";
  $("chk-tg-movs").checked = state.tgNotifyMovs !== false;
  (state.quickAmounts || [2.5, 10, 20, 50]).forEach((v, i) => { if ($(`qa-${i}`)) $(`qa-${i}`).value = v; });
  const cw = $("settings-cat-list"); cw.innerHTML = "";
  state.categories.forEach(c => {
    const d = document.createElement("div"); d.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:8px;background:var(--panel-2);border-radius:8px;margin-bottom:6px;cursor:pointer;";
    d.innerHTML = `<div style="font-size:13px;"><span style="font-size:18px;margin-right:6px;">${c.emoji}</span><strong>${c.name}</strong> <span style="font-size:11px;color:var(--muted);">(${MACRO_GROUPS[c.group]?.name||c.group})</span></div><span style="font-size:12px;color:var(--cyan);">Editar ✎</span>`;
    d.onclick = () => openCatModal(c); cw.appendChild(d);
  });
  const fw = $("family-list"); fw.innerHTML = "";
  Object.values(state.usersMap).forEach(u => {
    const d = document.createElement("div"); d.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px;background:var(--panel-2);border-radius:8px;margin-bottom:6px;font-size:13px;";
    d.innerHTML = `<span class="dot" style="background:${u.color||"#38bdf8"};width:10px;height:10px;"></span><strong>${u.name}</strong><span style="color:var(--muted);font-size:11px;">${u.tgChatId?"🔔 TG listo":""}</span>`;
    fw.appendChild(d);
  });
}

function buildSummaryText() {
  const { title } = getPeriodRanges(state.recTimeframe, state.recOffset), list = getFilteredRecords();
  const inc = list.filter(m => m.type === "income").reduce((s, m) => s + Number(m.amount), 0), exp = list.filter(m => m.type === "expense").reduce((s, m) => s + Number(m.amount), 0);
  const cats = {}; list.filter(m => m.type === "expense").forEach(m => cats[m.catId] = (cats[m.catId] || 0) + Number(m.amount));
  const top = Object.entries(cats).sort((a,b) => b[1]-a[1]).slice(0, 4).map(([id, v]) => { const c = state.categories.find(x => x.id === id) || { emoji: "📦", name: "Otros" }; return `• ${c.emoji} ${c.name}: ${fmtS(v)}`; }).join("\n");
  return `📊 Resumen ${title.replace(" 📅","")}\n💚 Ingresos: ${fmtS(inc)}\n🔴 Gastos: ${fmtS(exp)}\n💰 Balance: ${fmtS(inc - exp)}\n${top ? "\nMayores gastos:\n" + top : ""}`;
}

const switchTab = t => { document.querySelectorAll(".nav-item").forEach(x => x.classList.toggle("active", x.dataset.tab === t)); ["charts","donuts","records","settings"].forEach(k => $(`tab-${k}`).classList.toggle("hidden", k !== t)); renderAll(); };
const switchRecSub = sub => { ["daily","sched","fiados","proj"].forEach(k => { $(`rec-sub-${k}`)?.classList.toggle("active", k === sub); $(`${k}-view`)?.classList.toggle("hidden", k !== sub); }); if (sub === "proj") renderProjectionPanel($("rec-proj-summary"), $("rec-proj-list")); };

document.querySelectorAll(".nav-item").forEach(b => b.onclick = () => switchTab(b.dataset.tab));
on("btn-top-sched", () => { switchTab("records"); switchRecSub("sched"); });
on("btn-top-notes", () => openNotesModal(state, ctxObj));
on("rec-sub-daily", () => switchRecSub("daily")); on("rec-sub-sched", () => switchRecSub("sched")); on("rec-sub-fiados", () => switchRecSub("fiados")); on("rec-sub-proj", () => switchRecSub("proj"));
on("btn-new-sched", () => openSchedModal(null, state, ctxObj));
on("btn-new-fstore", () => openFiadoStoreModal(null, state, ctxObj));
on("btn-new-pay", () => openPayModal(null, state, ctxObj));
on("btn-rec-open-sim", () => $("btn-open-sim")?.click()); on("btn-rec-clear-sim", () => clearSim());
on("btn-yr-prev", () => { state.annualYear--; $("yr-bar-info").dataset.touched = ""; renderAnnualBars(state); });
on("btn-yr-next", () => { state.annualYear++; $("yr-bar-info").dataset.touched = ""; renderAnnualBars(state); });

document.querySelectorAll(".swatch-btn[data-th]").forEach(b => b.onclick = () => saveUserTheme({ ...state.theme, color: b.dataset.th }));
if ($("sel-font")) $("sel-font").onchange = () => saveUserTheme({ ...state.theme, font: $("sel-font").value });
if ($("sel-fsize")) $("sel-fsize").onchange = () => saveUserTheme({ ...state.theme, size: $("sel-fsize").value });

document.querySelectorAll(".seg-btn[data-ctf]").forEach(b => b.onclick = () => {
  state.chartTf = b.dataset.ctf; state.timeframe = (state.chartTf === "auto" || state.chartTf === "days") ? "month" : state.chartTf; state.periodOffset = 0;
  document.querySelectorAll(".seg-btn[data-ctf]").forEach(x => x.classList.toggle("active", x.dataset.ctf === state.chartTf));
  document.querySelectorAll(".seg-btn[data-tf]").forEach(x => x.classList.toggle("active", x.dataset.tf === state.timeframe));
  renderAll();
});
document.querySelectorAll(".seg-btn[data-tf]").forEach(b => b.onclick = () => { state.timeframe = b.dataset.tf; state.periodOffset = 0; document.querySelectorAll(".seg-btn[data-tf]").forEach(x => x.classList.toggle("active", x.dataset.tf === state.timeframe)); renderDonutTab(state, openCategoryLedger); renderPayDonutSection(state, openCategoryLedger); });
document.querySelectorAll(".seg-btn[data-rtf]").forEach(b => b.onclick = () => { state.recTimeframe = b.dataset.rtf; state.recOffset = 0; document.querySelectorAll(".seg-btn[data-rtf]").forEach(x => x.classList.toggle("active", x.dataset.rtf === state.recTimeframe)); renderRecords(); });
on("btn-prev-d", () => { state.periodOffset--; renderDonutTab(state, openCategoryLedger); renderPayDonutSection(state, openCategoryLedger); });
on("btn-next-d", () => { if (state.periodOffset < 0) { state.periodOffset++; renderDonutTab(state, openCategoryLedger); renderPayDonutSection(state, openCategoryLedger); } });
on("btn-prev-r", () => { state.recOffset--; renderRecords(); });
on("btn-next-r", () => { if (state.recOffset < 0) { state.recOffset++; renderRecords(); } });
on("lbl-period-r", () => {
  if (state.recTimeframe !== "day") return;
  const { start } = getPeriodRanges("day", state.recOffset);
  openCalendar(dayKey(start), ds => { const [y, m, d] = ds.split("-").map(Number), n = new Date(); state.recOffset = Math.round((new Date(y, m - 1, d).getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / 86400000); renderRecords(); });
});

on("btn-wa-summary", () => showExcel(buildSummaryText(), "💬 Resumen para WhatsApp"));
on("btn-tg-summary", () => {
  const rec = Object.values(state.usersMap || {}).filter(u => u.tgChatId);
  if (!state.tgToken || !rec.length) return toast("Configura Telegram en Ajustes primero");
  const txt = buildSummaryText(); rec.forEach(u => sendTg(state.tgToken, u.tgChatId, txt));
  showBigConfirm("✈️", "¡Enviado a Telegram!", `Resumen enviado a ${rec.length} usuario(s)`, "var(--cyan)");
});

on("btn-toggle-hourly", () => { state.hourlyMode = !state.hourlyMode; renderChartsTab(state); });
on("btn-toggle-proj", () => { state.showProjection = !state.showProjection; renderChartsTab(state); });
document.querySelectorAll(".pip-btn[data-pip]").forEach(b => b.onclick = () => { state.pipStep = b.dataset.pip; document.querySelectorAll(".pip-btn[data-pip]").forEach(x => x.classList.toggle("active", x.dataset.pip === state.pipStep)); renderChartsTab(state); });
on("btn-fs-main", () => openFullscreenChart("main", state)); on("btn-fs-trend", () => openFullscreenChart("trend", state));
on("trend-mode-groups", () => { state.trendMode = "groups"; $("trend-mode-groups").classList.add("active"); $("trend-mode-cats").classList.remove("active"); renderChartsTab(state); });
on("trend-mode-cats", () => { state.trendMode = "cats"; $("trend-mode-cats").classList.add("active"); $("trend-mode-groups").classList.remove("active"); renderChartsTab(state); });

const setDonutMode = m => { state.donutMode = m; ["exp","all","inc"].forEach(k => $(`donut-mode-${k}`)?.classList.toggle("active", k === m)); renderDonutTab(state, openCategoryLedger); };
on("donut-mode-exp", () => setDonutMode("exp")); on("donut-mode-all", () => setDonutMode("all")); on("donut-mode-inc", () => setDonutMode("inc"));
on("dist-mode-cats", () => { state.distMode = "cats"; $("dist-mode-cats").classList.add("active"); $("dist-mode-groups").classList.remove("active"); renderDonutTab(state, openCategoryLedger); });
on("dist-mode-groups", () => { state.distMode = "groups"; $("dist-mode-groups").classList.add("active"); $("dist-mode-cats").classList.remove("active"); renderDonutTab(state, openCategoryLedger); });

["filter-cat","filter-user","filter-search"].forEach(id => $(id)?.addEventListener("input", renderRecords));
on("btn-cap-sign", () => { capSign = -capSign; updateCapSignUI(); });
on("btn-save-capital", async () => { state.initialCapital = capSign * Math.abs(Number($("input-init-capital").value || 0)); await saveConfig(); showBigConfirm("🏦", "¡Capital Guardado!", fmtS(state.initialCapital), "var(--cyan)"); });
on("btn-save-qa", async () => { state.quickAmounts = [0,1,2,3].map(i => Number($(`qa-${i}`).value || 0) || 1); await saveConfig(); toast("⚡ Guardado"); });
on("btn-save-tg", async () => {
  state.tgToken = $("input-tg-token").value.trim(); state.tgNotifyMovs = $("chk-tg-movs").checked;
  const chatId = $("input-tg-chat").value.trim();
  if (state.user) { state.user.tgChatId = chatId; if (!IS_DEMO) await setDoc(doc(db, "portfolios", PID, "users", state.user.uid), { tgChatId: chatId }, { merge: true }); else saveDemo(); }
  await saveConfig(); toast("🔔 Telegram guardado");
});
on("btn-test-tg", async () => {
  const tk = $("input-tg-token").value.trim(), cid = $("input-tg-chat").value.trim();
  if (!tk || !cid) return toast("Pega tu Bot Token y Chat ID primero");
  await sendTg(tk, cid, `🔔 ¡Prueba exitosa!\nLas notificaciones de Finanzas de Pareja para ${state.user?.name || "ti"} ya funcionan.`);
  toast("📨 Mensaje de prueba enviado a tu Telegram");
});
on("btn-logout", async () => { localStorage.removeItem("fv_login_ts"); localStorage.removeItem("fv_demo_active"); if (!IS_DEMO && auth) await signOut(auth); showLogin(); });
