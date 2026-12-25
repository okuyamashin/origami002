// うさぎの歌「一枚の紙から、うさぎ」の動画を作る。
//   node song/make-song.mjs            動画と字幕を作る
//   node song/make-song.mjs 12.8 81.3  指定した時刻(秒)の絵だけを作って確かめる
// 必要なもの: Google Chrome、ffmpeg、../suno001/usagi の音源と Gemini の動画
//
// model.html の sceneAt() を使い、歌の時刻に合わせた1コマずつを描く。録画ではないので、コマ落ちしない。

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.resolve(HERE, "../../suno001/usagi");
const SONG = path.join(SOURCE, "一枚の紙から、うさぎ.wav");
const RUNNING = path.join(SOURCE, "gemini_generated_video_1f4683f5.mp4");

const FPS = 48; // Gemini の動画(24)のちょうど2倍。どちらの動きもなめらかになる
const SONG_END = 123.2;
const RUN_START = 112.8; // Gemini の動画の始まり。はじめの0.4秒は止まっているので、そこで重ねる
const CROSSFADE = 0.4;
const DRAW_END = RUN_START + CROSSFADE + 0.1;
const WORKERS = 5;

// 手順ごとの [手順の始まり, 折り始め, 折り終わり, [途中の時刻, そのときの折りの進み]]
// 途中の時刻は、折り目を付けきった所や、ひらききった所など、動きがいったん止まる点に置く
const STEP_TIMES = [
  [10.2, 11.8, 14.6, [13.2, 0.5]], // 縦半分に折って/折り目をつけて戻しましょう
  [14.8, 16.9, 19.5, [18.2, 0.5]], // 下のふたつの角を/中心に折って また戻す
  [20.0, 22.0, 24.3], // 右と左の辺を真ん中の線に
  [24.7, 26.2, 29.1, [27.7, 0.5]], // 下の辺を真ん中まで折り上げたら/また戻す
  [29.3, 31.2, 34.5], // 袋をひらき、角を引き上げ、三角につぶす
  [35.1, 36.5, 40.4], // 引き上げた角を手前に倒し、下の三角は裏側へ
  [40.8, 42.6, 45.2], // 細く折ったら耳になる
  [45.7, 48.0, 50.2], // 上の部分を折り下げる
  [50.5, 52.3, 54.2], // 先っぽを少しだけ折って
  [55.3, 57.0, 63.5, [59.6, 0.62]], // 右半分を左に重ね/背中を上に向けましょう
  [73.6, 75.3, 78.4], // 首の両側をななめに折って、頭を引き起こす
  [78.7, 79.5, 83.1, [81.3, 0.55]], // お尻をひらいて/押し込んで
  [83.3, 84.5, 88.5, [86.2, 0.55]], // もう一度ひらいたら/中の角を折り返し足を作る
  [88.8, 90.3, 93.5, [92.0, 0.5]], // 根元から外に折って/少し戻す
  [93.7, 94.6, 102.2, [97.6, 0.5]], // 耳をひらいて色を見せ/足を広げて立たせましょう
];
const FINISH_START = 103;
// 折らない間は、作品をゆっくり1回転させる: 歌い出し、間奏、できあがり
const SPINS = [[0.8, 9.8], [64.2, 73.4], [104.6, 111.6]];

const LYRICS = [
  [1.2, 5.4, "一枚の紙から\nうさぎを作ろう"],
  [10.6, 14.6, "たて半分に折って\n折り目をつけて戻しましょう"],
  [14.7, 19.7, "下のふたつの角を\n中心に折って　また戻す"],
  [20.2, 24.5, "右と左の辺を\n真ん中の線に合わせましょう"],
  [24.9, 29.2, "下の辺を真ん中まで\n折り上げたら　また戻す"],
  [29.2, 34.9, "下のふたつの袋をひらき\n角を引き上げ　三角につぶす"],
  [35.7, 40.7, "引き上げた角を手前に倒し\n下の三角は裏側へ"],
  [40.8, 45.6, "右と左の角を真ん中へ\n細く折ったら　耳になる"],
  [45.7, 50.4, "左右の角が出会うところで\n上の部分を折り下げる"],
  [50.4, 55.2, "いちばん上の先っぽを\n少しだけ折って　鼻になる"],
  [55.3, 64.2, "右半分を左に重ね\n背中を上に向けましょう"],
  [73.8, 78.7, "首の両側をななめに折って\n頭をそっと引き起こす"],
  [78.7, 83.3, "お尻をひらいて　後ろの角を\n首の下まで押し込んで"],
  [83.3, 88.7, "もう一度お尻をひらいたら\n中の角を折り返し　足を作る"],
  [88.8, 93.6, "ふたつの耳を根元から\n外に折って　少し戻す"],
  [93.6, 102.6, "耳をひらいて　色を見せ\n足を広げて立たせましょう"],
  [103.3, 108.1, "はさみも使わず\nのりも使わず"],
  [108.1, 112.3, "一枚の紙から\nうさぎのできあがり"],
];

