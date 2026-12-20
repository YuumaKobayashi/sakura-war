"""
把字体裁剪成只包含游戏里用到的字，生成 prototype/fonts/*.woff2 和 prototype/css/fonts.css。
改了游戏文案后重新跑一次即可。

用法：python tools/build_fonts.py <NotoSerifSC[wght].ttf> <Cinzel[wght].ttf>
字体来源（OFL 开源授权）：
  https://github.com/google/fonts/tree/main/ofl/notoserifsc
  https://github.com/google/fonts/tree/main/ofl/cinzel
需要：pip install fonttools brotli
"""
import sys, pathlib, io
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'prototype'
OUT = ROOT / 'fonts'

def used_chars():
    chars = set(chr(c) for c in range(0x20, 0x7f))
    chars |= set('，。、：；！？“”‘’（）《》【】—…·★♛›→←↑↓×÷⌊⌋−＋％　')
    for p in list(ROOT.rglob('*.js')) + list(ROOT.rglob('*.html')) + list(ROOT.rglob('*.css')):
        chars |= set(p.read_text(encoding='utf-8'))
    return ''.join(sorted(c for c in chars if c >= ' '))

def build(src, wght, out, text):
    f = TTFont(src)
    if 'fvar' in f:
        f = instancer.instantiateVariableFont(f, {'wght': wght})
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(f)
    f.flavor = 'woff2'
    f.save(out)
    print(out.name, round(out.stat().st_size / 1024), 'KB')

def main():
    noto, cinzel = sys.argv[1], sys.argv[2]
    OUT.mkdir(exist_ok=True)
    text = used_chars()
    print('字符数', len(text))
    build(noto, 600, OUT / 'serif98-600.woff2', text)
    build(noto, 900, OUT / 'serif98-900.woff2', text)
    build(cinzel, 700, OUT / 'cinzel98-700.woff2', ''.join(chr(c) for c in range(0x20, 0x7f)) + '×·')
    (ROOT / 'css' / 'fonts.css').write_text('''/* 由 tools/build_fonts.py 生成：只含游戏里用到的字。字体为 OFL 开源授权，见 fonts/ 下的 OFL 文件 */
@font-face { font-family: "Noto Serif SC 98"; src: url(../fonts/serif98-600.woff2) format("woff2"); font-weight: 400 700; font-display: swap; }
@font-face { font-family: "Noto Serif SC 98"; src: url(../fonts/serif98-900.woff2) format("woff2"); font-weight: 800 900; font-display: swap; }
@font-face { font-family: "Cinzel 98"; src: url(../fonts/cinzel98-700.woff2) format("woff2"); font-weight: 100 900; font-display: swap; }
''', encoding='utf-8')

if __name__ == '__main__':
    main()
