// 実行: node simulate-butterfly.js
// 蝶の「頂点をふんわり持ち上げ、先を辺の向こうへ折って留め、羽を起こす」動きを計算し、butterfly-data.js に書き出す。
//
// simulate-inflate.js と同じく、伸び・曲げ・すり抜けのずれの2乗和が小さくなる形を、
// 前のコマの形から少しずつ解いていく(レーベンバーグ・マーカート法)。
const fs = require("fs");
const vm = require("vm");

const load = (name) => fs.readFileSync(`${__dirname}/${name}`, "utf8");
const { mesh, n: ROWS, HEAD_ROW, ROLL_ROWS } = vm.runInThisContext(
  `${load("butterfly-mesh.js")}\n({ mesh: buildButterflyMesh(), n: BUTTERFLY_ROWS, HEAD_ROW, ROLL_ROWS })`);

const options = {
  lift: 24, tip: 12, wings: 14, iterations: 25, out: "butterfly-data.js",
  stretch: 3, bend: 0.005, // 伸びにくさ、曲がりにくさ
  crease: 0.002, // 折り目を閉じておく強さ
  contact: 3, margin: 0.006, // すり抜けを防ぐ強さと、紙どうしの間隔
  lean: 191, // 頭を折る前に、持ち上げた紙を上のふちへ寄せる角度(度)
  tipAngle: 132, // 頭を折る角度(度)
  hold: 0.3, hindX: 0.03, hindY: 0.03, // 後ろ羽の先を押さえる強さと位置
  press: 0.06, from: 15, // 羽を起こすときに寄せる強さと、寄せる範囲
  release: 0.3, // 羽を起こし始めるとき、前の紙を元の形に引き止める強さ
  open: 30, // 羽を起こす角度(度)
};
for (const arg of process.argv.slice(2)) {
  const [key, value] = arg.split("=");
  options[key] = key === "out" ? value : Number(value);
}

const { vertices, triangles, at } = mesh;
const count = vertices.length;
const x = new Float64Array(count * 3);
// 重なり順: 前の紙、後ろの紙、折り返した先。わずかに離して置き、つながっている所へ向けて間隔をせばめる
const taper = (steps) => options.margin * Math.min(1, Math.max(0, steps) / 4);
vertices.forEach((v, i) => x.set([...v.flat, v.side < 0 ? -taper(v.i) - taper(v.i + v.j - ROWS) : 0], i * 3));

const lerp = (a, b, t) => a + (b - a) * t;
const distance = (p, a, b) =>
  Math.sqrt((p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2);
const paperDistance = (a, b) => {
  const [p, q] = [vertices[a].paper, vertices[b].paper];
  return Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);
};

const edges = new Map();
triangles.forEach((t, m) => t.ids.forEach((a, k) => {
  const b = t.ids[(k + 1) % 3];
  const key = a < b ? `${a},${b}` : `${b},${a}`;
  if (!edges.has(key)) edges.set(key, { ends: [a, b], sides: [] });
  edges.get(key).sides.push({ triangle: m, apex: t.ids[(k + 2) % 3] });
}));
const springs = [];
const bends = [];
for (const { ends: [a, b], sides } of edges.values()) {
  springs.push({ a, b, length: paperDistance(a, b), weight: options.stretch / Math.sqrt(paperDistance(a, b)) });
  if (sides.length < 2) continue;
  const [s, t] = sides;
  const [p, q] = [s.apex, t.apex];
  const [ts, tt] = [triangles[s.triangle], triangles[t.triangle]];
  if (ts.front !== tt.front || ts.flap !== tt.flap) {
    springs.push({ a: p, b: q, length: distance(x, p, q), weight: options.crease });
    continue;
  }
  if (ts.head !== tt.head) continue; // 頭の折り線は、手で折る
  const [A, B, C, D] = [a, b, p, q].map((i) => vertices[i].paper);
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const height = (r) => Math.abs((B[0] - A[0]) * (r[1] - A[1]) - (B[1] - A[1]) * (r[0] - A[0])) / len;
  const along = (r) => ((B[0] - A[0]) * (r[0] - A[0]) + (B[1] - A[1]) * (r[1] - A[1])) / len / len;
  const [hc, hd, uc, ud] = [height(C), height(D), along(C), along(D)];
  bends.push({
    ids: [p, q, a, b],
    coefficients: [1 / hc, 1 / hd, -(1 - uc) / hc - (1 - ud) / hd, -uc / hc - ud / hd],
    weight: options.bend * Math.sqrt(len / (hc + hd)),
  });
}

