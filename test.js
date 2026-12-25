// 実行: node test.js
// 折っている途中も含めて、紙が伸びない・破れない・すり抜けないことを確かめる。
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const load = (name) => fs.readFileSync(`${__dirname}/${name}`, "utf8");
const { model, steps, THICKNESS, area2, paperToFlat, buildModel } = vm.runInThisContext(
  `${load("fold.js")}\n${load("kabuto.js")}
${load("petal.js")}
${load("reverse.js")}
${load("inflate-mesh.js")}
${load("inflate-data.js")}
${load("inflate.js")}
${load("crane.js")}
${load("rabbit-finish.js")}
${load("rabbit.js")}
${load("butterfly-mesh.js")}
${load("butterfly-data.js")}
${load("butterfly-base.js")}
${load("butterfly.js")}
  ({ model: KABUTO, steps: buildModel(KABUTO), THICKNESS, area2, paperToFlat, buildModel })`);

const dist = (p, q) => Math.hypot(...p.map((v, i) => v - q[i]));
const paperArea = area2(model.paper);

steps.forEach((step, n) => {
  const area = step.faces.reduce((s, f) => s + area2(f.paper), 0);
  assert(Math.abs(area - paperArea) < 1e-6, `手順${n + 1}: 紙の面積が変わった`);
  const maxGap = (Math.max(...step.faces.map((f) => f.layer)) + 2) * 2 * THICKNESS;

  for (let i = 0; i <= 20; i++) {
    const pose = poseStepAt(step, i / 20);
    step.faces.forEach((f, a) => {
      f.paper.forEach((p, k) => {
        const next = (k + 1) % f.paper.length;
        assert(Math.abs(dist(p, f.paper[next]) - dist(pose[a][k], pose[a][next])) < 1e-6,
          `手順${n + 1}: 紙が伸びた`);
        // 同じ紙の点を共有する面どうしは、厚みの範囲内で同じ場所にある
        step.faces.forEach((g, b) => g.paper.forEach((q, m) => {
          if (dist(p, q) < 1e-6) {
            assert(dist(pose[a][k], pose[b][m]) <= maxGap, `手順${n + 1}: 紙が破れた`);
          }
        }));
      });
    });
  }
});

function poseStepAt(step, t) {
  return vm.runInThisContext("poseStep")(step, t);
}

// ねらった角が、ねらった場所に来ているか
const where = (n, p) => steps[n - 1].endFaces.map((f) => paperToFlat(f, p)).find(Boolean);
const near = (p, q) => assert(dist(p, q) < 1e-6, `${p} は ${q} のはず`);
near(where(1, [0, 1]), [0, -1]);
near(where(2, [-1, 0]), [0, -1]);
near(where(3, [1, 0]), [0, 0]);
near(where(5, [0, 1]), [0, -0.2]);
near(where(7, [0, -1]), [0, 0]);

// 上に紙が重なっている部分だけを折ろうとしたら、エラーになる
assert.throws(() => buildModel({
  ...model,
  steps: [model.steps[0], {
    id: "backLayerForward",
    folds: [{ line: [[-0.5, -0.5], [0.5, -0.5]], grab: [0, -1] }],
  }],
}), /折れません/);

console.log(`OK: ${steps.length}手順, 最終の面の数 ${steps.at(-1).endFaces.length}`);

// ---- 花弁折り ----
const petal = vm.runInThisContext("({ pose: petalPose, faces: PETAL_FACES, flat: petalFlat, clipFace })");
const sub = (p, q) => p.map((v, i) => v - q[i]);
const dot3 = (p, q) => p.reduce((s, v, i) => s + v * q[i], 0);
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const petalPaper = petal.flat(0, "start").map((f) => f.paper);
assert(Math.abs(petalPaper.reduce((s, p) => s + area2(p), 0) - 2) < 1e-9, "花弁折り: 紙に抜けか重複がある");

// 線分 pq が、凸多角形の内側を突き抜けているか(触れているだけなら false)
function pierces(p, q, poly) {
  let normal = cross(sub(poly[1], poly[0]), sub(poly[2], poly[0]));
  normal = normal.map((v) => v / Math.hypot(...normal));
  const dp = dot3(normal, sub(p, poly[0]));
  const dq = dot3(normal, sub(q, poly[0]));
  if (!(dp * dq < 0 && Math.min(Math.abs(dp), Math.abs(dq)) > 1e-7)) return false;
  const hit = p.map((v, i) => v + ((q[i] - v) * dp) / (dp - dq));
  return poly.every((a, i) => {
    const edge = sub(poly[(i + 1) % poly.length], a);
    return dot3(cross(edge, sub(hit, a)), normal) / Math.hypot(...edge) > 1e-6;
  });
}
assert(pierces([0.2, 0.2, -1], [0.2, 0.2, 1], [[0, 0, 0], [1, 0, 0], [0, 1, 0]]));

for (let i = 0; i <= 500; i++) {
  const t = i / 500;
  const pose = petal.pose(t, 0);
  petal.faces.forEach((f, a) => {
    for (let j = 0; j < f.names.length; j++) for (let k = 0; k < j; k++) {
      const error = dist(pose[a][j], pose[a][k]) - dist(petalPaper[a][j], petalPaper[a][k]);
      assert(Math.abs(error) < 1e-6, `花弁折り t=${t}: ${f.names} が ${error} 伸びた`);
    }
    pose.forEach((poly, b) => {
      if (a === b) return;
      pose[a].forEach((p, k) => assert(!pierces(p, pose[a][(k + 1) % pose[a].length], poly),
        `花弁折り t=${t}: ${f.names} が ${petal.faces[b].names} を突き抜けた`));
    });
  });
}

