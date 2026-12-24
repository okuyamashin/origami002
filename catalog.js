// 最初のページ(作品のカタログ)。

if (params.has("model")) {
  // 以前は index.html?model=crane が折り方のページだった。そのアドレスでも開けるようにする
  location.replace(`model.html${location.search}`);
} else {
  const show = () => {
    applyTexts();
    document.title = locale.ui.title;
  };
  setupLanguage(show);
  show();
}
