// かぶとの折り順。座標は、ひし形に置いた紙の中心が原点、角が (±1, 0) と (0, ±1)。
//   id:    手順の名前。説明文は locales/ の同じ名前の項目に書く
//   line:  折り線(その時点の畳んだ形の上の2点)
//   grab:  つまんで動かす点(開いた紙の上の座標)
//   arrow: 矢印の始点を grab と変えたいときに指定(開いた紙の上の座標)
//   back:  奥へ折る   turn: 見る向き(度)
const TOP = [0, 1];
const BOTTOM = [0, -1];
const LEFT = [-1, 0];
const RIGHT = [1, 0];

const KABUTO = {
  id: "kabuto",
  paper: [RIGHT, TOP, LEFT, BOTTOM],
  color: [0.16, 0.36, 0.62],
  pattern: { name: "kikko", onBack: false, strength: 0.42, place: diamondToSquare },
  finishTurn: 360,
  steps: [
    {
      id: "triangle",
      folds: [{ line: [[-1, 0], [1, 0]], grab: TOP }],
    },
    {
      id: "corners",
      folds: [
        { line: [[0, 0], [-0.5, -0.5]], grab: LEFT },
        { line: [[0, 0], [0.5, -0.5]], grab: RIGHT },
      ],
    },
    {
      id: "flapsUp",
      folds: [
        { line: [[-0.5, -0.5], [0, -0.5]], grab: LEFT, arrow: [-0.8, 0.15] },
        { line: [[0, -0.5], [0.5, -0.5]], grab: RIGHT, arrow: [0.8, 0.15] },
      ],
    },
    {
      id: "horns",
      folds: [
        { line: [[0, -0.5], [-0.18, -0.18]], grab: LEFT },
        { line: [[0, -0.5], [0.18, -0.18]], grab: RIGHT },
      ],
    },
    {
      id: "frontUp",
      folds: [{ line: [[-0.5, -0.6], [0.5, -0.6]], grab: TOP }],
    },
    {
      id: "brim",
      folds: [{ line: [[-0.5, -0.5], [0.5, -0.5]], grab: [0, 0.6] }],
    },
    {
      id: "backUp",
      back: true,
      turn: 180,
      folds: [{ line: [[-0.5, -0.5], [0.5, -0.5]], grab: BOTTOM }],
    },
  ],
};