// 折り始めと折り終わりの直前で、面の前後関係が、決めた重なり順と合っているか
function checkOrder(t, flatT, layer) {
  const flat = petal.flat(flatT, layer);
  const pose = petal.pose(t, 0);
  const heightAt = (poly, [x, y]) => {
    const n = cross(sub(poly[1], poly[0]), sub(poly[2], poly[0]));
    return poly[0][2] - (n[0] * (x - poly[0][0]) + n[1] * (y - poly[0][1])) / n[2];
  };
  let checked = 0;
  flat.forEach((f, a) => flat.forEach((g, b) => {
    if (f.layer <= g.layer) return;
    let common = f;
    const sign = Math.sign(area2(g.flat));
    g.flat.forEach((p, i) => {
      common = common && petal.clipFace(common, [p, g.flat[(i + 1) % g.flat.length]], sign);
    });
    if (!common) return;
    const center = [0, 1].map((k) => common.flat.reduce((s, p) => s + p[k], 0) / common.flat.length);
    checked++;
    assert(heightAt(pose[a], center) >= heightAt(pose[b], center) - 1e-9,
      `花弁折り t=${t}: ${petal.faces[a].names} が ${petal.faces[b].names} より奥にある`);
  }));
  assert(checked > 0);
}
checkOrder(0.002, 0, "start");
checkOrder(0.998, 1, "end");
near(petal.flat(1, "end")[8].flat[petal.faces[8].names.indexOf("B")], [0, Math.SQRT2 - 1]);
console.log("OK: 花弁折り (501コマで伸び・突き抜けなし)");

// ---- 中割り折り ----
const reverse = vm.runInThisContext(
  "({ parts: REVERSE_PARTS, pose: reversePose, curve: reverseCurve, isTip, V: REVERSE_V, PLY })");
const reverseArea = reverse.parts.reduce((s, f) => s + area2(f.paper), 0);
assert(Math.abs(reverseArea - 2) < 1e-6, `中割り折り: 紙の面積が ${reverseArea}`);

// 同じ紙の点を共有する頂点の組(破れの確認用)
const shared = new Map();
reverse.parts.forEach((f, a) => f.paper.forEach((p, k) => {
  const key = p.map((v) => Math.round(v * 1e5)).join();
  shared.set(key, [...(shared.get(key) || []), [a, k]]);
}));

let stretch = 0;
for (let i = 0; i <= 100; i++) {
  const t = i / 100;
  const exact = reverse.pose(t, 0);
  const drawn = reverse.pose(t);
  reverse.parts.forEach((f, a) => {
    for (let j = 0; j < f.paper.length; j++) for (let k = 0; k < j; k++) {
      const length = dist(f.paper[j], f.paper[k]);
      assert(Math.abs(dist(exact[a][j], exact[a][k]) - length) < 1e-6, `中割り折り t=${t}: 紙が伸びた`);
      stretch = Math.max(stretch, Math.abs(dist(drawn[a][j], drawn[a][k]) - length));
    }
  });
  for (const [[a, j], ...others] of shared.values()) for (const [b, k] of others) {
    assert(dist(exact[a][j], exact[b][k]) < 1e-4, `中割り折り t=${t}: 紙が破れた`);
  }
}
assert(stretch < 0.02, `中割り折り: 厚みによるずれが大きい (${stretch})`);

// 紙はすべて V を頂点とする円すい面の上にあるので、球面上の曲線が交わらなければ、すり抜けない
const arcsCross = (a, b, c, d) => {
  const n = cross(a, b);
  const m = cross(c, d);
  const [s1, s2, s3, s4] = [dot3(n, c), dot3(n, d), dot3(m, a), dot3(m, b)];
  return s1 * s2 < -1e-18 && s3 * s4 < -1e-18 && s1 * s3 < 0 && dot3(a, c) > 0;
};
assert(arcsCross([1, 0, 0], [0, 1, 0], normalizeV([1, 1, -1]), normalizeV([1, 1, 1])));
function normalizeV(v) { return v.map((x) => x / Math.hypot(...v)); }
for (let i = 1; i < 1000; i++) {
  const curve = reverse.curve(i / 1000);
  curve.slice(1, -1).forEach((p) => assert(p[2] > -1e-9, `中割り折り t=${i / 1000}: 前後の紙がすり抜けた`));
  for (let j = 0; j < curve.length - 1; j++) for (let k = j + 2; k < curve.length - 1; k++) {
    assert(!arcsCross(curve[j], curve[j + 1], curve[k], curve[k + 1]),
      `中割り折り t=${i / 1000}: 先が胴をすり抜けた`);
  }
}

// 動きに飛びがない / 先は折り終わりに前後の紙のあいだにある
for (let i = 1; i <= 1000; i++) {
  const [p, q] = [reverse.curve((i - 1) / 1000), reverse.curve(i / 1000)];
  p.forEach((v, k) => assert(dist(v, q[k]) < 0.03, `中割り折り t=${i / 1000}: 動きが飛んだ`));
}
const closed = reverse.pose(1);
// 点 p の真上・真下で、面 poly の高さ(重ならなければ null)
function heightOver(poly, [x, y]) {
  const n = poly.reduce((sum, p, i) => i < 2 ? sum : sum.map((v, k) =>
    v + cross(sub(poly[i - 1], poly[0]), sub(p, poly[0]))[k]), [0, 0, 0]);
  if (Math.abs(n[2]) < 1e-9) return null;
  const inside = poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) * Math.sign(n[2]) > 1e-6;
  });
  return inside ? poly[0][2] - (n[0] * (x - poly[0][0]) + n[1] * (y - poly[0][1])) / n[2] : null;
}
let poke = 0; // 折り込んだ先が、同じ場所の胴の紙より外へ出ている量
let overlaps = 0;
const frontFaces = (tip) => closed.filter((_, i) => reverse.parts[i].front && reverse.isTip(reverse.parts[i]) === tip);
for (const poly of frontFaces(true)) {
  const center = [0, 1, 2].map((k) => poly.reduce((s, p) => s + p[k], 0) / poly.length);
  for (const p of [center, ...poly]) for (const body of frontFaces(false)) {
    const z = heightOver(body, p);
    if (z === null) continue;
    overlaps++;
    poke = Math.max(poke, p[2] - z);
  }
}
assert(overlaps > 100, "中割り折り: 先と胴の重なりを確かめる点が足りない");
assert(poke < reverse.PLY, `中割り折り: 先が前後の紙のあいだにない (${poke.toFixed(4)})`);

