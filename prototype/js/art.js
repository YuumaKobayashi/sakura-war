'use strict';
/* =========================================================
 * art.js —— 美术资源全部由程序生成（不需要图片文件）
 *   PAL       调色板（暗黑奇幻：深石、金箔、幽光）
 *   ICONS     24×24 矢量图标：职业、阵营、装备、野怪、界面；同一份路径既能画在画布上，也能生成 SVG
 *   cardArt   每张卡的插画：阵营决定背景纹样，职业决定中间的徽记，品质决定金属质感
 *   glowSprite / stoneTexture  画布特效用的预渲染贴图
 * ========================================================= */

const PAL = {
  void: '#06050a', night: '#0e0c15', stone: '#17141f', stone2: '#211d2b', stone3: '#2e2839', edge: '#463d52',
  gold: '#e6c47e', gold2: '#b48c48', gold3: '#6d5227', goldHi: '#fff3cf',
  parch: '#ece1c8', parch2: '#b8ac95', mute: '#81788c',
  ally: '#46d6c8', enemy: '#ff4d5e', life: '#58d68d', mana: '#58a6ff', shield: '#e8eef7',
  ember: '#ff8a3d', arcane: '#7cc8ff', violet: '#a77bff',
};
// 品质的金属色：[亮, 中, 暗]
const TIER_METAL = {
  B: ['#f0c79a', '#b9824e', '#5e3b1f'],    // 青铜
  A: ['#eef4ff', '#9fb2cf', '#4a5873'],    // 秘银
  S: ['#fff3cf', '#e6b04a', '#7a5214'],    // 黄金
};

// 深色背景下阵营要更亮的颜色
const FACTION_GLOW = {
  fire: '#ff6a3d', frost: '#7fd6ff', thunder: '#ffd23f', forest: '#6fdc7a', mech: '#b9c6d2',
  shadow: '#a97bff', holy: '#ffe6a0', ocean: '#3f9dff', desert: '#eda35a', star: '#ff7ad6',
};
for (const f of FACTIONS) f.color = FACTION_GLOW[f.id];
const ITEM_GLOW = { sword: '#ff6a4a', bow: '#ffcf4a', chain: '#c9d3de', cloak: '#b893ff', orb: '#5fb2ff', belt: '#6fdc7a' };
for (const it of Object.values(ITEMS)) {
  if (it.comp) it.color = ITEM_GLOW[it.id];
  else { it.color = ITEM_GLOW[it.parts[0]]; it.color2 = ITEM_GLOW[it.parts[1]]; }
}

