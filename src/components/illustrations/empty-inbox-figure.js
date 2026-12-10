/**
 * In-tray: a rack of two letter trays, both bare, each with the dashed outline of a letter that
 * is not there. The pointer picks a tray; it slides out and the other pushes home, staggered
 * outwards from the one touched on the 700ms lift curve. At rest the lower tray stands a little
 * proud and the rim of the top tray is bright. The read-out counts the slot and what it holds:
 * none. The slider is the stagger, in ms.
 *
 * Made with the hairline-create skill. The pattern: discrete items. Tweens, a stagger by
 * distance, and a hit test on static zones (each tray's rest and fully-out positions), so a tray
 * sliding away cannot flip the choice. The only module that may import the engine or this file's
 * wrapper is HairlineFigure.tsx; it supplies the colours through the --hairline-* variables.
 */
import HL from "./hairline-kernel.js";

const {
  Cam,
  fit,
  hull,
  open,
  poly,
  proj,
  facing,
  ringAt,
  rrect,
  rings,
  run,
  prism,
  tdone,
  tset,
  tval,
  tween,
  disposer,
  mk,
  pointer,
  put,
  reflect,
  register,
  solid,
} = HL;

const W = 96,
  D = 64,
  WT = 2.4,
  WR = 7,
  WH = 10,
  TZ = 44,
  BZ = TZ + WH + 8;
const SLIDE = 26,
  REST = [9, 2],
  Z = [0, TZ];

/** A ring moved along y. */
const shift = (ring, dv) => ring.map((q) => ({ ...q, v: q.v + dv }));
/** A run of points ordered left to right on screen. */
const LR = (pts) =>
  pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse();

/** Tray at height z, slid off along y: its paths, back half first, then the opaque front, as [d, class]. */
function tray(P, front, outer, inner, letter, off, z) {
  const o = shift(outer, off),
    n = shift(inner, off),
    top = z + WH;
  const iF = LR(ringAt(P, run(n, front), top)),
    oT = LR(ringAt(P, run(o, front), top)),
    oB = LR(ringAt(P, run(o, front), z));
  // a finger pull cut into the front wall
  const hx = W / 2,
    pull = (ring) => ring.map((q) => P(q.u, D + off, q.v));
  return [
    [poly(hull(ringAt(P, o, z).concat(ringAt(P, o, top)))), "sil"],
    [poly(ringAt(P, n, top)), "nf"],
    [
      open(
        ringAt(
          P,
          run(n, (q) => !front(q)),
          z + 2.5,
        ),
      ),
      "nf lo",
    ],
    [poly(ringAt(P, shift(letter, off), z + 2.5)), "nf dash"],
    [poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), "fo"],
    [open(oT), "nf lo"],
    [open(iF), "nf"],
    [open([oT[0], ...oB, oT[oT.length - 1]]), "nf sil"],
    [poly(pull(rrect(hx - 10, z + 2.6, hx + 10, z + 7.4, 2.4, 5))), "nf"],
    [poly(pull(rrect(hx - 8.4, z + 3.8, hx + 8.4, z + 6.2, 1.2, 5))), "nf lo"],
  ];
}

