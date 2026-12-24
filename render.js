// 3D描画。面と輪郭は WebGL、折り線・矢印はその上に 2D で重ねる。
// 画像と動画を全言語で共用できるよう、ここでは文字を描かない。

const WIDTH = 1280;
const HEIGHT = 720;
const FOV = (28 * Math.PI) / 180;
const GUIDE = "#d6402b";
const BACKGROUND = "#e2dccd";
const PAPER_BACK = [0.97, 0.96, 0.93];

const gl = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT })
  .getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: true });

function setupGL() {
  if (!gl) throw new Error("このブラウザでは WebGL が使えません");
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, `attribute vec3 position; attribute vec3 color; varying vec3 c;
      void main() { c = color; gl_Position = vec4(position, 1.0); }`],
    [gl.FRAGMENT_SHADER, `precision mediump float; varying vec3 c;
      void main() { gl_FragColor = vec4(c, 1.0); }`],
  ];
  for (const [type, source] of shaders) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  ["position", "color"].forEach((name, i) => {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, i * 12);
  });
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
}

// camera: { center: [x, y], distance, turn, tilt } 角度はラジアン
function toView(camera, [px, py, pz]) {
  const x = px - camera.center[0];
  const y = py - camera.center[1];
  const x1 = x * Math.cos(camera.turn) + pz * Math.sin(camera.turn);
  const z1 = -x * Math.sin(camera.turn) + pz * Math.cos(camera.turn);
  return [
    x1,
    y * Math.cos(camera.tilt) + z1 * Math.sin(camera.tilt),
    -y * Math.sin(camera.tilt) + z1 * Math.cos(camera.tilt) - camera.distance,
  ];
}

function toNdc(camera, [x, y, z]) {
  const f = 1 / Math.tan(FOV / 2);
  const near = Math.max(0.1, camera.distance - 2.5);
  const far = camera.distance + 2.5;
  return [
    (x * f * HEIGHT) / WIDTH / -z,
    (y * f) / -z,
    (far + near) / (far - near) + (2 * far * near) / ((far - near) * z),
  ];
}

function toScreen(camera, point) {
  const [x, y] = toNdc(camera, toView(camera, point));
  return [((x + 1) / 2) * WIDTH, ((1 - y) / 2) * HEIGHT];
}

const LIGHT = [-0.35, 0.45, 0.82]; // 光の来る向き(左上の手前)

// edges[面][辺] が false の輪郭は描かない(しなりを表すための区切りなど)
function drawPaper(pose, camera, frontColor, edges, spacing = THICKNESS, backColor = PAPER_BACK, from = LIGHT) {
  const data = [];
  const push = (p, color) => data.push(...p, ...color);

  pose.forEach((polygon, index) => {
    const view = polygon.map((p) => toView(camera, p));
    const a = view[0];
    let normal = [0, 0, 0];
    for (let i = 1; i < view.length - 1; i++) {
      const u = view[i].map((v, k) => v - a[k]);
      const w = view[i + 1].map((v, k) => v - a[k]);
      normal = [
        normal[0] + u[1] * w[2] - u[2] * w[1],
        normal[1] + u[2] * w[0] - u[0] * w[2],
        normal[2] + u[0] * w[1] - u[1] * w[0],
      ];
    }
    const length = Math.hypot(...normal);
    normal = normal.map((v) => v / length);
    // 最初に見えているのが紙の裏(ふつうは白)
    const facing = normal.reduce((s, v, i) => s - v * a[i], 0) > 0 ? 1 : -1;
    const base = facing > 0 ? backColor : frontColor;
    const light = from.reduce((s, v, i) => s + v * normal[i] * facing, 0);
    const color = base.map((v) => v * (0.72 + 0.3 * Math.max(0, light)));

    const ndc = view.map((p) => toNdc(camera, p));
    for (let i = 1; i < ndc.length - 1; i++) {
      for (const k of [0, i, i + 1]) push(ndc[k], color);
    }

    // 輪郭: 重なりの間隔より少しだけ手前に置いた細い帯
    const edge = Math.min(...base) > 0.8 ? [0.45, 0.46, 0.48] : base.map((v) => v * 0.4);
    const lifted = view.map(([x, y, z]) => toNdc(camera, [x, y, z + spacing * 0.4]));
    lifted.forEach((p, i) => {
      if (edges && !edges[index][i]) return;
      const q = lifted[(i + 1) % lifted.length];
      const dx = (q[0] - p[0]) * WIDTH;
      const dy = (q[1] - p[1]) * HEIGHT;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) return;
      const ox = ((-dy / len) * 1.6) / WIDTH;
      const oy = ((dx / len) * 1.6) / HEIGHT;
      const corner = (r, s) => [r[0] + s * ox, r[1] + s * oy, r[2]];
      for (const v of [corner(p, 1), corner(p, -1), corner(q, 1), corner(q, 1), corner(p, -1), corner(q, -1)]) {
        push(v, edge);
      }
    });
  });

  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.TRIANGLES, 0, data.length / 6);
}