// ---------------- 工具 ----------------
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
function mix(h1, h2, t) {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const c = k => Math.round((a >> k & 255) * (1 - t) + (b >> k & 255) * t);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// ---------------- 图标 ----------------
// 生成型路径
function starD(cx, cy, n, r1, r2, rot = -Math.PI / 2) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = rot + i * Math.PI / n, r = i % 2 ? r2 : r1;
    d += (i ? 'L' : 'M') + (cx + Math.cos(a) * r).toFixed(2) + ' ' + (cy + Math.sin(a) * r).toFixed(2);
  }
  return d + 'Z';
}
function circleD(cx, cy, r) { return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`; }
function gearD(cx, cy, teeth, r1, r2, hole) {
  let d = '';
  const step = Math.PI * 2 / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [[a - step * .22, r2], [a - step * .12, r1], [a + step * .12, r1], [a + step * .22, r2], [a + step * .5, r2]];
    for (const [ang, r] of pts) d += (d ? 'L' : 'M') + (cx + Math.cos(ang) * r).toFixed(2) + ' ' + (cy + Math.sin(ang) * r).toFixed(2);
  }
  return d + 'Z' + circleD(cx, cy, hole);
}
// 一片樱花花瓣：根部在 (cx, cy)，朝 rot 方向伸出 len，尖端带小缺口
function petalD(cx, cy, len, rot = 0) {
  const p = (x, y) => (cx + (x * Math.cos(rot) - y * Math.sin(rot)) * len).toFixed(2) + ' ' + (cy + (x * Math.sin(rot) + y * Math.cos(rot)) * len).toFixed(2);
  return `M${p(0, -.07)}C${p(-.34, -.47)} ${p(-.5, -.85)} ${p(-.16, -1)}L${p(0, -.85)}L${p(.16, -1)}C${p(.5, -.85)} ${p(.34, -.47)} ${p(0, -.07)}Z`;
}
function sakuraD(cx, cy, r) {
  let d = '';
  for (let i = 0; i < 5; i++) d += petalD(cx, cy, r, i * Math.PI * 2 / 5);
  return d;
}
function sunD() {
  let d = circleD(12, 12, 4.6);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, b = .28;
    const p = (ang, r) => (12 + Math.cos(ang) * r).toFixed(2) + ' ' + (12 + Math.sin(ang) * r).toFixed(2);
    d += `M${p(a - b, 6.6)}L${p(a, 11.2)}L${p(a + b, 6.6)}Z`;
  }
  return d;
}

// f: 填充路径（evenodd），s: 描边路径，w: 描边宽
const ICONS = {
  // 职业
  guard:    { f: 'M12 1.8 20.2 4.8V11c0 5.4-3.4 9.5-8.2 11.2C7.2 20.5 3.8 16.4 3.8 11V4.8Z M12 5.2 6.6 7.1V11c0 3.7 2.1 6.6 5.4 8.1Z' },
  brawler:  { f: 'M13.6 2.2c3.9.8 6.9 3.6 8.2 7.6l-4.8 2-1.6-1.6L5.2 20.4 3.4 18.6 13.6 8.4 12 6.8Z M14.6 4.5l-.9 2.3 3.3 3.3 2.2-1c-.9-2.2-2.5-3.8-4.6-4.6Z' },
  knight:   { f: 'M12 1.6c-4.9 0-8.2 3.9-8.2 9V21h5v-4.6h6.4V21h5V10.6c0-5.1-3.3-9-8.2-9Z M6.4 9.2h11.2v2.4H6.4Z M11 3.2h2v5h-2Z' },
  assassin: { f: 'M12 .8 14.4 11H17v2.1h-3.4V18h1v2h-1v3h-3.2v-3h-1v-2h1v-4.9H7V11h2.6Z' },
  marksman: { s: 'M6.5 2.5c8.6 3 8.6 16 0 19 M6.5 2.5v19 M2.5 12h17 M16.5 8.8 20 12l-3.5 3.2 M4.5 10l-2 2 2 2', w: 2 },
  mage:     { f: 'M17 1.5l1.25 4.25L22.5 7l-4.25 1.25L17 12.5l-1.25-4.25L11.5 7l4.25-1.25Z', s: 'M14.2 10.2 4 21.5', w: 2.4 },
  priest:   { f: 'M12 1.8c-3 0-4.6 2.5-4.6 5.1 0 2.2 1.4 4 3 5.1H5v2.6h5.4V22h3.2v-7.4H19V12h-5.4c1.6-1.1 3-2.9 3-5.1 0-2.6-1.6-5.1-4.6-5.1Z M12 4.4c1.2 0 2 1.1 2 2.5 0 1.6-1 3-2 3.8-1-.8-2-2.2-2-3.8 0-1.4.8-2.5 2-2.5Z' },
  warlock:  { f: 'M12 1.8c-5 0-8.2 3.6-8.2 8.2 0 3 1.5 5 3.2 6.1V19h2v2.4h6V19h2v-2.9c1.7-1.1 3.2-3.1 3.2-6.1 0-4.6-3.2-8.2-8.2-8.2Z M8.6 8.6a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4Z M15.4 8.6a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4Z M12 13.4l1.4 2.8h-2.8Z' },
  // 阵营
  fire:    { f: 'M12.3 1.5c.8 4 5.2 6.4 5.2 11.6 0 4.6-2.6 8.4-5.6 8.4S6.5 18.9 6.5 15c0-3.2 1.9-4.9 2.5-7.6 1.5 1.5 1.6 3.2 1.4 4.6 2-2.2 2.6-6 1.9-10.5Z M12 21.5c-1.7 0-2.9-1.5-2.9-3.4 0-2 1.7-3 2.4-5 1.2 1.6 3.4 2.9 3.4 5 0 2-1.2 3.4-2.9 3.4Z' },
  frost:   { s: 'M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10 M9.3 3.3 12 6l2.7-2.7 M9.3 20.7 12 18l2.7 2.7 M3.6 10.6l3.7-1-1-3.7 M20.4 13.4l-3.7 1 1 3.7 M3.6 13.4l3.7 1-1 3.7 M20.4 10.6l-3.7-1 1-3.7', w: 1.8 },
  thunder: { f: 'M13.6 1.5 4.5 13.4h6.3L9.6 22.5l9.9-12.4h-6.4Z' },
  forest:  { f: 'M20.6 2.4C10.8 2.6 4.8 7.6 4.8 14.6c0 1.9.5 3.5 1.4 4.8l-2.6 2.6 1.3 1.3 2.7-2.6c1.3.8 2.9 1.2 4.5 1.2 6.4 0 9.8-6.7 8.5-19.5Z M8.2 18.6 16.4 8.4l-1-.8-8.4 10.1Z' },
  mech:    { f: gearD(12, 12, 8, 10.6, 7.6, 3.2) },
  shadow:  { f: 'M14.5 1.8A10.2 10.2 0 1 0 22.2 16 8.2 8.2 0 1 1 14.5 1.8Z' },
  holy:    { f: sunD() },
  ocean:   { f: 'M1.8 14.6c2.6-4.3 6.6-4.8 8.9-1.6 1.4 1.9 3.6 2.3 5.4.6-2.4-.1-3.9-2.5-2.7-5.2 1.7-3.6 7.1-3.4 8.8 1V22H1.8Z' },
  desert:  { f: 'M11.2 5.2 22.2 21H.8Z M11.2 9.6l-5.4 8h10.8Z M19.2 1.6a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z' },
  star:    { f: starD(12, 12.6, 5, 10.8, 4.4) },
  // 装备部件
  sword:   { f: 'M20.8 1.6h1.6v1.6L11.2 14.4l1.4 1.4-1.4 1.4-1.4-1.4-3.6 3.6.6 2.2-1.2 1.2L3 20.4l-1.4-2.6 1.2-1.2 2.2.6 3.6-3.6-1.4-1.4 1.4-1.4 1.4 1.4Z' },
  bow:     { s: 'M6.5 2.5c8.6 3 8.6 16 0 19 M6.5 2.5v19 M2.5 12h17 M16.5 8.8 20 12l-3.5 3.2', w: 2 },
  chain:   { f: 'M7 2.6 10 4.2h4l3-1.6 4.4 3.4-2.2 4.4-1.2-1V21H6V9.4L4.8 10.4 2.6 6Z M9.6 9.2h4.8v1.8H9.6Z M9.6 12.8h4.8v1.8H9.6Z M9.6 16.4h4.8v1.8H9.6Z' },
  cloak:   { f: 'M12 1.8c-1.9 0-3.1 1.1-3.1 2.6L3.6 21.2c3.1 1.2 5.6.2 8.4 1 2.8-.8 5.3.2 8.4-1L15.1 4.4c0-1.5-1.2-2.6-3.1-2.6Z M12 7.2l-1.4 6 1.4 1.4 1.4-1.4Z' },
  orb:     { f: circleD(12, 10.4, 7.6) + 'M9.2 6.4a3 3 0 0 0-2.4 2.8h1.6a1.6 1.6 0 0 1 1.2-1.4Z M7 19.2h10l1.6 3H5.4Z' },
  belt:    { f: 'M1.6 9h20.8v6H1.6Z M8.6 7.6h6.8v8.8H8.6Z M10.6 10.2h2.8v3.6h-2.8Z' },
  // 野怪
  wolf:    { f: 'M3.6 2.4 9 7.6h6l5.4-5.2-.6 9.6c0 5.2-3.5 9.6-7.8 9.6S4.2 17.2 4.2 12Z M8 11.2l2.6 1.4-2.2 1.2Z M16 11.2l-2.6 1.4 2.2 1.2Z M10.4 17h3.2L12 19Z' },
  alpha:   { f: 'M3.6 6.4 9 10.4h6l5.4-4-.6 7.2c0 4.4-3.5 8-7.8 8s-7.8-3.6-7.8-8Z M8 13.4l2.6 1.2-2.2 1Z M16 13.4l-2.6 1.2 2.2 1Z M7 1.6l2.2 2.4L12 1l2.8 3L17 1.6v5H7Z' },
  golem:   { f: 'M5 3.2 12 1.4l7 1.8 2 7-1.2 8.2L12 22.6l-7.8-4.2L3 10.2Z M7.6 9.4h3.2v2.4H7.6Z M13.2 9.4h3.2v2.4h-3.2Z M8.4 15.4h7.2v1.6H8.4Z' },
  owl:     { f: 'M4 2.4 8.4 6h7.2L20 2.4v9.4c0 5.4-3.6 10-8 10s-8-4.6-8-10Z M8.6 8.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z M15.4 8.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z M12 13.2l1.4 2.6L12 17.6l-1.4-1.8Z' },
  dragon:  { f: 'M2.2 2.6 8 7.2h8l5.8-4.6-2.4 7.4c.6 1.2.6 2.6 0 3.8L15 22h-6l-4.4-8.2c-.6-1.2-.6-2.6 0-3.8Z M7.6 11l3 1.6-2.6 1Z M16.4 11l-3 1.6 2.6 1Z M10 18.4h4l-2 2Z' },
  // 界面
  heart:   { f: 'M12 21.2S2.6 15.6 2.6 8.8C2.6 5.6 4.9 3.4 7.6 3.4c1.9 0 3.4 1 4.4 2.6 1-1.6 2.5-2.6 4.4-2.6 2.7 0 5 2.2 5 5.4 0 6.8-9.4 12.4-9.4 12.4Z' },
  sakura:  { f: sakuraD(12, 12.8, 11.4) },
  cherry:  { f: circleD(7, 17, 4.9) + circleD(17.4, 15.6, 4.9), s: 'M7.4 12.4C8 8.4 10.4 5 14.4 2.4 M17 11C16.8 7.6 16 4.8 14.4 2.4', w: 2 },
  coin:    { f: circleD(12, 12, 10) + 'M9.4 9.4h5.2v5.2H9.4Z' },
  lock:    { f: 'M5 10.4h14V22H5Z M10.8 14h2.4v4.4h-2.4Z', s: 'M7.8 10.4V7.6a4.2 4.2 0 0 1 8.4 0v2.8', w: 2.2 },
  unlock:  { f: 'M5 10.4h14V22H5Z M10.8 14h2.4v4.4h-2.4Z', s: 'M7.8 10.4V7.6a4.2 4.2 0 0 1 8.2-1.4', w: 2.2 },
  refresh: { s: 'M19.6 9A8 8 0 0 0 5 7.4 M4.4 15A8 8 0 0 0 19 16.6', w: 2.4, f: 'M20.8 3.4v6.8H14Z M3.2 20.6v-6.8H10Z' },
  person:  { f: circleD(12, 7.4, 4.9) + 'M2.8 21.6c.4-5.4 4-8 9.2-8s8.800 2.600 9.200 8Z' },
  book:    { s: 'M12 6.5C10 5 7 4.5 3 4.8v13.4c4-.3 7 .2 9 1.8 2-1.6 5-2.1 9-1.8V4.8c-4-.3-7 .2-9 1.7Z M12 6.5V20 M6 8.6c1.4 0 2.6.2 3.6.6 M6 11.6c1.4 0 2.6.2 3.6.6 M18 8.6c-1.4 0-2.6.2-3.6.6 M18 11.6c-1.4 0-2.6.2-3.6.6', w: 1.9 },
  sound:   { f: 'M3 9h4l5-4.4v14.8L7 15H3Z', s: 'M15.4 8.6a5 5 0 0 1 0 6.8 M18.2 5.8a9 9 0 0 1 0 12.4', w: 2 },
  mute:    { f: 'M3 9h4l5-4.4v14.8L7 15H3Z', s: 'M15.6 9.2l5.2 5.6 M20.8 9.2l-5.2 5.6', w: 2.2 },
  swords:  { f: 'M3 2.4h3.4l8.8 8.8-1.7 1.7L4.7 4.1Z M21 2.4h-3.4l-6.4 6.4 1.7 1.7 6.4-6.4Z M6.2 13.4l4.4 4.4-1.6 1.6-1.2-1.2-2.6 2.6-1.6-1.6 2.6-2.6-1.2-1.2Z M17.8 13.4l-4.4 4.4 1.6 1.6 1.2-1.2 2.6 2.6 1.6-1.6-2.6-2.6 1.2-1.2Z' },
  xp:      { f: starD(12, 12, 4, 10.5, 3.2) },
  crown:   { f: 'M2.6 7.4 7.6 12 12 4.4 16.4 12l5-4.6-2 12.2H4.6Z M4.6 20.8h14.8v1.8H4.6Z' },
  chart:   { f: 'M3 20h18v2H3Z M5 12h3v7H5Z M10.5 7h3v12h-3Z M16 3h3v16h-3Z' },
  home:    { f: 'M12 2.2 22.4 11.4h-3.2V21.400h-5.200v-6.400h-4V21.400H4.800V11.400H1.600Z' },
  expand:  { s: 'M3.6 9V3.600H9 M15 3.600h5.400V9 M20.400 15v5.400H15 M9 20.400H3.600V15', w: 2.6 },
  shrink:  { s: 'M9 3.600V9H3.600 M15 3.600V9h5.400 M20.400 15H15v5.400 M9 20.400V15H3.600', w: 2.6 },
  pause:   { f: 'M5.400 3.600h4.700v16.800H5.400Z M13.900 3.600h4.700v16.800h-4.700Z' },
  play:    { f: 'M6.600 3 20.800 12 6.600 21Z' },
  menu:    { s: 'M4 6.200h16 M4 12h16 M4 17.800h16', w: 2.8 },
  close:   { s: 'M5.800 5.800 18.200 18.200 M18.200 5.800 5.800 18.200', w: 3 },
  exit:    { s: 'M13.400 4H4.800v16h8.600 M10 12h10 M16.200 7.600 20.600 12l-4.400 4.400', w: 2.4 },
  flag:    { f: 'M4.600 2.200h2.300v19.600H4.600Z M8.200 3.800c3.600-1.700 6.400 1.500 11.600-.3l-2.400 4.800 2.400 4.800c-5.200 1.800-8-1.400-11.600.3Z' },
  cards:   { f: 'M9 2.400h12v15.800H9Z M11.200 4.600v11.400h7.600V4.600Z M12.800 8.200 15 6.200l2.200 2v3.600L15 14l-2.200-2.200Z', s: 'M6 6.200 3.400 6.800 5.800 21l9.400-.4', w: 2 },
  skull:   { f: 'M12 2c-4.8 0-8 3.4-8 7.8 0 2.8 1.4 4.8 3 5.8V19h2v2h6v-2h2v-3.4c1.6-1 3-3 3-5.8C20 5.4 16.8 2 12 2Z M8.6 8.4a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z M15.4 8.4a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z' },
};

const _path2d = {};
function iconPaths(id) {
  if (_path2d[id]) return _path2d[id];
  const ic = ICONS[id];
  return (_path2d[id] = { f: ic.f ? new Path2D(ic.f) : null, s: ic.s ? new Path2D(ic.s) : null, w: ic.w || 2 });
}
// 画布上画图标：(x, y) 是中心，size 是边长
function drawIcon(g, id, x, y, size, o = {}) {
  const p = iconPaths(id);
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 24, size / 24);
  if (o.outline) {
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = o.outline; g.lineWidth = o.outlineW || 3;
    if (p.f) g.stroke(p.f);
    if (p.s) { g.lineWidth = p.w + (o.outlineW || 3); g.stroke(p.s); }
  }
  const fill = o.fill || '#fff';
  if (p.f) { g.fillStyle = fill; g.fill(p.f, 'evenodd'); }
  if (p.s) { g.strokeStyle = fill; g.lineWidth = p.w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(p.s); }
  g.restore();
}
// DOM 里用的 SVG
function iconSVG(id, cls = '') {
  const ic = ICONS[id];
  if (!ic) return '';
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">` +
    (ic.f ? `<path d="${ic.f}" fill="currentColor" fill-rule="evenodd"/>` : '') +
    (ic.s ? `<path d="${ic.s}" fill="none" stroke="currentColor" stroke-width="${ic.w || 2}" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
    '</svg>';
}

// ---------------- 预渲染贴图 ----------------
const _glow = {};
// 径向光晕贴图，配合 'lighter' 合成使用
function glowSprite(color, size = 64) {
  const k = color + size;
  if (_glow[k]) return _glow[k];
  const c = makeCanvas(size, size), g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, hexA(color, 1)); gr.addColorStop(.25, hexA(color, .55)); gr.addColorStop(1, hexA(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return (_glow[k] = c);
}

// 石材噪点贴图（可平铺）
const stoneTexture = (() => {
  let tex = null;
  return function () {
    if (tex) return tex;
    const S = 256, c = makeCanvas(S, S), g = c.getContext('2d');
    const R = makeRand(mulberry32(4242));
    g.fillStyle = '#1a1c22'; g.fillRect(0, 0, S, S);
    // 大块明暗
    for (let i = 0; i < 70; i++) {
      const x = R.fn() * S, y = R.fn() * S, r = 20 + R.fn() * 60;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        const a = R.fn() * .06;
        gr.addColorStop(0, R.chance(.5) ? `rgba(255,240,220,${a})` : `rgba(0,0,0,${a * 1.6})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
    // 细颗粒
    const img = g.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (R.fn() - .5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    // 裂纹
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      let x = R.fn() * S, y = R.fn() * S; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (R.fn() - .5) * 30; y += (R.fn() - .5) * 30; g.lineTo(x, y); }
      g.stroke();
    }
    return (tex = c);
  };
})();

