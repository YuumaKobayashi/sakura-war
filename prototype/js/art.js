'use strict';
/* =========================================================
 * art.js —— 美术资源全部由程序生成（不需要图片文件）
 *   PAL       调色板（暗黑奇幻：深石、金箔、幽光）
 *   ICONS     24×24 矢量图标：职业、阵营、装备、野怪、界面；同一份路径既能画在画布上，也能生成 SVG
 *   cardArt   每张卡的插画：阵营决定背景纹样，职业和称呼决定人物造型，品质决定金属质感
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
// 造型看两样东西：第一个职业 + card.look（同职业的四种称呼各一套，见 data.js 的 nouns），共 32 套；
// 第二个职业再加一件配饰。这样同阵营的牌，小图上也分得开。
//
// 下面的图形都写成 SVG 路径，坐标以头的中心为原点，1 = 头的半高。头大约 ±.8 × ±1，肩在 y = 1.5～2，
// 棋子的小圆图只看得到中心 ±3 以内，所以区别要做在头饰上。
const SHAPES = {
  // 头饰
  bucket: 'M-1.05 .9V-.5Q-1.05-1.45 0-1.5Q1.05-1.45 1.05-.5V.9Z M0-1.4Q-1.6-3-2.4-1.2Q-1.2-2 0-1.1Z',
  kettle: 'M-2.1-.45Q0-1.15 2.1-.45Q1.9-.05 0-.2Q-1.9-.05-2.1-.45Z M-1.05-.6Q-1-1.9 0-1.95Q1-1.9 1.05-.6Z M-.12-1.9H.12V-2.5H-.12Z',
  greatHelm: 'M-1.2 1.2V-1.25L-.85-1.6H.85L1.2-1.25V1.2Z M-1.2-.95L-2-1.7L-1.2-.35Z M1.2-.95L2-1.7L1.2-.35Z',
  winged: 'M-1 .7V-.5Q-1-1.4 0-1.45Q1-1.4 1-.5V.7Z M-.9-.5Q-2.7-1.2-2.6-3Q-2-2.4-1.7-2.5Q-1.7-1.9-1.35-1.95Q-1.3-1.4-.8-1.2Z M.9-.5Q2.7-1.2 2.6-3Q2-2.4 1.7-2.5Q1.7-1.9 1.35-1.95Q1.3-1.4 .8-1.2Z',
  horns: 'M-.5-.7Q-1.8-1.1-1.9-2.4Q-1.3-1.4-.3-.3Z M.5-.7Q1.8-1.1 1.9-2.4Q1.3-1.4 .3-.3Z',
  topknot: 'M-.85-.35Q-.8-1.15 0-1.15Q.8-1.15 .85-.35L.95-.1H-.95Z M-.5-1.55A.5.5 0 1 0 .5-1.55A.5.5 0 1 0-.5-1.55Z M.8-.45L2.5-1.1L2-.55L2.7-.2L.85-.1Z',
  mane: 'M-1 .9L-1.9 1.1L-1.35.3L-2.2-.1L-1.4-.5L-2-1.4L-1.05-1.2L-1.1-2.3L-.35-1.6L.1-2.7L.5-1.6L1.3-2.2L1.15-1.2L2.1-1.3L1.45-.4L2.2 0L1.35.35L1.8 1.1L1 .9Q1.2-.7 0-.8Q-1.2-.7-1 .9Z',
  crest: 'M-1 .85V-.4Q-1-1.3 0-1.35Q1-1.3 1-.4V.85L.5.35V-.1H-.5V.35Z M-1.3-1.1Q-1.2-2.75 .3-2.7Q1.75-2.5 1.6-.9Q1.2-1.6 .1-1.6Q-.9-1.6-1.3-1.1Z',
  plume: 'M-1 .85V-.4Q-1-1.35 0-1.4Q1-1.35 1-.4V.85L0 1.2Z M0-1.3Q-.5-2.9 .7-3.1Q2.3-3.1 2.3-1.3Q1.7-2.2 .9-2Q.5-1.9 .25-1.3Z',
  hornHelm: 'M-1 .8V-.4Q-1-1.35 0-1.4Q1-1.35 1-.4V.8Z M-.8-.8Q-2.2-1.2-2-2.9Q-1.5-1.6-.6-1.2Z M.8-.8Q2.2-1.2 2-2.9Q1.5-1.6 .6-1.2Z',
  ranger: 'M-1.05.2Q-1.2-1.3-.1-1.4Q1-1.4 1.05-.2L2.3.05Q1.3.35.6-.1L-.9-.1Z M-.6-1.1Q-2.4-1.6-2.9-2.9Q-1.6-2.5-.2-1.4Z M-1 0Q-1.7.8-1.5 1.8L-.8 1.2Z',
  kabuto: 'M-1.1-.2Q-1.1-1.5 0-1.55Q1.1-1.5 1.1-.2Z M-1.05-.5L-2.3.6L-2 1.3L-1 .7Z M1.05-.5L2.3.6L2 1.3L1 .7Z M0-1.15Q-1.5-1.5-1.55-3.1Q-1-2 0-1.9Q1-2 1.55-3.1Q1.5-1.5 0-1.15Z',
  hood: 'M-1.35 1.5Q-1.6-.7.3-2.1Q1.6-.6 1.35 1.5Z',
  ninja: 'M-.95.95Q-1.1-1.15 0-1.2Q1.1-1.15.95.95Z M.8-.75L2.6-1.7L2.2-1L2.9-.6L.95-.35Z M-1.05-.75H1.05V-.35H-1.05Z',
  beast: 'M-1.3 1.5Q-1.6-.5-1.25-1.1L-1.55-2.5L-.5-1.6Q0-1.75.5-1.6L1.55-2.5L1.25-1.1Q1.6-.5 1.3 1.5Z',
  kasa: 'M0-1.9Q.35-1.8 2.7-.15Q0 .35-2.7-.15Q-.35-1.8 0-1.9Z M-1 .1L-1.25 1.3H1.25L1 .1Z',
  roundHood: 'M-1.2 1.4Q-1.5-1.5 0-1.55Q1.5-1.5 1.2 1.4Z M.8-1.2Q2.2-2.8 2.8-2.6Q1.8-1.8 1.1-.9Z',
  broadHat: 'M-2.4-.75Q-1.2-.3 0-.4Q1.2-.3 2.4-.75Q1.6.05 0 .05Q-1.6.05-2.4-.75Z M-1.1-.4L-.85-1.7Q-.4-1.4 0-1.45Q.4-1.4.85-1.7L1.1-.4Z',
  elf: 'M-1-.1Q-1.1-1.25 0-1.3Q1.1-1.25 1-.1L1.35 2.4L.8 1.2Q.9-.3 0-.55Q-.9-.3-.8 1.2L-1.35 2.4Z M-.75 0L-2.2-.75L-.8.45Z M.75 0L2.2-.75L.8.45Z M0-1L.3-1.9L0-2.35L-.3-1.9Z',
  goggles: 'M-1-.3Q-1-1.25 0-1.3Q1-1.25 1-.3Z M-1.2-.5H1.2V-.1H-1.2Z M.7-1L2-1.9L1.7-1.2L2.4-1L.95-.55Z M-1 .35H1L.6 1.2H-.6Z',
  wizard: 'M-1.9-.55Q0-1.1 1.9-.55Q0-.2-1.9-.55Z M-1-.7Q-.2-2.4 1.3-3.6Q.6-2.2 1-.7Z',
  eboshi: 'M-.8-.55L-.7-2.5Q-.5-3.2.2-3Q.95-2.8.75-1.9L.85-.55Q0-.25-.8-.55Z M-1-.6H1V-.3H-1Z',
  flames: 'M-1.05.1Q-1.6-1-1.05-2Q-.9-1.45-.6-1.4Q-.9-2.6 0-3.4Q0-2.4.45-1.9Q.7-2.2.65-2.8Q1.65-1.6 1.05.1Q.8-.85 0-.9Q-.8-.85-1.05.1Z',
  scholar: 'M-1.9-1.35L0-2.1L1.9-1.35L0-.65Z M-.95-.95V-.35Q0 0 .95-.35V-.95L0-.6Z M1.6-1.4H1.8V.2L1.95.7H1.45L1.6.2Z',
  mitre: 'M-.9-.5V-1.6Q-.5-2.6 0-2.9Q.5-2.6.9-1.6V-.5Z',
  veil: 'M-1.15-.2Q-1.2-1.4 0-1.45Q1.2-1.4 1.15-.2Q1.3 1.2 1.9 2.5H.9Q1.1.3.75-.4Q0-.9-.75-.4Q-1.1.3-.9 2.5H-1.9Q-1.3 1.2-1.15-.2Z',
  beads: 'M-1.5 1.25A.36.36 0 1 0-.8 1.25A.36.36 0 1 0-1.5 1.25Z M-1.2 1.85A.36.36 0 1 0-.5 1.85A.36.36 0 1 0-1.2 1.85Z M-.36 2.1A.36.36 0 1 0.36 2.1A.36.36 0 1 0-.36 2.1Z M.5 1.85A.36.36 0 1 0 1.2 1.85A.36.36 0 1 0 .5 1.85Z M.8 1.25A.36.36 0 1 0 1.5 1.25A.36.36 0 1 0 .8 1.25Z',
  songHair: 'M-.95.3Q-1.2-1.25 0-1.3Q1.2-1.25.95.3L1.5 2.9L.9 2Q1-.2 0-.6Q-1-.2-.9 2L-1.5 2.9Z M-.95-.4Q-2.2-.5-2.7-1.6Q-1.8-1.4-1.6-1.6Q-1.4-1.2-.8-1Z M.95-.4Q2.2-.5 2.7-1.6Q1.8-1.4 1.6-1.6Q1.4-1.2.8-1Z',
  ram: 'M-1.3 1.4Q-1.5-1.4 0-1.5Q1.5-1.4 1.3 1.4Z M-.9-1C-2.6-2.4-2.8-.2-1.9.2Q-2.2-1.2-1.1-.6Z M.9-1C2.6-2.4 2.8-.2 1.9.2Q2.2-1.2 1.1-.6Z',
  witch: 'M-2.6-.3Q-1.3-1 0-.95Q1.3-1 2.6-.3Q1.2-.35 0-.3Q-1.2-.35-2.6-.3Z M-1.05-.8Q-.9-2.1-.2-2.8Q-.9-3.3-1.9-2.9Q-.9-4 .5-3Q1-2 1.05-.8Z',
  turban: 'M-1.15-.25Q-1.7-1-1-1.6Q0-2.4 1-1.6Q1.7-1 1.15-.25Q0-.7-1.15-.25Z M0-1.7Q-.35-2.4 0-3.1Q.35-2.4 0-1.7Z M-1.05-.2L-1.6 1.8L-.8 1Z',
  antlers: 'M-1.2 1.4Q-1.4-1.3 0-1.35Q1.4-1.3 1.2 1.4Z M-.5-1.1Q-1.2-1.7-1.2-2.5L-2-2.9L-1.2-2.8L-1-3.6L-.9-2.7Q-.8-1.9-.2-1.4Z M-1.15-1.9L-2.3-2.1L-1.1-1.6Z M.5-1.1Q1.2-1.7 1.2-2.5L2-2.9L1.2-2.8L1-3.6L.9-2.7Q.8-1.9.2-1.4Z M1.15-1.9L2.3-2.1L1.1-1.6Z',
  // 武器和法器
  kite: 'M-3.6 2.2H-.4L-.6 4.4Q-2 6.2-2 6.6Q-2 6.2-3.4 4.4Z',
  tower: 'M-3.1 1.7Q-1.7 1.3-.3 1.7V8H-3.1Z',
  wall: 'M-2.6 2.3L0 1.8L2.6 2.3V8H-2.6Z M-.15 2.4H.15V8H-.15Z',
  roundShield: 'M-4 3.4A1.7 1.7 0 1 0-.6 3.4A1.7 1.7 0 1 0-4 3.4Z',
  spear: 'M2.45-1.8H2.7V8H2.45Z M2.575-3.6L3-1.9L2.575-1.5L2.15-1.9Z',
  lance: 'M2.4 8L3.6-3.6L3.9-3.5L3 8Z M3.55-3.1L5.2-2.4L3.4-2Z',
  greatsword: 'M2.3-3.3L2.65-3.8L3-3.3V1.4H3.7V1.8H2.9V3H2.4V1.8H1.6V1.4H2.3Z',
  sabre: 'M2 3.2Q3.9 1 3.7-2.6Q4.6.8 2.4 3.6Z M1.5 2.7L2.9 3.8L2.7 4.1L1.3 3Z',
  mace: 'M2.4-.6H2.75V8H2.4Z M2.575-2.7L3-2.1L3.6-2.2L3.5-1.6L4-1.2L3.5-.8L3.6-.2L3-.3L2.575.2L2.15-.3L1.55-.2L1.65-.8L1.15-1.2L1.65-1.6L1.55-2.2L2.15-2.1Z',
  axe: 'M1.6 3.4L4.2-2.4L4.6-2.2L2.1 3.6Z M3.9-1.6Q6.2-2.6 5.6-.2Q5-1 4.4-.6Z',
  twinAxe: 'M2 3.4L2.9-2L3.25-1.95L2.5 3.5Z M2.75-1.7Q3.9-3 4.4-1.4Q3.6-1.3 3-.4Z M-2 3.4L-2.9-2L-3.25-1.95L-2.5 3.5Z M-2.75-1.7Q-3.9-3-4.4-1.4Q-3.6-1.3-3-.4Z',
  fists: 'M1.5 1.6Q1.4.3 2.4.2Q3.7.2 3.6 1.5Q3.6 2.6 2.6 2.6Q1.6 2.6 1.5 1.6Z M-1.5 1.6Q-1.4.3-2.4.2Q-3.7.2-3.6 1.5Q-3.6 2.6-2.6 2.6Q-1.6 2.6-1.5 1.6Z',
  trident: 'M2.45-1.2H2.7V8H2.45Z M1.8-3.1L2 -1.5H2.4V-3.5L2.575-3.9L2.75-3.5V-1.5H3.15L3.35-3.1L3.5-1.1H1.65Z',
  daggers: 'M2.4 2.2L3.4-.8L3.1 2.4Z M-2.4 2.6L-3.6-.2L-3.1 2.8Z',
  katana: 'M-3.4 3L2.6-2.9Q3-3 3-2.6L-3.1 3.4Z M1.1-1.9L2.1-.9L1.9-.7L.9-1.7Z',
  claws: 'M2.2 2.6Q2 .6 1.7-.4Q2.5.8 2.6 2.4Q2.8.6 2.7-.9Q3.3.8 3 2.4Q3.5 1 3.7-.3Q3.9 1.4 3.3 2.9Z',
  shortblade: 'M2 2.9L3.3-1.2L3.7-1L2.6 3.1Z M1.7 2.3L3 2.8L2.9 3.1L1.6 2.6Z',
  longbow: 'M-3.2-3.4Q-6 1.4-3.2 6.200Q-5.500 1.400-3.200-3.400Z',
  recurve: 'M2.3-2.9Q2.9-2.5 3-1.800Q4.600 .6 3 3.200Q2.900 4 2.300 4.300Q2.600 3.500 2.600 3Q3.900.600 2.600-1.700Q2.600-2.300 2.300-2.900Z M2.350-2.700H2.450V4.200H2.350Z',
  rifle: 'M-2.600 3.300L2.900-2.900L3.250-2.600L-.6 1.900L-1.500 3.600Z',
  crossbow: 'M1.200 2.900L3-.6L3.400-.4L1.700 3.200Z M1.500-1.500Q3.300-1.900 4.500.4L4.250.6Q3.200-1 1.500-1.100Z',
  staff: 'M3-2.400H3.320V8H3Z',
  talisman: 'M1.900-1.900L2.800-2.100L3.200-.3L2.300-.1Z M2.300.7L3.200.8L3 2.500L2.100 2.400Z M-2.800-2.100L-1.900-1.900L-2.300-.1L-3.200-.3Z M-3.200.8L-2.300.7L-2.100 2.400L-3 2.500Z',
  tome: 'M0 2.500Q-1.200 1.800-2.700 2.100V4.300Q-1.200 4 0 4.700Q1.200 4 2.700 4.300V2.100Q1.200 1.800 0 2.500Z',
  sunStaff: 'M-3.300-2H-3V8H-3.300Z M-4-2.600A.85.85 0 1 0-2.300-2.600A.85.85 0 1 0-4-2.600Z',
  crossStaff: 'M2.400-3H2.750V8H2.400Z M1.700-2.200H3.450V-1.850H1.700Z',
  ringStaff: 'M2.450-1.200H2.700V8H2.450Z M1.700-2.200A.87.87 0 1 0 3.450-2.200A.87.87 0 1 0 1.700-2.200Z M2.050-2.200A.52.52 0 1 1 3.100-2.200A.52.52 0 1 1 2.050-2.200Z',
  harp: 'M1.700 3.400Q1.300-.5 3.500-1.500Q4 -.9 3.500-.4Q2.200.3 2.200 3.200Z M1.700 3L3.700 1.900L3.500-.6L3.800-.6L4 2.200L1.900 3.500Z',
  crookStaff: 'M2.500-1.400Q2.300-2.900 3.300-3Q4.200-2.800 3.800-1.900Q3.700-1.500 3.300-1.700Q3.600-2.400 3.200-2.500Q2.800-2.400 2.850-1.400V8H2.500Z',
  scythe: 'M2.700-2.600L3-2.600L2.700 8H2.300Z M3-2.700Q.6-3.900-.9-2.300Q1.100-2.700 2.900-1.900Z',
  // 第二个职业的配饰
  a_guard: 'M-3.300 1.900A1 1 0 1 0-1.300 1.900A1 1 0 1 0-3.300 1.900Z',
  a_brawler: 'M-2.900 1.700L-2.700.5L-2.200 1.400L-1.800.4L-1.600 1.500Z M2.900 1.700L2.700.5L2.200 1.400L1.800.4L1.600 1.500Z',
  a_knight: 'M-1.500 1.500Q-3.200 1.300-3.600-.3L-3.300 3L-2.200 6H-3.800L-4 2Z M1.500 1.500Q3.200 1.300 3.600-.3L3.300 3L2.200 6H3.800L4 2Z',
  a_assassin: 'M-1.200 1.100Q0 1.900 1.200 1.100L1.300 1.700Q0 2.500-1.300 1.700Z M-1 1.400L-3.400.7L-2.900 1.500L-3.600 2.100L-1.100 2Z',
  a_marksman: 'M-2-.9L-1.300 1.600H-1.700L-2.300-.7Z M-2.700-.6L-1.700 1.800H-2.100L-3-.4Z M-1.300-1.200L-.95 1.300H-1.300L-1.600-1.100Z M-2.300-1.500L-1.900-.8L-2.500-.5Z M-3.100-1L-2.600-.4L-3.200-.1Z',
};
const _shape = {};
const shapeOf = id => _shape[id] || (_shape[id] = new Path2D(SHAPES[id]));

const EYES = [[-.32, 0, .2], [.32, 0, .2]], eyesAt = (dy, k = 1) => EYES.map(([x, y, r]) => [x, y + dy, r * k]);
// 每个职业四套，顺序和 data.js 里 nouns 的顺序一致。s：用到的图形；glow：发光点 [x, y, 半径]；body：broad 宽肩带肩甲
const LOOKS = {
  guard: [
    { s: ['bucket', 'kite'], glow: [[-.5, -.05, .14], [.5, -.05, .14]] },                          // 盾卫：桶盔、羽饰、鸢形盾
    { s: ['kettle', 'spear', 'tower'], glow: eyesAt(.15, .8) },                                    // 守望者：宽檐铁帽、长矛
    { s: ['greatHelm', 'wall'], glow: [[-.45, -.2, .15], [.45, -.2, .15], [0, -.2, .12]] },        // 铁壁：方头盔、整面墙盾
    { s: ['winged', 'roundShield'], glow: [[0, -.05, .17]] },                                      // 哨兵：双翼盔、圆盾
  ],
  brawler: [
    { s: ['horns', 'axe'], glow: eyesAt(.05, .8) },                                                // 蛮兵：犄角、大斧
    { s: ['topknot', 'fists'], glow: [...eyesAt(.1, .8), [2.5, 1.4, .3], [-2.5, 1.4, .3]] },        // 拳师：发髻、头带、拳套
    { s: ['mane', 'twinAxe'], glow: eyesAt(0, 1.3) },                                              // 狂战士：乱发、双斧
    { s: ['crest', 'trident'], glow: [[-.3, .1, .14], [.3, .1, .14]] },                             // 角斗士：鸡冠盔、三叉戟
  ],
  knight: [
    { s: ['plume', 'greatsword'], glow: [[-.3, -.1, .14], [.3, -.1, .14]] },                       // 骑士：长缨盔、大剑
    { s: ['hornHelm', 'lance'], glow: [[0, 0, .16]] },                                             // 枪骑：角盔、骑枪
    { s: ['ranger', 'sabre'], glow: eyesAt(.15, .8) },                                             // 游骑：翎羽帽、弯刀
    { s: ['kabuto', 'mace'], glow: eyesAt(.1, 1) },                                                // 重骑：兜（月牙前立）、钉锤
  ],
  assassin: [
    { s: ['hood', 'daggers'], glow: eyesAt(-.05, 1.1) },                                           // 刺客：尖兜帽、双匕首
    { s: ['ninja', 'katana'], glow: eyesAt(-.02, 1) },                                             // 影刃：忍者头巾、太刀
    { s: ['beast', 'claws'], glow: eyesAt(0, 1.4) },                                               // 猎手：兽耳兜帽、钢爪
    { s: ['kasa', 'shortblade'], glow: [[.3, .35, .17]] },                                         // 夜行者：斗笠、短刀
  ],
  marksman: [
    { s: ['roundHood', 'longbow'], glow: eyesAt(.1, .9) },                                         // 弓手：圆兜帽、羽毛、长弓
    { s: ['broadHat', 'rifle'], glow: eyesAt(.2, .8) },                                            // 枪手：宽檐帽、火枪
    { s: ['elf', 'recurve'], glow: eyesAt(.05, .8) },                                              // 游侠：尖耳长发、反曲弓
    { s: ['goggles', 'crossbow'], glow: [[.4, -.3, .34]] },                                        // 神射手：单片镜、弩
  ],
  mage: [
    { s: ['wizard', 'staff'], glow: [[3.16, -2.8, .75], ...eyesAt(.1, .8)] },                      // 法师：尖帽、法杖
    { s: ['eboshi', 'talisman'], glow: [...eyesAt(.1, .8), [2.55, -1.1, .2], [-2.55, -1.1, .2], [2.6, 1.6, .2], [-2.6, 1.6, .2]] },   // 咒术师：乌帽、符纸
    { s: ['flames'], glow: [...eyesAt(.1, 1), [-2.5, -.6, .5], [2.5, -.6, .5], [0, 2.9, .55]] },   // 元素使：焰发、三颗元素球
    { s: ['scholar', 'tome'], glow: [...eyesAt(.15, .8), [0, 3, .7]] },                            // 学者：方帽、翻开的书
  ],
  priest: [
    { s: ['mitre', 'sunStaff'], glow: [[-3.15, -2.6, .9], [0, -1.2, 1.9, 'halo']] },               // 祭司：主教冠、日轮杖
    { s: ['veil', 'crossStaff'], glow: [[2.575, -2, .6]] },                                        // 医者：头纱、十字杖
    { s: ['beads', 'ringStaff'], glow: [[2.575, -2.2, .4], [0, -.45, .14]] },                      // 僧侣：光头、佛珠、锡杖
    { s: ['songHair', 'harp'], glow: [[2.8, .8, .6], ...eyesAt(.1, .6)] },                         // 圣歌者：羽饰长发、竖琴
  ],
  warlock: [
    { s: ['ram'], glow: [[-2.9, 2.4, .85], ...eyesAt(.05, 1.2)] },                                 // 术士：羊角兜帽、法球
    { s: ['witch', 'crookStaff'], glow: [...eyesAt(.15, 1), [3.3, -2.2, .4]] },                    // 巫师：歪尖帽、弯头杖
    { s: ['turban'], glow: [[0, -1.15, .4], ...eyesAt(.1, .7), [-2.6, .2, .55], [2.6, .2, .55]] }, // 秘术师：缠头、额上的宝石、两颗浮珠
    { s: ['antlers', 'scythe'], glow: eyesAt(0, 1.3) },                                            // 召唤师：鹿角、镰刀
  ],
};
const ACCESSORY_GLOW = { mage: [[0, -.2, 2.2, 'ring']], priest: [[0, -1.5, 1.5, 'halo']], warlock: [[-2.3, -1.7, .5]] };   // 副职业是这三种时，配饰是光
const lookOf = card => card.look ?? (CARD_BY_ID[card.id] ? CARD_BY_ID[card.id].look : hashStr(card.id) % 4);   // 旧战绩里的牌没有 look，按编号找回来

function heroShape(card, hx, hy, u, H) {
  const [cls, sub] = card.classes, look = LOOKS[cls][lookOf(card)];
  const broad = ['guard', 'knight', 'brawler'].includes(cls), sw = broad ? 3.2 : 2.8;
  const body = new Path2D(), gear = new Path2D(), at = new DOMMatrix([u, 0, 0, u, hx, hy]);
  // 躯干和肩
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
  if (sub && SHAPES['a_' + sub]) gear.addPath(shapeOf('a_' + sub), at);
  for (const id of look.s) gear.addPath(shapeOf(id), at);
  const glow = [...(ACCESSORY_GLOW[sub] || []), ...look.glow].map(([x, y, r, kind]) => [hx + x * u, hy + y * u, r * u, kind]);
  return { body, gear, glow };
}

function drawHero(g, card, w, h, R, col) {
  // 方图（棋子、小头像）里人画小一点，头饰和武器才放得下
  const square = w < h * 1.3, u = h * (square ? .108 : .124) * (1 + R.fn() * .06);
  const hx = w * (.5 + (square ? 0 : (R.fn() - .5) * .08)), hy = h * (square ? .46 : .46);
  const tilt = (R.fn() - .5) * .1;
  const { body, gear, glow } = heroShape(card, hx, hy, u, h * 1.2);
  g.save();
  g.translate(hx, h); g.rotate(tilt); g.translate(-hx, -h);

  // 背光
  g.globalCompositeOperation = 'lighter';
  const bl = g.createRadialGradient(hx, hy, 0, hx, hy, u * 5);
  bl.addColorStop(0, hexA(col, .62)); bl.addColorStop(.45, hexA(col, .24)); bl.addColorStop(1, hexA(col, 0));
  g.fillStyle = bl; g.fillRect(0, 0, w, h);
  for (const [x, y, r, kind] of glow) {
    if (kind === 'halo') { g.strokeStyle = hexA('#fff1c4', .7); g.lineWidth = u * .18; g.beginPath(); g.ellipse(x, y, r, r * .32, 0, 0, Math.PI * 2); g.stroke(); }
    else if (kind === 'ring') {   // 副职业法师：脑后的法阵
      g.strokeStyle = hexA(mix(col, '#ffffff', .4), .6); g.lineWidth = u * .1;
      for (const k of [1, .84]) { g.beginPath(); g.arc(x, y, r * k, 0, Math.PI * 2); g.stroke(); }
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .3; g.beginPath(); g.moveTo(x + Math.cos(a) * r * .84, y + Math.sin(a) * r * .84); g.lineTo(x + Math.cos(a) * r * 1.16, y + Math.sin(a) * r * 1.16); g.stroke(); }
    }
  }
  g.globalCompositeOperation = 'source-over';

  // 轮廓光：先画一层发光的阵营色，再把深色剪影往下错开一点盖上去
  const edge = u * (square ? .13 : .08);
  g.save();
  g.shadowColor = col; g.shadowBlur = u * .9;
  g.fillStyle = mix(col, '#ffffff', .4);
  g.fill(body); g.fill(gear);
  g.restore();
  g.save();
  g.translate(0, edge);
  const dark = g.createLinearGradient(0, hy - u * 3, 0, h);
  dark.addColorStop(0, '#120f19'); dark.addColorStop(1, '#050408');
  g.fillStyle = dark; g.fill(body); g.fill(gear);
  // 头饰和武器描一道细边，从身体上分出来。A 卡银边、S 卡金边
  g.strokeStyle = card.tier === 'B' ? hexA(mix(col, '#ffffff', .25), .5) : hexA(TIER_METAL[card.tier][card.tier === 'S' ? 1 : 0], card.tier === 'S' ? .95 : .7);
  g.lineWidth = u * (card.tier === 'S' ? .1 : .075); g.lineJoin = 'round';
  g.stroke(gear);
  g.restore();
  if (card.tier === 'S') {
    g.save(); g.shadowColor = '#ffd27a'; g.shadowBlur = u * .6;
    drawIcon(g, 'crown', hx, hy - u * 2.75, u * 1.3, { fill: metalFill(g, 'S', hy - u * 3.4, hy - u * 2.1) });
    g.restore();
  }

  // 发光点：眼睛、法球、日轮
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, r, kind] of glow) {
    if (kind) continue;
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
// 同阵营的牌色调略有深浅冷暖，免得一排全是一个颜色
function artTone(card) {
  const col = cardColor(card);
  if (card.monster) return col;
  const k = hashStr(card.id + 'tone') % 5;
  return [col, mix(col, '#ffffff', .2), mix(col, '#ff5a6a', .13), mix(col, '#4a7dff', .15), mix(col, '#ffcf6a', .14)][k];
}

const _art = {};
// 卡牌插画。w×h 是像素尺寸；同一张卡同一尺寸只画一次
function cardArt(card, w, h) {
  const key = card.id + ':' + w + 'x' + h;
  if (_art[key]) return _art[key];
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const R = makeRand(mulberry32(hashStr(card.id)));
  const col = artTone(card);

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
