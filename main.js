// 時刻 → 場面 の変換と、再生・書き出しの操作。
// 画面表示・静止画・動画はすべて同じ sceneAt() から作る。

// index.html?model=petal&lang=en のように、題材と言語を指定できる
const params = new URLSearchParams(location.search);
const MODEL = [KABUTO, PETAL, REVERSE, INFLATE, CRANE, RABBIT, BUTTERFLY].find((m) => m.id === params.get("model")) || CRANE;
const STEPS = buildModel(MODEL);

// 1手順の時間割(秒)
const GUIDE_START = 0.8; // ここまでに視点を移す
const FOLD_START = 1.9;
const FOLD_END = 3.5;
const HOLD_TIME = 0.5; // 折り終えてから次の手順まで
const STILL_TIME = 1.5; // 静止画に使う時刻
const FINISH_TIME = 3.5;
// 複雑な手順は foldTime(秒)でゆっくり動かせる
const foldEnd = (step) => FOLD_START + (step.foldTime || FOLD_END - FOLD_START);
const STARTS = STEPS.reduce((list, s) => [...list, list.at(-1) + foldEnd(s) + HOLD_TIME], [0]); // 最後は完成の場面
const TOTAL = STARTS.at(-1) + FINISH_TIME;
const FPS = 30;
const DEFAULT_TILT = 32;

const $ = (id) => document.getElementById(id);
const view = $("view");
const ctx = view.getContext("2d");
const state = { time: STILL_TIME, playing: false, recording: false, turn: 0, tilt: 0 }; // turn と tilt は、手順ごとの向きからのずれ

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
const radians = (deg) => (deg * Math.PI) / 180;
const stillTime = (index) => (index < STEPS.length ? STARTS[index] + STILL_TIME : TOTAL);
const stepIndex = (time) => STARTS.findLastIndex((start) => time >= start);

// 面の集まりがちょうど収まる視点
function frameFaces(faces) {
  const points = faces.flatMap((f) => f.flat);
  const range = (k) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))];
  const [x0, x1] = range(0);
  const [y0, y1] = range(1);
  return { center: [(x0 + x1) / 2, (y0 + y1) / 2], distance: 0.5 + 2.4 * Math.max((x1 - x0) * 0.6, y1 - y0) };
}

const frames = [...STEPS.map((s) => frameFaces(s.bounds || s.faces)), frameFaces(STEPS.at(-1).endFaces)];

function sceneAt(time, turnOffset = 0, tiltOffset = 0) {
  const index = stepIndex(time);
  const local = time - STARTS[index];
  const finished = index === STEPS.length;
  const built = STEPS[finished ? index - 1 : index];
  const fold = finished ? 1 : smooth((local - FOLD_START) / (foldEnd(built) - FOLD_START));

  const previousTurn = index > 0 ? STEPS[index - 1].turn || 0 : MODEL.startTurn || 0;
  const turn = finished ? MODEL.finishTurn : built.turn || 0;
  const tiltOf = (step) => step.tilt ?? DEFAULT_TILT;
  const previousTilt = tiltOf(STEPS[Math.max(0, index - 1)]);
  const tilt = finished ? MODEL.finishTilt ?? DEFAULT_TILT : tiltOf(built);
  const move = smooth(local / (finished ? 2 : GUIDE_START));
  const from = frames[Math.max(0, index - 1)];
  const to = frames[index];

  return {
    built,
    pose: poseStep(built, fold),
    edges: built.edges && built.edges(fold),
    color: MODEL.color,
    backColor: MODEL.backColor,
    light: MODEL.light,
    pattern: MODEL.pattern,
    paper: built.paper || built.faces.map((f) => f.paper),
    camera: {
      center: lerpPoint(from.center, to.center, move),
      distance: lerp(from.distance, to.distance, move),
      turn: radians(lerp(previousTurn, turn, move) + turnOffset),
      tilt: radians(Math.min(85, Math.max(-85, lerp(previousTilt, tilt, move) + tiltOffset))),
    },
    guideAlpha: finished ? 0 : clamp01((local - GUIDE_START) / 0.3) * clamp01((FOLD_START + 0.2 - local) / 0.3),
  };
}

// ---- 文字 ----

const languages = Object.keys(LOCALES);
const requested = [params.get("lang"), ...navigator.languages.map((l) => l.split("-")[0])];
let locale = LOCALES[requested.find((l) => languages.includes(l)) || "ja"];
let status = { key: "hint" };

const languageCode = () => languages.find((l) => LOCALES[l] === locale);
const fileId = (index) => `${MODEL.id}_${index < STEPS.length ? `step${index + 1}` : "finish"}`;

function stepText(index) {
  const texts = locale.models[MODEL.id];
  return index < STEPS.length ? texts.steps[STEPS[index].id] : texts.finish;
}

function stepLabel(index) {
  return index < STEPS.length ? `${index + 1} / ${STEPS.length}` : locale.models[MODEL.id].name;
}

