// 仕上げ(羽を広げて胴をふくらませる)で使う、紙の三角形メッシュ。
//
// 前後・左右が対称なので、左手前の4分の1(開いた紙の三角形 O-B-L)だけを扱う。
// 首・尾・頭は中割り折りで、「折り線を通り z 方向に平行な平面での鏡像」と同じ形になる。
// そのため、ここでは脚をまっすぐ伸ばしたまま扱い、表示のときに鏡映する。

const NARROW = Math.tan(Math.PI / 16); // 脚を細くした折り線の傾き
// 羽を倒す折り線の高さ。脚を細くした折り線が胴の上のふちと交わる所で、
// これより低いと、外側へ折り返した紙が羽に重なっていて倒せない
const WING_Y = -NARROW / (1 + NARROW);
const WING_OPEN = (102 * Math.PI) / 180; // 羽を倒す角度。紙がつり合って落ち着く角度に合わせてある
const CORNER_Y = Math.hypot(P, 1 - P) - 1; // 折り返した角 P がくる高さ
const HEAD_V = -0.83; // 頭の折り線が中心線と交わる高さ(脚を伸ばした状態)
const HEAD_ANGLE = (50 * Math.PI) / 180;

const NECK_LINE = [[0, REVERSE_V], [-Math.sin(TIP_ANGLE), REVERSE_V - Math.cos(TIP_ANGLE)]];
const HEAD_LINE = [[0, HEAD_V], [-Math.sin(HEAD_ANGLE), HEAD_V - Math.cos(HEAD_ANGLE)]];

function buildInflateMesh() {
  const level = (y) => [[0, y], [-1, y]];
  const slant = (x) => [[0, -1], [x, 0]];
  const lines = [
    level(WING_Y), NECK_LINE, HEAD_LINE,
    // ここから下は、紙がしなれるように細かくするための線
    ...[-0.08, CORNER_Y, -P, -0.45, -0.6, -0.72, 0, 0.2].map(level),
    slant(-NARROW / 2),
  ];

  const base = narrowedBirdBase();
  const isFront = (f) => f.paper.reduce((s, p) => s + p[1], 0) < 0;
  const front = base.filter(isFront);
  const lowest = Math.min(...front.map((f) => f.layer));
  let cells = front.map((f, source) => ({ ...f, source, ply: f.layer - lowest + 0.5 }))
    .map((f) => clipFace(f, [[0, -1], [0, 1]], 1)).filter(Boolean);
  for (const line of lines) {
    cells = cells.flatMap((c) => [clipFace(c, line, 1), clipFace(c, line, -1)].filter(Boolean));
  }

  // 同じ紙の点を1つの頂点にまとめる
  const vertices = [];
  const vertexAt = (paper, flat) => {
    let i = vertices.findIndex((v) => Math.hypot(v.paper[0] - paper[0], v.paper[1] - paper[1]) < 1e-5);
    if (i < 0) i = vertices.push({ paper, flat }) - 1;
    return i;
  };
  for (const c of cells) c.ids = c.paper.map((p, k) => vertexAt(p, c.flat[k]));

  // 隣の面の頂点が辺の途中にあれば、そこにも頂点を置いて継ぎ目をそろえる
  for (const c of cells) {
    c.ids = c.ids.flatMap((a, k) => {
      const b = c.ids[(k + 1) % c.ids.length];
      const [p, q] = [vertices[a].paper, vertices[b].paper];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const along = (r) => ((r[0] - p[0]) * (q[0] - p[0]) + (r[1] - p[1]) * (q[1] - p[1])) / len;
      const between = vertices.map((v, i) => i).filter((i) => i !== a && i !== b
        && Math.abs(cross2(p, q, vertices[i].paper)) / len < 1e-6
        && along(vertices[i].paper) > 1e-6 && along(vertices[i].paper) < len - 1e-6);
      return [a, ...between.sort((i, j) => along(vertices[i].paper) - along(vertices[j].paper))];
    });
  }

  const triangles = [];
  for (const c of cells) {
    const center = (key) => [0, 1].map((k) => c.ids.reduce((s, i) => s + vertices[i][key][k], 0) / c.ids.length);
    const [px, py] = center("paper");
    const [, fy] = center("flat");
    const middle = center("flat");
    const info = {
      ply: c.ply,
      source: c.source,
      wing: py < -P && px < -py && fy > WING_Y,
      neck: lineDistance(NECK_LINE, middle) * lineDistance(NECK_LINE, [0, -1]) > 0,
      head: lineDistance(HEAD_LINE, middle) * lineDistance(HEAD_LINE, [0, -1]) > 0,
    };
    if (c.ids.length === 3) triangles.push({ ids: c.ids, ...info });
    else {
      const m = vertices.push({ paper: [px, py], flat: middle }) - 1;
      c.ids.forEach((a, k) => triangles.push({ ids: [a, c.ids[(k + 1) % c.ids.length], m], ...info }));
    }
  }
  return { vertices, triangles };
}

// 首と尾の各頂点が、重なったうちのいちばん内側の紙のどこにあるか(3頂点と重み)。首と尾以外は null
function neckSheets(vertices, triangles) {
  return vertices.map(({ flat: p }, i) => {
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
}
