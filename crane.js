// 折り鶴。正方形の紙から完成までを1本につなぐ。
//
// 紙の点は、すべての手順で同じ座標(petal.js の PETAL_PAPER)で表す。
//   L(1,0) と R(-1,0): 首と尾になる角   B(0,-1) と T(0,1): 前と後ろの羽になる角
// 手順ごとに計算のしかたと重なりの間隔が違うので、つなぎ目のわずかなずれは joinSteps() でならす。

const mirrorX = ([x, y, ...z]) => [-x, y, ...z];
const mirrorZ = ([x, y, z]) => [x, y, -z];
const samples = (path, from, to) => Array.from({ length: 31 }, (_, i) => path(lerp(from, to, i / 30)));
const flatten = (pose) => pose.map((poly) => poly.map((p) => p.slice(0, 2)));

// 手前の半分の面 [角の名前...] から、手前と奥の両方の面を作る。奥は紙の上下を入れ替えたもの
function bothHalves(nameLists) {
  return [false, true].flatMap((back) => nameLists.map((names) => {
    const paperOf = (n) => (back ? [PETAL_PAPER[n][0], -PETAL_PAPER[n][1]] : PETAL_PAPER[n]);
    const ordered = area2(names.map(paperOf)) > 0 ? names : [...names].reverse();
    return { names: ordered, back, paper: ordered.map(paperOf) };
  }));
}

// まだ付いていない折り目(紙の上の線分)には輪郭を引かない
function visibleEdges(faces, hidden) {
  const on = (p, [a, b]) => Math.abs(cross2(a, b, p)) < 1e-6
    && Math.abs(Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - b[0], p[1] - b[1])
      - Math.hypot(b[0] - a[0], b[1] - a[1])) < 1e-6;
  return faces.map(({ paper }) => paper.map((p, i) => {
    const q = paper[(i + 1) % paper.length];
    return !hidden.some((line) => on(p, line) && on(q, line));
  }));
}
const halfLines = (back, pairs) => pairs.map((pair) => pair.map((n) =>
  (back ? [PETAL_PAPER[n][0], -PETAL_PAPER[n][1]] : PETAL_PAPER[n])));
const squashCreases = (back) => halfLines(back, [["O", "ML"], ["O", "MR"]]);
const kiteCreases = (back) => halfLines(back, [["PL", "LL"], ["PR", "LR"], ["PL", "B"], ["PR", "B"]]);
const topCrease = (back) => halfLines(back, [["PL", "PR"]]);

// ---- 袋をひらいてつぶす(三角形 → 四角形) ----
//
// 三角に2回折った形では、紙の4つの扇形が O に集まる。角 B のある2枚の袋は、O から真下へのびる折り線で
// 後ろの紙とつながっている。はじめに袋を折り線まわりに90度起こし、次に角 B を真下へ倒して左右にひらく。
// 袋の新しい折り線は「真下」と「B の向き」の両方に45度をなす向きに決まるので、紙は伸びない。

const SQUASH_LIFT = 0.45; // 袋を起こし終える時刻
const RISE = 0.65; // 手前へ起き上がる紙が画面に収まるよう、上にあける高さ

function squashPoints(t) {
  const lift = (Math.PI / 2) * Math.min(1, t / SQUASH_LIFT);
  const press = Math.min(1, Math.max(0, (t - SQUASH_LIFT) / (1 - SQUASH_LIFT)));
  const theta = (Math.PI / 2) * (1 - press);
  const down = [0, -1, 0];
  const side = [-Math.cos(lift), 0, Math.sin(lift)];
  const normal = [Math.sin(lift), 0, Math.cos(lift)]; // 袋の面の、手前向きの法線
  const b = addScaled(down, Math.cos(theta), side, Math.sin(theta));
  const alpha = Math.SQRT1_2 / (1 + Math.cos(theta));
  const beta = Math.sqrt(Math.max(0, 1 - 2 * alpha * Math.SQRT1_2));
  const middle = addScaled(down, alpha, b, alpha);
  const m = (sign) => addScaled(middle, Math.SQRT1_2, normal, sign * beta * Math.SQRT1_2);
  return { press, normal, positions: { O: [0, 0, 0], B: b, LL: down, LR: down, ML: m(-1), MR: m(1) } };
}

