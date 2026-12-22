'use strict';
/* =========================================================
 * audio.js —— 音效全部用 WebAudio 现场合成，不需要音频文件。操作和结算的提示音用 music.js 里的筝和鼓，战斗里的打击声自己合成
 *   SFX.play(name)  播放一个音效
 *   SFX.setMuted(b) 总静音，音乐也听它的（记在 localStorage）
 *   SFX.setVolume(v) 音量 0–100（由设置面板保存）
 * 浏览器要求先有一次用户操作才能出声，所以第一次点击或按键时才创建 AudioContext，并交给 music.js 共用
 * ========================================================= */

const SFX = (() => {
  let ac = null, master = null, noiseBuf = null, volume = 50, kit = null;
  const last = {};   // 同一个音效的节流
  const api = { muted: localStorage.getItem('98-muted') === '1' };

  function ensure() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ac = new AC();
    master = ac.createGain(); master.gain.value = volume / 100;
    const comp = ac.createDynamicsCompressor();
    master.connect(comp); comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    kit = { dry: master, wet: ac.createGain() };   // 和乐器用同一套混响，挂在音效的音量下面
    const room = MUSIC.room(ac); kit.wet.connect(room); room.connect(master);
    MUSIC.attach(ac);
    return true;
  }
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { if (ensure() && ac.state === 'suspended') ac.resume(); }, true);

  // 一个带包络的振荡器
  function tone({ f = 440, f2 = null, type = 'sine', t = 0, dur = .15, vol = .3, attack = .005, filter = null }) {
    const now = ac.currentTime + t;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, now);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + dur);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(.0001, now + dur);
    let node = o;
    if (filter) { const bq = ac.createBiquadFilter(); bq.type = filter.type || 'lowpass'; bq.frequency.value = filter.f; bq.Q.value = filter.q || 1; o.connect(bq); node = bq; }
    node.connect(g); g.connect(master);
    o.start(now); o.stop(now + dur + .02);
  }
  // 一段滤波噪声
  function noise({ t = 0, dur = .12, vol = .3, f = 2000, f2 = null, q = 1, type = 'bandpass' }) {
    const now = ac.currentTime + t;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const bq = ac.createBiquadFilter(); bq.type = type; bq.frequency.setValueAtTime(f, now); bq.Q.value = q;
    if (f2) bq.frequency.exponentialRampToValueAtTime(f2, now + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(.0001, now + dur);
    s.connect(bq); bq.connect(g); g.connect(master);
    s.start(now, Math.random() * .5); s.stop(now + dur + .02);
  }
  const chord = (notes, o = {}) => notes.forEach((f, i) => tone({ f, t: (o.step || 0) * i, dur: o.dur || .3, vol: o.vol || .12, type: o.type || 'triangle' }));

  // 借 music.js 的乐器：打击乐、筝。音高用 MIDI 编号（62 = D4），和背景音乐同一套音阶，叠在一起不打架
  const hit = (name, t = 0, vel = 1, rate = 1) => MUSIC.inst.hit(ac, kit, ac.currentTime + .003 + t, name, vel, rate);
  const koto = (m, t = 0, vel = .6, dur = .35, o) => MUSIC.inst.pluck(ac, kit, ac.currentTime + .003 + t, 'koto', m, dur, vel, 0, o);
  const run = (notes, step, vel = .5, t = 0) => notes.forEach((m, i) => koto(m, t + i * step, vel * (.6 + .4 * i / notes.length), i === notes.length - 1 ? .9 : .2));

  const SOUNDS = {
    click:   () => tone({ f: 900, f2: 700, type: 'triangle', dur: .05, vol: .12 }),
    pick:    () => tone({ f: 500, f2: 750, type: 'sine', dur: .08, vol: .12 }),
    drop:    () => { noise({ dur: .07, vol: .25, f: 900, q: 2 }); tone({ f: 220, f2: 140, dur: .1, vol: .2 }); },
    buy:     () => { koto(74, 0, .5, .15); koto(81, .055, .6, .4); },
    land:    () => { hit('nagado', 0, .4, 1.25); noise({ dur: .06, vol: .1, f: 900, q: 2 }); },
    sell:    () => { for (let i = 0; i < 4; i++) tone({ f: 2200 + i * 300, type: 'triangle', t: i * .04, dur: .09, vol: .08 }); },
    refresh: () => { noise({ dur: .22, vol: .18, f: 600, f2: 3000, q: 1.5 }); tone({ f: 600, f2: 1200, type: 'sine', dur: .2, vol: .06 }); },
    xp:      () => koto(69, 0, .55, .4, { slide: true }),
    levelup: () => { run([62, 67, 69, 74, 79], .055, .7); hit('tsuzumi', .22, .9); hit('suzu', .24, .5); },
    // 升星：先是牌聚过来的一串上行，再是合上的那一下（画面上也是 MERGE_T 秒后合上）
    star:    () => { run([67, 69, 70, 74], .055, .6); hit('hyoshi', .23, .7); hit('suzu', .24, .8); koto(74, .24, .7, .6); koto(86, .255, .7, .9); },
    star3:   () => { run([62, 63, 67, 69, 70, 74, 75, 79, 81, 82], .046, .8); hit('odaiko', .5, 1); hit('kan', .5, .7); hit('suzu', .52, 1); hit('suzu', .8, .6); [62, 69, 74, 81, 86].forEach((m, i) => koto(m, .5 + i * .02, .8, 1.8)); },
    // 羁绊：凑够人数响一声铃，解锁特效时加一记鉦
    trait:   () => { hit('suzu', 0, .7); koto(69, .02, .5, .6); koto(74, .06, .6, .8); },
    trait4:  () => { hit('suzu', 0, 1); hit('kane', 0, .8); hit('nagado', 0, .6); koto(69, .02, .6, .7); koto(74, .07, .6, .8); koto(81, .12, .7, 1.1); },
    equip:   () => { noise({ dur: .08, vol: .2, f: 3000, q: 4 }); tone({ f: 1200, f2: 900, type: 'square', dur: .06, vol: .04 }); },
    forge:   () => { noise({ dur: .3, vol: .2, f: 2500, q: 6 }); hit('kane', 0, 1, .8); hit('kane', .12, .9); koto(69, .12, .6, .5); koto(74, .15, .7, 1); },
    error:   () => { tone({ f: 200, type: 'square', dur: .09, vol: .06, filter: { f: 900 } }); tone({ f: 160, type: 'square', t: .08, dur: .12, vol: .06, filter: { f: 900 } }); },
    // 开战：拍子木由慢到快（scene.js 的 INTRO_CUES 一下一下叫），徽记砸下来一声大太鼓，动画放完再一声就打起来
    clap:    () => hit('hyoshi', 0, .9),
    don:     () => { hit('odaiko', 0, 1); hit('nagado', 0, .5, .9); },
    fight:   () => { hit('odaiko', 0, .9); hit('kan', 0, .8); hit('nagado', .11, .6); hit('odaiko', .2, .7, 1.1); },
    tick:    () => hit('ka', 0, .8),
    guide:   () => { koto(69, 0, .45, .3); koto(70, .09, .4, .7); },   // 引导换了一步
    // 一回合的结果
    roundwin:  () => { hit('nagado', 0, .7); hit('odaiko', .14, .9); hit('suzu', .16, .8); [69, 74, 81].forEach((m, i) => koto(m, .14 + i * .03, .7, 1)); },
    roundlose: () => { hit('odaiko', 0, .8, .85); koto(70, .05, .6, .5); koto(69, .38, .55, 1.2); },
    rounddraw: () => { hit('hyoshi', 0, .7); koto(69, .05, .5, .8); },
    hit:     () => noise({ dur: .05, vol: .12, f: 1800 + Math.random() * 1200, q: 3 }),
    crit:    () => { noise({ dur: .09, vol: .22, f: 2600, q: 2 }); tone({ f: 180, f2: 90, dur: .12, vol: .15 }); },
    shot:    () => noise({ dur: .07, vol: .06, f: 4000, f2: 1500, q: 2 }),
    cast:    () => { tone({ f: 300, f2: 1200, type: 'sine', dur: .3, vol: .1 }); noise({ dur: .3, vol: .07, f: 5000, type: 'highpass' }); },
    boom:    () => { tone({ f: 120, f2: 40, type: 'sine', dur: .45, vol: .35 }); noise({ dur: .4, vol: .22, f: 800, f2: 200, q: .8, type: 'lowpass' }); },
    heal:    () => chord([880, 1108, 1318], { step: .05, dur: .35, vol: .06, type: 'sine' }),
    death:   () => { noise({ dur: .35, vol: .2, f: 1200, f2: 300, q: 1 }); tone({ f: 300, f2: 80, type: 'triangle', dur: .35, vol: .12 }); },
    win:     () => { run([62, 67, 69, 74, 75, 79, 81, 86], .09, .8); hit('odaiko', .72, 1); hit('suzu', .74, 1); hit('odaiko', 1.0, .7); [62, 69, 74].forEach(m => koto(m, .72, .7, 1.8)); },
    lose:    () => { [74, 70, 69, 67, 63].forEach((m, i) => koto(m, i * .2, .6, .5)); koto(62, 1.05, .7, 1.8); hit('odaiko', 1.05, .6, .85); },
    loot:    () => { hit('suzu', 0, .9); run([74, 79, 81, 86], .05, .6, .03); },
    turn:    () => { hit('hyoshi', 0, .7); hit('hyoshi', .16, .9); },
    // 技能
    zap:     () => { noise({ dur: .12, vol: .16, f: 5200, q: 6 }); tone({ f: 1800, f2: 600, type: 'square', dur: .1, vol: .035, filter: { f: 4000 } }); },
    taunt:   () => { tone({ f: 110, f2: 70, type: 'sawtooth', dur: .45, vol: .14, filter: { f: 600, q: 3 } }); noise({ dur: .35, vol: .14, f: 400, q: 1.2 }); },
    whirl:   () => { noise({ dur: .35, vol: .2, f: 900, f2: 3200, q: 2.5 }); noise({ t: .12, dur: .25, vol: .12, f: 3000, f2: 900, q: 2.5 }); },
    dash:    () => { noise({ dur: .22, vol: .22, f: 500, f2: 2400, q: 1.2 }); tone({ f: 140, f2: 55, t: .16, dur: .28, vol: .3 }); },
    blink:   () => { tone({ f: 1400, f2: 300, type: 'sine', dur: .18, vol: .08 }); noise({ t: .1, dur: .1, vol: .2, f: 3500, q: 3 }); },
    volley:  () => { for (let i = 0; i < 3; i++) noise({ t: i * .05, dur: .08, vol: .1, f: 4500, f2: 1600, q: 2 }); },
    drain:   () => { tone({ f: 220, f2: 520, type: 'triangle', dur: .5, vol: .08 }); tone({ f: 227, f2: 530, type: 'sine', dur: .5, vol: .06 }); },
    curse:   () => { tone({ f: 330, f2: 160, type: 'sawtooth', dur: .6, vol: .05, filter: { f: 900, q: 6 } }); tone({ f: 349, f2: 170, type: 'sawtooth', dur: .6, vol: .04, filter: { f: 900, q: 6 } }); },
  };
  const THROTTLE = { hit: .04, shot: .05, crit: .06, heal: .1, cast: .06, death: .05, click: .03, zap: .05, volley: .08, whirl: .1 };

  api.play = name => {
    if (api.muted || !ac || ac.state !== 'running' || !SOUNDS[name]) return;
    const now = ac.currentTime;
    if (THROTTLE[name] && now - (last[name] || 0) < THROTTLE[name]) return;
    last[name] = now;
    try { SOUNDS[name](); } catch (e) { /* 忽略音频错误 */ }
  };
  api.setMuted = m => { api.muted = m; localStorage.setItem('98-muted', m ? '1' : '0'); };
  api.setVolume = v => { volume = v; if (master) master.gain.value = v / 100; };
  return api;
})();
