// 日本語。新しい言語は、このファイルを写して訳し、index.html と test.js に1行ずつ足す。
var LOCALES = globalThis.LOCALES || {};
LOCALES.ja = {
  language: "日本語",
  ui: {
    title: "折り紙",
    view: "折り紙の3D表示",
    languageLabel: "言語",
    seek: "再生位置",
    previous: "前の手順",
    play: "再生",
    pause: "一時停止",
    next: "次の手順",
    saveStill: "この手順の静止画を保存",
    saveVideo: "動画を保存",
    saveSubtitles: "字幕を保存",
    hint: "ドラッグで回転、ダブルクリックで元の向きに戻ります。",
    recording: "録画中です(約{seconds}秒)。このタブを開いたままにしてください。",
    videoSaved: "動画を保存しました。",
    videoFailed: "動画の書き出しに失敗しました。",
    videoUnsupported: "このブラウザは動画の書き出しに対応していません。",
  },
  models: {
    kabuto: {
      name: "かぶと",
      finish: "かぶとのできあがり",
      steps: {
        triangle: "上の角を下の角に合わせて、三角に折る",
        corners: "左右の角を、下の角に合わせて折る",
        flapsUp: "手前の2枚を、上の角に合わせて折り上げる",
        horns: "先を外側へ折って、つのを作る",
        frontUp: "下の角を、手前の1枚だけ折り上げる",
        brim: "ふちを、もう一度折り上げる",
        backUp: "裏返して、残りの1枚を折り上げる",
      },
    },
    petal: {
      name: "花弁折り",
      finish: "花弁折りのできあがり",
      steps: {
        open: "手前の1枚の角を持ち上げ、左右をひらく",
        flatten: "角を上まで倒しながら、左右を中心に寄せてつぶす",
      },
    },
    reverse: {
      name: "中割り折り(鶴の首)",
      finish: "首の中割り折りのできあがり",
      steps: {
        open: "脚の前後をひらき、先を中へ押し込みながら裏返す",
        close: "先を引き上げ、前後の紙ではさんで平らに閉じる",
      },
    },
    inflate: {
      name: "仕上げ(羽と胴)",
      finish: "鶴のできあがり",
      steps: {
        wings: "前後の羽を、それぞれ外側へ倒す",
        inflate: "羽の付け根を両側へ引いて、胴をふくらませる",
      },
    },
  },
};