function strokePath(ctx, points, dash) {
  ctx.save();
  ctx.setLineDash(dash);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [color, width] of [["rgba(255,255,255,0.85)", 8], [GUIDE, 3.5]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach((p) => ctx.lineTo(...p));
    ctx.stroke();
  }
  ctx.restore();
}

// 1本の折り線で折る手順の、折り線と矢印(3D座標)
function foldGuides(built, camera) {
  const seenFromBack = Math.cos(camera.turn) < 0;
  const valley = (built.dir > 0) !== seenFromBack;
  const surfaceZ = built.axisZ;
  const lines = [];
  const arrows = [];

  built.folds.forEach((fold, i) => {
    const [a, b] = fold.line;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const moving = built.faces.filter((f) => f.moving === i);
    const along = moving.flatMap((f) => f.flat)
      .filter((p) => Math.abs(lineDistance(fold.line, p)) < EPS)
      .map((p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len);
    const at = (s) => [...lerpPoint(a, b, s / len), surfaceZ];
    lines.push({ points: [at(Math.min(...along)), at(Math.max(...along))], valley });

    const from = moving.map((f) => paperToFlat(f, fold.arrow || fold.grab)).find(Boolean);
    arrows.push(Array.from({ length: 31 }, (_, k) => {
      const angle = Math.PI * lerp(0.04, 0.88, k / 30);
      const [x, y, z] = rotateAboutFold(built, i, [...from, surfaceZ], angle);
      return [x, y, surfaceZ + (z - surfaceZ) * 0.25];
    }));
  });
  return { lines, arrows };
}

function drawGuides(ctx, built, camera, alpha) {
  const { lines, arrows } = built.guides || foldGuides(built, camera);
  const project = (p) => toScreen(camera, p);
  ctx.save();
  ctx.globalAlpha = alpha;
  // 谷折りは破線、山折りは一点鎖線
  for (const { points, valley } of lines) {
    strokePath(ctx, points.map(project), valley ? [14, 11] : [16, 10, 1, 10]);
  }
  for (const arrow of arrows) {
    const path = arrow.map(project);
    strokePath(ctx, path, []);
    const tip = path.at(-1);
    const before = path.at(-4);
    const heading = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
    const wing = (r) => [tip[0] + 22 * Math.cos(heading + r), tip[1] + 22 * Math.sin(heading + r)];
    strokePath(ctx, [wing(2.6), tip, wing(-2.6)], []);
  }
  ctx.restore();
}

function drawScene(ctx, scene) {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawPaper(scene.pose, scene.camera, scene.color, scene.edges, scene.built.spacing, scene.backColor, scene.light);
  ctx.drawImage(gl.canvas, 0, 0);
  if (scene.guideAlpha > 0) drawGuides(ctx, scene.built, scene.camera, scene.guideAlpha);
}