function showStatus(key, values = {}) {
  status = { key, values };
  $("status").textContent = locale.ui[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

// 画面の文字をすべて、いまの言語で書き直す
function applyLocale() {
  const lang = languageCode();
  document.documentElement.lang = lang;
  document.title = `${locale.ui.title}: ${locale.models[MODEL.id].name}`;
  $("title").textContent = document.title;
  document.querySelectorAll("[data-text]").forEach((el) => { el.textContent = locale.ui[el.dataset.text]; });
  document.querySelectorAll("[data-label]").forEach((el) => el.setAttribute("aria-label", locale.ui[el.dataset.label]));
  document.querySelectorAll("[data-model]").forEach((el) => {
    el.textContent = locale.models[el.dataset.model].name;
    el.href = `?model=${el.dataset.model}&lang=${lang}`;
  });
  document.querySelectorAll("#steps button").forEach((button, i) => {
    button.querySelector("b").textContent = stepLabel(i);
    button.querySelector("span").textContent = stepText(i);
  });
  showStatus(status.key, status.values);
  render();
}

// 動画用の字幕(WebVTT)。各字幕の名前は、対応する静止画のファイル名と同じ
function makeSubtitles() {
  const stamp = (time) => new Date(Math.round(time * 1000)).toISOString().slice(11, 23);
  const cues = [...STEPS, null].map((_, i) => {
    const end = i < STEPS.length ? STARTS[i + 1] : TOTAL;
    return `${fileId(i)}\n${stamp(STARTS[i])} --> ${stamp(end)}\n${stepText(i)}\n`;
  });
  return `WEBVTT\n\n${cues.join("\n")}`;
}

function render() {
  drawScene(ctx, sceneAt(state.time, state.turn, state.tilt));
  $("seek").value = state.time;
  $("play").textContent = state.playing ? locale.ui.pause : locale.ui.play;
  const index = stepIndex(state.time);
  $("label").textContent = stepLabel(index);
  $("text").textContent = stepText(index);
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

// 3D表示が画面の外にはみ出していたら、見える所まで戻る
function showView() {
  const { top, bottom } = view.getBoundingClientRect();
  if (top >= 0 && bottom <= window.innerHeight) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  view.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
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
  makeStill(index).toBlob((blob) => download(blob, `${fileId(index)}.png`));
}

function setRecording(on) {
  state.recording = on;
  document.querySelectorAll("button, input, select").forEach((el) => { el.disabled = on; });
}

function saveVideo() {
  const type = ["video/mp4;codecs=avc1.64001F", "video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp9", "video/webm"]
    .find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!type) {
    showStatus("videoUnsupported");
    return;
  }
  Object.assign(state, { time: 0, playing: false, turn: 0, tilt: 0 });
  render();

  const stream = view.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 });
  const chunks = [];
  const finish = (statusKey) => {
    stream.getTracks().forEach((track) => track.stop());
    state.playing = false;
    setRecording(false);
    showStatus(statusKey);
    render();
  };
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onerror = () => finish("videoFailed");
  recorder.onstop = () => {
    if (!state.recording) return;
    download(new Blob(chunks, { type }), `${MODEL.id}.${type.includes("mp4") ? "mp4" : "webm"}`);
    finish("videoSaved");
  };
  recorder.onstart = () => play(() => setTimeout(() => recorder.state === "recording" && recorder.stop(), 300));
  setRecording(true);
  showStatus("recording", { seconds: Math.ceil(TOTAL) });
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
  $("subtitles").addEventListener("click", () => {
    download(new Blob([makeSubtitles()], { type: "text/vtt" }), `${MODEL.id}.${languageCode()}.vtt`);
  });

  for (const lang of languages) $("language").add(new Option(LOCALES[lang].language, lang));
  $("language").value = languageCode();
  $("language").addEventListener("change", (e) => {
    locale = LOCALES[e.target.value];
    applyLocale();
  });

  // 2回続けて押したら元の向きに戻す。指でも確実に効くよう、dblclick を使わず自分で数える
  // iPhone の Safari は touch-action だけでは2回タップの拡大が止まらない
  view.addEventListener("touchend", (e) => e.preventDefault(), { passive: false });
  let press = null;
  let lastTap = null;
  const near = (a, b) => a && Math.hypot(a.x - b.x, a.y - b.y) < 24;
  view.addEventListener("pointerdown", (e) => {
    view.setPointerCapture(e.pointerId);
    press = { x: e.clientX, y: e.clientY };
  });
  view.addEventListener("pointerup", (e) => {
    const tap = { x: e.clientX, y: e.clientY, time: e.timeStamp };
    if (!near(press, tap)) {
      lastTap = null;
    } else if (near(lastTap, tap) && tap.time - lastTap.time < 400) {
      lastTap = null;
      if (state.recording) return;
      Object.assign(state, { turn: 0, tilt: 0 });
      render();
    } else {
      lastTap = tap;
    }
  });
  view.addEventListener("pointermove", (e) => {
    if (!view.hasPointerCapture(e.pointerId) || state.recording) return;
    state.turn += e.movementX * 0.4;
    state.tilt = Math.min(120, Math.max(-120, state.tilt + e.movementY * 0.4));
    render();
  });

  for (let i = 0; i <= STEPS.length; i++) {
    const button = document.createElement("button");
    const image = document.createElement("img");
    image.src = makeStill(i).toDataURL();
    image.alt = "";
    button.append(image, document.createElement("b"), document.createElement("span"));
    button.addEventListener("click", () => {
      jump(stillTime(i));
      showView();
    });
    const item = document.createElement("li");
    item.append(button);
    $("steps").append(item);
  }
}

setupGL(MODEL.pattern);
setupControls();
applyLocale();
