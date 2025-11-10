const SLOTS_PER_DAY = 96; // 24h * 4 (quarter hours)
const STORAGE_KEY = "biweekly-work-tracker-v1";

let state = {
  startDate: null,
  numDays: 14,
  workData: {}, // { 'YYYY-MM-DD': { slotIndex: true } }
  notes: {},
  selectedDay: null
};

let isMouseDown = false;
let markingTo = true; // are we marking or unmarking?

document.addEventListener("DOMContentLoaded", () => {
  const todayStr = new Date().toISOString().substring(0,10);
  document.getElementById("startDate").value = todayStr;

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state = { ...state, ...parsed };
      if (state.startDate) document.getElementById("startDate").value = state.startDate;
      if (state.numDays) document.getElementById("numDays").value = state.numDays;
    } catch (e) { console.warn("Bad saved data", e); }
  } else {
    state.startDate = todayStr;
  }

  document.getElementById("generateGridBtn").addEventListener("click", generateGrid);
  document.getElementById("exportCsvBtn").addEventListener("click", exportCSV);
  document.getElementById("exportPdfBtn").addEventListener("click", exportPDF);
  document.getElementById("saveNotesBtn").addEventListener("click", saveNotesForSelectedDay);

  generateGrid();
  document.addEventListener("mouseup", () => isMouseDown = false);
});

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function generateGrid() {
  const startDateInput = document.getElementById("startDate").value;
  const numDays = parseInt(document.getElementById("numDays").value, 10) || 14;
  state.startDate = startDateInput;
  state.numDays = numDays;

  const headerEl = document.getElementById("gridHeader");
  const gridEl = document.getElementById("timeGrid");
  headerEl.innerHTML = "";
  gridEl.innerHTML = "";

  const dates = getDatesArray(startDateInput, numDays);

  // Header
  dates.forEach(d => {
    const div = document.createElement("div");
    div.className = "day-header";
    div.textContent = formatDayHeader(d);
    div.dataset.date = toYMD(d);
    div.addEventListener("click", () => selectDay(toYMD(d)));
    headerEl.appendChild(div);
  });

  // Time column
  const timeCol = document.createElement("div");
  timeCol.className = "time-column";
  for (let i=0; i<SLOTS_PER_DAY; i++) {
    const label = document.createElement("div");
    label.className = "time-label";
    if (i % 4 === 0) label.textContent = indexToTime(i);
    timeCol.appendChild(label);
  }

  // Day columns
  const daysGrid = document.createElement("div");
  daysGrid.className = "days-grid";

  dates.forEach(d => {
    const dayCol = document.createElement("div");
    dayCol.className = "day-column";
    const dateStr = toYMD(d);

    for (let slot=0; slot<SLOTS_PER_DAY; slot++) {
      const slotDiv = document.createElement("div");
      slotDiv.className = "slot";
      slotDiv.dataset.date = dateStr;
      slotDiv.dataset.slot = slot;
      if (state.workData[dateStr]?.[slot]) slotDiv.classList.add("worked");

      slotDiv.addEventListener("mousedown", e => {
        e.preventDefault();
        isMouseDown = true;
        markingTo = !slotDiv.classList.contains("worked");
        toggleSlot(dateStr, slot, markingTo, slotDiv);
      });

      slotDiv.addEventListener("mouseover", () => {
        if (isMouseDown) toggleSlot(dateStr, slot, markingTo, slotDiv);
      });

      dayCol.appendChild(slotDiv);
    }
    daysGrid.appendChild(dayCol);
  });

  gridEl.appendChild(timeCol);
  gridEl.appendChild(daysGrid);

  if (dates.length > 0) selectDay(toYMD(dates[0]));
  updateSummary();
  saveState();
}

function getDatesArray(startDateStr, numDays) {
  const arr = [];
  const start = new Date(startDateStr + "T00:00:00");
  for (let i=0; i<numDays; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    arr.push(d);
  }
  return arr;
}

function toYMD(d) { return d.toISOString().substring(0,10); }

function formatDayHeader(d) {
  const opts = { weekday: "short", month: "short", day: "numeric" };
  return d.toLocaleDateString(undefined, opts);
}

