// 見本帖の並び順。全体を色相順にすると似た色が固まるので、
// 虹を1周する束に分けてつなぐ。最初の束には作り込んだサイトを置く。
const RING = 50;

function hue(site) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(site.color.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const light = (max + min) / 2;
  if (d / (1 - Math.abs(2 * light - 1) || 1) < .12) return 2 + light; // 無彩色は束の最後
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h / 6 + .06) % 1;
}

const byHue = list => [...list].sort((a, b) => hue(a) - hue(b));

export function arrange(works, references, pinned) {
  const first = pinned.map(id => [...works, ...references].find(s => s.id === id));
  const free = list => list.filter(s => !first.includes(s));
  const made = references.filter(s => !s.url.startsWith('sites/site.dc.html'));
  const rest = byHue(free(references.filter(s => !made.includes(s))));
  const rings = Array.from({ length: Math.ceil(rest.length / RING) }, () => []);
  rest.forEach((s, i) => rings[i % rings.length].push(s));
  // 固定のサイトは、左右に扇が広がるよう最初の束のまんなかに差し込む
  const ring = byHue(free([...works, ...made]));
  ring.splice(ring.length / 2, 0, ...first);
  return [...ring, ...rings.flat()];
}
