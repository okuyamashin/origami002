// 蝶の前半(手順1〜6)。正方形から、三角にたたんで両角を折り、頂点を下に向けるまで。続きは butterfly.js。
//
// 紙は中心が原点、角が (±1, ±1)。計算は、いつも色の面を手前、頂点(紙の中心)を下にした向きで行い、
// 裏返しているあいだは、できた形を place() でまとめて回して見せる。
// 使う関数のうち visibleEdges は crane.js、ease は petal.js にある。

// end(paper, flap): 後半の始まりで、紙の点 paper がある場所(flap は折り返した角の側)。restPose: 後半の始まりの形(面ごと)
function butterflyBase({ end, restPose, restPaper, restEdges, restSpacing }) {
  // 横の軸 y = axis のまわりに angle だけ回す
  const turnOver = (angle, axis = 0, up = 0) => ([x, y, z]) => {
    const d = y - axis;
    return [x, axis + up + d * Math.cos(angle) - z * Math.sin(angle), d * Math.sin(angle) + z * Math.cos(angle)];
  };
  const upright = (p) => p;

  // ---- 折り目を付ける ----

  const HALVES = [[[0, -1], [0, 1]], [[-1, 0], [1, 0]]];
  const DIAGONALS = [[[-1, -1], [1, 1]], [[-1, 1], [1, -1]]];
  // 折り目で分かれる8枚の三角形。色の面が手前なので、時計回りに並べる
  const rim = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const square = rim.map((p, i) => [[0, 0], rim[(i + 1) % rim.length], p])
    .map((paper) => ({ paper, flat: paper, layer: 0 }));

  // folds を1本ずつ順に、折って、少し止めて、戻す
  const creases = (id, folds, { back, place, hidden, bounds }) => {
    const built = folds.map((fold) => buildStep(square, { id, back, folds: [fold] }));
    const swing = (t) => ease(Math.max(0, Math.min(1, t / 0.42, (1 - t) / 0.42)));
    const turnOf = (t) => Math.min(folds.length - 1, Math.floor(t * folds.length));
    return {
      id,
      bounds,
      foldTime: 5,
      faces: square,
      endFaces: square,
      paper: square.map((f) => f.paper),
      pose: (t) => poseStep(built[turnOf(t)], swing(t * folds.length - turnOf(t))).map((poly) => poly.map(place)),
      // これから折る線は、折り始めるまで輪郭として描かない
      edges: (t) => visibleEdges(square, [...hidden,
        ...folds.filter((_, i) => t * folds.length < i + 0.02).map((fold) => fold.line)]),
      get guides() {
        const list = built.map((b) => foldGuides(b, { turn: back ? Math.PI : 0 }));
        return {
          lines: list.flatMap((g) => g.lines).map((l) => ({ ...l, points: l.points.map(place) })),
          arrows: list.flatMap((g) => g.arrows).map((path) => path.map(place)),
        };
      },
    };
  };

  // ---- 三角にたたむ ----
  //
  // 上の三角形(py > 0)は動かず、下の三角形がその裏へ回る。左右の三角形は半分に折れて間に入る。
  // 左右の折り線の先 (1, 0) は、前後の角の両方と45度をなす向きに決まるので、紙は伸びない。
  const LAYERS = { front: 3, sideFront: 2, sideBack: 1, back: 0 };
  const collapseLayer = ({ paper }) => {
    const [x, y] = [0, 1].map((k) => paper.reduce((s, p) => s + p[k], 0) / 3);
    if (Math.abs(x) > Math.abs(y)) return y > 0 ? LAYERS.sideFront : LAYERS.sideBack;
    return y > 0 ? LAYERS.front : LAYERS.back;
  };
  const collapsed = square.map((f) => ({ ...f, layer: collapseLayer(f) }));
  const collapsePoint = (t, [px, py]) => {
    const angle = (Math.PI / 2) * t;
    const s = Math.sin(angle);
    // 前後が対称な形で求めてから、上の三角形が元の位置に来るように回す
    const point = py === 0 ? [(px * (1 - s * s)) / (1 + s * s), 0, (-2 * Math.abs(px) * s) / (1 + s * s)]
      : [px, py * Math.cos(angle), -Math.abs(py) * s];
    return turnOver(angle)(point);
  };
  const collapsePose = (t, thickness = THICKNESS) => collapsed.map(({ paper, layer }) =>
    paper.map((p) => addScaled(collapsePoint(t, p), 1, [0, 0, 1], t * layer * thickness)));

  // ---- 手前の1枚の両角を、頂点に合わせて折る ----

  const folded = collapsed.map(({ paper, layer }) => ({
    paper, layer, flat: paper.map((p) => collapsePoint(1, p).slice(0, 2)),
  }));
  const corners = buildStep(folded, {
    id: "corners",
    back: true,
    folds: [-1, 1].map((s) => ({ line: [[0, 1], [s, 0]], grab: [s * 0.98, -1] })),
  });
  // 折り線で重なる輪郭は先に描いたほうが見えるので、いちばん外の紙から並べる
  corners.faces.sort((f, g) => f.nextLayer - g.nextLayer);
  // 重なりの間隔が後半とわずかに違うので、折り終わりに合わせる(角が立っている間に動かすと、紙が伸びる)
  const cornersEnd = poseStep(corners, 1);
  const shift = corners.faces.map((f, n) => f.paper.map((p, i) => addScaled(end(p, f.moving !== undefined), 1, cornersEnd[n][i], -1)));
  const newCreases = [-1, 1].flatMap((s) => [
    [[0, -1], [s * 0.5, -0.5]],
    [[s * 0.5, -0.5], [s, 0]],
  ]);
  const seenFromBack = turnOver(Math.PI, 0.5);

  // ---- 全体 ----

  const path = (at) => Array.from({ length: 31 }, (_, i) => at(lerp(0.05, 0.93, i / 30)));
  const flipped = turnOver(Math.PI);
  const whole = [{ flat: [[-1, -1], [1, 1.3]] }]; // 立ち上がった紙は手前に来て、上へ大きく写る
  const triangle = [{ flat: [[-1, -0.05], [1, 1.15]] }];
  // 裏返す手順。矢印は、紙の横を手前へ回る point の動き
  const flip = (id, turn, point, make) => ({
    id,
    foldTime: 1.8,
    guides: { lines: [], arrows: [path((t) => turn(t)(point))] },
    ...make,
  });
  const turnFirst = (t) => turnOver(Math.PI * t);
  const turnSecond = (t) => turnOver(Math.PI * (1 + t), 0.5);

  return [
    creases("halves", [{ line: HALVES[0], grab: [1, -0.3] }, { line: HALVES[1], grab: [0.3, -1] }],
      { back: false, place: upright, hidden: DIAGONALS, bounds: whole }),
    flip("turnOver", turnFirst, [1.2, 0.8, 0], {
      bounds: whole,
      paper: square.map((f) => f.paper),
      pose: (t) => square.map((f) => f.flat.map((p) => turnFirst(t)([...p, 0]))),
      edges: () => visibleEdges(square, DIAGONALS),
    }),
    creases("diagonals", DIAGONALS.map((line, i) => ({ line, grab: [i ? -1 : 1, -1] })),
      { back: true, place: flipped, hidden: [], bounds: whole }),
    {
      id: "collapse",
      foldTime: 3,
      bounds: whole,
      paper: collapsed.map((f) => f.paper),
      pose: (t, thickness) => collapsePose(t, thickness).map((poly) => poly.map(turnOver(Math.PI, 0, t))),
      guides: {
        lines: [
          ...DIAGONALS.map((line) => ({ points: line.map((p) => flipped([...p, -0.01])), valley: true })),
          { points: HALVES[1].map((p) => flipped([...p, -0.01])), valley: false },
        ],
        arrows: [
          path((t) => flipped(collapsePoint(t, [0, -1]))),
          ...[-1, 1].map((s) => path((t) => flipped(collapsePoint(t * 0.6, [s, 0])))),
        ],
      },
    },
    {
      id: "corners",
      foldTime: 2.4,
      bounds: triangle,
      paper: corners.faces.map((f) => f.paper),
      faces: corners.faces,
      pose: (t) => poseStep(corners, t).map((poly, n) =>
        poly.map((p, i) => seenFromBack(addScaled(p, 1, shift[n][i], t ** 4)))),
      edges: (t) => visibleEdges(corners.faces, t > 0.01 ? [] : newCreases),
      get guides() {
        const { lines, arrows } = foldGuides(corners, { turn: Math.PI });
        return {
          lines: lines.map((l) => ({ ...l, points: l.points.map(seenFromBack) })),
          arrows: arrows.map((a) => a.map(seenFromBack)),
        };
      },
    },
    flip("apexDown", turnSecond, [1.1, 0, 0], {
      bounds: triangle,
      paper: restPaper,
      spacing: restSpacing,
      pose: (t) => restPose.map((poly) => poly.map(turnSecond(t))),
      edges: restEdges,
    }),
  ];
}
