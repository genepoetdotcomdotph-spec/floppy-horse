// Another player's horse, drawn from the poses their computer sends (~15 a second).
// It is shown 100 ms in the past, smoothly blended between the two poses either side.
const DELAY_MS = 100;
const KEEP = 30;

const finite = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
function valid(parts) {
  return Array.isArray(parts) && parts.length > 0
    && parts.every(p => p && typeof p.name === 'string' && finite(p.position, 3) && finite(p.quaternion, 4));
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let s = 1;
  if (d < 0) { d = -d; s = -1; }
  let k0 = 1 - t, k1 = t;
  if (d < 0.9995) {
    const th = Math.acos(Math.min(1, d)), sn = Math.sin(th);
    k0 = Math.sin((1 - t) * th) / sn; k1 = Math.sin(t * th) / sn;
  }
  const o = a.map((v, i) => v * k0 + b[i] * s * k1);
  const n = Math.hypot(...o) || 1;
  return o.map(v => v / n);
}

export function createRemoteHorse({ delay = DELAY_MS } = {}) {
  const shots = [];   // { t, parts } in time order
  const api = {
    lastAt: null,
    push(parts, t) {
      if (!valid(parts) || !Number.isFinite(t)) return;
      let i = shots.length;
      while (i > 0 && shots[i - 1].t > t) i--;
      shots.splice(i, 0, { t, parts });
      if (shots.length > KEEP) shots.shift();
      api.lastAt = shots.at(-1).t;
    },
    sample(now) {
      if (!shots.length) return null;
      const t = now - delay;
      if (t <= shots[0].t) return shots[0].parts;
      const last = shots.at(-1);
      if (t >= last.t) return last.parts;     // no newer pose: hold the last one
      let i = shots.length - 1;
      while (shots[i - 1].t > t) i--;
      const a = shots[i - 1], b = shots[i];
      const k = (t - a.t) / (b.t - a.t || 1);
      const byName = new Map(b.parts.map(p => [p.name, p]));
      return a.parts.map(p => {
        const q = byName.get(p.name);
        if (!q) return p;
        return {
          name: p.name,
          position: p.position.map((v, j) => v + (q.position[j] - v) * k),
          quaternion: slerp(p.quaternion, q.quaternion, k),
        };
      });
    },
  };
  return api;
}