// [角の名前, つぶす前の重なり順, つぶしたあとの重なり順](中心からの順)
const SQUASH_HALF = [
  [["O", "LL", "ML"], 0.5, 0.5],
  [["O", "ML", "B"], 0.5, 1.5],
  [["O", "LR", "MR"], 1.5, 0.5],
  [["O", "MR", "B"], 1.5, 1.5],
];
const SQUASH_FACES = bothHalves(SQUASH_HALF.map(([names]) => names));

function squashPose(front, back, thickness = THICKNESS) {
  const states = [squashPoints(front), squashPoints(back)];
  return SQUASH_FACES.map(({ names, back: isBack }, i) => {
    const { press, normal, positions } = states[isBack ? 1 : 0];
    const [, start, end] = SQUASH_HALF[i % SQUASH_HALF.length];
    const offset = addScaled(normal, start * (1 - press) * thickness, [0, 0, 1], end * press * thickness);
    const points = names.map((n) => addScaled(positions[n], 1, offset, 1));
    return isBack ? points.map(mirrorZ) : points;
  });
}

function squashStep(id, back, turn) {
  const pose = (t, thickness) => (back ? squashPose(1, t, thickness) : squashPose(t, 0, thickness));
  const view = back ? mirrorZ : (p) => p;
  const z = 2.5 * THICKNESS;
  return {
    id,
    turn,
    foldTime: 2.6,
    bounds: [{ flat: [[-1, -1], [0.5, RISE]] }],
    paper: SQUASH_FACES.map((f) => f.paper),
    pose,
    edges: (t) => visibleEdges(SQUASH_FACES, [
      ...(t < 0.01 ? squashCreases(back) : []), ...(back ? [] : squashCreases(true))]),
    guides: {
      lines: [
        { points: [[0, 0, z], [0, -1, z]].map(view), valley: true },
        { points: [[0, 0, z], [-0.5, -0.5, z]].map(view), valley: false },
      ],
      arrows: [samples((t) => view(squashPoints(t).positions.B), 0.03, 0.93)],
    },
  };
}

// ---- 前後の花弁折り ----

const PETAL_HALF = PETAL_FACES.slice(3);
const CRANE_PETAL_FACES = bothHalves(PETAL_HALF.map((f) => f.names));

function petalsPose(front, back, thickness = THICKNESS) {
  const positions = [petalPositions(front), petalPositions(back)];
  return CRANE_PETAL_FACES.map(({ names, back: isBack }, i) => {
    const { start, end } = PETAL_HALF[i % PETAL_HALF.length];
    const z = (lerp(start, end, isBack ? back : front) - 1.5) * thickness;
    const points = names.map((n) => addScaled(positions[isBack ? 1 : 0][n], 1, [0, 0, z], 1));
    return isBack ? points.map(mirrorZ) : points;
  });
}

// 先に奥(裏返して見る側)を折り、次に手前を折る
function craneCrease(id, back, turn) {
  const pose = petalsPose(0, back ? 0 : 1);
  const levels = CRANE_PETAL_FACES.map((f, i) => {
    const { start, end } = PETAL_HALF[i % PETAL_HALF.length];
    const layer = (f.back && !back ? end : start) - 1.5;
    return f.back ? -layer : layer;
  });
  const sorted = [...new Set(levels)].sort((a, b) => a - b);
  const faces = CRANE_PETAL_FACES.map((f, i) => ({
    paper: f.paper, flat: flatten(pose)[i], layer: sorted.indexOf(levels[i]),
  }));
  const built = buildStep(faces, {
    id,
    back,
    folds: [-1, 1].map((side) => ({
      line: [[0, -1], [side * P, -P]],
      grab: [-side * 0.5, back ? 0.5 : -0.5],
    })),
  });
  // 折って、少し止めて、戻す
  const swing = (t) => ease(Math.min(1, t / 0.42, (1 - t) / 0.42));
  const hidden = [...topCrease(back), ...(back ? [...kiteCreases(false), ...topCrease(false)] : [])];
  return {
    ...built,
    turn,
    foldTime: 2.8,
    paper: built.faces.map((f) => f.paper),
    pose: (t) => poseStep(built, swing(t)),
    edges: (t) => visibleEdges(built.faces, t < 0.01 ? [...hidden, ...kiteCreases(back)] : hidden),
  };
}