// ---------------- 卡牌插画 ----------------
// 每个阵营一种背景纹样
const MOTIFS = {
  fire(g, w, h, R, col) {
    for (let i = 0; i < 7; i++) {
      const s = h * (.35 + R.fn() * .5);
      g.globalAlpha = .12 + R.fn() * .18;
      drawIcon(g, 'fire', R.fn() * w, h - s * .35, s, { fill: col });
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 30; i++) { g.fillStyle = hexA(R.chance(.5) ? '#ffd27a' : col, .5 + R.fn() * .5); g.fillRect(R.fn() * w, R.fn() * h, 1.6, 1.6); }
  },
  frost(g, w, h, R, col) {
    g.strokeStyle = hexA(col, .35); g.lineWidth = 1.2;
    for (let i = 0; i < 16; i++) {
      const x = R.fn() * w, y = R.chance(.5) ? h : 0, len = h * (.3 + R.fn() * .5), a = (y ? -1 : 1) * (Math.PI / 2 + (R.fn() - .5) * .9);
      g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.lineTo(x + 6, y); g.closePath();
      g.fillStyle = hexA(col, .05 + R.fn() * .1); g.fill(); g.stroke();
    }
  },
  thunder(g, w, h, R, col) {
    for (let i = 0; i < 4; i++) {
      let x = R.fn() * w, y = 0;
      g.beginPath(); g.moveTo(x, y);
      while (y < h) { x += (R.fn() - .5) * w * .25; y += h * (.08 + R.fn() * .1); g.lineTo(x, y); }
      g.strokeStyle = hexA(col, .55); g.lineWidth = 2.2; g.stroke();
      g.strokeStyle = hexA('#ffffff', .5); g.lineWidth = .8; g.stroke();
    }
  },
  forest(g, w, h, R, col) {
    for (let i = 0; i < 14; i++) {
      g.save(); g.translate(R.fn() * w, R.fn() * h); g.rotate(R.fn() * Math.PI * 2);
      g.globalAlpha = .1 + R.fn() * .2; drawIcon(g, 'forest', 0, 0, 14 + R.fn() * 30, { fill: col }); g.restore();
    }
  },
  mech(g, w, h, R, col) {
    for (let i = 0; i < 6; i++) {
      g.save(); g.translate(R.fn() * w, R.fn() * h); g.rotate(R.fn() * 2);
      g.globalAlpha = .1 + R.fn() * .14; drawIcon(g, 'mech', 0, 0, 30 + R.fn() * h * .6, { fill: col }); g.restore();
    }
    g.strokeStyle = hexA(col, .14); g.lineWidth = 1;
    for (let y = 6; y < h; y += 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  },
  shadow(g, w, h, R, col) {
    for (let i = 0; i < 12; i++) {
      const x = R.fn() * w, y = h * (.4 + R.fn() * .7), r = 20 + R.fn() * 50;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, hexA(col, .22)); gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = .25; drawIcon(g, 'shadow', w * (.2 + R.fn() * .6), h * .22, h * .38, { fill: col }); g.globalAlpha = 1;
  },
  holy(g, w, h, R, col) {
    const cx = w / 2, cy = -h * .1;
    for (let i = 0; i < 18; i++) {
      const a = Math.PI * (.1 + .8 * i / 17) + (R.fn() - .5) * .05;
      g.beginPath(); g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a - .03) * h * 2, cy + Math.sin(a - .03) * h * 2); g.lineTo(cx + Math.cos(a + .03) * h * 2, cy + Math.sin(a + .03) * h * 2);
      g.fillStyle = hexA(col, .06 + R.fn() * .08); g.fill();
    }
  },
  ocean(g, w, h, R, col) {
    for (let k = 0; k < 5; k++) {
      const y0 = h * (.45 + k * .12), amp = 3 + R.fn() * 4, ph = R.fn() * 6;
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 + Math.sin(x / w * 9 + ph) * amp);
      g.lineTo(w, h); g.closePath(); g.fillStyle = hexA(col, .08 + k * .03); g.fill();
    }
  },
  desert(g, w, h, R, col) {
    const sx = w * (.2 + R.fn() * .6), sy = h * .28, sr = h * .2;
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
    gr.addColorStop(0, hexA('#ffe2a8', .5)); gr.addColorStop(1, hexA(col, 0));
    g.fillStyle = gr; g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    for (let k = 0; k < 3; k++) {
      const y0 = h * (.62 + k * .12);
      g.beginPath(); g.moveTo(0, h);
      g.quadraticCurveTo(w * R.fn(), y0 - h * .15, w, y0 + (R.fn() - .5) * 10); g.lineTo(w, h); g.closePath();
      g.fillStyle = hexA(col, .1 + k * .05); g.fill();
    }
  },
  star(g, w, h, R, col) {
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const x = R.fn() * w, y = R.fn() * h, r = R.fn() * 1.6 + .3;
      g.fillStyle = hexA(R.chance(.3) ? col : '#ffffff', .4 + R.fn() * .6); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      if (i < 6) pts.push([x, y]);
    }
    g.strokeStyle = hexA(col, .35); g.lineWidth = .8; g.beginPath();
    pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
  },
};

