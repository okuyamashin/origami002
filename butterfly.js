// 蝶。前半(正方形から三角にたたむまで)は butterfly-base.js で作り、ここではその続きを作る。
// 頂点をふんわり持ち上げ、先を辺の向こうへ折って留め、羽を起こす。この動きは simulate-butterfly.js の計算結果(butterfly-data.js)を再生する。

const BUTTERFLY = (() => {
  const { vertices, triangles } = buildButterflyMesh();
  const SPACING = 0.0022; // 2枚重ねの間隔
  const FLAP_LIFT = 2.2; // 折り返した角を外へずらす量(間隔の何倍か)

  const pointsAt = (name, t) => {
    const frames = BUTTERFLY_FRAMES[name];
    const s = t * (frames.length - 1);
    const n = Math.min(frames.length - 2, Math.floor(s));
    return vertices.map((_, i) => [0, 1, 2].map((k) => lerp(frames[n][i * 3 + k], frames[n + 1][i * 3 + k], s - n)));
  };

  // 同じ面の中では向きをならし、折り線では分ける
  const groups = new Map();
  const groupOf = (t, i) => `${i},${t.front},${t.flap},${t.head}`;
  triangles.forEach((t, m) => t.ids.forEach((i) => {
    const key = groupOf(t, i);
    groups.set(key, [...(groups.get(key) || []), m]);
  }));

  // 4枚の写し: [左右, 重なり]。重なり0は横の三角形、1は斜めの折り線で折り重なった前後の三角形
  const copies = [[1, 0], [1, 1], [-1, 0], [-1, 1]];
  const paperCorners = (t, mirror, ply) => t.ids.map((i) => {
    const [px, py] = vertices[i].paper;
    return ply ? [Math.abs(py) * mirror, t.front ? px : -px] : [px * mirror, py];
  });
  // 紙の表裏がそろうよう、開いた紙の上で時計回りに並べる
  const isClockwise = copies.flatMap(([mirror, ply]) => triangles.map((t) => area2(paperCorners(t, mirror, ply)) < 0));
  const arrange = (make) => copies.flatMap(([mirror, ply], c) => triangles.map((t, m) => {
    const list = make(t, mirror, ply, m);
    return isClockwise[c * triangles.length + m] ? list : list.reverse();
  }));
  const paper = arrange(paperCorners);

  function assemble(points, thickness = SPACING) {
    // 面の向き: 前の紙の手前側(後ろの紙では奥側)が正
    const normals = triangles.map(({ ids: [a, b, c], front }) =>
      cross3(points[b].map((v, k) => v - points[a][k]), points[c].map((v, k) => v - points[a][k])).map((v) => (front ? v : -v)));
    const outward = new Map([...groups].map(([key, list]) =>
      [key, normalize(list.reduce((s, m) => s.map((v, k) => v + normals[m][k]), [0, 0, 0]))]));
    return arrange((t, mirror, ply) => t.ids.map((i) => {
      const { i: across, j } = vertices[i];
      // 斜めの折り線では2枚がつながっているので、間隔を閉じる
      // 折り返した角は、折る前の2枚より外側に重ねる
      const lift = (ply * Math.min(1, j - across) - (t.flap ? FLAP_LIFT : 0)) * thickness;
      const normal = outward.get(groupOf(t, i));
      const p = points[i].map((v, k) => v + normal[k] * lift);
      return [across ? p[0] * mirror : 0, p[1], p[2]];
    }));
  }

  // 輪郭を描く辺: 紙のふちと、はっきり折った折り線
  const owners = new Map();
  const keyOf = (a, b) => [a, b].sort((i, j) => i - j).join();
  triangles.forEach((t, m) => t.ids.forEach((a, k) => {
    const key = keyOf(a, t.ids[(k + 1) % 3]);
    owners.set(key, [...(owners.get(key) || []), m]);
  }));
  const edgesFor = (headFolded) => copies.flatMap(([mirror, ply], c) => triangles.map((t, m) => {
    const shown = t.ids.map((a, k) => {
      const pair = owners.get(keyOf(a, t.ids[(k + 1) % 3]));
      if (pair.length === 1) return true;
      const [s, r] = pair.map((n) => triangles[n]);
      return s.front !== r.front || s.flap !== r.flap || (headFolded && s.head !== r.head);
    });
    return isClockwise[c * triangles.length + m] ? shown : [shown[1], shown[0], shown[2]];
  }));
  const [edgesBefore, edgesAfter] = [edgesFor(false), edgesFor(true)];

  const find = (i, j, side) => vertices.findIndex((v) => v.i === i && v.j === j && v.side === (i ? side : 0));
  const top = find(0, 0, 1);
  const wing = find(BUTTERFLY_ROWS, BUTTERFLY_ROWS, 1);
  const trace = (name, i, from, to) => Array.from({ length: 31 }, (_, k) => pointsAt(name, lerp(from, to, k / 30))[i]);
  const mirrored = (path) => [path, path.map(([x, y, z]) => [-x, y, z])];
  const near = [{ flat: [[-1, -0.05], [1, 1.15]] }];
  const wide = [{ flat: [[-1.3, 0.1], [1.3, 1.4]] }]; // 裏返すときに羽先が手前へ来るので、広めに見る
  const step = (id, turn, tilt, bounds, edges, guides) => ({
    id, turn, tilt, bounds, spacing: SPACING, faces: bounds, endFaces: bounds, paper, edges, guides,
    pose: (t) => assemble(pointsAt(id, t)), foldTime: 2.4,
  });

  // 前半は、持ち上げ始める形で終わる
  const restPose = assemble(pointsAt("lift", 0));
  const keyOfPaper = (p) => p.map((v) => Math.round(v * 1000) + 0).join();
  const restKey = (p, flap) => `${keyOfPaper(p)},${flap}`;
  const rest = new Map(paper.flatMap((poly, m) =>
    poly.map((p, k) => [restKey(p, triangles[m % triangles.length].flap), restPose[m][k]])));
  const base = butterflyBase({
    end: (p, flap) => rest.get(restKey(p, flap)), restPose, restPaper: paper, restEdges: () => edgesBefore, restSpacing: SPACING,
  });

  const half = (1 + HEAD_ROW / BUTTERFLY_ROWS) / 2;
  return {
    id: "butterfly",
    color: [0.45, 0.3, 0.62],
    pattern: { name: "asanoha", onBack: false, strength: 0.38, place: ([x, y]) => [(x + 1) / 2, (y + 1) / 2] },
    startTurn: 0,
    finishTurn: 160,
    finishTilt: 38,
    mesh: { vertices, triangles, assemble, pointsAt, paper },
    built: [
      ...base,
      step("lift", 0, 25, near, () => edgesBefore, {
        lines: [{ points: [[-half, half, 0.02], [half, half, 0.02]], valley: true }],
        arrows: [trace("lift", top, 0.05, 0.6)],
      }),
      step("tip", 0, 25, wide, (t) => (t > 0.01 ? edgesAfter : edgesBefore), { lines: [], arrows: [trace("tip", top, 0.05, 0.8)] }),
      step("wings", 180, 30, wide, () => edgesAfter, { lines: [], arrows: mirrored(trace("wings", wing, 0.05, 0.95)) }),
    ],
  };
})();
