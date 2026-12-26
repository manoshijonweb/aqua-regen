// The small pictures in the dashboard tiles. Each one shows a real value or the saved history.
import { wakeAt, duration } from "./model.js";
import { curve } from "./chart.js";

const HOUR = 3600000, isNum = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v) => Math.min(1, Math.max(0, v));

// A grey track with the value drawn over it
const arc = (d, v, max, extra = "") => `<svg viewBox="0 0 160 88" aria-hidden="true"><path class="track" d="${d}"/>`
  + (isNum(v) && v > 0 ? `<path class="fill" pathLength="100" stroke-dasharray="${clamp(v / max) * 100} 200" d="${d}"/>` : "") + extra + "</svg>";

// The last 24 hours as a small line. span: the smallest range shown, so noise stays small
function line(key, history, now, span) {
  const p = history.filter((q) => q.ts > now - 24 * HOUR && isNum(q[key]));
  if (p.length < 3) return "";
  const vs = p.map((q) => q[key]), low = Math.min(...vs), range = Math.max(span, Math.max(...vs) - low);
  const t0 = p[0].ts, t1 = p[p.length - 1].ts;
  const d = curve(p.map((q) => ({ x: (q.ts - t0) / (t1 - t0) * 160, y: 70 - (q[key] - low) / range * 60 })));
  return `<svg viewBox="0 0 160 88" preserveAspectRatio="none" aria-hidden="true"><path class="sparkArea" d="${d}V88H0Z"/><path class="spark" d="${d}"/></svg>`;
}

const draw = {
  tempC: (v) => arc("M30 68A50 50 0 0 1 130 68", v, 50, '<text x="30" y="87" text-anchor="middle">0</text><text x="130" y="87" text-anchor="middle">50</text>'),
  hum: (v) => arc("M80 8A36 36 0 1 1 79.9 8", v, 100),
  tdsPpm: (_, history, now) => line("tdsPpm", history, now, 40),
  mA: (_, history, now) => line("mA", history, now, 60),
  wet(_, history, now) {
    let marks = "";
    for (let i = 11; i >= 0; i--) {
      const q = history.filter((e) => e.ts <= now - i * HOUR && e.ts > now - (i + 1) * HOUR && typeof e.wet === "boolean").at(-1);
      marks += `<i class="${q ? (q.wet ? "wet" : "dry") : "gone"}"></i>`;
    }
    return `<span class="hours" aria-hidden="true">${marks}</span><span class="caption">Last 12 h, filled when wet</span>`;
  },
};
const last = {};
export function drawTile(key, box, live, history, now) {
  const html = draw[key](live?.[key], history, now);
  if (last[key] !== html) box.innerHTML = last[key] = html;   // built only from numbers and fixed text
}

// The hour as 60 marks: sending, air pump, rest. The hand shows now.
export function drawHour({ dial, value, label, rest }, live, link, now) {
  const next = isNum(live?.nextInS) && isNum(live?.ts) ? live.ts + live.nextInS * 1000 : null;
  const known = next !== null && (link === "live" || link === "asleep"), left = known ? Math.max(0, next - now) : 0;
  const minute = known ? Math.min(60, Math.max(0, 60 - left / 60000)) : -1;
  let marks = "";
  for (let i = 0; i < 60; i++) {
    marks += `<line class="${i < 1 ? "send" : i < 13 ? "pump" : "rest"}${i < minute ? " past" : ""}" x1="100" y1="10" x2="100" y2="24" transform="rotate(${i * 6 + 3} 100 100)"/>`;
  }
  if (known) marks += `<path class="hand" d="M100 30l6 11h-12z" transform="rotate(${minute * 6} 100 100)"/>`;
  dial.innerHTML = marks;
  const set = (e, text) => { if (e.textContent !== text) e.textContent = text; };
  set(value, !known ? "Unknown" : left ? duration(Math.round(left / 1000)) : "Now");
  set(label, left ? "to the next check" : known ? "check due" : "next check");
  set(rest, link === "live" && wakeAt(live) === null ? "Awake" : "Sleep");
}

// How many hours of each day have at least one saved reading
export function hoursPerDay(history, now) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const from = new Date(now);
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - i);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    const hours = new Set(history.filter((p) => p.ts >= +from && p.ts < +to).map((p) => new Date(p.ts).getHours()));
    days.push({ name: i ? from.toLocaleDateString([], { weekday: "short" }) : "Today", count: hours.size });
  }
  return days;
}

export function drawWeek(box, history, now) {
  const days = hoursPerDay(history, now);
  box.setAttribute("aria-label", days.map((d) => `${d.name}: ${d.count}`).join(", "));
  box.replaceChildren(...days.map((d) => {
    const make = (tag, className) => Object.assign(document.createElement(tag), { className });
    const day = make("div", "day"), bar = make("div", "bar"), count = make("b", ""), name = make("span", "");
    bar.style.setProperty("--h", `${Math.min(24, d.count) / 24 * 86}%`);   // leaves room for the number
    count.textContent = d.count;
    name.textContent = d.name;
    bar.append(make("i", ""), count);
    day.append(bar, name);
    return day;
  }));
}
