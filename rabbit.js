// うさぎ。ここでは半分に折る手前の平らな形までを作り、続きは rabbit-finish.js で作る。
//
// 紙は中心が原点、角が (±1, ±1)。はじめに見えているのは、耳の内側になる色の面。
// 1本の折り線で折れる手順は fold.js で計算し、次の2つだけ専用の動きを持つ。
//   squash: 下の両角の袋をひらいて、三角につぶす
//   flip:   つぶした三角を、横の折り線まわりにまとめて裏へ回す
// 使う関数のうち cross3 と dot は petal.js、normalize と addScaled は reverse.js にある。

const RABBIT = (() => {
  const TIP = [0, -1]; // 耳の先になる点
  const SLOPE = Math.tan(Math.PI / 8);
  const CHEEK = -1 + Math.SQRT1_2; // 耳を細く折ったとき、左右の角が中心で出会う高さ
  const NOSE = -0.1; // 鼻先を折る高さ
  const center = (points) => [0, 1].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length);

  // これから折る線は、折り始めるまで輪郭として描かない
  const edgesOf = (built) => (t) => built.faces.map(({ flat }) => flat.map((p, i) => t > 0.01
    || !built.folds.some(({ line }) => [p, flat[(i + 1) % flat.length]]
      .every((q) => Math.abs(lineDistance(line, q)) < EPS))));

  const fold = (faces, step) => {
    const built = buildStep(faces, step);
    // 折ったあとの形まで画面に収める
    return { ...built, edges: edgesOf(built), bounds: [...built.faces, ...built.endFaces] };
  };

  // 折って、少し止めて、戻す。折り目は面の境目として残る
  const crease = (faces, step) => {
    const built = buildStep(faces, step);
    const swing = (t) => ease(Math.min(1, t / 0.42, (1 - t) / 0.42));
    return {
      ...built,
      foldTime: 2.6,
      endFaces: built.faces.map(({ paper, flat, layer }) => ({ paper, flat, layer })),
      pose: (t) => poseStep(built, swing(t)),
      edges: edgesOf(built),
    };
  };

  // 専用の動き。place(face) は、動かない面には null、動く面には { at(t, 平らな点), normal(t), layer } を返す
  const custom = (faces, step, place, restLayer = (l) => l) => {
    const moves = faces.map(place);
    const pose = (t, thickness = THICKNESS) => faces.map((f, n) => {
      const m = moves[n];
      if (!m) return f.flat.map((p) => [...p, lerp(f.layer, restLayer(f.layer), t) * thickness]);
      const normal = m.normal(t);
      const settle = t * (m.layer - f.layer * m.normal(1)[2]) * thickness;
      return f.flat.map((p) => {
        const q = addScaled(m.at(t, p), 1, normal, f.layer * thickness);
        return [q[0], q[1], q[2] + settle];
      });
    });
    return {
      ...step,
      faces,
      pose,
      endFaces: pose(1, 0).map((poly, n) => ({
        paper: faces[n].paper,
        flat: poly.map((p) => p.slice(0, 2)),
        layer: moves[n] ? moves[n].layer : restLayer(faces[n].layer),
      })),
    };
  };

  // ---- 袋をつぶす ----
  //
  // 左側で考える(右は鏡映)。V(-0.5, -0.5) のまわりに、45度の扇形が3つ並んでいる。
  // 折り返した紙の角 u は横の折り線まわりに回り、袋の底の角 w は、u と耳の先の両方に45度をなす向きに決まる。
  // どちらも長さと角度を保つので、紙は伸びない。
  const V = [-0.5, -0.5];
  const ACROSS = [1, 0, 0];
  const DOWN = [0, -1, 0];
  const SLANT = normalize([1, -1, 0]); // V から耳の先へ

  function squashRays(t) {
    const angle = Math.PI * t;
    const u = [Math.SQRT1_2, -Math.SQRT1_2 * Math.cos(angle), Math.SQRT1_2 * Math.sin(angle)];
    if (t < 1e-6) return { u, w: DOWN };
    const middle = normalize(addScaled(u, 1, SLANT, 1));
    const along = Math.min(1, Math.SQRT1_2 / dot(middle, SLANT));
    const side = normalize(cross3(SLANT, u));
    return { u, w: addScaled(middle, along, side, Math.sqrt(1 - along * along)) };
  }

  function squashPlace(face) {
    const [cx, cy] = center(face.flat);
    const mirror = cx > 0 ? ([x, ...rest]) => [-x, ...rest] : (p) => p;
    const beyond = -Math.abs(cx) + cy < -1; // 耳の先と V を結ぶ線より外側の角
    let from;
    let to;
    let layer;
    if (face.layer === 1 && cy < V[1] && !beyond) {
      [from, to, layer] = [[ACROSS, SLANT], ({ u }) => [ACROSS, u], 2];
    } else if (beyond) {
      [from, to, layer] = [[SLANT, DOWN], ({ u, w }) => [face.layer === 1 ? u : SLANT, w], 3];
    } else return null;
    const [a, b] = from;
    const d = a[0] * b[1] - a[1] * b[0];
    return {
      layer,
      at: (t, p) => {
        const [x, y] = mirror(p);
        const [px, py] = [x - V[0], y - V[1]];
        const [a1, b1] = to(squashRays(t));
        const q = addScaled(a1, (px * b[1] - py * b[0]) / d, b1, (a[0] * py - a[1] * px) / d);
        return mirror([q[0] + V[0], q[1] + V[1], q[2]]);
      },
      normal: (t) => mirror(normalize(cross3(...to(squashRays(t)))).map((v) => v * Math.sign(d))),
    };
  }

  // ---- 裏へ回す ----
  //
  // 横の折り線より下の三角は奥を通って上へ、手前で上を向いていた紙は手前を通って下へ、いっしょに半回転する。
  function flipPlace(face) {
    const moving = face.layer >= 2 || (face.layer === 0 && center(face.flat)[1] < V[1]);
    if (!moving) return null;
    return {
      layer: { 0: 1, 2: 3, 3: 0 }[face.layer],
      at: (t, [x, y]) => {
        const d = y - V[1];
        return [x, V[1] + d * Math.cos(Math.PI * t), d * Math.sin(Math.PI * t)];
      },
      normal: (t) => [0, -Math.sin(Math.PI * t), Math.cos(Math.PI * t)],
    };
  }

  const path = (at) => Array.from({ length: 31 }, (_, i) => at(lerp(0.05, 0.93, i / 30)));
  const z = 4 * THICKNESS;
  const both = (points) => [points, points.map(([x, ...rest]) => [-x, ...rest])];
  const line = (valley) => (points) => ({ points, valley });

  const built = [];
  const add = (make, step, ...rest) => {
    const faces = built.length ? built.at(-1).endFaces
      : [[[-1, -1], [1, -1], [1, 1], [-1, 1]]].map((paper) => ({ paper, flat: paper, layer: 0 }));
    built.push(make(faces, step, ...rest));
  };

  add(crease, {
    id: "centerCrease",
    folds: [{ line: [[0, -1], [0, 1]], grab: [1, 0] }],
    bounds: [{ flat: [[-1, -1], [1, 1.3]] }], // 立ち上がった紙は手前に来て、上へ大きく写る
  });
  add(crease, {
    id: "cornerCrease",
    folds: [-1, 1].map((s) => ({ line: [TIP, [s, 0]], grab: [s, -1] })),
  });
  add(fold, {
    id: "sides",
    folds: [-1, 1].map((s) => ({ line: [[s * 0.5, -1], [s * 0.5, 1]], grab: [s, 0.02] })),
  });
  add(crease, {
    id: "bottomCrease",
    folds: [{ line: [[-0.5, -0.5], [0.5, -0.5]], grab: [0.25, -1] }],
  });
  add((faces, step) => {
    // 新しく付く折り目(V と耳の先を結ぶ線)で、手前の紙も分けておく
    const cut = [-1, 1].reduce((list, s) => list.flatMap((f) =>
      [1, -1].map((side) => clipFace(f, [TIP, [s * 0.5, -0.5]], side)).filter(Boolean)), faces);
    const onNew = (p) => [-1, 1].some((s) => Math.abs(lineDistance([TIP, [s * 0.5, -0.5]], p)) < EPS);
    return {
      ...custom(cut, step, squashPlace),
      edges: (t) => cut.map(({ flat, layer }) => flat.map((p, i) =>
        t > 0.01 || layer === 0 || !(onNew(p) && onNew(flat[(i + 1) % flat.length])))),
    };
  }, {
    id: "squash",
    turn: -25,
    foldTime: 2.8,
    guides: {
      lines: [...both([[...V, z], [0, -0.5, z]]).map(line(true)), ...both([[...V, z], [0, -1, z]]).map(line(false))],
      arrows: [path((t) => {
        const { u } = squashRays(t);
        return [0, V[1] + u[1] * Math.SQRT1_2, u[2] * Math.SQRT1_2 + z];
      })],
    },
  });
  add(custom, {
    id: "flip",
    turn: -40,
    foldTime: 2.8,
    guides: {
      lines: [line(false)([[-0.5, -0.5, z], [0.5, -0.5, z]])],
      arrows: [0.5, -0.5].map((d) => path((t) =>
        [0, V[1] + d * Math.cos(Math.PI * t), d * Math.sin(Math.PI * t) + (d > 0 ? z : -z)])),
    },
  }, flipPlace, (layer) => layer + 2);
  add(fold, {
    id: "ears",
    folds: [-1, 1].map((s) => ({ line: [TIP, [s * SLOPE, 0]], grab: [s * 0.5, -0.5] })),
  });
  add(fold, {
    id: "bodyDown",
    turn: 25,
    folds: [{ line: [[-0.5, CHEEK], [0.5, CHEEK]], grab: [0.1, 1] }],
  });
  add(fold, { id: "nose", folds: [{ line: [[-0.5, NOSE], [0.5, NOSE]], grab: TIP }] });

  // 頭と体は、体を折り下げた手順で分かれる
  const down = built.find((step) => step.id === "bodyDown");
  const isBody = (paper) => down.faces.find((f) => paperToFlat(f, center(paper))).moving !== undefined;
  const finish = rabbitFinish(built.at(-1).endFaces, isBody);
  built.push(...finish.steps);

  return {
    id: "rabbit",
    color: [0.97, 0.96, 0.93], // 体になる面
    backColor: [0.88, 0.42, 0.46], // はじめに見えている面(耳の内側)
    // 柄は折り紙の表、はじめに見えている面だけに付ける。体は紙の裏なので無地
    pattern: { name: "kanoko", onBack: true, strength: 0.42, place: ([x, y]) => [(x + 1) / 2, (y + 1) / 2] },
    light: [0.35, 0.45, 0.82], // 後半は右を向いた面が正面になるので、右上から照らす
    finishTurn: 40,
    finishTilt: -25,
    built,
    finish,
    squashRays,
  };
})();