// 首や尾の背(紙の対角線 y = 0)と先端では、前後の紙がつながっている。描画する形で離れを測る
function spineGap(paper, pose, side) {
  const places = new Map();
  let gap = 0;
  paper.forEach((poly, a) => poly.forEach((p, k) => {
    if (Math.abs(p[1]) > 1e-6 || p[0] * side < 0.35) return; // 折り線の交点(0.36)から先端まで
    const key = Math.round(p[0] * 1e5);
    if (!places.has(key)) places.set(key, pose[a][k]);
    gap = Math.max(gap, dist(places.get(key), pose[a][k]));
  }));
  assert(places.size >= 2, "背を確かめる点が足りない");
  return gap;
}
const reversePaper = reverse.parts.map((f) => f.paper);
assert(spineGap(reversePaper, closed, 1) < 1e-3, "中割り折り: 首の背が離れている");
const tipEnd = reverse.parts.flatMap((f, i) => f.paper.map((p, k) => [p, closed[i][k]]))
  .find(([p]) => dist(p, [1, 0]) < 1e-6);
near(tipEnd[1].slice(0, 2), [-(1 + reverse.V) * Math.SQRT1_2, reverse.V + (1 + reverse.V) * Math.SQRT1_2]);
console.log(`OK: 中割り折り (999コマですり抜けなし, 厚みによるずれ 最大${stretch.toFixed(4)}, 先のはみ出し 最大${poke.toFixed(4)})`);

// ---- 仕上げ(羽と胴) ----
const inflate = vm.runInThisContext("({ ...INFLATE.mesh, frames: INFLATE_FRAMES, open: WING_OPEN })");
const sheet = inflate.vertices.map((v) => v.paper);
const quarter = inflate.triangles.reduce((s, t) => s + area2(t.ids.map((i) => sheet[i])), 0);
assert(Math.abs(quarter - 0.5) < 1e-6, `仕上げ: 紙の面積の4分の1が ${quarter}`);
assert(inflate.frames.every((f) => f.length === sheet.length * 3 && f.every(Number.isFinite)),
  "仕上げ: 計算結果が紙の分け方と合わない(node simulate-inflate.js で作り直す)");
inflate.wingsAt(inflate.open).forEach((p, i) =>
  assert(dist(p, inflate.inflatedAt(0)[i]) < 1e-4, "仕上げ: 2つの手順のつなぎ目がずれている"));

// 組み立てた鶴全体(厚みなし)の、辺の伸び縮み
function strains(polygons) {
  return polygons.flatMap((poly, n) => {
    const { ids } = inflate.triangles[n % inflate.triangles.length];
    const flipped = [1, 2].includes(Math.floor(n / inflate.triangles.length));
    const paper = (flipped ? [...ids].reverse() : ids).map((i) => sheet[i]);
    return [0, 1, 2].map((k) => dist(poly[k], poly[(k + 1) % 3]) / dist(paper[k], paper[(k + 1) % 3]) - 1);
  });
}
for (let i = 0; i <= 10; i++) {
  const folded = inflate.assemble(inflate.wingsAt((inflate.open / 10) * i), 0);
  assert(Math.max(...strains(folded).map(Math.abs)) < 1e-6, "仕上げ: 羽を倒すときに紙が伸びた");
}
let worst = 0;
let average = 0;
let deepest = 0;
let jump = 0;
let tear = 0;
inflate.frames.forEach((frame, n) => {
  const t = n / (inflate.frames.length - 1);
  const points = inflate.inflatedAt(t);
  const whole = inflate.assemble(points, 0);
  const list = strains(whole);
  const places = new Map(); // 開いた紙の同じ点は、離れない
  whole.forEach((poly, m) => {
    const quarterIndex = Math.floor(m / inflate.triangles.length);
    const [sx, sy] = [[1, 1], [-1, 1], [1, -1], [-1, -1]][quarterIndex];
    const { ids } = inflate.triangles[m % inflate.triangles.length];
    (sx * sy > 0 ? ids : [...ids].reverse()).forEach((id, k) => {
      const key = [sheet[id][0] * sx, sheet[id][1] * sy].map((v) => Math.round(v * 1e5)).join();
      if (!places.has(key)) places.set(key, poly[k]);
      tear = Math.max(tear, dist(places.get(key), poly[k]));
    });
  });
  worst = Math.max(worst, ...list.map(Math.abs));
  average = Math.max(average, Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length));
  if (n) jump = Math.max(jump, ...frame.map((v, i) => Math.abs(v - inflate.frames[n - 1][i])));

  // 辺が、つながっていない面を突き抜けている深さ
  inflate.triangles.forEach((a) => a.ids.forEach((i, k) => {
    const j = a.ids[(k + 1) % 3];
    for (const b of inflate.triangles) {
      if (b.ids.includes(i) || b.ids.includes(j)) continue;
      const poly = b.ids.map((v) => points[v]);
      if (!pierces(points[i], points[j], poly)) continue;
      const normal = normalizeV(cross(sub(poly[1], poly[0]), sub(poly[2], poly[0])));
      deepest = Math.max(deepest, Math.min(...[i, j].map((v) => Math.abs(dot3(normal, sub(points[v], poly[0]))))));
    }
  }));
});
const puffed = inflate.inflatedAt(1);
const widest = Math.max(...puffed.filter((_, i) => inflate.vertices[i].flat[1] < -0.29).map((p) => p[2]));
assert(worst < 0.03, `仕上げ: 紙が ${(worst * 100).toFixed(2)}% 伸び縮みした`);
assert(deepest < 0.025, `仕上げ: 紙が ${deepest.toFixed(4)} 食い込んだ`);
assert(jump < 0.01, `仕上げ: 1コマで ${jump.toFixed(3)} 動いた`);
assert(tear < 0.01, `仕上げ: 紙が ${tear.toFixed(4)} 破れた`);
assert(widest > 0.07, "仕上げ: 胴がふくらんでいない");
console.log(`OK: 仕上げ (伸び 最大${(worst * 100).toFixed(2)}% 平均${(average * 100).toFixed(2)}%, 食い込み 最大${deepest.toFixed(4)}, 紙の離れ 最大${tear.toFixed(4)}, 1コマの動き 最大${jump.toFixed(3)}, 胴の厚み ${(widest * 2).toFixed(3)})`);

