// 実行: node simulate-inflate.js
// 羽を左右へ引いて胴をふくらませる動きを計算し、inflate-data.js に書き出す。
//
// 頂点の位置を、次のずれの2乗和が小さくなるように求める(レーベンバーグ・マーカート法)。
//   伸び: 辺の長さを保つ(強い)      曲げ: 折り線以外は平らに近づく(弱い)
//   折り: 閉じた折り線は閉じたまま(弱い)  接触: 重なった紙の前後が入れ替わらない
// 羽の付け根を少しずつ手前へ引き、1コマごとに前のコマの形から解き直す。
const fs = require("fs");
const vm = require("vm");

const load = (name) => fs.readFileSync(`${__dirname}/${name}`, "utf8");
const { mesh, neckSheets, WING_Y, WING_OPEN, REVERSE_V, P, NECK_LINE, HEAD_LINE, lineDistance, area2 } = vm.runInThisContext(
  `${["fold.js", "petal.js", "reverse.js", "inflate-mesh.js"].map(load).join("\n")}
  ({ mesh: buildInflateMesh(), neckSheets, WING_Y, WING_OPEN, REVERSE_V, P, NECK_LINE, HEAD_LINE, lineDistance, area2 })`);

const options = {
  open: 0, // 羽の始まりの角度(度)。0 なら inflate-mesh.js の WING_OPEN
  frames: 20, iterations: 50, out: "inflate-data.js",
  pull: 0.085, // 羽の付け根を引く距離。0.085 を超えると紙が急に動き、伸びとすり抜けが増える
  level: 0.02, lift: 0.02, // 羽先を引く強さと、付け根からの高さ
  stretch: 2.5, bend: 0.002, // 伸びにくさ、曲がりにくさ
  wing: 15, stem: 30, // 羽と、首・尾の曲がりにくさ(1枚の紙の何倍か)
  crease: 0.002, neck: 0.005, hinge: 0.0005, close: 0.05, // 折り目を保つ強さ(全体、首と尾、羽の付け根、首の前後)
  bundle: 3, // 首と尾の重なった紙を1つの束に保つ強さ。中割り折りの折り目では、紙が離れられない
  contact: 2, margin: 0.0015, // すり抜けを防ぐ強さと余裕
};
for (const arg of process.argv.slice(2)) {
  const [key, value] = arg.split("=");
  options[key] = key === "out" ? value : Number(value);
}

const { vertices, triangles } = mesh;
const count = vertices.length;
const isWing = vertices.map(() => false);
for (const t of triangles) if (t.wing) t.ids.forEach((i) => { if (vertices[i].flat[1] > WING_Y + 1e-6) isWing[i] = true; });

// 羽を倒し終えたところから始める
const open = options.open ? (options.open * Math.PI) / 180 : WING_OPEN;
const x = new Float64Array(count * 3);
vertices.forEach(({ flat }, i) => {
  x.set(isWing[i] ? [flat[0], WING_Y + (flat[1] - WING_Y) * Math.cos(open), (flat[1] - WING_Y) * Math.sin(open)] : [flat[0], flat[1], 0], i * 3);
});
const start = x.slice();
const distance = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
const paperDistance = (a, b) =>
  Math.hypot(vertices[a].paper[0] - vertices[b].paper[0], vertices[a].paper[1] - vertices[b].paper[1]);

// ---- 条件の一覧 ----

const edges = new Map();
triangles.forEach((t, n) => t.ids.forEach((a, k) => {
  const b = t.ids[(k + 1) % 3];
  const key = a < b ? `${a},${b}` : `${b},${a}`;
  if (!edges.has(key)) edges.set(key, { ends: [a, b], sides: [] });
  edges.get(key).sides.push({ triangle: n, apex: t.ids[(k + 2) % 3] });
}));
const flatSign = (t) => Math.sign(area2(t.ids.map((i) => vertices[i].flat)));

