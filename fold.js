// 折りの計算。描画には依存しない。
//
// 紙は凸多角形(面)の集まり。各面は次を持つ:
//   paper: 開いた紙の上での頂点   flat: いま平らに畳まれた状態での頂点
//   layer: 重なりの順番(大きいほど手前)
// 1手順は「折り線で面を切り、つまんだ点につながる部分を折り線まわりに180度回す」。

const EPS = 1e-6;
const THICKNESS = 0.0025; // 重なり1枚ぶんの間隔

const lerp = (a, b, t) => a + (b - a) * t;
const lerpPoint = (p, q, t) => p.map((v, i) => lerp(v, q[i], t));
const cross2 = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const area2 = (poly) => poly.reduce((s, p, i) => {
  const q = poly[(i + 1) % poly.length];
  return s + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;

// 角が (±1, 0) と (0, ±1) にある紙の点を、辺にそろえた 0〜1 の座標に直す(柄を貼る位置)
const diamondToSquare = ([x, y]) => [(x + y + 1) / 2, (x - y + 1) / 2];

// 折り線からの符号つき距離
function lineDistance([a, b], p) {
  return cross2(a, b, p) / Math.hypot(b[0] - a[0], b[1] - a[1]);
}

// 点 p が面の中(境界を含む)なら、対応する畳んだ状態での位置を返す
function paperToFlat(face, p) {
  const n = face.paper.length;
  const sign = Math.sign(area2(face.paper));
  for (let i = 0; i < n; i++) {
    if (sign * cross2(face.paper[i], face.paper[(i + 1) % n], p) < -EPS) return null;
  }
  const [a, b, c] = face.paper;
  const [fa, fb, fc] = face.flat;
  const d = cross2(a, b, c);
  const v = cross2(a, p, c) / d;
  const w = cross2(a, b, p) / d;
  return [0, 1].map((k) => fa[k] + v * (fb[k] - fa[k]) + w * (fc[k] - fa[k]));
}

// 面のうち、折り線の side 側にある部分を切り出す。なければ null
function clipFace(face, line, side) {
  const paper = [];
  const flat = [];
  const n = face.flat.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const di = side * lineDistance(line, face.flat[i]);
    const dj = side * lineDistance(line, face.flat[j]);
    if (di > -EPS) {
      paper.push(face.paper[i]);
      flat.push(face.flat[i]);
    }
    if ((di > EPS && dj < -EPS) || (di < -EPS && dj > EPS)) {
      const t = di / (di - dj);
      paper.push(lerpPoint(face.paper[i], face.paper[j], t));
      flat.push(lerpPoint(face.flat[i], face.flat[j], t));
    }
  }
  if (paper.length < 3 || Math.abs(area2(flat)) < EPS) return null;
  return { ...face, paper, flat };
}

// 紙の上で辺 ab と cd が重なっているか(=つながっているか)
function edgesTouch(a, b, c, d) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (Math.abs(cross2(a, b, c)) > EPS * len || Math.abs(cross2(a, b, d)) > EPS * len) return false;
  const along = (p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len;
  return Math.min(len, Math.max(along(c), along(d))) - Math.max(0, Math.min(along(c), along(d))) > EPS;
}

// つまんだ点から、折り線を越えずにつながる面をすべて集めて moving に印をつける
function selectMoving(faces, fold, index) {
  const start = faces.map((f) => paperToFlat(f, fold.grab)).find(Boolean);
  const side = Math.sign(lineDistance(fold.line, start));
  const result = [...faces];
  const queue = [];

  const take = (face) => {
    const move = clipFace(face, fold.line, side);
    if (!move) return;
    move.moving = index;
    const stay = clipFace(face, fold.line, -side);
    result.splice(result.indexOf(face), 1, ...(stay ? [stay, move] : [move]));
    queue.push(move);
  };

  for (const face of faces) if (paperToFlat(face, fold.grab)) take(face);
  while (queue.length) {
    const face = queue.pop();
    face.paper.forEach((a, i) => {
      const j = (i + 1) % face.paper.length;
      const onLine = [i, j].every((k) => Math.abs(lineDistance(fold.line, face.flat[k])) < EPS);
      if (onLine) return;
      for (const other of [...result]) {
        if (other.moving !== undefined) continue;
        const touches = other.paper.some((c, k) =>
          edgesTouch(a, face.paper[j], c, other.paper[(k + 1) % other.paper.length]));
        if (touches) take(other);
      }
    });
  }
  return { faces: result, side };
}

// 2つの凸多角形(畳んだ状態)が面として重なっているか
function overlaps(f, g) {
  let clipped = f;
  const sign = Math.sign(area2(g.flat));
  for (let i = 0; i < g.flat.length && clipped; i++) {
    clipped = clipFace(clipped, [g.flat[i], g.flat[(i + 1) % g.flat.length]], sign);
  }
  return Boolean(clipped);
}

function reflect(line, p) {
  const [a, b] = line;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = lineDistance(line, p);
  return [p[0] + (2 * d * (b[1] - a[1])) / len, p[1] - (2 * d * (b[0] - a[0])) / len];
}

// 1手順を計算し、動きの再生に必要な情報と、折ったあとの面を返す
function buildStep(startFaces, step) {
  let faces = startFaces;
  const sides = step.folds.map((fold, i) => {
    const selected = selectMoving(faces, fold, i);
    faces = selected.faces;
    return selected.side;
  });

  // dir = 1: 手前へ折る / -1: 奥へ折る
  const dir = step.back ? -1 : 1;
  for (const m of faces.filter((f) => f.moving !== undefined)) {
    const blocker = faces.find((s) =>
      s.moving !== m.moving && dir * (s.layer - m.layer) > 0 && overlaps(m, s));
    if (blocker) throw new Error(`「${step.id}」: 上に別の紙が重なっていて折れません`);
  }

  const outer = Math.max(...faces.map((f) => dir * f.layer));
  const movingOuter = Math.max(...faces.filter((f) => f.moving !== undefined).map((f) => dir * f.layer));
  const rawLayer = (f) =>
    f.moving === undefined ? f.layer : dir * (outer + 1 + movingOuter - dir * f.layer);
  const levels = [...new Set(faces.map(rawLayer))].sort((a, b) => a - b);
  for (const f of faces) f.nextLayer = levels.indexOf(rawLayer(f));

  const endFaces = faces.map((f) => ({
    paper: f.paper,
    flat: f.moving === undefined ? f.flat : f.flat.map((p) => reflect(step.folds[f.moving].line, p)),
    layer: f.nextLayer,
  }));
  return { ...step, dir, sides, faces, endFaces, axisZ: dir * (outer + 0.5) * THICKNESS };
}

// 折り線まわりに angle だけ回す
function rotateAboutFold(built, foldIndex, [x, y, z], angle) {
  const { line } = built.folds[foldIndex];
  const [a, b] = line;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const side = built.sides[foldIndex];
  const normal = [(-side * (b[1] - a[1])) / len, (side * (b[0] - a[0])) / len];
  const d = side * lineDistance(line, [x, y]);
  const h = z - built.axisZ;
  const c = Math.cos(angle);
  const s = Math.sin(angle) * built.dir;
  const nd = d * c - h * s;
  return [x + (nd - d) * normal[0], y + (nd - d) * normal[1], built.axisZ + d * s + h * c];
}

// 進み具合 t (0〜1) での各面の3D頂点
function poseStep(built, t) {
  if (built.pose) return built.pose(t); // 花弁折りなど、専用の動きを持つ手順
  return built.faces.map((f) => {
    const z = f.layer * THICKNESS;
    const endZ = f.moving === undefined ? z : 2 * built.axisZ - z;
    const settle = t * t * (f.nextLayer * THICKNESS - endZ);
    return f.flat.map((p) => {
      const q = [p[0], p[1], z];
      const r = f.moving === undefined ? q : rotateAboutFold(built, f.moving, q, Math.PI * t);
      return [r[0], r[1], r[2] + settle];
    });
  });
}

function buildModel(model) {
  if (model.built) return model.built;
  let faces = [{ paper: model.paper, flat: model.paper, layer: 0 }];
  return model.steps.map((step) => {
    const built = buildStep(faces, step);
    faces = built.endFaces;
    return built;
  });
}