function indexToTime(idx) {
  const totalMins = idx * 15;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const hDisplay = (hrs % 12 === 0) ? 12 : hrs % 12;
  const ampm = hrs < 12 ? "AM" : "PM";
  return `${hDisplay}:${mins.toString().padStart(2,"0")} ${ampm}`;
}

function toggleSlot(dateStr, slot, turnOn, slotDiv) {
  state.workData[dateStr] ??= {};
  if (turnOn) {
    state.workData[dateStr][slot] = true;
    slotDiv.classList.add("worked");
  } else {
    delete state.workData[dateStr][slot];
    slotDiv.classList.remove("worked");
  }
  updateSummary();
  saveState();
}

function updateSummary() {
  const dates = getDatesArray(state.startDate, state.numDays);
  let totalSlots = 0;
  const dailyTotalsEl = document.getElementById("dailyTotals");
  dailyTotalsEl.innerHTML = "";

  dates.forEach(d => {
    const dateStr = toYMD(d);
    const slotsForDay = Object.keys(state.workData[dateStr] || {}).length;
    totalSlots += slotsForDay;
    const p = document.createElement("p");
    p.textContent = `${dateStr}: ${(slotsForDay * 0.25).toFixed(2)} hrs`;
    dailyTotalsEl.appendChild(p);
  });

  document.getElementById("totalHours").textContent = (totalSlots * 0.25).toFixed(2);
}

function selectDay(dateStr) {
  state.selectedDay = dateStr;
  document.getElementById("selectedDayLabel").textContent = dateStr;
  document.getElementById("dayNotes").value = state.notes[dateStr] || "";
}

function saveNotesForSelectedDay() {
  if (!state.selectedDay) return;
  const text = document.getElementById("dayNotes").value;
  state.notes[state.selectedDay] = text;
  saveState();
  alert("Notes saved for " + state.selectedDay);
}

function exportCSV() {
  const dates = getDatesArray(state.startDate, state.numDays);
  const rows = [["Date","Start Time","End Time","Notes"]];
  dates.forEach(d => {
    const dateStr = toYMD(d);
    const worked = Object.keys(state.workData[dateStr] || {}).map(Number).sort((a,b)=>a-b);
    if (worked.length === 0) return;
    slotsToIntervals(worked).forEach(intv => {
      const start = indexToTime(intv.start);
      const end = indexToTime(intv.end + 1);
      const note = state.notes[dateStr] ? `"${state.notes[dateStr].replace(/"/g,'""')}"` : "";
      rows.push([dateStr, start, end, note]);
    });
  });
  const blob = new Blob([rows.map(r=>r.join(",")).join("\n")], {type:"text/csv"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "work-tracker.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

function slotsToIntervals(slots) {
  const intervals = [];
  let start = slots[0], prev = slots[0];
  for (let i=1;i<slots.length;i++) {
    if (slots[i] === prev + 1) prev = slots[i];
    else { intervals.push({start,end:prev}); start = slots[i]; prev = slots[i]; }
  }
  intervals.push({start,end:prev});
  return intervals;
}

function exportPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text("Biweekly Work Tracker", 10, 10);
  doc.setFontSize(10);
  doc.text(`Period start: ${state.startDate}`, 10, 16);
  doc.text(`Days: ${state.numDays}`, 10, 21);
  let y = 28;
  const dates = getDatesArray(state.startDate, state.numDays);
  dates.forEach(d => {
    const dateStr = toYMD(d);
    const worked = Object.keys(state.workData[dateStr] || {}).map(Number).sort((a,b)=>a-b);
    const totalHrs = worked.length * 0.25;
    if (y > 280) { doc.addPage(); y = 10; }
    doc.setFont(undefined, "bold");
    doc.text(`${dateStr} (${totalHrs.toFixed(2)} hrs)`, 10, y); y += 5;
    doc.setFont(undefined, "normal");
    if (worked.length > 0) {
      slotsToIntervals(worked).forEach(intv => {
        doc.text(`- ${indexToTime(intv.start)} to ${indexToTime(intv.end+1)}`, 14, y);
        y += 5;
      });
    } else {
      doc.text("- No work recorded", 14, y); y += 5;
    }
    if (state.notes[dateStr]) {
      doc.text(`Notes: ${state.notes[dateStr]}`, 14, y); y += 5;
    }
  });
  doc.save("work-tracker.pdf");
}
