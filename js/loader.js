// 読み込み画面。1色から始まり、読み込みが進むほどサイトの色に分かれていく。
// 終わると全部の色が札の形にたたまれ、その場所で本物の見本帖に入れ替わる。
const GROW = 700, FOLD = 1050;
const out = t => 1 - (1 - t) ** 4;
const inout = t => (t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const clamp = t => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;

export function createLoader(canvas, colors, first, { still, minimum }) {
  const ctx = canvas.getContext('2d');
  const strips = colors.map((color, i) => ({ color, i, at: i === first ? 0 : 1, born: i === first ? -GROW : Infinity }));
  // 画面全体でまんべんなく分かれるように、入る順番を散らす
  strips.filter(s => s.i !== first).map(s => [(s.i * .618034) % 1, s]).sort((a, b) => a[0] - b[0])
    .forEach(([, s], n, all) => { s.at = (n + 1) / all.length; });

  let width, height, goal = 0, shown = 0, last = performance.now(), fold = null, frame, filled;
  const full = new Promise(r => { filled = r; });

  function resize() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    width = innerWidth; height = innerHeight;
    canvas.width = width * ratio; canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  // 帯（長方形）から札（下がすぼまり、端が丸い形）まで、同じ6点を動かして描く
  function sheet(x, w, card, t) {
    const l = mix(x, card.x, t), r = mix(x + w, card.x + card.width, t);
    const top = mix(0, card.y, t), waist = mix(height * .6, card.y + card.height, t), foot = mix(height, card.foot, t);
    const nl = mix(x, card.x + card.width * .33, t), nr = mix(x + w, card.x + card.width * .67, t);
    ctx.beginPath();
    ctx.moveTo(l, top); ctx.lineTo(r, top); ctx.lineTo(r, waist); ctx.lineTo(nr, foot);
    ctx.quadraticCurveTo((nl + nr) / 2, foot + (nr - nl) * .62 * t, nl, foot);
    ctx.lineTo(l, waist);
    ctx.fill();
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(50, now - last);
    last = now;
    shown = Math.min(goal, shown + dt / minimum);
    for (const s of strips) if (s.born === Infinity && shown >= s.at) s.born = now;
    const weights = strips.map(s => (s.born === Infinity ? 0 : out(clamp((now - s.born) / GROW))));
    const total = weights.reduce((a, b) => a + b);
    if (shown >= 1 && strips.every(s => now - s.born > GROW * .4)) filled();

    ctx.clearRect(0, 0, width, height);
    let x = 0;
    const placed = strips.map((s, i) => {
      const w = weights[i] / total * width, p = { s, x, w };
      x += w;
      return p;
    });
    if (!fold) {
      for (const { s, x, w } of placed) { ctx.fillStyle = s.color; ctx.fillRect(x, 0, w + .7, height); }
      return;
    }
    const t = (now - fold.start) / FOLD;
    const depth = strips.length;
    placed.sort((a, b) => Math.abs(b.s.i - first) - Math.abs(a.s.i - first));
    for (const { s, x, w } of placed) {
      const far = Math.abs(s.i - first) / depth;
      const u = inout(clamp(t * 1.25 - far * .25));
      ctx.fillStyle = s.color;
      sheet(x, w + .7 * (1 - u), { ...fold.card, x: fold.card.x - fold.card.width * .23 * far }, u);
    }
    if (t >= 1) { cancelAnimationFrame(frame); fold.done(); }
  }

  resize();
  addEventListener('resize', resize);
  if (still) filled();
  else frame = requestAnimationFrame(draw);

  return {
    progress(p) { goal = Math.max(goal, clamp(p)); canvas.setAttribute('aria-valuenow', Math.round(goal * 100)); },
    // すべての色が出そろうまで待つ
    filled() { goal = 1; return full; },
    // card: 見本帖の手前の札の位置 {x, y, width, height, foot}
    fold(card) {
      if (still) return Promise.resolve();
      return new Promise(done => { fold = { card, done, start: performance.now() }; });
    },
    async remove(ms) {
      await canvas.animate({ opacity: [1, 0] }, { duration: still ? 1 : ms, easing: 'ease-out', fill: 'forwards' }).finished;
      cancelAnimationFrame(frame);
      removeEventListener('resize', resize);
      canvas.remove();
    },
  };
}
