'use strict';
/* =========================================================
 * music.js —— 背景音乐，和音效一样用 WebAudio 现场合成，不需要音频文件
 *   三段曲子：title 主界面（《さくらさくら》）、prep 准备阶段、battle 战斗，切换时淡入淡出
 *   MUSIC.scene(name)    现在该放哪一段（main.js 每帧告诉它，没变就什么也不做）
 *   MUSIC.setVolume(v)   音量 0–100，0 就是关掉
 *   MUSIC.attach(ac)     audio.js 建好 AudioContext 后交过来。静音时音乐跟着停（看 SFX.muted）
 *   MUSIC.inst / room    乐器和混响，音效也拿来用（拍子木、太鼓、筝）
 *
 * 听起来像不像日本音乐，靠的是这几样，改谱子时别丢：
 *   音阶  只用带半音的五声音阶（都节 D Eb G A Bb、平调子 D E F A Bb），旋律落在半音上
 *   和声  不用三和弦。只有空五度、空四度，和笙那种叠四度的音团
 *   乐器  筝、三味线、尺八、篠笛、能管、笙，加上太鼓、締太鼓、小鼓、拍子木、当り鉦、鈴、鹿威し
 *   留白  句尾要空出来，不要拿分解和弦填满
 * ========================================================= */

const MUSIC = (() => {
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = s => SEMI[s[0]] + (s[1] === 'b' ? -1 : 0) + (+s.slice(-1) + 1) * 12;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // ---------------- 记谱 ----------------
  // 旋律：音名:拍数，| 分小节，r 是休止，A3+D4 是同时弹，Bb5>D4 是从高到低一路刮过去（流し爪）。后面可以加记号：
  //   ~ 按弦：弹完再把弦按高半音又放回来（音阶里上方没有半音就改成揉弦）；吹的乐器则是大颤音
  //   ' 从低半音滑上来    ^ 低八度的弦先轻轻带一下（割り爪）    * 长音后面渐快的连弹
  // 打击乐：每小节 16 格，X 重 x 中 o 轻 . 空。小节数不够就从头轮
  const line = s => s.split('|').map(bar => {
    let at = 0;
    return bar.trim().split(/\s+/).map(x => {
      const [, n, d, orn] = /^([^:]+):([\d.]+)(.*)$/.exec(x), o = { at, d: +d, orn, run: n.includes('>') };
      at += +d; o.m = n === 'r' ? null : n.split(/[+>]/).map(midi);
      return o;
    }).filter(o => o.m);
  });
  const grid = s => s.split('|').map(bar => [...bar.replace(/\s/g, '')].map(c => ({ X: 1, x: .62, o: .34 })[c] || 0));
  const BAR = '.... .... .... .... | ';   // 空一小节

  // 《さくらさくら》，江户时代的筝曲。小写 a、b 是低一个八度的 A、Bb
  const SAKURA = `G:1 G:1 A:2 | G:1 G:1 A:2~ | G:1 A:1 Bb:1 A:1 | G:1 A:.5 G:.5 Eb:2~ | D:1 b:1 D:1 Eb:1 | D:1 D:.5 b:.5 a:2~ |
    G:1 A:1 Bb:1 A:1 | G:1 A:.5 G:.5 Eb:2~ | D:1 b:1 D:1 Eb:1 | D:1 D:.5 b:.5 a:2~ | G:1 G:1 A:2 | G:1 G:1 A:2~ | D:1 Eb:1 A:.5 G:.5 Eb:1 | `;
  const sakura = (oct, tail) => SAKURA.replace(/(Bb|Eb|D|G|A|a|b):/g, (_, n) => n === 'a' ? `A${oct - 1}:` : n === 'b' ? `Bb${oct - 1}:` : `${n}${oct}:`) + tail;

  const SCORE = {
    // 主界面：先是筝独奏《さくらさくら》，中间尺八自由地唱一段，再由尺八接过旋律
    title: {
      bpm: 66, fade: 2.2, scale: [2, 3, 7, 9, 10], form: ['intro', 'sakura', 'breath', 'sakura2'],
      intro: {
        koto: 'D3+A3:1 r:1 Bb5>D4:2 | A3:.5 D4:.5 Eb4:1 D4:2~',
        sho: 'A4+D5+G5+A5:8 | r:4',
        rin: 'x... .... .... .... |' + BAR.slice(0, -2),
      },
      sakura: {
        koto: sakura(4, 'D4:4* | A4+D5:2^ Bb5>D4:2 | D3+A3+D4:4'),
        low: `G2:2 D3+G3:2 | G2:2 D3:1 G3:1 | Eb3:2 G3:2 | Eb3:2 Bb2+Eb3:2 | Bb2:2 G2:2 | A2:2 D3:1 A2:1 | Eb3:2 G3:2 | Eb3:2 Bb2+Eb3:2 |
              Bb2:2 G2:2 | A2:2 D3:1 A2:1 | G2:2 D3+G3:2 | G2:2 D3:1 G3:1 | Bb2:2 Eb3:2 | D2+D3:2 A2:1 D3:1 | r:4 | D2:4`,
        shaku: 'r:4 | '.repeat(14) + 'r:2 A4:.5 Bb4:.5 A4:1 | D4:4~',
        shishi: BAR.repeat(5) + '.... .... .... x... | ' + BAR.repeat(8) + '.... .... x... .... | ' + BAR.slice(0, -2),
      },
      breath: {
        shaku: `r:1 A4:3~ | Bb4:.5 A4:.5 G4:3~ | r:1 D5:1.5' Eb5:.5 D5:1 | Bb4:1 A4:3~ | r:.5 D5:.5' G5:3~ | Eb5:1 D5:1 Bb4:.5 A4:.5 Bb4:1 | A4:1.5 G4:.5 Eb4:2~ | D4:3~ r:1`,
        koto: 'D3+A3:4 | r:2 Bb4:.5 A4:.5 D4:1 | r:4 | r:1 A5>D4:3 | G3+D4:4 | r:4 | r:2 G4:.5 A4:.5 Bb4:1 | A3+D4:2 D5:2*',
        low: 'D2:4 | r:4 | G2:4 | r:4 | G2:4 | r:4 | A2:4 | D2:4',
        sho: 'A4+D5+G5+A5:8 | r:4 | A4+D5+G5:8 | r:4 | G4+D5+G5+A5:8 | r:4 | A4+D5+A5+D6:8 | r:4',
        rin: 'x... .... .... .... | ' + BAR.repeat(3) + 'o... .... .... .... | ' + BAR.repeat(2) + BAR.slice(0, -2),
        odaiko: 'o... .... .... .... | ' + BAR.repeat(2) + BAR.slice(0, -2),
        shishi: BAR.repeat(3) + '.... .... .... x... | ' + BAR.repeat(3) + BAR.slice(0, -2),
      },
      sakura2: {
        shaku: sakura(5, 'D5:4~ | r:4 | r:4'),
        koto: `G3:1 D4:.5 G4:.5 A4:1 r:.5 D4:.5 | G3:1 D4:.5 G4:.5 A4:.5 Bb4:.5 A4:1 | Eb4:1 G4:.5 A4:.5 Bb4:.5 A4:.5 G4:1 | Eb4:1 r:.5 D4:.5 Eb4:.5 G4:.5 Eb4:1 |
               D4:1 Bb3:.5 D4:.5 G4:1 Eb4:1 | A3:1 r:.5 Bb3:.5 D4:.5 Eb4:.5 D4:1 | Eb4:.5 G4:.5 Bb4:.5 A4:.5 G4:1 A4:.5 Bb4:.5 | G4:.5 Eb4:.5 D4:.5 Eb4:.5 Bb3:1 Eb4:1 |
               D4:.5 Eb4:.5 G4:1 D4:.5 Bb3:.5 G3:1 | A3:1 D4:.5 Eb4:.5 A4:1 r:1 | G3:1 D4:.5 G4:.5 A4:1 r:.5 D4:.5 | G3:1 D4:.5 G4:.5 Bb4:.5 A4:.5 G4:1 |
               Bb3:1 Eb4:1 G4:.5 Eb4:.5 Bb3:1 | D4:.5 A4:.5 D5:3* | Bb5>D4:2 r:2 | D3+A3+D4:4`,
        low: 'G2:4 | G2:4 | Eb3:4 | Bb2:4 | G2:4 | A2:4 | Eb3:4 | Bb2:4 | G2:4 | A2:4 | G2:4 | G2:4 | Bb2:2 Eb3:2 | D2+D3:4 | r:4 | D2:4',
        suzu: 'x... .... .... .... | ' + BAR.repeat(2) + BAR.slice(0, -2),
      },
    },
    // 准备阶段：江户街上的调子。筝、篠笛、三味线轮流领，小鼓在旁边搭一下
    prep: {
      bpm: 84, fade: 1.4, scale: [2, 4, 5, 9, 10], form: ['koto', 'fue', 'shami', 'ma', 'tutti'],
      koto: {
        koto: `D5:1 Bb4:.5 A4:.5 D5:1^ r:.5 E5:.5 | F5:1 E5:.5 D5:.5 Bb4:1 A4:1~ | A4:.5 Bb4:.5 D5:1 E5:.5 F5:.5 E5:1~ | D5:.5 Bb4:.5 A4:3* |
               F5:1.5 E5:.5 D5:1 E5:1 | A5:1^ F5:.5 E5:.5 F5:.5 E5:.5 D5:1 | Bb4:.5 A4:.5 F4:.5 E4:.5 F4:1 A4:1' | Bb4:.5 A4:.5 D4:2^ r:1`,
        shami: `r:.5 A3:.5 D4:.5 r:1 A3:.5 D4:1 | r:.5 Bb3:.5 D4:.5 r:1 Bb3:.5 A3:1 | r:.5 A3:.5 E4:.5 r:1 A3:.5 E4:1 | r:.5 A3:.5 D4:1 r:2 |
                r:.5 A3:.5 D4:.5 r:1 A3:.5 D4:1 | r:.5 A3:.5 D4:.5 r:1 F4:.5 E4:1 | r:.5 Bb3:.5 D4:.5 r:1 Bb3:.5 A3:1 | r:1 A3+D4:1 r:2`,
        low: 'D3:2 A2:2 | Bb2:2 F3:2 | A2:2 E3:2 | D3:3 r:1 | F3:2 D3:2 | D3:2 A2:2 | Bb2:2 A2:2 | D3:2 D2:2',
        tsuzumi: 'x... .... .... .... | .... .... .... x... | .... .... x... .... | .... .... x... x...',
      },
      fue: {
        fue: `A5:2~ Bb5:.5 A5:.5 F5:1 | E5:1.5 F5:.5 E5:.5 D5:.5 r:1 | D5:.5 E5:.5 F5:1 A5:1' Bb5:1 | A5:3~ r:1 |
              D6:1.5~ Bb5:.5 A5:1 F5:1 | Bb5:.5 A5:.5 F5:.5 E5:.5 F5:1 D5:1 | E5:1 F5:.5 E5:.5 D5:.5 Bb4:.5 A4:1 | D5:3~ r:1`,
        koto: `D4:1 r:.5 A3:.5 D4:.5 E4:.5 F4:1 | A3:1 r:.5 E4:.5 A4:1 r:1 | Bb3:1 r:.5 F4:.5 Bb4:.5 A4:.5 F4:1 | A3+D4:1 r:1 A5>D4:2 |
               D4:1 r:.5 A4:.5 D5:1 r:1 | Bb3:1 F4:.5 E4:.5 D4:1 r:1 | A3:1 r:.5 E4:.5 A4:1 r:1 | D4:.5 A4:.5 D5:3*`,
        low: 'D3:3 A2:1 | A2:4 | Bb2:3 F3:1 | D3:4 | D3:3 A2:1 | Bb2:4 | A2:3 E3:1 | D3:2 D2:2',
        tsuzumi: '.... x... .... .... | .... .... .... x... | .... x... .... .... | .... .... x... x.x.',
        suzu: 'o... .... .... .... | ' + BAR.repeat(2) + BAR.slice(0, -2),
      },
      shami: {
        shami: `D4:.5 D4:.5 E4:.5 F4:.5 E4:.5 D4:.5 Bb3:.5 A3:.5 | D4:1 A3:.5 D4:.5 r:.5 D4:.5 E4:1' | F4:.5 F4:.5 E4:.5 F4:.5 A4:.5 F4:.5 E4:.5 D4:.5 | E4:1~ Bb3:.5 A3:.5 A3:1 r:1 |
                A4:.5 A4:.5 Bb4:.5 A4:.5 F4:.5 E4:.5 F4:1 | A4:.5 F4:.5 E4:.5 D4:.5 E4:1~ r:1 | Bb3:.5 D4:.5 E4:.5 F4:.5 E4:.5 D4:.5 Bb3:.5 D4:.5 | A3:1 D4:.25 D4:.25 D4:.5 D4:1 r:1`,
        koto: 'r:4 | r:4 | r:2 D5:.5 Bb4:.5 A4:1 | r:2 E5:.5 F5:.5 E5:1 | r:4 | r:2 Bb4:.5 A4:.5 A5:1^ | r:4 | r:2 F5:.5 E5:.5 D5:1^',
        low: 'D3:1 r:1 A2:1 r:1 | D3:1 r:1 A2:1 r:1 | F3:1 r:1 D3:1 r:1 | A2:1 r:1 E3:1 r:1 | D3:1 r:1 A2:1 r:1 | D3:1 r:1 A2:1 r:1 | Bb2:1 r:1 Bb2:1 r:1 | A2:1 D3:1 r:2',
        tsuzumi: 'x... .... x... .... | x... .... .x.. x...',
        kane: 'o... .... o.o. o... | o... .... o... ....',
        shime: '.... o.oo .... o... | .... o.oo .... o.o.',
      },
      // 间：只剩筝和尺八，大片留白
      ma: {
        koto: 'D3+A3+D4:3 r:1 | r:2 F5:.5 E5:.5 Bb4:1~ | A2+E3:3 r:1 | r:1 Bb5>D4:3',
        shaku: `r:2 A4:2~ | r:4 | r:1 E5:.5' F5:.5 E5:2~ | D5:1 Bb4:.5 A4:2.5~`,
        sho: 'A4+D5+E5+A5:8 | r:4 | A4+D5+E5:8 | r:4',
        shishi: BAR.repeat(3) + 'x... .... .... ....',
      },
      tutti: {
        koto: `A5:1^ F5:.5 E5:.5 D5:1 E5:.5 F5:.5 | E5:1 Bb4:.5 A4:.5 Bb4:1 D5:1' | F5:.5 E5:.5 D5:.5 E5:.5 F5:1 A5:1 | Bb5:.5 A5:.5 F5:.5 E5:.5 F5:2~ |
               D6:1^ Bb5:.5 A5:.5 F5:1 E5:1~ | F5:.5 E5:.5 D5:.5 Bb4:.5 A4:2* | Bb4:.5 D5:.5 E5:.5 F5:.5 E5:1 Bb4:1 | A4:.5 Bb4:.5 D5:3^`,
        fue: `D6:3~ r:1 | Bb5:2 A5:2~ | A5:3 r:1 | F5:2 D5:2~ | A5:2' Bb5:1 A5:1 | F5:2 E5:2~ | E5:2 F5:1 E5:1 | D5:4~`,
        shami: `D4:.5 A3:.5 D4:.5 D4:.5 A3:.5 D4:.5 D4:1 | A3:.5 E4:.5 A3:.5 E4:.5 Bb3:.5 D4:.5 D4:1 | D4:.5 A3:.5 D4:.5 D4:.5 F4:.5 D4:.5 D4:1 | Bb3:.5 F4:.5 Bb3:.5 F4:.5 D4:1 r:1 |
                D4:.5 A3:.5 D4:.5 D4:.5 A3:.5 D4:.5 D4:1 | D4:.5 A3:.5 D4:.5 E4:.5 A3:1 r:1 | Bb3:.5 D4:.5 Bb3:.5 D4:.5 A3:.5 E4:.5 A3:1 | A3:.5 A3:.5 D4:1 A3+D4:1 r:1`,
        low: 'D3:2 A2:2 | A2:2 Bb2:2 | D3:2 F3:2 | Bb2:2 D3:2 | D3:2 A2:2 | D3:2 A2:2 | Bb2:2 A2:2 | D3:2 D2:2',
        tsuzumi: 'x... .... x... .... | x... .... .x.. x...',
        kane: 'o... o.o. o... o... | o... o.o. o.o. o...',
        shime: 'o... o.oo o... o.oo | o... o.oo o.oo o.o.',
      },
    },
    // 战斗：和太鼓打底，津轻三味线、篠笛、太鼓独奏、筝轮流上。每场战斗从一段的开头进，所以每段第一拍都要够重
    battle: {
      bpm: 144, fade: .5, vol: .66, scale: [2, 3, 7, 9, 10], form: ['shami', 'fue', 'taiko', 'koto'],
      shami: {
        shami: `D4:.5^ D4:.25 D4:.25 D4:.5 Eb4:.5 D4:.25 D4:.25 A3:.5 D4:1 | G4:.5 G4:.25 G4:.25 A4:.5 G4:.5 Eb4:.25 D4:.25 A3:.5 D4:1 |
                A4:.5 A4:.25 A4:.25 Bb4:.5 A4:.5 G4:.25 A4:.25 G4:.5 Eb4:1' | D4:.25 D4:.25 D4:.5 Eb4:.25 D4:.25 Bb3:.5 A3:1 A3:.5 A3:.5 |
                D5:.5^ D5:.25 D5:.25 C5:.5 D5:.5 Eb5:.25 D5:.25 Bb4:.5 A4:1 | Bb4:.5 A4:.25 G4:.25 A4:.5 G4:.5 Eb4:.5 G4:.5 A4:1' |
                G4:.25 G4:.25 Eb4:.5 D4:.25 D4:.25 Bb3:.5 D4:.25 Eb4:.25 G4:.5 A4:1 | D4:.5 D4:.25 D4:.25 D4:.5 D4:.25 D4:.25 D4:1^ r:1`,
        low: `D2:.5 D2:.5 r:.5 A2:.5 D3:1 A2:1 | D2:.5 D2:.5 r:.5 A2:.5 D3:1 Eb3:1 | D2:.5 D2:.5 r:.5 A2:.5 G2:1 Eb3:1 | D2:.5 D2:.5 r:.5 A2:.5 D3:1 A2:1 |
              D2:.5 D2:.5 r:.5 A2:.5 D3:1 A2:1 | G2:.5 G2:.5 r:.5 D3:.5 Eb3:1 D3:1 | G2:.5 G2:.5 r:.5 D3:.5 G2:1 A2:1 | D2:1 D2:1 D2+D3:1 r:1`,
        nohkan: 'x... .... .... .... | ' + BAR.repeat(6) + BAR.slice(0, -2),
        odaiko: 'X... ..x. ..x. x... | X... ..x. ..x. x.x. | X... ..x. ..x. x... | X... x... X... x.x.',
        nagado: '.... x..x .... x.xx | .... x..x .... x... | .... x..x .... x.xx | ..xx ..xx ..xx xxxx',
        shime: 'x.ox x.ox x.ox x.ox',
        ka: '.... .... x... .... | .... .... x... ..x.',
      },
      fue: {
        fue: `D6:2' Eb6:.5 D6:.5 Bb5:1 | A5:3~ G5:.5 A5:.5 | Bb5:1.5 A5:.5 G5:1 Eb5:1 | D5:3~ r:1 | G5:1.5 A5:.5 Bb5:1 D6:1 | Eb6:1 D6:1 Bb5:1 A5:1 | G5:1' A5:.5 G5:.5 Eb5:1 G5:1 | A5:4~`,
        shami: `D4:.5 r:.5 D4:.25 D4:.25 D4:.5 r:.5 D4:.5 Eb4:.5 D4:.5 | D4:.5 r:.5 D4:.25 D4:.25 D4:.5 r:.5 A3:.5 D4:1 | G3:.5 r:.5 G3:.25 G3:.25 G3:.5 r:.5 G3:.5 A3:.5 G3:.5 | D4:.5 r:.5 D4:.25 D4:.25 D4:.5 r:.5 A3:.5 D4:1 |
                G3:.5 r:.5 G3:.25 G3:.25 G3:.5 r:.5 G3:.5 A3:.5 G3:.5 | Eb4:.5 r:.5 Eb4:.25 Eb4:.25 Eb4:.5 r:.5 Eb4:.5 D4:.5 Bb3:.5 | G3:.5 r:.5 G3:.25 G3:.25 G3:.5 r:.5 Bb3:.5 Eb4:1 | A3:.5 A3:.25 A3:.25 A3:.5 A3:.25 A3:.25 A3:1^ r:1`,
        low: `D2:1 D2:.5 A2:.5 D3:1 A2:1 | D2:1 D2:.5 A2:.5 D3:1 A2:1 | G2:1 G2:.5 D3:.5 G2:1 D3:1 | D2:1 D2:.5 A2:.5 D3:1 A2:1 |
              G2:1 G2:.5 D3:.5 G2:1 D3:1 | Eb3:1 Eb3:.5 Bb2:.5 Eb3:1 Bb2:1 | G2:1 G2:.5 D3:.5 G2:1 Eb3:1 | A2:1 A2:1 A2+A3:1 r:1`,
        odaiko: 'X... .... X.x. .... | X... ..x. X... x...',
        nagado: '..x. x.x. ..x. x.x. | ..x. x.x. ..x. xxx.',
        shime: 'x.oo x.oo x.oo x.oo',
        kane: 'x.o. xoo. x.o. xoo.',
      },
      // 太鼓独奏：一句一句地问答，最后渐密收住
      taiko: {
        odaiko: 'X... .... X... .... | X.x. x.X. ..x. X... | X... .... X... .... | X.x. x.X. ..x. X... | X..x ..x. X..x ..x. | X..x ..x. X.x. x.x. | X.x. X.x. X.x. X.x. | X... X... X... ....',
        nagado: '.... x.xx .... x.xx | .... .... xxxx .... | .... x.xx .... x.xx | .... .... xxxx xxxx | .xx. xx.x .xx. xx.x | .xx. xx.x .x.x .x.x | .xxx .xxx .xxx .xxx | xxxx xxxx x... ....',
        shime: 'o.oo o.oo o.oo o.oo | x.oo x.oo x.oo x.oo',
        ka: BAR + '.... .... .... ..xx | ' + BAR.repeat(2) + '.... x... .... x... | .... x... .... x... | ' + BAR + BAR.slice(0, -2),
        nohkan: 'x... .... .... .... | ' + BAR.repeat(3) + 'x... .... .... .... | ' + BAR.repeat(2) + BAR.slice(0, -2),
        shami: `D4:.5^ r:3.5 | r:2 D4:.25 D4:.25 Eb4:.5 D4:1 | G4:.5^ r:3.5 | r:2 A4:.25 A4:.25 G4:.5 Eb4:1 | D4:.5 r:1 D4:.5 Eb4:.5 r:1 D4:.5 | D4:.5 r:1 D4:.5 G4:.5 A4:.5 Bb4:.5 A4:.5 |
                D5:.5 D5:.5 D5:.5 D5:.5 D5:.25 D5:.25 D5:.25 D5:.25 D5:.25 D5:.25 D5:.25 D5:.25 | D4+D5:1^ D4+D5:1^ D4+D5:1^ r:1`,
        low: 'D2+D3:2 r:2 | r:4 | D2+D3:2 r:2 | r:4 | D2:1.5 D2:1 r:.5 D2:1 | D2:1.5 D2:1 r:.5 A2:1 | D2:1 D2:1 D2:1 D2:1 | D2+D3:1 D2+D3:1 D2+D3:1 r:1',
      },
      koto: {
        koto: `D5:.5^ D5:.5 Eb5:.5 D5:.5 A4:1 Bb4:.5 A4:.5 | G4:.5 A4:.5 Bb4:.5 A4:.5 D5:1.5^ r:.5 | Eb5:.5^ Eb5:.5 G5:.5 Eb5:.5 D5:1 Bb4:1 | A4:.5 Bb4:.5 A4:.5 G4:.5 A4:2~ |
               G5:.5^ G5:.5 A5:.5 G5:.5 Eb5:.5 D5:.5 Bb4:1 | Eb5:.5 D5:.5 Bb4:.5 D5:.5 Eb5:1 G5:1 | A5:.5^ G5:.5 Eb5:.5 D5:.5 Eb5:.5 D5:.5 Bb4:1 | A4:.5 Bb4:.5 D5:1 Bb5>D4:2`,
        shami: `D4:.5 D4:.5 Eb4:.5 D4:.5 A3:1 Bb3:.5 A3:.5 | G3:.5 A3:.5 Bb3:.5 A3:.5 D4:.5 D4:.25 D4:.25 D4:1 | Eb4:.5 Eb4:.5 G4:.5 Eb4:.5 D4:1 Bb3:1 | A3:.5 Bb3:.5 A3:.5 G3:.5 A3:.5 A3:.25 A3:.25 A3:1 |
                G4:.5 G4:.5 A4:.5 G4:.5 Eb4:.5 D4:.5 Bb3:1 | Eb4:.5 D4:.5 Bb3:.5 D4:.5 Eb4:1 G4:1 | A4:.5 G4:.5 Eb4:.5 D4:.5 Eb4:.5 D4:.5 Bb3:1 | A3:.5 Bb3:.5 D4:1 A3+D4:1^ r:1`,
        low: `D2:.5 D2:.5 r:.5 A2:.5 D3:1 A2:1 | G2:.5 G2:.5 r:.5 D3:.5 D2:1 A2:1 | Eb3:.5 Eb3:.5 r:.5 Bb2:.5 Eb3:1 Bb2:1 | A2:.5 A2:.5 r:.5 D3:.5 A2:1 A2:1 |
              G2:.5 G2:.5 r:.5 D3:.5 Eb3:1 Bb2:1 | Eb3:.5 Eb3:.5 r:.5 Bb2:.5 Eb3:1 G2:1 | D2:.5 D2:.5 r:.5 A2:.5 G2:1 G2:1 | A2:1 A2:1 D2+D3:1 r:1`,
        sho: 'D5+Eb5+A5+D6:8 | r:4 | D5+G5+Bb5+D6:8 | r:4 | D5+G5+Bb5+D6:8 | r:4 | D5+Eb5+A5+D6:8 | r:4',
        odaiko: 'X... ..x. ..x. x... | X... ..x. X... x.x. | X... ..x. ..x. x... | X... x.x. X... x.x.',
        nagado: '.... x..x .... x.xx | .... x..x ..x. x.xx | .... x..x .... x.xx | ..xx ..xx x.xx xxxx',
        shime: 'x.ox x.ox x.ox x.ox',
        kane: 'x... x.o. x... x.oo',
      },
    },
  };
  const LINES = ['koto', 'low', 'shami', 'shaku', 'fue', 'sho'];
  for (const S of Object.values(SCORE)) {
    S.len = 0;
    for (const n of S.form) {
      const sec = S[n];
      for (const k in sec) sec[k] = (LINES.includes(k) ? line : grid)(sec[k]);
      sec.bars = Math.max(...LINES.filter(k => sec[k]).map(k => sec[k].length));
      sec.lead = n; sec.from = S.len; S.len += sec.bars;
    }
  }
  // 声部、乐器、左右、平时音量、战斗音量
  const PLUCKS = [['koto', 'koto', .12, .7, .8], ['low', 'koto', -.16, .6, .5], ['shami', 'shami', -.24, .78, .8]];
  const scaleRun = (scale, hi, lo) => { const r = []; for (let m = hi; m >= lo; m--) if (scale.includes(m % 12)) r.push(m); return r; };
  // 一段里要用到的波形（拨弦的每个音高、每种打击乐）
  function buffersOf(S, sec) {
    const need = new Set();
    for (const [part, kind] of PLUCKS) for (const n of (sec[part] || []).flat()) {
      for (const m of n.run ? scaleRun(S.scale, n.m[0], n.m[1]) : n.m) need.add(kind + ' ' + m);
      if (n.orn.includes('^')) need.add(kind + ' ' + (n.m[0] - 12));
    }
    for (const k in KIT) if (sec[k]) need.add('kit ' + k);
    return [...need].map(x => x.split(' '));
  }
  const cached = (ctx, [kind, m]) => kind === 'kit' ? ctx._kit && ctx._kit[m] : ctx._plucks && ctx._plucks[kind + m];
  const make = (ctx, [kind, m]) => kind === 'kit' ? kitBuffer(ctx, m) : pluckBuffer(ctx, kind, +m);

  const sectionAt = (S, bar) => S.form.map(n => S[n]).find(s => bar % S.len < s.from + s.bars);

  // ---------------- 乐器：弹拨 ----------------
  // Karplus-Strong：一小段噪声在长度等于周期的延迟线里来回衰减。每个音高算一次，存起来反复用
  //   koto 筝：象牙爪弹出来的脆响，余音长，桐木共鸣
  //   shami 三味线：余音短，拨子连皮一起打（“啪”的一下），弦蹭着琴杆带出沙沙的「さわり」
  function pluckBuffer(ctx, kind, m) {
    const cache = ctx._plucks || (ctx._plucks = {}), key = kind + m;
    if (cache[key]) return cache[key];
    const sh = kind === 'shami', sr = ctx.sampleRate, f = hz(m), len = Math.floor(sr * (sh ? 1.3 : 2.8)), buf = ctx.createBuffer(1, len, sr), y = buf.getChannelData(0);
    const period = sr / f, d = period - .5, i0 = Math.floor(d), fr = d - i0, t60 = sh ? Math.max(.7, 1.7 - (m - 50) * .03) : Math.max(1.2, 4 - (m - 50) * .06), rho = Math.pow(10, -3 / (f * t60));
    const R = makeRand(mulberry32(m * 77 + (sh ? 5 : 0))), ex = new Float32Array(len), n = Math.ceil(period), pos = Math.floor(period * (sh ? .09 : .13));
    let lp = 0;
    for (let i = 0; i < n; i++) { lp += (R.fn() * 2 - 1 - lp) * (sh ? .75 : .6); ex[i] += lp; ex[i + pos] -= lp * .9; }   // 弹拨位置靠近琴码，声音更亮
    let top = 0;
    for (let i = 0; i < len; i++) {
      const a = y[i - i0] || 0, b = y[i - i0 - 1] || 0, c = y[i - i0 - 2] || 0;
      y[i] = ex[i] + rho * .5 * ((a + b) * (1 - fr) + (b + c) * fr);
      top = Math.max(top, Math.abs(y[i]));
    }
    // 琴身的共鸣峰；三味线再加皮声和さわり
    const res = (sh ? [[330, .985, .05], [760, .975, .07], [1500, .96, .07]] : [[190, .992, .02], [430, .985, .025]])
      .map(([w, r, g]) => ({ c: 2 * r * Math.cos(2 * Math.PI * w / sr), r2: r * r, g, a: 0, b: 0 }));
    let hp = 0, nz = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, x = y[i] / top; let v = x;
      if (sh) {
        const w = Math.tanh(6 * x); hp += (w - hp) * .28; v += (w - hp) * .3;
        if (t < .15) { nz += (R.fn() * 2 - 1 - nz) * .35; v += nz * 1.1 * Math.exp(-t * 95) + .5 * Math.sin(2 * Math.PI * 215 * t) * Math.exp(-t * 48); }
      } else if (t < .03) { nz += (R.fn() * 2 - 1 - nz) * .8; v += nz * .28 * Math.exp(-t * 260); }
      for (const q of res) { const o = x * q.g + q.c * q.a - q.r2 * q.b; q.b = q.a; q.a = o; v += o; }
      y[i] = v; peak = Math.max(peak, Math.abs(v));
    }
    for (let i = 0; i < len; i++) y[i] *= .9 / peak * Math.min(1, (len - i) / (sr * .3));
    return (cache[key] = buf);
  }

  // ---------------- 乐器：打击乐 ----------------
  // 每样先算成一小段波形存起来：[时长, 音量, 左右, 混响, 每个采样怎么算]
  const TAU = Math.PI * 2;
  const drum = (f0, drop, dec, noise, nd) => (R, sr) => {
    let ph = 0, lp = 0;
    return t => {
      ph += TAU * f0 * (1 + .8 * Math.exp(-t * drop)) / sr; lp += (R.fn() * 2 - 1 - lp) * .3;
      return Math.tanh(1.5 * (Math.sin(ph) * Math.exp(-t * dec) + .42 * Math.sin(ph * 1.59) * Math.exp(-t * dec * 1.8) + .24 * Math.sin(ph * 2.14) * Math.exp(-t * dec * 2.6) + lp * noise * Math.exp(-t * nd)));
    };
  };
  const wood = (parts, click = .5) => R => t => parts.reduce((s, [f, a, d]) => s + a * Math.sin(TAU * f * t) * Math.exp(-t * d), 0) + (R.fn() * 2 - 1) * click * Math.exp(-t * 700);
  const KIT = {
    odaiko:  [1.5, .5, 0, .26, drum(61, 40, 3.6, 1.3, 60)],                       // 大太鼓
    nagado:  [.8, .34, -.2, .2, drum(104, 45, 7, 1.4, 70)],                        // 长胴太鼓
    shime:   [.28, .22, .28, .14, drum(395, 70, 24, 2.2, 85)],                     // 締太鼓
    ka:      [.16, .16, -.3, .2, wood([[810, 1, 42], [1490, .7, 58], [2350, .35, 80]])],   // 敲鼓边
    // 小鼓：打完马上收紧调弦，音高往上翘，「ポン」
    tsuzumi: [.6, .4, .34, .42, (R, sr) => { let ph = 0, lp = 0; return t => { ph += TAU * (292 - 112 * Math.exp(-t * 26)) / sr; lp += (R.fn() * 2 - 1 - lp) * .4; return Math.sin(ph) * Math.exp(-t * 9) + .22 * Math.sin(ph * 2.02) * Math.exp(-t * 16) + lp * .8 * Math.exp(-t * 110); }; }],
    hyoshi:  [.3, .3, 0, .5, wood([[1130, 1, 24], [2510, .7, 34], [3980, .3, 60]], .8)],   // 拍子木
    kane:    [.5, .2, .4, .2, wood([[2090, 1, 11], [3380, .7, 15], [4870, .45, 24], [6420, .25, 34]], .3)],   // 当り鉦
    kan:     [.35, .3, -.25, .35, wood([[690, 1, 26], [1370, .9, 34], [2210, .5, 46]], 1)],     // 大鼓，「カン」
    shishi:  [.5, .36, -.45, .75, wood([[415, 1, 17], [980, .55, 30], [1690, .25, 48]], .25)],   // 鹿威し，竹筒敲石头
    suzu:    [1.1, .2, .3, .5, R => { const j = Array.from({ length: 16 }, (_, i) => [i * .016 + R.fn() * .03, 4600 + R.fn() * 4200, .5 + R.fn() * .5]); return t => j.reduce((s, [at, f, a]) => t < at ? s : s + a * Math.sin(TAU * f * (t - at)) * Math.exp(-(t - at) * 9), 0); }],   // 神乐铃
  };
  function kitBuffer(ctx, name) {
    const cache = ctx._kit || (ctx._kit = {});
    if (cache[name]) return cache[name];
    const [dur, , , , make] = KIT[name], sr = ctx.sampleRate, len = Math.floor(sr * dur), b = ctx.createBuffer(1, len, sr), y = b.getChannelData(0), f = make(makeRand(mulberry32(name.length * 131 + name.charCodeAt(0))), sr);
    let peak = 0;
    for (let i = 0; i < len; i++) { y[i] = f(i / sr); peak = Math.max(peak, Math.abs(y[i])); }
    for (let i = 0; i < len; i++) y[i] *= .95 / peak * Math.min(1, (len - i) / (len * .2));
    return (cache[name] = b);
  }

  function noiseBuffer(ctx) {
    if (ctx._noise) return ctx._noise;
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0), R = makeRand(mulberry32(5));
    for (let i = 0; i < d.length; i++) d[i] = R.fn() * 2 - 1;
    return (ctx._noise = b);
  }
  // 混响：一段逐渐变暗、衰减的立体声噪声
  function reverb(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 2.6), b = ctx.createBuffer(2, len, sr), R = makeRand(mulberry32(9));
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += (R.fn() * 2 - 1 - lp) * (.6 - .5 * t); d[i] = lp * Math.pow(1 - t, 3.2) * Math.min(1, i / (sr * .012)); } }
    const c = ctx.createConvolver(); c.buffer = b; return c;
  }
  // 接到输出：pan 左右位置，send 送多少去混响。位置相同的音共用一条通道，少建很多节点
  function route(ctx, out, node, pan, send) {
    const strips = out.strips || (out.strips = {}), k = pan + '/' + send;
    if (!strips[k]) {
      const p = strips[k] = ctx.createStereoPanner(), w = ctx.createGain();
      p.pan.value = pan; w.gain.value = send; p.connect(out.dry); p.connect(w); w.connect(out.wet);
    }
    node.connect(strips[k]);
  }
  // 音量包络：起音 a，保持到 dur，再用 r 收尾
  function env(ctx, t, vol, a, dur, r) {
    const g = ctx.createGain(), p = g.gain;
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(vol, t + a); p.setValueAtTime(vol, Math.max(t + a, t + dur)); p.setTargetAtTime(0, Math.max(t + a, t + dur), r / 3);
    return g;
  }
  function filter(ctx, type, f, q = .5) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  // 按泛音表造一个振荡器
  function reed(ctx, harm, f, t, end, cents = 0) {
    const cache = ctx._waves || (ctx._waves = {}), key = harm.join();
    if (!cache[key]) cache[key] = ctx.createPeriodicWave(new Float32Array(harm.length + 1), new Float32Array([0, ...harm]), { disableNormalization: true });
    const o = ctx.createOscillator(); o.setPeriodicWave(cache[key]); o.frequency.value = f; o.detune.value = cents; o.start(t); o.stop(end); return o;
  }

  const WIND = {
    //       泛音                                气声      揉音快慢、深浅          起音    音量       左右      混响       亮度
    shaku: { harm: [1, .46, .3, .09, .05, .02], air: .42, rate: 4.3, deep: .016, a: .1, vol: .11, pan: .16, send: .62, top: 2600 },
    fue:   { harm: [1, .2, .11, .03], air: .2, rate: 5.8, deep: .009, a: .04, vol: .1, pan: .22, send: .5, top: 5200 },
  };
  const PLAY = {
    // o：bend 弹完把弦按高 / yuri 揉弦 / slide 从低半音滑上来
    pluck(ctx, out, t, kind, m, dur, vel, pan = 0, o = {}) {
      const sh = kind === 'shami', s = ctx.createBufferSource(), f = filter(ctx, 'lowpass', (sh ? 2200 : 1300) + vel * 7000), r = s.playbackRate;
      const g = env(ctx, t, vel * (sh ? .62 : .6), .001, dur + (sh ? .08 : .4), sh ? .22 : .55);
      s.buffer = pluckBuffer(ctx, kind, m);
      if (o.slide) { r.setValueAtTime(.944, t); r.setValueAtTime(.944, t + .03); r.linearRampToValueAtTime(1, t + .12); }
      else if (o.bend) { const a = t + Math.min(.42, dur * .35), z = t + Math.max(.75, dur * .72); r.setValueAtTime(1, a); r.linearRampToValueAtTime(1.0595, a + .1); r.setValueAtTime(1.0595, z); r.linearRampToValueAtTime(1, z + .16); }
      else if (o.yuri) r.setValueCurveAtTime(Float32Array.from({ length: 64 }, (_, i) => 1 + .011 * Math.sin(i / 63 * TAU * 5) * Math.sin(i / 63 * Math.PI)), t + .28, 1.1);
      s.connect(f); f.connect(g); s.start(t); s.stop(t + Math.min(sh ? 1.25 : 2.6, dur + (sh ? .5 : 1.5))); route(ctx, out, g, pan, sh ? .2 : .42);
    },
    // 尺八、篠笛：从下面滑上来，长音越揉越深，收尾往下掉
    wind(ctx, out, t, kind, m, dur, vel, o = {}) {
      const W = WIND[kind], f = hz(m), end = t + dur + .5, long = dur > .9, g = env(ctx, t, vel * W.vol, W.a, dur * .94, .22);
      const v = reed(ctx, W.harm, f, t, end), lp = filter(ctx, 'lowpass', W.top, .6), p = v.frequency;
      p.setValueAtTime(f * (o.slide ? .944 : .972), t); p.exponentialRampToValueAtTime(f, t + (o.slide ? .2 : W.a));
      if (long) { p.setValueAtTime(f, t + dur * .9); p.linearRampToValueAtTime(f * .972, t + dur + .16); }
      if (long || o.deep) {
        const lfo = reed(ctx, [1], W.rate, t, end), d = ctx.createGain(), am = ctx.createGain(), k = f * W.deep * (o.deep ? 1.25 : .6), a = t + Math.min(.35, dur * .3), b = t + Math.max(.8, dur * .7);
        d.gain.setValueAtTime(0, t); d.gain.setValueAtTime(0, a); d.gain.linearRampToValueAtTime(k, b);
        am.gain.setValueAtTime(0, t); am.gain.setValueAtTime(0, a); am.gain.linearRampToValueAtTime(vel * W.vol * .2, b); am.gain.setTargetAtTime(0, Math.max(b, t + dur * .9), .05);
        lfo.connect(d); d.connect(p); lfo.connect(am); am.connect(g.gain);
      }
      const n = ctx.createBufferSource(), bp = filter(ctx, 'bandpass', f * 2, 1.6), ng = ctx.createGain();   // 气声，起音时最重（ムラ息）
      n.buffer = noiseBuffer(ctx); n.loop = true;
      ng.gain.setValueAtTime(W.air * 3.2, t); ng.gain.setTargetAtTime(W.air, t + .03, .07);
      v.connect(lp); lp.connect(g); n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t, (t * 3.1) % 1); n.stop(end);
      route(ctx, out, g, W.pan, W.send);
    },
    // 笙：一团叠四度的长音，随着呼吸慢慢涨起来又退下去
    sho(ctx, out, t, notes, dur, vel) {
      const g = ctx.createGain(), p = g.gain, f = filter(ctx, 'lowpass', 4200), hp = filter(ctx, 'highpass', 420);
      p.setValueAtTime(0, t); p.linearRampToValueAtTime(vel * .009, t + dur * .3); p.linearRampToValueAtTime(vel * .02, t + dur * .62); p.linearRampToValueAtTime(vel * .004, t + dur); p.linearRampToValueAtTime(0, t + dur + .5);
      notes.forEach((m, i) => reed(ctx, [1, .5, .55, .22, .24, .1, .12, .05], hz(m), t, t + dur + .6, [-2, 2.5, -1, 1.5][i % 4]).connect(f));
      f.connect(hp); hp.connect(g); route(ctx, out, g, -.12, .6);
    },
    // 能管的「ヒシギ」：一声尖利的高音，撕开场子
    nohkan(ctx, out, t, vel) {
      const g = env(ctx, t, vel * .045, .03, .62, .3), o = reed(ctx, [1, .4, .22], 2350, t, t + 1.3), n = ctx.createBufferSource(), bp = filter(ctx, 'bandpass', 3000, 1.2), ng = ctx.createGain(), p = o.frequency;
      p.setValueAtTime(1980, t); p.exponentialRampToValueAtTime(2640, t + .1); p.setValueAtTime(2640, t + .45); p.exponentialRampToValueAtTime(2180, t + .95);
      n.buffer = noiseBuffer(ctx); ng.gain.value = 1.3; n.start(t); n.stop(t + 1.2);
      o.connect(g); n.connect(bp); bp.connect(ng); ng.connect(g); route(ctx, out, g, .3, .7);
    },
    // 佛前的铃：两个几乎一样的音叠出缓慢的拍频
    rin(ctx, out, t, vel) {
      for (const [f, v, d] of [[587, 1, 4.2], [588.1, .8, 4.2], [1620, .45, 2.4], [3170, .16, 1.1]]) {
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .08 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d);
        reed(ctx, [1], f, t, t + d + .05).connect(g); route(ctx, out, g, -.35, .7);
      }
    },
    hit(ctx, out, t, name, vel, rate = 1) {
      const [, vol, pan, send] = KIT[name], s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = kitBuffer(ctx, name); s.playbackRate.value = rate; g.gain.value = vel * vol; s.connect(g); s.start(t); route(ctx, out, g, pan, send);
    },
    // 顺着一串弦刮过去，notes 是 MIDI 音高，最后两根重一点（サラリン）
    sweep(ctx, out, t, notes, span, vel, pan = .12) {
      notes.forEach((m, k) => { const x = k / Math.max(1, notes.length - 1), last = k >= notes.length - 2; PLAY.pluck(ctx, out, t + span * (1 - Math.pow(1 - x, 1.35)), 'koto', m, last ? 1.2 : .3, vel * (last ? 1 : .55 + .2 * x), pan); });
    },
  };

  // ---------------- 排一小节 ----------------
  // 把第 bar 小节的所有音排到从 t0 开始的时间上，返回这一小节多长（秒）。out 是 { dry, wet }
  function compose(ctx, out, name, bar, t0, rnd = Math.random) {
    const S = SCORE[name], q = 60 / S.bpm, sec = sectionAt(S, bar), i = bar % S.len - sec.from, war = name === 'battle';
    const T = b => t0 + b * q + rnd() * .008, v = x => x * (.88 + rnd() * .2), at = k => sec[k] ? sec[k][i % sec[k].length] : [];
    const semi = m => S.scale.includes((m + 1) % 12);   // 上方半音也在音阶里
    // 弹拨
    for (const [part, kind, pan, calm, loud] of PLUCKS) for (const n of at(part)) {
      let t = T(n.at);
      const vel = v((war ? loud : part === 'shami' && sec.lead !== 'shami' ? calm * .5 : part === 'koto' && sec.lead === 'fue' ? calm * .72 : calm) * (n.at % 1 ? .84 : 1)), dur = n.d * q, m0 = n.m[0], has = c => n.orn.includes(c);
      if (n.run) { PLAY.sweep(ctx, out, t, scaleRun(S.scale, n.m[0], n.m[1]), Math.min(dur * .7, 1.05), vel * .8, pan); continue; }
      const o = has('~') ? (semi(n.m[n.m.length - 1]) && dur > .9 ? { bend: true } : { yuri: true }) : has("'") ? { slide: true } : {};
      if (has('^')) { PLAY.pluck(ctx, out, t, kind, m0 - 12, dur, vel * .62, pan); t += war ? .012 : .035; }
      else if (part === 'koto' && !war && n.d >= 1 && !n.orn && semi(m0) && rnd() < .22) {   // 倚音：上方半音快速带过
        const g = Math.max(t0, t - .07); PLAY.pluck(ctx, out, g, kind, m0 + 1, .05, vel * .45, pan); t = g + .07;   // 小节第一个音没法再提前，就把正音往后让一点
      }
      n.m.forEach((m, k) => PLAY.pluck(ctx, out, t + k * .014, kind, m, dur, vel * (n.m.length > 1 ? .8 : 1), pan, o));
      if (has('*')) for (let k = 0, b = .95, gap = .42; b < n.d - .1 && k < 12; k++, b += gap, gap = Math.max(.1, gap * .8)) PLAY.pluck(ctx, out, t + b * q, kind, m0, .1, vel * (.36 + .28 * Math.sin(Math.min(1, k / 9) * Math.PI)), pan);
    }
    // 吹奏
    for (const part of ['shaku', 'fue']) for (const n of at(part)) {
      const vel = v(n.at % 1 ? .8 : .92) * (war ? 1.35 : part === 'shaku' && n.m[0] > 76 ? .85 : 1);
      PLAY.wind(ctx, out, T(n.at), part, n.m[0], n.d * q, vel, { deep: n.orn.includes('~'), slide: n.orn.includes("'") });
    }
    for (const n of at('sho')) PLAY.sho(ctx, out, t0 + n.at * q, n.m, n.d * q, war ? .9 : 1);
    // 打击
    at('rin').forEach((x, n) => x && PLAY.rin(ctx, out, T(n / 4), x));
    at('nohkan').forEach((x, n) => x && PLAY.nohkan(ctx, out, T(n / 4), x));
    for (const k in KIT) at(k).forEach((x, n) => x && PLAY.hit(ctx, out, T(n / 4), k, v(x) * (war ? 1 : .72), .985 + rnd() * .03));
    return q * 4;
  }

  // ---------------- 播放 ----------------
  const api = { compose, inst: PLAY, room: reverb, score: SCORE };
  let ac = null, master = null, room = null, volume = 50, want = null, held = 0, now = null, soon = 0, spare = null;
  const bars = { title: 0, prep: 0, battle: 0 };   // 每段放到第几小节，下次接着放
  const audible = () => ac && volume > 0 && !SFX.muted;
  // 总音量。静音时直接关这里，混响的尾音也一起停
  const level = () => master && master.gain.setTargetAtTime(audible() ? volume / 100 * 1.4 : 0, ac.currentTime, .05);

  function start(name) {
    const S = SCORE[name], t = ac.currentTime + .06, dry = ac.createGain(), wet = ac.createGain();
    for (const g of [dry, wet]) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(S.vol || 1, t + .03); }
    dry.connect(master); wet.connect(room);
    now = { name, dry, wet, next: t };
    // 从一段的开头进：上次刚放了个头就重来，不然换到下一段
    const s = sectionAt(S, bars[name]), into = bars[name] % S.len - s.from;
    bars[name] += into > 2 ? s.bars - into : -into;
    now.todo = buffersOf(S, s).filter(x => !cached(ac, x));
    level(); fill();
  }
  function stop(fade) {
    if (!now) return;
    const { dry, wet } = now, t = ac.currentTime; now = null;
    for (const g of [dry, wet]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); }
    setTimeout(() => { dry.disconnect(); wet.disconnect(); }, fade * 1000 + 300);
  }
  // 提前半秒多把下一小节排好
  function fill() {
    if (!now || ac.state !== 'running') return;
    // 先把这一段要用的波形算好再开始，每次只算几毫秒，不让画面卡住
    if (now.todo.length) {
      const t = performance.now();
      while (now.todo.length && performance.now() - t < 6) make(ac, now.todo.shift());
      if (now.todo.length) { clearTimeout(soon); soon = setTimeout(fill, 16); return; }
      now.next = ac.currentTime + .06;
    }
    if (now.next < ac.currentTime) now.next = ac.currentTime + .05;   // 卡顿过久就从现在接着来，不把落下的音一次全放出来
    while (now.next < ac.currentTime + .7) now.next += compose(ac, now, now.name, bars[now.name]++, now.next);
    if (!spare) spare = Object.values(SCORE).flatMap(S => S.form.flatMap(n => buffersOf(S, S[n])));
    while (spare.length) if (!cached(ac, spare[0])) { make(ac, spare.shift()); break; } else spare.shift();   // 其余段落的波形，趁空一次算一个
  }

  api.attach = ctx => {
    ac = ctx; master = ac.createGain(); master.gain.value = 0;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6;
    room = reverb(ac); room.connect(master); master.connect(lim); lim.connect(ac.destination);
    setInterval(fill, 150);
    document.addEventListener('visibilitychange', () => { if (document.hidden) ac.suspend(); else ac.resume(); });   // 切到别的标签页就停下
  };
  api.scene = (name, dt = 0) => {
    if (name !== want) { want = name; held = 0; } else held += dt;
    if (!name || !audible()) { if (now) { stop(.3); level(); } return; }
    // 等新场景稳定一下再换，免得直接跳过战斗时音乐抽搐
    if (now ? now.name !== want && held > .4 : held > .12) { stop(SCORE[want].fade); start(want); }
  };
  api.setVolume = v => { volume = v; level(); };
  Object.defineProperty(api, 'playing', { get: () => now && now.name });
  return api;
})();
