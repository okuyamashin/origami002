// 花弁折り。正方基本形(鶴の途中の形)の手前の角を持ち上げ、左右をひらいて細長くつぶす。
//
// 折り線の集まる点 P のまわりでは、4つの方向
//   h: 上の折り線   b: 持ち上げる角 B   m: 横の角 M   l: 動かない内側の角 L
// の隣どうしの角度がすべて 67.5 度。h と l は動かず、b は h のまわりを回る。
// b の角度を決めると、b と l の両方に 67.5 度をなす m が決まるので、
// 紙を伸ばさずに動かせる(自由度1の球面リンク)。

const P = 1 - Math.SQRT1_2; // P は (±P, -P)
const PETAL_ANGLE = (67.5 * Math.PI) / 180;

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];

// 進み具合 t (0〜1) での、左側の角の位置(厚みなし)。右側は左右対称
function petalPoints(t) {
  // t = 0 では b と l が重なり m が定まらないので、ごくわずかに開いた位置を使う
  const theta = Math.PI * Math.max(t, 1e-7);
  const c = Math.cos(PETAL_ANGLE);
  const s = Math.sin(PETAL_ANGLE);
  const b = [c, -s * Math.cos(theta), s * Math.sin(theta)];
  const l = [c, -s, 0];
  const p = [-P, -P, 0];

  // m = α(b + l) + β(b × l)。もう一方の符号は、横の角が動かない別の解
  const alpha = c / (1 + dot(b, l));
  const normal = cross3(b, l);
  const length = Math.hypot(...normal);
  const beta = Math.sqrt(Math.max(0, 1 - 2 * alpha * c)) / length;
  const m = b.map((v, i) => alpha * (v + l[i]) - beta * normal[i]);

  return {
    P: p,
    M: p.map((v, i) => v + P * m[i]),
    B: [0, -P - Math.SQRT1_2 * Math.cos(theta), Math.SQRT1_2 * Math.sin(theta)],
  };
}

// 開いた紙の上での位置と、名前。左右は "L" / "R" を後ろにつける
const PETAL_PAPER = {
  O: [0, 0], B: [0, -1], T: [0, 1],
  LL: [1, 0], ML: [0.5, -0.5], NL: [0.5, 0.5], PL: [P, -P],
  LR: [-1, 0], MR: [-0.5, -0.5], NR: [-0.5, 0.5], PR: [-P, -P],
};

function petalPositions(t) {
  const { P: p, M: m, B: b } = petalPoints(t);
  const mirror = ([x, y, z]) => [-x, y, z];
  return {
    O: [0, 0, 0], B: b, T: [0, -1, 0],
    LL: [0, -1, 0], ML: m, NL: [-0.5, -0.5, 0], PL: p,
    LR: [0, -1, 0], MR: mirror(m), NR: [0.5, -0.5, 0], PR: mirror(p),
  };
}

// [角の名前, 折る前の重なり順, 折ったあとの重なり順]
const PETAL_FACES = [
  [["O", "NL", "T", "NR"], 0, 0],
  [["O", "LL", "NL"], 1, 1],
  [["O", "LR", "NR"], 1, 1],
  [["O", "PL", "LL"], 2, 2],
  [["O", "PR", "LR"], 2, 2],
  [["PL", "ML", "LL"], 2, 5],
  [["PR", "MR", "LR"], 2, 5],
  [["O", "PL", "PR"], 3, 3],
  [["PL", "PR", "B"], 3, 4],
  [["PL", "ML", "B"], 3, 5],
  [["PR", "MR", "B"], 3, 5],
].map(([names, start, end]) => {
  // 紙の表裏を判定できるよう、開いた紙の上で反時計まわりにそろえる
  const ccw = area2(names.map((n) => PETAL_PAPER[n])) > 0;
  return { names: ccw ? names : [...names].reverse(), start, end };
});

const petalFlat = (t, layer) => PETAL_FACES.map((f) => ({
  paper: f.names.map((n) => PETAL_PAPER[n]),
  flat: f.names.map((n) => petalPositions(t)[n].slice(0, 2)),
  layer: f[layer],
}));

function petalPose(t, thickness = THICKNESS) {
  const positions = petalPositions(t);
  return PETAL_FACES.map((f) => {
    const z = lerp(f.start, f.end, t) * thickness;
    return f.names.map((n) => [positions[n][0], positions[n][1], positions[n][2] + z]);
  });
}

// 角 name が t0 から t1 まで動く道すじ
function petalPath(name, t0, t1) {
  return Array.from({ length: 31 }, (_, i) => petalPositions(lerp(t0, t1, i / 30))[name]);
}

// 動きの t0〜t1 の区間を、1つの手順にする
function petalStep(title, t0, t1, turn, guides) {
  return {
    title,
    turn,
    faces: petalFlat(0, "start"),
    endFaces: petalFlat(1, "end"),
    bounds: [...petalFlat(0, "start"), ...petalFlat(1, "end")],
    pose: (t) => petalPose(lerp(t0, t1, t)),
    guides,
  };
}

const onTop = ([x, y]) => [x, y, 3.5 * THICKNESS];

const PETAL = {
  name: "花弁折り",
  color: [0.16, 0.36, 0.62],
  finish: "花弁折りのできあがり",
  finishTurn: 0,
  built: [
    petalStep("手前の1枚の角を持ち上げ、左右をひらく", 0, 0.5, 0, {
      lines: [
        { points: [[-P, -P], [P, -P]].map(onTop), valley: true },
        { points: [[-P, -P], [0, -1]].map(onTop), valley: false },
        { points: [[P, -P], [0, -1]].map(onTop), valley: false },
      ],
      arrows: [petalPath("B", 0.02, 0.45)],
    }),
    petalStep("角を上まで倒しながら、左右を中心に寄せてつぶす", 0.5, 1, 32, {
      lines: [],
      arrows: [petalPath("B", 0.53, 0.95), petalPath("ML", 0.53, 0.93), petalPath("MR", 0.53, 0.93)],
    }),
  ],
};