// 動かさない成分。中心線は左右の境の面の上にある。pinned のあいだは、前の紙も決めた形のまま
const fixed = new Uint8Array(count * 3);
function setFixed(pinned) {
  vertices.forEach((v, i) => fixed.set([!v.side || (pinned && v.side > 0), pinned && v.side >= 0, pinned && v.side >= 0], i * 3));
}

// ---- すり抜け ----

// すり抜けを調べる点。頂点のほか、頭と上のふちが引っかかる所では辺の途中も見る。[頂点, 頂点, 割合]
const probes = vertices.map((_, i) => [i, i, 0]);
for (const { ends: [a, b] } of edges.values()) {
  const head = [a, b].every((i) => vertices[i].j <= HEAD_ROW + 1);
  const rim = [a, b].every((i) => vertices[i].j >= ROWS - 1 && vertices[i].i <= HEAD_ROW + 1);
  if (head || rim) for (const s of [0.25, 0.5, 0.75]) probes.push([a, b, s]);
}
const probeAt = (p, [a, b, s], k) => p[a * 3 + k] * (1 - s) + p[b * 3 + k] * s;

// 点と三角形の位置関係。depth は三角形の面からの符号つき距離
function touch(p, probe, [a, b, c]) {
  const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]];
  const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az];
  const [wx, wy, wz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az];
  const [rx, ry, rz] = [probeAt(p, probe, 0) - ax, probeAt(p, probe, 1) - ay, probeAt(p, probe, 2) - az];
  const [nx, ny, nz] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
  const nn = nx * nx + ny * ny + nz * nz || 1e-20;
  const gamma = ((uy * rz - uz * ry) * nx + (uz * rx - ux * rz) * ny + (ux * ry - uy * rx) * nz) / nn;
  const beta = ((ry * wz - rz * wy) * nx + (rz * wx - rx * wz) * ny + (rx * wy - ry * wx) * nz) / nn;
  const l = Math.sqrt(nn);
  const weights = [1 - beta - gamma, beta, gamma];
  return { depth: (rx * nx + ry * ny + rz * nz) / l, inside: Math.min(...weights), normal: [nx / l, ny / l, nz / l], weights };
}

// 近くにある頂点と三角形の組。どちら側にいたかを覚えておき、反対側へ抜けないようにする
const sideOf = new Map();
const NEAR = 0.12;
function updateContacts(p) {
  const list = [];
  const spots = new Float64Array(probes.length * 3);
  probes.forEach((probe, n) => { for (let k = 0; k < 3; k++) spots[n * 3 + k] = probeAt(p, probe, k); });
  const [lo, hi] = [[0, 0, 0], [0, 0, 0]];
  triangles.forEach(({ ids }, m) => {
    const [a, b, c] = ids;
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(p[a * 3 + k], p[b * 3 + k], p[c * 3 + k]) - NEAR;
      hi[k] = Math.max(p[a * 3 + k], p[b * 3 + k], p[c * 3 + k]) + NEAR;
    }
    for (let n = 0; n < probes.length; n++) {
      const key = m * probes.length + n;
      const [px, py, pz] = [spots[n * 3], spots[n * 3 + 1], spots[n * 3 + 2]];
      const far = px < lo[0] || px > hi[0] || py < lo[1] || py > hi[1] || pz < lo[2] || pz > hi[2];
      const [i, j] = probes[n];
      if (far || i === a || i === b || i === c || j === a || j === b || j === c) { sideOf.delete(key); continue; }
      const { depth, inside } = touch(p, probes[n], ids);
      if (inside < -0.25) { sideOf.delete(key); continue; }
      const close = Math.min(...ids.map((k) => Math.min(paperDistance(k, i), paperDistance(k, j))));
      // 紙がつながっている隣どうしは調べない
      if (close < 1.5 / ROWS && !sideOf.has(key) && Math.abs(depth) < 1e-4) continue;
      if (!sideOf.has(key)) sideOf.set(key, Math.sign(depth) || 1);
      list.push({ probe: probes[n], ids, sign: sideOf.get(key), close });
    }
  });
  return list;
}

