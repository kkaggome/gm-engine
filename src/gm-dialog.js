/* ══════════ 统一弹窗（v0.68.0）══════════
   替代原生 alert/confirm/prompt。三个理由：
   ① 原生弹窗在手机上很丑、样式套不上、还会被某些浏览器拦；
   ② 原生 confirm 会**阻塞**整个页面（连面板动画都停）；
   ③ 自绘后能做"危险操作"的红色确认、多行说明、输入框校验。

   用法（都是 async，必须 await）：
     await gmDlgAlert('说明')                       → true
     await gmDlgConfirm('确定吗？')                  → true / false
     await gmDlgConfirm('确定吗？', { danger: 1 })    → 红色按钮
     await gmDlgPrompt('起个名字', '默认名')          → 字符串 / null
   实现要点：
     · 不开在面板里，而是挂 documentElement（面板有 overflow:auto，fixed 子元素在 iOS 会跑偏）；
     · 自带一套 CSS 变量（#gmplug-dlgroot），并跟随面板当前主题（data-theme）；
     · 手机上贴底弹出（bottom sheet），桌面居中；
     · z-index 走统阶梯：面板 2147483000 < 球 2147483001 < 遮罩 2147483400 < 弹窗 2147483401 < 提示 2147483600。
*/

const GM_Z = { panel: 2147483000, orb: 2147483001, dlgMask: 2147483400, dlg: 2147483401, toast: 2147483600 };

/* ★ v0.71.0：弹窗「回车 / ESC」的作用范围（用户 2026-11-23 由 review 指出）
   旧实现：keydown 挂在**整份 document 的捕获阶段**，只判断「弹窗自己有没有 TEXTAREA 输入框」。
   于是：你在聊天框里打字、按回车发消息 —— 捕获阶段先跑我们的监听 → 挂着的确认框被当场点掉。
   更坏的组合：一个「删除整个池子」的危险确认框 + 你正在聊天框打字 → 一次回车把池子删了。
   现在的规矩两条：
     ① **只有最上层那个弹窗**响应（堆叠时不会一次点掉两层）；
     ② 焦点在弹窗**外面**的可输入元素里（聊天框 / 输入框 / contenteditable）→ 一律不响应。 */
