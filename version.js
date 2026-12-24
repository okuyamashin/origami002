// 実行: node version.js
// index.html が読み込む各ファイルに、中身から作った版の番号(?v=…)を付ける。
// 中身が変わると番号も変わるので、端末に残った古いファイルと新しいファイルが混ざらない。
const fs = require("fs");
const crypto = require("crypto");

const PAGE = `${__dirname}/index.html`;

const versionOf = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(`${__dirname}/${file}`)).digest("hex").slice(0, 8);

const addVersions = (html) => html.replace(/(src|href)="([^"?]+\.(?:js|css))(?:\?[^"]*)?"/g,
  (_, attribute, file) => `${attribute}="${file}?v=${versionOf(file)}"`);

module.exports = { PAGE, addVersions };

if (require.main === module) {
  const before = fs.readFileSync(PAGE, "utf8");
  const after = addVersions(before);
  if (after !== before) fs.writeFileSync(PAGE, after);
  console.log(after === before ? "版の番号は最新です" : "index.html の版の番号を更新しました");
}
