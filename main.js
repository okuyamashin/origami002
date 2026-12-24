// 時刻 → 場面 の変換と、再生・書き出しの操作。
// 画面表示・静止画・動画はすべて同じ sceneAt() から作る。

// index.html?model=petal で花弁折りの試作を開く
const MODEL = new URLSearchParams(location.search).get("model") === "petal" ? PETAL : KABUTO;
const STEPS = buildModel(MODEL);

// 1手順の時間割(秒)
const GUIDE_START = 0.8; // ここまでに視点を移す
const FOLD_START = 1.9;
const FOLD_END = 3.5;
const STEP_TIME = 4;
const STILL_TIME = 1.5; // 静止画に使う時刻
const FINISH_TIME = 3.5;
const TOTAL = STEPS.length * STEP_TIME + FINISH_TIME;
const FPS = 30;
const DEFAULT_TILT = 32;

const $ = (id) => document.getElementById(id);
const view = $("view");
const ctx = view.getContext("2d");
const state = { time: STILL_TIME, playing: false, recording: false, turn: 0, tilt: DEFAULT_TILT };

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
const radians = (deg) => (deg * Math.PI) / 180;
const stillTime = (index) => (index < STEPS.length ? index * STEP_TIME + STILL_TIME : TOTAL);
const stepIndex = (time) => Math.min(STEPS.length, Math.floor(time / STEP_TIME));

// 面の集まりがちょうど収まる視点
function frameFaces(faces) {
  const points = faces.flatMap((f) => f.flat);
  const range = (k) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))];
  const [x0, x1] = range(0);
  const [y0, y1] = range(1);
  return { center: [(x0 + x1) / 2, (y0 + y1) / 2], distance: 0.5 + 2.4 * Math.max((x1 - x0) * 0.6, y1 - y0) };
}

const frames = [...STEPS.map((s) => frameFaces(s.bounds || s.faces)), frameFaces(STEPS.at(-1).endFaces)];

function sceneAt(time, turnOffset = 0, tilt = DEFAULT_TILT) {
  const index = stepIndex(time);
  const local = time - index * STEP_TIME;
  const finished = index === STEPS.length;
  const built = STEPS[finished ? index - 1 : index];
  const fold = finished ? 1 : smooth((local - FOLD_START) / (FOLD_END - FOLD_START));

  const previousTurn = index > 0 ? STEPS[index - 1].turn || 0 : 0;
  const turn = finished ? MODEL.finishTurn : built.turn || 0;
  const move = smooth(local / (finished ? 2 : GUIDE_START));
  const from = frames[Math.max(0, index - 1)];
  const to = frames[index];

  return {
    built,
    pose: poseStep(built, fold),
    color: MODEL.color,
    camera: {
      center: lerpPoint(from.center, to.center, move),
      distance: lerp(from.distance, to.distance, move),
      turn: radians(lerp(previousTurn, turn, move) + turnOffset),
      tilt: radians(tilt),
    },
    guideAlpha: finished ? 0 : clamp01((local - GUIDE_START) / 0.3) * clamp01((FOLD_START + 0.2 - local) / 0.3),
    label: finished ? MODEL.name : `${index + 1} / ${STEPS.length}`,
    text: finished ? MODEL.finish : built.title,
  };
}

function render() {
  drawScene(ctx, sceneAt(state.time, state.turn, state.tilt));
  $("seek").value = state.time;
  $("play").textContent = state.playing ? "一時停止" : "再生";
  const index = stepIndex(state.time);
  document.querySelectorAll("#steps button").forEach((button, i) => {
    if (i === index) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
}

// ---- 再生 ----

function play(onEnd) {
  if (state.time >= TOTAL) state.time = 0;
  state.playing = true;
  let last = performance.now();
  const tick = (now) => {
    if (!state.playing) return;
    state.time = Math.min(TOTAL, state.time + Math.max(0, now - last) / 1000);
    last = now;
    if (state.time >= TOTAL) state.playing = false;
    render();
    if (state.playing) requestAnimationFrame(tick);
    else if (onEnd) onEnd();
  };
  requestAnimationFrame(tick);
}

function jump(time) {
  state.playing = false;
  state.time = time;
  render();
}

// ---- 書き出し ----

function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function makeStill(index) {
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  drawScene(canvas.getContext("2d"), sceneAt(stillTime(index)));
  return canvas;
}

function saveStill() {
  const index = stepIndex(state.time);
  const name = index < STEPS.length ? `手順${index + 1}` : "完成";
  makeStill(index).toBlob((blob) => download(blob, `${MODEL.name}_${name}.png`));
}

function setRecording(on) {
  state.recording = on;
  document.querySelectorAll("button, input").forEach((el) => { el.disabled = on; });
}

function saveVideo() {
  const type = ["video/mp4;codecs=avc1.64001F", "video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp9", "video/webm"]
    .find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!type) {
    $("status").textContent = "このブラウザは動画の書き出しに対応していません。";
    return;
  }
  Object.assign(state, { time: 0, playing: false, turn: 0, tilt: DEFAULT_TILT });
  render();

  const stream = view.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 });
  const chunks = [];
  const finish = (message) => {
    stream.getTracks().forEach((track) => track.stop());
    state.playing = false;
    setRecording(false);
    $("status").textContent = message;
    render();
  };
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onerror = () => finish("動画の書き出しに失敗しました。");
  recorder.onstop = () => {
    if (!state.recording) return;
    download(new Blob(chunks, { type }), `${MODEL.name}.${type.includes("mp4") ? "mp4" : "webm"}`);
    finish("動画を保存しました。");
  };
  recorder.onstart = () => play(() => setTimeout(() => recorder.state === "recording" && recorder.stop(), 300));
  setRecording(true);
  $("status").textContent = `録画中です(約${Math.ceil(TOTAL)}秒)。このタブを開いたままにしてください。`;
  recorder.start();
}

// ---- 画面 ----

function setupControls() {
  $("seek").max = TOTAL;
  $("seek").addEventListener("input", (e) => jump(Number(e.target.value)));
  $("play").addEventListener("click", () => {
    if (state.playing) jump(state.time);
    else play();
  });
  $("prev").addEventListener("click", () => jump(stillTime(Math.max(0, stepIndex(state.time) - 1))));
  $("next").addEventListener("click", () => jump(stillTime(Math.min(STEPS.length, stepIndex(state.time) + 1))));
  $("still").addEventListener("click", saveStill);
  $("video").addEventListener("click", saveVideo);

  view.addEventListener("pointerdown", (e) => view.setPointerCapture(e.pointerId));
  view.addEventListener("pointermove", (e) => {
    if (!view.hasPointerCapture(e.pointerId) || state.recording) return;
    state.turn += e.movementX * 0.4;
    state.tilt = Math.min(85, Math.max(-85, state.tilt + e.movementY * 0.4));
    render();
  });
  view.addEventListener("dblclick", () => {
    if (state.recording) return;
    Object.assign(state, { turn: 0, tilt: DEFAULT_TILT });
    render();
  });

  for (let i = 0; i <= STEPS.length; i++) {
    const button = document.createElement("button");
    const image = document.createElement("img");
    image.src = makeStill(i).toDataURL();
    image.alt = i < STEPS.length ? `手順${i + 1}: ${STEPS[i].title}` : MODEL.finish;
    button.append(image);
    button.addEventListener("click", () => jump(stillTime(i)));
    const item = document.createElement("li");
    item.append(button);
    $("steps").append(item);
  }
}

document.title = `折り紙: ${MODEL.name}`;
$("title").textContent = document.title;
setupGL();
setupControls();
render();
