// One turn of the dial is one cycle, from one sensor check to the next: the air pump's run in blue, and a mark for now.
import { el } from "./chart.js";

const C = 100, R = 82, TAU = 2 * Math.PI;
const spot = (part, r) => { const a = part * TAU - TAU / 4; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
const arc = (from, to) => {
  if (to - from < 0.001) return "";
  const [x1, y1] = spot(from, R), [x2, y2] = spot(Math.min(to, from + 0.999), R);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

export function createDial(box, large) {
  const svg = el("svg", { viewBox: large ? "-34 -10 268 220" : "8 8 184 184", "aria-hidden": "true" });
  const track = el("circle", { class: "track", cx: C, cy: C, r: R }), marks = el("g", { class: "marks" });
  const wish = el("path", { class: "wish" }), run = el("path", { class: "run" }), now = el("g", { class: "now" }), times = el("g", { class: "times" });
  now.append(el("circle", { class: "beat", r: 8 }), el("circle", { class: "knob", r: 8 }));
  svg.append(track, marks, wish, run, now, times);
  const middle = document.createElement("p"), big = document.createElement("strong"), small = document.createElement("span");
  middle.className = "middle";
  middle.append(big, " ", small);   // the space is for screen readers
  box.append(svg, middle);
  let drawnMarks = 0;

  // c: from cycleParts, or null when the plan isn't known. wishTo: where the run would end with a setting not in use yet.
  return function draw({ c, cycleMin, wishTo, running, text, clock }) {
    if (big.textContent !== text.big) big.textContent = text.big;
    if (small.textContent !== text.small) small.textContent = text.small;
    box.classList.toggle("words", !/\d/.test(text.big));   // a word is wider than a number, so it is set smaller
    box.classList.toggle("running", running);
    for (const part of [wish, run, now, times]) part.toggleAttribute("hidden", !c);
    if (drawnMarks !== cycleMin) {
      drawnMarks = cycleMin;
      const n = cycleMin / 5;   // one mark for every 5 minutes
      marks.replaceChildren(...Array.from({ length: n }, (_, i) => {
        const [x1, y1] = spot(i / n, R - 12), [x2, y2] = spot(i / n, R - (i % (n / Math.min(4, n)) ? 15 : 18));
        return el("line", { x1, y1, x2, y2 });
      }));
    }
    if (!c) return;
    run.setAttribute("d", arc(c.pumpFrom, c.pumpTo));
    wish.setAttribute("d", wishTo > c.pumpFrom ? arc(c.pumpFrom, wishTo) : "");
    const [x, y] = spot(c.at, R);
    now.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    if (!large) return;
    const label = [0, 0.25, 0.5, 0.75].map((p) => clock(c.from + p * (c.next - c.from)));
    if (times.dataset.shown === label.join()) return;
    times.dataset.shown = label.join();
    times.replaceChildren(...label.map((t, i) => {
      const [px, py] = spot(i / 4, R + 13);
      return el("text", { x: px, y: py + [0, 4, 9, 4][i], "text-anchor": ["middle", "start", "middle", "end"][i] }, t);
    }));
  };
}
