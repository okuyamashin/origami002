// 実行: node version.js
// index.html と model.html が読み込む各ファイルに、中身から作った版の番号(?v=…)を付ける。
// 中身が変わると番号も変わるので、端末に残った古いファイルと新しいファイルが混ざらない。
const fs = require("fs");
const crypto = require("crypto");

const PAGES = ["index.html", "model.html"].map((name) => `${__dirname}/${name}`);

const versionOf = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(`${__dirname}/${file}`)).digest("hex").slice(0, 8);

const addVersions = (html) => html.replace(/(src|href)="([^"?]+\.(?:js|css|png|jpg))(?:\?[^"]*)?"/g,
  (_, attribute, file) => `${attribute}="${file}?v=${versionOf(file)}"`);

module.exports = { PAGES, addVersions };

if (require.main === module) {
  for (const page of PAGES) {
    const before = fs.readFileSync(page, "utf8");
    const after = addVersions(before);
    if (after !== before) fs.writeFileSync(page, after);
    console.log(`${page.split("/").at(-1)}: ${after === before ? "版の番号は最新です" : "版の番号を更新しました"}`);
  }
}