function inside(pl, [x, y]) {
  let s = 0;
  for (let k = 0; k < pl.length; k++) {
    const a = pl[k],
      b = pl[(k + 1) % pl.length],
      c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c * s < 0) return false;
    if (c) s = c;
  }
  return true;
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let stag = value,
    act = -1;

  // Fitted with both trays fully out, so nothing leaves the frame in any pose.
  const C = Cam(45, 0.5, 1.8);
  fit(
    C,
    [
      [-4, -7, 0],
      [W + 4, -7, BZ],
      [W + 4, D + SLIDE, 0],
      [-4, D + SLIDE, TZ + WH],
    ],
    200,
    166,
  );
  const P = proj(C),
    front = facing(C);
  const outer = rrect(0, 0, W, D, WR, 6),
    inner = rrect(WT, WT, W - WT, D - WT, WR - WT, 6);
  const letter = rrect(15, 14, W - 15, D - 20, 3, 5),
    board = rrect(-4, -7, W + 4, -1, 2.5, 6);

  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, board, 0, 14);
  const [bo, bi] = rings(-4, -7, W + 4, -1, 2.5, 1.2);
  put(solid(g), prism(P, front, bo, bi, 0, BZ));

  const trays = Z.map((z, i) => {
    const grp = mk("g", {}, g),
      els = [];
    tray(P, front, outer, inner, letter, 0, z).forEach(([, cls]) =>
      els.push(mk("path", { class: cls }, grp)),
    );
    return { z, els, rim: els[1], o: tween(REST[i]), shown: NaN };
  });

  const draw = (t, off) => {
    if (off === t.shown) return;
    t.shown = off;
    tray(P, front, outer, inner, letter, off, t.z).forEach(([d], k) =>
      t.els[k].setAttribute("d", d),
    );
  };
  const lit = (a) =>
    trays.forEach((t, i) =>
      t.rim.classList.toggle("hi", a < 0 ? i === 1 : i === a),
    );
  lit(-1);

  const B = register(stage, (_dt, now) => {
    let moving = false;
    trays.forEach((t) => {
      draw(t, tval(t.o, now));
      if (!tdone(t.o, now)) moving = true;
    });
    return moving;
  });
  bag.add(B.unregister);
  trays.forEach((t) => draw(t, tval(t.o, performance.now())));

  // Hit zones: each tray's rest and fully-out positions, which never move. The pointer's side of
  // the midline between the trays picks the tray where the two overlap.
  const zones = Z.map((z) =>
    hull(
      [0, SLIDE].flatMap((off) => {
        const o = shift(outer, off);
        return ringAt(P, o, z).concat(ringAt(P, o, z + WH));
      }),
    ),
  );
  const mid =
    (P(W / 2, D / 2, WH / 2)[1] + P(W / 2, D / 2, TZ + WH / 2)[1]) / 2;
  const hit = (p) =>
    zones.some((zn) => inside(zn, p)) ? (p[1] < mid ? 1 : 0) : -1;

  /** Pulls tray a out (-1 puts both back). The stagger spreads out from the tray touched, or the one let go. */
  function setActive(a) {
    if (a === act) return;
    const now = performance.now(),
      from = a >= 0 ? a : act;
    act = a;
    trays.forEach((t, i) =>
      tset(
        t.o,
        a < 0 ? REST[i] : i === a ? SLIDE : 0,
        now,
        Math.abs(i - from) * stag,
      ),
    );
    lit(a);
    read.textContent = a < 0 ? "rest" : `slot ${2 - a} · 0`;
    B.wake();
  }

  bag.add(
    pointer(stage, {
      move: (p) => setActive(hit(p)),
      leave: () => setActive(-1),
    }),
  );
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      stag = v;
    },
    destroy: bag.dispose,
  };
}

const figure = {
  name: "in-tray",
  means:
    "Two letter trays, both bare: the one under the pointer slides out, and it holds nothing.",
  rules: [1, 2, 5, 8],
  range: [0, 40, 90],
  tour: [[200, 100], [195, 185], null],
  mount,
};

export default figure;

/**
 * Draws the figure into `host` (an element carrying data-hairline) and returns its handle.
 * `still` gives it an unattached stage, so it draws its rest frame and attaches no pointer
 * listener and no animation loop (prefers-reduced-motion).
 */
export function start(host, { still = false } = {}) {
  HL.inject(host.ownerDocument);
  const svg = mk(
    "svg",
    { viewBox: "0 0 400 320", "aria-hidden": "true" },
    host,
  );
  const stage = still ? host.ownerDocument.createElement("div") : host;
  return mount(
    { stage, svg, read: { set textContent(_) {} } },
    figure.range[1],
  );
}