// ---- 折り鶴(全工程) ----
const crane = vm.runInThisContext(
  "({ steps: CRANE.built, squash: squashPose, head: (t) => reverseCurve(t, HEAD_FOLD), simulated: INFLATE.built.map((s) => s.id) })");
const pointKey = (p) => p.map((v) => Math.round(v * 1e5)).join();
let seam = 0;
let craneStretch = 0;
crane.steps.forEach((step, n) => {
  const name = `折り鶴 ${n + 1}(${step.id})`;
  const area = step.paper.reduce((s, p) => s + area2(p), 0);
  assert(Math.abs(area - 2) < 1e-5, `${name}: 紙の面積が ${area}`);
  assert(step.paper.every((p) => area2(p) > 0), `${name}: 紙の表裏が逆の面がある`);
  if (step.shift) seam = Math.max(seam, ...step.shift.flat().map((v) => Math.hypot(...v)));

  // 同じ紙の点は、いつも(厚みを除いて)同じ場所にある
  const groups = new Map();
  step.paper.forEach((poly, a) => poly.forEach((p, k) => {
    const key = pointKey(p);
    groups.set(key, [...(groups.get(key) || []), [a, k]]);
  }));
  const simulated = crane.simulated.includes(step.id); // 仕上げの伸びは、上で別に確かめている
  for (let i = 0; i <= 40; i++) {
    const drawn = step.pose(i / 40);
    const exact = step.exact(i / 40, 0);
    assert(drawn.flat(2).every(Number.isFinite), `${name}: 位置が決まらない`);
    step.paper.forEach((poly, a) => poly.forEach((p, k) => {
      const next = (k + 1) % poly.length;
      const length = dist(p, poly[next]);
      const error = Math.abs(dist(drawn[a][k], drawn[a][next]) - length);
      craneStretch = Math.max(craneStretch, error);
      if (!simulated) assert(Math.abs(dist(exact[a][k], exact[a][next]) - length) < 1e-6, `${name}: 紙が伸びた`);
    }));
    for (const [[a, k], ...others] of groups.values()) for (const [b, m] of others) {
      assert(dist(exact[a][k], exact[b][m]) < 0.03, `${name}: 紙が破れた`);
    }
  }

  // 前の手順の終わりと、紙のどの点も同じ場所から始まる
  if (n > 0) {
    const before = new Map();
    const end = crane.steps[n - 1].pose(1);
    crane.steps[n - 1].paper.forEach((poly, a) => poly.forEach((p, k) => {
      const key = pointKey(p);
      before.set(key, [...(before.get(key) || []), end[a][k]]);
    }));
    let shared = 0;
    const start = step.pose(0);
    step.paper.forEach((poly, a) => poly.forEach((p, k) => {
      const found = before.get(pointKey(p));
      if (!found) return;
      shared++;
      assert(Math.min(...found.map((q) => dist(q, start[a][k]))) < 1e-4, `${name}: 前の手順とつながっていない`);
    }));
    assert(shared >= 8, `${name}: つなぎ目を確かめる点が足りない`);
  }
});
// 首と尾は、中割り折りの途中から完成まで、ずっと背と先端がつながっている
let spine = 0;
const stepAt = (id) => crane.steps.findIndex((s) => s.id === id);
assert(stepAt("neckOpen") > 0);
for (const side of [1, -1]) for (let n = stepAt("neckOpen"); n < crane.steps.length; n++) for (let i = n === stepAt("neckOpen") ? 40 : 0; i <= 40; i++) {
  spine = Math.max(spine, spineGap(crane.steps[n].paper, crane.steps[n].pose(i / 40), side));
}
assert(spine < 1e-3, `折り鶴: 首か尾の背が ${spine.toFixed(4)} 離れている`);
// いちばん大きいのは、平らに重ねていた脚の先端を1点に集める所
assert(seam < 0.04, `折り鶴: つなぎ目のずれが大きい (${seam})`);
// 背をつなぐために間隔をせばめるので、首と尾がひらいた一瞬、折り線の交点のまわりがいちばん伸びて描かれる
assert(craneStretch < 0.009, `折り鶴: 描画での伸びが大きい (${craneStretch})`);

// 袋をひらいてつぶす間、面どうしが突き抜けない
for (let i = 1; i < 300; i++) for (const [front, back] of [[i / 300, 0], [1, i / 300]]) {
  const pose = crane.squash(front, back, 0);
  pose.forEach((a, m) => pose.forEach((b, n) => m !== n && a.forEach((p, k) =>
    assert(!pierces(p, a[(k + 1) % a.length], b), `折り鶴: 袋をつぶすとき突き抜けた (${front}, ${back})`))));
}
// 頭の中割り折りの途中で、すり抜けない
for (let i = 1; i < 1000; i++) {
  const curve = crane.head(i / 1000);
  curve.forEach((p) => assert(p[2] > -1e-9, `折り鶴: 頭の前後の紙がすり抜けた (${i / 1000})`));
  for (let j = 0; j < curve.length - 1; j++) for (let k = j + 2; k < curve.length - 1; k++) {
    assert(!arcsCross(curve[j], curve[j + 1], curve[k], curve[k + 1]), `折り鶴: 頭が首をすり抜けた (${i / 1000})`);
  }
}
console.log(`OK: 折り鶴 ${crane.steps.length}手順 (つなぎ目でならしたずれ 最大${seam.toFixed(3)}, 描画での伸び 最大${craneStretch.toFixed(4)}, 背の離れ 最大${spine.toFixed(4)})`);