function cranePetal(id, back, t0, t1, turn, guides, foldTime) {
  const view = back ? mirrorZ : (p) => p;
  return {
    id,
    turn,
    foldTime,
    paper: CRANE_PETAL_FACES.map((f) => f.paper),
    pose: (t, thickness) => (back ? petalsPose(0, lerp(t0, t1, t), thickness) : petalsPose(lerp(t0, t1, t), 1, thickness)),
    edges: (t) => visibleEdges(CRANE_PETAL_FACES, [
      ...(lerp(t0, t1, t) < 0.01 ? topCrease(back) : []),
      ...(back ? [...kiteCreases(false), ...topCrease(false)] : [])]),
    guides: {
      lines: guides.lines.map((l) => ({ ...l, points: l.points.map(view) })),
      arrows: guides.arrows.map((path) => path.map(view)),
    },
  };
}

// ---- 首と尾の中割り折り ----

const LEFT_PARTS = REVERSE_PARTS.filter((f) => f.part !== null);
const mirrorPolygon = (poly) => poly.map(mirrorX).reverse();
// 頂点の順を逆にしたときの、辺ごとの値
const mirrorEdges = (list) => list.map((_, i) => list[(2 * list.length - 2 - i) % list.length]);

function legsPose(neck, tail, thickness = PLY) {
  const gap = Math.max(reverseGap(neck, thickness), reverseGap(tail, thickness));
  const side = (t) => reversePose(t, thickness, gap).filter((_, i) => REVERSE_PARTS[i].part !== null);
  return [...side(neck), ...side(tail).map(mirrorPolygon)];
}

function legStep(id, tail, t0, t1, turn, foldTime) {
  const at = (t) => lerp(t0, t1, t);
  const side = tail ? mirrorX : (p) => p;
  const guides = REVERSE.built[0].guides;
  const creased = (t) => LEFT_PARTS.map((f) => f.edges.map((edge, i) => edge || (f.crease[i] && t > 0.01)));
  return {
    id,
    turn,
    foldTime,
    spacing: PLY / 2,
    bounds: [{ flat: [[-0.45, -0.95], [0.1, 0.15]].map(side) }],
    paper: [...LEFT_PARTS.map((f) => f.paper), ...LEFT_PARTS.map((f) => mirrorPolygon(f.paper))],
    pose: (t, thickness) => (tail ? legsPose(1, at(t), thickness) : legsPose(at(t), 0, thickness)),
    edges: (t) => [...creased(tail ? 1 : at(t)), ...creased(tail ? at(t) : 0).map(mirrorEdges)],
    guides: {
      lines: t0 > 0 ? [] : guides.lines.map((l) => ({ ...l, points: l.points.map(side) })),
      arrows: [reverseTipPath(lerp(t0, t1, 0.06), lerp(t0, t1, 0.94)).map(side)],
    },
  };
}

// ---- 頭の中割り折り ----
//
// 首と同じ計算を、首の先で行う。首は中割り折りで裏返っているので、まっすぐ伸ばした脚の上で
// 重なり順だけを逆にして計算し、あとで首の折り線について鏡映する。
// 紙の曲がる範囲は頭の近くだけなので、胴には影響しない。