const GM_DLG_OPEN = [];
function gmDlgIsTop(box) {
  return GM_DLG_OPEN.length > 0 && GM_DLG_OPEN[GM_DLG_OPEN.length - 1] === box;
}
function gmDlgFocusOutside(d, box, tgt) {
  try {
    const t = tgt || (d && d.activeElement) || null;
    if (!t) { return false; }
    if (box && typeof box.contains === 'function' && box.contains(t)) { return false; }
    const tag = String(t.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { return true; }
    if (t.isContentEditable === true) { return true; }
    return false;
  } catch (e) { return false; }
}

function gmDlgDoc() {
  try {
    if (typeof document === 'undefined') { return null; }
    const d = (window.parent && window.parent.document) || document;
    return d || null;
  } catch (e) { return null; }
}

// 没 DOM / 非真实文档时退化成"确定"，避免把流程卡死
//   confirm → true（放行）；prompt → 默认值；alert → 若有原生 alert 就叫一声（测试靠它抓提示）
function gmDlgNoDom(kind, dflt, body) {
  console.warn('[GM引擎] 弹窗不可用（无 DOM），按默认处理：' + kind);
  try {
    if (body && typeof globalThis.alert === 'function') { globalThis.alert(String(body)); }
  } catch (e) {}
  return dflt;
}

// 弹窗是否真的可用（真实浏览器文档才算）
function gmDlgAvailable() {
  const d0 = gmDlgDoc();
  return !!d0 && typeof d0.readyState === 'string';
}

function gmDlgRoot() {
  const d = gmDlgDoc();
  if (!d) { return null; }
  let root = d.getElementById('gmplug-dlgroot');
  if (!root) {
    root = d.createElement('div');
    root.id = 'gmplug-dlgroot';
    // 让界面交接知道这是本轮脚本的浮层；否则启动后第一次 gmUiEnsurePanel 会把它当旧残留清掉。
    try { if (typeof gmUiStamp === 'function') gmUiStamp(root); } catch (e0) {}
    (d.documentElement || d.body).appendChild(root);
  }
  try { root.setAttribute('data-theme', (typeof gmUiThemeName === 'function') ? gmUiThemeName() : 'night'); } catch (e) {}
  return root;
}

/**
 * 通用弹窗。
 * @param {{title?:string, body?:string, input?:{value?:string, placeholder?:string, multiline?:boolean},
 *          ok?:string, cancel?:string|null, danger?:boolean, hint?:string}} opts
 * @returns {Promise<string|boolean|null>} 有 input → 返回字符串 / null；否则 true / false
 */
function gmDlg(opts) {
  const o = opts || {};
  const hasInput = !!o.input;
  // ★ 测试接缝：单元测试里没法替换模块内函数，用这个钩子决定"点确定还是取消"
  try {
    if (typeof globalThis.__gmDlgStub === 'function') {
      const r = globalThis.__gmDlgStub(o);
      return Promise.resolve(r === undefined ? (hasInput ? ((o.input && o.input.value) || '') : true) : r);
    }
  } catch (e) {}
  const d = gmDlgDoc();
  // ★ 只有"真实文档"才弹。判定用 readyState：真实浏览器一定有字符串值；
  //   测试里的 DOM 桩没有 → 走默认返回值，否则 Promise 永远等不到点击，
  //   Node 会因事件循环空掉而**静默退出（exit 0）**，看起来像测试通过。
  const realDoc = !!d && typeof d.readyState === 'string';
  if (!realDoc) {
    return Promise.resolve(hasInput ? ((o.input && o.input.value) || '') : gmDlgNoDom('confirm', true, o.body || o.title));
  }
  const root = gmDlgRoot();
  if (!root) { return Promise.resolve(null); }

  return new Promise(function (resolve) {
    let done = false;
    let watch = null;
    const finish = function (val) {
      if (done) { return; }
      done = true;
      try { if (watch) { clearInterval(watch); watch = null; } } catch (eW) {}
      try { const k = GM_DLG_OPEN.indexOf(box); if (k >= 0) { GM_DLG_OPEN.splice(k, 1); } } catch (e) {}
      // ★ v0.72.0：确认框的 box 是 mask 的子节点（一起移除），但仍显式摘一次置顶层，
      //   避免遮罩被别的弹窗复用/缓存时状态不清。
      try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(mask, box); } else if (typeof gmUiUnpopover === 'function') { gmUiUnpopover(mask); } } catch (eU) {}
      try { mask.remove(); } catch (e) {}
      try { d.removeEventListener('keydown', onKey, true); } catch (e) {}
      resolve(val);
    };

    const mask = d.createElement('div');
    mask.className = 'gmplug-dlg-mask';
    mask.style.zIndex = String(GM_Z.dlgMask);

    const box = d.createElement('div');
    box.className = 'gmplug-dlg' + (o.danger ? ' danger' : '');
    box.style.zIndex = String(GM_Z.dlg);
    box.setAttribute('role', 'dialog');

    let html = '';
    if (o.title) { html += '<div class="gmplug-dlg-t">' + gmDlgEsc(o.title) + '</div>'; }
    if (o.body) { html += '<div class="gmplug-dlg-b">' + gmDlgEsc(o.body) + '</div>'; }
    if (hasInput) {
      const v = o.input.value || '';
      const ph = o.input.placeholder || '';
      html += o.input.multiline
        ? '<textarea class="gmplug-dlg-i" rows="4" placeholder="' + gmDlgEsc(ph) + '">' + gmDlgEsc(v) + '</textarea>'
        : '<input class="gmplug-dlg-i" type="text" value="' + gmDlgEsc(v) + '" placeholder="' + gmDlgEsc(ph) + '">';
    }
    if (o.hint) { html += '<div class="gmplug-dlg-h">' + gmDlgEsc(o.hint) + '</div>'; }
    html += '<div class="gmplug-dlg-f">'
      + ((o.cancel === null) ? '' : '<button type="button" class="gmplug-dlg-c">' + gmDlgEsc(o.cancel || '取消') + '</button>')
      + '<button type="button" class="gmplug-dlg-o">' + gmDlgEsc(o.ok || '确定') + '</button>'
      + '</div>';
    box.innerHTML = html;
    mask.appendChild(box);
    root.appendChild(mask);
    // ★ v0.71.9：手机上一律贴边全宽 + 送进置顶层（不受祖先 transform 影响、盖在面板之上）
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(mask, box); } } catch (eP) {}
    try { GM_DLG_OPEN.push(box); } catch (e) {}
    // 弹窗被页面别处直接移出 DOM 时，不能让 await 永远悬空（否则旧书提醒的 Promise/去重会卡死）。
    // null = 没有经过用户作答；调用方据此不记“已提醒”。正常点按钮仍走 true / false / 字符串。
    try {
      watch = setInterval(function () {
        if (!done && !mask.isConnected) {
          console.warn('[GM引擎] 弹窗在未操作时被页面清理，已取消本次等待');
          finish(null);
        }
      }, 200);
    } catch (eWatch) {}

    const inp = box.querySelector('.gmplug-dlg-i');
    const btnOk = box.querySelector('.gmplug-dlg-o');
    const btnCancel = box.querySelector('.gmplug-dlg-c');
    const submit = function () {
      if (hasInput) { finish(String(inp ? inp.value : '').trim() || ''); }
      else { finish(true); }
    };
    if (btnOk) { btnOk.onclick = submit; }
    if (btnCancel) { btnCancel.onclick = function () { finish(hasInput ? null : false); }; }
    // 点遮罩 = 取消（危险操作不允许误关，必须点按钮）
    mask.onclick = function (e) {
      if (e.target !== mask) { return; }
      if (o.danger) { return; }
      finish(hasInput ? null : false);
    };
    const onKey = function (e) {
      if (!gmDlgIsTop(box)) { return; }                      // 只让最上层弹窗响应
      if (gmDlgFocusOutside(d, box, e && e.target)) { return; }  // 焦点在聊天框等外部输入框 → 不抢回车
      if (e.key === 'Escape') { finish(hasInput ? null : false); }
      else if (e.key === 'Enter' && !(inp && inp.tagName === 'TEXTAREA')) { submit(); }
    };
    try { d.addEventListener('keydown', onKey, true); } catch (e) {}
    try {
      setTimeout(function () {
        if (inp) { inp.focus(); if (inp.select) { inp.select(); } }
        else if (btnOk) { btnOk.focus(); }
      }, 30);
    } catch (e) {}
  });
}

function gmDlgEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 三个便捷入口（全部 async）
function gmDlgAlert(body, title) {
  return gmDlg({ title: title || '提示', body: body, ok: '知道了', cancel: null });
}
function gmDlgConfirm(body, opts) {
  const o = opts || {};
  return gmDlg({ title: o.title || '确认', body: body, ok: o.ok || '确定', cancel: o.cancel || '取消', danger: o.danger === true });
}
function gmDlgPrompt(title, def, opts) {
  const o = opts || {};
  return gmDlg({ title: title, input: { value: def || '', placeholder: o.placeholder || '', multiline: o.multiline === true }, ok: o.ok || '确定', cancel: o.cancel || '取消' });
}