// ---- うさぎ ----
const rabbit = vm.runInThisContext("RABBIT");
let rabbitGap = 0;
const rabbitFlat = rabbit.built.filter((s) => !rabbit.finish.steps.includes(s));
rabbitFlat.forEach((step, n) => {
  const name = `うさぎ ${n + 1}(${step.id})`;
  assert(Math.abs(step.faces.reduce((s, f) => s + area2(f.paper), 0) - 4) < 1e-9, `${name}: 紙の面積が変わった`);
  const layers = Math.max(...[...step.faces, ...step.endFaces].map((f) => f.layer)) + 2;
  let previous = null;
  for (let i = 0; i <= 100; i++) {
    const pose = poseStepAt(step, i / 100);
    const places = new Map();
    step.faces.forEach((f, a) => f.paper.forEach((p, k) => {
      const m = (k + 1) % f.paper.length;
      assert(Math.abs(dist(p, f.paper[m]) - dist(pose[a][k], pose[a][m])) < 1e-6, `${name}: 紙が伸びた`);
      const key = pointKey(p);
      if (!places.has(key)) places.set(key, pose[a][k]);
      const gap = dist(places.get(key), pose[a][k]);
      rabbitGap = Math.max(rabbitGap, gap);
      assert(gap <= layers * 2 * THICKNESS, `${name}: 紙が破れた (${gap})`);
    }));
    if (previous) pose.flat().forEach((p, k) => assert(dist(p, previous[k]) < 0.2, `${name}: 動きが飛んだ`));
    previous = pose.flat();
  }
  // 次の手順は、終わりの形から始まる
  const end = poseStepAt(step, 1);
  step.endFaces.forEach((f, a) => f.flat.forEach((p, k) =>
    assert(dist([...p, f.layer * THICKNESS], end[a][k]) < 1e-6, `${name}: 終わりの形が次の手順と合わない`)));
});
// 厚みなしの形で、面どうしが突き抜けない
for (const id of ["squash", "flip"]) {
  const step = rabbit.built.find((s) => s.id === id);
  for (let i = 1; i < 300; i++) {
    const pose = step.pose(i / 300, 0);
    pose.forEach((a, m) => pose.forEach((b, n) => m !== n && a.forEach((p, k) =>
      assert(!pierces(p, a[(k + 1) % a.length], b), `うさぎ ${id} t=${i / 300}: 紙が突き抜けた`))));
  }
}
const rabbitAt = (id, p) => rabbit.built.find((s) => s.id === id).endFaces.map((f) => paperToFlat(f, p)).find(Boolean);
near(rabbitAt("squash", [-1, -1]), [0, 0]);
near(rabbitAt("flip", [1, -1]), [0, -1]);
near(rabbitAt("flip", [0, -1]), [0, 0]);
near(rabbitAt("ears", [-0.5, -0.5]), [0, Math.SQRT1_2 - 1]);
near(rabbitAt("bodyDown", [0, 1]), [0, 2 * (Math.SQRT1_2 - 1) - 1]);

// 後半: 半分に折ってから完成まで。前の手順の終わりから続いていて、伸びない・破れない・突き抜けない
let rabbitFinishGap = 0;
let rabbitLast = null;
rabbit.finish.steps.forEach((step) => {
  const name = `うさぎ ${step.id}`;
  const { faces } = step;
  const isHalf = step.id === "half"; // 重なりの間隔を詰めながら折るので、わずかに伸びる
  assert(Math.abs(faces.reduce((s, f) => s + area2(f.paper), 0) - 4) < 1e-9, `${name}: 紙の面積が変わった`);
  let previous = rabbitLast;
  const parts = 80;
  for (let i = 0; i <= parts; i++) {
    const drawn = step.pose(i / parts);
    const thin = isHalf ? drawn : step.pose(i / parts, 0);
    const places = new Map();
    faces.forEach((f, a) => f.paper.forEach((p, k) => {
      assert(drawn[a][k].every(Number.isFinite), `${name}: 位置が計算できない`);
      const m = (k + 1) % f.paper.length;
      const stretch = Math.abs(dist(p, f.paper[m]) - dist(thin[a][k], thin[a][m]));
      assert(stretch < (isHalf ? 0.004 : 1e-6), `${name}: 紙が伸びた (${stretch})`);
      const key = pointKey(p);
      if (!places.has(key)) places.set(key, [drawn[a][k], thin[a][k]]);
      const [d, t] = places.get(key);
      if (!isHalf) {
        rabbitFinishGap = Math.max(rabbitFinishGap, dist(d, drawn[a][k]));
        assert(dist(t, thin[a][k]) < 1e-6, `${name}: 紙が破れた`);
      }
    }));
    const points = drawn.flat();
    const limit = i === 0 ? 1e-6 : 0.12;
    if (previous) points.forEach((p, k) => assert(dist(p, previous[k]) < limit, `${name}: 動きが飛んだ t=${i / parts}`));
    previous = points;

    if (isHalf || i === 0 || i === parts) continue;
    const boxes = thin.map((poly) => [0, 1, 2].map((k) =>
      [Math.min(...poly.map((p) => p[k])), Math.max(...poly.map((p) => p[k]))]));
    thin.forEach((a, m) => {
      // 左右の半分は、背の平面を越えない
      if (faces[m].side > 0) a.forEach((p) => assert(p[2] > -1e-6, `${name}: 左右がぶつかった t=${i / parts}`));
      thin.forEach((b, n) => {
        if (m === n || boxes[m].some(([lo, hi], k) => hi < boxes[n][k][0] - 1e-9 || boxes[n][k][1] < lo - 1e-9)) return;
        a.forEach((p, k) => assert(!pierces(p, a[(k + 1) % a.length], b), `${name} t=${i / parts}: 紙が突き抜けた`));
      });
    });
  }
  rabbitLast = previous;
});
assert(rabbitFinishGap < 0.02, `うさぎ: 重なりの間隔が広すぎる (${rabbitFinishGap})`);
{
  // 半分に折り始める形は、前半の終わりの形と同じ
  const from = rabbitFlat.at(-1).endFaces;
  const [first] = rabbit.finish.steps;
  const pose = first.pose(0);
  first.faces.forEach((f, a) => f.paper.forEach((p, k) => {
    const places = from.map((g) => [paperToFlat(g, p), g.layer]).filter(([q]) => q);
    assert(places.some(([q, layer]) => dist([...q, layer * THICKNESS], pose[a][k]) < 1e-6), "うさぎ: 前半と後半がつながらない");
  }));
}
console.log(`OK: うさぎ ${rabbit.built.length}手順 (伸び・突き抜けなし, 重なりによる間隔 平らな手順で最大${rabbitGap.toFixed(4)}, 後半は最大${rabbitFinishGap.toFixed(4)})`);

