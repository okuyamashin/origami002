// 仕上げ: 羽を左右に倒し、引いて胴をふくらませる。
// 羽を倒すまでは回転だけ。ふくらむ動きは simulate-inflate.js の計算結果(inflate-data.js)を再生する。

const INFLATE = (() => {
  const { vertices, triangles } = buildInflateMesh();
  const SPACING = 0.0007; // 重なり1枚ぶんの間隔
  const PLIES = 8; // 首の片側の重なりの枚数
  const last = INFLATE_FRAMES.length - 1;

  const flatSign = triangles.map((t) => Math.sign(area2(t.ids.map((i) => vertices[i].flat))));
  const wingVertex = vertices.map(() => false);
  for (const t of triangles) if (t.wing) t.ids.forEach((i) => { wingVertex[i] = vertices[i].flat[1] > WING_Y + 1e-6; });

  // 羽を angle だけ手前へ倒した形(0 = 上を向いたまま)
  const wingsAt = (angle) => vertices.map(({ flat: [x, y] }, i) => (wingVertex[i]
    ? [x, WING_Y + (y - WING_Y) * Math.cos(angle), (y - WING_Y) * Math.sin(angle)] : [x, y, 0]));

  function inflatedAt(t) {
    const n = Math.min(last - 1, Math.floor(t * last));
    const [a, b] = [INFLATE_FRAMES[n], INFLATE_FRAMES[n + 1]];
    return vertices.map((_, i) => [0, 1, 2].map((k) => lerp(a[i * 3 + k], b[i * 3 + k], t * last - n)));
  }

  // 折り線を通り z 方向に平行な平面での鏡像。中割り折りと同じ形になる
  function mirrorAcross(line, points) {
    const on = vertices.map((_, i) => i).filter((i) => Math.abs(lineDistance(line, vertices[i].flat)) < 1e-6)
      .sort((i, j) => vertices[j].flat[0] - vertices[i].flat[0]);
    const [v, e] = [points[on[0]], points[on.at(-1)]];
    return ([x, y, z]) => [...reflect([v, e], [x, y]), z];
  }

  // 首と尾は、重なった紙が1つの束としてしなると考え、いちばん内側の紙の面にそろえる。
  // 裏返ると重なり順が逆になるので、計算で付いた紙どうしの隙間は使えない
  const neckSheet = vertices.map(({ flat: p }, i) => {
    if (!triangles.some((t) => t.neck && t.ids.includes(i))) return null;
    let best = null;
    for (const t of triangles) {
      if (!t.neck) continue;
      const [a, b, c] = t.ids.map((k) => vertices[k].flat);
      const d = cross2(a, b, c);
      const weights = [cross2(b, c, p) / d, cross2(c, a, p) / d, cross2(a, b, p) / d];
      const inside = Math.min(...weights);
      if (inside > -1e-6 && (!best || t.ply < best.ply)) best = { ply: t.ply, ids: t.ids, weights };
    }
    return best;
  });
  const bundled = (points) => points.map((p, i) => (neckSheet[i]
    ? [0, 1, 2].map((k) => neckSheet[i].ids.reduce((s, n, m) => s + points[n][k] * neckSheet[i].weights[m], 0)) : p));

  // 同じ面の中では向きをならし、折り線では分ける
  const smoothGroups = new Map();
  triangles.forEach((t, n) => t.ids.forEach((i) => {
    const key = `${i},${t.source},${t.wing}`;
    smoothGroups.set(key, [...(smoothGroups.get(key) || []), n]);
  }));

  const copies = [[1, 1], [-1, 1], [1, -1], [-1, -1]]; // [左右, 前後]

  function assemble(points, thickness = SPACING) {
    const sheet = bundled(points);
    const neck = mirrorAcross(NECK_LINE, sheet);
    const head = mirrorAcross(HEAD_LINE, sheet);
    const normals = triangles.map(({ ids: [a, b, c] }, n) =>
      cross3(points[b].map((v, k) => v - points[a][k]), points[c].map((v, k) => v - points[a][k]))
        .map((v) => v * flatSign[n]));
    const outward = new Map([...smoothGroups].map(([key, list]) =>
      [key, normalize(list.reduce((s, n) => s.map((v, k) => v + normals[n][k]), [0, 0, 0]))]));

    return copies.flatMap(([side, face]) => triangles.map((t) => {
      const isHead = t.head && side > 0; // 頭は左の首だけ
      // 内側から順に、頭、首と尾、胴。首と尾は裏返るので重なり順も逆になる
      const corners = t.ids.map((i) => {
        const normal = outward.get(`${i},${t.source},${t.wing}`);
        const [x, y] = vertices[i].flat;
        // 中心線では前後の紙がつながっているので、間隔をせばめる
        const spread = Math.min(1, -x / 0.03);
        // 首と尾をはさむ所では、胴の前後をそのぶん離す
        const room = t.neck || t.wing ? 0 : PLIES * spread * Math.min(1, Math.max(0, (-0.08 - y) / 0.08));
        // 頭も、首の先に同じようにはさまる
        const headRoom = side > 0 ? PLIES * Math.min(1, Math.max(0, (-0.65 - y) / 0.1)) : 0;
        const order = isHead ? t.ply : headRoom + PLIES - t.ply;
        const along = t.neck ? 0 : t.ply;
        let p = (t.neck ? sheet : points)[i].map((v, k) => v + normal[k] * along * thickness);
        p[2] += (t.neck ? order * spread : room) * thickness;
        if (isHead) p = head(p);
        if (t.neck) p = neck(p);
        return [p[0] * side, p[1], p[2] * face];
      });
      return side * face > 0 ? corners : corners.reverse();
    }));
  }

  // 輪郭を描く辺: 紙のふち、閉じた折り線、羽・首・頭の折り線
  const owners = new Map();
  triangles.forEach((t, n) => t.ids.forEach((a, k) => {
    const key = [a, t.ids[(k + 1) % 3]].sort((i, j) => i - j).join();
    owners.set(key, [...(owners.get(key) || []), n]);
  }));
  const edgesFor = (wingsMoved) => copies.flatMap(([side, face]) => triangles.map((t) => {
    const shown = t.ids.map((a, k) => {
      const b = t.ids[(k + 1) % 3];
      const pair = owners.get([a, b].sort((i, j) => i - j).join());
      if (pair.length === 1) return ![a, b].every((i) => Math.abs(vertices[i].paper[0]) < 1e-6);
      const [m, n] = pair;
      return flatSign[m] !== flatSign[n] || triangles[m].neck !== triangles[n].neck
        || (wingsMoved && triangles[m].wing !== triangles[n].wing)
        || (side > 0 && triangles[m].head !== triangles[n].head);
    });
    return side * face > 0 ? shown : [shown[1], shown[0], shown[2]];
  }));
  const [edgesBefore, edgesAfter] = [edgesFor(false), edgesFor(true)];

  const tip = vertices.findIndex((v) => Math.hypot(v.paper[0], v.paper[1] + 1) < 1e-6);
  const path = (points) => [1, -1].map((face) => points.map(([x, y, z]) => [x, y, z * face]));
  const bounds = [{ flat: [[-0.5, -0.45], [0.5, 0.42]] }];
  const range = (from, to) => Array.from({ length: 31 }, (_, i) => lerp(from, to, i / 30));

  const wingFold = 0.25; // 折り線を引く幅
  const step = (id, turn, tilt, pose, edges, guides) => ({
    id, turn, tilt, bounds, spacing: SPACING, faces: bounds, endFaces: bounds, pose, edges, guides,
  });
  return {
    id: "inflate",
    color: [0.16, 0.36, 0.62],
    startTurn: 35,
    finishTurn: 35,
    finishTilt: -22,
    mesh: { vertices, triangles, assemble, wingsAt, inflatedAt },
    built: [
      step("wings", 35, -22, (t) => assemble(wingsAt(WING_OPEN * t)), (t) => (t > 0.01 ? edgesAfter : edgesBefore), {
        lines: [{ points: [[-wingFold / 2, WING_Y, 0.02], [wingFold / 2, WING_Y, 0.02]], valley: false }],
        arrows: path(range(0.05, 0.92).map((t) => wingsAt(WING_OPEN * t)[tip])),
      }),
      step("inflate", 35, -22, (t) => assemble(inflatedAt(t)), () => edgesAfter, {
        lines: [],
        arrows: path(range(1.06, 1.35).map((s) => inflatedAt(0)[tip].map((v, k) => (k === 2 ? v * s : v)))),
      }),
    ],
  };
})();
