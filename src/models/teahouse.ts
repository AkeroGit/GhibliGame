import * as THREE from 'three';
import { merge, paint, place, tube } from '../lib/geo';
import { toon } from '../render/toon';
import { walkSurfaces, walkBlockers, camLimits, heightAt, HOUSE, HOUSE_ROT } from '../world/terrain';

/**
 * Kettle Hill tea house — a small irimoya-roofed teahouse:
 *   stone foundation, dark timber frame, plaster + shoji walls, a wraparound engawa veranda,
 *   curved tiled roof with upturned eaves, ridge ornaments, a noren curtain at the door,
 *   chimney for the kettle stove, lanterns, benches, potted herbs and a stepping-stone approach.
 * Origin = centre of the floor at ground level. Front faces +Z (towards the path).
 */

const COL = {
  stone: '#9a958a', stoneDark: '#77736b',
  timber: '#5a3a28', timberLight: '#7a5236',
  plaster: '#efe4cc', shoji: '#f6efdc', shojiGrid: '#8a6a4a',
  deck: '#9b7450', deckDark: '#7a573a',
  roof: '#4b5f7a', roofDark: '#34445c', roofRidge: '#2c3a4e',
  noren: '#3e6b8a', norenMark: '#f2ead6',
  lanternPaper: '#f4d9a4', lanternRed: '#c4503a',
  pot: '#b5643f', herb: '#5f9a46',
  cushion: '#c96a4f',
  tatami: '#d2c690', tatamiB: '#c8bb82', heri: '#3f4a3c', clay: '#b4855f', clayDark: '#7e5640', scroll: '#efe6cf', ink: '#2b2a2e',
};