// 三角関数の最後の桁はブラウザごとに違う。少しずらしても同じ形が組み立てられる
for (const error of [-4e-16, -2e-16, 2e-16, 4e-16]) {
  const other = vm.createContext({});
  vm.runInContext(`for (const name of ["sin", "cos", "tan"]) {
    const original = Math[name];
    Math[name] = (x) => original(x) * (1 + ${error});
  }`, other);
  const source = ["fold", "petal", "reverse", "rabbit-finish", "rabbit"].map((name) => load(`${name}.js`)).join("\n");
  const last = vm.runInContext(`${source}\nRABBIT.built.at(-1).pose(1)`, other).flat();
  const expected = rabbit.built.at(-1).pose(1).flat();
  assert(last.length === expected.length && last.every((p, k) => dist(p, expected[k]) < 1e-6),
    `うさぎ: 丸め誤差 ${error} で形が変わった`);
}

// ---- 蝶の前半(手順1〜6) ----
const butterflySteps = vm.runInThisContext("BUTTERFLY.built");
const butterflyLater = Object.keys(vm.runInThisContext("BUTTERFLY_FRAMES"));
{
  let butterflyStretch = 0;
  let butterflyGap = 0;
  let last = null; // 前の手順の終わりの、紙の点の場所
  butterflySteps.forEach((step, n) => {
    const name = `蝶 ${n + 1}(${step.id})`;
    const simulated = butterflyLater.includes(step.id); // 後半の伸びと破れは、下で別に確かめる
    const area = step.paper.reduce((s, p) => s + area2(p), 0);
    assert(Math.abs(area + 4) < 1e-6, `${name}: 紙の面積か表裏が違う (${area})`);
    let previous = null;
    for (let i = 0; i <= 100; i++) {
      const pose = poseStepAt(step, i / 100);
      const places = new Map();
      step.paper.forEach((poly, a) => poly.forEach((p, k) => {
        assert(pose[a][k].every(Number.isFinite), `${name}: 位置が計算できない`);
        const m = (k + 1) % poly.length;
        const key = pointKey(p);
        if (!places.has(key)) places.set(key, pose[a][k]);
        if (simulated) return;
        butterflyStretch = Math.max(butterflyStretch, Math.abs(dist(p, poly[m]) - dist(pose[a][k], pose[a][m])));
        butterflyGap = Math.max(butterflyGap, dist(places.get(key), pose[a][k]));
      }));
      const points = pose.flat();
      // 折り目を付ける手順は、100コマで2回折って戻す
      if (previous) points.forEach((p, k) => assert(dist(p, previous[k]) < 0.35, `${name}: 動きが飛んだ t=${i / 100}`));
      previous = points;
      if (i === 0 && last) {
        let shared = 0;
        for (const [key, p] of places) if (last.has(key)) {
          shared++;
          assert(dist(p, last.get(key)) < 0.012, `${name}: 前の手順とつながっていない (${dist(p, last.get(key))})`);
        }
        assert(shared >= 8, `${name}: つなぎ目を確かめる点が足りない`);
      }
      if (i === 100) last = places;
    }
  });
  assert(butterflyStretch < 0.005, `蝶の前半: 紙が ${butterflyStretch} 伸びた`);
  assert(butterflyGap < 0.02, `蝶の前半: 重なりの間隔が広すぎる (${butterflyGap})`);
  // 三角にたたむ間、面どうしが突き抜けない。厚みなしでは、伸びも破れもない
  const collapse = butterflySteps.find((s) => s.id === "collapse");
  for (let i = 1; i < 300; i++) {
    const pose = collapse.pose(i / 300, 0);
    const places = new Map();
    pose.forEach((a, m) => a.forEach((p, k) => {
      const [here, next] = [collapse.paper[m][k], collapse.paper[m][(k + 1) % a.length]];
      const q = a[(k + 1) % a.length];
      assert(Math.abs(dist(p, q) - dist(here, next)) < 1e-9, `蝶 collapse t=${i / 300}: 紙が伸びた`);
      const key = pointKey(here);
      if (!places.has(key)) places.set(key, p);
      assert(dist(places.get(key), p) < 1e-9, `蝶 collapse t=${i / 300}: 紙が破れた`);
      pose.forEach((b, n) => assert(m === n || !pierces(p, q, b), `蝶 collapse t=${i / 300}: 紙が突き抜けた`));
    }));
  }
  // ねらった角が、ねらった場所に来ている
  const at = (id, p) => {
    const step = butterflySteps.find((s) => s.id === id);
    const pose = step.pose(1);
    return step.paper.flatMap((poly, m) => poly.map((q, k) => [q, pose[m][k]])).find(([q]) => dist(q, p) < 1e-9)[1];
  };
  for (const [id, p, q] of [
    ["halves", [1, 1], [1, 1]], ["turnOver", [1, 1], [1, -1]], ["diagonals", [1, 1], [1, -1]],
    ["collapse", [0, 0], [0, 1]], ["collapse", [1, -1], [1, 0]], ["collapse", [1, 0], [0, 0]],
    ["corners", [1, -1], [0, 1]], ["corners", [1, 1], [1, 0]], ["apexDown", [0, 0], [0, 0]], ["apexDown", [1, 1], [1, 1]],
  ]) assert(dist(at(id, p).slice(0, 2), q) < 0.002, `蝶 ${id}: ${p} は ${q} のはずが ${at(id, p)}`);
  // 折り返した角は、下の紙より手前に重なっている(逆だと、下の紙の柄が透けて見える)
  const turned = butterflySteps.find((s) => s.id === "apexDown");
  const pose = turned.pose(0);
  const middleOf = (poly) => poly[0].map((_, k) => poly.reduce((s, p) => s + p[k], 0) / poly.length);
  const isFlap = turned.paper.map(middleOf).map(([x, y]) => y < 0 && Math.abs(x) - y > 1);
  const body = pose.filter((_, m) => !isFlap[m]);
  let compared = 0;
  pose.filter((_, m) => isFlap[m]).forEach((poly, m) => {
    if (m % 5) return;
    const [x, y, z] = middleOf(poly);
    for (const other of body) {
      const height = heightOver(other, [x, y]);
      if (height === null) continue;
      compared++;
      assert(z > height, "蝶: 折り返した角が、下の紙より奥にある");
    }
  });
  assert(compared > 100, "蝶: 重なりを確かめる点が足りない");
  console.log(`OK: 蝶の前半 ${butterflySteps.length - butterflyLater.length}手順 (突き抜けなし, 重なりによる伸び 最大${butterflyStretch.toFixed(4)}, 間隔 最大${butterflyGap.toFixed(4)})`);
}

