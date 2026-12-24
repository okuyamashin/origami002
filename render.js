// 3D描画。面と輪郭は WebGL、折り線・矢印・文字はその上に 2D で重ねる。

const WIDTH = 1280;
const HEIGHT = 720;
const FOV = (28 * Math.PI) / 180;
const FONT = '"Hiragino Sans", "Yu Gothic", "Noto Sans JP", system-ui, sans-serif';
const INK = "#26282c";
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
    (y * f) / -z + 0.06, // 下の説明文のぶん、少し上に寄せる
    (far + near) / (far - near) + (2 * far * near) / ((far - near) * z),
  ];
}

function toScreen(camera, point) {
  const [x, y] = toNdc(camera, toView(camera, point));
  return [((x + 1) / 2) * WIDTH, ((1 - y) / 2) * HEIGHT];
}

function drawPaper(pose, camera, frontColor) {
  const data = [];
  const push = (p, color) => data.push(...p, ...color);

  for (const polygon of pose) {
    const view = polygon.map((p) => toView(camera, p));
    const [a, b, c] = view;
    const u = b.map((v, i) => v - a[i]);
    const w = c.map((v, i) => v - a[i]);
    let normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const length = Math.hypot(...normal);
    normal = normal.map((v) => v / length);
    // 最初に見えているのが紙の裏(白)
    const facing = normal.reduce((s, v, i) => s - v * a[i], 0) > 0 ? 1 : -1;
    const base = facing > 0 ? PAPER_BACK : frontColor;
    const light = [-0.35, 0.45, 0.82].reduce((s, v, i) => s + v * normal[i] * facing, 0);
    const color = base.map((v) => v * (0.72 + 0.3 * Math.max(0, light)));

    const ndc = view.map((p) => toNdc(camera, p));
    for (let i = 1; i < ndc.length - 1; i++) {
      for (const k of [0, i, i + 1]) push(ndc[k], color);
    }

    // 輪郭: 重なりの間隔より少しだけ手前に置いた細い帯
    const edge = facing > 0 ? [0.45, 0.46, 0.48] : frontColor.map((v) => v * 0.4);
    const lifted = view.map(([x, y, z]) => toNdc(camera, [x, y, z + THICKNESS * 0.4]));
    lifted.forEach((p, i) => {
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
  }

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

function drawCaption(ctx, label, text) {
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(label, 48, 70);
  ctx.textAlign = "center";
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText(text, WIDTH / 2, HEIGHT - 42);
}

function drawScene(ctx, scene) {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawPaper(scene.pose, scene.camera, scene.color);
  ctx.drawImage(gl.canvas, 0, 0);
  if (scene.guideAlpha > 0) drawGuides(ctx, scene.built, scene.camera, scene.guideAlpha);
  drawCaption(ctx, scene.label, scene.text);
}