const sheets = neckSheets(vertices, triangles);
const springs = [];
const bends = [];
for (const { ends: [a, b], sides } of edges.values()) {
  springs.push({ a, b, length: paperDistance(a, b), weight: options.stretch / Math.sqrt(paperDistance(a, b)) });
  if (sides.length < 2) continue;
  const [s, t] = sides;
  const [p, q] = [s.apex, t.apex];
  if (flatSign(triangles[s.triangle]) !== flatSign(triangles[t.triangle])) {
    // 胴の上の稜線(O から広がる折り線)は、ふくらむときに自由に開く
    const ridge = [a, b].every((i) => Math.abs(Math.abs(vertices[i].paper[0]) - Math.abs(vertices[i].paper[1])) < 1e-6
      && Math.abs(vertices[i].paper[0]) < P + 1e-6);
    const weight = triangles[s.triangle].neck ? options.neck : options.crease;
    if (!ridge) springs.push({ a: p, b: q, length: distance(start, p, q), weight });
    continue;
  }
  const wingFold = triangles[s.triangle].wing !== triangles[t.triangle].wing;
  if (wingFold) {
    springs.push({ a: p, b: q, length: distance(start, p, q), weight: options.hinge });
    continue;
  }
  // 平らなら 0 になる、4頂点の重み付き和(大きさは曲がる角度にほぼ等しい)
  const [A, B, C, D] = [a, b, p, q].map((i) => vertices[i].paper);
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const height = (r) => Math.abs((B[0] - A[0]) * (r[1] - A[1]) - (B[1] - A[1]) * (r[0] - A[0])) / len;
  const along = (r) => ((B[0] - A[0]) * (r[0] - A[0]) + (B[1] - A[1]) * (r[1] - A[1])) / len / len;
  const [hc, hd] = [height(C), height(D)];
  const [uc, ud] = [along(C), along(D)];
  bends.push({
    ids: [p, q, a, b],
    coefficients: [1 / hc, 1 / hd, -(1 - uc) / hc - (1 - ud) / hd, -uc / hc - ud / hd],
    // 羽と首と尾は何枚も重なっているので曲がりにくい
    weight: options.bend * (triangles[s.triangle].wing ? options.wing : 1)
      * (triangles[s.triangle].neck && triangles[t.triangle].neck ? options.stem : 1) * Math.sqrt(len / (hc + hd)),
  });
}