const contactState = (p, list) => list.flatMap((c) => {
  const { inside, depth } = touch(p, c.probe, c.ids);
  const fade = Math.min(1, Math.max(0, (inside + 0.1) / 0.1));
  // 紙がつながっている近くでは、間隔をせばめる
  const margin = options.margin * Math.min(1, Math.max(0, inside * 5)) * Math.min(1, Math.max(0, c.close * ROWS - 1) / 2);
  return fade && depth * c.sign < 0.03 ? [{ ...c, fade, margin }] : [];
});

// ---- 解く ----

function residuals(p, targets, state, emit) {
  for (const { a, b, length, weight } of springs) {
    const d = distance(p, a, b);
    const g = [0, 1, 2].map((k) => (weight * (p[a * 3 + k] - p[b * 3 + k])) / (d || 1e-12));
    emit(weight * (d - length), [[a, g], [b, g.map((v) => -v)]]);
  }
  for (const { ids, coefficients, weight } of bends) for (let k = 0; k < 3; k++) {
    let r = 0;
    ids.forEach((i, m) => { r += coefficients[m] * p[i * 3 + k]; });
    emit(weight * r, ids.map((i, m) => [i, [0, 1, 2].map((c) => (c === k ? weight * coefficients[m] : 0))]));
  }
  for (const { probe, ids, sign, fade, margin } of state) {
    const { depth, normal, weights } = touch(p, probe, ids);
    if (depth * sign >= margin) continue;
    const scaled = normal.map((v) => v * sign * options.contact * fade);
    emit((depth * sign - margin) * options.contact * fade,
      [[probe[0], scaled.map((v) => v * (1 - probe[2]))], [probe[1], scaled.map((v) => v * probe[2])], ...ids.map((m, k) => [m, scaled.map((v) => -v * weights[k])])]);
  }
  for (let i = 0; i < count; i++) if (p[i * 3] < 0) emit(p[i * 3] * options.contact, [[i, [options.contact, 0, 0]]]);
  // targets: { i, from, axis, value, weight }  頂点 i(from があればそこからの差)の、axis 方向の位置
  for (const { i, from, axis, value, weight } of targets) {
    const row = axis.map((v) => v * weight);
    const position = axis.reduce((s, v, k) => s + v * (p[i * 3 + k] - (from === undefined ? 0 : p[from * 3 + k])), 0);
    emit(weight * (position - value), [[i, row], ...(from === undefined ? [] : [[from, row.map((v) => -v)]])]);
  }
}
const energy = (p, targets, state) => {
  let sum = 0;
  residuals(p, targets, state, (r) => { sum += r * r; });
  return sum;
};

const size = count * 3;
// 折り返しで重なる所どうしが並ぶ順にすると、行列の左側に 0 が続き、計算を省ける
const order = vertices.map((_, i) => i).sort((i, j) =>
  Math.abs(vertices[i].j / ROWS - 0.56) - Math.abs(vertices[j].j / ROWS - 0.56)).reverse();
