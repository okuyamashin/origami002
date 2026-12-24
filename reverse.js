// 中割り折り(鶴の首)。脚の先を、前後の紙のあいだへ裏返しながら折り上げる。
//
// 平らな板のままでは、前後の紙を完全に開き切らないと先が裏返らない。実際の紙はしなって通り抜ける。
// ここでは、折り線と背(中心線)の交点 V を頂点とする円すい状に紙がしなると考える。
// V から放射状に細かく区切り、各区画は三角形の板として動かすので、紙は伸び縮みしない。
//
// V を中心とする球面で見ると、紙は長さ 2π の閉じた曲線になる。手前半分は
//   u(背の上) → 胴の曲線 → c(折り線) → 先の曲線 → r(先の背)
// で、奥半分は z を反転したもの。u は動かず、r は z = 0 の平面の中を回る。

const REVERSE_V = -0.36; // V の高さ
const TIP_ANGLE = (67.5 * Math.PI) / 180; // 折り線と先の背のなす角。先はこの2倍回る
const BODY_ANGLE = Math.PI - TIP_ANGLE;
const BODY_PARTS = 15;
const TIP_PARTS = 10;
const MAX_BEND = 0.9; // いちばん開いたときの、胴の曲がりの合計(ラジアン)
// 中割り折り1回分の形。首と尾は NECK_FOLD、頭は別の値を使う(crane.js)
const NECK_FOLD = {
  v: REVERSE_V,
  tipAngle: TIP_ANGLE,
  bent: [1, 2, 3, 4], // 胴の曲がりを分ける境目(背に近い順の番号)
  maxBend: MAX_BEND,
};
const PLY = 0.0013; // この形は重なりが多いので、間隔を狭くする
const SPINE_WIDTH = 0.06; // 背からこの幅のあいだで、重なりの間隔を0までせばめる
const CORNER_LENGTH = 0.15; // 脚の先端からこの長さのあいだでも、同じようにせばめる
const GAP_LENGTH = 0.2; // まだ折っていない脚では、胴に空けた間隔を、折り線からこの長さで0に戻す

const normalize = (v) => v.map((x) => x / Math.hypot(...v));
const addScaled = (a, s, b, t) => a.map((v, i) => v * s + b[i] * t);

function rotateVector(v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const w = cross3(axis, v);
  const k = dot(axis, v) * (1 - c);
  return v.map((x, i) => x * c + w[i] * s + axis[i] * k);
}

// 胴の曲線: u から平面にそって出発し、合計 bend だけ手前へ曲がる折れ線。
// 曲がりを背の近くに集めて、裏返った先が胴の内側に収まるようにする
function bodyCurve(bend, fold) {
  const step = (Math.PI - fold.tipAngle) / BODY_PARTS;
  let q = [0, 1, 0];
  let tangent = [-1, 0, 0];
  const points = [q];
  for (let i = 0; i < BODY_PARTS; i++) {
    if (fold.bent.includes(i)) tangent = rotateVector(tangent, q, bend / fold.bent.length);
    const next = addScaled(q, Math.cos(step), tangent, Math.sin(step));
    tangent = addScaled(tangent, Math.cos(step), q, -Math.sin(step));
    q = next;
    points.push(q);
  }
  return points;
}

// 先の曲線: a から e まで、1区画の角度を保ったまま、円弧にそってふくらむ折れ線。
// 裏返る途中で先が胴を突き抜けないよう、a から e へ進む向きに対して常に同じ側へふくらませる
function tipCurve(a, e, tipAngle) {
  const half = tipAngle / TIP_PARTS / 2;
  const chord = Math.acos(Math.min(1, dot(a, e)));
  const target = Math.sin(chord / 2) / Math.sin(half);
  let low = tipAngle; // 円弧の中心角
  let high = 2 * Math.PI;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (Math.sin(mid / 2) / Math.sin(mid / 2 / TIP_PARTS) > target) low = mid;
    else high = mid;
  }
  const sweep = (low + high) / 2;
  const cosRadius = Math.sqrt(Math.max(0, 1 - (Math.sin(half) / Math.sin(sweep / 2 / TIP_PARTS)) ** 2));
  const middle = normalize(addScaled(a, 1, e, 1));
  const side = normalize(cross3(a, e));
  const along = Math.min(1, cosRadius / Math.cos(chord / 2));
  const across = Math.sqrt(1 - along * along);

  let best = null;
  for (const m of [1, -1]) for (const n of [1, -1]) for (const turn of [1, -1]) {
    const axis = addScaled(middle, along * m, side, across * n);
    const end = rotateVector(a, axis, turn * sweep);
    if (Math.hypot(...addScaled(end, 1, e, -1)) > 1e-6) continue;
    const height = dot(rotateVector(a, axis, (turn * sweep) / 2), side);
    if (!best || height > best.height) best = { axis, turn, height };
  }
  if (!best) throw new Error("中割り折り: 先の曲線が決まりません");
  return Array.from({ length: TIP_PARTS + 1 }, (_, i) =>
    rotateVector(a, best.axis, (best.turn * sweep * i) / TIP_PARTS));
}

