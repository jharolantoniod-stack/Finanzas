import { fmtS, fmtDate, getPeriodRanges, getMonthCloseAndBalance, computeMonthProjection } from './charts.js';

function buildFinancialContext(state) {
  const { mStartBal, curBal } = getMonthCloseAndBalance(state);
  const { start, prevStart, prevEnd } = getPeriodRanges("month", 0);
  let mInc = 0, mExp = 0, pInc = 0, pExp = 0;
  const cats = {};

  state.movements.forEach(m => {
    const a = Number(m.amount);
    if (m.timestamp >= start) {
      if (m.type === "income") mInc += a;
      else { mExp += a; cats[m.catId] = (cats[m.catId] || 0) + a; }
    } else if (m.timestamp >= prevStart && m.timestamp <= prevEnd) {
      if (m.type === "income") pInc += a; else pExp += a;
    }
  });

  const catTxt = Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([id, v]) => {
    const c = state.categories.find(x => x.id === id) || { name: "Otros" };
    return `- ${c.name}: ${fmtS(v)} (${mExp > 0 ? ((v / mExp) * 100).toFixed(0) : 0}%)`;
  }).join("\n") || "Sin gastos este mes.";

  const proj = computeMonthProjection(state, curBal);
  const h = state.stopLossLimit !== null && state.stopLossLimit !== undefined ? Number(state.stopLossLimit) : null;
  const fiadosPend = (state.movements || []).filter(m => m.fiado === true).reduce((s, m) => s + Number(m.amount || 0), 0);
  const schedTxt = (state.scheduled || []).filter(s => s.active !== false).map(s => `- ${s.title}: ${fmtS(s.amount)} (${s.dueDate}, ${s.freq})`).join("\n") || "Ninguno";
  const simTxt = (state.simulated || []).map(s => `- ${s.title}: ${s.type==="income"?"+":"-"}${fmtS(s.amount)} (${s.date})`).join("\n") || "Ninguno";
  const recentTxt = [...state.movements].sort((a, b) => b.timestamp - a.timestamp).slice(0, 12).map(m => {
    const c = state.categories.find(x => x.id === m.catId) || { name: "Otros" };
    return `${fmtDate(m.timestamp)} | ${m.type==="income"?"+":"-"}${fmtS(m.amount)} | ${c.name}${m.fiado?" [FIADO]":""}${m.desc?" ("+m.desc+")":""}`;
  }).join("\n");

  return `FECHA HOY: ${fmtDate(Date.now())}
SALDO ACTUAL: ${fmtS(curBal)} (Cierre mes anterior: ${fmtS(mStartBal)})
STOP LOSS MENSUAL: ${h !== null ? fmtS(h) : "No definido"}
FIADOS PENDIENTES DE PAGAR (ya incluidos en gastos): ${fmtS(fiadosPend)}
MES ACTUAL: Ingresos ${fmtS(mInc)}, Gastos ${fmtS(mExp)}, Balance ${fmtS(mInc - mExp)}
MES ANTERIOR: Ingresos ${fmtS(pInc)}, Gastos ${fmtS(pExp)}
GASTOS POR CATEGORÍA ESTE MES:\n${catTxt}
PAGOS/EVENTOS PROGRAMADOS:\n${schedTxt}
SIMULADOS FUTUROS:\n${simTxt}
PROYECCIÓN: Cierre fin de este mes ${fmtS(proj.monthEndBal)} | Al ${proj.projEndStr}: ${fmtS(proj.projectedEndBal)}
ÚLTIMOS MOVIMIENTOS:\n${recentTxt}`;
}

async function callGemini(apiKey, model, sysPrompt, userPrompt) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey.trim() },
    body: JSON.stringify({ system_instruction: { parts: [{ text: sysPrompt }] }, contents: [{ role: "user", parts: [{ text: userPrompt }] }] })
  });
  return res.json();
}

export async function askGeminiAdvisor(state, question) {
  const key = (state.geminiKey || "").trim();
  if (!key) throw new Error("Falta pegar tu Clave Gemini AI en Ajustes.");
  const sys = "Eres un asesor financiero práctico para una pareja en Perú. Habla en español claro, directo y en Soles (S/). Analiza los datos reales adjuntos (saldo incluso si es deuda negativa, Stop Loss, fiados, categorías, pagos programados y proyección multi-mes). Da respuestas breves (máximo 190 palabras), con viñetas claras y cálculos concretos.";
  const prompt = `MIS DATOS FINANCIEROS:\n${buildFinancialContext(state)}\n\nCONSULTA:\n${question}`;

  const models = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"];
  let data = null;
  for (const mod of models) {
    data = await callGemini(key, mod, sys, prompt);
    if (!data.error || (data.error.code !== 404 && data.error.code !== 503)) break;
  }
  if (data.error) throw new Error(data.error.message || "Error al consultar Gemini");
  const txt = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!txt) throw new Error("Gemini no devolvió respuesta.");
  return txt;
}