const rank = [];
order.forEach((i, m) => { rank[i] = m; });
const first = new Int32Array(size);
const H = new Float64Array(size * size);
function solveStep(p, targets, state, damping) {
  H.fill(0);
  const g = new Float64Array(size);
  for (let i = 0; i < size; i++) first[i] = i;
  residuals(p, targets, state, (r, parts) => {
    for (const [i, gi] of parts) for (let a = 0; a < 3; a++) {
      if (!gi[a] || fixed[i * 3 + a]) continue;
      const row = rank[i] * 3 + a;
      g[row] -= gi[a] * r;
      for (const [j, gj] of parts) for (let b = 0; b < 3; b++) {
        const column = rank[j] * 3 + b;
        if (column > row || !gj[b] || fixed[j * 3 + b]) continue;
        H[row * size + column] += gi[a] * gj[b];
        if (column < first[row]) first[row] = column;
      }
    }
  });
  for (let i = 0; i < size; i++) H[i * size + i] += damping; // 動かさない成分の行は対角だけになる
  for (let i = 0; i < size; i++) for (let j = first[i]; j <= i; j++) {
    let s = H[i * size + j];
    for (let k = Math.max(first[i], first[j]); k < j; k++) s -= H[i * size + k] * H[j * size + k];
    H[i * size + j] = i === j ? Math.sqrt(Math.max(s, 1e-14)) : s / H[j * size + j];
  }
  for (let i = 0; i < size; i++) {
    for (let k = first[i]; k < i; k++) g[i] -= H[i * size + k] * g[k];
    g[i] /= H[i * size + i];
  }
  for (let i = size - 1; i >= 0; i--) {
    g[i] /= H[i * size + i];
    for (let k = first[i]; k < i; k++) g[k] -= H[i * size + k] * g[i];
  }
  const step = new Float64Array(size);
  order.forEach((i, m) => { for (let a = 0; a < 3; a++) step[i * 3 + a] = g[m * 3 + a]; });
  return step;
}

function relax(p, targets) {
  let damping = 1e-3;
  let quiet = 0;
  let current = 0;
  for (let m = 0; m < options.iterations && quiet < 3; m++) {
    const state = contactState(p, updateContacts(p));
    current = energy(p, targets, state);
    let moved = 0;
    for (let attempt = 0; attempt < 7; attempt++) {
      const step = solveStep(p, targets, state, damping);
      // 1回に大きく動かすと、紙をまたいでしまう
      const scale = Math.min(1, 0.03 / Math.max(...step.map(Math.abs)));
      const next = p.map((v, i) => v + step[i] * scale);
      if (energy(next, targets, state) < current) {
        p.set(next);
        moved = Math.max(...step.map(Math.abs));
        damping = Math.max(1e-6, damping / 3);
        break;
      }
      damping *= 5;
    }
    quiet = moved < 1e-4 ? quiet + 1 : 0;
  }
  return current;
}

function report(p) {
  const list = [...edges.values()].map(({ ends: [a, b] }) => ({ s: distance(p, a, b) / paperDistance(a, b) - 1, a, b }));
  const worst = list.reduce((w, e) => (Math.abs(e.s) > Math.abs(w.s) ? e : w));
  const deep = updateContacts(p).map((c) => ({ ...touch(p, c.probe, c.ids), c })).filter((t) => t.inside > 0)
    .reduce((w, t) => Math.max(w, -t.depth * t.c.sign), 0);
  const name = (i) => `${vertices[i].i * (vertices[i].side || 1)},${vertices[i].j}`;
  return `伸び 最大${(worst.s * 100).toFixed(2)}%(${name(worst.a)}-${name(worst.b)}) 平均${(100 * Math.sqrt(list.reduce((s, e) => s + e.s * e.s, 0) / list.length)).toFixed(2)}% 食い込み${deep.toFixed(4)}`;
}

// ---- 動かし方 ----