const ease = (t) => t * t * (3 - 2 * t);

// 進み具合 t での手前半分の曲線。
//   〜0.3: 前後をひらく   〜0.7: 開いたまま、先がしなって裏返る   〜1: 閉じる
function reverseCurve(t, fold = NECK_FOLD) {
  const bend = fold.maxBend * ease(Math.min(1, t / 0.3, (1 - t) / 0.3));
  const body = bodyCurve(bend, fold);
  const c = body.at(-1);
  // 先の紙がぴんと張るときの r の向きは2つある(折る前の側と、裏返った側)
  const center = Math.atan2(-c[0], -c[1]);
  const spread = Math.acos(Math.min(1, Math.cos(fold.tipAngle) / Math.hypot(c[0], c[1])));
  const pass = ease(Math.min(1, Math.max(0, (t - 0.3) / 0.4)));
  const angle = center + spread * (2 * pass - 1);
  const r = [-Math.sin(angle), -Math.cos(angle), 0];
  return [...body, ...tipCurve(c, r, fold.tipAngle).slice(1)];
}

// ---- 始まりの形: 鶴の基本形から、脚を細く折ったところ ----

// 前後とも花弁折りを終えた形
function birdBase() {
  const flat = petalPositions(1);
  const layers = [1, 1, 4, 4, 2, 3, 4, 4];
  const half = (back) => PETAL_FACES.slice(3).map(({ names }, i) => {
    const paper = names.map((n) => (back ? [PETAL_PAPER[n][0], -PETAL_PAPER[n][1]] : PETAL_PAPER[n]));
    const face = { paper, flat: names.map((n) => flat[n].slice(0, 2)), layer: back ? -layers[i] : layers[i] };
    if (back) {
      face.paper.reverse();
      face.flat.reverse();
    }
    return face;
  });
  return [...half(false), ...half(true)];
}

// 脚の両側を中心に合わせて細く折る手順(手前 / 奥)
function narrowStep(back) {
  const slope = Math.tan(Math.PI / 16);
  return {
    id: back ? "narrowBack" : "narrowFront",
    back,
    folds: [-1, 1].map((side) => ({
      line: [[0, -1], [side * slope, 0]],
      grab: [-side * P, back ? P : -P],
    })),
  };
}

function narrowedBirdBase() {
  return buildStep(buildStep(birdBase(), narrowStep(false)).endFaces, narrowStep(true)).endFaces;
}

// ---- 紙を区画に切り分ける ----

const flatRay = (angle) => [-Math.sin(angle), Math.cos(angle)];
const foldRays = (tipAngle, bodyAngle = Math.PI - tipAngle) => [
  ...Array.from({ length: BODY_PARTS }, (_, i) => (bodyAngle * i) / BODY_PARTS),
  ...Array.from({ length: TIP_PARTS + 1 }, (_, i) => bodyAngle + (tipAngle * i) / TIP_PARTS),
];
const RAY_ANGLES = foldRays(TIP_ANGLE);

// 背につながる紙(いちばん内側)は、前後が背でくっつくように間隔をせばめる。
// 裏返った先では重なり順が逆になってこの紙がいちばん外に来るので、中の紙もいっしょにせばめる。
// passed は裏返りの進み具合(0〜1)
const isSpinePly = (ply) => ply < 1;
function spineTaper(x, ply, passed) {
  const taper = Math.min(1, Math.abs(x) / SPINE_WIDTH);
  return isSpinePly(ply) ? taper : lerp(1, taper, passed);
}