const HEAD_FOLD = { v: HEAD_V, tipAngle: HEAD_ANGLE, bent: [3, 4, 5, 6], maxBend: 0.75 };
const HEAD_ROOM_Y = -0.65; // 頭が入る間隔を空け始める高さ
const HEAD_RAYS = foldRays(HEAD_ANGLE);

const HEAD_PARTS = (() => {
  const base = splitNearSpine(narrowedBirdBase());
  const isFront = (f) => f.paper.reduce((s, p) => s + p[1], 0) < 0;
  const lowest = Math.min(...base.filter(isFront).map((f) => f.layer));
  const v = [0, HEAD_V];
  const ray = (angle) => [v, addScaled(v, 1, flatRay(angle), 1)];
  return base.flatMap((face) => {
    const half = clipFace(face, [[0, -1], [0, 1]], 1);
    if (!half) return [];
    const info = { source: face.source, front: isFront(face), ply: Math.abs(face.layer - lowest + 0.5) };
    const parts = [];
    const body = clipFace(half, NECK_LINE, Math.sign(lineDistance(NECK_LINE, [0, 0])));
    if (body) parts.push({ ...body, ...info, part: null });
    let rest = clipFace(half, NECK_LINE, Math.sign(lineDistance(NECK_LINE, [0, -1])));
    for (let i = 0; i < HEAD_RAYS.length - 1 && rest; i++) {
      const last = i === HEAD_RAYS.length - 2;
      const piece = last ? rest : clipFace(rest, ray(HEAD_RAYS[i + 1]), -1);
      if (piece) parts.push({ ...piece, ...info, part: i });
      rest = last ? null : clipFace(rest, ray(HEAD_RAYS[i + 1]), 1);
    }
    return parts;
  });
})();
const HEAD_PLIES = Math.max(...HEAD_PARTS.filter((f) => f.part >= BODY_PARTS).map((f) => TIP_PLIES - f.ply)) + 0.5;

function headPose(t, thickness = PLY) {
  const place = coneMap(reverseCurve(t, HEAD_FOLD), HEAD_V, HEAD_RAYS);
  const gap = HEAD_PLIES * thickness * turnedOver(t);
  const pose = (withHead) => HEAD_PARTS.map((f) => f.flat.map((p) => {
    const taper = spineTaper(p[0], f.ply, f.part === null ? 0 : 1);
    let point = [p[0], p[1], (f.ply + TIP_PLIES) * thickness * taper];
    if (f.part !== null) {
      const offset = (TIP_PLIES - f.ply) * thickness * taper; // 裏返った首では、外の紙ほど内側にある
      // 頭が入るぶんの間隔は、首の先だけに空ける
      const room = withHead ? gap * taper * Math.min(1, Math.max(0, (HEAD_ROOM_Y - p[1]) / 0.1)) : 0;
      const [x, y, z] = withHead ? place(p, f.part, offset) : [...p, offset];
      point = [...reflect(NECK_LINE, [x, y]), z + room];
    }
    return f.front ? point : mirrorZ(point);
  }));
  return [...pose(true), ...pose(false).map(mirrorPolygon)];
}

function headEdges(t) {
  const on = (line, p, q) => [p, q].every((r) => Math.abs(lineDistance(line, r)) < EPS);
  const edges = (head) => HEAD_PARTS.map((f) => f.flat.map((p, i) => {
    const q = f.flat[(i + 1) % f.flat.length];
    const outline = f.source.flat.some((a, k) => on([a, f.source.flat[(k + 1) % f.source.flat.length]], p, q));
    return outline || on(NECK_LINE, p, q) || (head && f.part !== null && on(HEAD_LINE, p, q));
  }));
  return [...edges(t > 0.01), ...edges(false).map(mirrorEdges)];
}