const [O, Q, HEAD, FORE, HIND] = [at(1, 0, 0), at(1, 0, ROWS), at(1, 0, HEAD_ROW), at(1, ROWS, ROWS), at(-1, ROWS, ROWS)];
const [X, Y, Z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const smooth = (t) => t * t * (3 - 2 * t);
const degrees = (v) => (v * Math.PI) / 180;

// 前の紙は、横にまっすぐな筒の形に丸める(伸び縮みしない)。roll は丸める角度、tip は頭を向こうへ折る角度
function rolled(roll, tip) {
  const rows = [];
  let [y, z, angle] = [1, 0, 0]; // angle: 0 = 下向き、90度 = 手前向き、180度 = 上向き
  for (let j = ROWS; j >= 0; j--) {
    rows[j] = [y, z];
    if (ROLL_ROWS.includes(j)) angle += roll / ROLL_ROWS.length;
    // 上のふちの厚みをまたぐので、2か所に分けて折る
    if (j === HEAD_ROW || j === HEAD_ROW - 1) angle += tip / 2;
    y -= Math.cos(angle) / ROWS;
    z += Math.sin(angle) / ROWS;
  }
  return rows;
}
const pinFront = (roll, tip) => (p) => {
  const rows = rolled(roll, tip);
  vertices.forEach((v, i) => { if (v.side >= 0) p.set([v.i / ROWS, ...rows[v.j]], i * 3); });
};
// 後ろ羽の先は、指で軽く押さえておく
const holdHind = (weight, t = 1) => [[X, options.hindX], [Y, options.hindY], [Z, -0.03]].map(([axis, value]) => ({
  i: HIND, axis, value: lerp(axis === Z ? -2 * options.margin : 0, value, smooth(t)), weight,
}));
const [ROLL_END, ROLL_LOCK, TIP_END] = [degrees(180), degrees(options.lean), degrees(options.tipAngle)];
const phases = [
  { name: "lift", frames: options.lift, pin: (t) => pinFront(ROLL_END * smooth(t), 0), targets: (t) => holdHind(options.hold, t) },
  { name: "tip", frames: options.tip, pin: (t) => pinFront(lerp(ROLL_END, ROLL_LOCK, smooth(Math.min(1, t * 2))), TIP_END * smooth(t)),
    targets: () => holdHind(options.hold) },
  { name: "wings", frames: options.wings, targets: (t) => {
    const angle = degrees(options.open) * smooth(t);
    const tied = (i, j) => [0, 1, 2].map((k) => ({ i, from: j, axis: [X, Y, Z][k], value: locked[i * 3 + k] - locked[j * 3 + k], weight: 1 }));
    return [{ i: Q, axis: Y, value: 1, weight: 1 }, { i: Q, axis: Z, value: 0, weight: 1 },
      // 左右の羽の上半分を、中心線で折った平らな面へ軽く寄せる
      ...wing.flatMap((i) => [{ i, axis: X, value: vertices[i].flat[0] * Math.cos(angle), weight: options.press },
        { i, axis: Z, value: -vertices[i].flat[0] * Math.sin(angle), weight: options.press }]),
      { i: FORE, axis: Y, value: 1, weight: options.press },
      // 固定していた前の紙を一度に放すと形がはじけるので、少しずつ放す
      ...front.flatMap((i) => [X, Y, Z].map((axis, k) => ({ i, axis, value: locked[i * 3 + k], weight: options.release * Math.max(0, 1 - 3 * t) ** 3 }))),
      ...tied(HEAD, Q), ...tied(O, HEAD), ...holdHind(options.hold * (1 - smooth(t)))];
  } },
];
let locked = null;
const front = vertices.map((_, i) => i).filter((i) => vertices[i].side >= 0);
const wing = vertices.map((_, i) => i).filter((i) => vertices[i].side > 0 && vertices[i].j >= options.from && vertices[i].i % 4 === 0);

const began = Date.now();
const result = {};
let previous = x.slice();
for (const { name, frames, targets, pin } of phases) {
  setFixed(Boolean(pin));
  locked = x.slice();
  result[name] = [Array.from(x)];
  for (let f = 1; f <= frames; f++) {
    if (pin) pin(f / frames)(x);
    const e = relax(x, targets(f / frames));
    const jump = Math.max(...x.map((v, i) => Math.abs(v - previous[i])));
    previous = x.slice();
    result[name].push(Array.from(x));
    if (f % 4 === 0 || f === frames) {
      const spot = (i) => [0, 1, 2].map((k) => x[i * 3 + k].toFixed(2)).join(" ");
      console.log(`${name} ${f}/${frames} E${e.toExponential(1)} ${report(x)} 動き${jump.toFixed(2)} | O ${spot(O)} | 前 ${spot(FORE)} | 後 ${spot(HIND)} ${((Date.now() - began) / 1000).toFixed(0)}秒`);
    }
  }
}

const digits = (v) => Number(v.toFixed(4));
fs.writeFileSync(require("path").resolve(__dirname, options.out),
  `// simulate-butterfly.js が書き出したデータ。動きごとに、各コマの頂点の位置 [x, y, z, x, y, z, ...]\nconst BUTTERFLY_FRAMES = ${JSON.stringify(result, (k, v) => (typeof v === "number" ? digits(v) : v))};\n`);