// ---- 蝶の仕上げ(手順7〜9) ----
{
  const { mesh, frames } = vm.runInThisContext("({ mesh: BUTTERFLY.mesh, frames: BUTTERFLY_FRAMES })");
  const built = butterflySteps.filter((s) => butterflyLater.includes(s.id));
  const { vertices, triangles, paper } = mesh;
  const area = paper.reduce((s, p) => s + Math.abs(area2(p)), 0);
  assert(Math.abs(area - 4) < 1e-6, `蝶: 紙の面積が ${area}`);
  assert(paper.every((p) => area2(p) < 0), "蝶: 紙の表裏がそろっていない");
  const names = built.map((s) => s.id);
  assert.deepStrictEqual(names, Object.keys(frames), "蝶: 手順と計算結果が合わない");
  names.slice(1).forEach((name, n) => assert.deepStrictEqual(frames[name][0], frames[names[n]].at(-1), "蝶: 手順のつなぎ目がずれている"));

  const sub3 = (a, b) => a.map((v, k) => v - b[k]);
  const dot3 = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const edges = [...new Set(triangles.flatMap(({ ids }) => ids.map((a, k) => [a, ids[(k + 1) % 3]].sort((i, j) => i - j).join())))]
    .map((key) => key.split(",").map(Number));
  let [stretched, pierced, moved, torn] = [0, 0, 0, 0];
  for (const name of names) {
    // 計算したコマと、その間(表示ではコマの間をまっすぐつなぐ)の両方を調べる
    const last = frames[name].length - 1;
    for (let n = 0; n <= last * 2; n++) {
      const points = mesh.pointsAt(name, n / (last * 2));
      for (const [a, b] of edges) {
        stretched = Math.max(stretched, Math.abs(dist(points[a], points[b]) / dist(vertices[a].paper, vertices[b].paper) - 1));
      }
      pierced = Math.max(pierced, ...points.map((p) => -p[0])); // 左右の境を越えない
      if (n % 2) continue;
      if (n) moved = Math.max(moved, ...frames[name][n / 2].map((v, i) => Math.abs(v - frames[name][n / 2 - 1][i])));
      // 紙の辺が、つながっていない三角形を突き抜けていないか。突き抜けた長さで測る
      const box = edges.map(([a, b]) => [0, 1, 2].map((k) => [Math.min(points[a][k], points[b][k]), Math.max(points[a][k], points[b][k])]));
      for (const { ids } of triangles) {
        const [a, b, c] = ids.map((i) => points[i]);
        const range = [0, 1, 2].map((k) => [Math.min(a[k], b[k], c[k]), Math.max(a[k], b[k], c[k])]);
        const [u, w] = [sub3(b, a), sub3(c, a)];
        const normal = cross(u, w);
        edges.forEach(([i, j], m) => {
          if (box[m].some(([lo, hi], k) => lo > range[k][1] || hi < range[k][0]) || ids.includes(i) || ids.includes(j)) return;
          const [p, q] = [points[i], points[j]];
          const [di, dj] = [dot3(sub3(p, a), normal), dot3(sub3(q, a), normal)];
          if (di * dj >= 0) return;
          const hit = sub3(p.map((v, k) => v + (q[k] - v) * (di / (di - dj))), a);
          const nn = dot3(normal, normal);
          const [beta, gamma] = [dot3(cross(hit, w), normal) / nn, dot3(cross(u, hit), normal) / nn];
          if (Math.min(beta, gamma, 1 - beta - gamma) <= 0) return;
          pierced = Math.max(pierced, Math.min(Math.abs(di), Math.abs(dj)) / Math.sqrt(nn));
        });
      }
      // 描画する面でも、同じ紙の点が同じ場所にある
      const corners = new Map();
      mesh.assemble(points).forEach((polygon, m) => polygon.forEach((p, k) => {
        const key = paper[m][k].map((v) => Math.round(v * 1000) + 0).join();
        corners.set(key, [...(corners.get(key) || []), p]);
      }));
      for (const list of corners.values()) for (const p of list) torn = Math.max(torn, dist(p, list[0]));
    }
  }
  const at = (name, t, i, j, side) => mesh.pointsAt(name, t)[vertices.findIndex((v) => v.i === i && v.j === j && v.side === side)];
  const edgeRow = Math.max(...vertices.map((v) => v.j));
  const rim = at("tip", 1, 0, edgeRow, 0);
  const headTip = at("wings", 1, 0, 0, 0);
  console.log(`蝶 測定値: 伸び${(stretched * 100).toFixed(2)}% 食い込み${pierced.toFixed(4)} 離れ${torn.toFixed(4)} 1コマの動き${moved.toFixed(3)}`);
  assert(stretched < 0.03, `蝶: 紙が ${(stretched * 100).toFixed(2)}% 伸び縮みした`);
  assert(pierced < 0.01, `蝶: 紙が ${pierced.toFixed(4)} 突き抜けた`);
  assert(torn < 0.01, `蝶: 紙が ${torn.toFixed(4)} 破れた`);
  assert(moved < 0.15, `蝶: 1コマで ${moved.toFixed(3)} 動いた`);
  assert(at("lift", 1, 0, 0, 0)[1] > rim[1] + 0.1, "蝶: 持ち上げた角が、上のふちからはみ出していない");
  assert(headTip[1] < rim[1] - 0.03 && headTip[2] < rim[2] - 0.03, "蝶: 頭がふちの向こう側へ掛かっていない");
  assert(at("wings", 1, edgeRow, edgeRow, 1)[2] < -0.3, "蝶: 羽が起きていない");
  console.log("OK: 蝶の仕上げ");
}

