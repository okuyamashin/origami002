// 蝶の試作(手順7〜9)で使う、紙の三角形メッシュ。
//
// 紙は正方形 [-1, 1] x [-1, 1]。三角にたたみ、頂点(紙の中心 O)を下に向けた形から始まる。
// 紙はどこも2枚ずつ重なって動き、左右も対称なので、横の三角形 O-(1,1)-(1,-1) だけを扱う。
//   前: py >= 0。先の (1, 1) が前羽になる      後ろ: py < 0。先の (1, -1) が後ろ羽になる
// たたんだ状態では、紙の点 (px, py) は (|py|, px) に重なる。上のふちの真ん中が Q = (0, 1)

const BUTTERFLY_ROWS = 20; // 紙の中心からふちまでの分け方
const HEAD_ROW = 3; // 紙の中心からここまでが頭になる
const ROLL_ROWS = [13, 12, 11, 10]; // 持ち上げるときに丸く曲がる所

function buildButterflyMesh() {
  const n = BUTTERFLY_ROWS;
  const vertices = [];
  const ids = new Map();
  for (const side of [1, -1]) for (let j = 0; j <= n; j++) for (let i = side > 0 ? 0 : 1; i <= j; i++) {
    const [x, y] = [i / n, j / n];
    // 後ろの紙の先は、頂点に合わせて折ってある(x + y = 1 が折り線)
    const folded = side < 0 && i + j > n;
    ids.set(`${i * side},${j}`, vertices.length);
    vertices.push({ paper: [y, x * side], flat: folded ? [1 - y, 1 - x] : [x, y], i, j, side: i ? side : 0, folded });
  }
  const at = (side, i, j) => ids.get(`${i * side},${j}`);

  const triangles = [];
  for (const side of [1, -1]) for (let j = 0; j < n; j++) for (let i = 0; i <= j; i++) {
    const add = (...corners) => triangles.push({
      ids: corners.map(([a, b]) => at(side, a, b)), front: side > 0,
      flap: side < 0 && corners.every(([a, b]) => a + b >= n), head: corners.every(([, b]) => b <= HEAD_ROW),
    });
    // 向きは、たたむ前の (x, y) で反時計回り
    if (i < j) add([i, j], [i + 1, j], [i, j + 1]);
    if (i < j) add([i + 1, j], [i + 1, j + 1], [i, j + 1]);
    else add([i, j], [i + 1, j + 1], [i, j + 1]);
  }
  return { vertices, triangles, at };
}
