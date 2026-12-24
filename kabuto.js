// かぶとの折り順。座標は、ひし形に置いた紙の中心が原点、角が (±1, 0) と (0, ±1)。
//   line:  折り線(その時点の畳んだ形の上の2点)
//   grab:  つまんで動かす点(開いた紙の上の座標)
//   arrow: 矢印の始点を grab と変えたいときに指定(開いた紙の上の座標)
//   back:  奥へ折る   turn: 見る向き(度)
const TOP = [0, 1];
const BOTTOM = [0, -1];
const LEFT = [-1, 0];
const RIGHT = [1, 0];

const KABUTO = {
  name: "かぶと",
  paper: [RIGHT, TOP, LEFT, BOTTOM],
  color: [0.16, 0.36, 0.62],
  finish: "かぶとのできあがり",
  finishTurn: 360,
  steps: [
    {
      title: "上の角を下の角に合わせて、三角に折る",
      folds: [{ line: [[-1, 0], [1, 0]], grab: TOP }],
    },
    {
      title: "左右の角を、下の角に合わせて折る",
      folds: [
        { line: [[0, 0], [-0.5, -0.5]], grab: LEFT },
        { line: [[0, 0], [0.5, -0.5]], grab: RIGHT },
      ],
    },
    {
      title: "手前の2枚を、上の角に合わせて折り上げる",
      folds: [
        { line: [[-0.5, -0.5], [0, -0.5]], grab: LEFT, arrow: [-0.8, 0.15] },
        { line: [[0, -0.5], [0.5, -0.5]], grab: RIGHT, arrow: [0.8, 0.15] },
      ],
    },
    {
      title: "先を外側へ折って、つのを作る",
      folds: [
        { line: [[0, -0.5], [-0.18, -0.18]], grab: LEFT },
        { line: [[0, -0.5], [0.18, -0.18]], grab: RIGHT },
      ],
    },
    {
      title: "下の角を、手前の1枚だけ折り上げる",
      folds: [{ line: [[-0.5, -0.6], [0.5, -0.6]], grab: TOP }],
    },
    {
      title: "ふちを、もう一度折り上げる",
      folds: [{ line: [[-0.5, -0.5], [0.5, -0.5]], grab: [0, 0.6] }],
    },
    {
      title: "裏返して、残りの1枚を折り上げる",
      back: true,
      turn: 180,
      folds: [{ line: [[-0.5, -0.5], [0.5, -0.5]], grab: BOTTOM }],
    },
  ],
};