// ページの中で動かす。歌の時刻から、折りの時刻と回転を決めて描く
function installSong(table, finishStart, spins) {
  if (table.length !== STEPS.length) throw new Error("手順の数が合いません");
  // smooth() の逆。折りの進みから、時間の割合を求める
  const unsmooth = (f) => 0.5 - Math.sin(Math.asin(1 - 2 * f) / 3);
  const anchors = [[0, 0]];
  table.forEach(([start, foldStart, foldStop, middle], i) => {
    const length = foldEnd(STEPS[i]) - FOLD_START;
    const at = (local) => STARTS[i] + local;
    anchors.push([start, at(0)], [foldStart, at(FOLD_START)]);
    if (middle) anchors.push([middle[0], at(FOLD_START + unsmooth(middle[1]) * length)]);
    const next = table[i + 1] ? table[i + 1][0] : finishStart;
    // 次の手順まで、折り終えた形のまま待つ
    anchors.push([foldStop, at(FOLD_START + length)], [next - 1e-6, at(FOLD_START + length)]);
  });
  anchors.push([finishStart, STARTS.at(-1)], [finishStart + 2, STARTS.at(-1) + 2], [1e6, STARTS.at(-1) + 2]);
  if (anchors.some(([t], i) => i && t < anchors[i - 1][0])) throw new Error("時刻が前後しています");
  const modelTime = (t) => {
    const i = Math.max(1, anchors.findIndex(([at]) => at > t));
    const [[t0, m0], [t1, m1]] = [anchors[i - 1], anchors[i]];
    return lerp(m0, m1, (t - t0) / (t1 - t0));
  };
  const turnAt = (t) => {
    const spin = spins.find(([a, b]) => t > a && t < b);
    return spin ? 360 * smooth((t - spin[0]) / (spin[1] - spin[0])) : 0;
  };
  let last = {};
  window.songFrame = (t) => {
    const key = `${modelTime(t).toFixed(5)} ${turnAt(t).toFixed(4)}`;
    if (key !== last.key) {
      drawScene(ctx, sceneAt(modelTime(t), turnAt(t)));
      last = { key, url: view.toDataURL("image/png").split(",")[1] };
    }
    return last.url;
  };
}

async function openPage(port, profile) {
  const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new",
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
  try {
    let page;
    for (let i = 0; i < 60 && !page; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === "page");
      } catch { /* まだ起動していない */ }
    }
    if (!page) throw new Error("Chrome を開けません");
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => { socket.onopen = r; });
    const waiting = new Map();
    let id = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    };
    const send = (method, params = {}) => new Promise((r) => {
      waiting.set(++id, r);
      socket.send(JSON.stringify({ id, method, params }));
    });
    const run = async (expression) => {
      const { result, error } = await send("Runtime.evaluate", { expression, returnByValue: true });
      if (error || result.exceptionDetails) throw new Error(JSON.stringify(error || result.exceptionDetails));
      return result.result.value;
    };
    await send("Page.navigate", { url: `file://${path.resolve(HERE, "../model.html")}?model=rabbit&lang=ja` });
    for (let i = 0; i < 80 && !(await run("document.readyState === 'complete' && !!document.querySelector('#steps button')")); i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    await run(`(${installSong})(${JSON.stringify(STEP_TIMES)}, ${FINISH_START}, ${JSON.stringify(SPINS)})`);
    return {
      frame: async (t) => Buffer.from(await run(`songFrame(${t})`), "base64"),
      close: () => chrome.kill(),
    };
  } catch (error) {
    chrome.kill();
    throw error;
  }
}

async function drawPart(work, n, from, to) {
  const page = await openPage(9410 + n, path.join(work, `chrome${n}`));
  try {
    const file = path.join(work, `part${n}.mkv`);
    const encoder = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", String(FPS), "-i", "-",
      "-c:v", "libx264rgb", "-qp", "0", "-preset", "ultrafast", file], { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((resolve, reject) => {
      encoder.on("close", (code) => (code ? reject(new Error(`ffmpeg ${code}`)) : resolve()));
    });
    for (let i = from; i < to; i++) {
      if (!encoder.stdin.write(await page.frame(i / FPS))) await new Promise((r) => encoder.stdin.once("drain", r));
    }
    encoder.stdin.end();
    await done;
    return file;
  } finally {
    page.close();
  }
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "rabbit-song-"));
const times = process.argv.slice(2).map(Number);
if (times.length) {
  const page = await openPage(9410, path.join(work, "chrome"));
  try {
    for (const t of times) fs.writeFileSync(path.join(work, `${t.toFixed(2).padStart(6, "0")}.png`), await page.frame(t));
  } finally {
    page.close();
  }
  console.log(work);
} else {
  const total = Math.ceil(DRAW_END * FPS);
  const cut = (n) => Math.round((total * n) / WORKERS);
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, n) => drawPart(work, n, cut(n), cut(n + 1))));
  const list = path.join(work, "parts.txt");
  fs.writeFileSync(list, parts.map((p) => `file '${p}'\n`).join(""));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-i", RUNNING, "-i", SONG,
    "-filter_complex", [
      `[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,fps=${FPS},settb=1/${FPS},setsar=1[fold]`,
      `[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,fps=${FPS},settb=1/${FPS},setsar=1[run]`,
      `[fold][run]xfade=duration=${CROSSFADE}:offset=${RUN_START},tpad=stop_mode=clone:stop_duration=2,`
        + `fade=out:st=${SONG_END - 1}:d=0.9[v]`,
    ].join(";"), "-map", "[v]", "-map", "2:a", "-t", String(SONG_END),
    "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", path.join(HERE, "rabbit_song.mp4")], { stdio: "inherit" });

  const stamp = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23);
  fs.writeFileSync(path.join(HERE, "rabbit_song.ja.vtt"),
    `WEBVTT\n\n${LYRICS.map(([a, b, text]) => `${stamp(a)} --> ${stamp(b)}\n${text}\n`).join("\n")}`);
  fs.rmSync(work, { recursive: true, force: true });
}