export interface TeaHouse {
  group: THREE.Group;
  glowMaterials: THREE.MeshToonMaterial[]; // windows + lanterns, brightened at dusk
  lightAnchors: THREE.Vector3[]; // local positions for point lights
  chimneyTop: THREE.Vector3;
  roomLight: THREE.PointLight; // the andon's warm light (night)
  dayLight: THREE.PointLight; // daylight through the paper walls (day)
  shojiMat: THREE.MeshToonMaterial;
  andonMat: THREE.MeshToonMaterial;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const HW = 7.2, HD = 5.6, HFLOOR = 0.75, HWALL = 2.5;
/** Flat stepping stones (tobi-ishi) leading from the end of the path to the big step stone: x, z, radius (house space). */
export const TOBI: [number, number, number][] = [[0.25, 6.45, 0.38], [-0.18, 7.18, 0.36], [0.2, 7.9, 0.4], [-0.1, 8.65, 0.38]];
/** Low wooden step along the veranda edges: [x0, x1, z0, z1] in house space, top at STEP_Y. */
const STEP_Y = 0.36;
const STEPS: [number, number, number, number][] = [
  [-(HW + 2.4) / 2, -1.45, HD / 2 + 1.6, HD / 2 + 2.05], [1.45, HW / 2 + 1.75, HD / 2 + 1.6, HD / 2 + 2.05], // front, a hand's gap either side of the step stone; right end wraps the corner
  [HW / 2 + 1.3, HW / 2 + 1.75, -HD / 2 + 0.1, -2.6], [HW / 2 + 1.3, HW / 2 + 1.75, 0.6, HD / 2 + 1.6], // side, either side of the side stone, on to the front corner
];
const STONES: [number, number, number][] = [[0, HD / 2 + 1.6 + 0.55, 0.3], [HW / 2 + 1.85, -1.0, Math.PI / 2 + 0.2]]; // step stones: x, z, yaw

/**
 * Make the tea house walkable: floors and veranda as walk surfaces (reached by the step stones),
 * walls and furniture as blockers, and an indoor zone that pulls the follow camera into the room.
 */
export function registerTeaHouse(origin: THREE.Vector3, rot: number) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const loc = (x: number, z: number): [number, number] => { const dx = x - origin.x, dz = z - origin.z; return [dx * c - dz * s, dx * s + dz * c]; };
  const R = 0.25; // body radius
  const DOOR = (HW - 0.2) / 8;
  walkSurfaces.push((x, z) => {
    const [lx, lz] = loc(x, z);
    if (Math.abs(lx) <= HW / 2 + 0.1 && Math.abs(lz) <= HD / 2 + 0.1) return origin.y + HFLOOR + (lz < 1.45 ? 0.04 : 0.02);
    if ((Math.abs(lx) <= (HW + 2.4) / 2 && lz > HD / 2 && lz <= HD / 2 + 1.6) || (lx > HW / 2 && lx <= HW / 2 + 1.3 && Math.abs(lz) <= HD / 2)) return origin.y + HFLOOR - 0.055;
    for (const [x0, x1, z0, z1] of STEPS) if (lx >= x0 && lx <= x1 && lz >= z0 && lz <= z1) return origin.y + STEP_Y;
    for (const [sx, sz, r] of TOBI) if ((lx - sx) ** 2 + (lz - sz) ** 2 <= r * r) return heightAt(x, z) + 0.03;
    for (const [sx, sz, sy] of STONES) {
      const dx = lx - sx, dz = lz - sz;
      const p = dx * Math.cos(sy) - dz * Math.sin(sy), q = dx * Math.sin(sy) + dz * Math.cos(sy);
      if ((p / 0.95) ** 2 + (q / 0.58) ** 2 <= 1) return origin.y + 0.36;
    }
    return null;
  });
  const boxes: [number, number, number, number][] = [ // x0, x1, z0, z1 (local), grown by R
    [-2.95, -1.65, -2.8, -1.85], // clay stove
    [1.6, HW / 2, -HD / 2, -HD / 2 + 0.66], // tokonoma
    [-HW / 2, -3.05, -1.52, -0.48], // tansu chest
    [0.55, 0.95, -2.15, -1.75], // andon lamp
    [1.3, 3.5, 5.4, 6.0], // bench
    [3.7, 3.86, 5.47, 5.63], // parasol pole
    [0.14, 0.66, -1.61, -1.09], [0.14, 0.66, -0.01, 0.51], // cushions
  ];
  const discs: [number, number, number][] = [[0.4, -0.55, 0.52], [-2.6, HD / 2 + 3.4, 0.5], [HW / 2 + 0.6, 0.8, 0.32], [-(HW + 2.4) / 2 + 0.15, HD / 2 + 1.5, 0.1], [(HW + 2.4) / 2 - 0.15, HD / 2 + 1.5, 0.1]];
  for (let i = 0; i < 4; i++) discs.push([-HW / 2 + 0.4 + i * 0.55, HD / 2 + 1.25, 0.2]);
  walkBlockers.push((x, z) => {
    const [lx, lz] = loc(x, z);
    if (Math.abs(lx) > HW / 2 + 3 || Math.abs(lz) > HD / 2 + 5) return false;
    const inX = Math.abs(lx) < HW / 2 + R, inZ = Math.abs(lz) < HD / 2 + R;
    // walls (front has the doorway); back and left also keep you off the foundation stones outside
    if (inX && lz > -HD / 2 - 0.5 - R && lz < -HD / 2 + 0.05 + R) return true;
    if (inZ && lx > -HW / 2 - 0.5 - R && lx < -HW / 2 + 0.05 + R) return true;
    if (inZ && Math.abs(lx - HW / 2) < 0.05 + R) return true;
    if (inX && Math.abs(lz - HD / 2) < 0.05 + R && Math.abs(lx) > DOOR - R) return true;
    for (const [x0, x1, z0, z1] of boxes) if (lx > x0 - R && lx < x1 + R && lz > z0 - R && lz < z1 + R) return true;
    for (const [dx, dz, r] of discs) if ((lx - dx) ** 2 + (lz - dz) ** 2 < (r + R) ** 2) return true;
    return false;
  });
  const ceil = HFLOOR + HWALL - 0.15, doorTop = HFLOOR + HWALL - 0.62, M = 0.38;
  camLimits.push({
    weight: (x, z) => {
      const [lx, lz] = loc(x, z);
      if (Math.abs(lx) < HW / 2 && Math.abs(lz) < HD / 2) return 1;
      // approach + veranda: ease the camera down under the eaves
      const ox = Math.max(0, Math.abs(lx) - (HW / 2 + 1.3)), oz = Math.max(0, lz - (HD / 2 + 1.6), -HD / 2 - lz);
      return 0.7 * THREE.MathUtils.smoothstep(3.5 - Math.hypot(ox, oz), 0, 3.5);
    },
    // segment target -> cam against the walls (doorway open) and the ceiling; stop the camera M short of the first hit
    collide: (target, cam, strict = false) => {
      const [ax, az] = loc(target.x, target.z), [bx, bz] = loc(cam.x, cam.z);
      const ay = target.y - origin.y, by = cam.y - origin.y;
      if (Math.max(Math.abs(ax), Math.abs(bx)) > HW / 2 + 6 || Math.max(Math.abs(az), Math.abs(bz)) > HD / 2 + 6) return;
      const dx = bx - ax, dz = bz - az, dy = by - ay;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      let tHit = 1;
      const wallSpan = (y: number) => y > 0 && y < HFLOOR + HWALL + 0.4;
      for (const [axis, k] of [['x', HW / 2], ['x', -HW / 2], ['z', HD / 2], ['z', -HD / 2]] as ['x' | 'z', number][]) {
        const p0 = axis === 'x' ? ax : az, dp = axis === 'x' ? dx : dz;
        if (Math.abs(dp) < 1e-6) continue;
        const t = (k - p0) / dp;
        if (t <= 0 || t >= tHit) continue;
        const hx = ax + dx * t, hz = az + dz * t, hy = ay + dy * t;
        if (axis === 'x' ? Math.abs(hz) > HD / 2 : Math.abs(hx) > HW / 2) continue;
        if (!wallSpan(hy)) continue;
        if (!strict && axis === 'z' && k > 0 && Math.abs(hx) < DOOR - 0.12 && hy > HFLOOR && hy < doorTop) continue; // through the doorway
        tHit = t;
      }
      // ceiling (only matters from inside the room)
      if (Math.abs(ax) < HW / 2 && Math.abs(az) < HD / 2 && dy > 0) {
        const t = (ceil - ay) / dy;
        if (t > 0 && t < tHit) tHit = t;
      }
      if (tHit >= 1) return;
      const f = Math.max(0.04, tHit - M / len);
      cam.set(target.x + (cam.x - target.x) * f, target.y + (cam.y - target.y) * f, target.z + (cam.z - target.z) * f);
    },
  });
}