// 脚の先端は紙の1つの角なので、折る前から、どの重なりも先端へ向けて1点に集める
const cornerTaper = (y) => Math.min(1, Math.max(0, (1 + y) / CORNER_LENGTH));

// 中割り折りの折り線を、脚の先のほうへ distance だけずらした線
const legLine = (distance) => {
  const [x, y] = flatRay(BODY_ANGLE);
  const from = [-y * distance, REVERSE_V + x * distance];
  return [from, [from[0] + x, from[1] + y]];
};

// 間隔をせばめ始める所で面を分ける
const splitFaces = (faces, lines) => lines.reduce((list, line) =>
  list.flatMap((f) => [clipFace(f, line, 1), clipFace(f, line, -1)].filter(Boolean)
    .map((piece) => ({ ...piece, source: f.source || f }))), faces);
const splitNearSpine = (faces) => splitFaces(faces,
  [-1, 1].map((side) => [[side * SPINE_WIDTH, -1], [side * SPINE_WIDTH, 0]]));

function cutIntoParts() {
  const base = splitFaces(splitNearSpine(narrowedBirdBase()),
    [[[0, CORNER_LENGTH - 1], [-1, CORNER_LENGTH - 1]], legLine(GAP_LENGTH)]);
  const isFront = (f) => f.paper.reduce((s, p) => s + p[1], 0) < 0;
  const frontLowest = Math.min(...base.filter(isFront).map((f) => f.layer));
  const v = [0, REVERSE_V];
  const lineAt = (angle) => [v, v.map((x, i) => x + flatRay(angle)[i])];
  const parts = [];

  for (const face of base) {
    const front = isFront(face);
    // 中心から外へ数えた重なり順
    const ply = Math.abs(face.layer - frontLowest + 0.5);
    const add = (piece, part) => {
      if (!piece) return;
      const next = (i) => (i + 1) % piece.paper.length;
      const onLine = (a, b, p) => Math.abs(cross2(a, b, p)) < 1e-6;
      // 切り分けで新しくできた境目には、輪郭線を引かない
      const outline = face.source.paper;
      const edges = piece.paper.map((p, i) => outline.some((a, k) => {
        const b = outline[(k + 1) % outline.length];
        return onLine(a, b, p) && onLine(a, b, piece.paper[next(i)]);
      }));
      const crease = piece.flat.map((p, i) => [p, piece.flat[next(i)]]
        .every((q) => Math.abs(lineDistance(lineAt(BODY_ANGLE), q)) < EPS));
      parts.push({ paper: piece.paper, flat: piece.flat, front, ply, part, edges, crease });
    };
    add(clipFace(face, lineAt(0), -1), null); // 中心線より右は動かない
    let rest = clipFace(face, lineAt(0), 1);
    for (let i = 0; i < RAY_ANGLES.length - 1 && rest; i++) {
      const last = i === RAY_ANGLES.length - 2;
      add(last ? rest : clipFace(rest, lineAt(RAY_ANGLES[i + 1]), -1), i);
      rest = last ? null : clipFace(rest, lineAt(RAY_ANGLES[i + 1]), 1);
    }
  }
  return parts;
}

const REVERSE_PARTS = cutIntoParts();
const isTip = (f) => f.part !== null && f.part >= BODY_PARTS;
const TIP_PLIES = Math.max(...REVERSE_PARTS.filter(isTip).map((f) => f.ply)) + 0.5;

// 平らな状態の点を、区画 part の板にのせて3Dへ移す
function placePoint(p, part, curve, v = REVERSE_V, rays = RAY_ANGLES) {
  const x = p[0];
  const y = p[1] - v;
  const [a, b] = [flatRay(rays[part]), flatRay(rays[part + 1])];
  const d = a[0] * b[1] - a[1] * b[0];
  const s = (x * b[1] - y * b[0]) / d;
  const w = (a[0] * y - a[1] * x) / d;
  return { s, w, point: addScaled(curve[part], s, curve[part + 1], w) };
}