// 金属渐变填充
function metalFill(g, tier, y0, y1) {
  const m = TIER_METAL[tier], gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, m[0]); gr.addColorStop(.45, m[1]); gr.addColorStop(.55, m[2]); gr.addColorStop(1, m[1]);
  return gr;
}

// ---------------- 角色剪影 ----------------
// 逆光半身像：身体是深色剪影，边缘一圈阵营色的轮廓光，眼睛和法器发光。
// 职业决定头饰和武器；每张卡按种子随机一点姿态。
function heroShape(cls, hx, hy, u, H, R) {
  const body = new Path2D(), gear = new Path2D(), glow = [];   // glow: [x, y, r] 发光点
  const broad = ['guard', 'knight', 'brawler'].includes(cls);
  const sw = broad ? 3.2 : 2.8;
  // 躯干和肩
  body.moveTo(hx - sw - .5 * u / u, H);
  body.moveTo(hx - (sw + .3) * u, H);
  body.lineTo(hx - sw * u, hy + 2.7 * u);
  body.quadraticCurveTo(hx - (sw - .2) * u, hy + 1.55 * u, hx - 1.3 * u, hy + 1.45 * u);
  body.lineTo(hx - .5 * u, hy + .85 * u); body.lineTo(hx + .5 * u, hy + .85 * u);
  body.lineTo(hx + 1.3 * u, hy + 1.45 * u);
  body.quadraticCurveTo(hx + (sw - .2) * u, hy + 1.55 * u, hx + sw * u, hy + 2.7 * u);
  body.lineTo(hx + (sw + .3) * u, H); body.closePath();
  // 头
  body.ellipse(hx, hy, .82 * u, 1 * u, 0, 0, Math.PI * 2);
  // 肩甲
  if (broad) for (const sx of [-1, 1]) { body.moveTo(hx + sx * 2.3 * u + 1.15 * u, hy + 1.9 * u); body.ellipse(hx + sx * 2.3 * u, hy + 1.9 * u, 1.15 * u, .8 * u, sx * .3, 0, Math.PI * 2); }
  const eyes = (dy = 0, c = 1) => { glow.push([hx - .32 * u, hy + dy * u, .2 * u * c], [hx + .32 * u, hy + dy * u, .2 * u * c]); };

  switch (cls) {
    case 'guard': // 桶盔 + 羽饰 + 鸢形盾
      gear.moveTo(hx - 1.05 * u, hy + .9 * u); gear.lineTo(hx - 1.05 * u, hy - .5 * u);
      gear.quadraticCurveTo(hx - 1.05 * u, hy - 1.45 * u, hx, hy - 1.5 * u); gear.quadraticCurveTo(hx + 1.05 * u, hy - 1.45 * u, hx + 1.05 * u, hy - .5 * u);
      gear.lineTo(hx + 1.05 * u, hy + .9 * u); gear.closePath();
      gear.moveTo(hx, hy - 1.4 * u); gear.quadraticCurveTo(hx - 1.6 * u, hy - 3 * u, hx - 2.4 * u, hy - 1.2 * u); gear.quadraticCurveTo(hx - 1.2 * u, hy - 2 * u, hx, hy - 1.1 * u);
      gear.moveTo(hx - 3.6 * u, hy + 2.2 * u); gear.lineTo(hx - .4 * u, hy + 2.2 * u); gear.lineTo(hx - .6 * u, hy + 4.4 * u);
      gear.quadraticCurveTo(hx - 2 * u, hy + 6.2 * u, hx - 2 * u, hy + 6.6 * u); gear.quadraticCurveTo(hx - 2 * u, hy + 6.2 * u, hx - 3.4 * u, hy + 4.4 * u); gear.closePath();
      glow.push([hx - .5 * u, hy - .05 * u, .14 * u], [hx + .5 * u, hy - .05 * u, .14 * u]);
      break;
    case 'knight': // 角盔 + 骑枪
      gear.moveTo(hx - 1 * u, hy + .8 * u); gear.lineTo(hx - 1 * u, hy - .4 * u); gear.quadraticCurveTo(hx - 1 * u, hy - 1.35 * u, hx, hy - 1.4 * u);
      gear.quadraticCurveTo(hx + 1 * u, hy - 1.35 * u, hx + 1 * u, hy - .4 * u); gear.lineTo(hx + 1 * u, hy + .8 * u); gear.closePath();
      for (const sx of [-1, 1]) { gear.moveTo(hx + sx * .8 * u, hy - .8 * u); gear.quadraticCurveTo(hx + sx * 2.2 * u, hy - 1.2 * u, hx + sx * 2 * u, hy - 2.9 * u); gear.quadraticCurveTo(hx + sx * 1.5 * u, hy - 1.6 * u, hx + sx * .6 * u, hy - 1.2 * u); gear.closePath(); }
      gear.moveTo(hx + 2.4 * u, H); gear.lineTo(hx + 3.6 * u, hy - 3.6 * u); gear.lineTo(hx + 3.9 * u, hy - 3.5 * u); gear.lineTo(hx + 3 * u, H); gear.closePath();
      gear.moveTo(hx + 3.55 * u, hy - 3.1 * u); gear.lineTo(hx + 5.2 * u, hy - 2.4 * u); gear.lineTo(hx + 3.4 * u, hy - 2 * u); gear.closePath();
      glow.push([hx, hy, .16 * u]);
      break;
    case 'brawler': // 犄角 + 扛在肩上的斧
      for (const sx of [-1, 1]) { gear.moveTo(hx + sx * .5 * u, hy - .7 * u); gear.quadraticCurveTo(hx + sx * 1.8 * u, hy - 1.1 * u, hx + sx * 1.9 * u, hy - 2.4 * u); gear.quadraticCurveTo(hx + sx * 1.3 * u, hy - 1.4 * u, hx + sx * .3 * u, hy - .3 * u); gear.closePath(); }
      gear.moveTo(hx + 1.6 * u, hy + 3.4 * u); gear.lineTo(hx + 4.2 * u, hy - 2.4 * u); gear.lineTo(hx + 4.6 * u, hy - 2.2 * u); gear.lineTo(hx + 2.1 * u, hy + 3.6 * u); gear.closePath();
      gear.moveTo(hx + 3.9 * u, hy - 1.6 * u); gear.quadraticCurveTo(hx + 6.2 * u, hy - 2.6 * u, hx + 5.6 * u, hy - .2 * u); gear.quadraticCurveTo(hx + 5 * u, hy - 1 * u, hx + 4.4 * u, hy - .6 * u); gear.closePath();
      eyes(.05, .8);
      break;
    case 'assassin': // 尖兜帽 + 面罩 + 反握匕首
      gear.moveTo(hx - 1.35 * u, hy + 1.5 * u); gear.quadraticCurveTo(hx - 1.6 * u, hy - .7 * u, hx + .3 * u, hy - 2.1 * u);
      gear.quadraticCurveTo(hx + 1.6 * u, hy - .6 * u, hx + 1.35 * u, hy + 1.5 * u); gear.closePath();
      gear.moveTo(hx + 2.4 * u, hy + 2.2 * u); gear.lineTo(hx + 3.4 * u, hy - .8 * u); gear.lineTo(hx + 3.1 * u, hy + 2.4 * u); gear.closePath();
      gear.moveTo(hx - 2.4 * u, hy + 2.6 * u); gear.lineTo(hx - 3.6 * u, hy - .2 * u); gear.lineTo(hx - 3.1 * u, hy + 2.8 * u); gear.closePath();
      eyes(-.05, 1.1);
      break;
    case 'marksman': // 圆兜帽 + 羽毛 + 长弓
      gear.moveTo(hx - 1.2 * u, hy + 1.4 * u); gear.quadraticCurveTo(hx - 1.5 * u, hy - 1.5 * u, hx, hy - 1.55 * u); gear.quadraticCurveTo(hx + 1.5 * u, hy - 1.5 * u, hx + 1.2 * u, hy + 1.4 * u); gear.closePath();
      gear.moveTo(hx + .8 * u, hy - 1.2 * u); gear.quadraticCurveTo(hx + 2.2 * u, hy - 2.8 * u, hx + 2.8 * u, hy - 2.6 * u); gear.quadraticCurveTo(hx + 1.8 * u, hy - 1.8 * u, hx + 1.1 * u, hy - .9 * u); gear.closePath();
      gear.moveTo(hx - 3.2 * u, hy - 3.4 * u); gear.quadraticCurveTo(hx - 6 * u, hy + 1.4 * u, hx - 3.2 * u, hy + 6.2 * u); gear.quadraticCurveTo(hx - 5.5 * u, hy + 1.4 * u, hx - 3.2 * u, hy - 3.4 * u);
      eyes(.1, .9);
      break;
    case 'mage': // 尖帽 + 法杖（顶端法球发光）
      gear.moveTo(hx - 1.9 * u, hy - .55 * u); gear.quadraticCurveTo(hx, hy - 1.1 * u, hx + 1.9 * u, hy - .55 * u); gear.quadraticCurveTo(hx, hy - .2 * u, hx - 1.9 * u, hy - .55 * u);
      gear.moveTo(hx - 1 * u, hy - .7 * u); gear.quadraticCurveTo(hx - .2 * u, hy - 2.4 * u, hx + 1.3 * u, hy - 3.6 * u); gear.quadraticCurveTo(hx + .6 * u, hy - 2.2 * u, hx + 1 * u, hy - .7 * u); gear.closePath();
      gear.rect(hx + 3 * u, hy - 2.4 * u, .32 * u, H - hy + 2.4 * u);
      glow.push([hx + 3.16 * u, hy - 2.8 * u, .75 * u]);
      eyes(.1, .8);
      break;
    case 'priest': // 主教冠 + 光环 + 日轮权杖
      gear.moveTo(hx - .9 * u, hy - .5 * u); gear.lineTo(hx - .9 * u, hy - 1.6 * u); gear.quadraticCurveTo(hx - .5 * u, hy - 2.6 * u, hx, hy - 2.9 * u);
      gear.quadraticCurveTo(hx + .5 * u, hy - 2.6 * u, hx + .9 * u, hy - 1.6 * u); gear.lineTo(hx + .9 * u, hy - .5 * u); gear.closePath();
      gear.rect(hx - 3.3 * u, hy - 2 * u, .3 * u, H - hy + 2 * u);
      gear.moveTo(hx - 2.3 * u, hy - 2.6 * u); gear.arc(hx - 3.15 * u, hy - 2.6 * u, .85 * u, 0, Math.PI * 2);
      glow.push([hx - 3.15 * u, hy - 2.6 * u, .9 * u], [hx, hy - 1.2 * u, 1.9 * u, 'halo']);
      break;
    case 'warlock': // 羊角兜帽 + 漂浮的法球
      gear.moveTo(hx - 1.3 * u, hy + 1.4 * u); gear.quadraticCurveTo(hx - 1.5 * u, hy - 1.4 * u, hx, hy - 1.5 * u); gear.quadraticCurveTo(hx + 1.5 * u, hy - 1.4 * u, hx + 1.3 * u, hy + 1.4 * u); gear.closePath();
      for (const sx of [-1, 1]) { gear.moveTo(hx + sx * .9 * u, hy - 1 * u); gear.bezierCurveTo(hx + sx * 2.6 * u, hy - 2.4 * u, hx + sx * 2.8 * u, hy - .2 * u, hx + sx * 1.9 * u, hy + .2 * u); gear.quadraticCurveTo(hx + sx * 2.2 * u, hy - 1.2 * u, hx + sx * 1.1 * u, hy - .6 * u); gear.closePath(); }
      glow.push([hx - 3.2 * u, hy + 2.6 * u, .85 * u]);
      eyes(.05, 1.2);
      break;
  }
  return { body, gear, glow };
}

