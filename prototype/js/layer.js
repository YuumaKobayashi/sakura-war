'use strict';
/* =========================================================
 * layer.js —— 整页面板的层级管理
 * 弹窗、暂停菜单、设置、规则、图鉴、档案、确认框全都从这里开，规矩只有一套：
 *   1. 后开的在上面，同一时间只显示最上面一层；关掉它，下面那层原样露出来
 *   2. 有任何一层开着，对局就停住（见 isPaused）
 *   3. Esc 只作用于最上面一层，游戏快捷键在面板打开期间不生效
 * ========================================================= */

const LAYER = (() => {
  const stack = [];      // 从下到上
  let pressed = null;    // 鼠标是在哪里按下的：在输入框里选字、拖到外面才松手，不能算点了空白处
  const top = () => stack[stack.length - 1] || null;

  function sync() {
    stack.forEach((L, i) => {
      const under = i < stack.length - 1;
      L.el.classList.toggle('under', under); L.el.inert = under; L.el.style.zIndex = 60 + i;
    });
    for (const id of ['app', 'title']) { const el = document.getElementById(id); if (el) el.inert = stack.length > 0; }   // Tab 键不会跑到面板后面去
    document.body.classList.toggle('has-layer', stack.length > 0);
  }

  /* 打开一层。同一个 id 已经开着时返回 null。
   *   onEsc    按 Esc 时做什么。不传就是关掉这一层，点空白处也能关；传了表示这层必须做个选择，点空白处没有反应
   *   onKey    这一层自己的按键
   *   refresh  声音开关变化后要重画的内容
   *   before / onClose  移除之前 / 之后 */
  function open(id, inner, o = {}) {
    if (stack.some(L => L.id === id)) return null;
    hideTip(); cancelDrag();
    const el = document.createElement('div'), back = document.activeElement;
    el.id = id; el.className = 'layer'; el.tabIndex = -1; el.innerHTML = inner;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el); hydrateIcons(el);
    const L = { id, el, onKey: o.onKey, refresh: o.refresh, close };
    function close() {
      const i = stack.indexOf(L);
      if (i < 0) return;
      if (o.before) o.before();
      stack.splice(i, 1); el.remove(); hideTip(); sync();
      if (back && back.isConnected && (top() || TITLE.on)) back.focus({ preventScroll: true });   // 焦点还给刚才按的那个按钮
      if (o.onClose) o.onClose();
    }
    L.dismiss = o.onEsc || close;
    el.addEventListener('mousedown', e => { pressed = e.target; });
    el.addEventListener('click', e => { if (o.onEsc === undefined && e.target === el && pressed === el) close(); });
    el.querySelectorAll('.btn-close').forEach(b => { b.onclick = () => L.dismiss(); });
    stack.push(L); sync();
    el.focus({ preventScroll: true });
    return L;
  }

  window.addEventListener('keydown', e => {
    const L = top();
    if (!L) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (!e.repeat) L.dismiss(); return; }
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.key.toLowerCase() === 'm' && !e.repeat && !e.ctrlKey && !e.metaKey) { toggleSound(); if (L.refresh) L.refresh(); return; }
    if (L.onKey) L.onKey(e);
  }, true);

  return {
    open, top,
    find: id => stack.find(L => L.id === id) || null,
    closeAll() { for (const L of stack.slice().reverse()) L.close(); },
  };
})();

// 对局有没有停住：玩家按了暂停，或者有面板开着
const isPaused = () => ui.paused || !!LAYER.top();
const isLive = () => !!game && !['setup', 'over'].includes(game.phase);
function setPaused(on) {
  on = !!on && isLive() && !TITLE.on;
  if (on === ui.paused) return;
  ui.paused = on;
  document.body.classList.toggle('paused', on);
  updateHud();
}

// 面板标题栏：标题 + 一句说明 + 右上角的 ✕
const layerHead = (title, sub = '', skip = '') => `<div class="rb-head"><h2>${title}</h2><p>${sub}</p>${skip ? `<button class="rb-skip btn-close">${skip}</button>` : CLOSE_BTN}</div>`;
const CLOSE_BTN = '<button class="icon-btn btn-close" title="关闭（Esc）" aria-label="关闭"><span data-icon="close"></span></button>';

// 标准弹窗：标题和底部按钮固定，中间太长时自己滚动
function openModal({ title, sub = '', extra = '', body, foot = '', cls = '', onEsc }) {
  closeModal();
  const head = title ? `<div class="modal-head"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}${extra}${onEsc === undefined ? CLOSE_BTN : ''}</div>` : '';
  return LAYER.open('modal', `<div id="modal-box" class="${cls}">${head}<div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`, { onEsc });
}
function closeModal() { const L = LAYER.find('modal'); if (L) L.close(); }

// 确认框：做不能反悔的事之前问一句
function confirmBox({ title, text, ok, cancel = '取消', onOk }) {
  const L = LAYER.open('confirm', `<div class="rb-box"><h2>${title}</h2><p>${text}</p>
    <div class="cf-foot"><button class="btn-ghost" id="cf-no">${cancel}</button><button class="btn-primary" id="cf-ok"><em>${ok}</em></button></div></div>`);
  if (!L) return;
  L.el.querySelector('#cf-no').onclick = L.close;
  L.el.querySelector('#cf-ok').onclick = () => { L.close(); onOk(); };
}