function headStep(id, turn) {
  const z = 12 * PLY;
  const toNeck = ([x, y, height]) => [...reflect(NECK_LINE, [x, y]), height];
  const creaseEnd = HEAD_PARTS.flatMap((f) => (f.part === null ? [] : f.flat))
    .filter((p) => Math.abs(lineDistance(HEAD_LINE, p)) < EPS)
    .reduce((a, b) => (b[0] < a[0] ? b : a));
  const tipAt = (t) => {
    const r = reverseCurve(t, HEAD_FOLD).at(-1);
    return toNeck([r[0] * (1 + HEAD_V), r[1] * (1 + HEAD_V) + HEAD_V, 0]);
  };
  const tip = [tipAt(0), tipAt(1)];
  return {
    id,
    turn,
    foldTime: 2.6,
    spacing: PLY / 2,
    bounds: [{ flat: [addScaled(tip[0], 1, [-0.12, 0.1, 0], 1), addScaled(tip[0], 1, [0.35, -0.35, 0], 1)] }],
    paper: [...HEAD_PARTS.map((f) => f.paper), ...HEAD_PARTS.map((f) => mirrorPolygon(f.paper))],
    pose: headPose,
    edges: headEdges,
    guides: {
      lines: [{ points: [[0, HEAD_V, z], [...creaseEnd, z]].map(toNeck), valley: false }],
      arrows: [samples(tipAt, 0.04, 0.95)],
    },
  };
}

// ---- 仕上げの面が、開いた紙のどこにあたるか ----

const INFLATE_PAPER = (() => {
  const { vertices, triangles } = INFLATE.mesh;
  return [[1, 1], [-1, 1], [1, -1], [-1, -1]].flatMap(([side, face]) => triangles.map(({ ids }) => {
    const corners = ids.map((i) => [vertices[i].paper[0] * side, vertices[i].paper[1] * face]);
    return side * face > 0 ? corners : corners.reverse();
  }));
})();

// ---- 全体 ----

