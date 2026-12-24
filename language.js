// 言語の選択と、画面の文字の差し込み。カタログ(index.html)と折り方のページ(model.html)で共用する。

const params = new URLSearchParams(location.search);
const languages = Object.keys(LOCALES);
const requested = [params.get("lang"), ...navigator.languages.map((l) => l.split("-")[0])];
let locale = LOCALES[requested.find((l) => languages.includes(l)) || "ja"];

const languageCode = () => languages.find((l) => LOCALES[l] === locale);

// 文字とリンクを、いまの言語にする。data-text は中身、data-label は読み上げ用の名前
function applyTexts() {
  const lang = languageCode();
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-text]").forEach((el) => { el.textContent = locale.ui[el.dataset.text]; });
  document.querySelectorAll("[data-label]").forEach((el) => el.setAttribute("aria-label", locale.ui[el.dataset.label]));
  document.querySelectorAll("[data-model]").forEach((el) => {
    (el.querySelector("b") || el).textContent = locale.models[el.dataset.model].name;
    el.href = `model.html?model=${el.dataset.model}&lang=${lang}`;
  });
  document.querySelectorAll("[data-home]").forEach((el) => { el.href = `index.html?lang=${lang}`; });
}

function setupLanguage(onChange) {
  const select = document.getElementById("language");
  for (const lang of languages) select.add(new Option(LOCALES[lang].language, lang));
  select.value = languageCode();
  select.addEventListener("change", () => {
    locale = LOCALES[select.value];
    onChange();
  });
}
