// うさぎの後半。平らな形を半分に折ってから、頭、お尻、足、耳を作る。
//
// 半分に折ったあとは、背を上にした横向きの形で考える。x は頭からお尻へ、y は背から腹へ(下がマイナス)、
// z は厚みの向き。左右の半分は鏡映なので、手前の半分だけを計算する。
// 紙を折り線で板に分け、背の上の3つの頂点(首 NECK、お尻 RUMP、足 HEEL)のまわりで板を回す。
// 板どうしのなす角から次の板の向きが決まるので、紙は伸びない。
// 耳は付け根の角 EAR_BASE を頂点とする円すい状にしならせてひらく。

const rabbitFinish = (flatFaces, isBody) => {
  const RAD = Math.PI / 180;
  const PLY = 0.0005; // 重なりが多いので、間隔を狭くする
  const SPINE = 0.04; // 背からこの幅のあいだで、重なりの間隔を0までせばめる
  const SHIFT = [-1.05, -0.55]; // 横向きにしたとき、画面の同じ場所に置くためのずらし
  const FOLD_PART = 0.62; // 半分に折る手順のうち、折る動きの割合。残りで背を上に向ける

  const polar = (deg) => [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  const unit = (from, to) => normalize([to[0] - from[0], to[1] - from[1]]);
  const NECK = [1 - Math.SQRT1_2, 0];
  const NECK_LINE = polar(-67.5); // 首の折り線。体の背となす角
  const TILT = 45; // 頭が起きる角度
  // 首の折り線が体の前の縁と出会う点。お尻の角をここに合わせる
  const CHEST = [0, 1].map((k) => NECK[k] + NECK_LINE[k] * NECK[0] * Math.sin(112.5 * RAD) / Math.SQRT1_2);
  const REAR = [NECK[0] * 2 + 1, 0];
  const RUMP = [(REAR[0] ** 2 - CHEST[0] ** 2 - CHEST[1] ** 2) / 2 / (REAR[0] - CHEST[0]), 0];
  const RUMP_LINE = normalize([-CHEST[1], CHEST[0] - REAR[0]]);
  const RUMP_ANGLE = Math.acos(RUMP_LINE[0]);
  const HINGE = unit(RUMP, CHEST); // お尻をひらくときに、体がしなる線
  const FOOT = [REAR[0], -0.5];
  const HEEL = [REAR[0] - 0.5, 0];
  const HEEL_LINE = [Math.SQRT1_2, -Math.SQRT1_2];
  const HIP = [RUMP[0] + RUMP_LINE[0] * -0.5 / RUMP_LINE[1], -0.5];
  const EAR_X = 0.5; // 耳の付け根。左右の耳はここから先で分かれている
  const EAR_TIP = [1, 0];
  const EAR_BASE = [EAR_X, -EAR_X * Math.tan(22.5 * RAD)];
  const EAR_SIDE = unit(EAR_BASE, EAR_TIP);
  const EAR_ANGLE = 67.5 * RAD;
  const EAR_PARTS = 12;
  const BEND_AT = 0.74;
  const BEND_SHARE = Array.from({ length: EAR_PARTS }, (_, i) =>
    (i ? Math.exp(-(((i / EAR_PARTS - BEND_AT) / 0.14) ** 2)) : 0)).map((v, _, all) => v / all.reduce((s, x) => s + x));

  const at2 = (o, d) => [o, [o[0] + d[0], o[1] + d[1]]];
  const middle = (points) => [0, 1].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length);
  const cut = (faces, line, when) => faces.flatMap((f) =>
    when(f) ? [1, -1].map((side) => clipFace(f, line, side)).filter(Boolean) : [f]);
  const sideOf = (line, f) => Math.sign(lineDistance(line, middle(f.flat)));
  const label = (faces, line, from, side, to) =>
    faces.map((f) => (f.part === from && sideOf(line, f) === side ? { ...f, part: to } : f));

  // ---- 面を板に分ける ----
  const half = buildStep(flatFaces, {
    id: "half", folds: [{ line: [[0, -2], [0, 1]], grab: [0.3, 0.9] }],
  });
  const top = Math.max(...half.faces.map((f) => f.nextLayer)) / 2;
  let faces = half.faces.map((f) => ({
    paper: f.paper,
    flat: f.flat.map(([x, y]) => [-y, -Math.abs(x)]),
    layer: f.layer,
    side: f.moving === undefined ? -1 : 1,
    level: Math.abs(f.nextLayer - top), // 真ん中から何枚目か(0.5, 1.5, …)
    part: isBody(f.paper) ? "body" : "head",
  }));
  const LINES = {
    neck: at2(NECK, NECK_LINE),
    hinge: [RUMP, CHEST],
    rump: at2(RUMP, RUMP_LINE),
    heel: [HEEL, FOOT],
    ear: [[EAR_X, 0], [EAR_X, -1]],
    spine: [[0, -SPINE], [1, -SPINE]],
  };
  const split = (name, from, side, to) => {
    faces = label(cut(faces, LINES[name], (f) => f.part === from), LINES[name], from, side, to);
  };
  split("neck", "body", -1, "wedge");
  split("hinge", "body", 1, "rear");
  split("rump", "rear", 1, "tuck");
  split("heel", "tuck", 1, "tail");
  split("ear", "head", 1, "ear");
  const rays = Array.from({ length: EAR_PARTS - 1 }, (_, i) =>
    at2(EAR_BASE, polar(90 - (67.5 * (i + 1)) / EAR_PARTS)));
  for (const ray of rays) faces = cut(faces, ray, (f) => f.part === "ear");
  faces = cut(faces, LINES.spine, () => true);

  const levels = (part) => [...new Set(faces.filter((f) => f.part === part).map((f) => f.level))].sort((a, b) => a - b);
  const TUCKED = levels("tuck").length;
  const TUCK_BASE = 2 * levels("tuck")[0] - 1 + TUCKED; // 折り込むと、重なりの順がこの中で逆になる
  const EAR_OUTER = Math.max(...levels("ear"));
  // 首のくさび形は、頭が起きると頭と同じ平面に戻る。そのとき並ぶ相手の重なりの番号
  const neckLevel = new Map();
  for (const f of faces.filter((g) => g.part === "wedge")) {
    f.paper.forEach((a, i) => faces.forEach((g) => {
      if (g.part !== "head" || g.side !== f.side) return;
      const touches = g.paper.some((c, k) =>
        edgesTouch(a, f.paper[(i + 1) % f.paper.length], c, g.paper[(k + 1) % g.paper.length]));
      if (touches) neckLevel.set(f.level, g.level);
    }));
  }
  for (const f of faces) {
    if (f.part === "wedge") f.neckLevel = neckLevel.get(f.level);
    if (f.part === "ear") {
      const [x, y] = middle(f.flat);
      const angle = Math.atan2(x - EAR_BASE[0], y - EAR_BASE[1]);
      f.slice = Math.min(EAR_PARTS - 1, Math.floor((angle / EAR_ANGLE) * EAR_PARTS));
    }
  }

  // ---- 板の動き ----

  // o から出る平面上の2方向 d1, d2 を、O から出る空間の2方向 D1, D2 に写す板
  function plate(o, d1, d2, O, D1, D2) {
    const det = d1[0] * d2[1] - d1[1] * d2[0];
    const along = ([x, y]) => addScaled(D1, (x * d2[1] - y * d2[0]) / det, D2, (d1[0] * y - d1[1] * x) / det);
    return {
      along,
      at: (p) => addScaled(O, 1, along([p[0] - o[0], p[1] - o[1]]), 1),
      normal: normalize(cross3(D1, D2)).map((v) => v * Math.sign(det)),
    };
  }
  const flat3 = (a) => [Math.cos(a), Math.sin(a), 0];
  const azimuth = (d) => Math.atan2(d[1], d[0]);
  // 背の平面(z = 0)の中で、方向 d と angle をなす向き。side で2つの解を選ぶ
  const spineFrom = (d, angle, side) =>
    azimuth(d) + side * Math.acos(Math.max(-1, Math.min(1, Math.cos(angle) / Math.hypot(d[0], d[1]))));
  const X = [1, 0, 0];
  const DOWN = [0, -1];

  // 首が起きる途中。体は閉じたまま、頭の左右だけが少しひらいて turn だけ回る
  function neckMoving(turn) {
    const line = [...NECK_LINE, 0];
    const u = flat3(turn);
    const down = addScaled(line, 1, u, -dot(line, u));
    const lift = Math.acos(Math.min(1, Math.cos(22.5 * RAD) / Math.hypot(...down)));
    return { u, L: addScaled(normalize(down), Math.cos(lift), [0, 0, 1], Math.sin(lift)), line };
  }

  // 首ができたあと。体のひらき具合から頭の向きが決まる
  function neckDone(open) {
    const line = [NECK_LINE[0], NECK_LINE[1] * Math.cos(open), -NECK_LINE[1] * Math.sin(open)];
    const u = flat3(spineFrom(line, 112.5 * RAD, 1));
    const L = addScaled(line, 1 / Math.sin(112.5 * RAD), u, -Math.cos(112.5 * RAD) / Math.sin(112.5 * RAD));
    return { u, L, line };
  }

  // 球面上で from から to まで、1区画の角度を保って q の側へふくらむ折れ線。
  // 付け根の近くで左右の耳がぶつからないよう、曲がりを先のほう(BEND_AT)に集める
  function bulge(from, to, q, curved) {
    const part = EAR_ANGLE / EAR_PARTS;
    const start = normalize(cross3(from, to));
    if (!curved) return Array.from({ length: EAR_PARTS + 1 }, (_, i) => rotateVector(from, start, i * part));
    const trace = (bend) => {
      let axis = start;
      const points = [from];
      for (let i = 0; i < EAR_PARTS; i++) {
        if (i > 0) axis = rotateVector(axis, points[i], bend * BEND_SHARE[i]);
        points.push(rotateVector(points[i], axis, part));
      }
      return points;
    };
    let [low, high] = [0, 2.6];
    for (let i = 0; i < 50; i++) {
      const bend = (low + high) / 2;
      if (dot(from, trace(bend).at(-1)) < dot(from, to)) low = bend; else high = bend;
    }
    const points = trace(low);
    const end = addScaled(points.at(-1), 1, from, -dot(points.at(-1), from));
    const goal = addScaled(to, 1, from, -dot(to, from));
    const turn = Math.atan2(dot(from, cross3(end, goal)), dot(end, goal));
    const turned = points.map((p) => rotateVector(p, from, turn));
    if (dot(turned[EAR_PARTS >> 1], q) > 0) return turned;
    // 反対側にふくらんだときは、from と to を通る面で折り返す
    return turned.map((p) => addScaled(p, 1, start, -2 * dot(p, start)));
  }

  function plates(q) {
    const O = [...NECK, 0];
    const neck = q.neckTurn < 1 ? neckMoving(q.neckTurn * TILT * RAD) : neckDone(q.open);
    const onBody = ([x, y]) => [x, y * Math.cos(q.open), -y * Math.sin(q.open)];
    const head = plate(NECK, [1, 0], DOWN, O, neck.u, neck.L);

    const R = [...RUMP, 0];
    const hinge = onBody(HINGE);
    const rumpLine = rotateVector(onBody(RUMP_LINE), hinge, q.spread);
    const backAngle = spineFrom(rumpLine, RUMP_ANGLE, q.tucked ? -1 : 1);
    const tuck = plate(RUMP, RUMP_LINE, [1, 0], R, rumpLine, flat3(backAngle));
    const heelLine = tuck.along(HEEL_LINE);

    const side = head.along(EAR_SIDE);
    const across = head.along([0, 1]);
    const outward = (v, a) => rotateVector(v, across, -a);
    const lean = outward(side, q.earOut);
    const earNormal = outward(head.normal, q.earOut);
    const tip = rotateVector(lean, earNormal, q.earOpen);
    const E = head.at(EAR_BASE);
    const walls = [1, -1].map((s) => bulge(across, tip, earNormal.map((v) => v * s), q.earOpen > 1e-5));
    const ear = walls.map((wall) => wall.slice(1).map((d, i) =>
      plate(EAR_BASE, polar(90 - (67.5 * i) / EAR_PARTS), polar(90 - (67.5 * (i + 1)) / EAR_PARTS), E, wall[i], d)));

    return {
      head,
      wedge: plate(NECK, DOWN, NECK_LINE, O, neck.L, neck.line),
      body: plate(NECK, [1, 0], NECK_LINE, O, X, onBody(NECK_LINE)),
      rear: plate(RUMP, HINGE, RUMP_LINE, R, hinge, rumpLine),
      tuck,
      tail: q.heel
        ? plate(HEEL, HEEL_LINE, [1, 0], tuck.at(HEEL), heelLine, flat3(2 * azimuth(heelLine) - backAngle))
        : tuck,
      ear,
    };
  }

  // 重なりの位置。板の裏表が入れかわる所では符号が変わる
  function height(f, q) {
    const room = TUCKED * (q.tuckLayers + q.heelLayers);
    const inner = TUCK_BASE - f.level;
    if (f.part === "wedge") return lerp(f.level, -f.neckLevel, q.neckLayers) - (q.neckLayers ? room : 0);
    if (f.part === "tuck") return lerp(f.level, -inner, q.tuckLayers) - TUCKED * q.heelLayers;
    if (f.part === "tail") return lerp(lerp(f.level, -inner, q.tuckLayers), f.level, q.heelLayers);
    return f.level + room;
  }

  const taper = (p) => Math.min(1, -p[1] / SPINE);
  const footLine = (q) => {
    const { tuck, rear } = plates(q);
    const [a, b] = [tuck.at(FOOT), rear.at(HIP)];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  // 立たせるときは、足の裏が水平になるまで体を起こす
  const place = (q) => {
    const a = -q.stand * footLine(q);
    const [cx, cy] = [0.8, -0.3];
    return ([x, y, z]) => [
      cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a) + SHIFT[0],
      cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a) + SHIFT[1],
      z,
    ];
  };

  // 耳の折れた側のふちでは、4枚の間隔をせばめる
  const EAR_MIDDLE = levels("ear").reduce((sum, v) => sum + v) / levels("ear").length;
  const onEarFold = (f, p) => f.part === "ear" && Math.abs(lineDistance([EAR_BASE, EAR_TIP], p)) < EPS;
  const offset = (f, p) => taper(p) * (onEarFold(f, p) ? 0.7 * (EAR_MIDDLE - f.level) : 0);

  // 耳の区画の境目では、となりと平均した向きに重ねる。すき間から内側の色が見えないようにするため
  function earNormalAt(ear, wall, slice, p) {
    const [x, y] = [p[0] - EAR_BASE[0], p[1] - EAR_BASE[1]];
    // 付け根の角そのものは向きが決まらない。角度を求めると、丸め誤差しだいで範囲の外になる
    if (Math.hypot(x, y) < EPS) return wall[slice].normal;
    const k = Math.max(0, Math.min(EAR_PARTS, Math.round((Math.atan2(x, y) / EAR_ANGLE) * EAR_PARTS)));
    const pair = (k === EAR_PARTS ? ear.map((w) => w[k - 1]) : [wall[Math.max(0, k - 1)], wall[k]]).map((b) => b.normal);
    return normalize(addScaled(pair[0], 1, pair[1], 1));
  }

  function poseOf(q, ply = PLY) {
    const board = plates(q);
    const move = place(q);
    return faces.map((f) => {
      const b = f.part === "ear" ? board.ear[f.level === EAR_OUTER ? 0 : 1][f.slice] : board[f.part];
      const h = height(f, q) * ply;
      const wall = f.part === "ear" && board.ear[f.level === EAR_OUTER ? 0 : 1];
      return f.flat.map((p) => {
        const normal = wall ? earNormalAt(board.ear, wall, f.slice, p) : b.normal;
        const [x, y, z] = addScaled(b.at(p), 1, normal, h * taper(p) + offset(f, p) * ply);
        return move([x, y, f.side * z]);
      });
    });
  }

  // ---- 手順 ----
  const START = {
    neckTurn: 0, neckLayers: 0, open: 0, spread: 0, tucked: false, heel: false,
    tuckLayers: 0, heelLayers: 0, earOut: 0, earOpen: 0, stand: 0,
  };
  const s01 = (t, a = 0, b = 1) => smooth01((t - a) / (b - a));
  const smooth01 = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  const WIDE = Math.PI / 2;
  const spreadOut = (t) => WIDE * Math.sin(Math.min(1, t / 0.55) * Math.PI / 2);
  const spreadBack = (t) => WIDE * (1 - s01(t, 0.55, 1));
  const EAR_REST = 36 * RAD;

  const moves = {
    head: (t) => ({ neckTurn: t, neckLayers: t }),
    rump: (t) => (t < 0.55
      ? { spread: spreadOut(t), tuckLayers: t / 0.55 }
      : { spread: spreadBack(t), tuckLayers: 1, tucked: true }),
    feet: (t) => (t < 0.55
      ? { spread: WIDE * s01(t, 0, 0.55) }
      : { spread: spreadBack(t), heel: true, heelLayers: s01(t, 0.55, 0.8) }),
    earCrease: (t) => ({
      earOut: t < 0.5 ? 160 * RAD * s01(t, 0, 0.42) : lerp(160 * RAD, EAR_REST, s01(t, 0.55, 1)),
    }),
    earsOpen: (t) => ({
      earOpen: 22 * RAD * s01(t, 0, 0.6), stand: s01(t, 0.35, 1), open: 9 * RAD * s01(t, 0.35, 1),
    }),
  };

  // どの線を、どの手順から輪郭として描くか。ここにない切れ目(しなる線など)は描かない
  const ORDER = ["half", "head", "rump", "feet", "earCrease", "earsOpen"];
  const CREASES = { neck: "head", rump: "rump", heel: "feet", ear: "earCrease" };
  const PARTS = {
    neck: ["wedge", "body"], hinge: ["body", "rear"], rump: ["rear", "tuck"], heel: ["tuck", "tail"], ear: ["ear", "head"],
  };
  const on = (line, a, b) => [a, b].every((p) => Math.abs(lineDistance(line, p)) < EPS);
  const edgeStart = faces.map((f) => f.flat.map((a, i) => {
    const b = f.flat[(i + 1) % f.flat.length];
    if (on(LINES.spine, a, b)) return Infinity;
    if (f.part === "ear" && rays.some((ray) => on(ray, a, b))) return Infinity;
    for (const [name, parts] of Object.entries(PARTS)) {
      if (parts.includes(f.part) && on(LINES[name], a, b)) {
        return CREASES[name] ? ORDER.indexOf(CREASES[name]) : Infinity;
      }
    }
    return -1;
  }));
  const edges = (id) => (t) => {
    const now = ORDER.indexOf(id);
    return edgeStart.map((list) => list.map((from) => from < now || (from === now && t > 0.01)));
  };

  // 半分に折り、背が上になるように向きを変える
  function halfPose(t) {
    const fold = s01(t, 0, FOLD_PART);
    const turn = s01(t, FOLD_PART, 1) * Math.PI / 2;
    const angle = Math.PI * fold;
    const [cx, cy] = [-0.25, -0.8];
    return faces.map((f) => f.flat.map((p) => {
      let [x, y, z] = [-f.side * p[1], -p[0], f.layer * THICKNESS];
      const goal = f.side * PLY * (f.level * taper(p) + offset(f, p));
      if (f.side > 0) {
        const h = z - half.axisZ;
        [x, z] = [
          x * Math.cos(angle) - h * Math.sin(angle),
          half.axisZ + x * Math.sin(angle) + h * Math.cos(angle) + fold * fold * (goal - 2 * half.axisZ + z),
        ];
      } else z += fold * fold * (goal - z);
      return [
        cx + (x - cx) * Math.cos(turn) - (y - cy) * Math.sin(turn),
        cy + (x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn),
        z,
      ];
    }));
  }

  const flats = (...poses) => poses.flat().map((poly) => ({ flat: poly.map((p) => p.slice(0, 2)) }));
  const steps = [];
  let state = START;
  const add = (id, options, guides) => {
    const from = state;
    const at = (t) => ({ ...from, ...moves[id](t) });
    const pose = (t, ply) => poseOf(at(t), ply);
    steps.push({
      id, faces, pose, state: at, spacing: PLY, edges: edges(id), foldTime: 3.4,
      guides: guides(from, at), bounds: flats(pose(0), pose(1)), endFaces: flats(pose(1)), ...options,
    });
    state = at(1);
  };
  // 板の上の点を、手前の面より少し外に出した位置
  const mark = (q, part, p, side = 1) => {
    const slice = Math.floor((Math.atan2(p[0] - EAR_BASE[0], p[1] - EAR_BASE[1]) / EAR_ANGLE) * EAR_PARTS);
    const b = part === "ear" ? plates(q).ear[0][Math.min(EAR_PARTS - 1, slice)] : plates(q)[part];
    const [x, y, z] = addScaled(b.at(p), 1, b.normal, 0.015 * (b.normal[2] < 0 ? -1 : 1));
    return place(q)([x, y, side * z]);
  };
  const track = (at, part, p, side = 1, a = 0.03, b = 0.95) =>
    Array.from({ length: 31 }, (_, i) => mark(at(lerp(a, b, i / 30)), part, p, side));

  steps.push({
    id: "half", faces, pose: halfPose, spacing: PLY, edges: edges("half"), foldTime: 3.2,
    guides: {
      lines: [{ points: [[0, -0.1, 0.05], [0, -1.586, 0.05]], valley: true }],
      arrows: [Array.from({ length: 31 }, (_, i) => {
        const a = Math.PI * lerp(0.04, 0.95, i / 30);
        return [0.5 * Math.cos(a), -1, 0.5 * Math.sin(a) + 0.03];
      })],
    },
    bounds: flats(halfPose(0), halfPose(1)),
  });
  add("head", { turn: -25, tilt: 5 }, (q, at) => ({
    lines: [{ points: [mark(q, "body", NECK), mark(q, "body", CHEST)], valley: true }],
    arrows: [track(at, "head", [0.95, 0])],
  }));
  add("rump", { turn: -35, tilt: 20, foldTime: 4.4 }, (q, at) => ({
    lines: [{ points: [mark(q, "rear", RUMP), mark(q, "rear", HIP)], valley: false }],
    arrows: [track(at, "tuck", REAR, 1, 0.03, 0.53)],
  }));
  // 折り込む角は体の中にあるので、折り線は見えている所だけに引き、矢印は中を通る道すじを示す
  add("feet", { turn: -35, tilt: 20, foldTime: 4.4 }, (q, at) => {
    const [from, to] = [mark(q, "tuck", REAR), mark(at(1), "tail", REAR)];
    return {
      lines: [{ points: [mark(q, "tuck", lerpPoint(HEEL, FOOT, 0.6)), mark(q, "tuck", FOOT)], valley: false }],
      arrows: [Array.from({ length: 31 }, (_, i) => {
        const [x, y, z] = lerpPoint(from, to, lerp(0.05, 0.95, i / 30));
        return [x, y - 0.22 * Math.sin((Math.PI * i) / 30), z];
      })],
    };
  });
  add("earCrease", { turn: 35, tilt: -25, foldTime: 3.6 }, (q, at) => ({
    lines: [{ points: [mark(q, "head", [EAR_X, 0]), mark(q, "head", EAR_BASE)], valley: true }],
    arrows: [track(at, "ear", EAR_TIP, 1, 0.03, 0.42)],
  }));
  // 耳の外側の1枚を、左右へひらく向き
  add("earsOpen", { turn: 40, tilt: -25, foldTime: 3.6 }, (q) => ({
    lines: [],
    arrows: [1, -1].map((side) => {
      const from = mark(q, "ear", [0.72, 0], side);
      const [nx, ny, nz] = plates(q).ear[0][0].normal;
      return Array.from({ length: 11 }, (_, i) => addScaled(from, 1, [nx, ny, side * nz], 0.2 * (0.15 + i / 10)));
    }),
  }));

  return { steps, faces, poseOf };
};
