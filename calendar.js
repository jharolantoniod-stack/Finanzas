const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");

let viewYear, viewMonth, selectedDateStr, onPickCb;

export function openCalendar(initialDateStr, cb) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  selectedDateStr = initialDateStr || `${new Date().getFullYear()}-${pad(new Date().getMonth()+1)}-${pad(new Date().getDate())}`;
  const [y, m] = selectedDateStr.split("-").map(Number);
  viewYear = y; viewMonth = m - 1; onPickCb = cb;
  renderCal();
  $("modal-calendar").style.zIndex = "999";
  $("modal-calendar").classList.remove("hidden");
}

function renderCal() {
  const title = new Date(viewYear, viewMonth, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" });
  $("cal-month-lbl").textContent = title.charAt(0).toUpperCase() + title.slice(1);
  const grid = $("cal-grid"); grid.innerHTML = "";
  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const n = new Date(), todayStr = `${n.getFullYear()}-${pad(n.getMonth()+1)}-${pad(n.getDate())}`;

  for (let i = 0; i < firstDow; i++) {
    const e = document.createElement("div"); e.className = "cal-cell empty"; grid.appendChild(e);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${viewYear}-${pad(viewMonth+1)}-${pad(d)}`;
    const btn = document.createElement("button"); btn.type = "button";
    btn.className = `cal-cell ${ds === todayStr ? "today" : ""} ${ds === selectedDateStr ? "active" : ""}`;
    btn.textContent = d;
    btn.onclick = () => { $("modal-calendar").classList.add("hidden"); if (onPickCb) onPickCb(ds); };
    grid.appendChild(btn);
  }
}

$("cal-prev").onclick = () => { viewMonth--; if (viewMonth < 0) { viewMonth = 11; viewYear--; } renderCal(); };
$("cal-next").onclick = () => { viewMonth++; if (viewMonth > 11) { viewMonth = 0; viewYear++; } renderCal(); };
$("btn-close-cal").onclick = () => $("modal-calendar").classList.add("hidden");