// ---- 紙の柄 ----
// 柄は開いた紙の座標で貼る。どの手順でも、面の頂点と紙の点が1対1に対応し、柄の画像の中に収まる
const patterned = vm.runInThisContext(`${load("pattern.js")}
  [KABUTO, CRANE, RABBIT, BUTTERFLY].map((m) => ({ id: m.id, pattern: m.pattern, built: buildModel(m), known: m.pattern.name in PATTERNS }))`);
for (const { id, pattern, built, known } of patterned) {
  assert(known, `${id}: 柄 ${pattern.name} がない`);
  for (const step of built) {
    const paper = step.paper || step.faces.map((f) => f.paper);
    for (const t of [0, 0.5, 1]) {
      assert.deepStrictEqual(poseStepAt(step, t).map((f) => f.length), paper.map((f) => f.length),
        `${id} ${step.id}: 柄を貼る紙の点が面と合わない`);
    }
    assert(paper.flat().every((p) => pattern.place(p).every((v) => v > -1e-6 && v < 1 + 1e-6)),
      `${id} ${step.id}: 柄の画像からはみ出す`);
  }
}
console.log(`OK: 紙の柄 ${patterned.map((m) => `${m.id}=${m.pattern.name}`).join(", ")}`);

// ---- 多国語対応 ----
const { LOCALES: locales } = vm.runInThisContext(`${["ja", "en"].map((l) => load(`locales/${l}.js`)).join("\n")}
  ({ LOCALES })`);
const keys = (value, path = "") => typeof value === "string" ? [path]
  : Object.keys(value).flatMap((k) => keys(value[k], `${path}/${k}`)).sort();
const stepIds = vm.runInThisContext(
  "Object.fromEntries([KABUTO, PETAL, REVERSE, INFLATE, CRANE, RABBIT, BUTTERFLY].map((m) => [m.id, buildModel(m).map((s) => s.id)]))");
for (const [lang, texts] of Object.entries(locales)) {
  assert.deepStrictEqual(keys(texts), keys(locales.ja), `${lang}: ja と項目が違う`);
  assert(!JSON.stringify(texts).includes('""'), `${lang}: 空の文がある`);
  for (const [model, ids] of Object.entries(stepIds)) {
    assert.deepStrictEqual(Object.keys(texts.models[model].steps), ids, `${lang}: ${model} の手順と合わない`);
  }
}
assert(!/fillText|strokeText/.test(load("render.js") + load("main.js")), "画像に文字を描いている");
console.log(`OK: 言語 ${Object.keys(locales).join(", ")}`);

// ---- 作品のカタログ ----
{
  const linked = (file) => [...load(file).matchAll(/data-model="(\w+)"/g)].map((m) => m[1]);
  const listed = linked("index.html");
  assert(listed.length > 0, "カタログに作品がない");
  assert.deepStrictEqual(linked("model.html"), listed, "カタログと折り方のページで、選べる作品が違う");
  const { LOCALES: texts } = vm.runInThisContext(`${load("locales/ja.js")}\n({ LOCALES })`);
  for (const id of listed) {
    assert(texts.ja.models[id], `カタログ: ${id} の名前がない`);
    assert(load("index.html").includes(`output/${id}_finish.png`), `カタログ: ${id} の絵がない`);
    assert(fs.existsSync(`${__dirname}/output/${id}_finish.png`), `カタログ: ${id} の完成図が output/ にない`);
  }
  for (const page of ["index.html", "model.html"]) {
    const image = load(page).match(/og:image" content="https:\/\/okuyamashin\.github\.io\/origami002\/([^"]+)"/);
    assert(image && fs.existsSync(`${__dirname}/${image[1]}`), `${page}: X などのカードに使う画像がない`);
  }
  console.log(`OK: 作品のカタログ ${listed.join(", ")}`);
}

// ---- 版の番号 ----
const { PAGES, addVersions } = require("./version.js");
for (const file of PAGES) {
  const page = fs.readFileSync(file, "utf8");
  assert.strictEqual(page, addVersions(page), `${file}: 版の番号が古い。node version.js を実行してください`);
}
console.log("OK: 版の番号");