// 曲線 curve にそって紙を曲げ、中心から offset だけ離れた点の位置を返す関数を作る
function coneMap(curve, v = REVERSE_V, rays = RAY_ANGLES) {
  const facet = curve.slice(1).map((q, i) => normalize(cross3(q, curve[i])).map((v) => -v));
  // 重なりをずらす向き。なめらかにしなる所では隣の区画と平均し、折り線では分ける
  const normalAt = (part, ray) => {
    const other = ray === part ? part - 1 : part + 1;
    const joined = other >= 0 && other < facet.length && (other < BODY_PARTS) === (part < BODY_PARTS);
    return joined ? normalize(addScaled(facet[part], 1, facet[other], 1)) : facet[part];
  };
  return (p, part, offset) => {
    const { s, w, point: q } = placePoint(p, part, curve, v, rays);
    const normal = s + w < 1e-6 ? facet[part]
      : normalize(addScaled(normalAt(part, part), Math.max(0, s), normalAt(part, part + 1), Math.max(0, w)));
    return [q[0] + normal[0] * offset, q[1] + v + normal[1] * offset, q[2] + normal[2] * offset];
  };
}

// 裏返った先が入るぶん、前後の紙の間隔を広げる
const turnedOver = (t) => ease(Math.min(1, Math.max(0, (t - 0.3) / 0.4)));
const reverseGap = (t, thickness) => TIP_PLIES * thickness * turnedOver(t);

function reversePose(t, thickness = PLY, gap = reverseGap(t, thickness)) {
  const place = coneMap(reverseCurve(t));
  return REVERSE_PARTS.map((f) => {
    return f.flat.map((p) => {
      const passed = isTip(f) ? turnedOver(t) : 0;
      const taper = spineTaper(p[0], f.ply, passed) * cornerTaper(p[1]);
      const own = reverseGap(t, thickness);
      const room = lerp(gap, own, isTip(f) ? Math.min(1, Math.abs(lineDistance(legLine(0), p)) / GAP_LENGTH) : 0);
      const offset = f.ply * thickness * taper;
      const point = f.part === null ? [p[0], p[1], offset] : place(p, f.part, offset);
      point[2] += room * taper;
      return f.front ? point : [point[0], point[1], -point[2]];
    });
  });
}

// ---- 手順 ----

function reverseTipPath(t0, t1) {
  return Array.from({ length: 31 }, (_, i) => {
    const r = reverseCurve(lerp(t0, t1, i / 30)).at(-1);
    return [r[0] * (1 + REVERSE_V), r[1] * (1 + REVERSE_V) + REVERSE_V, 0];
  });
}

const reverseFlat = (t) => {
  const pose = reversePose(t, 0);
  return REVERSE_PARTS.map((f, i) => ({ paper: f.paper, flat: pose[i].map((p) => p.slice(0, 2)) }));
};

function reverseStep(id, t0, t1, turn, guides) {
  return {
    id,
    turn,
    spacing: PLY / 2,
    faces: reverseFlat(0),
    endFaces: reverseFlat(1),
    bounds: [{ flat: [[-0.45, -0.95], [0.1, 0.15]] }], // 首のまわりを大きく写す
    pose: (t) => reversePose(lerp(t0, t1, t)),
    edges: (t) => REVERSE_PARTS.map((f) =>
      f.edges.map((edge, i) => edge || (f.crease[i] && lerp(t0, t1, t) > 0.01))),
    guides,
  };
}

const REVERSE = (() => {
  const c = flatRay(BODY_ANGLE);
  const z = 12 * PLY;
  const reach = Math.max(...REVERSE_PARTS.flatMap((f) => f.flat.filter((_, i) => f.crease[i])
    .map((p) => Math.hypot(p[0], p[1] - REVERSE_V))));
  return {
    id: "reverse",
    color: [0.16, 0.36, 0.62],
    finishTurn: 0,
    built: [
      reverseStep("open", 0, 0.5, 40, {
        lines: [{ points: [[0, REVERSE_V, z], [c[0] * reach, REVERSE_V + c[1] * reach, z]], valley: false }],
        arrows: [reverseTipPath(0.04, 0.47)],
      }),
      reverseStep("close", 0.5, 1, 40, { lines: [], arrows: [reverseTipPath(0.53, 0.97)] }),
    ],
  };
})();