function drawHero(g, card, w, h, R, col) {
  const u = h * (.13 + R.fn() * .012);
  const hx = w * (.5 + (R.fn() - .5) * .08), hy = h * .44;
  const tilt = (R.fn() - .5) * .12;
  const { body, gear, glow } = heroShape(card.classes[0], hx, hy, u, h * 1.2, R);
  g.save();
  g.translate(hx, h); g.rotate(tilt); g.translate(-hx, -h);

  // 背光
  g.globalCompositeOperation = 'lighter';
  const bl = g.createRadialGradient(hx, hy, 0, hx, hy, u * 5);
  bl.addColorStop(0, hexA(col, .5)); bl.addColorStop(.4, hexA(col, .16)); bl.addColorStop(1, hexA(col, 0));
  g.fillStyle = bl; g.fillRect(0, 0, w, h);
  for (const [x, y, r, kind] of glow) if (kind === 'halo') {
    g.strokeStyle = hexA('#fff1c4', .7); g.lineWidth = u * .18; g.beginPath(); g.ellipse(x, y, r, r * .32, 0, 0, Math.PI * 2); g.stroke();
  }
  g.globalCompositeOperation = 'source-over';

  // 轮廓光：先画一层发光的阵营色，再把深色剪影往下错开一点盖上去
  g.save();
  g.shadowColor = col; g.shadowBlur = u * .9;
  g.fillStyle = mix(col, '#ffffff', .35);
  g.fill(body); g.fill(gear);
  g.restore();
  g.save();
  g.translate(0, u * .07);
  const dark = g.createLinearGradient(0, hy - u * 3, 0, h);
  dark.addColorStop(0, '#120f19'); dark.addColorStop(1, '#050408');
  g.fillStyle = dark; g.fill(body); g.fill(gear);
  // 品质：A 卡细金边、S 卡粗金边 + 冠
  if (card.tier !== 'B') {
    g.strokeStyle = hexA(TIER_METAL[card.tier][1], card.tier === 'S' ? .9 : .45); g.lineWidth = u * (card.tier === 'S' ? .09 : .05);
    g.stroke(gear);
  }
  g.restore();
  if (card.tier === 'S') {
    g.save(); g.shadowColor = '#ffd27a'; g.shadowBlur = u * .6;
    drawIcon(g, 'crown', hx, hy - u * (card.classes[0] === 'priest' ? 3.3 : 2.2), u * 1.4, { fill: metalFill(g, 'S', hy - u * 3, hy - u * 1.4) });
    g.restore();
  }

  // 发光点：眼睛、法球、日轮
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, r, kind] of glow) {
    if (kind === 'halo') continue;
    const s = r * 4.2;
    g.drawImage(glowSprite(col, 64), x - s / 2, y - s / 2, s, s);
    g.fillStyle = mix(col, '#ffffff', .6); g.beginPath(); g.arc(x, y, r * .45, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.restore();

  // 地面雾
  const fog = g.createLinearGradient(0, h * .72, 0, h);
  fog.addColorStop(0, hexA(col, 0)); fog.addColorStop(1, hexA(mix(col, '#000000', .5), .55));
  g.fillStyle = fog; g.fillRect(0, h * .72, w, h * .28);
}

const _art = {};
// 卡牌插画。w×h 是像素尺寸；同一张卡同一尺寸只画一次
function cardArt(card, w, h) {
  const key = card.id + ':' + w + 'x' + h;
  if (_art[key]) return _art[key];
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const R = makeRand(mulberry32(hashStr(card.id)));
  const col = cardColor(card);

  // 底色
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, mix(col, '#000000', .55)); bg.addColorStop(.6, mix(col, '#0b0910', .82)); bg.addColorStop(1, '#07060b');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);

  if (card.monster) {
    // 野怪：暗红雾 + 骨白剪影 + 发光的眼
    MOTIFS.shadow(g, w, h, R, '#ff3b2f');
  } else {
    MOTIFS[card.faction](g, w, h, R, col);
  }

  // 徽记后面的光
  const cx = w / 2, cy = h * .54, er = Math.min(w, h) * .36;
  g.globalCompositeOperation = card.monster ? 'lighter' : 'source-over';
  const gl = g.createRadialGradient(cx, cy, 0, cx, cy, er * 1.6);
  gl.addColorStop(0, hexA(col, .55)); gl.addColorStop(.5, hexA(col, .14)); gl.addColorStop(1, hexA(col, 0));
  g.fillStyle = gl; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';

  // 背后的圆环（S 卡多一圈光芒）
  
  if (card.tier === 'S') {
    g.save(); g.translate(cx, cy);
    for (let i = 0; i < 24; i++) {
      g.rotate(Math.PI / 12);
      g.fillStyle = hexA('#ffe7a8', i % 2 ? .18 : .35);
      g.beginPath(); g.moveTo(-er * .05, -er * 1.15); g.lineTo(0, -er * (1.5 + (i % 3) * .15)); g.lineTo(er * .05, -er * 1.15); g.fill();
    }
    g.restore();
  }

  if (card.monster) {
    // 野怪：兽首徽记 + 发光的眼睛
    // 野怪：和角色一样的逆光剪影，红色轮廓光 + 发光的眼睛
    const size = er * 1.9, my = cy - er * .05;
    g.save(); g.shadowColor = '#ff3b2f'; g.shadowBlur = size * .12;
    drawIcon(g, card.kind, cx, my, size, { fill: '#ff8a6a' });
    g.restore();
    drawIcon(g, card.kind, cx, my + size * .02, size, { fill: '#0c0709' });
    g.globalCompositeOperation = 'lighter';
    const ey = { wolf: .1, alpha: .2, golem: .07, owl: .05, dragon: .07 }[card.kind] || .08;
    const ex = { wolf: .2, alpha: .2, golem: .17, owl: .14, dragon: .2 }[card.kind] || .18;
    for (const dx of [-ex, ex]) {
      const x = cx + dx * size, y = my + ey * size;
      g.drawImage(glowSprite('#ff3b2f', 64), x - size * .13, y - size * .13, size * .26, size * .26);
      g.fillStyle = '#ffd0b0'; g.beginPath(); g.arc(x, y, size * .022, 0, 7); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  } else {
    drawHero(g, card, w, h, R, col);
  }

  // 暗角
  const vg = g.createRadialGradient(cx, h * .5, Math.min(w, h) * .3, cx, h * .5, Math.max(w, h) * .75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.7)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  return (_art[key] = c);
}

