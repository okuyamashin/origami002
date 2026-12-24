const SVG_NS = "http://www.w3.org/2000/svg";

// 紙の状態。座標は SVG の viewBox (0〜100) に合わせる。
const paper = {
  points: [[0, 0], [100, 0], [100, 100], [0, 100]],
};

function render() {
  const polygon = document.createElementNS(SVG_NS, "polygon");
  polygon.setAttribute("points", paper.points.map((p) => p.join(",")).join(" "));
  document.querySelector("#paper").replaceChildren(polygon);
}

render();