// 面ごとの、辺の始点・終点・長さ。点を探すたびに測り直さないよう、先に求めておく
const edgeTable = (paper) => paper.map((poly) => poly.map((a, i) => {
  const b = poly[(i + 1) % poly.length];
  return { a, b, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
}));

// 紙の点が、面の集まり pose の中でどこにあるか。towards は、継ぎ目でどちら側の面を選ぶかの目印
function locate(paper, edges, pose, point, towards) {
  const probe = lerpPoint(point, towards, 1e-3);
  // 目印の点を、いちばん余裕をもって含む面。切り分けで省かれた細い切れ端の点は、すぐ隣の面で代える
  let n = -1;
  let margin = -1e-4;
  for (let m = 0; m < edges.length; m++) {
    let inside = Infinity;
    // 1辺でも外にあれば、その面の残りの辺は調べない(点と面の組が多く、読み込みの時間はほとんどここで決まる)
    for (let i = 0; i < edges[m].length && inside > margin; i++) {
      const { a, b, length } = edges[m][i];
      inside = Math.min(inside, cross2(a, b, probe) / length);
    }
    if (inside > margin) [n, margin] = [m, inside];
  }
  if (n < 0) throw new Error(`折り鶴: 紙の点 ${point} が前の手順にありません`);
  const same = paper[n].findIndex((p) => Math.hypot(p[0] - point[0], p[1] - point[1]) < 1e-6);
  if (same >= 0) return pose[n][same];
  let best = null;
  for (let i = 1; i < paper[n].length - 1; i++) {
    const area = cross2(paper[n][0], paper[n][i], paper[n][i + 1]);
    if (!best || area > best.area) best = { area, ids: [0, i, i + 1] };
  }
  const [a, b, c] = best.ids.map((i) => paper[n][i]);
  const weights = [cross2(b, c, point), cross2(c, a, point), cross2(a, b, point)].map((v) => v / best.area);
  return [0, 1, 2].map((k) => best.ids.reduce((s, i, m) => s + weights[m] * pose[n][i][k], 0));
}

// 前の手順の終わりの形から始まり、動きながら次の手順の形へ移る
function joinSteps(steps) {
  let previous = null;
  return steps.map((step) => {
    let shift = null;
    if (previous) {
      const end = previous.pose(1);
      const start = step.pose(0);
      const edges = edgeTable(previous.paper);
      shift = step.paper.map((poly, n) => {
        const center = [0, 1].map((k) => poly.reduce((s, p) => s + p[k], 0) / poly.length);
        return poly.map((p, i) => addScaled(locate(previous.paper, edges, end, p, center), 1, start[n][i], -1));
      });
    }
    const pose = !shift ? step.pose : (t) => step.pose(t).map((poly, n) =>
      poly.map((p, i) => addScaled(p, 1, shift[n][i], 1 - t)));
    const flat = (t) => flatten(step.pose(t)).map((f) => ({ flat: f }));
    const joined = {
      ...step,
      faces: step.folds ? step.faces : flat(0),
      endFaces: flat(1),
      bounds: step.bounds || [...flat(0), ...flat(1)],
      exact: step.pose,
      shift,
      pose,
    };
    previous = joined;
    return joined;
  });
}

const CRANE = (() => {
  const simple = (built, turn) => ({
    ...built,
    turn,
    paper: built.faces.map((f) => f.paper),
    pose: (t) => poseStep(built, t),
    // これから折る線は、折り始めるまで輪郭として描かない
    edges: (t) => built.faces.map(({ flat }) => flat.map((p, i) => t > 0.01 || !built.folds.some(({ line }) =>
      [p, flat[(i + 1) % flat.length]].every((q) => Math.abs(lineDistance(line, q)) < EPS)))),
  });
  // 首になる角 L を上、羽になる角 B を右に置いて始める
  const paper = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const start = [{ paper, flat: paper.map(([x, y]) => [-y, x]), layer: 0 }];
  const triangle = buildStep(start, { id: "triangle", folds: [{ line: [[-1, 0], [1, 0]], grab: [1, 0] }] });
  const again = buildStep(triangle.endFaces, { id: "triangleAgain", folds: [{ line: [[0, 0], [0, -1]], grab: [0, -1] }] });

  const narrowFront = buildStep(birdBase(), narrowStep(false));
  const narrowBack = buildStep(narrowFront.endFaces, narrowStep(true));

  const [open, close] = PETAL.built.map((s) => s.guides);
  // つなぎ目の計算は重いので、折り鶴を表示するときに初めて行う
  let joined = null;
  const build = () => joinSteps([
    simple(triangle, 0),
    { ...simple(again, 0), bounds: [{ flat: [[-1, -1], [1, RISE]] }] },
    squashStep("squashFront", false, -20),
    squashStep("squashBack", true, 200),
    craneCrease("creaseBack", true, 180),
    cranePetal("petalOpen", true, 0, 0.5, 180, open),
    cranePetal("petalFlatten", true, 0.5, 1, 212, close),
    craneCrease("creaseFront", false, 360),
    cranePetal("petalFront", false, 0, 1, 380, { lines: open.lines, arrows: [petalPath("B", 0.02, 0.95)] }, 3),
    simple(narrowFront, 360),
    simple(narrowBack, 540),
    legStep("neckOpen", false, 0, 0.5, 400),
    legStep("neckClose", false, 0.5, 1, 400),
    legStep("tail", true, 0, 1, 320, 3),
    headStep("head", 400),
    ...INFLATE.built.map((step) => ({ ...step, turn: step.turn + 360, paper: INFLATE_PAPER })),
  ]);
  return {
    id: "crane",
    color: PETAL.color,
    // 紙の角が (±1, 0) と (0, ±1) にあるので、柄は45度回して紙の辺にそろえる
    pattern: { name: "seigaiha", onBack: false, strength: 0.38, place: ([x, y]) => [(x + y + 1) / 2, (x - y + 1) / 2] },
    finishTurn: INFLATE.finishTurn + 360,
    finishTilt: INFLATE.finishTilt,
    get built() {
      joined = joined || build();
      return joined;
    },
  };
})();