const _url = {};
function cardArtURL(card, w, h) {
  const k = card.id + w + 'x' + h;
  return _url[k] || (_url[k] = cardArt(card, w, h).toDataURL());
}

// 阵营插画（选偏好阵营时用）
function factionArtURL(fid, w, h) {
  const k = 'F-' + fid;
  if (_url[k]) return _url[k];
  const col = TRAITS[fid].color, c = makeCanvas(w, h), g = c.getContext('2d');
  const R = makeRand(mulberry32(hashStr(fid)));
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, mix(col, '#000000', .5)); bg.addColorStop(1, '#07060b');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  MOTIFS[fid](g, w, h, R, col);
  g.globalCompositeOperation = 'lighter';
  const gl = g.createRadialGradient(w / 2, h * .5, 0, w / 2, h * .5, h * .55);
  gl.addColorStop(0, hexA(col, .6)); gl.addColorStop(1, hexA(col, 0));
  g.fillStyle = gl; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  g.save(); g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 10;
  drawIcon(g, fid, w / 2, h * .5, h * .5, { fill: metalFill(g, 'S', h * .25, h * .75), outline: 'rgba(10,8,14,.9)', outlineW: 2 });
  g.restore();
  const vg = g.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, w * .7);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.65)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  return (_url[k] = c.toDataURL());
}

// 写入 CSS：石材贴图
document.documentElement.style.setProperty('--tex-stone', `url(${stoneTexture().toDataURL()})`);
