// 紙の柄。透明な地に白い線だけを描く。地の色は、題材の color / backColor をそのまま使う。
// 画像の1辺が紙の1辺にあたる。

const PATTERN_SIZE = 1024;

const PATTERNS = {
  // 青海波: 重なり合う同心円の波。下の列ほど手前に重なる
  seigaiha(ctx) {
    const width = PATTERN_SIZE / 10;
    const row = width / 4;
    ctx.lineWidth = 3.4;
    for (let r = -2; r * row < PATTERN_SIZE + width; r++) {
      for (let i = -1; i <= 10; i++) {
        const x = (i + (r % 2 ? 1 : 0.5)) * width;
        const y = r * row + width / 2;
        const circle = (radius) => {
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, 2 * Math.PI);
        };
        // 奥の波を消してから描く
        ctx.globalCompositeOperation = "destination-out";
        circle(width / 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        for (const scale of [0.48, 0.34, 0.2]) {
          circle(width * scale);
          ctx.stroke();
        }
      }
    }
  },

  // 鹿の子: 小さなひし形を互い違いに並べる
  kanoko(ctx) {
    const width = PATTERN_SIZE / 22;
    const size = width * 0.24;
    ctx.lineWidth = width * 0.13;
    for (let r = 0; r <= 44; r++) {
      for (let i = 0; i <= 22; i++) {
        const x = (i + (r % 2) / 2) * width;
        const y = (r * width) / 2;
        ctx.beginPath();
        ctx.moveTo(x, y - size);
        ctx.lineTo(x + size, y);
        ctx.lineTo(x, y + size);
        ctx.lineTo(x - size, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
  },

  // 亀甲: 六角形をすき間なく並べ、内側に小さな六角形を重ねる
  kikko(ctx) {
    const columns = 13;
    const width = PATTERN_SIZE / columns; // 六角形の横幅(平らな辺が左右)
    const radius = width / Math.sqrt(3);
    const hexagon = (x, y, r) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const angle = (Math.PI / 3) * k + Math.PI / 6;
        ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
      }
      ctx.closePath();
      ctx.stroke();
    };
    for (let r = 0; (r - 1) * radius * 1.5 < PATTERN_SIZE; r++) {
      for (let i = 0; i <= columns; i++) {
        const x = (i + (r % 2) / 2) * width;
        const y = r * radius * 1.5;
        ctx.lineWidth = 4.5;
        hexagon(x, y, radius);
        ctx.lineWidth = 3;
        hexagon(x, y, radius * 0.62);
      }
    }
  },
};

function drawPattern(name) {
  const canvas = Object.assign(document.createElement("canvas"), { width: PATTERN_SIZE, height: PATTERN_SIZE });
  const ctx = canvas.getContext("2d");
  ctx.strokeStyle = "#fff";
  PATTERNS[name](ctx);
  return canvas;
}