// 重なり順: 頂点が、離れた三角形の内側に重なっているとき、どちらが手前か
const plies = vertices.map(() => []);
triangles.forEach((t) => t.ids.forEach((i) => plies[i].push(t.ply)));
const barycentric = (p, [a, b, c]) => {
  const d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const v = ((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) / d;
  const w = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / d;
  return [1 - v - w, v, w];
};
const contacts = [];
vertices.forEach((v, i) => triangles.forEach((t) => {
  if (t.ids.includes(i) || t.wing !== isWing[i]) return;
  const above = plies[i].every((q) => q > t.ply);
  const below = plies[i].every((q) => q < t.ply);
  if (!above && !below) return;
  if (Math.min(...barycentric(v.flat, t.ids.map((k) => vertices[k].flat))) < -0.15) return;
  contacts.push({ i, ids: t.ids, sign: (above ? 1 : -1) * flatSign(t) });
}));

// 中割り折りの折り線は、z 方向に平行な1つの平面にのる
const planar = [];
for (const line of [NECK_LINE, HEAD_LINE]) {
  const on = vertices.map((_, i) => i).filter((i) => Math.abs(lineDistance(line, vertices[i].flat)) < 1e-6);
  on.sort((i, j) => vertices[j].flat[0] - vertices[i].flat[0]);
  const [v, e] = [on[0], on.at(-1)];
  for (const i of on.slice(1, -1)) planar.push({ i, v, e, length: Math.hypot(...vertices[e].flat.map((c, k) => c - vertices[v].flat[k])) });
}

const find = (px, py) => vertices.findIndex((v) => Math.hypot(v.paper[0] - px, v.paper[1] - py) < 1e-6);
const top = find(0, 0);
const hinge = find(0, -P);
const wingTip = find(0, -1);

const neckVertices = vertices.map((_, i) => i).filter((i) => triangles.every((t) => t.neck || !t.ids.includes(i)));

const fixed = new Uint8Array(count * 3);
vertices.forEach(({ paper }, i) => {
  if (Math.abs(paper[1]) < 1e-9) fixed[i * 3 + 2] = 1; // 背と首の中心線は、前後の境の面の上
  if (Math.abs(paper[0]) < 1e-9) fixed[i * 3] = 1; // 羽の中心線は、左右の境の面の上
});
fixed[top * 3 + 1] = 1;

// 頂点と三角形の前後関係。depth が負なら、頂点が三角形をすり抜けている
function touch(p, { i, ids: [a, b, c], sign }) {
  const at = (n) => [p[n * 3], p[n * 3 + 1], p[n * 3 + 2]];
  const [q, A, B, C] = [i, a, b, c].map(at);
  const u = B.map((v, k) => v - A[k]);
  const w = C.map((v, k) => v - A[k]);
  const r = q.map((v, k) => v - A[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const normal = n.map((v) => (v * sign) / Math.hypot(...n));
  const inner = (s, t) => s[0] * t[0] + s[1] * t[1] + s[2] * t[2];
  const [uu, uw, ww, ru, rw] = [inner(u, u), inner(u, w), inner(w, w), inner(r, u), inner(r, w)];
  const beta = (ww * ru - uw * rw) / (uu * ww - uw * uw);
  const gamma = (uu * rw - uw * ru) / (uu * ww - uw * uw);
  const weights = [1 - beta - gamma, beta, gamma];
  return { depth: inner(r, normal), inside: Math.min(...weights), normal, weights };
}

// ---- 解く ----

// 接触の効き具合。更新1回のあいだは固定して、解が振動しないようにする
const contactState = (p) => contacts.map((contact) => {
  const { inside } = touch(p, contact);
  return {
    // 三角形の縁で急に効き始めないよう、縁の近くではなめらかに弱める
    fade: Math.min(1, Math.max(0, (inside + 0.1) / 0.1)),
    // 三角形の内側では少し余裕を持たせる(縁は隣の紙とつながっていることがある)
    margin: options.margin * Math.min(1, Math.max(0, inside * 5)),
  };
});

function residuals(p, pull, state, emit) {
  for (const { a, b, length, weight } of springs) {
    const d = distance(p, a, b);
    const g = [0, 1, 2].map((k) => (weight * (p[a * 3 + k] - p[b * 3 + k])) / (d || 1e-12));
    emit(weight * (d - length), [[a, g], [b, g.map((v) => -v)]]);
  }
  for (const { ids, coefficients, weight } of bends) {
    for (let k = 0; k < 3; k++) {
      let r = 0;
      ids.forEach((i, n) => { r += coefficients[n] * p[i * 3 + k]; });
      emit(weight * r, ids.map((i, n) => [i, [0, 1, 2].map((c) => (c === k ? weight * coefficients[n] : 0))]));
    }
  }
  contacts.forEach((contact, n) => {
    const { fade, margin } = state[n];
    if (fade === 0) return;
    const { depth, normal, weights } = touch(p, contact);
    if (depth >= margin) return;
    const scaled = normal.map((v) => v * options.contact * fade);
    emit((depth - margin) * options.contact * fade, [
      [contact.i, scaled], ...contact.ids.map((n, k) => [n, scaled.map((v) => -v * weights[k])]),
    ]);
  });
  for (let i = 0; i < count; i++) {
    if (p[i * 3 + 2] < 0) emit(p[i * 3 + 2] * options.contact, [[i, [0, 0, options.contact]]]);
    if (p[i * 3] > 0) emit(p[i * 3] * options.contact, [[i, [options.contact, 0, 0]]]);
  }
  for (const { i, v, e, length } of planar) {
    const [dx, dy] = [p[i * 3] - p[v * 3], p[i * 3 + 1] - p[v * 3 + 1]];
    const [ex, ey] = [p[e * 3] - p[v * 3], p[e * 3 + 1] - p[v * 3 + 1]];
    const s = 2 / length;
    emit((dx * ey - dy * ex) * s, [
      [i, [ey * s, -ex * s, 0]], [e, [-dy * s, dx * s, 0]], [v, [(dy - ey) * s, (ex - dx) * s, 0]],
    ]);
  }
  emit(5 * (p[hinge * 3 + 2] - pull), [[hinge, [0, 0, 5]]]);
  // 羽先は、付け根より少し高い所へ引く
  emit(options.level * (p[wingTip * 3 + 1] - p[hinge * 3 + 1] - options.lift * (pull / options.pull)),
    [[wingTip, [0, options.level, 0]], [hinge, [0, -options.level, 0]]]);
  // 首と尾は、折り目のくせで閉じたままでいようとする
  sheets.forEach((sheet, i) => {
    if (!sheet || sheet.ids.includes(i)) return;
    for (let k = 0; k < 3; k++) {
      const unit = (v) => [0, 1, 2].map((a) => (a === k ? v * options.bundle : 0));
      const gap = p[i * 3 + k] - sheet.ids.reduce((s, n, m) => s + p[n * 3 + k] * sheet.weights[m], 0);
      emit(gap * options.bundle, [[i, unit(1)], ...sheet.ids.map((n, m) => [n, unit(-sheet.weights[m])])]);
    }
  });
  for (const i of neckVertices) emit(options.close * p[i * 3 + 2], [[i, [0, 0, options.close]]]);
}

const energy = (p, pull, state) => {
  let sum = 0;
  residuals(p, pull, state, (r) => { sum += r * r; });
  return sum;
};

const size = count * 3;
// 近くの頂点どうしが並ぶ順にすると、行列の左側に 0 が続き、計算を省ける
const order = vertices.map((_, i) => i).sort((i, j) => vertices[i].flat[1] - vertices[j].flat[1]);
const rank = [];
order.forEach((i, n) => { rank[i] = n; });
const first = new Int32Array(size);
const H = new Float64Array(size * size);
function solveStep(p, pull, state, damping) {
  H.fill(0);
  const g = new Float64Array(size);
  for (let i = 0; i < size; i++) first[i] = i;
  residuals(p, pull, state, (r, parts) => {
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
  for (let i = 0; i < size; i++) H[i * size + i] += damping;
  // コレスキー分解
  for (let i = 0; i < size; i++) {
    for (let j = first[i]; j <= i; j++) {
      let s = H[i * size + j];
      for (let k = Math.max(first[i], first[j]); k < j; k++) s -= H[i * size + k] * H[j * size + k];
      H[i * size + j] = i === j ? Math.sqrt(Math.max(s, 1e-14)) : s / H[j * size + j];
    }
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
  order.forEach((i, n) => { for (let a = 0; a < 3; a++) step[i * 3 + a] = g[n * 3 + a]; });
  return step;
}

function relax(p, pull) {
  let damping = 1e-3;
  let current = 0;
  let quiet = 0;
  for (let n = 0; n < options.iterations && quiet < 5; n++) {
    const state = contactState(p);
    current = energy(p, pull, state);
    let moved = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
      const step = solveStep(p, pull, state, damping);
      const next = p.map((v, i) => v + step[i]);
      if (energy(next, pull, state) < current) {
        p.set(next);
        moved = Math.max(...step.map(Math.abs));
        damping = Math.max(1e-6, damping / 3);
        break;
      }
      damping *= 5;
    }
    quiet = moved < 2e-5 ? quiet + 1 : 0;
  }
  return current;
}

function report(p) {
  const strains = [...edges.values()].map(({ ends: [a, b] }) => distance(p, a, b) / paperDistance(a, b) - 1);
  const depths = contacts.map((c) => touch(p, c)).filter((t) => t.inside > 0).map((t) => -t.depth);
  return {
    pierce: Math.max(0, ...depths, ...vertices.map((_, i) => Math.max(-p[i * 3 + 2], p[i * 3]))),
    worst: Math.max(...strains.map(Math.abs)),
    average: Math.sqrt(strains.reduce((s, v) => s + v * v, 0) / strains.length),
    at: [...edges.values()][strains.map(Math.abs).indexOf(Math.max(...strains.map(Math.abs)))].ends
      .map((i) => vertices[i].flat.map((v) => v.toFixed(2)).join(",")),
  };
}

const frames = [Array.from(x)];
const began = Date.now();
for (let f = 1; f <= options.frames; f++) {
  const pull = options.pull * (f / options.frames);
  const e = relax(x, pull);
  frames.push(Array.from(x));
  if (f % 4 === 0) {
    const r = report(x);
    const spot = (i) => [0, 1, 2].map((k) => x[i * 3 + k].toFixed(3)).join(" ");
    console.log(`${f} pull ${pull.toFixed(3)} E ${e.toExponential(2)} 伸び 最大${(r.worst * 100).toFixed(2)}% 平均${(r.average * 100).toFixed(2)}% 食い込み${r.pierce.toFixed(4)} 引き残し${(pull - x[hinge * 3 + 2]).toFixed(4)} ${r.at.join(" / ")}`,
      `| 付け根 ${spot(hinge)} | 羽先 ${spot(wingTip)} | V ${spot(find(-REVERSE_V, 0))}`);
  }
}
console.log(`${((Date.now() - began) / 1000).toFixed(1)}秒`);

const digits = (v) => Number(v.toFixed(5));
fs.writeFileSync(require("path").resolve(__dirname, options.out),
  `// simulate-inflate.js が書き出したデータ。各コマの頂点の位置 [x, y, z, x, y, z, ...]\nconst INFLATE_FRAMES = ${JSON.stringify(frames.map((f) => f.map(digits)))};\n`);