export function createTeaHouse(): TeaHouse {
  const group = new THREE.Group();
  const solid: THREE.BufferGeometry[] = [];
  const W = HW, D = HD; // body footprint
  const FLOOR = HFLOOR; // raised floor height
  const WALL = 2.5;
  const DOOR = (W - 0.2) / 8; // half-width of the doorway (two shoji panels left out)

  // --- foundation stones (irregular, slightly sunk) ---
  for (let i = 0; i < 14; i++) {
    const t = i / 14;
    const per = 2 * (W + D);
    let d = t * per, x = 0, z = 0;
    if (d < W) { x = -W / 2 + d; z = D / 2; }
    else if ((d -= W) < D) { x = W / 2; z = D / 2 - d; }
    else if ((d -= D) < W) { x = W / 2 - d; z = -D / 2; }
    else { d -= W; x = -W / 2; z = -D / 2 + d; }
    const s = new THREE.DodecahedronGeometry(0.42 + (i % 3) * 0.05, 0);
    place(s, x, 0.12, z, i, i * 1.3, 0, [1.1, 0.7, 1.0]);
    solid.push(paint(s, i % 2 ? COL.stone : COL.stoneDark));
  }
  // floor platform
  solid.push(paint(place(box(W + 0.2, 0.22, D + 0.2), 0, FLOOR - 0.11, 0), COL.timber));

  // --- engawa veranda: front and right side, with boards ---
  const deckW = W + 2.4, deckD = 1.6;
  for (let i = 0; i < 12; i++) {
    const bx = -deckW / 2 + (i + 0.5) * (deckW / 12);
    solid.push(paint(place(box(deckW / 12 - 0.04, 0.09, deckD), bx, FLOOR - 0.1, D / 2 + deckD / 2), i % 2 ? COL.deck : COL.deckDark));
  }
  for (let i = 0; i < 8; i++) {
    const bz = -D / 2 + (i + 0.5) * (D / 8);
    solid.push(paint(place(box(1.3, 0.09, D / 8 - 0.04), W / 2 + 0.65 + 0.0, FLOOR - 0.1, bz), i % 2 ? COL.deck : COL.deckDark));
  }
  // deck posts + step stone
  for (const [px, pz] of [[-deckW / 2 + 0.15, D / 2 + deckD - 0.1], [deckW / 2 - 0.15, D / 2 + deckD - 0.1], [W / 2 + 1.2, -D / 2 + 0.1]]) {
    solid.push(paint(place(box(0.16, FLOOR, 0.16), px, FLOOR / 2 - 0.1, pz), COL.timber));
  }
  {
    const cr = Math.cos(HOUSE_ROT), sr = Math.sin(HOUSE_ROT);
    for (const [i, [sx, sz, r]] of TOBI.entries()) {
      const gy = heightAt(HOUSE.x + sx * cr + sz * sr, HOUSE.z - sx * sr + sz * cr) - HOUSE.y;
      const st = new THREE.CylinderGeometry(r, r * 1.1, 0.2, 9);
      solid.push(paint(place(st, sx, gy - 0.07, sz, 0, i * 1.7, 0, [1, 1, 0.82 + 0.1 * i]), i % 2 ? COL.stoneDark : COL.stone, 0.03));
    }
  }
  // edge beams (kamachi) under the veranda boards so the deck edge reads solid above the step,
  // and a recessed board skirt below them (no dark void with footings under the deck)
  solid.push(paint(place(box(deckW - 0.3, 0.5, 0.05), 0, 0.2, D / 2 + deckD - 0.22), '#4a3224'));
  solid.push(paint(place(box(0.05, 0.5, D - 0.1), W / 2 + 1.08, 0.2, 0), '#4a3224'));
  solid.push(paint(place(box(deckW, 0.17, 0.1), 0, FLOOR - 0.23, D / 2 + deckD - 0.05), COL.timber));
  solid.push(paint(place(box(0.1, 0.17, D + 0.1), W / 2 + 1.25, FLOOR - 0.23, 0), COL.timber));
  for (const [x0, x1, z0, z1] of STEPS) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const alongX = w > d, n = Math.max(1, Math.round((alongX ? w : d) / 1.2));
    // tread planks with small gaps, on a recessed dark riser so it reads as a step
    for (let i = 0; i < n; i++) {
      const a = (alongX ? x0 : z0) + ((alongX ? w : d) / n) * (i + 0.5), len = (alongX ? w : d) / n - 0.03;
      solid.push(paint(place(box(alongX ? len : w, 0.07, alongX ? d : len), alongX ? a : cx, STEP_Y - 0.035, alongX ? cz : a), i % 2 ? COL.deck : COL.deckDark, 0.03));
    }
    solid.push(paint(place(box(alongX ? w - 0.1 : w - 0.12, STEP_Y + 0.08, alongX ? d - 0.12 : d - 0.1), cx, (STEP_Y - 0.07 - 0.08) / 2, cz), COL.timber));
  }
  for (const [sx, sz, sy] of STONES) solid.push(paint(place(new THREE.CylinderGeometry(0.75, 0.85, 0.44, 9), sx, 0.14, sz, 0, sy, 0, [1.3, 1, 0.8]), COL.stone));

  // --- frame + walls ---
  const wallY = FLOOR + WALL / 2;
  const posts: [number, number][] = [];
  for (const x of [-W / 2, -W / 6, W / 6, W / 2]) posts.push([x, D / 2], [x, -D / 2]);
  for (const z of [-D / 6, D / 6]) posts.push([-W / 2, z], [W / 2, z]);
  for (const [px, pz] of posts) solid.push(paint(place(box(0.2, WALL + 0.25, 0.2), px, wallY + 0.05, pz), COL.timber));
  // sill + head beams
  for (const y of [FLOOR + 0.06, FLOOR + WALL]) {
    if (y > FLOOR + 1) solid.push(paint(place(box(W + 0.22, 0.16, 0.18), 0, y, D / 2), COL.timber));
    else for (const sd of [-1, 1]) { const len = W / 2 + 0.11 - DOOR; solid.push(paint(place(box(len, 0.16, 0.18), sd * (DOOR + len / 2), y, D / 2), COL.timber)); }
    solid.push(paint(place(box(W + 0.22, 0.16, 0.18), 0, y, -D / 2), COL.timber));
    solid.push(paint(place(box(0.18, 0.16, D + 0.22), W / 2, y, 0), COL.timber));
    solid.push(paint(place(box(0.18, 0.16, D + 0.22), -W / 2, y, 0), COL.timber));
  }
  // plaster: back + left walls fully, upper band elsewhere
  solid.push(paint(place(box(W, WALL, 0.1), 0, wallY, -D / 2), COL.plaster));
  solid.push(paint(place(box(0.1, WALL, D), -W / 2, wallY, 0), COL.plaster));
  solid.push(paint(place(box(W, 0.55, 0.1), 0, FLOOR + WALL - 0.3, D / 2), COL.plaster));
  solid.push(paint(place(box(0.1, 0.55, D), W / 2, FLOOR + WALL - 0.3, 0), COL.plaster));
  // round window on the left wall (tea-room motif)
  solid.push(paint(place(new THREE.TorusGeometry(0.52, 0.07, 6, 20), -W / 2 - 0.06, wallY + 0.15, 0, 0, Math.PI / 2, 0), COL.timber));

  // --- shoji screens (glow at night) ---
  const shojiParts: THREE.BufferGeometry[] = [];
  const gridParts: THREE.BufferGeometry[] = [];
  const shojiH = WALL - 0.65;
  const addShoji = (cx: number, cz: number, w: number, alongX: boolean, skip?: (i: number) => boolean) => {
    const panels = Math.round(w / 0.9);
    const pw = w / panels;
    for (let i = 0; i < panels; i++) {
      if (skip?.(i)) continue;
      const o = -w / 2 + (i + 0.5) * pw;
      const x = alongX ? cx + o : cx, z = alongX ? cz : cz + o;
      shojiParts.push(place(box(alongX ? pw - 0.04 : 0.05, shojiH, alongX ? 0.05 : pw - 0.04), x, FLOOR + 0.1 + shojiH / 2, z));
      // lattice: 2 verticals, 4 horizontals
      for (let v = 1; v < 3; v++) {
        const ov = -pw / 2 + (v / 3) * pw;
        gridParts.push(place(box(alongX ? 0.035 : 0.07, shojiH, alongX ? 0.07 : 0.035), alongX ? x + ov : x, FLOOR + 0.1 + shojiH / 2, alongX ? z : z + ov));
      }
      for (let h = 1; h < 5; h++) {
        gridParts.push(place(box(alongX ? pw : 0.07, 0.035, alongX ? 0.07 : pw), x, FLOOR + 0.1 + (h / 5) * shojiH, z));
      }
      // panel frame
      gridParts.push(place(box(alongX ? 0.06 : 0.08, shojiH, alongX ? 0.08 : 0.06), alongX ? x - pw / 2 + 0.03 : x, FLOOR + 0.1 + shojiH / 2, alongX ? z : z - pw / 2 + 0.03));
    }
  };
  // front: leave a doorway in the middle (panels 3,4 of 8)
  addShoji(0, D / 2 + 0.02, W - 0.2, true, (i) => i === 3 || i === 4);
  addShoji(W / 2 + 0.02, 0, D - 0.2, false);
  for (const g of gridParts) solid.push(paint(g, COL.shojiGrid));

  // doorway: a flush threshold board instead of the sill, so you can walk in
  solid.push(paint(place(box(DOOR * 2, 0.03, 0.2), 0, FLOOR + 0.005, D / 2), COL.timberLight));

  // --- noren curtain (two panels with a white mark) ---
  const noren: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(0.8, 0.62, 10, 4);
    // soft vertical pleats, deeper toward the hem, so the cloth catches light from either side
    const pp = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 31 + s) * 0.022 * (0.45 + (0.31 - pp.getY(i)) * 1.6));
    g.computeVertexNormals();
    place(g, s * 0.42, FLOOR + WALL - 0.43, D / 2 + 0.12);
    noren.push(paint(g, COL.noren));
  }
  noren.push(paint(place(new THREE.CircleGeometry(0.17, 14), -0.42, FLOOR + WALL - 0.4, D / 2 + 0.13), COL.norenMark));
  noren.push(paint(place(new THREE.CircleGeometry(0.17, 14), 0.42, FLOOR + WALL - 0.4, D / 2 + 0.13), COL.norenMark));
  for (const s of [-1, 1]) noren.push(paint(place(new THREE.CircleGeometry(0.17, 14), s * 0.42, FLOOR + WALL - 0.4, D / 2 + 0.11, 0, Math.PI, 0), COL.norenMark));
  solid.push(paint(place(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), 0, FLOOR + WALL - 0.12, D / 2 + 0.12, 0, 0, Math.PI / 2), COL.timberLight));

  // --- irimoya roof ---
  // One parametric surface P(face, u, v) shared by every roof part, so slopes, ridge caps,
  // battens and fascia meet exactly (no seams). Lower half = hipped slopes on all four sides,
  // upper half = vertical gables on the short sides (the irimoya silhouette).
  const roofParts: THREE.BufferGeometry[] = [];
  const roofDark: THREE.BufferGeometry[] = [];
  const eaveY = FLOOR + WALL + 0.15;
  const OH = 1.55; // overhang
  const RW = W / 2 + OH + 0.9, RD = D / 2 + OH + 0.4; // include veranda
  const ridgeY = eaveY + 3.5;
  const ridgeHalf = RW * 0.46;
  const GABLE = 0.5; // v where the gable starts
  type Face = 'front' | 'back' | 'left' | 'right';
  const hx = (v: number) => RW + (ridgeHalf - RW) * Math.min(1, v / GABLE) ** 0.9;
  const hz = (v: number) => RD * (1 - v);
  const Y = (v: number) => eaveY + (ridgeY - eaveY) * Math.pow(v, 1.35);
  // corner sweep: tips curl up, and the hip line still rises monotonically to the ridge
  const lift = (u: number, v: number) => Math.pow(Math.abs(u), 2.6) * Math.pow(1 - v, 2.0) * 0.95;
  const P = (f: Face, u: number, v: number, off = 0) => {
    const y = Y(v) + lift(u, v) + off;
    switch (f) {
      case 'front': return new THREE.Vector3(u * hx(v), y, hz(v) + off * 0.3);
      case 'back': return new THREE.Vector3(-u * hx(v), y, -hz(v) - off * 0.3);
      case 'right': return new THREE.Vector3(hx(v) + off * 0.3, y, -u * hz(v));
      case 'left': return new THREE.Vector3(-hx(v) - off * 0.3, y, u * hz(v));
    }
  };
  const surface = (f: Face, v0: number, v1: number, off = 0, flip = false) => {
    const segU = 18, segV = 10;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= segV; j++) {
      const v = v0 + (v1 - v0) * (j / segV);
      for (let i = 0; i <= segU; i++) {
        const p = P(f, (i / segU) * 2 - 1, v, off);
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i, b = a + 1, c = a + segU + 1, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // Winding: unflipped triangles have normal dP/dv x dP/du; flip if that points inwards.
  const centre = new THREE.Vector3(0, eaveY - 1.5, 0);
  const outward = (f: Face, v = 0.25) => {
    const a = P(f, 0.1, v), du = P(f, 0.2, v).sub(a), dv = P(f, 0.1, v + 0.05).sub(a);
    return new THREE.Vector3().crossVectors(dv, du).dot(a.clone().sub(centre)) < 0;
  };
  for (const f of ['front', 'back'] as const) {
    const flip = outward(f);
    roofParts.push(paint(surface(f, 0, 1, 0, flip), COL.roof));
    roofDark.push(paint(surface(f, 0, 1, -0.1, !flip), '#3b2a22')); // underside (dark rafters)
  }
  for (const f of ['left', 'right'] as const) {
    const flip = outward(f);
    roofParts.push(paint(surface(f, 0, GABLE, 0, flip), COL.roof));
    roofDark.push(paint(surface(f, 0, GABLE, -0.1, !flip), '#3b2a22'));
    // vertical gable: warm timber with vertical slats
    const gable = surface(f, GABLE, 1, -0.05, outward(f, 0.75));
    solid.push(paint(gable, COL.timberLight));
    solid.push(paint(surface(f, GABLE, 1, -0.09, !outward(f, 0.75)), COL.timber));
    const sx = f === 'right' ? 1 : -1;
    for (let k = -3; k <= 3; k++) {
      const z = (k / 4) * hz(GABLE);
      const top = Y(1 - Math.abs(z) / RD) - 0.1;
      const h = top - Y(GABLE);
      if (h < 0.15) continue;
      solid.push(paint(place(box(0.05, h, 0.07), sx * (ridgeHalf - 0.02), Y(GABLE) + h / 2, z), COL.timber));
    }
  }
  // ceiling closes the attic so you never see sky through the roof from below
  solid.push(paint(place(box(W + 0.4, 0.08, D + 0.4), 0, FLOOR + WALL + 0.1, 0), COL.timber));
  // tile battens on every slope
  const batten = (f: Face, u: number, v1: number) => {
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 8; j++) pts.push(P(f, u, (j / 8) * v1, 0.07));
    roofDark.push(paint(tube(pts, 0.065, 0.065, 4, 10), COL.roofDark));
  };
  for (let k = -8; k <= 8; k++) {
    batten('front', k / 9.5, 0.97);
    batten('back', k / 9.5, 0.97);
  }
  for (let k = -5; k <= 5; k++) {
    batten('left', k / 6.5, GABLE - 0.02);
    batten('right', k / 6.5, GABLE - 0.02);
  }
  // hip + barge caps along every corner line (hides the joins, gives the crisp silhouette)
  for (const f of ['front', 'back'] as const) for (const u of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 14; j++) pts.push(P(f, u, j / 14, 0.1));
    roofDark.push(paint(tube(pts, 0.13, 0.1, 6, 20), COL.roofRidge));
  }
  // eave fascia: a closed loop around the whole roof edge
  {
    const loop: THREE.Vector3[] = [];
    for (const f of ['front', 'right', 'back', 'left'] as const) for (let i = 0; i < 24; i++) loop.push(P(f, (i / 24) * 2 - 1, 0, -0.05));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'chordal'), 256, 0.11, 6, true);
    roofDark.push(paint(g, COL.roofRidge));
  }
  // main ridge + upturned end ornaments
  roofDark.push(paint(place(box(ridgeHalf * 2 + 0.5, 0.34, 0.42), 0, ridgeY + 0.1, 0), COL.roofRidge));
  roofDark.push(paint(place(box(ridgeHalf * 2 + 0.2, 0.12, 0.6), 0, ridgeY - 0.04, 0), COL.roofDark));
  for (const xs of [1, -1]) {
    const pts = [
      new THREE.Vector3(xs * (ridgeHalf + 0.15), ridgeY + 0.12, 0),
      new THREE.Vector3(xs * (ridgeHalf + 0.42), ridgeY + 0.42, 0),
      new THREE.Vector3(xs * (ridgeHalf + 0.36), ridgeY + 0.78, 0),
      new THREE.Vector3(xs * (ridgeHalf + 0.18), ridgeY + 0.88, 0),
    ];
    roofDark.push(paint(tube(pts, 0.22, 0.07, 6, 8), COL.roofRidge));
  }

  // --- chimney for the kettle stove: rises through the back slope, clear of the ridge ---
  const chimX = -W / 2 + 1.3, chimZ = -D / 2 + 0.3;
  const chimBase = eaveY - 0.4, chimTop = ridgeY + 0.55;
  solid.push(paint(place(new THREE.CylinderGeometry(0.3, 0.36, chimTop - chimBase, 10), chimX, (chimBase + chimTop) / 2, chimZ), COL.stoneDark));
  solid.push(paint(place(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 10), chimX, chimTop, chimZ), COL.stone));
  solid.push(paint(place(new THREE.ConeGeometry(0.52, 0.32, 10), chimX, chimTop + 0.36, chimZ), COL.roofRidge));
  for (const dy of [0.14, 0.22]) solid.push(paint(place(new THREE.CylinderGeometry(0.06, 0.06, dy, 6), chimX + 0.3 * (dy > 0.2 ? 1 : -1), chimTop + 0.16, chimZ), COL.stoneDark));
  const chimneyTop = new THREE.Vector3(chimX, chimTop + 0.3, chimZ);

  // --- lanterns (hanging at eave corners + a stone lantern by the path) ---
  const lanternMat = toon({ color: COL.lanternPaper, emissive: '#ffb45a', emissiveIntensity: 0, rim: 0.2 });
  const lanternGeo: THREE.BufferGeometry[] = [];
  const lightAnchors: THREE.Vector3[] = [];
  const hang = (x: number, z: number) => {
    const y = eaveY - 0.25;
    const body = new THREE.SphereGeometry(0.26, 12, 10);
    body.scale(1, 1.25, 1);
    lanternGeo.push(place(body, x, y - 0.55, z));
    solid.push(paint(place(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 10), x, y - 0.22, z), COL.timber));
    solid.push(paint(place(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 10), x, y - 0.88, z), COL.timber));
    solid.push(paint(place(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 4), x, y - 0.1, z), COL.timber));
    lightAnchors.push(new THREE.Vector3(x, y - 0.55, z));
  };
  hang(-W / 2 - 0.4, D / 2 + 1.45);
  hang(W / 2 + 1.0, D / 2 + 1.45);
  // stone lantern (toro) beside the stepping stones
  const tx = -2.6, tz = D / 2 + 3.4;
  solid.push(paint(place(new THREE.CylinderGeometry(0.45, 0.55, 0.25, 6), tx, 0.12, tz), COL.stoneDark));
  solid.push(paint(place(new THREE.CylinderGeometry(0.14, 0.18, 0.9, 8), tx, 0.7, tz), COL.stone));
  solid.push(paint(place(new THREE.CylinderGeometry(0.4, 0.3, 0.16, 6), tx, 1.2, tz), COL.stone));
  lanternGeo.push(place(box(0.42, 0.36, 0.42), tx, 1.47, tz));
  solid.push(paint(place(new THREE.ConeGeometry(0.62, 0.42, 6), tx, 1.86, tz), COL.stoneDark));
  solid.push(paint(place(new THREE.SphereGeometry(0.1, 8, 6), tx, 2.12, tz), COL.stone));
  lightAnchors.push(new THREE.Vector3(tx, 1.47, tz));

  // --- props: bench with cushions, potted herbs, kettle on a little brazier ---
  const bx = 2.4, bz = D / 2 + 2.9;
  solid.push(paint(place(box(2.2, 0.1, 0.62), bx, 0.5, bz), COL.deck));
  for (const s of [-1, 1]) solid.push(paint(place(box(0.12, 0.5, 0.5), bx + s * 0.9, 0.25, bz), COL.timber));
  solid.push(paint(place(new THREE.CapsuleGeometry(0.2, 0.25, 4, 8), bx - 0.45, 0.62, bz, 0, 0, Math.PI / 2, [1, 0.45, 1]), COL.cushion));
  // red parasol (nodate-gasa) over the bench
  solid.push(paint(place(new THREE.CylinderGeometry(0.035, 0.04, 2.8, 6), bx + 1.38, 1.3, bz - 0.15, 0, 0, 0.12), COL.timber)); // planted beside the bench end, leaning over it
  const umb = new THREE.ConeGeometry(1.5, 0.55, 18, 1, true);
  solid.push(paint(place(umb, bx + 1.2, 2.68, bz - 0.15, 0, 0, 0.12), COL.lanternRed));
  const umbIn = new THREE.ConeGeometry(1.48, 0.53, 18, 1, true);
  umbIn.scale(-1, 1, 1);
  solid.push(paint(place(umbIn, bx + 1.2, 2.66, bz - 0.15, 0, 0, 0.12), '#a8402e'));
  // pots along the veranda edge
  for (let i = 0; i < 4; i++) {
    const px = -W / 2 + 0.4 + i * 0.55, pz = D / 2 + 1.25;
    solid.push(paint(place(new THREE.CylinderGeometry(0.2, 0.15, 0.32, 9), px, FLOOR + 0.06, pz), COL.pot));
    const herb = new THREE.IcosahedronGeometry(0.26, 1);
    solid.push(paint(place(herb, px, FLOOR + 0.36, pz, i, i, 0, [1, 0.8, 1]), new THREE.Color(COL.herb).offsetHSL(0, 0, (i % 2) * 0.06)));
  }
  // kettle on the veranda
  const kx = W / 2 + 0.6, kz = 0.8;
  solid.push(paint(place(new THREE.CylinderGeometry(0.3, 0.26, 0.34, 10), kx, FLOOR + 0.12, kz), COL.stoneDark));
  solid.push(paint(place(new THREE.SphereGeometry(0.24, 12, 8), kx, FLOOR + 0.46, kz, 0, 0, 0, [1, 0.8, 1]), '#3a3a3e'));
  solid.push(paint(place(new THREE.TorusGeometry(0.16, 0.02, 5, 12, Math.PI), kx, FLOOR + 0.62, kz), '#3a3a3e'));
  solid.push(paint(place(new THREE.CylinderGeometry(0.025, 0.04, 0.22, 5), kx + 0.24, FLOOR + 0.5, kz, 0, 0, -0.9), '#3a3a3e'));

  // --- interior: tatami room, clay kettle stove under the chimney, tokonoma alcove, tea table ---
  const MAT_Z = 1.45; // tatami from the back wall to here; wooden entry boards in front of it
  {
    const z0 = -D / 2 + 0.05, rows = 5, mh = (MAT_Z - z0) / rows;
    const x0 = -W / 2 + 0.05, x1 = W / 2 - 0.05, ml = (x1 - x0) / 4;
    for (let r = 0; r < rows; r++) {
      const z = z0 + (r + 0.5) * mh;
      const cuts = r % 2 ? [x0, x0 + ml / 2, x0 + ml * 1.5, x0 + ml * 2.5, x0 + ml * 3.5, x1] : [x0, x0 + ml, x0 + ml * 2, x0 + ml * 3, x1];
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i], b = cuts[i + 1];
        solid.push(paint(place(box(b - a - 0.014, 0.04, mh - 0.014), (a + b) / 2, FLOOR + 0.02, z), (r + i) % 2 ? COL.tatami : COL.tatamiB, 0.02));
        for (const e of [-1, 1]) solid.push(paint(place(box(b - a - 0.014, 0.043, 0.045), (a + b) / 2, FLOOR + 0.0215, z + e * (mh / 2 - 0.03)), COL.heri));
      }
    }
    const pw2 = (W - 0.1) / 9;
    for (let i = 0; i < 9; i++) solid.push(paint(place(box(pw2 - 0.02, 0.02, D / 2 - MAT_Z), -W / 2 + 0.05 + (i + 0.5) * pw2, FLOOR + 0.01, (MAT_Z + D / 2) / 2), i % 2 ? COL.deck : COL.deckDark));
    solid.push(paint(place(box(W - 0.1, 0.05, 0.08), 0, FLOOR + 0.025, MAT_Z), COL.timberLight));
  }
  // clay stove (kamado) with an iron kettle; its flue rises into the chimney
  const kmX = -W / 2 + 1.3, kmZ = -D / 2 + 0.46;
  solid.push(paint(place(new THREE.CylinderGeometry(0.5, 0.56, 0.72, 14), kmX, FLOOR + 0.36, kmZ, 0, 0, 0, [1.15, 1, 0.75]), COL.clay));
  solid.push(paint(place(new THREE.CylinderGeometry(0.52, 0.5, 0.06, 14), kmX, FLOOR + 0.75, kmZ, 0, 0, 0, [1.15, 1, 0.75]), COL.clayDark));
  solid.push(paint(place(new THREE.CircleGeometry(0.17, 12, 0, Math.PI), kmX, FLOOR + 0.04, kmZ + 0.425), '#2a1c14'));
  solid.push(paint(place(new THREE.CircleGeometry(0.09, 10, 0, Math.PI), kmX, FLOOR + 0.04, kmZ + 0.428), '#e0742c'));
  solid.push(paint(place(new THREE.CylinderGeometry(0.13, 0.15, WALL - 0.7, 10), kmX, FLOOR + 0.75 + (WALL - 0.7) / 2, -D / 2 + 0.3), COL.stoneDark));
  const ktZ = kmZ + 0.2;
  solid.push(paint(place(new THREE.SphereGeometry(0.18, 12, 8), kmX, FLOOR + 0.9, ktZ, 0, 0, 0, [1, 0.78, 1]), '#3a3a3e'));
  solid.push(paint(place(new THREE.CylinderGeometry(0.02, 0.035, 0.18, 6), kmX + 0.2, FLOOR + 0.94, ktZ, 0, 0, -0.9), '#3a3a3e'));
  solid.push(paint(place(new THREE.TorusGeometry(0.13, 0.015, 5, 12, Math.PI), kmX, FLOOR + 1.0, ktZ), '#3a3a3e'));
  // tokonoma alcove (back right): raised board, side partition, lintel, hanging scroll, vase with a branch
  const tkX0 = 1.6, tkX1 = W / 2 - 0.05, tkD = 0.62, tkC = (tkX0 + tkX1) / 2;
  solid.push(paint(place(box(tkX1 - tkX0, 0.14, tkD), tkC, FLOOR + 0.11, -D / 2 + tkD / 2), COL.deck));
  solid.push(paint(place(box(tkX1 - tkX0, 0.15, 0.06), tkC, FLOOR + 0.105, -D / 2 + tkD), COL.timber));
  solid.push(paint(place(box(0.06, WALL, tkD), tkX0, FLOOR + WALL / 2, -D / 2 + tkD / 2), COL.plaster));
  solid.push(paint(place(new THREE.CylinderGeometry(0.06, 0.07, WALL, 8), tkX0, FLOOR + WALL / 2, -D / 2 + tkD), COL.timberLight));
  solid.push(paint(place(box(tkX1 - tkX0, 0.32, 0.07), tkC, FLOOR + WALL - 0.24, -D / 2 + tkD), COL.plaster));
  solid.push(paint(place(box(tkX1 - tkX0, 0.07, 0.09), tkC, FLOOR + WALL - 0.42, -D / 2 + tkD), COL.timber));
  solid.push(paint(place(new THREE.PlaneGeometry(0.58, 1.34), tkC, FLOOR + 1.22, -D / 2 + 0.058), '#56614f'));
  solid.push(paint(place(new THREE.PlaneGeometry(0.44, 1.0), tkC, FLOOR + 1.24, -D / 2 + 0.065), COL.scroll));
  for (const [dy, w, h] of [[0.3, 0.05, 0.3], [0.08, 0.22, 0.04], [-0.12, 0.04, 0.34], [-0.2, 0.18, 0.03]]) solid.push(paint(place(new THREE.PlaneGeometry(w, h), tkC, FLOOR + 1.25 + dy, -D / 2 + 0.072), COL.ink));
  for (const dy of [0.6, -0.6]) solid.push(paint(place(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), tkC, FLOOR + 1.22 + dy, -D / 2 + 0.08, 0, 0, Math.PI / 2), COL.timber));
  solid.push(paint(place(new THREE.CylinderGeometry(0.07, 0.09, 0.26, 10), tkX1 - 0.35, FLOOR + 0.31, -D / 2 + 0.3), '#4f6f86'));
  for (const [dx, dy, c] of [[-0.06, 0.5, COL.herb], [0.08, 0.62, '#e9b7c2'], [0.0, 0.72, '#f1cad1']] as [number, number, string][]) solid.push(paint(place(new THREE.IcosahedronGeometry(0.08, 0), tkX1 - 0.35 + dx, FLOOR + dy, -D / 2 + 0.3), c));
  solid.push(paint(place(new THREE.CylinderGeometry(0.008, 0.01, 0.42, 4), tkX1 - 0.35, FLOOR + 0.6, -D / 2 + 0.3, 0, 0, 0.12), COL.timber));
  // low round tea table with a pot and cups, two cushions
  const tbX = 0.4, tbZ = -0.55;
  solid.push(paint(place(new THREE.CylinderGeometry(0.52, 0.52, 0.05, 20), tbX, FLOOR + 0.32, tbZ), COL.timberLight));
  for (const a of [0.8, 2.37, 3.94, 5.5]) solid.push(paint(place(box(0.06, 0.28, 0.06), tbX + Math.cos(a) * 0.36, FLOOR + 0.17, tbZ + Math.sin(a) * 0.36), COL.timber));
  solid.push(paint(place(new THREE.SphereGeometry(0.08, 10, 8), tbX, FLOOR + 0.41, tbZ, 0, 0, 0, [1, 0.8, 1]), '#6d8a6a'));
  for (const a of [0.4, 2.5, 4.4]) solid.push(paint(place(new THREE.CylinderGeometry(0.035, 0.028, 0.05, 8), tbX + Math.cos(a) * 0.27, FLOOR + 0.37, tbZ + Math.sin(a) * 0.27), COL.shoji));
  for (const dz of [-0.8, 0.8]) solid.push(paint(place(box(0.52, 0.07, 0.52), tbX, FLOOR + 0.075, tbZ + dz), COL.cushion));
  // chest of drawers (tansu) with tea tins, left wall
  const tsZ = -1.0;
  solid.push(paint(place(box(0.46, 0.9, 1.0), -W / 2 + 0.28, FLOOR + 0.45, tsZ), COL.timberLight));
  for (const dy of [0.25, 0.5, 0.75]) solid.push(paint(place(box(0.01, 0.02, 0.96), -W / 2 + 0.515, FLOOR + dy, tsZ), COL.timber));
  for (const dy of [0.13, 0.38, 0.63]) solid.push(paint(place(box(0.03, 0.03, 0.14), -W / 2 + 0.52, FLOOR + dy, tsZ), '#3a3a3e'));
  for (const [i, c] of ['#c4503a', '#4f6f86', '#d9b45a'].entries()) solid.push(paint(place(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), -W / 2 + 0.28, FLOOR + 0.98, tsZ - 0.3 + i * 0.25), c));
  // round window seen from inside, and a paper floor lamp (andon)
  solid.push(paint(place(new THREE.TorusGeometry(0.52, 0.07, 6, 20), -W / 2 + 0.06, wallY + 0.15, 0, 0, Math.PI / 2, 0), COL.timber));
  shojiParts.push(place(new THREE.CircleGeometry(0.5, 20), -W / 2 + 0.056, wallY + 0.15, 0, 0, Math.PI / 2, 0));
  const anX = 0.75, anZ = -1.95; // behind the tea table, framed between her and the door post as you walk in
  const andonGeo = place(box(0.34, 0.52, 0.34), anX, FLOOR + 0.62, anZ);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) solid.push(paint(place(box(0.035, 0.95, 0.035), anX + dx * 0.18, FLOOR + 0.475, anZ + dz * 0.18), COL.timber));
  for (const y of [0.34, 0.9]) solid.push(paint(place(box(0.4, 0.035, 0.4), anX, FLOOR + y, anZ), COL.timber));
  for (const dz of [-1, 1]) solid.push(paint(place(box(0.36, 0.02, 0.02), anX, FLOOR + 0.62, anZ + dz * 0.175), COL.timber));
  // the room is lit by the andon: a warm pool that falls off toward the walls and the door
  // daylight through the paper walls: a soft white fill from the middle of the room (off at night)
  const dayLight = new THREE.PointLight(0xfff4e6, 0, 9, 1);
  dayLight.position.set(0, FLOOR + 1.5, 0.6);
  group.add(dayLight);
  const roomLight = new THREE.PointLight(0xffe4c4, 0, 4.6, 2);
  roomLight.position.set(anX, FLOOR + 0.62, anZ + 0.3);
  group.add(roomLight);

  // --- assemble ---
  const solidMesh = new THREE.Mesh(merge(solid), toon({ vertexColors: true, rim: 0.25 }));
  const roofMesh = new THREE.Mesh(merge(roofParts), toon({ vertexColors: true, rim: 0.35, side: THREE.DoubleSide }));
  const roofDarkMesh = new THREE.Mesh(merge(roofDark), toon({ vertexColors: true, rim: 0.2 }));
  const shojiMat = toon({ color: COL.shoji, emissive: '#ffbf6a', emissiveIntensity: 0, rim: 0.1 });
  shojiMat.emissiveMap = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const grd = g.createRadialGradient(32, 38, 2, 32, 34, 46);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.55, '#c9c9c9'); grd.addColorStop(1, '#6e6e6e');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const shojiMesh = new THREE.Mesh(merge(shojiParts.map((g) => paint(g, '#ffffff')), true), shojiMat);
  const norenMesh = new THREE.Mesh(merge(noren), toon({ vertexColors: true, side: THREE.DoubleSide, sway: 0.25, swayHeight: 4 }));
  const lanternMesh = new THREE.Mesh(merge(lanternGeo.map((g) => paint(g, '#ffffff'))), lanternMat);
  const andonMat = toon({ color: COL.lanternPaper, emissive: '#ffcf8a', emissiveIntensity: 0, rim: 0.1 });
  const andonMesh = new THREE.Mesh(merge([paint(andonGeo, '#ffffff')]), andonMat);
  andonMesh.castShadow = false;
  group.add(andonMesh);
  for (const m of [solidMesh, roofMesh, roofDarkMesh, shojiMesh, norenMesh, lanternMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  return { group, glowMaterials: [shojiMat, lanternMat], shojiMat, andonMat, lightAnchors, chimneyTop, roomLight, dayLight };
}
