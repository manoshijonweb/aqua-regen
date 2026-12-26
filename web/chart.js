import { METRICS, segments, thin, niceScale, valueText } from "./model.js";

const NS = "http://www.w3.org/2000/svg";
export const el = (name, attrs, text) => {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
};
// Longer charts need the day as well as the time
const when = (ts, long) => new Date(ts).toLocaleString([], { ...(long && { weekday: "short" }), hour: "numeric", minute: "2-digit" });

// A smooth line through every point that never goes above or below the readings (monotone cubic)
export function curve(p) {
  const slope = p.slice(1).map((q, i) => (q.y - p[i].y) / (q.x - p[i].x || 1));
  const m = p.map((_, i) => {
    const a = slope[i - 1] ?? slope[i], b = slope[i] ?? a;
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  let d = `M${p[0].x} ${p[0].y}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1], k = (b.x - a.x) / 3;
    d += `C${a.x + k} ${a.y + m[i] * k} ${b.x - k} ${b.y - m[i + 1] * k} ${b.x} ${b.y}`;
  }
  return d;
}

const steps = (p) => p.map((q, i) => i ? `H${q.x}V${q.y}` : `M${q.x} ${q.y}`).join("");   // wet or dry has nothing in between

// The small line under a reading: the same history, without scales
export function drawSpark(box, history, key, from, to, gap) {
  const runs = segments(history.filter((p) => p.ts >= from && p.ts <= to), key, gap).map((r) => thin(r, (to - from) / 60));
  const vs = runs.flat().map((p) => p.v);
  if (!vs.length) { box.replaceChildren(el("svg", { class: "spark" })); return; }
  const s = key === "wet" ? { lo: 0, hi: 1 } : niceScale(Math.min(...vs), Math.max(...vs), METRICS[key].min, METRICS[key].span);
  const svg = el("svg", { class: "spark", viewBox: "0 0 200 40", preserveAspectRatio: "none", "aria-hidden": "true" });
  for (const run of runs) {
    const p = run.map((q) => ({ x: (q.ts - from) / (to - from) * 200, y: 37 - (q.v - s.lo) / (s.hi - s.lo) * 34 }));
    svg.append(el("path", { d: p.length === 1 ? `M${p[0].x} ${p[0].y}h.01` : key === "wet" ? steps(p) : curve(p) }));
  }
  box.replaceChildren(svg);
}

export function createChart(box) {
  let points = [], geo = null, at = -1;
  const tip = document.createElement("div");
  tip.className = "tip";

  // Screen readers get the chart as a slider that steps through the points
  function describe(i) {
    box.setAttribute("aria-valuenow", i);
    box.setAttribute("aria-valuetext", `${valueText(geo.key, points[i].v)} at ${when(points[i].ts, geo.long)}`);
  }

  // Draws one reading and returns the points shown, oldest first.
  function draw(history, key, from, to, gap, emptyText) {
    at = -1;
    // Points just before the start are drawn too, so the line reaches the left edge
    const runs = segments(history.filter((p) => p.ts >= from - gap && p.ts <= to), key, gap).map((r) => thin(r, (to - from) / 240));
    points = runs.flat().filter((p) => p.ts >= from);
    box.setAttribute("aria-label", `${METRICS[key].name} history`);
    box.setAttribute("role", points.length ? "slider" : "img");
    for (const a of ["aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"]) box.removeAttribute(a);
    if (!points.length) {
      const p = document.createElement("p");
      p.className = "empty";
      const span = document.createElement("span");
      span.textContent = emptyText;
      p.append(span);
      box.replaceChildren(p);
      geo = null;
      return points;
    }

    const w = box.clientWidth, h = box.clientHeight, L = key === "wet" ? 34 : 44, R = 8, T = 10, B = 34;
    const vs = points.map((p) => p.v);
    const s = key === "wet" ? { lo: -0.12, hi: 1.12, ticks: [0, 1] }
      : niceScale(Math.min(...vs), Math.max(...vs), METRICS[key].min, METRICS[key].span);
    const x = (t) => L + (t - from) / (to - from) * (w - L - R);
    const y = (v) => T + (s.hi - v) / (s.hi - s.lo) * (h - T - B);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" });
    const defs = el("defs", {}), clip = el("clipPath", { id: "plot" });
    clip.append(el("rect", { x: L, y: 0, width: w - L - R, height: h }));
    defs.append(clip);
    svg.append(defs);

    for (const t of s.ticks) {
      svg.append(el("line", { class: "grid", x1: L, x2: w - R, y1: y(t), y2: y(t) }),
        el("text", { x: 0, y: y(t) + 5 }, key === "wet" ? (t ? "Wet" : "Dry") : String(t)));
    }
    const marks = w > 600 ? 4 : 2;
    for (let i = 0; i <= marks; i++) {
      const t = from + (to - from) * i / marks;
      svg.append(el("text", { x: x(t), y: h - 6, "text-anchor": i === 0 ? "start" : i === marks ? "end" : "middle" }, i === marks ? "Now" : when(t, to - from > 1e8)));
    }
    const plot = el("g", { "clip-path": "url(#plot)" });
    for (const run of runs) {
      const p = run.map((q) => ({ x: x(q.ts), y: y(q.v) }));
      if (p.length === 1) { plot.append(el("circle", { class: "point", cx: p[0].x, cy: p[0].y, r: 4 })); continue; }
      if (key === "wet") {   // wet time is filled in, down to the "dry" line
        for (let i = 0, j; i < run.length - 1; i = j) {
          for (j = i + 1; j < run.length - 1 && run[j].v === run[i].v;) j++;
          if (run[i].v) plot.append(el("rect", { class: "wetTime", x: p[i].x, y: p[i].y, width: p[j].x - p[i].x, height: y(0) - p[i].y }));
        }
      }
      plot.append(el("path", { class: "series", d: key === "wet" ? steps(p) : curve(p) }));
    }
    svg.append(plot);
    const end = points[points.length - 1];   // the newest reading stands out
    svg.append(el("circle", { class: "point", cx: x(end.ts), cy: y(end.v), r: 5 }));

    const cross = el("line", { class: "cross", y1: T, y2: h - B, visibility: "hidden" });
    const dot = el("circle", { class: "point", r: 6, visibility: "hidden" });
    svg.append(cross, dot);
    tip.hidden = true;
    box.replaceChildren(svg, tip);
    geo = { x, y, key, cross, dot, w, long: to - from > 8e7 };
    box.setAttribute("aria-valuemin", 0);
    box.setAttribute("aria-valuemax", points.length - 1);
    describe(points.length - 1);
    return points;
  }

  function show(i) {
    if (!geo || !points[i]) return;
    at = i;
    describe(i);
    const p = points[i], px = geo.x(p.ts);
    geo.cross.setAttribute("x1", px);
    geo.cross.setAttribute("x2", px);
    geo.dot.setAttribute("cx", px);
    geo.dot.setAttribute("cy", geo.y(p.v));
    for (const m of [geo.cross, geo.dot]) m.setAttribute("visibility", "visible");
    const strong = document.createElement("strong");
    strong.textContent = valueText(geo.key, p.v);
    tip.replaceChildren(strong, when(p.ts, geo.long));
    tip.hidden = false;
    tip.style.left = `${px > geo.w / 2 ? px - tip.offsetWidth - 14 : px + 14}px`;
    tip.style.top = `${Math.max(0, geo.y(p.v) - 58)}px`;
  }

  function hide() {
    at = -1;
    tip.hidden = true;
    if (geo) for (const m of [geo.cross, geo.dot]) m.setAttribute("visibility", "hidden");
  }

  function showNearest(e) {
    if (!geo) return;
    const px = e.clientX - box.getBoundingClientRect().left;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(geo.x(p.ts) - px) < Math.abs(geo.x(points[best].ts) - px)) best = i; });
    show(best);
  }

  box.addEventListener("pointermove", showNearest);
  box.addEventListener("pointerdown", showNearest);
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });   // after a tap the value stays, until a tap elsewhere
  box.addEventListener("pointercancel", hide);
  document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target)) hide(); });
  box.addEventListener("blur", hide);
  box.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step || !points.length) return;
    e.preventDefault();
    show(at < 0 ? points.length - 1 : Math.min(points.length - 1, Math.max(0, at + step)));
  });
  return { draw, isReading: () => at >= 0 };
}
