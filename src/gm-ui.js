// GM 调度引擎 · 面板（魔杖菜单入口）
// 外观与骨架沿用 V2.50 的「事件调度台」：标题栏 / 状态行 / 标签页 / 卡片。
// CSS 由构建时从 V2.50 原样注入（GM_PANEL_CSS，前缀已换成 gmplug-）。

/* ══════════ v0.69.9 脚本重载后的「僵尸 UI」修复 ══════════
   用户报障：在酒馆里改一次 / 开关一次脚本之后，魔杖菜单、悬浮球、面板点击全部指向
   **已经销毁的旧脚本**（点了没反应，或报错），必须按 F5 刷新整个网页才好。

   根因（三条都是「节点已存在就直接 return」）：
   · 面板/菜单项/悬浮球挂在**父页面**上，重跑脚本时它们还在；
   · 这些节点上的监听器属于**旧脚本那份 iframe**（酒馆助手已经销毁那个 iframe）；
   · 于是新脚本看到节点存在就跳过重建 → 点击仍然进入旧作用域 → 函数早就没了。

   两条互补的修法：
   ① **常驻监听器换绑**（文档级委派、面板级拖拽）：把监听器引用存在 **document / panel 自己身上**，
      新脚本先把旧那条 `removeEventListener` 掉，再挂自己的。
      为什么不用「转发到父窗口」：**实测过，旧脚本 iframe 被销毁后它里面的 `window.parent` 已不可用**
      → 转发会退回旧作用域，等于没修（本批第一版就是这么错的，靠模拟重载实测抓出来）。
   ② **自包含的小部件**（菜单项、悬浮球、各种弹窗）认运行标记：
      不是本轮标记的就删掉重建 —— 它们便宜，重建最干净。 */
const GM_RUN = String(Date.now()) + '_' + Math.random().toString(36).slice(2, 8);
const GM_RUN_ATTR = 'data-gm-run';

function gmUiParentWin() {
  try {
    if (typeof window === 'undefined' || !window) { return null; }
    return (window.parent && window.parent !== window) ? window.parent : null;
  } catch (e) { return null; }
}
/* 记下本轮脚本挂到主页面的函数，脚本停用/卸载时按「值仍是自己的」逐个收回。
   只记最近一轮；新脚本挂上去时会把这张表换成自己的那轮。 */
function gmUiTrackExposed(win, name, fn) {
  try {
    if (!win) return;
    let reg = win.__gmExposedOwned;
    if (!reg || reg.run !== GM_RUN) { reg = win.__gmExposedOwned = { run: GM_RUN, fns: Object.create(null) }; }
    reg.fns[name] = fn;
  } catch (e) {}
}
// 把函数挂到本窗口 + 父窗口（父窗口那份是给"旧监听器转发"用的）
function gmUiExposeToParent(name, fn) {
  try { globalThis[name] = fn; } catch (e) {}
  try { const P = gmUiParentWin(); if (P) { P[name] = fn; gmUiTrackExposed(P, name, fn); } } catch (e) {}
}
// 取「当前最新的」函数：优先父窗口（可能已被新脚本覆盖），其次本地兜底
function gmUiLatest(name, local) {
  try {
    const P = gmUiParentWin();
    if (P && typeof P[name] === 'function') { return P[name]; }
  } catch (e) {}
  return local;
}
// 这个节点是不是「我这轮脚本」建的
function gmUiIsMine(el) {
  try { return !!(el && el.getAttribute && el.getAttribute(GM_RUN_ATTR) === GM_RUN); } catch (e) { return false; }
}
function gmUiStamp(el) {
  try { if (el && el.setAttribute) { el.setAttribute(GM_RUN_ATTR, GM_RUN); } } catch (e) {}
}
function gmUiKill(el) {
  try {
    if (!el) { return; }
    if (el.remove) { el.remove(); }
    else if (el.parentNode) { el.parentNode.removeChild(el); }
  } catch (e) {}
}

/* 第一次碰主页面时跑一次：清掉旧脚本留下的浮层（它们的按钮监听全在已销毁的 iframe 里）。
   只清"不是我这轮建的"，所以同一轮里重复调用无副作用。 */
let __gmHandshook = false;
function gmUiHandshake(doc) {
  try {
    if (!doc || __gmHandshook) { return; }
    __gmHandshook = true;
    // ① 各种弹窗：旧脚本建的、且还开着的，直接清掉（避免"弹窗还在，但按钮全哑"）
    ['gmplug-evform', 'gmplug-pooledit', 'gmplug-randsuper', 'gmplug-omake',
      'gmplug-evimport', 'gmplug-dlgroot', 'gmplug-tplprev',
      // v0.70.8：两个"预览"弹窗也纳入交接清理（旧脚本留下的按钮监听已失效）
      'gmplug-tplprev-mask', 'gmplug-aiprev', 'gmplug-aiprev-mask',
      // v0.71.5：协议预览（原来是挂在 body 上、没遮罩的自由浮层）
      'gmplug-proto-preview', 'gmplug-proto-preview-mask',
      // v0.71.7：导出范围选择弹窗
      'gmplug-expask', 'gmplug-expask-mask'].forEach(function (id) {
      const el = doc.getElementById(id);
      if (el && !gmUiIsMine(el)) { gmUiKill(el); }
    });
    // ② 拖拽浮标（挂在 documentElement 上的临时节点，异常退出可能残留）
    try {
      const ghosts = doc.querySelectorAll('.gmplug-dragghost');
      for (let i = 0; i < ghosts.length; i++) { gmUiKill(ghosts[i]); }
    } catch (e2) {}
    // ③ 把「最新函数」的位置先占上，旧监听器转发过来就能接住
    try { if (typeof gmUiDispatch === 'function') { gmUiExposeToParent('__gmDispatch', gmUiDispatch); } } catch (e3) {}
    try { if (typeof gmUiPoolDragDown === 'function') { gmUiExposeToParent('__gmPoolDown', gmUiPoolDragDown); } } catch (e4) {}
    // ④ 面板本身：旧脚本建的 → **先收起来**。
    //   为什么：监听器是在「重新渲染」时换绑的；如果面板原本就开着，用户第一次点菜单
    //   只会把它关掉（不渲染、不换绑），那一瞬间面板还能看见但按钮仍是旧脚本的。
    //   收起来之后，下一次点开必然是「关闭 → 打开」→ 一定重新渲染 + 换绑。
    try {
      const p0 = doc.getElementById('gmplug-panel');
      const hadOldStamp = !!(p0 && p0.getAttribute && p0.getAttribute(GM_RUN_ATTR));
      if (p0 && hadOldStamp && !gmUiIsMine(p0)) {
        try { p0.style.setProperty('display', 'none', 'important'); } catch (e5) {}
        console.log('[GM引擎] 旧脚本留下的面板已收起 → 下次点开会用新脚本重新渲染');
      }
    } catch (e7) {}
    console.log('[GM引擎] UI 交接完成（run=' + GM_RUN + '）｜旧脚本残留浮层已清理');
  } catch (e) { console.warn('[GM引擎] UI 交接失败：', e); }
}

function gmUiEnsurePanel() {
  // ★ 关键：脚本跑在隐藏 iframe 里，UI 必须挂到【父窗口（主页面）的 document】，
  //   否则面板会出现在看不见的 iframe 里。
  // ★ 挂 documentElement 而不是 body：主题里的 transform/filter 会让 body 成为
  //   fixed 元素的包含块，把面板推到屏幕外（本项目踩过）。
  let doc = null;
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent.document) {
      doc = window.parent.document;
    } else if (typeof document !== 'undefined') {
      doc = document;
    }
  } catch (e) {}
  if (!doc) return null;
  const d = doc;
  let panel = d.getElementById('gmplug-panel');
  if (!panel) {
    panel = d.createElement('div');
    panel.id = 'gmplug-panel';
    panel.style.display = 'none';
    (d.documentElement || d.body).appendChild(panel);
  }
  try { gmUiHandshake(d); } catch (e) {}
  try { gmUiBindViewportFit(d); } catch (e) {}
  try { gmUiWinBindLegacyHd(panel); } catch (eHd) {}
  gmUiStamp(panel);
  return { doc: d, panel };
}

/* ── 主题配色（v0.69.1：3 套高定深色 + 3 套温润浅色）──
   配色定义在构建时追加到 CSS 末尾（`[data-theme="xxx"]` 覆盖 --fg/--bg/--acc 变量）。 */
/* ★ v0.97.1（用户 2026-12-08）：设置页的「主题颜色」由下拉改按钮组。
   第 3 项 = 按钮上的短名（下拉里仍用完整名），第 4 项 = 色点颜色（取 build.mjs 里各主题的 --acc）。 */
const GM_THEME_DEF = [
  ['night', '曜石香槟（深色·默认）', '曜石', '#dfc082'],
  ['ocean', '深海墨银（深色）', '深海', '#7ab4eb'],
  ['mono', '钛灰冷银（深色）', '钛灰', '#c8d0dc'],
  ['ivory', '羊皮暖白（浅色）', '羊皮', '#8c5e32'],
  ['rice', '宣纸米灰（浅色）', '宣纸', '#3f635c'],
  ['mist', '极简雾白（浅色）', '雾白', '#3c5775'],
];

function gmUiThemeName() {
  try {
    const g = gmGlobRead() || {};
    const v = String(g['gm_ui_theme'] || '').trim();
    if (GM_THEME_DEF.some(function (t) { return t[0] === v; })) { return v; }
  } catch (e) {}
  return 'night';
}

function gmUiApplyTheme() {
  try {
    const r = gmUiEnsurePanel();
    if (!r || !r.panel) { return; }
    const th = gmUiThemeName();
    r.panel.setAttribute('data-theme', th);
    const d = r.doc;
    if (d) {
      /* ★ v0.97.13：固定 id 列表留着（兼容旧元素），另加一条前缀兜底 ——
         凡是挂在 documentElement / body 下、id 以 gmplug- 开头的浮层都跟主题。
         病根：日历导入/导出/复制三个弹窗创建时设了 data-theme，但这里没登记 →
         拿不到 --bg2/--txt，背景透明、字色变页面默认。以后新增弹窗自动覆盖。 */
      ['gmplug-orb', 'gmplug-turnbadge', 'gmplug-evform', 'gmplug-pooledit', 'gmplug-randsuper', 'gmplug-omake', 'gmplug-evimport',
        'gmplug-dlgroot', 'gmplug-tplprev', 'gmplug-tplprev-mask', 'gmplug-aiprev', 'gmplug-aiprev-mask',
        'gmplug-proto-preview', 'gmplug-proto-preview-mask', 'gmplug-expask'].forEach(function (id) {
        try {
          const el = d.getElementById(id);
          if (el && el.setAttribute) { el.setAttribute('data-theme', th); }
        } catch (e2) {}
      });
      try {
        Array.prototype.forEach.call(d.querySelectorAll('[id^="gmplug-"]'), function (el) {
          try {
            if (!el || !el.setAttribute) { return; }
            const par = el.parentElement;
            if (par && (par === d.documentElement || par === d.body)) { el.setAttribute('data-theme', th); }
          } catch (e3) {}
        });
      } catch (e4) {}
    }
  } catch (e) {}
}

// ── v0.69.0：卡片右上角轻巧的「?」说明开关（点一下才展开长说明，主界面保持清爽）──
function gmUiTipOpen(k) {
  try {
    const m = globalThis.__gmTipOpen || {};
    return m[k] === true;
  } catch (e) { return false; }
}
function gmUiTipBtnHtml(k) {
  const on = gmUiTipOpen(k);
  return '<button type="button" class="gm-qbtn' + (on ? ' on' : '') + '" data-tip="' + k
    + '" title="查看/收起本块说明" data-gm-click="gmUiToggleTip" data-gm-a0="@this">?</button>';
}
function gmUiTipBoxHtml(k, innerHtml) {
  const on = gmUiTipOpen(k);
  return '<div class="gm-qbox' + (on ? ' on' : '') + '" data-tipbox="' + k + '">' + innerHtml + '</div>';
}
function gmUiToggleTip(btn) {
  try {
    if (!btn) { return; }
    const k = btn.getAttribute('data-tip');
    if (!k) { return; }
    const r = gmUiEnsurePanel();
    const d = r && r.doc;
    const box = d && d.querySelector ? d.querySelector('.gm-qbox[data-tipbox="' + k + '"]') : null;
    const next = !gmUiTipOpen(k);
    globalThis.__gmTipOpen = globalThis.__gmTipOpen || {};
    globalThis.__gmTipOpen[k] = next;
    btn.className = 'gm-qbtn' + (next ? ' on' : '');
    if (box) { box.className = 'gm-qbox' + (next ? ' on' : ''); }
  } catch (e) {}
}
try { globalThis.gmUiToggleTip = gmUiToggleTip; } catch (e) {}
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmUiToggleTip', gmUiToggleTip); } } catch (e) {}

async function gmUiSetTheme(name) {
  try {
    const v = GM_THEME_DEF.some(function (t) { return t[0] === name; }) ? name : 'night';
    await gmGlobWrite({ 'gm_ui_theme': v });
    gmUiApplyTheme();
    gmUiSyncBasicPickBtns();
    gmUiStatus('主题已切换');
  } catch (e) { console.warn('[GM引擎] 切换主题失败：', e); }
}

function gmUiInjectCss(doc) {
  try {
    let st = doc.getElementById('gmplug-css');
    if (!st) {
      st = doc.createElement('style');
      st.id = 'gmplug-css';
      (doc.head || doc.documentElement).appendChild(st);
    }
    const css = (typeof GM_PANEL_CSS !== 'undefined') ? GM_PANEL_CSS : '';
    if (st.textContent !== css) st.textContent = css;
    gmUiStamp(st);
  } catch (e) {}
}

// 状态行（面板顶部那一条）
/* ★ v1.0.3：按反馈改回 Gemini 口径的轻量粗估（纯本地、零请求）。
     · 中文字符（CJK 汉字）≈ 0.75 token/字
     · 英文、数字、标点、符号与空白 ≈ 0.3 token/字符
   旧口径「非 ASCII ×1.4 + ASCII/3.5」给中文的体量偏吓人，本版不再使用。
   这是界面量级参考，不是账单或模型实测；Claude 通常比该估算更大，界面会单独提示。 */
function gmTokenEstimate(text) {
  try {
    const s = String(text == null ? '' : text);
    if (!s) { return 0; }
    const cjk = (s.match(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g) || []).length;
    const rest = Math.max(0, s.length - cjk);
    return Math.ceil(cjk * 0.75 + rest * 0.3);
  } catch (e) { return 0; }
}
/* 千分位：1840 → 1,840 */
function gmTokenFmt(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
/* 一行「约 ≈N tokens（A ≈x ｜ B ≈y）」小字。
   parts = [{ label:'调度台', text:'…' }, { label:'协议块', text:'', note:'（已关闭，不注入）' }]
   样式全内联：预览弹窗是挂在 documentElement 上的独立浮层，不继承 #gmplug-panel 的 CSS。 */
function gmTokenLineHtml(parts) {
  try {
    const arr = Array.isArray(parts) ? parts.filter(Boolean) : [];
    if (!arr.length) { return ''; }
    let total = 0;
    const rows = [];
    for (const p of arr) {
      const t = String(p.text == null ? '' : p.text);
      if (!t) {
        if (p.note) { rows.push(String(p.label) + ' ' + String(p.note)); }
        continue;
      }
      const n = gmTokenEstimate(t);
      total += n;
      rows.push(String(p.label) + ' ≈' + gmTokenFmt(n));
    }
    if (!total && !rows.length) { return ''; }
    return '<div style="margin:0 0 9px;padding:6px 9px;border-radius:7px;'
      /* ★ v0.80.0（review 指出、已核实）：底色/描边改用**中性灰**。
         原来写死 rgba(255,255,255,.05) —— 在白底上就是"白上白"，浅色主题（羊皮暖白 / 宣纸米灰 / 极简雾白）
         下整行几乎看不见。中性灰在深浅两种主题下都有对比，而且不依赖 --dim（弹窗在 documentElement 外，
         取不到面板那套 CSS 变量）。 */
      + 'background:rgba(127,127,127,.12);border:1px solid rgba(127,127,127,.28);'
      + 'font-size:11.5px;line-height:1.6;color:var(--dim,#948e82)"'
      + ' title="按 Gemini 口径本地粗估，不发请求。中文×0.75、其余×0.3；Claude 实际通常会比这个估算更大。">'
      + '预计注入约 <b style="color:var(--accTxt,#f0d8a4);font-size:13px">' + gmTokenFmt(total) + '</b> tokens'
      + (rows.length ? '　<span style="opacity:.85">（' + rows.join(' ｜ ') + '）</span>' : '')
      + '<div style="margin-top:2px;font-size:10.5px;opacity:.8">按 Gemini 口径粗估（中文×0.75＋英文/符号×0.3）；Claude 实际通常会比估算更大。</div>'
      + '</div>';
  } catch (e) { return ''; }
}

function gmUiStatus(text) {
  if(typeof gmRSession!=='undefined')gmRSession?.status(text);
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const el = r.doc.getElementById('gmplug-status');
    if (el) el.textContent = String(text || '就绪');
    /* ★ v0.79.6（review 指出、已核实）：记下「最近一次人工提示」的时间。
       面板第一页重画时的收尾动作会无条件写「抽签概率 N%」，
       于是所有「先提示、再重画」的操作（抽签失败原因、注入成功、
       切换取向时"另有 N 个池不在你的事件库里、已跳过"）都在同一同步帧被洗掉。
       render 侧据此避让 1.2 秒；这里只负责记时间戳，不改变任何提示的显示。 */
    try { globalThis.__gmStatusAt = Date.now(); } catch (eT) {}
  } catch (e) {}
}

// 渲染面板骨架
function gmUiRender(state, lastPick) {
  const r = gmUiEnsurePanel();
  if (!r) return;
  const d = r.doc;
  gmUiInjectCss(d);
  try { gmUiBindDelegation(r.panel); } catch (e) {}
  try { gmUiPoolDragBind(r.panel); } catch (e) {}
  globalThis.__gmUiState = state || {};
  globalThis.__gmUiLastPick = lastPick || null;
  const ver = (typeof GM_ENGINE_VERSION !== 'undefined') ? GM_ENGINE_VERSION : '?';
  r.panel.innerHTML = `
    <div class="hd"><span><span class="dot"></span>共梦 · 事件调度台 <button type="button" class="ghost" style="font:inherit;color:var(--acc);padding:3px 5px;text-decoration:underline;text-underline-offset:3px" title="更新日志" aria-label="查看 v${ver} 更新日志" data-gm-click="gmUiHistory">v${ver}</button></span><span class="x" id="gmplug-close" title="关闭面板">&#x2715;&#xFE0E;</span></div>
    <div class="status" id="gmplug-status">就绪</div>
    <div class="bd"><div class="gmplug-page" id="gmplug-page"></div></div>
    <div class="gmplug-tabs">
      <!-- ★ v0.94.0（用户 2026-12-04）：只改**显示顺序**，内部页码仍是 1跑团/2AI/3内容/4设置。
           这样所有 gmUiShowTab(n) 跳转、子页面返回、测试都不用重编号。 -->
      <button type="button" data-page="1" class="on"><span class="gm-tabico"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><polygon points="12 2 20.66 7 20.66 17 12 22 3.34 17 3.34 7 12 2" /><line x1="12" y1="2" x2="12" y2="6.5" /><line x1="20.66" y1="17" x2="16.8" y2="14.8" /><line x1="3.34" y1="17" x2="7.2" y2="14.8" /></svg></span> 跑团</button>
      <button type="button" data-page="3">▤ 内容</button>
      <button type="button" data-page="2">&#x2726;&#xFE0E; AI写</button>
      <button type="button" data-page="4">&#x2699;&#xFE0E; 设置</button>
    </div>
    <div class="gmtop" id="gmplug-top" title="回到顶部">↑</div>
  `;
  try { const cb = d.getElementById('gmplug-close'); if (cb) cb.onclick = () => gmUiClose(); } catch (e) {}
  try { const tb = d.getElementById('gmplug-top'); if (tb) tb.onclick = () => gmUiScrollTop(); } catch (e) {}
  try { gmUiApplyNavPos(); } catch (e) {}
  try {
    const tabs = r.panel.querySelectorAll('.gmplug-tabs button');
    for (const b of tabs) { b.onclick = () => gmUiShowTab(parseInt(b.getAttribute('data-page'), 10) || 1); }
  } catch (e) {}
  gmUiShowTab(globalThis.__gmUiTab || 1);
}

// ④ 回顶：把面板正文区滚回顶部（长面板找东西用）
function gmUiScrollTop() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const bd = r.doc.querySelector('#gmplug-panel .bd');
    if (bd) bd.scrollTop = 0;
    const pn = r.doc.getElementById('gmplug-panel');
    if (pn) pn.scrollTop = 0;
  } catch (e) {}
}

// （v0.59.1 撤掉顶部快捷区：抽签回到第一页顶部，AI 自动写改成「AI写」页设置开关）

// 切页：1=抽签 2=AI写 3=事件库
function gmUiShowTab(n) {
  // v0.67.1：容错。事件委派传进来可能是字符串 "4"（data-gm-a0），
  // 原来直接 n === 4 比较 → 静默什么都不渲染。
  n = parseInt(n, 10);
  if (!(n >= 1 && n <= 4)) { n = 1; }
  /* ★ v0.75.2：离开日历页 → 关掉「返回设置」标记（日历页只在从设置点进去时才需要它） */
  globalThis.__gmCalBack = false;
  globalThis.__gmDarkBack = false;
  const r = gmUiEnsurePanel();
  if (!r) return;
  const d = r.doc;
  const page = d.getElementById('gmplug-page');
  if (!page) return;
  globalThis.__gmUiTab = n;
  try { gmUiApplyPageWidth(n); } catch (e) {}
  try {
    const tabs = r.panel.querySelectorAll('.gmplug-tabs button');
    for (const b of tabs) {
      const same = (parseInt(b.getAttribute('data-page'), 10) === n);
      b.className = same ? 'on' : '';
    }
  } catch (e) {}
  if (n === 1) {
    try { gmP1Render(globalThis.__gmUiState || {}, globalThis.__gmUiLastPick || null); }
    catch (e) { console.warn('[GM引擎] 第1页渲染失败：', e); }
    return;
  }
  if (n === 2) {
    try { gmAiRenderPage(); }
    catch (e) {
      console.warn('[GM引擎] 「AI写」页（AI 写事件）渲染失败：', e);
      page.innerHTML = '<div class="card"><div class="ct">AI 写事件</div><div class="note" style="color:var(--dim)">这一块没渲染出来。先刷新页面；还不行去第一页「自检」看哪项是 <b>&#x2715;</b>；需要的话把控制台报错发我。</div></div>';
    }
    return;
  }
  // v0.59.0：6 页收拢成 4 页
  //   1 跑团  2 AI写事件  3 内容（事件库+标签+节日）  4 设置（文案/协议/杂项）
  if (n === 4) {
    try { gmUiRenderSettingsPage(); } catch (e) { console.warn('[GM引擎] 设置页渲染失败：', e); }
    return;
  }

  if (n === 3) {
    try { gmUiRenderContentPage(); } catch (e) { console.warn('[GM引擎] 内容页渲染失败：', e); }
    return;
  }

}

// 内联 onclick 在【父窗口】执行 → 日历页的「← 返回设置」要用它，必须挂过去
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmUiShowTab', gmUiShowTab); } } catch (e) {}

/* ★ v0.71.4：子模块保存后统一从这里重绘。
   为什么不能直接调 gmTagRenderPage() / gmTplRenderPage()：
   内容页和设置页都是「把各块的 HTML 抓下来再拼」的（gmUiRenderContentPage / gmUiRenderSettingsPage），
   而那两个函数会**写整个 #gmplug-page** → 直接调就把同页其它块全抹掉。
   （review 报的「增删改标签后事件库/种子库/危险操作凭空消失」「改文案后只剩主模型侧文案」就是它。） */
function gmUiRefreshCurrentPage() {
  try {
    if(typeof gmRSession!=='undefined'&&gmRSession){gmRSession.refreshRound?.();return true;}
    const r = gmUiEnsurePanel();
    const page = r && r.doc ? r.doc.getElementById('gmplug-page') : null;
    if (page) { gmUiShowTab(Number(globalThis.__gmUiTab) || 1); return true; }
  } catch (e) { console.warn('[GM引擎] 重绘当前页失败：', e); }
  return false;
}
/* 两个子模块刷新入口：
   · 只有在**拼装页**（内容页 3 / 设置页 4）才整页重绘 —— 这两页是"抓各块 HTML 再拼"的，
     子模块自己的渲染会写整页、把同页其它块抹掉（review 报的 bug）。
   · 其它页签（或没打开面板 / 单元测试桩）→ 退回子模块原来的渲染，保持旧行为。 */
function gmTagRefresh() {
  if ((Number(globalThis.__gmUiTab) || 0) === 3 && gmUiRefreshCurrentPage()) { return true; }
  try { if (typeof gmTagRenderPage === 'function') { gmTagRenderPage(); return true; } } catch (e) {}
  return false;
}
function gmTplRefresh() {
  if ((Number(globalThis.__gmUiTab) || 0) === 4 && gmUiRefreshCurrentPage()) { return true; }
  try { if (typeof gmTplRenderPage === 'function') { gmTplRenderPage(); return true; } } catch (e) {}
  return false;
}

// 内容页（v0.59.0）：把「事件库 / 标签 / 节日」三块串成一页
//   做法：各渲染函数都是直接写 #gmplug-page，所以借用它当画布——写一次、抓下来、再拼。
//   （这些块用的都是内联 onclick，不会因为重复渲染丢绑定。）
function gmUiRenderContentPage() {
  const r = gmUiEnsurePanel();
  if (!r) return;
  const d = r.doc;
  const page = d.getElementById('gmplug-page');
  if (!page) return;
  const grab = function (fn, tag) {
    page.innerHTML = '';
    try { fn(); } catch (e) { console.warn('[GM引擎] 内容页·' + tag + ' 渲染失败：', e); }
    return page.innerHTML;
  };
  const h1 = (function () {
    const gl = (typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {};
    page.innerHTML = '<div class="card">'
      + '<div class="ct">事件库<span class="note">点击池子展开</span>' + gmUiTipBtnHtml('evdb_tip') + '</div>'
      + gmUiTipBoxHtml('evdb_tip', '手写的事件已经并入下面的「灵感池」：在第一页「下一轮注入」框里写好一条，点「把框内这条存进「灵感池」」，'
        + '它就会变成一条真实事件 —— 可以在这里编辑正文 / 加标签 / 改尾部 / 挪到别的池子。')
      + '<div id="gmplug-evdb" style="margin-top:6px"></div></div>';
    try {
      gmUiRenderEventDb((gl && gl[EVENT_DB_KEY]) || (typeof EVENT_DB !== 'undefined' ? EVENT_DB : {}));
    } catch (e) { console.warn('[GM引擎] 事件库渲染失败：', e); }
    return page.innerHTML;
  })();
  const h2 = grab(function () { if (typeof gmTagRenderPage === 'function') { gmTagRenderPage(); } }, '标签');
  // v0.60.0：种子库从标签块里独立出来，内容页单独一块（更显眼）
  const seedHtml = (typeof gmAiRenderSeedCardHtml === 'function') ? gmAiRenderSeedCardHtml() : '';
  // v0.60.0：日历搬去「设置 → 额外功能」，内容页不再放
  // v0.59.3：危险操作单独折一块放最底下（原来和导入导出并排，容易误点）
  const open = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('danger', false) : false;
  const danger = '<div class="card" style="border-color:rgba(255,120,120,.28)">'
    + '<div class="ct foldhead" data-f="danger" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
    + '<span class="ar">' + (open ? '▾' : '▸') + '</span><span class="ft-label" style="color:#ff9a9a">危险操作</span>'
    + '<span class="note">点标题展开</span></div>'
    + '<div class="foldbody" data-f="danger" style="display:' + (open ? 'block' : 'none') + '">'
    + '<div class="mv" style="margin-top:6px">'
    + '<button class="evdel" data-gm-click="gmEvClearAll" title="删掉所有事件池和事件（标签库保留）">× 清空事件库</button>'
    + '<button class="evdel" data-gm-click="gmEvRestoreFactory" title="把事件库/标签库/大类/归类/尾巴/落地/简介全部换回官方出厂版">↺ 恢复官方</button>'
    + '<button class="evdel" data-gm-click="gmResetAllCustom" title="清空所有自定义（事件库/标签/AI方向/种子/池写作/文案定制/自建方案）回到刚装好的状态">⟲ 恢复出厂</button>'
    + '</div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin-top:5px">'
    + '<b>清空事件库</b>：删掉所有池子与事件（标签库 / 归类 / 基调 / 落地 / 简介保留）。<br>'
    + '<b>恢复官方</b>：换成脚本内嵌的官方那一套（池数与条数以「内容」页统计为准），事件库上的改动会被覆盖。<br>'
    + '<b>恢复出厂（清空自定义）</b>：连 AI 方向、种子库、池写作、调度台文案、自建权重方案、迁移标记一起清掉，等于刚装好脚本。<b>API 配置与界面位置不动</b>；本聊天进度也不动（想要全新就新开聊天）。<br>'
    + '两个操作都不能撤销。</div>'
    + '</div></div>';
  /* ★ v0.71.6：搜索 + 导入导出做成页面级工具条，放在**所有卡片上方**。
     它管的不是某一个块（事件库 / 标签 / 方向都要导出），放在事件库卡里既名不副实，
     又会跟着事件库一起被重绘（搜索框输入中途被冲掉）。 */
  const tools = '<div class="card" style="padding:9px 10px 7px;margin-bottom:8px">'
    + ((typeof gmEvToolsHtml === 'function') ? gmEvToolsHtml() : '') + '</div>';
  page.innerHTML = tools + h1
    + '<div class="gmsec">' + h2 + '</div>'
    + (seedHtml ? '<div class="gmsec">' + seedHtml + '</div>' : '')
    + '<div class="gmsec">' + danger + '</div>';
}

/* ══════════ 设置页（v0.60.0）══════════
   参考柏宝书的分组：引擎总开关 → 基本设置 → 副API → 额外功能 → 自定义提示词。
   这一版先落「引擎开关 / 页签位置 / 额外功能(日历)」，副API 与 AI 提示词下一轮搬。 */
function gmUiRenderSettingsPage() {
  const r = gmUiEnsurePanel();
  if (!r) return;
  const d = r.doc;
  const page = d.getElementById('gmplug-page');
  if (!page) return;
  let g = {};
  try { g = gmGlobRead() || {}; } catch (e) {}
  const engineOn = g['gm_engine_off'] !== true;
  /* ★ v0.80.4（用户 2026-11-25）：**默认改顶部**。
       手机上底部页签一直被美化/视口压掉看不见（用户两台机都遇到），
       而顶部页签在标题栏下面，任何主题都压不掉。用户显式选过「底部」才留在底部。 */
  const navPos = (g['gm_nav_pos'] === 'bottom') ? 'bottom' : 'top';

  // ① GM 引擎（总开关）—— v0.65.1：整页卡片都可折叠（用户：设置卡片折叠一下）
  const foldOpen = function (k, dflt) { return (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen(k, dflt) : dflt; };
  const foldCard = function (k, title, note, body, dflt) {
    const o = foldOpen(k, dflt === true);
    return '<div class="card' + (k === 'set_engine' ? ' hero' : '') + '">'
      + '<div class="ct foldhead" data-f="' + k + '" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
      + '<span class="ar">' + (o ? '▾' : '▸') + '</span> <span class="ft-label">' + title + '</span>'
      + '<span class="note">' + note + '</span></div>'
      + '<div class="foldbody" data-f="' + k + '" style="display:' + (o ? 'block' : 'none') + ';margin-top:6px">'
      + body + '</div></div>';
  };

  let h = '';
  /* ★ v0.80.1：新手引导（重看入口）。第一次打开面板会自动弹；这里随时能再看一遍。 */
  h += foldCard('set_guide', '新手引导', '第一次用？三步看懂',
    '<div class="note" style="color:var(--dim);font-size:11px;line-height:1.7">'
    + '第一次打开面板会自动弹一次：① 这是什么 ② 先选口味 ③ 一轮怎么转。<br>'
    + '更细的安装、排错与术语看交付目录里的《新手引导.md》。</div>'
    + '<div class="mv" style="margin-top:8px"><button class="ghost" data-gm-click="gmGuideReplay">重看引导</button>'
    + '<button class="ghost" data-gm-click="gmGuideReset" title="清掉「已看过」标记，下次开面板会再自动弹一次">重新当新人（下次自动弹）</button></div>');
  // ★ v0.70.6：平缓余韵期设置（用户 2026-11-23 提的优化）
  const qc = (typeof gmQuietCfg === 'function') ? gmQuietCfg() : { on: true, rounds: 2, pools: [] };
  h += foldCard('set_engine', 'GM 引擎', '总开关 · 对所有聊天生效',
    '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmplug-engineon"' + (engineOn ? ' checked' : '') + '> <b>启用调度引擎</b></label>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin-left:22px">'
    + '关掉后：不抽签、不注入调度台、不写暗线、不后台补货（不花钱）。上一轮留下的注入和协议块会自动撤掉。'
    + '<br>（只是想临时停一轮抽签的话，用第一页右上角的 ⏸，那个只影响当前聊天。）'
    + '<br>格式要求（写 GM 笔记/变量）现在由插件的协议块承担 → 关掉它一起停；'
    + '<b>除非</b>你的世界书里还留着【GM 输出格式】条目并启用着，那条归世界书管、脚本关不掉。</div>'
    + '<label class="ck" style="margin:8px 0"><input id="gmplug-rule-demand" type="checkbox"'
    + (g.gm_rule_on_demand ? ' checked' : '') + '> 按需发送 GM 规则手册</label>'
    + '<div class="note">默认常驻，有利于缓存和空轮叙事发挥。开启后只在新事件、推送中及对应续写发送。空轮和余韵期可减少输入 Token，缓存命中率可能下降，费用未必更低。仅影响引擎自动世界书，暗线规则独立。</div>'
    + (globalThis.__gmMounted?.ruleFilter ? '' : '<div class="note">当前环境未挂载按需过滤，仍按常驻发送。</div>'), true);
  // ★ v0.73.2：平缓余韵期已搬到**第一页**「屏蔽标签」上方（它是抽签行为，和概率/暂停同类）。
  //   设置页不再重复出现，避免「单独放一页像是什么重要功能」的误解。
  // ①b 当前配置一览 → v0.64.0 搬到第一页（自检上面），此处不再渲染，见 gmUiConfigCardHtml()

  // ② 基本设置（v0.65.1：默认收起）
  const ec = (typeof gmUiEntryCfg === 'function') ? gmUiEntryCfg() : { btn: false, orb: true, orbSize: 46, orbOpacity: 70 };
  /* ★ v0.97.1（用户 2026-12-08）：两个下拉改按钮组 ——
     · 主题：6 个按钮 = 色点 + 短名（当前那套高亮），比下拉少一次点击、也能一眼看出深浅；
     · 页签位置：顶部 / 底部两个按钮（顺手去掉「底部（默认）」这个过时字样：v0.80.4 起默认已是顶部）。 */
  const themeBtns = GM_THEME_DEF.map(function (t) {
    const on = gmUiThemeName() === t[0];
    return '<button class="' + (on ? 'draw' : 'ghost') + '" style="flex:0 0 auto;padding:6px 10px" '
      + 'data-theme-pick="' + t[0] + '" title="' + t[1] + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
      + '<i style="display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;vertical-align:middle;background:' + t[3] + '"></i>'
      + t[2] + '</button>';
  }).join('');
  const navBtns = ['top', 'bottom'].map(function (v) {
    const on = navPos === v;
    return '<button class="' + (on ? 'draw' : 'ghost') + '" style="flex:1" data-nav-pick="' + v + '" '
      + 'aria-pressed="' + (on ? 'true' : 'false') + '">' + (v === 'top' ? '顶部' : '底部') + '</button>';
  }).join('');
  h += foldCard('set_basic', '基本设置', '主题 / 页签位置 / 入口 · 点标题展开',
    '<div class="ct" style="font-size:12.5px;margin:2px 0 2px">主题颜色<span class="note">点一下立刻生效</span></div>'
    + '<div class="mv" style="flex-wrap:wrap;gap:6px;margin-top:2px">' + themeBtns + '</div>'
    + '<div class="ct" style="font-size:12.5px;margin:12px 0 2px">页签位置<span class="note">面板上下</span></div>'
    + '<div class="mv" style="margin-top:2px">' + navBtns + '</div>'
    + '<div class="ct" style="font-size:12.5px;margin:12px 0 2px">入口<span class="note">魔杖菜单项常开（防锁死）</span></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px;margin-bottom:4px">'
    + '魔杖菜单项<b>固定保留</b>（扩展菜单里的「GM 调度台」）：它最不容易被主题/美化影响，也是其它入口失灵时的兜底。下面两个按需开关即可。</div>'
    + '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmplug-entrybtn"' + (ec.btn ? ' checked' : '') + '> 输入框上方的脚本按钮</label>'
    + '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmplug-entryorb"' + (ec.orb ? ' checked' : '') + '> 屏幕上的悬浮球（可拖动）</label>'
    + '<div class="row airow"><span class="lb">悬浮球大小<i>32~80px</i></span><input id="gmplug-orbsize" type="number" min="32" max="80" step="2" value="' + ec.orbSize + '"></div>'
    + '<div class="row airow"><span class="lb">悬浮球不透明度<i>20~100%</i></span><input id="gmplug-orbalpha" type="number" min="20" max="100" step="5" value="' + ec.orbOpacity + '"></div>'
    + '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmplug-badgeon"' + (gmBadgeOn() ? ' checked' : '') + '> 屏幕上显示「本轮事件」小条<span class="note">（审计用；贴边后点一下展开）</span></label>'
    + '<label class="ck" style="margin:6px 0"><input type="checkbox" id="gmplug-cfgapi"' + ((g['gm_cfg_show_api'] === true) ? ' checked' : '') + '> 在「当前配置」卡显示 AI 通道来源<span class="note">（默认关；开了才显示是其他 API 还是酒馆当前 API）</span></label>', false);
  // ③ AI 写事件（外部写手）：连接 + 提示词 —— v0.62.0 从「AI写」页搬来
  try {
    const _aiOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('set_ai', false) : false;
    const apiHtml = (typeof gmAiApiFieldsHtml === 'function') ? gmAiApiFieldsHtml() : '';
    const prHtml = (typeof gmAiPromptFieldsHtml === 'function') ? gmAiPromptFieldsHtml() : '';
    const toneHtml = (typeof gmAiToneEditorHtml === 'function') ? gmAiToneEditorHtml() : '';
    if (apiHtml || prHtml || toneHtml) {
      /* ★ v0.70.8（用户 2026-11-23）：**不再套二级折叠** —— 原来「AI 事件设置」下面又分三块子折叠，
         点两次才见到东西（用户原话：二级窗口有点麻烦了）。现在拆成并列的一级卡片：
           · API 设置   —— 外链通道（地址/模型/密钥/预设/测试）
           · AI 事件提示词 —— 系统 / 用户模板 / 预览
           · AI 叙事风味文案 —— 各档共用（含自定义）
         并按要求把「AI 事件设置」这个名字换成「AI 事件提示词」。 */
      h += foldCard('set_api', 'API 设置', '写手通道 · 地址 / 模型 / 密钥 / 预设 / 测试',
        '<div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 6px">'
        + '只影响 <b>AI 写事件</b> 走的那条外部通道，与主模型无关。'
        + '它<b>看不到</b>你的聊天记录 / 摘要 / 世界书 —— 这是刻意的。</div>'
        + apiHtml, false);
      h += foldCard('set_ai_prompt', 'AI 事件提示词', '系统 / 用户模板 / 预设 / 预览',
        prHtml, false);
      h += foldCard('set_ai_tone', 'AI 叙事风味文案', '各档共用这一处（含自定义）', toneHtml, false);
    }
  } catch (e) { console.warn('[GM引擎] AI 写事件设置块渲染失败：', e); }

  // ④ 额外功能（二次入口）—— v0.65.1：默认收起
  h += foldCard('set_extra', '额外功能', '日历 / 以后的 meta · 点标题展开',
    '<div class="mv" style="margin-top:2px"><button class="ghost" data-gm-click="gmUiOpenCalPage">日历（节假日 / 生日） →</button></div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px">你自己的偏好用法。点进去是独立视图，左上角可返回。</div>'
    + '', false);

  if (typeof gmPrRead === 'function') {
    const u = gmPrRead();
    const factory = gmPrFactory();
    const btn = (action, id, label, active, disabled) =>
      '<button class="ghost" data-gm-click="gmUiPrompt" data-gm-a0="' + action + '" data-gm-a1="' + id + '"'
      + (disabled ? ' disabled' : '') + (active === undefined ? '' : ' aria-pressed="' + !!active + '"')
      + '>' + label + '</button>';
    let body = '<div class="note">开启前请先关闭旧 GM 世界书。引擎会生成并全局启用「GM引擎·自动」，手改会被覆盖。关闭后保留书，解除全局绑定。</div>';
    body += '<div class="mv" style="flex-wrap:wrap">' + factory.flavors.map(f =>
      btn('flavor', f, (u.flavor === f ? '已选 ' : '') + f, u.flavor === f)).join('')
      + btn('toggle', '', u.on ? '关闭提示词' : '开启提示词', u.on, !u.on && !u.flavor) + '</div>';
    const sizes = new Map(u.flavor ? gmPrAssemble(factory, { ...u, mods: {} }, u.flavor).map(m => [m.moduleId, m.text.length]) : []);
    for (const m of factory.modules) {
      const off = !!u.mods?.[m.id]?.off;
      body += '<div class="mv" style="display:flex;justify-content:space-between;align-items:center"><span>' + m.name
        + (u.flavor ? ' · ' + (sizes.get(m.id) || 0) + ' 字' : '') + '</span>'
        + btn('mod', m.id, off ? '已关' : '已开', !off) + '</div>';
    }
    body += '<div class="note">「我的需求」为空时不会发送。</div><div class="mv" style="flex-wrap:wrap">'
      + btn('sync', '', '立即同步', undefined, !u.on) + btn('detect', '', '检测旧世界书')
      + '<button class="ghost" data-gm-click="gmPrOpen">编辑提示词 →</button></div>';
    h += foldCard('set_prompts', '提示词', (u.on ? '已开启' : '已关闭') + ' · ' + (u.flavor || '请选择口味'), body, false);
  }

  if (typeof gmUpSettings === 'function') h += gmUpSettings(foldCard,g);
  if (typeof gmRxSettings === 'function') h += gmRxSettings(foldCard, g);

  // ④b 版本与更新（v0.97.16）：加载器版才有自动更新；内联版（老的整份导入）只显示版本号。
  {
    const _ver = (typeof GM_ENGINE_VERSION !== 'undefined') ? GM_ENGINE_VERSION : '?';
    const _ld = gmUiLoader();
    const _ch = gmUiLoaderChannel();
    h += foldCard('set_update', '版本与更新', 'v' + _ver + (_ld ? ' · 自动更新已开启' : ' · 手动导入版'),
      '<div class="mv" style="margin-top:2px;gap:8px;flex-wrap:wrap">'
        + (_ld ? '<button class="ghost" data-gm-click="gmUiCheckUpdate">检查更新</button>' : '')
        + '<button class="ghost" data-gm-click="gmUiHistory">更新日志</button></div>'
        + (_ld ? '<div class="mv" style="margin-top:6px">'
          + '<button class="' + (_ch === 'stable' ? 'onoff accent on' : 'ghost') + '" data-gm-click="gmUiSetChannel" data-gm-a0="stable">稳定版</button>'
          + '<button class="' + (_ch === 'beta' ? 'onoff accent on' : 'ghost') + '" data-gm-click="gmUiSetChannel" data-gm-a0="beta">测试版</button>'
          + '</div>'
          + '<div class="note" style="color:var(--dim);font-size:10.5px">更新通道：' + (_ch === 'beta'
            ? '测试版 —— 会先收到还没对外发布的新版本，可能有 bug。'
            : '稳定版 —— 只收到对外发布的版本。') + '切换后刷新页面生效。</div>'
          + '<div class="note" style="color:var(--dim);font-size:10.5px">每次打开酒馆会自动查一次；这里可以随时手动查。跳过过的版本这里也会提示。事件库和设置不受更新影响。</div>'
        : '<div class="note" style="color:var(--dim);font-size:10.5px">当前是整份导入的老版本，不会自动更新。导入「GM调度引擎-加载器.json」后，以后有新版会自动提示。</div>'),
      false);
  }

  // ⑤ 自定义提示词：先串上现有的「文案页」（含引擎协议卡）
  page.innerHTML = '';
  try { if (typeof gmTplRenderPage === 'function') { gmTplRenderPage(); } } catch (e) { console.warn('[GM引擎] 文案页渲染失败：', e); }
  const tplHtml = page.innerHTML;
  // v0.64.1：这里原来还插了一段「🧠 主模型侧文案 + 说明」的裸标题，
  //   而 gmTplRenderPage 现在自带一张同名卡 → 界面上重复了两遍（用户截图发现）。只留卡本身。
  page.innerHTML = h + '<div class="gmsec">' + tplHtml + '</div>';

  // 绑定
  const ek = d.getElementById('gmplug-engineon');
  const demand = d.getElementById('gmplug-rule-demand');
  if (demand) demand.onchange = async () => {
    demand.disabled = true;
    try {
      await gmGlobWrite({gm_rule_on_demand:demand.checked});
      if (gmGlobRead().gm_rule_on_demand !== demand.checked) throw Error();
      gmUiStatus('手册设置已保存，下次生成生效');
    } catch (_) { demand.checked = !demand.checked; gmUiStatus('手册设置保存失败'); }
    finally { demand.disabled = false; }
  };
  if (ek) ek.onchange = () => { gmUiSetEngineOn(ek.checked); };
  d.querySelectorAll('[data-nav-pick]').forEach(function (b) {
    b.onclick = function () { gmUiSetNavPos(b.getAttribute('data-nav-pick')); };
  });
  d.querySelectorAll('[data-theme-pick]').forEach(function (b) {
    b.onclick = function () { gmUiSetTheme(b.getAttribute('data-theme-pick')); };
  });
  // v0.64.2：日历开关只在「日历」页里（聊天变量 事件开关._节假），这里不再重复放一个。
  // v0.65.0：三个入口的开关 + 悬浮球尺寸/透明度
  const ebtn = d.getElementById('gmplug-entrybtn');
  if (ebtn) ebtn.onchange = () => { gmUiSetEntry({ 'gm_entry_btn': ebtn.checked === true }); };
  const eorb = d.getElementById('gmplug-entryorb');
  if (eorb) eorb.onchange = () => { gmUiSetEntry({ 'gm_entry_orb': eorb.checked === true }); };
  const osz = d.getElementById('gmplug-orbsize');
  if (osz) osz.onchange = () => {
    const v = Math.min(80, Math.max(32, parseInt(osz.value, 10) || 46));
    osz.value = v;
    gmUiSetEntry({ 'gm_orb_size': v });
  };
  const oal = d.getElementById('gmplug-orbalpha');
  if (oal) oal.onchange = () => {
    const v = Math.min(100, Math.max(20, parseInt(oal.value, 10) || 70));
    oal.value = v;
    gmUiSetEntry({ 'gm_orb_opacity': v });
  };
  const bgeon = d.getElementById('gmplug-badgeon');
  if (bgeon) bgeon.onchange = () => { gmBadgeSet(bgeon.checked === true); };
  const cfgapi = d.getElementById('gmplug-cfgapi');
  if (cfgapi) cfgapi.onchange = () => { gmUiSetCfgApiSrc(cfgapi.checked === true); };
  // v0.62.0：AI 写事件的连接 / 提示词控件搬到了这里，绑定沿用「AI写」页那一套
  //   （gmAiBind 里每个按钮都先查元素，找不到就跳过 → 两页共用一份绑定，不会漏）。
  try { if (typeof gmAiBind === 'function') { gmAiBind(d); } } catch (e) { console.warn('[GM引擎] AI 设置绑定失败：', e); }
}

// 📋 当前配置（只读）—— v0.64.0：按用户要求精简成 6 行，从设置页搬到第一页「自检」上面
function gmUiConfigCardHtml() {
  try {
    const esc = (typeof gmAiEsc === 'function') ? gmAiEsc : String;
    let g = {};
    try { g = gmGlobRead() || {}; } catch (e) {}
    const engineOn = g['gm_engine_off'] !== true;
    // v0.64.2：日历开关是"按聊天"的（事件开关._节假），读聊天树而不是全局变量
    let calLabel = '生日与节日';
    try {
      const t = (typeof gmRead === 'function') ? (gmRead() || {}) : {};
      calLabel = gmCalendarLabel(gmCalendarFlags(t.事件开关));
    } catch (e) {}
    let c = {};
    try { if (typeof gmAiCfg === 'function') { c = gmAiCfg() || {}; } } catch (e) {}

    const srcTxt = (c.src === 'local') ? '酒馆当前 API'
      : (c.url && c.model ? ('其他 API · ' + esc(c.model)) : '其他 API（还没填地址/模型）');
    /* ★ v0.97.1（用户 2026-12-08）：默认**不**在界面上暴露「用的是外部 API」。
       社区会有人查 API 来源；截图里写「外部 API · 模型名」容易惹麻烦。
       默认只显示「已配置 / 未配置」；想看来源去 设置 → 基本设置 打开「显示 AI 通道来源」。 */
    const showSrc = (g['gm_cfg_show_api'] === true);
    const apiReady = (c.src === 'local') ? true : !!(c.url && c.model);
    const apiTxt = showSrc ? srcTxt : (apiReady ? '已配置' : '未配置（还没填通道）');

    // v0.64.1：风味属于"写手说辞"，归进「写手提示词」概念里，不再单列一行

    // 写手提示词：现在用哪套 + 其它可以切换的列出来
    const tpls = Array.isArray(c.promptTemplates) ? c.promptTemplates : [];
    const curTpl = String(c.promptCur || '').trim();
    let promptTxt = curTpl ? ('预设「' + esc(curTpl) + '」')
      : (c.promptSys || c.promptUser ? '手写（没存成预设）' : '官方默认');
    const others = tpls.filter(function (t) { return t && t.name && t.name !== curTpl; }).map(function (t) { return String(t.name); });
    if (others.length) {
      promptTxt += '<br><span style="color:var(--dim)">其它可切：'
        + others.slice(0, 8).map(esc).join(' / ') + (others.length > 8 ? (' …共 ' + others.length + ' 套') : '') + '</span>';
    } else if (!tpls.length) {
      promptTxt += '<br><span style="color:var(--dim)">（还没存过预设；去 设置 → AI 事件提示词）</span>';
    }

    // 写作偏好预设（v0.64.1）：现在用哪套 + 其它可切的
    const prefPresets = Array.isArray(c.prefPresets) ? c.prefPresets : [];
    const curPref = String(c.prefCur || '').trim();
    let prefTxt = curPref ? ('预设「' + esc(curPref) + '」')
      : (prefPresets.length ? '没选预设（当前是手调）' : '手调（还没存过预设）');
    const otherPrefs = prefPresets.filter(function (p) { return p && p.name && p.name !== curPref; })
      .map(function (p) { return String(p.name); });
    if (otherPrefs.length) {
      prefTxt += '<br><span style="color:var(--dim)">其它可切：'
        + otherPrefs.slice(0, 8).map(esc).join(' / ') + (otherPrefs.length > 8 ? (' …共 ' + otherPrefs.length + ' 套') : '') + '</span>';
    }

    // 主模型提示词：调度台文案改了几句 / 引擎协议是否改过
    let mainTxt = '官方默认';
    try {
      const tplMap = (typeof gmTplUserMap === 'function') ? gmTplUserMap() : {};
      let n = 0;
      Object.keys(tplMap).forEach(function (k) {
        /* ★ v0.94.1：所有 `__` 开头的都是内部配置（协议/开关/暗线/抽中提示），
           不是「调度台文案句子」，不能计入“已改 N 句”。 */
        if (k.indexOf('__') === 0) { return; }
        const v = tplMap[k];
        if (typeof v === 'string' && v.trim()) { n++; }
      });
      const protoSet = !!(typeof gmProtoStore === 'function' && typeof gmProtoStore()[GM_PROTO_KEY] === 'string');
      if (n || protoSet) {
        /* ★ v0.71.5：原来是 `(n && protoSet ? ' + 协议' : '协议')` —— 只改文案、没改协议时
           会拼出「文案 2 句协议」（少一个字、还容易读成"协议也改过"）。改成逐项清点。 */
        const parts = [];
        if (n) { parts.push('文案 ' + n + ' 句'); }
        if (protoSet) { parts.push('协议'); }
        mainTxt = '已自定义（' + parts.join(' + ') + '）';
      }
    } catch (e) {}

    const row = function (k, v) {
      return '<div class="note" style="color:var(--dim);font-size:11px;margin:3px 0">'
        + '<span style="display:inline-block;min-width:96px;color:var(--txt2)">' + k + '</span>' + v + '</div>';
    };
    /* ★ v0.97.1（用户 2026-12-08）：这张卡默认展开，但可以收起（有人不想让截图里出现太多信息）。
       data-f="cfg" 与第一页其它折叠键不冲突（w / quiet / blk / push / chk / turn …）。 */
    const cfgOpen = (typeof gmFoldIsOpen === 'function') ? gmFoldIsOpen('cfg', true) : true;
    return '<div class="card"><div class="ct foldhead" data-f="cfg" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
      + '<span class="ar">' + (cfgOpen ? '▾' : '▸') + '</span><span class="ft-label">当前配置</span><span class="note">只读 · 要改去对应页签</span></div>'
      + '<div class="foldbody" data-f="cfg" style="display:' + (cfgOpen ? 'block' : 'none') + ';margin-top:6px">'
      + row('调度引擎', engineOn ? '已启用' : '× 已关闭（不抽签、不注入）')
      + row('AI 写事件', apiTxt)
      + row('写手提示词', promptTxt)
      + row('写作偏好', prefTxt)
      + row('主模型提示词', mainTxt)
      + row('日历', calLabel + '（在日历页分别设置）')
      + '</div></div>';
  } catch (e) {
    console.warn('[GM引擎] 配置卡渲染失败：', e);
    return '';
  }
}

// 日历开关不在这里 —— 唯一入口是「📅 日历」页（生日、节日按聊天分别生效）

// 入口开关（写全局变量后立刻应用，不用重开面板）
async function gmUiSetEntry(patch) {
  try {
    await gmGlobWrite(patch);
    gmUiApplyEntries();
    // 魔杖菜单项常开 → 不存在"锁死"风险，不用再报警
    gmUiStatus('入口已更新');
  } catch (e) { console.warn('[GM引擎] 切换入口失败：', e); }
}

// 引擎总开关（存全局变量，对所有聊天生效）
/* ★ v0.70.6：平缓余韵期的设置保存（开关 / 轮数 / 触发池名单）。
   三个控件都用 data-gm-change 指到这里 —— 改完立刻写全局变量，不需要额外点保存。 */
async function gmQuietSave() {
  try {
    const r = gmUiEnsurePanel();
    const d = (r && r.doc) || (typeof document !== 'undefined' ? document : null);
    if (!d) { return; }
    const onEl = d.getElementById('gmplug-quieton');
    const nEl = d.getElementById('gmplug-quietn');
    const pEl = d.getElementById('gmplug-quietpools');
    const on = !!(onEl && onEl.checked === true);
    let n = Number(nEl && nEl.value);
    if (!isFinite(n) || n < 0) { n = 0; }
    n = Math.min(10, Math.round(n));
    const pools = String((pEl && pEl.value) || '')
      .split(/[、,，;；\s]+/).map(function (x) { return String(x).trim(); })
      .filter(Boolean);
    await gmGlobWrite({ 'gm_quiet_on': on, 'gm_quiet_rounds': n, 'gm_quiet_pools': pools });
    console.log('[GM引擎] 平缓余韵期 → ' + (on ? ('开·' + n + ' 轮') : '关') + '｜触发池：' + (pools.join('、') || '（无）'));
    gmUiStatus(on ? ('平缓余韵期：开（' + n + ' 轮）') : '平缓余韵期：已关闭');
  } catch (e) { console.warn('[GM引擎] 保存平缓余韵期设置失败：', e); }
}
try { gmUiExposeToParent('gmQuietSave', gmQuietSave); } catch (e) {}
try { globalThis.gmQuietSave = gmQuietSave; } catch (e) {}
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmQuietSave', gmQuietSave); } } catch (e) {}

async function gmUiSetEngineOn(on) {  try {
    if (!on) gmSnapshotCancel();
    await gmGlobWrite({ 'gm_engine_off': on ? false : true });
    if (!on) {
      try {
        const th = (typeof TavernHelper !== 'undefined' && TavernHelper) ? TavernHelper : null;
        if (th && typeof th.uninjectPrompts === 'function') {
          /* ★ v0.94.1：关引擎要撤齐三个注入 —— 调度台 / 协议 / depth0 抽中提示。
             以前只撤 INJECT_KEY，与开关下方的说明文字不符（协议和提示会继续生效）。 */
          th.uninjectPrompts([INJECT_KEY, GM_PROTO_INJECT_ID, GM_ANCHOR_INJECT_ID]);
        }
      } catch (e) {}
      try { globalThis.__gmLastDispatchText = ''; } catch (e0) {}
    }
    if (typeof gmPrRun === 'function') await gmPrRun('flush');
    try { if (typeof gmNpcLifeEmit === 'function') gmNpcLifeEmit(); } catch (eNL) {}
    console.log('[GM引擎] 总开关 → ' + (on ? '开' : '关'));
    gmUiStatus(on ? '引擎已启用' : '引擎已关闭（不抽签、不注入）');
  } catch (e) { console.warn('[GM引擎] 切换总开关失败：', e); }
}

// 页签位置（存全局变量）
async function gmUiSetNavPos(pos) {
  try {
    const v = (pos === 'top') ? 'top' : 'bottom';
    await gmGlobWrite({ 'gm_nav_pos': v });
    gmUiApplyNavPos();
    gmUiSyncBasicPickBtns();
    gmUiStatus('页签已移到' + (v === 'top' ? '顶部' : '底部'));
  } catch (e) { console.warn('[GM引擎] 切换页签位置失败：', e); }
}

// 按设置把页签栏摆到顶部或底部
function gmUiApplyNavPos() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const panel = d.getElementById('gmplug-panel');
    if (!panel) return;
    const tabs = d.querySelector('#gmplug-panel .gmplug-tabs');
    const bd = d.querySelector('#gmplug-panel .bd');
    const status = d.getElementById('gmplug-status');
    if (!tabs || !bd) return;
    let g = {};
    try { g = gmGlobRead() || {}; } catch (e) {}
    const pos = (g['gm_nav_pos'] === 'bottom') ? 'bottom' : 'top';   // ★ v0.80.4：默认顶部
    if (pos === 'top') {
      if (status && status.nextSibling !== tabs) panel.insertBefore(tabs, status.nextSibling);
    } else if (bd.nextSibling !== tabs) {
      panel.insertBefore(tabs, bd.nextSibling);
    }
  } catch (e) { console.warn('[GM引擎] 摆放页签失败：', e); }
}

/* ★ v0.97.1（用户 2026-12-08）：主题 / 页签位置改成按钮组后，切换要**就地**刷新高亮。
   不整页重绘：设置页可能有滚动位置，重绘会把用户甩回顶部。 */
function gmUiSyncBasicPickBtns() {
  try {
    const r = gmUiEnsurePanel();
    const d = r && r.doc;
    if (!d) { return; }
    const theme = gmUiThemeName();
    d.querySelectorAll('[data-theme-pick]').forEach(function (b) {
      const on = b.getAttribute('data-theme-pick') === theme;
      b.className = on ? 'draw' : 'ghost';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    let g = {};
    try { g = gmGlobRead() || {}; } catch (e0) {}
    const navPos = (g['gm_nav_pos'] === 'bottom') ? 'bottom' : 'top';
    d.querySelectorAll('[data-nav-pick]').forEach(function (b) {
      const on = b.getAttribute('data-nav-pick') === navPos;
      b.className = on ? 'draw' : 'ghost';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  } catch (e) {}
}

/* ★ v0.97.1（用户 2026-12-08）：当前配置卡是否显示「AI 通道来源」。
   默认关 —— 社区会有人查 API 来源，截图里写「外部 API · 模型名」容易惹麻烦；
   想看来源的人去 设置 → 基本设置 自己打开。 */
async function gmUiSetCfgApiSrc(on) {
  try {
    await gmGlobWrite({ 'gm_cfg_show_api': on === true });
    gmUiStatus(on ? '「当前配置」会显示 AI 通道来源' : '「当前配置」已隐藏 AI 通道来源');
  } catch (e) { console.warn('[GM引擎] 切换「配置卡显示通道来源」失败：', e); }
}

// 额外功能 → 日历（独立视图，左上角返回设置）
function gmUiOpenCalPage() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const page = d.getElementById('gmplug-page');
    if (!page) return;
    if (typeof gmCalRenderPage !== 'function') { gmUiStatus('日历页不可用'); return; }
    /* ★ v0.75.2（review 修复）：「← 返回设置」交给日历页自己渲染。
       原来是在这里拼在 gmCalRenderPage() 外面 —— 日历页里**任何一次操作**
       （展开节日 / 改生日 / 切总闸 / 换模板）都会整页重绘，那个按钮当场消失。 */
    if(typeof gmRSession!=='undefined'&&gmRSession?.back)globalThis.__gmCalBack = false;
    else globalThis.__gmCalBack = true;
    page.innerHTML = '';
    try { gmCalRenderPage(); } catch (e) { console.warn('[GM引擎] 日历页渲染失败：', e); }
    globalThis.__gmUiTab = 4;   // 保持「设置」页签高亮
  } catch (e) { console.warn('[GM引擎] 打开日历失败：', e); }
}
// 内联 onclick 在【父窗口】执行 → 必须挂过去，否则点了没反应
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmUiOpenCalPage', gmUiOpenCalPage); } } catch (e) {}

/* v0.97.16：加载器（loader-src.js）在同一个 iframe 里挂了 window.GM_LOADER = { version, check, state }。
   没有它 = 老的内联整份导入版，不显示「检查更新」按钮。 */
function gmUiLoader() {
  try { const L = globalThis.GM_LOADER; return (L && typeof L.check === 'function') ? L : null; } catch (e) { return null; }
}
if (typeof gmEvExpose === 'function') gmEvExpose('gmUiPrompt', (action, id) => gmPrRun(action, id));
const gmEngineNotice={channel:'',version:'',manual:null,probing:false,pendingReload:false,last:Date.now(),started:false,epoch:0};
function gmLoaderPendingVer(){
  try{
    const st=gmUiLoader()?.state?.();
    if(st&&typeof st==='object'&&typeof st.then!=='function'&&st.pinned&&st.pinned!==GM_ENGINE_VERSION)return st.pinned;
  }catch{}
  return '';
}
function gmVersionLabel(){
  const n=gmEngineNotice;
  if(n.manual)return '检查中…';
  if(n.pendingReload||gmLoaderPendingVer())return '待刷新';
  return n.version&&n.channel===gmUiLoaderChannel()?'有新版':'';
}
function gmVersionPaint(){
  if(typeof gmRSession==='undefined')return;
  const b=gmRSession?.frame?.contentDocument?.querySelector('[data-act="engineCheck"]');
  if(b)b.textContent='v'+GM_ENGINE_VERSION+' '+gmVersionLabel();
}
function gmVersionClear(){
  const n=gmEngineNotice;
  n.epoch++;n.version='';n.last=Date.now();gmVersionPaint();
}
// 在旧加载器上只读取公开的版本清单，下载、校验、确认始终交给加载器。
async function gmVersionProbe(){
  const n=gmEngineNotice,L=gmUiLoader();
  if(!L||n.manual||n.probing)return;
  const epoch=n.epoch,channel=gmUiLoaderChannel();
  n.probing=true;n.last=Date.now();
  try{
    const latest=L.peek?await L.peek(channel):await Promise.all(GM_CONTENT_HOSTS.map(async host=>{
      try{
        const doc=JSON.parse(await gmContentFetch(host.replace(/content\/$/,''),'manifest.json?t='+Date.now()));
        const v=doc.latest?.[channel]||doc.latest?.stable;
        if(gmContentVersion(v)&&doc.versions?.some(e=>e.version===v))return v;
      }catch{}
    })).then(a=>a.filter(Boolean).sort(gmContentCompare).pop());
    if(!latest||epoch!==n.epoch||channel!==gmUiLoaderChannel())return;
    const st=await L.state?.()||{};
    if(epoch!==n.epoch||channel!==gmUiLoaderChannel())return;
    let loc={};
    try{loc=JSON.parse(localStorage.getItem('gm_loader_local'))||{}}catch{}
    const snooze=loc.snoozeVer===latest&&Date.now()-loc.snoozeAt<86400000;
    const skip=gmContentVersion(st.skip)&&gmContentCompare(latest,st.skip)<=0;
    n.version=gmContentCompare(latest,GM_ENGINE_VERSION)>0&&!skip&&!snooze&&latest!==st.bad?latest:'';
    n.channel=channel;gmVersionPaint();
  }catch{}finally{n.probing=false}
}
function gmVersionSchedule(){
  const n=gmEngineNotice;
  if(!gmUiLoader()||n.started||typeof window==='undefined')return;
  n.started=true;
  let doc=document;
  try{doc=window.parent.document}catch{}
  const wake=()=>{if(!doc.hidden&&Date.now()-n.last>=300000)gmVersionProbe()};
  const interval=setInterval(()=>{if(!doc.hidden&&Date.now()-n.last>=1500000)gmVersionProbe()},1800000);
  doc.addEventListener('visibilitychange',wake);
  window.addEventListener('online',wake);
  window.addEventListener('pagehide',e=>{
    if(e.persisted)return;
    clearInterval(interval);doc.removeEventListener('visibilitychange',wake);
    window.removeEventListener('online',wake);
  });
}
function gmUiReloadHost(){
  try{window.parent.location.reload();return}catch{}
  try{location.reload()}catch{}
}
function gmUiCheckUpdate(){
  const L=gmUiLoader(),n=gmEngineNotice;
  if(!L)return gmUiStatus('当前是手动导入版，不支持自动更新');
  if(n.manual)return n.manual;
  n.epoch++;n.last=Date.now();
  gmUiStatus('正在检查更新…');
  n.manual=Promise.resolve().then(async()=>{
    const st=await L.state?.();
    if(st?.pinned&&st.pinned!==GM_ENGINE_VERSION){
      n.pendingReload=true;n.version='';
      const msg='运行 v'+GM_ENGINE_VERSION+'，已就绪 v'+st.pinned+'（刷新后生效）';
      gmUiStatus(msg);
      if(typeof gmDlgConfirm==='function'){
        const yes=await gmDlgConfirm('新版 v'+st.pinned+' 已下载就绪（当前正在运行 v'+GM_ENGINE_VERSION+'）。\n\n要现在刷新页面让新版生效吗？（如果正在生成回复或还要更新其他插件，可点「稍后自己刷新」）',{title:'新版已就绪',ok:'现在刷新',cancel:'稍后自己刷新'});
        if(yes)gmUiReloadHost();
      }
      return;
    }
    const r=await L.check();
    if(r==='downloaded')n.pendingReload=true;
    if(['none','updated','downloaded','skipped','later','changed'].includes(r))n.version='';
    gmUiStatus(({none:'当前通道没有更新',offline:'检查失败，请检查网络',updated:'已下载，刷新后生效',downloaded:'已下载，刷新页面后生效',skipped:'已跳过这个版本',later:'已暂缓提醒',failed:'更新未完成，请查看加载器提示',reload:'版本记录已变化，请刷新核对',changed:'通道或版本已变化，请重新检查'})[r]||'检查完成');
  }).catch(e=>gmUiStatus('检查失败：'+e.message)).finally(()=>{n.manual=null;gmVersionPaint()});
  gmVersionPaint();
  return n.manual;
}
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmUiCheckUpdate', gmUiCheckUpdate); } } catch (e) {}

/* ★ 2026-12-14：更新通道（stable / beta）。
   状态存在加载器的全局变量 gm_loader 里 —— 加载器读 state.channel（缺省 stable），
   所以这里改的就是加载器认的那份，不改引擎自己的设置。 */
function gmUiLoaderChannel() {
  try {
    const g = (typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {};
    const st = g.gm_loader || {};
    return (st.channel === 'beta') ? 'beta' : 'stable';
  } catch (e) { return 'stable'; }
}
async function gmUiSetChannel(ch) {
  try {
    const g = (typeof gmGlobRead === 'function') ? (gmGlobRead() || {}) : {};
    const st = Object.assign({}, g.gm_loader || {});
    const next = (ch === 'beta') ? 'beta' : 'stable';
    if (st.channel === next) {
      if (typeof gmUiStatus === 'function') gmUiStatus('已经是' + (next === 'beta' ? '测试版' : '稳定版') + '通道了');
      return true;
    }
    st.channel = next;
    const ok = await gmGlobWrite({ gm_loader: st });
    if(ok&&typeof gmUiLoader==="function"&&gmUiLoader()){gmVersionClear();void gmVersionProbe();}
    if (typeof gmUiStatus === 'function') {
      gmUiStatus(ok === false ? '切换通道失败（写不进全局变量）'
        : ('更新通道 → ' + (next === 'beta' ? '测试版' : '稳定版') + '，刷新页面后生效'));
    }
    if (typeof gmUiRefreshCurrentPage === 'function') gmUiRefreshCurrentPage();
    return ok !== false;
  } catch (e) { console.warn('[GM引擎] 切换更新通道失败：', e); return false; }
}
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmUiSetChannel', gmUiSetChannel); } } catch (e) {}

/* ★ v0.82.0：在册暗线页（独立视图，左上角返回跑团）。
   存在原因：v0.81.0 删掉 <mise-en-scene> 里的 DL 段后，暗线只剩 <GM变量> 里那份给
   引擎的 JSON，玩家在聊天里看不见了。本页把那份数据渲染出来 + 可编辑。
   做法与日历页完全一致（同一个 #gmplug-page，整块替换）。 */
function gmUiOpenDarkPage() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const page = d.getElementById('gmplug-page');
    if (!page) return;
    if (typeof gmDarkRenderPage !== 'function') { gmUiStatus('暗线页不可用：脚本没加载完，刷新页面再试'); return; }
    globalThis.__gmDarkBack = true;
    globalThis.__gmDarkEdit = -1;
    globalThis.__gmDarkDraft = null;
    globalThis.__gmDarkEditName = '';
    globalThis.__gmDarkAskDel = -1;
    globalThis.__gmDarkAskDelName = '';
    page.innerHTML = '';
    try { gmDarkRenderPage(); } catch (e) { console.warn('[GM引擎] 暗线页渲染失败：', e); }
    globalThis.__gmUiTab = 1;   // 保持「跑团」页签高亮
  } catch (e) { console.warn('[GM引擎] 打开暗线页失败：', e); }
}
// 内联 onclick 在【父窗口】执行 → 必须挂过去，否则点了没反应
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmUiOpenDarkPage', gmUiOpenDarkPage); } } catch (e) {}

// 面板是否正开着（v0.65.3：三个入口都要能"再点一次收起"）
function gmUiIsOpen() {
  try {
    const r = gmUiEnsurePanel();
    if (!r || !r.panel) { return false; }
    const doc = r.doc || document;
    const win = doc.defaultView || window;
    let disp = '';
    try { disp = win.getComputedStyle(r.panel).display; } catch (e) { disp = r.panel.style.display; }
    return !!disp && disp !== 'none';
  } catch (e) { return false; }
}

// 收起面板（✕ 与三个入口共用）
function gmUiClose() {
  gmRSession?.sync?.();gmRSession?.destroy();gmRSession=null;
  try {
    const r = gmUiEnsurePanel();
    if (r && r.panel) {
      r.panel.style.setProperty('display', 'none', 'important');
      gmUiUnpopover(r.panel);
      r.panel.removeAttribute?.('popover');
    }
  } catch (e) {}
}

// 三个入口统一走它：开着就关，关着就开
function gmUiToggle() {
  if (gmUiIsOpen()) { gmUiClose(); return; }
  // ★ v0.70.5：把 Promise 传出去。gmUiOpen 现在会先 await 迁移再渲染，
  //   返回 Promise 让调用方（按钮处理器 / 测试）能等到"真的渲染完"。
  return gmUiOpen();
}

// 打开面板后检查旧 GM 世界书。提醒是异步的，不阻塞面板显示；同一组旧书同一页面只弹一次。
function gmUiCheckOldBooksSoon() {
  try {
    if (typeof gmPrWarnOldBooksMaybe === 'function') {
      const p = gmPrWarnOldBooksMaybe();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    }
  } catch (e) {}
}

// 打开面板（由魔杖菜单按钮触发）
async function gmUiOpen() {
  const r = gmUiEnsurePanel();
  if (!r) { console.warn('[GM引擎][探针] gmUiEnsurePanel 返回 null'); return; }
  gmUiInjectCss(r.doc);
  /* ★ 2026-12-02：这里原来是 display:block，把 CSS 的 display:flex 整个盖掉了 ——
     于是 .hd/.status/.bd/.tabs 变成普通块流，.bd 的 flex:1 一直没生效，
     高度只能靠 EXTRA_CSS 里写死的 58vh/70vh 兜着（手机上因此上下留白对不齐）。
     改回 flex：头部/页签固定，正文区 flex:1 自己滚动，面板高度上限按可见高度算。 */
  r.panel.style.setProperty('display', 'flex', 'important');
  try { gmUiApplyTheme(); } catch (e) {}
  /* ★ v0.70.5：Migrations 移到这里并 await。
     以前只在「脚本按钮」和「生成」时跑：点魔杖菜单 / 悬浮球开面板时**根本不跑**，
     而脚本按钮那条又是 fire-and-forget（没 await）→ 新聊天第一次开面板时
     可能还没套用全局权重方案，界面显示的是旧值。现在开面板前先等它跑完，再渲染。 */
  try { if (typeof gmRunMigrations === 'function') { await gmRunMigrations(); } } catch (eM) {}
  try { if (!gmGlobRead()?.gm_prompts && typeof gmPrRun === 'function') { await gmPrRun('boot'); } } catch (ePB) {}
  const tree = gmRead() || {};
  const 调度 = tree.事件调度 || {};
  const state = {
    cd: tree.事件冷却 || {},
    sw: tree.事件开关 || {},
    cfg: { prob: (typeof 调度.随机概率 === 'number') ? 调度.随机概率 : 50 },
    暗线: (tree.GM调度 && tree.GM调度.暗线) || [],
  };
  gmUiRender(state, globalThis.__gmLastPick || null);
  try { gmUiEnsureVisible(); } catch (eV) {}
  /* ★ v0.99.16：新面板不再要求「已在聊天里」——全局页（事件库/提示词/设置）与全局配置在无聊天时也能用；
     只有真正的聊天级操作（抽签/注入/暗线等）在面板内给出「进入聊天后可用」的提示。 */
  if(r.doc.createElement && r.panel.appendChild && r.doc.defaultView?.HTMLIFrameElement){
    try{await gmROpen(r);gmUiCheckOldBooksSoon();return}catch(e){console.warn('[GM] 新面板未能打开，保留原面板',e);gmRSession?.destroy();gmRSession=null;}
  }
  /* ★ v0.80.1：第一次打开面板 → 弹 3 步新手引导（看过不再弹；设置页可重看）。
     延时 380ms：等面板骨架先渲染出来，否则引导会先于面板出现，看着像闪一下。 */
  try {
    if (typeof gmGuideSeen === 'function' && !gmGuideSeen()) {
      setTimeout(function () { try { gmGuideShow(1); } catch (eG) {} }, 380);
    }
  } catch (eG0) {}
  gmUiCheckOldBooksSoon();
}

/* ★ v0.71.8（手机实测数据）：把面板送进浏览器的 **top layer**。
   为什么：只要 html 上有 transform（用户的手机实测是 `matrix(1,0,0,1,…)`），
   `position:fixed` 的包含块就从"屏幕"变成 html 本身；而那种布局里 html 的盒子只有约 2px 高
   → 面板被算到 y=-659，贴边后也只剩 347×2。
   top layer（popover）里的元素**不受任何祖先 transform 影响**，定位直接对屏幕。 */
function gmUiTryTopLayer(p) {
  try {
    if (!p || typeof p.showPopover !== 'function') { return false; }
    if (!p.hasAttribute('popover')) { p.setAttribute('popover', 'manual'); }
    let open = false;
    try { open = (typeof p.matches === 'function') && p.matches(':popover-open'); } catch (e0) {}
    if (!open) { p.showPopover(); }
    return true;
  } catch (e) { return false; }
}



/* ══════════ v0.71.9：浮层统一安置（手机版）══════════
   背景（用户 2026-11-23 手机实测）：
   · 手机上 html 带 transform → 所有 position:fixed 都以 html 为包含块（盒子约 2px 高），
     于是 `left:50%;top:50%;transform:translate(-50%,-50%)` 这种写法全算歪：
     弹窗跑到面板后面、横向被裁、按钮点不到。
   · 面板被自愈逻辑用 px 定位拉回来了，但弹窗没有 → 用户看到「所有弹窗都这样」。
   做法：
     ① 手机上（innerWidth < 520）一律**贴边全宽**：left/right/top/bottom 各 8px、transform:none；
        遮罩则铺满整屏；
     ② 把最外层元素送进 **top layer（popover）**——那里不受祖先 transform 影响，
        而且天然盖在面板（可能也在置顶层）之上，不会再出现"弹窗在面板下面"；
     ③ 桌面不动（宽屏保持原来居中的样子）。
   返回 true = 已按手机版安置。 */
/* 把一个节点送进置顶层；失败返回 false（旧内核没有 popover API）。 */
function gmUiPopover(node) {
  try {
    if (!node || typeof node.showPopover !== 'function') { return false; }
    if (!node.hasAttribute('popover')) { node.setAttribute('popover', 'manual'); }
    let open = false;
    try { open = node.matches(':popover-open'); } catch (e0) {}
    if (!open) { node.showPopover(); }
    return true;
  } catch (e1) { return false; }
}

/* ★ v0.72.0：把一个节点从置顶层摘下来（关闭弹窗时必须调用）。
   为什么要显式 hide（浏览器在元素被 remove 时会自动关，但本项目有两类弹窗**不删只藏**）：
     · 调度台文案预览 / AI 提示词预览 —— 兄弟节点 + display:none，元素一直留在文档里；
     · 导出选择框 —— 连点第二次时只删了框、遮罩留在文档里。
   这几种情况下元素会一直保持 :popover-open 躺在 top layer 里，
   再叠一个弹窗就可能出现「上层点不动 / 关了还挡着」。 */
function gmUiUnpopover(node) {
  try {
    if (!node || typeof node.hidePopover !== 'function') { return false; }
    let open = false;
    try { open = node.matches(':popover-open'); } catch (e0) {}
    if (open) { node.hidePopover(); }
    return true;
  } catch (e1) { return false; }
}
/* 一对（遮罩 + 弹窗）一起摘。兄弟节点的弹窗里，进置顶层的是**弹窗本身**，遮罩留在普通层，
   所以两个都要摘，不能只摘一个。 */
function gmUiUnpopoverPair(mask, box) {
  gmUiUnpopover(mask);
  if (box && box !== mask) { gmUiUnpopover(box); }
}

/* ★ v0.80.0（review 指出、已核实）：弹窗统一显隐。
   以前每个弹窗自己写 style.display='block'，而 gmUiPlaceOverlay 只在**首次创建节点**时调一次 →
   第二次打开时若主面板重新进过 Top Layer，旧弹窗就落到面板下面（点不动）；
   关闭时也只 display='none'，popover 仍留在 Top Layer 里。
   现在统一走这两个：**每次显示都重新进置顶层，每次隐藏都摘下来**。 */
function gmUiShowOverlay(node) {
  try {
    if (!node) { return false; }
    node.style.display = 'block';
    if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(null, node); }
    return true;
  } catch (e) { console.warn('[GM引擎] 显示弹窗失败：', e); return false; }
}
function gmUiHideOverlay(node) {
  try {
    if (!node) { return false; }
    node.style.display = 'none';
    if (typeof gmUiUnpopover === 'function') { gmUiUnpopover(node); }
    return true;
  } catch (e) { return false; }
}

function gmUiPlaceOverlay(mask, box) {
  try {
    const el = box || mask;
    if (!el) { return false; }
    const d = el.ownerDocument || document;
    const win = d.defaultView || window;
    const vw = Math.round(win.innerWidth || 0);
    const vh = Math.round(win.innerHeight || 0);
    const phone = vw > 0 && vw < 520;
    /* ★ v0.71.10：谁进置顶层？
       确认框 / 导出选择 / 协议预览是「弹窗挂在遮罩里」→ 抬遮罩即可（弹窗跟着走）。
       但调度台文案预览、AI 提示词预览是「遮罩与弹窗是兄弟」→ 抬遮罩会把普通层的弹窗盖住，
       只剩一层灰膜。这种情况必须抬**弹窗本身**（遮罩留在普通层当背景就行）。 */
    const boxIsChildOfMask = !!(mask && box && box.parentNode === mask);
    const pick = (!mask || boxIsChildOfMask) ? (mask || box) : box;
    const topOk = gmUiPopover(pick) || (pick !== mask && mask ? gmUiPopover(mask) : false);
    if (!phone) { return topOk; }
    if (mask) {
      mask.style.setProperty('position', 'fixed', 'important');
      mask.style.setProperty('inset', '0', 'important');
      mask.style.setProperty('width', 'auto', 'important');
      mask.style.setProperty('height', 'auto', 'important');
      mask.style.setProperty('transform', 'none', 'important');
      mask.style.setProperty('margin', '0', 'important');
      mask.style.setProperty('display', 'block', 'important');
    }
    if (box) {
      box.style.setProperty('position', 'fixed', 'important');
      box.style.setProperty('left', '8px', 'important');
      box.style.setProperty('right', '8px', 'important');
      box.style.setProperty('width', 'auto', 'important');
      box.style.setProperty('max-width', 'none', 'important');
      // 竖向：上下居中、限高可滚（小选择框不再撑满整屏）
      box.style.setProperty('top', '50%', 'important');
      box.style.setProperty('bottom', 'auto', 'important');
      box.style.setProperty('height', 'auto', 'important');
      box.style.setProperty('transform', 'translateY(-50%)', 'important');
      box.style.setProperty('max-height', Math.max(160, vh - 16) + 'px', 'important');
      box.style.setProperty('margin', '0', 'important');
      box.style.setProperty('border-radius', '12px', 'important');
    }
    return true;
  } catch (e) { return false; }
}

// 按实际位置修正离屏面板，正常布局保留酒馆自己的菜单层级。
function gmUiEnsureVisible() {
  try {
    const r = gmUiEnsurePanel();
    if (!r || !r.panel) { return null; }
    const p = r.panel;
    const d = r.doc;
    const win = (d && d.defaultView) || window;
    const vw = Math.round(win.innerWidth || (d && d.documentElement && d.documentElement.clientWidth) || 0);
    const vh = Math.round(win.innerHeight || (d && d.documentElement && d.documentElement.clientHeight) || 0);
    const rect = p.getBoundingClientRect();
    const tooSmall = !(rect.width >= 120 && rect.height >= 80);
    const offScreen = (vh > 0) && (rect.bottom <= 8 || rect.top >= vh - 8 || rect.right <= 8 || rect.left >= vw - 8);
    // html/body 的 transform 是 fixed 定位的头号杀手（有就记下来，报给用户/控制台）
    let tfHtml = 'none', tfBody = 'none';
    try { if (d && d.documentElement) { tfHtml = win.getComputedStyle(d.documentElement).transform || 'none'; } } catch (e0) {}
    try { if (d && d.body) { tfBody = win.getComputedStyle(d.body).transform || 'none'; } } catch (e1) {}
    if (!tooSmall && !offScreen) {
      // 只在关闭时退出顶层。主题动画可能短暂取消 transform，此时摘掉会再次掉出屏幕。
      return { ok: true, rect, vw, vh, tfHtml, tfBody };
    }
    // 根节点的 will-change / contain 也会改变 fixed 的参照，不能靠删除宿主 transform 解决。
    let fixedBy = 'edge';
    if(offScreen && gmUiTryTopLayer(p))fixedBy = 'toplayer';
    const placed = p.getBoundingClientRect();
    if (fixedBy==='edge' || placed.width < 120 || placed.height < 80 || placed.bottom <= 8 ||
        placed.top >= vh - 8 || placed.right <= 8 || placed.left >= vw - 8) {
      p.style.setProperty('inset', 'auto', 'important');
      p.style.setProperty('left', '8px', 'important');
      p.style.setProperty('right', 'auto', 'important');
      p.style.setProperty('top', '8px', 'important');
      p.style.setProperty('bottom', 'auto', 'important');
      p.style.setProperty('width', Math.max(200, vw - 16) + 'px', 'important');
      p.style.setProperty('height', Math.max(160, vh - 16) + 'px', 'important');
      p.style.setProperty('max-width', 'none', 'important');
      p.style.setProperty('max-height', 'none', 'important');
      p.style.setProperty('margin', '0', 'important');
    }

    const r2 = p.getBoundingClientRect();

    const msg = '面板已自动贴边 ' + Math.round(r2.width) + '×' + Math.round(r2.height)
      + '（原 ' + Math.round(rect.left) + ',' + Math.round(rect.top) + ' ' + Math.round(rect.width) + '×' + Math.round(rect.height)
      + '｜现坐标 ' + Math.round(r2.left) + ',' + Math.round(r2.top)
      + '｜窗口 ' + vw + '×' + vh + '｜修法 ' + fixedBy
      + '｜html.tf=' + String(tfHtml).slice(0, 60) + '｜body.tf=' + String(tfBody).slice(0, 40) + '）';
    /* ★ v0.83.9（用户 2026-11-30 选「精简」）：降噪 ——
       · 去掉原来那条 15 秒 toastr（每次开面板都弹，太吵；修复成功后面板本来就看得见，不再需要它兜底）；
       · 控制台改成**每次页面加载只报一次**，保留证据（手机上看不见面板时仍能在日志里找到这行原始数据）。
       自愈逻辑本身一行没动 —— 它才是「手机上能看见面板」的原因。 */
    /* ★ v0.85.0：把结果留在全局，供面板自检读取（手机上看不到控制台时也能查）。 */
    try {
      globalThis.__gmEdgeLast = {
        fixedBy: fixedBy, vw: vw, vh: vh,
        tfHtml: String(tfHtml).slice(0, 60), tfBody: String(tfBody).slice(0, 40),
        at: Date.now(),
      };
    } catch (eG) {}
    try {
      /* ★ v0.85.0：进 Top Layer 这条**每次都报**（它罕见、且会盖住外部下拉菜单，
         是这个 bug 的唯一现场证据）；其余修法仍按 v0.83.9 的约定每次加载只报一次。 */
      if (fixedBy === 'toplayer') {
        console.warn('[GM引擎][移动兜底] ' + msg + '｜⚠ 本次进了 Top Layer（会盖住外部下拉/菜单）');
      } else if (globalThis.__gmEdgeOnce !== true) {
        globalThis.__gmEdgeOnce = true;
        console.warn('[GM引擎][移动兜底] ' + msg);
      }
    } catch (e3) {}
    return { ok: false, rect, fixed: r2, vw, vh, tfHtml, tfBody, fixedBy };
  } catch (e) { return null; }
}

/* ══════════ 多入口（v0.65.0）══════════
   三个入口，**都是开/关切换**（v0.65.3 起；之前只能开、关不掉）：
   · 输入框上方的脚本按钮（默认开）—— 酒馆助手原生按钮，用 visible 控制
   · 魔杖菜单项（默认常开）—— 轮询 #extensionsMenu，注入一条 list-group-item
   · 悬浮球（默认关）—— 挂 documentElement（不是 body，避免主题 transform 把 fixed 推走），
     位置存 localStorage（跨设备同步会跑到屏幕外，这是踩过的坑）
   全局变量：gm_entry_btn / gm_entry_menu / gm_entry_orb / gm_orb_size / gm_orb_opacity */
const GM_ORB_POS_KEY = 'gmplug_orb_pos';
// v0.66.1：menu 已固定常开（防锁死），这里不再当开关用
const GM_ENTRY_DEF = { btn: false, orb: true };

function gmUiEntryCfg() {
  let g = {};
  try { g = gmGlobRead() || {}; } catch (e) {}
  const on = function (k, dflt) { const v = g['gm_entry_' + k]; return (v === undefined) ? dflt : (v === true); };
  const num = function (k, dflt, lo, hi) {
    const v = Number(g[k]);
    return (isFinite(v) && v > 0) ? Math.min(hi, Math.max(lo, v)) : dflt;
  };
  return {
    btn: on('btn', GM_ENTRY_DEF.btn),
    // ★ v0.65.1：魔杖菜单项**常开、不可关**（用户：①防锁死 ②最不容易被美化影响）。
    //   所以这里写死 true，不再读 gm_entry_menu。
    menu: true,
    orb: on('orb', GM_ENTRY_DEF.orb),
    orbSize: num('gm_orb_size', 46, 32, 80),
    orbOpacity: num('gm_orb_opacity', 70, 20, 100),
  };
}

// 统一入口：设置页改完 / 启动时都调它
function gmUiApplyEntries() {
  const c = gmUiEntryCfg();
  const NAME = 'GM调度台';
  const want = c.btn !== false;
  try {
    // ★ v0.65.2 修 bug：appendInexistentScriptButtons 只追加**不存在**的按钮
    //   （源码 `_appendInexistentScriptButtons` 里 `filter(b => !buttons.some(x => x.name === b.name))`），
    //   对"已存在"的按钮传 visible:false 会被整条跳过 → 勾选无效。
    //   要改已有按钮的 visible，必须用 updateScriptButtonsWith / replaceScriptButtons。
    if (typeof updateScriptButtonsWith === 'function') {
      updateScriptButtonsWith(function (bs) {
        const arr = Array.isArray(bs) ? bs.slice() : [];
        const i = arr.findIndex(function (b) { return b && b.name === NAME; });
        if (i >= 0) { arr[i] = Object.assign({}, arr[i], { visible: want }); }
        else { arr.push({ name: NAME, visible: want }); }
        return arr;
      });
    } else if (typeof replaceScriptButtons === 'function' && typeof getScriptButtons === 'function') {
      const arr = (getScriptButtons() || []).map(function (b) {
        return (b && b.name === NAME) ? Object.assign({}, b, { visible: want }) : b;
      });
      replaceScriptButtons(arr);
    } else if (typeof appendInexistentScriptButtons === 'function') {
      // 兜底：老版本只有这个 API，至少保证按钮存在
      appendInexistentScriptButtons([{ name: NAME, visible: want }]);
    }
  } catch (e) { console.warn('[GM引擎] 脚本按钮显隐失败：', e); }
  gmUiSyncMenu(c.menu);
  gmUiSyncOrb(c.orb);
}

/* ── 魔杖菜单项 ── */
function gmUiSyncMenu(on) {
  const MENU_ID = 'gmplug-mi';
  const getDoc = function () {
    try {
      if (typeof document === 'undefined') { return null; }   // v0.66.1：node 里跑整段脚本时没有 DOM
      return (window.parent && window.parent.document) || document;
    } catch (e) { return null; }
  };
  const remove = function () {
    const d = getDoc();
    const el = d && d.getElementById(MENU_ID);
    if (el) {
      const wrap = el.closest ? el.closest('.extension_container') : null;
      const t = wrap || el;
      if (t.remove) { t.remove(); } else if (t.parentNode) { t.parentNode.removeChild(t); }
    }
  };
  if (!on) { remove(); return; }
  const d = getDoc();
  if (!d) { return; }
  // ★ v0.66.1：非酒馆环境直接跳过（测试里 new Function 跑整段脚本时会走到这里，
  //   菜单永远不存在 → 轮询 60×500ms 把进程挂住 30 秒，让整个测试套变慢 3.5 分钟）。
  try {
    if (typeof SillyTavern === 'undefined' || !SillyTavern || typeof SillyTavern.getContext !== 'function') {
      return;
    }
  } catch (e) { return; }
  let tries = 0;
  const tick = function () {
    try {
      // ★ v0.69.9：已存在的菜单项如果**不是我这轮建的**，说明是旧脚本留下的
      //   （它的 click 监听器属于已被销毁的 iframe）→ 删掉重建，而不是直接 return。
      const exist0 = d.getElementById(MENU_ID);
      if (exist0) {
        if (gmUiIsMine(exist0)) { return; }
        console.log('[GM引擎] 发现旧脚本留下的菜单项 → 删掉重建（原监听器已失效）');
        remove();
      }
      const menu = d.getElementById('extensionsMenu');
      if (!menu) {
        if (++tries > 20) { console.warn('[GM引擎] 魔杖菜单没出现，放弃注入菜单项'); return; }
        setTimeout(tick, 500);
        return;
      }
      const wrap = d.createElement('div');
      wrap.className = 'extension_container interactable';
      wrap.setAttribute('tabindex', '0');
      const a = d.createElement('a');
      a.id = MENU_ID;
      gmUiStamp(a);
      a.className = 'list-group-item';
      a.href = '#';
      a.title = 'GM 调度台';
      a.innerHTML = '<i class="fa-solid fa-dice-d20"></i><span>GM 调度台</span>';
      a.addEventListener('click', function (e) {
        try { e.preventDefault(); } catch (err) {}
        try { const m = d.getElementById('extensionsMenu'); if (m) { m.style.display = 'none'; m.classList.remove('open'); } } catch (err) {}
        gmUiToggle();
      });
      wrap.appendChild(a);
      menu.appendChild(wrap);
      console.log('[GM引擎] 已注入魔杖菜单项');
    } catch (e) { console.warn('[GM引擎] 注入菜单项失败：', e); }
  };
  tick();
}

/* ── 悬浮球 ── */
let __gmOrbDrag = null;
let __gmOrbHover = false;
function gmUiSyncOrb(on) {
  const getDoc = function () {
    try {
      if (typeof document === 'undefined') { return null; }   // v0.66.1：node 里跑整段脚本时没有 DOM
      return (window.parent && window.parent.document) || document;
    } catch (e) { return null; }
  };
  const d = getDoc();
  if (!d) { return; }
  const ORB_ID = 'gmplug-orb';
  const old = d.getElementById(ORB_ID);
  if (!on) { if (old) { if (old.remove) { old.remove(); } else if (old.parentNode) { old.parentNode.removeChild(old); } } return; }
  // ★ v0.69.9：旧脚本留下的球（监听器在已销毁的 iframe 里）→ 删掉重建；我这轮的 → 只更新主题与位置。
  if (old) {
    if (!gmUiIsMine(old)) {
      console.log('[GM引擎] 发现旧脚本留下的悬浮球 → 删掉重建（原监听器已失效）');
      gmUiKill(old);
    } else {
      try { old.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
      gmUiPlaceOrb(old);
      try { gmOrbEventState(null); } catch (eS) {}
      return;
    }
  }

  try { gmUiInjectCss(d); } catch (e) {}
  const c = gmUiEntryCfg();
  const orb = d.createElement('div');
  orb.id = ORB_ID;
  gmUiStamp(orb);
  orb.title = 'GM 调度台（拖动可移动；贴边自动收起）';
  // v0.69.6：单色骰子 emoji → 矢量图标（D20 六边形轮廓 + 中心四角星芒）。
  //   用 stroke=currentColor，颜色由 #gmplug-orb 的 color(=--accTxt) 决定，自动跟主题走。
  orb.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<polygon points="12 2 20.66 7 20.66 17 12 22 3.34 17 3.34 7 12 2" />'
    + '<line x1="12" y1="2" x2="12" y2="6.5" />'
    + '<line x1="20.66" y1="17" x2="16.8" y2="14.8" />'
    + '<line x1="3.34" y1="17" x2="7.2" y2="14.8" />'
    + '<path class="event-sparkle" d="M12 7.5 C12 10.5 13.5 12 16.5 12 C13.5 12 12 13.5 12 16.5 C12 13.5 10.5 12 7.5 12 C10.5 12 12 10.5 12 7.5 Z" />'
    + '</svg>';
  try { orb.setAttribute('data-theme', gmUiThemeName()); } catch (e) {}
  orb.style.cssText = 'position:fixed;z-index:' + ((typeof GM_Z !== 'undefined' && GM_Z.orb) ? GM_Z.orb : 2147483001) + ';display:flex;align-items:center;justify-content:center;'
    + 'border-radius:50%;cursor:pointer;user-select:none;touch-action:none;'
    + 'font-size:19px;'
    + 'width:' + c.orbSize + 'px;height:' + c.orbSize + 'px;opacity:' + (c.orbOpacity / 100);
  // 挂 documentElement：主题给 body 加 transform 时，body 内的 fixed 会相对文档定位（踩过）
  (d.documentElement || d.body).appendChild(orb);
  gmUiPlaceOrb(orb);
  try { gmOrbEventState(null); } catch (eO) {}

  const slop = 6;
  let sx = 0, sy = 0, baseX = 0, baseY = 0, moved = 0;
  orb.addEventListener('pointerdown', function (e) {
    try {
      __gmOrbDrag = { id: e.pointerId };
      sx = e.clientX; sy = e.clientY; moved = 0;
      const r = orb.getBoundingClientRect();
      baseX = r.left; baseY = r.top;
      try { orb.setPointerCapture(e.pointerId); } catch (err) {}
      orb.style.opacity = '1';
      e.preventDefault();
    } catch (err) {}
  });
  orb.addEventListener('pointermove', function (e) {
    if (!__gmOrbDrag || __gmOrbDrag.id !== e.pointerId) { return; }
    const dx = e.clientX - sx, dy = e.clientY - sy;
    moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    if (moved <= slop) { return; }
    const w = orb.offsetWidth || c.orbSize, h = orb.offsetHeight || c.orbSize;
    // ★ v0.65.1：视口必须取【主页面】的窗口。脚本跑在 iframe 里，window.innerWidth 是 iframe 的宽度
    //   → 球被夹在左侧、拖不过去（用户实测）。d.defaultView 才是球所在文档的窗口。
    const win = (d.defaultView) || window;
    const vw = win.innerWidth || 400, vh = win.innerHeight || 800;
    const x = Math.min(Math.max(0, baseX + dx), Math.max(0, vw - w));
    const y = Math.min(Math.max(0, baseY + dy), Math.max(0, vh - h));
    orb.style.left = x + 'px';
    orb.style.top = y + 'px';
    orb.style.right = 'auto';
    orb.style.bottom = 'auto';
    orb.style.transform = 'translateX(0)';
  });
  const end = function (e) {
    try {
      if (!__gmOrbDrag || __gmOrbDrag.id !== e.pointerId) { return; }
      const wasDrag = moved > slop;
      __gmOrbDrag = null;
      const cc = gmUiEntryCfg();
      orb.style.opacity = String(cc.orbOpacity / 100);
      if (wasDrag) {
        /* ★ v0.90.0：松手时距左右边 ≤56px → 吸附；否则自由位置。
           和「本轮事件」徽标同一套（柏宝书 FloatingOrb 的 dock 约定）。 */
        const win = (d.defaultView) || window;
        const vw = win.innerWidth || 400;
        const r = orb.getBoundingClientRect();
        let dock = 'none';
        if (r.left <= 56) { dock = 'left'; }
        else if ((vw - r.right) <= 56) { dock = 'right'; }
        __gmOrbHover = false;
        gmUiSaveOrbPos(orb, dock);
        gmUiPlaceOrb(orb);
      } else {
        __gmOrbHover = false;
        gmUiPlaceOrb(orb);
        gmUiToggle();
      }
    } catch (err) {}
  };
  orb.addEventListener('pointerup', end);
  orb.addEventListener('pointercancel', end);
  orb.addEventListener('pointerenter', function () {
    try { __gmOrbHover = true; gmUiPlaceOrb(orb); } catch (e) {}
  });
  orb.addEventListener('pointerleave', function () {
    try {
      __gmOrbHover = false;
      if (!__gmOrbDrag) { gmUiPlaceOrb(orb); }
      const cc = gmUiEntryCfg(); orb.style.opacity = String(cc.orbOpacity / 100);
    } catch (e) {}
  });
  // 换屏/旋转后夹回可视范围（监听主页面的 resize，不是脚本 iframe 的）
  try {
    const win = (d.defaultView) || window;
    /* ★ v0.71.3：重建悬浮球前先摘掉上一次挂的 resize 监听。
       原来用的是匿名函数，摘不掉 → 每次重建（切聊天/脚本重载/旧脚本残留清理）
       就往主页面再挂一个，只增不减。功能不受影响，但长时间开着会积一堆。 */
    try { if (win.__gmOrbResize) { win.removeEventListener('resize', win.__gmOrbResize); } } catch (e0) {}
    win.__gmOrbResize = function () { try { gmUiPlaceOrb(orb); } catch (e) {} };
    win.__gmOrbResizeRun = GM_RUN;
    win.addEventListener('resize', win.__gmOrbResize);
  } catch (e) {}
  console.log('[GM引擎] 已挂载悬浮球');
}

/* v0.69.6：悬浮球「事件触发态」——
   引擎正把随机事件推给酒馆时调用一次：外圈呼吸光晕（跟随主题色）+ 星芒缓慢旋转放大。
   纯视觉提示，失败一律静默（不能在注入链路上抛错）。 */
function gmOrbFlash() {
  try {
    let d = null;
    try { d = (typeof document === 'undefined') ? null : ((window.parent && window.parent.document) || document); } catch (e) {}
    if (!d || typeof d.getElementById !== 'function') { return false; }
    const orb = d.getElementById('gmplug-orb');
    if (!orb || !orb.classList) { return false; }
    orb.classList.remove('is-triggering');
    try { void orb.offsetWidth; } catch (e) {}   // 强制重排，让动画能重放
    orb.classList.add('is-triggering');
    try { clearTimeout(globalThis.__gmOrbFlashT); } catch (e) {}
    globalThis.__gmOrbFlashT = setTimeout(function () {
      try { orb.classList.remove('is-triggering'); } catch (e) {}
    }, 3500);
    return true;
  } catch (e) { return false; }
}
try { globalThis.gmOrbFlash = gmOrbFlash; } catch (e) {}

/* ★ v0.90.0：悬浮球的「事件两态」——
   · 抽到新事件的那一下：is-event-hit（强闪 2.6s，亮度/缩放）
   · 占用锁期间：is-event-live（低饱和主题色描边 + 常亮小光点）
   数据只读引擎状态（占用），不依赖模型输出；空轮/事件结束自动熄灭。
   pick 只在「新抽到/强制注入」时非空；后续轮 pick=null，靠 占用.剩余>0 保持常亮。 */
function gmOrbEventState(pick) {
  try {
    let d = null;
    try { d = (typeof document === 'undefined') ? null : ((window.parent && window.parent.document) || document); } catch (e) {}
    if (!d || typeof d.getElementById !== 'function') { return false; }
    const orb = d.getElementById('gmplug-orb');
    if (!orb || !orb.classList) { return false; }
    let tree = {};
    try { tree = gmRead() || {}; } catch (e2) {}
    const oc = tree.事件调度 && tree.事件调度.占用;
    /* ★ v0.92.0：事件中 = 占用锁未清 OR 余韵锁未走完。
       余韵锁是「事件演完但还在余波里」，也算正在干活；两把锁都归零才安静。 */
    const quiet = (typeof gmQuietLeft === 'function') ? Number(gmQuietLeft(tree)) || 0 : 0;
    const live = !!pick || !!(oc && Number(oc.剩余) > 0) || quiet > 0;
    try { orb.classList.toggle('is-event-live', live); } catch (e3) {}
    try { orb.setAttribute('data-event', live ? '1' : '0'); } catch (e4) {}
    if (pick && live) {
      try { clearTimeout(globalThis.__gmOrbHitT); } catch (e5) {}
      try { orb.classList.remove('is-event-hit'); } catch (e6) {}
      try { void orb.offsetWidth; } catch (e7) {}
      try { orb.classList.add('is-event-hit'); } catch (e8) {}
      globalThis.__gmOrbHitT = setTimeout(function () {
        try { orb.classList.remove('is-event-hit'); } catch (e9) {}
      }, 2600);
    } else if (!live) {
      try { clearTimeout(globalThis.__gmOrbHitT); } catch (e10) {}
      try { orb.classList.remove('is-event-hit'); } catch (e11) {}
    }
    return true;
  } catch (e) { return false; }
}
try { globalThis.gmOrbEventState = gmOrbEventState; } catch (e) {}

function gmUiLoadOrbPos() {
  try {
    const raw = localStorage.getItem(GM_ORB_POS_KEY);
    if (!raw) { return null; }
    const p = JSON.parse(raw);
    if (p && isFinite(p.x) && isFinite(p.y)) {
      const dock = (p.dock === 'left' || p.dock === 'right') ? p.dock : 'none';
      return { x: Number(p.x), y: Number(p.y), dock: dock };
    }
  } catch (e) {}
  return null;
}
function gmUiSaveOrbPos(orb, dock) {
  try {
    const r = orb.getBoundingClientRect();
    localStorage.setItem(GM_ORB_POS_KEY, JSON.stringify({
      x: Math.round(r.left), y: Math.round(r.top),
      dock: (dock === 'left' || dock === 'right') ? dock : 'none',
    }));
  } catch (e) {}
}
// 定位：有存过就按存的（并夹进视口），没存过默认右下；靠边时只露一条
function gmUiPlaceOrb(orb) {
  try {
    const doc = (orb.ownerDocument) || ((window.parent && window.parent.document) || document);
    const win = (doc && doc.defaultView) || window;   // 主页面窗口，不是脚本 iframe
    const w = orb.offsetWidth || 46, h = orb.offsetHeight || 46;
    const vw = win.innerWidth || 400, vh = win.innerHeight || 800;
    let p = gmUiLoadOrbPos();
    if (!p) { p = { x: vw - w - 14, y: Math.round(vh * 0.62), dock: 'none' }; }
    try { orb.setAttribute('data-dock', p.dock || 'none'); } catch (eD) {}
    if (p.dock === 'left' || p.dock === 'right') {
      const y = Math.min(Math.max(0, p.y), Math.max(0, vh - h));
      orb.style.top = y + 'px';
      orb.style.bottom = 'auto';
      orb.style.left = (p.dock === 'left') ? '0px' : 'auto';
      orb.style.right = (p.dock === 'right') ? '0px' : 'auto';
      /* 球的直径 32~80，留 42%（约 13~34px）作为可点的边；
         hover / 拖动时展开（__gmOrbHover）。 */
      const sliver = Math.max(13, Math.round(w * 0.42));
      if (__gmOrbHover) {
        orb.style.transform = 'translateX(0)';
      } else if (p.dock === 'right') {
        orb.style.transform = 'translateX(calc(100% - ' + sliver + 'px))';
      } else {
        orb.style.transform = 'translateX(calc(-100% + ' + sliver + 'px))';
      }
    } else {
      const x = Math.min(Math.max(0, p.x), Math.max(0, vw - w));
      const y = Math.min(Math.max(0, p.y), Math.max(0, vh - h));
      orb.style.left = x + 'px';
      orb.style.top = y + 'px';
      orb.style.right = 'auto';
      orb.style.bottom = 'auto';
      orb.style.transform = 'translateX(0)';
    }
  } catch (e) {}
}

/* ══════════ 本轮事件徽标（v0.89.1） ══════════
   用户 B 的边界：模型拿到了事件却没演，用户从聊天界面看不出来抽到了什么（美化面板靠模型自己写）。
   这里给一个**引擎真值**的小条：核对本轮注入与当前页快照，不依赖模型输出、不改消息。
   · 贴边后点一下只展开/收起（v0.94.2：不再作为面板入口）
   · 不显示事件 ID（用户要求：哈希 ID 又长又没意义）
   · 默认关；设置页「主题与入口」可开；每台设备各存各的（localStorage）
   ★ v0.89.1（用户 2026-12-04）：可以像悬浮球一样拖动 + 贴边自动收起。
     实现照柏宝书 ST-BaiBai-Book 的 FloatingOrb（bbs.orb.pos.v1）：
       dock: left/right/none；位置存 localStorage；松手时距边 ≤56px 吸附；
       贴边时只露 26px（长条裁切），hover/拖动时展开；resize 重新夹取。
     为什么是 26px 而不是柏宝书的 58%：徽标是长条（宽 200~390px），
     按百分比会露出大半个条，按像素只留一条可点的边。 */
const GM_BADGE_ID = 'gmplug-turnbadge';
const GM_BADGE_ON_KEY = 'gm_badge_on';
const GM_BADGE_POS_KEY = 'gm_badge_pos_v1';
const GM_BADGE_DOCK_DIST = 56;
const GM_BADGE_SLIVER = 26;
let __gmBadgeState = null;
let __gmBadgeHover = false;
let __gmBadgePinned = false;
let __gmBadgeDrag = null;
function gmBadgeOn() {
  /* ★ v0.94.6：默认关；只有用户显式打开过（存 '1'）才显示。 */
  try { return localStorage.getItem(GM_BADGE_ON_KEY) === '1'; } catch (e) { return false; }
}
function gmBadgeSet(on) {
  try { localStorage.setItem(GM_BADGE_ON_KEY, on ? '1' : '0'); } catch (e) {}
  gmBadgeSync();
}
function gmBadgeLoadPos() {
  try {
    const raw = localStorage.getItem(GM_BADGE_POS_KEY);
    if (!raw) { return null; }
    const o = JSON.parse(raw);
    if (o && (o.dock === 'left' || o.dock === 'right' || o.dock === 'none')) {
      return { dock: o.dock, x: (o.x == null ? null : Number(o.x)), y: (o.y == null ? null : Number(o.y)) };
    }
  } catch (e) {}
  return null;
}
function gmBadgeSavePos() {
  try { localStorage.setItem(GM_BADGE_POS_KEY, JSON.stringify(__gmBadgeState)); } catch (e) {}
}
function gmBadgeApply(el) {
  try {
    const d = el.ownerDocument || document;
    const win = (d && d.defaultView) || window;
    const vw = win.innerWidth || 400, vh = win.innerHeight || 800;
    const w = el.offsetWidth || 180, h = el.offsetHeight || 30;
    const st = __gmBadgeState || { dock: 'none', x: null, y: null };
    __gmBadgeState = st;
    const maxY = Math.max(4, vh - h - 4);
    if (st.y == null) { st.y = Math.max(4, vh - h - 96); }
    st.y = Math.min(Math.max(4, Number(st.y) || 0), maxY);
    el.style.top = st.y + 'px';
    el.style.bottom = 'auto';
    if (st.dock === 'none') {
      const maxX = Math.max(4, vw - w - 4);
      if (st.x == null) { st.x = Math.max(4, vw - w - 10); }
      st.x = Math.min(Math.max(4, Number(st.x) || 0), maxX);
      el.style.left = st.x + 'px';
      el.style.right = 'auto';
      el.style.transform = 'translateX(0)';
    } else {
      if (st.dock === 'right') { el.style.left = 'auto'; el.style.right = '0px'; }
      else { el.style.left = '0px'; el.style.right = 'auto'; }
      const hide = !__gmBadgeHover && !__gmBadgePinned;
      if (st.dock === 'right') {
        el.style.transform = hide ? ('translateX(calc(100% - ' + GM_BADGE_SLIVER + 'px))') : 'translateX(0)';
      } else {
        el.style.transform = hide ? ('translateX(calc(-100% + ' + GM_BADGE_SLIVER + 'px))') : 'translateX(0)';
      }
    }
  } catch (e) {}
}
function gmBadgeBind(el) {
  if (el.__gmBadgeBound) { return; }
  el.__gmBadgeBound = true;
  el.addEventListener('pointerenter', function () { __gmBadgeHover = true; gmBadgeApply(el); });
  el.addEventListener('pointerleave', function () { __gmBadgeHover = false; gmBadgeApply(el); });
  el.addEventListener('pointerdown', function (e) {
    try {
      const r = el.getBoundingClientRect();
      __gmBadgeDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: 0, baseX: r.left, baseY: r.top };
      __gmBadgeHover = true;
      el.style.transition = 'none';
      try { el.setPointerCapture(e.pointerId); } catch (e2) {}
      e.preventDefault();
    } catch (e3) {}
  });
  el.addEventListener('pointermove', function (e) {
    const g = __gmBadgeDrag;
    if (!g || g.id !== e.pointerId) { return; }
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    g.moved = Math.max(g.moved, Math.abs(dx) + Math.abs(dy));
    if (g.moved <= 6) { return; }
    const d = el.ownerDocument || document;
    const win = (d && d.defaultView) || window;
    const vw = win.innerWidth || 400, vh = win.innerHeight || 800;
    const w = el.offsetWidth || 180, h = el.offsetHeight || 30;
    __gmBadgeState = __gmBadgeState || { dock: 'none', x: null, y: null };
    __gmBadgeState.dock = 'none';
    __gmBadgePinned = false;
    __gmBadgeState.x = Math.min(Math.max(0, g.baseX + dx), Math.max(0, vw - w));
    __gmBadgeState.y = Math.min(Math.max(0, g.baseY + dy), Math.max(0, vh - h));
    gmBadgeApply(el);
  });
  const finish = function (e) {
    const g = __gmBadgeDrag;
    if (!g || (e && e.pointerId !== undefined && g.id !== e.pointerId)) { return; }
    __gmBadgeDrag = null;
    el.style.transition = '';
    try {
      const d = el.ownerDocument || document;
      const win = (d && d.defaultView) || window;
      const vw = win.innerWidth || 400, vh = win.innerHeight || 800;
      const h = el.offsetHeight || 30;
      if (g.moved <= 6) {
        __gmBadgeHover = false;
        /* ★ v0.94.2（用户 2026-12-04）：徽标不再作为面板入口 ——
           贴边时点一下只展开/收起，不弹面板；不贴边时点一下不做任何事。 */
        if (__gmBadgeState && __gmBadgeState.dock !== 'none') {
          __gmBadgePinned = !__gmBadgePinned;
        } else {
          __gmBadgePinned = false;
        }
        gmBadgeApply(el);
        return;
      }
      const r = el.getBoundingClientRect();
      const distL = r.left, distR = vw - r.right;
      if (distL <= GM_BADGE_DOCK_DIST) { __gmBadgeState.dock = 'left'; }
      else if (distR <= GM_BADGE_DOCK_DIST) { __gmBadgeState.dock = 'right'; }
      else { __gmBadgeState.dock = 'none'; __gmBadgeState.x = r.left; }
      __gmBadgeState.y = Math.min(Math.max(0, r.top), Math.max(0, vh - h));
      __gmBadgeHover = false;
      __gmBadgePinned = false;
      gmBadgeSavePos();
      gmBadgeApply(el);
    } catch (e4) {}
  };
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel', finish);
  el.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); gmBadgeTogglePeek(); }
  });
}
function gmBadgeShort(s, n) {
  let t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (!t) { return ''; }
  const cap = n || 26;
  return t.length > cap ? (t.slice(0, cap) + '…') : t;
}
function gmBadgeCleanText(s) {
  return String(s == null ? '' : s)
    .replace(/（(?:标签|尺度[·参考]?|基调)[：:][\s\S]*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}
// 只展示当前生成或末条助手回复的选中页。不能从全局占用、上一轮锁定反推本页。
function gmBadgeTurn(t, phase) {
  const ev = t.事件 || t.推送占用;
  const name = gmBadgeShort(gmBadgeCleanText(ev?.t), 9) || ev?.bucket || '事件';
  const k = t.推送占用 && !t.事件 ? '持续事件' : '本轮事件';
  const missing = phase==='missing';
  const suffix = missing ? ' · 记录缺失' : '';
  if (t.注入失败) return {k,v:'注入失败'+suffix,warn:true};
  if (t.手册事件===false) {
    return {k,v:(t.抽签状态 || (ev?'未注入事件':'空轮（无外部事件）'))+suffix,warn:missing};
  }
  if (phase==='live' && t.手册事件!==true) return {k,v:'注入情况待确认'};
  if (missing) return {k,v:t.手册事件===true?'已注入，记录缺失 · '+name:'记录缺失，无法确认',warn:true};
  if (phase==='live') return {k,v:'已注入 · '+name,live:true};
  if (!ev && t.手册事件!==true) return {k,v:'已记录 · 注入情况未知'};
  const left = Number(t.推送占用?.剩余);
  return {k,v:'已记录 · '+(left>0?'剩 '+left+' 轮 · ':'')+name,live:true};
}
function gmBadgeData() {
  const unknown = {k:'本轮事件',v:'记录缺失，无法确认',warn:true};
  try {
    const chat=gmAiCtx()?.chat;
    if (!Array.isArray(chat)) return unknown;
    const stamp=gmRContext().stamp, g=gmGeneration;
    if (g?.stopped && g.stamp===stamp) return {k:'本轮事件',v:'生成已停止'};
    if (g && !g.closed && !g.received && g.stamp===stamp) {
      if (g.badgeEnded) return unknown;
      if (g.receipt) return gmBadgeTurn(g.receipt.draw,'live');
      return {k:'本轮事件',v:g.type==='continue'?'续写中':g.ready?'无法确认注入':'准备生成'};
    }
    let id=chat.length-1;
    while (id>=0 && (gmIsSysMsg(chat[id]) || gmIsUserMsg(chat[id]))) id--;
    if (id<0) return {k:'本轮事件',v:'等待生成'};
    const m=chat[id], page=gmPageOf(m), r=gmPendingFloor;
    const expected=r && r.id===id && gmReceiptBound(r) ? r.pages.get(page) : null;
    const slot=m.variables?.[page]?.gm_turn;
    if (slot!=null) {
      const t=getVariables({type:'message',message_id:id})?.gm_turn;
      if (!t || !gmTurnVerdict(t,m,id,page).ok) return unknown;
      return gmBadgeTurn(t,'saved');
    }
    if (expected && gmSameDates(r,m) && (!m.swipe_info?.[page] || gmSameDates(r,m.swipe_info[page])) &&
        m.mes?.trim() && m.mes!=='...') return gmBadgeTurn(expected,'missing');
  } catch {}
  return unknown;
}
function gmBadgeTogglePeek() {
  try {
    if (!__gmBadgeState || __gmBadgeState.dock === 'none') { return; }
    __gmBadgePinned = !__gmBadgePinned;
    let d = null;
    try { d = (window.parent && window.parent.document) || document; } catch (e) {}
    const el = d && d.getElementById ? d.getElementById(GM_BADGE_ID) : null;
    if (el) { gmBadgeApply(el); }
  } catch (e) {}
}
function gmBadgeSync() {
  let d = null;
  try { d = (window.parent && window.parent.document) || document; } catch (e) { return; }
  if (!d || !d.documentElement) { return; }
  let el = null;
  try { el = d.getElementById(GM_BADGE_ID); } catch (e) {}
  if (!gmBadgeOn()) {
    if (el) { try { el.remove(); } catch (e2) {} }
    return;
  }
  if (el && !gmUiIsMine(el)) { try { gmUiKill(el); } catch (e3) {} el = null; }
  if (!el) {
    el = d.createElement('div');
    el.id = GM_BADGE_ID;
    gmUiStamp(el);
    el.style.cssText = 'position:fixed;left:0;top:0;'
      + 'z-index:' + ((typeof GM_Z !== 'undefined' && GM_Z.panel) ? (GM_Z.panel - 1) : 2147482999) + ';'
      + 'max-width:min(74vw,390px);display:flex;gap:6px;align-items:center;'
      + 'padding:5px 10px;border-radius:999px;font-size:11px;line-height:1.35;cursor:pointer;'
      + 'background:var(--SmartThemeBlurTintColor,#1b1b1f);color:var(--SmartThemeBodyColor,#ddd);'
      + 'border:1px solid var(--SmartThemeBorderColor,#6666);box-shadow:0 4px 14px rgba(0,0,0,.35);'
      + 'user-select:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;touch-action:none;'
      + 'transition:transform .18s ease, opacity .2s ease;will-change:transform;';
    el.title = '已注入表示已提交给酒馆，已记录表示本页有快照。\n拖动可移动；贴边会自动收起；贴边后点一下展开/收起';
    (d.documentElement || d.body).appendChild(el);
    gmBadgeBind(el);
  }
  const data = gmBadgeData();
  const esc = function (x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };
  el.innerHTML = '<span style="opacity:.6;flex:none">' + esc(data.k) + '</span>'
    + '<span style="overflow:hidden;text-overflow:ellipsis;' + (data.warn ? 'color:var(--SmartThemeEmColor,#e0b050)' : '') + '">' + esc(data.v) + '</span>';
  el.style.display = 'flex';
  if (!__gmBadgeState) { __gmBadgeState = gmBadgeLoadPos() || { dock: 'none', x: null, y: null }; }
  gmBadgeApply(el);
  try {
    const win = (d.defaultView) || window;
    if (!win.__gmBadgeResize || win.__gmBadgeResizeRun !== GM_RUN) {
      // 旧一轮脚本留下的句柄（或新脚本接手）：先摘掉旧监听，再挂本轮自己的。
      if (typeof win.__gmBadgeResize === 'function') {
        try { win.removeEventListener('resize', win.__gmBadgeResize); } catch (e6) {}
        try { win.removeEventListener('orientationchange', win.__gmBadgeResize); } catch (e7) {}
      }
      win.__gmBadgeResize = function () { try { gmBadgeRefresh(); } catch (e) {} };
      win.__gmBadgeResizeRun = GM_RUN;
      win.addEventListener('resize', win.__gmBadgeResize);
      win.addEventListener('orientationchange', win.__gmBadgeResize);
    }
  } catch (e5) {}
}
function gmBadgeRefresh() { try { gmBadgeSync(); } catch (e) {} }
try { globalThis.gmBadgeRefresh = gmBadgeRefresh; } catch (e) {}
try { globalThis.gmBadgeSet = gmBadgeSet; } catch (e) {}

/* ══════════ 事件委派（v0.67.0）══════════
   把 134 处内联 onclick/onchange/oninput 换成 data-gm-* 属性，面板根部只挂 3 个监听器。
   属性约定：
     data-gm-click="函数名"（也可 "fn1|fn2" 一次连调两个）
     data-gm-change / data-gm-input 同理
     data-gm-a0 / a1 / … = 参数；@this=元素本身，@value=el.value，@checked=el.checked，其余按字符串
   为什么值得做：① 一处拦截 → 以后加二次确认/埋点只改这里；② 不再依赖"函数挂在全局"；
   ③ 重渲染后不会丢绑定（监听在根节点，不随子节点重建）。 */
function gmUiDispatch(ev) {
  try {
    const t = ev && ev.target;
    if (!t || typeof t.closest !== 'function') { return; }
    const key = 'data-gm-' + ev.type;   // click / change / input
    const el = t.closest('[' + key + ']');
    if (!el) { return; }
    const names = String(el.getAttribute(key) || '').split('|').filter(Boolean);
    if (!names.length) { return; }
    const args = [];
    for (let i = 0; ; i++) {
      const a = el.getAttribute('data-gm-a' + i);
      if (a === null) { break; }
      if (a === '@this') { args.push(el); }
      else if (a === '@value') { args.push(el.value); }
      else if (a === '@checked') { args.push(el.checked === true); }
      // ★ v0.69.7：要数字就显式写 @num:4，不再「看着像数字就自动转」。
      //   为什么改：标签名 / 池名完全可能是 "996" 这种纯数字；自动转成数字 996 之后，
      //   库里存的是字符串 "996" → 严格比较全部失效（删不掉、选不上），而且**一点声音都没有**。
      else if (a.indexOf('@num:') === 0) { args.push(Number(a.slice(5))); }
      else { args.push(a); }
    }
    for (let k = 0; k < names.length; k++) {
      const fn = globalThis[names[k]];
      if (typeof fn !== 'function') {
        console.warn('[GM引擎] 委派找不到函数：' + names[k]);
        continue;
      }
      try { fn.apply(el, k === 0 ? args : []); }
      catch (err) { console.warn('[GM引擎] 委派执行失败：' + names[k], err); }
    }
  } catch (e) { console.warn('[GM引擎] 委派分发异常：', e); }
}

/* ★ v0.69.7：委派从「只绑面板」改成「绑整份文档（捕获阶段）」。
   为什么改：弹窗（#gmplug-evform / #gmplug-pooledit / #gmplug-randsuper / #gmplug-omake /
   #gmplug-evimport）都挂在面板外面（documentElement），原来监听只挂在 #gmplug-panel 上 →
   弹窗里的 data-gm-* 按钮事件根本冒不到面板 → 标签加不上、× 删不掉，点了毫无反应。
   改绑文档之后：面板 + 所有弹窗 + 以后新增的浮层都自动覆盖，不用逐个补监听。
   代价：每次点击在捕获阶段跑一次 closest 查询；没有 data-gm-* 立刻返回，可忽略。 */
function gmUiBindDelegation(panel) {
  try {
    let doc = null;
    try { doc = (panel && (panel.ownerDocument || panel.document)) || null; } catch (e0) {}
    if (!doc) {
      try { doc = (window.parent && window.parent.document) || document; } catch (e1) { doc = document; }
    }
    if (!doc) { return; }
    if (panel && panel !== doc) { panel.__gmDelegated = true; }   // 兼容旧判断，避免别处重复绑
    if (doc.__gmDelegated === true && doc.__gmDelegRun === GM_RUN) { return; }   // 我这轮已经绑过
    /* ★ v0.69.9：**先把上一份脚本挂的监听器摘掉**，再挂自己的。
       为什么不用「转发到父窗口」：实测过，旧脚本的 iframe 被酒馆助手销毁后，
       它里面的 `window.parent` 已经不可用 → 转发会退回旧作用域，等于没修（模拟重载实测失败）。
       而 **document 属于页面、跨脚本一直存在**，所以把监听器引用存在 document 上，
       新脚本就能把旧的那条精确 removeEventListener 掉。 */
    try {
      const prev = doc.__gmDelegPrev;
      if (prev && typeof prev === 'function') {
        ['click', 'change', 'input'].forEach(function (t) { doc.removeEventListener(t, prev, true); });
        console.log('[GM引擎] 已摘掉上一份脚本留下的委派监听器（重载后不再有僵尸点击）');
      }
    } catch (ePrev) {}
    const onEvt = function (ev) { try { gmUiDispatch(ev); } catch (e) {} };
    doc.__gmDelegPrev = onEvt;        // 给下一份脚本摘用
    doc.__gmDelegRun = GM_RUN;
    doc.__gmDelegated = true;
    ['click', 'change', 'input'].forEach(function (t) {
      doc.addEventListener(t, onEvt, true);
    });
    console.log('[GM引擎] 事件委派已绑定到整份文档（面板与所有弹窗通用）');
  } catch (e) { console.warn('[GM引擎] 挂事件委派失败：', e); }
}
// 暴露一份到父窗口，方便别的脚本/调试时直接调（不是主要机制）
try { gmUiExposeToParent('__gmDispatch', gmUiDispatch); } catch (e) {}

/* ══════════ v0.69.5 池子拖拽改归类（≡ 手柄）══════════
   为什么用 pointer 事件而不是 HTML5 draggable：
     HTML5 拖放在手机触屏上根本不触发；项目里悬浮球已经用 pointer 做拖拽，这里沿用同一套。
   交互：按住 ≡ 拖到其它故事大类的标题上 → 松手 = 把池子归到那个大类（写 gm_pool_tag）。
   注意：浮标挂 documentElement（面板有 backdrop-filter，会变成 fixed 的包含块，挂在面板里坐标会错）。 */
let __gmPoolDragOn = false;
function gmUiPoolDragBind(panel) {
  try {
    if (!panel) { return; }
    // ★ v0.69.9：与委派同一套 —— 监听器引用存在 panel 上（panel 属于页面），
    //   新脚本先摘掉旧的那条，再挂自己的。不做「转发到父窗口」（旧 iframe 销毁后 parent 已失效）。
    try {
      const prev = panel.__gmPoolPrev;
      if (prev && typeof prev === 'function') {
        panel.removeEventListener('pointerdown', prev, true);
        console.log('[GM引擎] 已摘掉上一份脚本留下的池子拖拽监听器');
      }
    } catch (ePrev) {}
    if (panel.__gmPoolDragBound === true && panel.__gmPoolRun === GM_RUN) { return; }
    const onDown = function (e) { try { gmUiPoolDragDown(e); } catch (err) {} };
    panel.__gmPoolPrev = onDown;
    panel.__gmPoolRun = GM_RUN;
    panel.__gmPoolDragBound = true;
    panel.addEventListener('pointerdown', onDown, true);
  } catch (e) { console.warn('[GM引擎] 挂池子拖拽失败：', e); }
}

function gmUiPoolDragDown(e) {
  try {
    const panel = (e && e.currentTarget) || null;
    const d = (panel && panel.ownerDocument) || (e && e.target && e.target.ownerDocument) || document;
    {
      let grip = null;
      try { grip = (e.target && e.target.closest) ? e.target.closest('.evpool-grip') : null; } catch (err) {}
      if (!grip || __gmPoolDragOn) { return; }
      const poolEl = grip.closest ? grip.closest('[data-pool]') : null;
      if (!poolEl) { return; }
      try { e.preventDefault(); e.stopPropagation(); } catch (err) {}
      __gmPoolDragOn = true;
      const pool = poolEl.getAttribute('data-pool') || '';
      const curTag = poolEl.getAttribute('data-tag') || '';
      const sx = e.clientX, sy = e.clientY;
      const win = (d.defaultView) || window;
      let moved = 0, ghost = null, over = null;

      const makeGhost = function () {
        ghost = d.createElement('div');
        ghost.className = 'gmplug-dragghost';
        ghost.textContent = '移动「' + pool + '」';
        try {
          const cs = win.getComputedStyle(panel);
          const acc = String(cs.getPropertyValue('--acc') || '').trim();
          const onAcc = String(cs.getPropertyValue('--onAcc') || '').trim();
          if (acc) { ghost.style.background = acc; }
          if (onAcc) { ghost.style.color = onAcc; }
        } catch (err) {}
        ghost.style.left = sx + 'px';
        ghost.style.top = sy + 'px';
        d.documentElement.appendChild(ghost);
      };
      const onMove = function (ev) {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
        if (moved <= 8) { return; }
        if (!ghost) { makeGhost(); }
        if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
        let tagEl = null;
        try {
          const under = d.elementFromPoint(ev.clientX, ev.clientY);
          tagEl = (under && under.closest) ? under.closest('.evtag') : null;
        } catch (err) {}
        if (over && over !== tagEl) { try { over.classList.remove('gm-drop-target'); } catch (err) {} }
        over = tagEl;
        if (tagEl) { try { tagEl.classList.add('gm-drop-target'); } catch (err) {} }
      };
      const cleanup = function () {
        try { d.removeEventListener('pointermove', onMove, true); } catch (err) {}
        try { d.removeEventListener('pointerup', onEnd, true); } catch (err) {}
        try { d.removeEventListener('pointercancel', onCancel, true); } catch (err) {}
        if (ghost && ghost.parentNode) { try { ghost.parentNode.removeChild(ghost); } catch (err) {} }
        if (over) { try { over.classList.remove('gm-drop-target'); } catch (err) {} }
        ghost = null; over = null; __gmPoolDragOn = false;
      };
      const onCancel = function () { cleanup(); };
      const onEnd = function () {
        const tagEl = over;
        const wasDrag = moved > 8;
        let targetTag = '';
        try { targetTag = (tagEl && tagEl.getAttribute) ? String(tagEl.getAttribute('data-tag') || '') : ''; } catch (err) {}
        cleanup();
        if (!wasDrag) { return; }                      // 只是点了一下手柄，不算拖动
        if (!targetTag) { gmUiStatus('没有拖到大类标题上，已取消'); return; }
        if (targetTag === curTag) { gmUiStatus('「' + pool + '」本来就在大类「' + targetTag + '」里'); return; }
        try {
          Promise.resolve(gmEvSetPoolTag(pool, targetTag)).then(function (ok) {
            if (ok === false) { gmUiStatus('移动失败（大类名不能为空）'); return; }
            gmUiStatus('已把「' + pool + '」移到大类「' + targetTag + '」');
            console.log('[GM引擎] 拖拽改归类：' + pool + ' → ' + targetTag);
          }).catch(function (err) { console.warn('[GM引擎] 拖动改大类失败：', err); });
        } catch (err) { console.warn('[GM引擎] 拖动改大类失败：', err); }
      };
      d.addEventListener('pointermove', onMove, true);
      d.addEventListener('pointerup', onEnd, true);
      d.addEventListener('pointercancel', onCancel, true);
    }
  } catch (e) { console.warn('[GM引擎] 池子拖拽处理器异常：', e); }
}
// 让旧监听器能找到「最新版」
try { gmUiExposeToParent('__gmPoolDown', gmUiPoolDragDown); } catch (e) {}

/* ── 面板宽度按页自适应（v0.65.2）──
   用户的观察：柏宝书面板宽是因为它整页都是长文本列表；我们是功能控件为主，
   一刀切加宽后「一行只有一个输入框横在中间」很空。
   所以宽度跟着内容走：跑团/设置=操作型→窄；AI写事件=中等；内容页（事件库/标签/编辑）→宽。 */
const GM_PAGE_WIDTH = { 1: 400, 2: 470, 3: 660, 4: 480 };

function gmUiApplyPageWidth(n) {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const panel = r.panel || d.getElementById('gmplug-panel');
    if (!panel) return;
    const want = GM_PAGE_WIDTH[Number(n)] || 400;
    const win = d.defaultView || window;
    const vw = win.innerWidth || 400;
    // 手机（<769）一律贴着屏宽；宽屏才用页级宽度
    const w = (vw < 769) ? (vw - 20) : Math.min(want, vw - 20);
    panel.style.width = w + 'px';
    /* ★ 2026-12-02（两轮修正后的净结果，用户三次反馈）：
       ① 原来的高度是「头部 + 0.7×视口」，与可见高度脱钩 → 上面窄下面宽；
       ② 改成「内容自适应」后，内容少的页会变矮 → 用户：「矮的也别扭」。
       现行：高度【固定】= 可见高度 − 上下间隙；内容多了自己滚，内容少了空白留在面板内。
       · 用 visualViewport.height 而非 100vh：手机 100vh 含地址栏且各机型不同
         （headless 实测 100vh=779 而 innerHeight=844），按它算底部会被工具栏挡住。
       · gap = 面板到屏幕边的距离（手机 10 / 宽屏 16），与「面板内留白」互不干扰。 */
    const vv = win.visualViewport;
    const vh = (vv && vv.height) ? vv.height : win.innerHeight;
    if (vh > 0) {
      const gap = (vw < 769) ? 10 : 16;
      /* ★ v1.0.6：桌面端若用户拖过窗口（存了本机几何），这里不再把高度/位置盖回满屏默认。
         没拖过（或手机端）时仍走原来的满高 + 贴边。 */
      if (!(typeof gmUiWinFit === 'function' && gmUiWinFit(panel))) {
        if (typeof gmUiWinDrop === 'function') gmUiWinDrop(panel);
        panel.style.height = Math.max(320, Math.round(vh - gap * 2)) + 'px';
        panel.style.maxHeight = 'none';
        panel.style.bottom = gap + 'px';
      }
    }
    try { if (typeof gmUiWinEnsureGrip === 'function') gmUiWinEnsureGrip(panel); } catch (eGrip) {}
  } catch (e) {}
}

/* ── v1.0.6：桌面端面板窗口（自由移动 + 拖底边调高度）──────────────────
   · 仅视口宽 >= 769 生效；手机仍保持原来的贴边全宽、整块滚动布局。
    · 拖共梦顶栏 / 旧面板顶栏可移动；拖面板底边的小横条可调高度。
    · 位置与高度存主页面 window.localStorage（每台设备各一份）——不能进
      extension_settings / 聊天变量，否则电脑上的坐标会被同步到手机屏外。
    · 宽度不做手动改变，仍沿用原逻辑按页签自适应（普通 390、事件库浏览 1280）。
    · 没拖过 = 原来的默认（右下贴边、满高）；恢复默认 = 删掉本机这份几何。 */
const GM_WIN_GEOM_KEY = 'gmplug_panel_geom_v1';
const GM_WIN_EDGE = 10;
const GM_WIN_MIN_H = 320;
let __gmWinActiveDrag = null;
let __gmWinMem = null;

function gmUiWinRead(win) {
  let raw = '';
  try { if (win && win.localStorage) raw = win.localStorage.getItem(GM_WIN_GEOM_KEY); } catch (e0) {}
  try {
    if (raw) {
      const o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        const x = Number(o.x), y = Number(o.y), h = Number(o.h);
        if (isFinite(x) && isFinite(y) && isFinite(h)) return { x: x, y: y, h: h };
      }
    }
  } catch (e1) { return null; }
  /* localStorage 不可用/写入被拒（隐私模式、不透明来源、配额）时仍让本次打开期间能拖动；
     恢复默认会同时清掉 __gmWinMem。 */
  return __gmWinMem ? { x: __gmWinMem.x, y: __gmWinMem.y, h: __gmWinMem.h } : null;
}
function gmUiWinWrite(win, g) {
  __gmWinMem = { x: Number(g.x), y: Number(g.y), h: Number(g.h) };
  try {
    if (!win || !win.localStorage) return false;
    win.localStorage.setItem(GM_WIN_GEOM_KEY, JSON.stringify({
      x: Math.round(g.x), y: Math.round(g.y), h: Math.round(g.h)
    }));
    return true;
  } catch (e) { return false; }
}
function gmUiWinForget(win) {
  __gmWinMem = null;
  try { if (win && win.localStorage) win.localStorage.removeItem(GM_WIN_GEOM_KEY); } catch (e) {}
}
/* 事件可能来自共梦 iframe（它的 clientX/Y 相对 iframe 自身视口），统一换算成主页面视口坐标，
   这样同一个拖动里哪怕事件一会儿从 iframe 文档来、一会儿从主页面文档来，位移都一致。 */
function gmUiWinEventPoint(ev, panel) {
  let x = Number(ev.clientX) || 0, y = Number(ev.clientY) || 0;
  try {
    const pwin = panel && panel.ownerDocument && panel.ownerDocument.defaultView;
    let v = ev.view || (ev.target && ev.target.ownerDocument && ev.target.ownerDocument.defaultView);
    for (let n = 0; v && pwin && v !== pwin && n < 8; n++) {
      const fe = v.frameElement;
      if (!fe) break;
      const fr = fe.getBoundingClientRect();
      x += fr.left; y += fr.top;
      v = v.parent;
    }
  } catch (e) {}
  return { x: x, y: y };
}
function gmUiWinMetrics(panel) {
  try {
    const doc = panel && panel.ownerDocument;
    const win = (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
    if (!win || !panel.getBoundingClientRect) return null;
    const r = panel.getBoundingClientRect();
    return {
      doc: doc, win: win,
      vw: Math.round(win.innerWidth || 0), vh: Math.round(win.innerHeight || 0),
      width: r.width || panel.offsetWidth || 0, height: r.height || panel.offsetHeight || 0,
      rect: r
    };
  } catch (e) { return null; }
}
function gmUiWinLimit(x, y, w, h, vw, vh) {
  const M = GM_WIN_EDGE;
  const maxX = Math.max(M, vw - w - M);
  const maxY = Math.max(M, vh - h - M);
  return {
    x: Math.min(Math.max(M, Number(x) || 0), maxX),
    y: Math.min(Math.max(M, Number(y) || 0), maxY)
  };
}
function gmUiWinDrop(panel) {
  try {
    if (!panel || !panel.hasAttribute || !panel.hasAttribute('data-gm-win')) return;
    panel.removeAttribute('data-gm-win');
    ['left', 'top', 'right', 'bottom', 'height', 'max-height'].forEach(function (k) {
      try { panel.style.removeProperty(k); } catch (e0) {}
    });
  } catch (e) {}
}
function gmUiWinApplyStored(panel, g) {
  const m = gmUiWinMetrics(panel);
  if (!m || m.vw < 769) { gmUiWinDrop(panel); return null; }
  const M = GM_WIN_EDGE;
  const maxH = Math.max(GM_WIN_MIN_H, m.vh - M * 2);
  const h = Math.min(Math.max(GM_WIN_MIN_H, Number(g.h) || GM_WIN_MIN_H), maxH);
  const w = m.width || Math.min(372, Math.max(0, m.vw - M * 2));
  const c = gmUiWinLimit(g.x, g.y, w, h, m.vw, m.vh);
  panel.setAttribute('data-gm-win', '1');
  panel.style.left = Math.round(c.x) + 'px';
  panel.style.top = Math.round(c.y) + 'px';
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.height = Math.round(h) + 'px';
  panel.style.maxHeight = 'none';
  return { x: c.x, y: c.y, h: h, w: w };
}
function gmUiWinFit(panel) {
  try {
    if (!panel || !panel.ownerDocument) return null;
    const m = gmUiWinMetrics(panel);
    if (!m) return null;
    if (m.vw < 769) { gmUiWinDrop(panel); return null; }
    const g = gmUiWinRead(m.win);
    if (!g) return null;
    return gmUiWinApplyStored(panel, g);
  } catch (e) { return null; }
}
/* 面板底边的调高度把手（桌面可见；宽度仍随页签自适应，不做横向拖动） */
function gmUiWinEnsureGrip(panel) {
  try {
    if (!panel || !panel.ownerDocument || !panel.appendChild) return null;
    const doc = panel.ownerDocument;
    const kids = panel.children || [];
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].classList && kids[i].classList.contains('gmplug-win-resize')) return kids[i];
    }
    const grip = doc.createElement('div');
    grip.className = 'gmplug-win-resize';
    grip.setAttribute('role', 'separator');
    grip.setAttribute('aria-orientation', 'horizontal');
    grip.setAttribute('aria-label', '拖动调整面板高度');
    grip.title = '按住拖动，调整面板高度';
    grip.innerHTML = '<svg viewBox="0 0 30 12" width="30" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 3h22M8 6.5h14M12 10h6"/></svg>';
    grip.addEventListener('pointerdown', function (e) { gmUiWinHeightStart(panel, e); });
    panel.appendChild(grip);
    return grip;
  } catch (e) { return null; }
}
function gmUiWinBeginMove(panel, e) {
  try {
    if (!panel || !e) return false;
    if (e.button !== undefined && e.button !== 0) return false;
    const pdoc = panel.ownerDocument, win = pdoc && pdoc.defaultView;
    if (!win || (win.innerWidth || 0) < 769) return false;
    const target = e.target;
    const evDoc = (target && target.ownerDocument) || pdoc;
    if (!evDoc || !evDoc.addEventListener) return false;
    if (__gmWinActiveDrag) { try { __gmWinActiveDrag(); } catch (e0) {} }
    try { e.preventDefault(); } catch (e1) {}
    const docs = [pdoc];
    if (evDoc !== pdoc) docs.push(evDoc);
    const r = panel.getBoundingClientRect();
    const pid = e.pointerId;
    const sp = gmUiWinEventPoint(e, panel);
    let moved = false;
    const onMove = function (ev) {
      if (!ev || ev.type === 'pointercancel') return;
      if (pid !== undefined && ev.pointerId !== undefined && ev.pointerId !== pid) return;
      const pt = gmUiWinEventPoint(ev, panel);
      const dx = pt.x - sp.x, dy = pt.y - sp.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      moved = true;
      const m = gmUiWinMetrics(panel);
      if (!m) return;
      const c = gmUiWinLimit(r.left + dx, r.top + dy, m.width || r.width, r.height, m.vw, m.vh);
      panel.setAttribute('data-gm-win', '1');
      panel.style.left = Math.round(c.x) + 'px';
      panel.style.top = Math.round(c.y) + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.height = Math.round(r.height) + 'px';
      panel.style.maxHeight = 'none';
      try { ev.preventDefault(); } catch (e2) {}
    };
    const cleanup = function () {
      docs.forEach(function (d) {
        try { d.removeEventListener('pointermove', onMove, true); } catch (e2) {}
        try { d.removeEventListener('pointerup', onEnd, true); } catch (e3) {}
        try { d.removeEventListener('pointercancel', onEnd, true); } catch (e4) {}
      });
      if (__gmWinActiveDrag === cleanup) __gmWinActiveDrag = null;
    };
    const onEnd = function (ev) {
      if (pid !== undefined && ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
      if (ev && ev.type !== 'pointercancel') { try { onMove(ev); } catch (eMoveEnd) {} }
      cleanup();
      if (!moved) return;
      try {
        const rr = panel.getBoundingClientRect();
        gmUiWinWrite(win, { x: rr.left, y: rr.top, h: rr.height });
        gmUiWinFit(panel);
      } catch (e5) {}
    };
    __gmWinActiveDrag = cleanup;
    docs.forEach(function (d) {
      d.addEventListener('pointermove', onMove, true);
      d.addEventListener('pointerup', onEnd, true);
      d.addEventListener('pointercancel', onEnd, true);
    });
    try { if (target && target.setPointerCapture) target.setPointerCapture(e.pointerId); } catch (e6) {}
    return true;
  } catch (e) { return false; }
}
function gmUiWinHeightStart(panel, e) {
  try {
    if (!panel || !e) return false;
    if (e.button !== undefined && e.button !== 0) return false;
    const pdoc = panel.ownerDocument, win = pdoc && pdoc.defaultView;
    if (!win || (win.innerWidth || 0) < 769) return false;
    const target = e.target;
    const evDoc = (target && target.ownerDocument) || pdoc;
    if (!evDoc || !evDoc.addEventListener) return false;
    if (__gmWinActiveDrag) { try { __gmWinActiveDrag(); } catch (e0) {} }
    try { e.preventDefault(); e.stopPropagation(); } catch (e1) {}
    const docs = [pdoc];
    if (evDoc !== pdoc) docs.push(evDoc);
    const r = panel.getBoundingClientRect();
    const pid = e.pointerId;
    const sp = gmUiWinEventPoint(e, panel);
    let moved = false;
    const onMove = function (ev) {
      if (!ev || ev.type === 'pointercancel') return;
      if (pid !== undefined && ev.pointerId !== undefined && ev.pointerId !== pid) return;
      const pt = gmUiWinEventPoint(ev, panel);
      const dy = pt.y - sp.y;
      if (!moved && Math.abs(dy) < 1) return;
      moved = true;
      const m = gmUiWinMetrics(panel);
      if (!m) return;
      const maxH = Math.max(GM_WIN_MIN_H, m.vh - r.top - GM_WIN_EDGE);
      const h = Math.min(Math.max(GM_WIN_MIN_H, r.height + dy), maxH);
      const c = gmUiWinLimit(r.left, r.top, m.width || r.width, h, m.vw, m.vh);
      panel.setAttribute('data-gm-win', '1');
      panel.style.left = Math.round(c.x) + 'px';
      panel.style.top = Math.round(c.y) + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.height = Math.round(h) + 'px';
      panel.style.maxHeight = 'none';
      try { ev.preventDefault(); } catch (e2) {}
    };
    const cleanup = function () {
      docs.forEach(function (d) {
        try { d.removeEventListener('pointermove', onMove, true); } catch (e2) {}
        try { d.removeEventListener('pointerup', onEnd, true); } catch (e3) {}
        try { d.removeEventListener('pointercancel', onEnd, true); } catch (e4) {}
      });
      if (__gmWinActiveDrag === cleanup) __gmWinActiveDrag = null;
    };
    const onEnd = function (ev) {
      if (pid !== undefined && ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
      if (ev && ev.type !== 'pointercancel') { try { onMove(ev); } catch (eMoveEnd) {} }
      cleanup();
      if (!moved) return;
      try {
        const rr = panel.getBoundingClientRect();
        gmUiWinWrite(win, { x: rr.left, y: rr.top, h: rr.height });
        gmUiWinFit(panel);
      } catch (e5) {}
    };
    __gmWinActiveDrag = cleanup;
    docs.forEach(function (d) {
      d.addEventListener('pointermove', onMove, true);
      d.addEventListener('pointerup', onEnd, true);
      d.addEventListener('pointercancel', onEnd, true);
    });
    try { if (target && target.setPointerCapture) target.setPointerCapture(e.pointerId); } catch (e6) {}
    return true;
  } catch (e) { return false; }
}
function gmUiWinBindHeaderDoc(panel, doc, selector) {
  try {
    if (!panel || !doc || !doc.addEventListener) return;
    doc.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      const t = e.target;
      if (!t || !t.closest) return;
      if (!t.closest(selector)) return;
      if (t.closest('button,a,input,select,textarea,[data-act],.x,[data-gm-click],#gmplug-close')) return;
      gmUiWinBeginMove(panel, e);
    }, true);
  } catch (e) {}
}
function gmUiWinBindLegacyHd(panel) {
  try {
    if (!panel || !panel.addEventListener || panel.__gmWinHdBound === GM_RUN) return;
    panel.__gmWinHdBound = GM_RUN;
    panel.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      const t = e.target;
      if (!t || !t.closest) return;
      if (!t.closest('.hd')) return;
      if (t.closest('button,a,input,select,textarea,[data-gm-click],.x,#gmplug-close')) return;
      gmUiWinBeginMove(panel, e);
    }, true);
  } catch (e) {}
}
function gmUiWinResetPanel() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return false;
    const win = r.doc.defaultView;
    gmUiWinForget(win);
    gmUiWinDrop(r.panel);
    if (typeof gmUiApplyPageWidth === 'function') gmUiApplyPageWidth(globalThis.__gmUiTab || 1);
    return true;
  } catch (e) { return false; }
}

/* 视口一变（地址栏收放 / 转屏 / 键盘弹出）就重算一次面板尺寸（宽 + 固定高度）。
   只绑一次；绑在父窗口（主页面）的 window 上，不是脚本自己的 iframe。 */
function gmUiBindViewportFit(d) {
  const win = d && d.defaultView;
  if (!win) return;
  if (win.__gmFitRun === GM_RUN && win.__gmFitBound && typeof win.__gmFitOn === 'function') return;
  // 上一轮脚本留在主窗口上的 resize / 视口监听：先摘掉（避免旧闭包占着，或新脚本接不上）。
  try {
    const prev = win.__gmFitOn;
    if (typeof prev === 'function') {
      win.removeEventListener('resize', prev);
      win.removeEventListener('orientationchange', prev);
      const vv0 = win.visualViewport;
      if (vv0) { vv0.removeEventListener('resize', prev); vv0.removeEventListener('scroll', prev); }
    }
  } catch (ePrev) {}
  win.__gmFitBound = true;
  const on = function () {
    try { gmUiApplyPageWidth(globalThis.__gmUiTab || 1); } catch (e) {}
  };
  win.__gmFitOn = on;
  win.__gmFitRun = GM_RUN;
  try { win.addEventListener('resize', on); } catch (e) {}
  try { win.addEventListener('orientationchange', on); } catch (e) {}
  try {
    const vv = win.visualViewport;
    if (vv) { vv.addEventListener('resize', on); vv.addEventListener('scroll', on); }
  } catch (e) {}
}

/* GM-owned select UI. Native selects remain hidden data/event adapters. */
function gmUiInstallCustomSelects(doc) {
  if (!doc || !doc.defaultView) return;
  const win = doc.defaultView;
  if (typeof doc.__gmCustomSelectDispose === 'function') doc.__gmCustomSelectDispose();
  const records = new Map();
  const listeners = [];
  let current = null;
  let scheduled = 0;
  let serial = 0;
  const style = doc.createElement('style');
  style.id = 'gm-custom-select-css';
  style.textContent = `
    select.gm-select-source{display:none!important}
    .gm-select-trigger{box-sizing:border-box;position:relative;display:inline-flex;align-items:center;gap:8px;vertical-align:middle;min-width:0;max-width:100%;width:100%;padding:8px 10px;border:1px solid var(--line,#666);border-radius:8px;background:var(--bg2,#1d1f27);color:var(--txt,#eee);font:inherit;font-size:12px;line-height:1.5;cursor:pointer;touch-action:manipulation;letter-spacing:0;text-align:left}
    .gm-select-trigger[hidden]{display:none!important}
    .row>.gm-select-trigger{flex:1;min-width:0;width:auto}
    /* iOS/Safari：.evpool-meta 是横向 wrap 的 flex 行，自绘 trigger 若沿用 width:100%+max-width 会被 WebKit flex 算法算成极窄；
       与 .row 的触发器对齐：明确的 flex-basis + width:auto + 最小宽度，最大宽度仍由复制来的 inline max-width 决定。 */
    #gmplug-panel .evpool-meta>.gm-select-trigger{flex:1 1 120px;width:auto;min-width:72px}
    /* v0.99.36：旧日历页这 4 个下拉改回原生，不参与收缩/拉伸，宽度交给原生控件的固有尺寸。 */
    #gmplug-panel .evpool-meta>select.txt[data-gm-native-select]{flex:0 0 auto;width:auto}
    /* v1.0.12：生日日期行把原生下拉、数字框和 × 按钮统一成同一高度，避免同一行三套高度。 */
    #gmplug-page .gm-bday-row>select.txt[data-gm-native-select],
    #gmplug-page .gm-bday-row>input[type=number],
    #gmplug-page .gm-bday-row>.evdel{height:33px;min-height:33px;box-sizing:border-box}
    #gmplug-page select.txt[data-gm-native-select]{appearance:none!important;-webkit-appearance:none!important;padding-right:21px!important;background-image:linear-gradient(45deg,transparent 49%,currentColor 50%,currentColor 67%,transparent 68%),linear-gradient(135deg,transparent 32%,currentColor 33%,currentColor 50%,transparent 51%)!important;background-size:5px 5px!important;background-position:right 12px center,right 7px center!important;background-repeat:no-repeat!important}
    #gmplug-page .bd-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0;min-height:30px}
    #gmplug-page .bd-line>span{flex:1;min-width:56px;overflow-wrap:anywhere}
    #gmplug-page .bd-roster .bd-line>span{flex:0 1 auto;min-width:0}
    #gmplug-page .bd-line>small{font-size:12px;opacity:.84;font-variant-numeric:tabular-nums}
    #gmplug-page .bd-roster,#gmplug-page #gm-bday-editor{margin:8px 0 2px;border-top:1px solid var(--line);padding-top:5px}
    #gmplug-page .bd-roster summary,#gmplug-page #gm-bday-editor summary{cursor:pointer;padding:7px 0;font-weight:600}
    #gmplug-page #gm-bday-editor summary{color:var(--acc);list-style:none}
    #gmplug-page #gm-bday-editor input[type=number]{width:54px;min-width:0}
    #gmplug-page #gm-bday-editor [role=alert]{color:var(--warn)}
    .gm-select-trigger[aria-disabled=true]{opacity:.5;cursor:not-allowed}
    .gm-select-trigger:focus-visible{outline:2px solid var(--acc,#dfc082);outline-offset:2px}
    .gm-select-trigger[aria-expanded=true]{border-color:var(--acc,#dfc082)}
    .gm-select-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .gm-select-arrow{flex:none;width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);margin:0 2px 4px 0}
    .gm-select-popup{box-sizing:border-box;position:fixed!important;inset:auto;margin:0;padding:4px;max-width:calc(100vw - 16px);border:1px solid var(--line,#666);border-radius:8px;background:var(--bg2,#1d1f27);color:var(--txt,#eee);box-shadow:0 8px 24px #0005;font:13px/1.5 system-ui,sans-serif;letter-spacing:0;z-index:1;overflow:hidden;display:flex!important;flex-direction:column;pointer-events:auto}
    .gm-select-popup::backdrop{background:transparent;pointer-events:none}
    .gm-select-popup *{box-sizing:border-box}
    .gm-select-list{overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;min-height:0;flex:1}
    .gm-select-search{flex:none;width:100%;min-height:40px;margin:0 0 4px;padding:8px;border:1px solid var(--line,#666);border-radius:4px;background:var(--bg,#131419);color:inherit;font:inherit;outline-offset:-2px}
    .gm-select-option{display:flex;align-items:center;gap:8px;min-height:36px;padding:8px;border-radius:4px;cursor:pointer;overflow-wrap:anywhere;touch-action:manipulation}
    .gm-select-option[aria-selected=true]{color:var(--acc,#dfc082);font-weight:600}
    .gm-select-option[aria-selected=true]::after{content:'\\2713';margin-left:auto;flex:none}
    .gm-select-option.gm-select-active{background:color-mix(in srgb,var(--acc,#dfc082) 16%,transparent);outline:1px solid var(--acc,#dfc082);outline-offset:-1px}
    .gm-select-option[aria-disabled=true]{opacity:.45;cursor:not-allowed}
    .gm-select-group{padding:9px 8px 3px;color:var(--dim,#aaa);font-size:12px;font-weight:600;overflow-wrap:anywhere}
    .gm-select-empty{padding:10px;color:var(--dim,#aaa)}
    @media(pointer:coarse){.gm-select-trigger{min-height:44px}.gm-select-option{min-height:44px}.gm-select-search{font-size:16px;min-height:44px}}
  `;
  (doc.head || doc.documentElement).appendChild(style);
  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    listeners.push(() => target.removeEventListener(type, fn, opts));
  }
  function owned(select) {
    return !!select.closest('#gmplug-panel, [id^="gmplug-"], [id^="gmai-"], [id^="gmped-"]');
  }
  function hostVisible(rec) {
    return rec.select.isConnected && !rec.trigger.hidden && rec.trigger.getClientRects().length > 0;
  }
  function close(restoreFocus) {
    const state = current;
    if (!state) return;
    current = null;
    state.rec.trigger.setAttribute('aria-expanded', 'false');
    state.rec.trigger.removeAttribute('aria-controls');
    state.rec.trigger.removeAttribute('aria-activedescendant');
    try { if (state.popup.matches(':popover-open')) state.popup.hidePopover(); } catch (e) {}
    state.popup.remove();
    if (restoreFocus && hostVisible(state.rec)) state.rec.trigger.focus({ preventScroll: true });
  }
  function writeAttr(el, key, value) {
    if (el.getAttribute(key) !== value) el.setAttribute(key, value);
  }
  function sync(rec) {
    const select = rec.select, trigger = rec.trigger;
    const label = Array.from(select.selectedOptions).map(o => o.label || o.textContent).join(', ') || '\u2014';
    if (rec.label.textContent !== label) rec.label.textContent = label;
    const disabled = select.matches(':disabled');
    writeAttr(trigger, 'aria-disabled', String(disabled));
    if (trigger.tabIndex !== (disabled ? -1 : 0)) trigger.tabIndex = disabled ? -1 : 0;
    const hidden = select.hidden || select.style.display === 'none';
    if (trigger.hidden !== hidden) trigger.hidden = hidden;
    const inline = select.getAttribute('style') || '';
    if (rec.inline !== inline) {
      trigger.style.cssText = inline;
      trigger.style.removeProperty('display');
      rec.inline = inline;
    }
    const name = select.getAttribute('aria-label') || Array.from(select.labels || []).map(l => l.textContent.trim()).join(' ') || select.title || label;
    writeAttr(trigger, 'aria-label', name);
    if (current && current.rec === rec && (!hostVisible(rec) || disabled)) close(false);
  }
  function wrapProperty(rec, key) {
    const select = rec.select;
    const own = Object.getOwnPropertyDescriptor(select, key);
    if (own && !own.configurable) return;
    let proto = select, descriptor;
    while ((proto = Object.getPrototypeOf(proto))) {
      descriptor = Object.getOwnPropertyDescriptor(proto, key);
      if (descriptor) break;
    }
    if (!descriptor || !descriptor.set || !descriptor.get) return;
    Object.defineProperty(select, key, {
      configurable: true,
      get() { return descriptor.get.call(this); },
      set(value) { descriptor.set.call(this, value); sync(rec); }
    });
    rec.restore.push(() => { if (own) Object.defineProperty(select, key, own); else delete select[key]; });
  }
  function enhance(select) {
    if (records.has(select) || !owned(select) || select.hasAttribute('data-gm-native-select')) return;
    try {
    const trigger = doc.createElement('span');
    trigger.className = select.className.replace(/\bgm-select-source\b/g, '') + ' gm-select-trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const label = doc.createElement('span'); label.className = 'gm-select-label';
    const arrow = doc.createElement('span'); arrow.className = 'gm-select-arrow'; arrow.setAttribute('aria-hidden', 'true');
    trigger.append(label, arrow);
    select.after(trigger);
    const rec = { select, trigger, label, restore: [], oldTab: select.getAttribute('tabindex'), oldAria: select.getAttribute('aria-hidden') };
    records.set(select, rec);
    select.classList.add('gm-select-source');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    wrapProperty(rec, 'value'); wrapProperty(rec, 'selectedIndex');
    function listen(target, type, fn) {
      target.addEventListener(type, fn);
      rec.restore.push(() => target.removeEventListener(type, fn));
    }
    listen(trigger, 'click', e => {
      e.stopPropagation();
      if (current && current.rec === rec) close(true); else open(rec);
    });
    listen(trigger, 'keydown', e => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key) && !current) {
        e.preventDefault(); open(rec);
      }
    });
    listen(select, 'change', () => sync(rec));
    listen(select, 'input', () => sync(rec));
    sync(rec);
    } catch (e) {
      console.warn('[GM引擎] 自绘下拉：某个 select 初始化失败（保留原生）', e);
      try { select.classList.remove('gm-select-source'); } catch (e2) {}
    }
  }
  function cleanupRecord(rec) {
    rec.restore.forEach(fn => fn());
    rec.select.classList.remove('gm-select-source');
    if (rec.oldTab === null) rec.select.removeAttribute('tabindex'); else rec.select.setAttribute('tabindex', rec.oldTab);
    if (rec.oldAria === null) rec.select.removeAttribute('aria-hidden'); else rec.select.setAttribute('aria-hidden', rec.oldAria);
    rec.trigger.remove();
  }
  function scan() {
    scheduled = 0;
    for (const [select, rec] of records) {
      if (!select.isConnected) { if (current && current.rec === rec) close(false); cleanupRecord(rec); records.delete(select); }
    }
    doc.querySelectorAll('[id^="gmplug-"] select,[id^="gmai-"] select,select[id^="gmplug-"],select[id^="gmai-"]').forEach(enhance);
    records.forEach(sync);
    if (current) {
      const signature = optionSignature(current.rec.select);
      if (signature !== current.signature) render(current);
    }
  }
  function optionSignature(select) {
    return JSON.stringify(Array.from(select.options).map(o => [o.label, o.value, o.selected, o.disabled, o.hidden, o.parentElement.label, o.parentElement.disabled]));
  }
  function activate(state, row, scroll) {
    if (!row) return;
    state.rows.forEach(r => r.el.classList.toggle('gm-select-active', r === row));
    state.active = row;
    state.list.setAttribute('aria-activedescendant', row.el.id);
    state.rec.trigger.setAttribute('aria-activedescendant', row.el.id);
    if (scroll) row.el.scrollIntoView({ block: 'nearest' });
  }
  function choose(state, index) {
    const select = state.rec.select, option = select.options[index];
    if (!option || option.disabled || option.parentElement.disabled || select.matches(':disabled')) return;
    const previous = Array.from(select.options).map(o => o.selected).join(',');
    if (select.multiple) option.selected = !option.selected; else select.selectedIndex = index;
    sync(state.rec);
    if (!select.multiple) close(true);
    if (previous !== Array.from(select.options).map(o => o.selected).join(',')) {
      select.dispatchEvent(new win.Event('input', { bubbles: true }));
      select.dispatchEvent(new win.Event('change', { bubbles: true }));
    }
    if (current === state) render(state);
  }
  function render(state) {
    state.signature = optionSignature(state.rec.select);
    state.list.replaceChildren(); state.rows = [];
    const query = state.search.value.trim().toLocaleLowerCase();
    let group = null;
    Array.from(state.rec.select.options).forEach((option, index) => {
      const parent = option.parentElement;
      if (option.hidden || parent.hidden || !(option.label || option.textContent).toLocaleLowerCase().includes(query)) return;
      if (parent.tagName === 'OPTGROUP' && group !== parent) {
        const heading = doc.createElement('div'); heading.className = 'gm-select-group'; heading.textContent = parent.label;
        state.list.appendChild(heading); group = parent;
      } else if (parent.tagName !== 'OPTGROUP') group = null;
      const el = doc.createElement('div'); el.className = 'gm-select-option'; el.id = state.popup.id + '-o' + index;
      el.setAttribute('role', 'option'); el.setAttribute('aria-selected', String(option.selected));
      const disabled = option.disabled || !!parent.disabled;
      el.setAttribute('aria-disabled', String(disabled)); el.textContent = option.label || option.textContent;
      const row = { el, index, disabled };
      el.addEventListener('click', () => choose(state, index));
      state.rows.push(row); state.list.appendChild(el);
    });
    if (!state.rows.length) {
      const empty = doc.createElement('div'); empty.className = 'gm-select-empty'; empty.textContent = '\u65e0\u5339\u914d\u9009\u9879'; state.list.appendChild(empty);
    }
    activate(state, state.rows.find(r => !r.disabled && state.rec.select.options[r.index].selected) || state.rows.find(r => !r.disabled), false);
    position(state);
  }
  function position(state) {
    const rect = state.rec.trigger.getBoundingClientRect();
    const vv = win.visualViewport;
    const left = vv ? vv.offsetLeft : 0, top = vv ? vv.offsetTop : 0;
    const width = vv ? vv.width : win.innerWidth, height = vv ? vv.height : win.innerHeight;
    const w = Math.max(160, Math.min(Math.max(rect.width, 200), width - 16));
    const below = top + height - rect.bottom - 12, above = rect.top - top - 12;
    const up = below < 180 && above > below;
    let cap = Math.max(44, Math.min(340, up ? above : below, height - 24));
    if (!isFinite(cap)) { cap = 200; }   // ★ v0.97.3：visualViewport 异常时别让 maxHeight 变成 NaN
    state.popup.style.width = w + 'px'; state.popup.style.maxHeight = cap + 'px';
    state.popup.style.left = Math.max(left + 8, Math.min(rect.left, left + width - w - 8)) + 'px';
    state.popup.style.top = (up ? Math.max(top + 8, rect.top - Math.min(state.popup.scrollHeight + 2, cap) - 4) : Math.max(top + 8, rect.bottom + 4)) + 'px';
  }
  function open(rec) {
    sync(rec);
    if (rec.select.matches(':disabled') || !hostVisible(rec)) return;
    close(false);
    const popup = doc.createElement('div'); popup.className = 'gm-select-popup'; popup.id = 'gm-custom-list-' + (++serial);
    const css = win.getComputedStyle(rec.trigger);
    ['--fg','--bg','--bg2','--txt','--dim','--acc','--line'].forEach(key => {
      const value = css.getPropertyValue(key); if (value.trim()) popup.style.setProperty(key, value);
    });
    const search = doc.createElement('input'); search.type = 'search'; search.className = 'gm-select-search';
    search.placeholder = '\u641c\u7d22'; search.setAttribute('aria-label', '\u641c\u7d22\u9009\u9879');
    search.hidden = rec.select.options.length < 10;
    const list = doc.createElement('div'); list.className = 'gm-select-list'; list.tabIndex = -1; list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', rec.trigger.getAttribute('aria-label'));
    if (rec.select.multiple) list.setAttribute('aria-multiselectable', 'true');
    popup.append(search, list);
    // A separate manual popover escapes transformed roots, clipped panels and older top-layer siblings.
    let parent = rec.trigger.closest('dialog[open]') || doc.documentElement;
    try { parent = rec.trigger.closest(':popover-open,dialog[open]') || parent; } catch (e) {}
    parent.appendChild(popup);
    popup.setAttribute('popover', 'manual');
    if (typeof popup.showPopover === 'function') {
      try { popup.showPopover(); } catch (e) { popup.removeAttribute('popover'); }
    } else popup.removeAttribute('popover');
    /* ★ v0.97.3：没进 Top Layer 时必须抬到与面板同一层（同 z-index 时后插入的在上），
       否则会被面板的 z-index 压住 → 用户看到的就是「点了没反应」。 */
    try {
      if (!popup.matches(':popover-open')) { popup.style.setProperty('z-index', '2147483000', 'important'); }
    } catch (eZ) {}
    const state = { rec, popup, search, list, rows: [], active: null };
    current = state;
    rec.trigger.setAttribute('aria-expanded', 'true'); rec.trigger.setAttribute('aria-controls', popup.id);
    search.addEventListener('input', () => render(state));
    popup.addEventListener('pointerdown', e => e.stopPropagation());
    popup.addEventListener('click', e => e.stopPropagation());
    render(state);
    /* ★ v0.97.3：设备侧现场记录 —— 手机看不到控制台时，面板自检里能读到「上一次下拉」的真实尺寸。
       这一步只读，不改任何行为。 */
    try {
      const _r = popup.getBoundingClientRect();
      globalThis.__gmSelLast = {
        id: rec.select.id || '(无id)',
        w: Math.round(_r.width), h: Math.round(_r.height),
        maxH: String(popup.style.maxHeight || ''),
        rows: state.rows.length,
        listH: Math.round(list.getBoundingClientRect().height),
        optH: state.rows.length ? Math.round(state.rows[0].el.getBoundingClientRect().height) : 0,
        searchH: search.hidden ? 0 : Math.round(search.getBoundingClientRect().height),
        open: (function () { try { return popup.matches(':popover-open'); } catch (e) { return false; } })(),
        popApi: (typeof popup.showPopover === 'function'),
        parent: popup.parentElement ? (popup.parentElement.id || popup.parentElement.tagName) : '',
        vv: win.visualViewport ? [Math.round(win.visualViewport.width), Math.round(win.visualViewport.height)] : null,
      };
      if (_r.height < 24) { console.warn('[GM引擎] 下拉弹层异常偏矮：', JSON.stringify(globalThis.__gmSelLast)); }
    } catch (eD) {}
    // Do not open the phone keyboard until the user explicitly touches search.
    list.focus({ preventScroll: true });
    if (state.active) state.active.el.scrollIntoView({ block: 'nearest' });
  }
  on(doc, 'pointerdown', e => {
    if (current && !current.popup.contains(e.target) && !current.rec.trigger.contains(e.target)) close(false);
  }, true);
  on(doc, 'click', e => {
    const label = e.target.closest('label');
    if (!label || !label.control || !records.has(label.control)) return;
    e.preventDefault(); records.get(label.control).trigger.focus();
  });
  on(doc, 'keydown', e => {
    if (!current) return;
    const state = current;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'Tab') { close(true); return; }
    const rows = state.rows.filter(r => !r.disabled);
    if (['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
      if (e.target === state.search && ['Home','End'].includes(e.key)) return;
      e.preventDefault();
      const i = rows.indexOf(state.active);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      activate(state, rows[next], true);
    } else if (e.key === 'Enter' || (e.key === ' ' && e.target !== state.search)) {
      e.preventDefault(); if (state.active) choose(state, state.active.index);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.target !== state.search) {
      const match = rows.find(r => r.el.textContent.toLocaleLowerCase().startsWith(e.key.toLocaleLowerCase()));
      activate(state, match, true);
    }
  }, true);
  on(doc, 'focusin', e => {
    if (current && !current.popup.contains(e.target) && !current.rec.trigger.contains(e.target)) close(false);
  });
  on(doc, 'scroll', e => {
    if (!current || current.popup.contains(e.target)) return;
    close(false);
  }, true);
  on(win, 'resize', () => { if (current) position(current); });
  if (win.visualViewport) {
    on(win.visualViewport, 'resize', () => { if (current) position(current); });
    on(win.visualViewport, 'scroll', () => { if (current) position(current); });
  }
  const observer = new win.MutationObserver(changes => {
    const relevant = changes.some(m => {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      return el && (owned(el) || [...(m.addedNodes || []), ...(m.removedNodes || [])].some(n => n.nodeType === 1 && (owned(n) || n.querySelector('[id^="gmplug-"],[id^="gmai-"]'))));
    });
    if (relevant && !scheduled) scheduled = win.requestAnimationFrame(scan);
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['style','hidden','disabled','selected','label','value','class'] });
  scan();
  doc.__gmCustomSelectRun = GM_RUN;
  doc.__gmCustomSelectDispose = function () {
    observer.disconnect();
    if (scheduled) win.cancelAnimationFrame(scheduled);
    close(false); listeners.forEach(fn => fn()); records.forEach(cleanupRecord); records.clear(); style.remove();
    delete doc.__gmCustomSelectDispose;
    delete doc.__gmCustomSelectRun;
  };
}

// 挂载：绑定魔杖菜单按钮点击（正确写法：eventOn(getButtonEvent(...))）
function gmUiMount() {
  /* ★ 脚本停用/卸载清理（pagehide）只清理当前仍归本轮所有的 UI；这里先登记本轮所有权。
     酒馆助手把脚本关掉时会移除我们的 iframe；它默认不替脚本清理挂在主页面上的节点。 */
  try { const W0 = gmUiParentWin(); if (W0) { W0.__gmActiveRun = GM_RUN; } } catch (eOwner) {}
  /* ★ v0.86.0：把面板里的原生 select 换成本插件自绘的下拉（外部用户贡献，思路=弹层进 Top Layer，
     这样面板在不在 Top Layer 都不影响下拉；原生 select 仍保留为数据源，事件委派不用改）。 */
  try { gmUiInstallCustomSelects((window.parent && window.parent.document) || document); }
  catch (e) { console.warn('[GM引擎] 自绘下拉初始化失败（保留原生下拉）：', e); }
  try {
    if (typeof appendInexistentScriptButtons === 'function') {
      appendInexistentScriptButtons([{ name: 'GM调度台', visible: true }]);
    }
    if (typeof eventOn === 'function' && typeof getButtonEvent === 'function') {
      try {
        const evtName = getButtonEvent('GM调度台');
        eventOn(evtName, function () { try { gmRunMigrations(); } catch (e) {} return gmUiToggle(); });
        try { if (typeof gmMarkMounted === 'function') gmMarkMounted('btn'); } catch (e) {}
        console.log('[GM引擎] 已绑定魔杖菜单按钮「GM调度台」（getButtonEvent）');
      } catch (e) {
        console.warn('[GM引擎][探针] getButtonEvent 抛错：', e);
      }
    } else {
      console.warn('[GM引擎] 没有 eventOn/getButtonEvent，魔杖菜单按钮不可用');
    }
  } catch (e) {
    console.warn('[GM引擎] 绑定魔杖菜单按钮失败：', e);
  }
  // v0.65.3：手机/换屏后重新按页适配宽度（含横竖屏切换）
  try {
    const doc = (window.parent && window.parent.document) || document;
    const win = doc.defaultView || window;
    const reflow = function () {
      try { gmUiApplyPageWidth(globalThis.__gmUiTab || 1); } catch (e) {}
    };
    // ★ v0.71.3：同上——挂之前先摘旧的，否则每重载一次脚本就多两个监听
    try { if (win.__gmReflow) { win.removeEventListener('resize', win.__gmReflow); } } catch (e0) {}
    try { if (win.__gmOrient) { win.removeEventListener('orientationchange', win.__gmOrient); } } catch (e1) {}
    win.__gmReflow = reflow;
    win.__gmOrient = function () { setTimeout(reflow, 200); };
    win.__gmReflowRun = GM_RUN;
    win.__gmOrientRun = GM_RUN;
    win.addEventListener('resize', win.__gmReflow);
    win.addEventListener('orientationchange', win.__gmOrient);
  } catch (e) {}
  // v0.65.0：按设置应用三个入口（脚本按钮显隐 / 魔杖菜单项 / 悬浮球）
  try { gmUiApplyEntries(); } catch (e) { console.warn('[GM引擎] 应用入口失败：', e); }
  /* ★ v0.89.0：本轮事件徽标（引擎真值）。挂载时先画一次，之后由生成/切聊天/面板操作刷新。 */
  try { gmBadgeSync(); } catch (eB) {}
}

/* ══════════ 脚本停用 / iframe 卸载时的收尾（2026-12-19）══════════
   现象：在酒馆助手里关掉本脚本（或加载器）后，悬浮球还留在主页面；面板开着时变成点不动的
   「僵尸面板」——它的按钮监听和会话都在已被移除的脚本 iframe 里，节点却还挂在主页面。
   机制：酒馆助手停用脚本 = 从 DOM 移除脚本 iframe（实测移除时 pagehide 同步触发）。
   做法：本轮脚本在 pagehide 时主动收走自己挂在主页面上的全部东西。
   ★ 保护：只清理「仍归本轮所有」的节点与监听；新脚本已接手（__gmActiveRun 变了）就直接跳过，
     不会把新面板删掉。新脚本也会在各处先摘旧监听再挂自己的。
   ★ 不依赖酒馆助手的 cleanup protector（那个默认关闭，且只清带它标记的节点）。 */
let __gmUiUnloadDone = false;
function gmUiDropWinHandler(win, prop, types, runProp) {
  try {
    if (!win || win[runProp] !== GM_RUN) return;
    const h = win[prop];
    if (typeof h === 'function' && win.removeEventListener) {
      types.forEach(function (t) { try { win.removeEventListener(t, h); } catch (e1) {} });
    }
    try { delete win[prop]; } catch (e2) {}
    try { delete win[runProp]; } catch (e3) {}
  } catch (e) {}
}
function gmUiDisposeOnUnload() {
  gmSnapshotCancel();
  if (__gmUiUnloadDone) return;
  try {
    const W = gmUiParentWin();
    if (!W || !W.document) return;
    if (W.__gmActiveRun && W.__gmActiveRun !== GM_RUN) return;   // 新脚本已接手 → 不是我们的 UI
    __gmUiUnloadDone = true;
    const d = W.document;
    /* ①a 若停用瞬间正拖着面板/调高度：先摘掉主页面上的 pointermove/up 监听。 */
    try { if (__gmWinActiveDrag) __gmWinActiveDrag(); } catch (eDrag0) {}
    // ① 结束 r17 会话（断开 IntersectionObserver / 视口监听，拆掉内嵌 iframe 与它的样式）
    try {
      if (typeof gmRSession !== 'undefined' && gmRSession) {
        try { gmRSession.destroy(); } catch (eS) {}
        gmRSession = null;
      }
    } catch (e0) {}
    // ② 自绘下拉：恢复被接管的原生 select、移除 trigger / popup / style / 文档级监听
    try {
      if (d.__gmCustomSelectRun === GM_RUN && typeof d.__gmCustomSelectDispose === 'function') d.__gmCustomSelectDispose();
    } catch (e1) {}
    // ③ 事件委派（整个文档的捕获监听）
    try {
      if (d.__gmDelegRun === GM_RUN) {
        const h = d.__gmDelegPrev;
        if (typeof h === 'function') ['click', 'change', 'input'].forEach(function (t) { try { d.removeEventListener(t, h, true); } catch (e2) {} });
        try { delete d.__gmDelegPrev; delete d.__gmDelegRun; d.__gmDelegated = false; } catch (e3) {}
      }
    } catch (e4) {}
    // ④ 挂在主页面 window 上的监听（只摘本轮还带着自己 run 标记的）
    try {
      if (W.__gmFitRun === GM_RUN) {
        const h = W.__gmFitOn;
        if (typeof h === 'function') {
          try { W.removeEventListener('resize', h); } catch (e5) {}
          try { W.removeEventListener('orientationchange', h); } catch (e6) {}
          try {
            const vv = W.visualViewport;
            if (vv) { vv.removeEventListener('resize', h); vv.removeEventListener('scroll', h); }
          } catch (e7) {}
        }
        try { delete W.__gmFitOn; delete W.__gmFitRun; delete W.__gmFitBound; } catch (e8) {}
      }
    } catch (e9) {}
    gmUiDropWinHandler(W, '__gmOrbResize', ['resize'], '__gmOrbResizeRun');
    gmUiDropWinHandler(W, '__gmBadgeResize', ['resize', 'orientationchange'], '__gmBadgeResizeRun');
    gmUiDropWinHandler(W, '__gmReflow', ['resize'], '__gmReflowRun');
    gmUiDropWinHandler(W, '__gmOrient', ['orientationchange'], '__gmOrientRun');
    // ⑤ 收回挂到主页面的函数（仍等于本轮挂上去的那个才删；新脚本覆盖过的不动）
    try {
      const reg = W.__gmExposedOwned;
      if (reg && reg.run === GM_RUN) {
        Object.keys(reg.fns || {}).forEach(function (k) {
          try { if (W[k] === reg.fns[k]) delete W[k]; } catch (e10) {}
        });
        try { delete W.__gmExposedOwned; } catch (e11) {}
      }
    } catch (e12) {}
    // ⑥ 主页面上的全部自有 DOM：面板（含内嵌 r17 iframe）、悬浮球、徽标、菜单项、弹窗、引导层、样式
    try {
      const owned = d.querySelectorAll('[data-gm-run="' + GM_RUN + '"], [id^="gmplug-"], .gmplug-dragghost, .gm-select-trigger, .gm-select-popup, #gm-custom-select-css');
      Array.prototype.forEach.call(owned, function (el) {
        try {
          if (el.id === 'gmplug-mi') {
            const wrap = el.closest ? el.closest('.extension_container') : null;
            if (wrap && wrap.parentNode) { wrap.parentNode.removeChild(wrap); return; }
          }
          if (el.parentNode) el.parentNode.removeChild(el);
        } catch (e13) {}
      });
    } catch (e14) {}
    try { if (typeof gmNpcLifeUnmount === 'function') gmNpcLifeUnmount(); } catch (eNL0) {}
    try { if (W.__gmActiveRun === GM_RUN) delete W.__gmActiveRun; } catch (e15) {}
    console.log('[GM引擎] 脚本已停用/卸载：已收走主页面上的面板、悬浮球与浮层');
  } catch (eOuter) {
    try { console.warn('[GM引擎] 卸载清理失败：', eOuter); } catch (e16) {}
  }
}
function gmUiBindUnloadCleanup() {
  try {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    if (window.__gmUiUnloadBound) return;
    window.__gmUiUnloadBound = true;
    window.addEventListener('pagehide', function () { gmUiDisposeOnUnload(); });
    window.addEventListener('unload', function () { gmUiDisposeOnUnload(); });
  } catch (e) {}
}
gmUiBindUnloadCleanup();

// 记录最近一次抽签结果（供面板显示）
function gmUiSetLastPick(pick) {
  try { globalThis.__gmLastPick = pick; } catch (e) {}
}

// 事件库的展开状态（重绘后保留：写完事件不该把你看的地方收起来）
function gmEvToggle(id) {
  try {
    const doc = (typeof gmEvGetDoc === 'function') ? gmEvGetDoc() : null;
    if (!doc) return;
    const el = doc.getElementById(id);
    if (!el) return;
    const open = el.style.display !== 'none';
    el.style.display = open ? 'none' : 'block';
    if (!globalThis.__gmEvOpen) globalThis.__gmEvOpen = {};
    globalThis.__gmEvOpen[id] = !open;
    const hd = doc.getElementById(id + '-hd');
    const ar = hd && hd.querySelector ? hd.querySelector('.ar') : null;
    if (ar) ar.textContent = open ? '▸' : '▾';
  } catch (e) {}
}

/* ★ v0.71.6：搜索框 + 导入导出那排，从「事件库卡片」里搬出来，做成内容页顶部的页面级工具条。
   两个理由：① 它们管的不只是事件库（还要导标签 / 写作方向），锁在事件库卡里名不副实；
   ② 事件库自己刷新时不会再连坐把工具条重绘掉（输入中途不会丢焦点、丢内容）。
   搜索范围同时覆盖「事件库」和「标签库定义」：搜到某个标签定义时，带这个标签的事件也算命中。 */
function gmEvToolsHtml() {
  const q = String(globalThis.__gmEvSearch || '').trim();
  const terms = q.split(/\s+/).filter(Boolean);
  return '<div class="mv" style="margin-bottom:6px">'
    + '<input class="txt" id="gmplug-evq" placeholder="搜事件与标签（正文 / ID / 标签名 / 标签定义，空格分词）" value="' + gmP1Esc(q) + '" '
    + 'data-gm-input="gmEvSearch" data-gm-a0="@value" style="flex:1 1 200px;min-width:110px">'
    + (terms.length ? '<span class="note" style="font-size:11px">筛选中</span>' : '')
    + (terms.length ? '<button class="ghost" title="清空搜索，显示全部" data-gm-click="gmEvSearchClear">× 清空</button>' : '')
    + '</div>'
    + '<div class="mv" style="margin-bottom:2px">'
    + '<button class="ghost" data-gm-click="gmEvNewTag">+ 新增故事大类</button>'
    + '<button class="ghost" data-gm-click="gmEvExportAsk" title="选范围后导出（整包 / 只事件池 / 只标签与方向）">⇤ 导出…</button>'
    + '<button class="ghost" data-gm-click="gmEvShowImport" title="从 JSON 文件导入事件包">⇥ 导入</button>'
    + '</div>';
}
function gmEvSearchClear() {
  try {
    globalThis.__gmEvSearch = '';
    const r = (typeof gmUiEnsurePanel === 'function') ? gmUiEnsurePanel() : null;
    const el = r && r.doc ? r.doc.getElementById('gmplug-evq') : null;
    if (el) { el.value = ''; }
    if ((Number(globalThis.__gmUiTab) || 0) === 3 && typeof gmUiRefreshCurrentPage === 'function') {
      gmUiRefreshCurrentPage();
    } else {
      gmUiRenderEventDb(globalThis.__gmEvLastDb || {});
    }
  } catch (e) {}
}
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmEvSearchClear', gmEvSearchClear); } } catch (e) {}

// 事件库展示：大标签 → 池子 → 事件（两层标签；池子可设落地轮数；事件可编辑）
function gmUiRenderEventDb(db) {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    let box = d.getElementById('gmplug-evdb');
    if (!box) { console.warn('[GM引擎][探针] gmUiRenderEventDb：找不到 gmplug-evdb 容器'); return; }
    if (!db || typeof db !== 'object') { box.innerHTML = '<div class="note">事件库为空</div>'; return; }

    // ★ v0.69.7：只做 HTML 属性转义，**不再做 JS 单引号转义**。
    //   为什么改：这些值现在走 data-gm-a* 属性、用 getAttribute 读回来，属性值里根本没有"JS 字符串"
    //   这一层；而 HTML 解析器不会把 \' 还原成 ' → 名字里带 ' 或 \ 的标签会被多加上反斜杠，
    //   永远匹配不上原来的键（表现为"点了没反应"，且没有报错）。
    const js = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // 「自定义」在界面上叫「灵感池」
    const disp = (k) => (k === '自定义') ? '灵感池' : k;
    const tagMap = (typeof gmEvPoolTagMap === 'function') ? gmEvPoolTagMap(db) : {};
    const mine = (function () {
      try {
        const g = gmGlobRead() || {};
        const a = g['gm_my_pools'];
        // ★ 空数组 = 用户明确「一个都不要」；只有 array 不存在才是「全部」
        if (Array.isArray(a)) return a;
      } catch (e) {}
      return null;
    })();
    const landMap = (typeof gmEvPoolLandMap === 'function') ? gmEvPoolLandMap() : {};
    const TAG_DEF = (typeof TAG_DEFAULT !== 'undefined') ? TAG_DEFAULT : '都市恋爱';
    const openMap = globalThis.__gmEvOpen || {};

    // ★ v0.55.0：事件库搜索（空格分词，命中高亮）
    // ★ v0.71.6：范围扩到「标签库定义」——事件正文里没这个词、但它贴的标签定义里有，也算命中。
    //   过滤只影响显示、不动数据；搜索时自动展开命中的大类与池。
    const _q = String(globalThis.__gmEvSearch || '').trim();
    const _terms = _q.toLowerCase().split(/\s+/).filter(Boolean);
    const _tagDefs = (function () {
      try {
        const gx = gmGlobRead() || {};
        return (gx['gm_tag_db'] && typeof gx['gm_tag_db'] === 'object') ? gx['gm_tag_db'] : {};
      } catch (e) { return {}; }
    })();
    const _hitEv = function (e) {
      if (!_terms.length) return true;
      const parts = [e && e.t, e && e.id, (e && Array.isArray(e.tags)) ? e.tags.join(' ') : ''];
      if (e && Array.isArray(e.tags)) {
        for (const tn of e.tags) {
          const d = _tagDefs[tn];
          if (d && d.定义) { parts.push(String(d.定义)); }
        }
      }
      const hay = parts.join('\n').toLowerCase();
      return _terms.every(function (x) { return hay.indexOf(x) >= 0; });
    };
    const _hiEv = function (s) {
      let out = gmP1Esc(String(s == null ? '' : s));
      if (!_terms.length) return out;
      for (const t of _terms) {
        if (!t) continue;
        const re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
        out = out.replace(re, '<mark>$1</mark>');
      }
      return out;
    };
    globalThis.__gmEvLastDb = db;

    // 按大标签分组（保持池子在事件库里的原始顺序）
    const g0 = gmGlobRead() || {};
    const tagList = Array.isArray(g0['gm_tag_list']) ? g0['gm_tag_list'] : [];
    const groups = {};
    const order = [];
    for (const p of Object.keys(db)) {
      if (p === '日程') continue;
      // ★ 2026-11-21：「AI 生成」是盲盒池，由「AI写」页专管。
      //   gmEvPoolTagMap 里已经跳过了它，但这里原来没跳 → 它会回退进默认大类（都市恋爱），
      //   和「AI写」页的说明「去「内容」页加进我的故事」自相矛盾。
      if (p === 'AI 生成') continue;
      const tag = tagMap[p] || TAG_DEF;
      if (!groups[tag]) { groups[tag] = []; order.push(tag); }
      groups[tag].push(p);
    }
    // 空大类（用户先建、还没放池子的）也要显示
    for (const t of tagList) {
      if (!groups[t]) { groups[t] = []; order.push(t); }
    }

    // ★ v0.71.6：搜索框 + 导入导出那排已搬到内容页顶部的页面级工具条（gmEvToolsHtml）
    let html = '';

    for (const tag of order) {
      const allPools = groups[tag];
      // ★ v0.55.0：搜索时只留「有命中事件」的池；整块没命中的大类直接跳过
      const pools = _terms.length ? allPools.filter(function (p) {
        return (Array.isArray(db[p]) ? db[p] : []).some(_hitEv);
      }) : allPools;
      if (_terms.length && !pools.length) { continue; }
      const total = pools.reduce((s, p) => s + ((Array.isArray(db[p]) ? db[p] : []).filter(_hitEv).length), 0);
      const tid = 'gmplug-tag-' + tag.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
      const tOpen = (_terms.length > 0) || openMap[tid] === true;
      // ★ data-tag 必须挂在 .evtag 外层：拖拽时是用 elementFromPoint + closest('.evtag') 取目标大类的
      html += '<div class="evtag" data-tag="' + gmP1Esc(tag) + '">';
      html += '<div class="evtag-hd" id="' + tid + '-hd" data-gm-click="gmEvToggle" data-gm-a0="' + tid + '"><span class="ar">' + (tOpen ? '▾' : '▸') + '</span> '
        + gmP1Esc(tag) + ' <span style="color:var(--dim);font-weight:400">' + pools.length + ' 池 / ' + total + ' 条</span>'
        + '<button class="evbtn" style="margin-left:6px" title="在该大类下新建池子" data-gm-click="gmEvNewPool" data-gm-a0="' + gmP1Esc(tag) + '">+ 池子</button>'
        + '<button class="evdel" style="margin-left:4px" title="删除整个大类（含其下所有池子）" data-gm-click="gmEvDeleteTag" data-gm-a0="' + gmP1Esc(tag) + '">×</button>'
        + '</div>';
      html += '<div id="' + tid + '" class="evtag-body" style="display:' + (tOpen ? 'block' : 'none') + '">';

      for (const p of pools) {
        const allList = Array.isArray(db[p]) ? db[p] : [];
        const list = _terms.length ? allList.filter(_hitEv) : allList;
        const pid = 'gmplug-pool-' + p.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
        const pOpen = (_terms.length > 0) || openMap[pid] === true;
        const land = (typeof landMap[p] === 'number') ? landMap[p] : '';
        // v0.69.3：超随机/超随机·大世界是"运行时动态生成"；灵感池是用户手写存入的，文案别搞混
        const isRand = (p === '超随机');
        const isWorldRand = (p === '超随机·大世界');
        const isIdeas = (p === '自定义');
        html += '<div class="evpool" data-pool="' + gmP1Esc(p) + '" data-tag="' + gmP1Esc(tagMap[p] || TAG_DEF) + '">';
        // 标题行：名称 + 条数在左，操作按钮收在右侧（设置项全部进「设置」弹窗，不占行）
        // ★ v0.69.6：≡ 拖拽手柄放在**整条最左侧**（用户：放右边容易和按钮误触）
        html += '<div class="evpool-hd" id="' + pid + '-hd">'
          + '<span class="evpool-grip" title="按住拖到其它故事大类，松手即可改归属">&#8801;</span>'
          + '<span class="ar" style="cursor:pointer;color:var(--acc)" data-gm-click="gmEvToggle" data-gm-a0="' + pid + '">' + (pOpen ? '▾' : '▸') + '</span>'
          + '<span class="evpool-nm" data-gm-click="gmEvToggle" data-gm-a0="' + pid + '">' + gmP1Esc(disp(p)) + '</span>'
          + '<span class="evpool-n">' + list.length + ' 条' + ((isRand || isWorldRand) ? ' · 运行时生成' : '') + '</span>'
          + '<span class="evpool-acts">'
          + (isRand ? '<button class="evbtn hot" title="超随机词组设置（题材 / 基调 / 落地内容 / 模板）" data-gm-click="gmRandSuperOpen">随机设置</button>' : '')
          + (isWorldRand ? '<button class="evbtn hot" title="超随机·大世界设置（大成功/大失败概率 / 骰面 / 遭遇 / 落点 / 模板）" data-gm-click="gmRandWorldOpen">骰子设置</button>' : '')
          + (p === '番外' ? '<button class="evbtn hot" title="番外画外设置（类型 / 模板 / 冷却）" data-gm-click="gmOmakeOpen">画外设置</button>' : '')
          + '<button class="evbtn" title="往这个池子新增一条事件" data-gm-click="gmEvShowAddForm" data-gm-a0="' + js(p) + '">+ 加事件</button>'
          + '<button class="evbtn" title="池设置：这个大类的默认值（大标签 / 落地轮数 / 演出基调 / 尺度 / 我的故事 / 改名）" data-gm-click="gmEvOpenPoolEditor" data-gm-a0="' + js(p) + '">&#x2699;&#xFE0E; 池设置</button>'
          + '<button class="evdel" title="删除整个池子" data-gm-click="gmEvDeletePool" data-gm-a0="' + js(p) + '">×</button>'
          + '</span></div>';
        // v0.47.1：池子一句话简介（只给面板看，不进提示词）
        const intro = (typeof gmEvPoolIntro === 'function') ? gmEvPoolIntro(p) : '';
        if (intro) {
          html += '<div class="note" style="color:var(--dim);font-size:10.5px;margin:1px 0 4px 18px">' + gmP1Esc(intro) + '</div>';
        }
        // 事件列表
        html += '<div id="' + pid + '" style="display:' + (pOpen ? 'block' : 'none') + ';margin-top:2px">';
        for (const e of list) {
          const tags = [];
          /* v0.95.2：旧数据 / 面板新建都可能同时有 once 字段与「一次性」标签，
             两样都显示就会变成「once·一次性」。标签在时以标签为准，不重复显示。 */
          const hasOnceTag = Array.isArray(e.tags) && e.tags.indexOf('一次性') >= 0;
          if (e.once && !hasOnceTag) tags.push('once');
          if (Array.isArray(e.tags)) tags.push(...e.tags);
          const t = String(e.t || '');
          /* ★ v0.95.2（2026-12-06）：正文与标签分层 —— 用户反馈标签挤在右侧会让
             「有标签 / 没标签」的正文行宽不一致（行距看起来不一样）。
             现在正文独占第一行，标签单独一行、右对齐在铅笔与 × 下面。 */
          /* ★ v0.96.0（2026-12-06）：事件列表改为**完整展示**，不再截 60 字。
             标签移到下一行后，正文不再被标签挤压，截断只会让同一张列表里的信息分量不均。 */
          html += '<div class="evrow evrow-v2">'
            + '<div class="evrow-main">'
            + '<div class="evtxt">' + _hiEv(t) + '</div>'
            + '<div class="evacts">'
            + '<button class="evbtn" title="编辑事件" data-gm-click="gmEvEditEvent" data-gm-a0="' + js(p) + '" data-gm-a1="' + js(e.id) + '">&#x270E;&#xFE0E;</button>'
            + '<button class="evdel" title="删除事件" data-gm-click="gmEvDelete" data-gm-a0="' + js(p) + '" data-gm-a1="' + js(e.id) + '">×</button>'
            + '</div></div>'
            + (tags.length ? '<div class="evtags">' + gmP1Esc(tags.join('·')) + '</div>' : '')
            + '</div>';
        }
        if (!list.length) {
          html += '<div class="note" style="font-size:11px;line-height:1.6">'
            + (isRand
                ? '（这个池的内容是运行时随机拼出来的，事件库里不存；点右上角「随机设置」改词组）'
                : (isIdeas
                    ? '（灵感池还是空的）在第一页「下一轮注入」框里写好一条，点「+ 把框内这条存进「灵感池」」就会出现在这里。'
                    : '（这个池还没有事件，点右上角「+ 加事件」加一条）'))
            + '</div>';
        }
        html += '</div></div>';
      }
      html += '</div></div>';
    }
    box.innerHTML = html;
  } catch (e) { console.warn('[GM引擎] 事件库展示失败：', e); }
}

/* ★ v0.55.0：事件库搜索。防抖重渲染（避免每敲一个字重建 300 多条），
   重渲染后把焦点和光标放回去，不然输入框一重绘就失焦。 */
function gmEvSearch(v) {
  try {
    globalThis.__gmEvSearch = String(v == null ? '' : v);
    const db = globalThis.__gmEvLastDb;
    if (!db) { return; }
    const _r = (typeof gmUiEnsurePanel === 'function') ? gmUiEnsurePanel() : null;
    const _doc = _r && _r.doc;
    const _el = _doc ? _doc.getElementById('gmplug-evq') : null;
    let pos = null;
    try { pos = _el && _el.selectionStart != null ? _el.selectionStart : null; } catch (e0) {}
    clearTimeout(globalThis.__gmEvSearchT);
    globalThis.__gmEvSearchT = setTimeout(function () {
      try {
        gmUiRenderEventDb(db);
        const r2 = (typeof gmUiEnsurePanel === 'function') ? gmUiEnsurePanel() : null;
        const el2 = r2 && r2.doc ? r2.doc.getElementById('gmplug-evq') : null;
        if (el2) {
          el2.focus();
          if (pos != null) { try { el2.setSelectionRange(pos, pos); } catch (e1) {} }
        }
      } catch (e) { console.warn('[GM引擎] 搜索重渲染失败：', e); }
    }, 150);
  } catch (e) {}
}
try { globalThis.gmEvSearch = gmEvSearch; } catch (e) {}
// ★ 2026-11-21 修复：面板挂在【主页面(parent.document)】上，内联 oninput 也是在父窗口执行的。
//   只挂脚本 iframe 的 globalThis，父窗口里找不到 gmEvSearch → 搜索框输入即报错。
try { if (typeof gmEvExpose === 'function') { gmEvExpose('gmEvSearch', gmEvSearch); } } catch (e) {}

/* ══════════ 新手引导（v0.80.1）· 首次打开面板弹 3 步 ══════════
   为什么弹在面板里而不是只写文档：新手导入脚本后第一眼看到的是面板，
   一堆页签和数字会直接懵；文档要单独去找。所以这里只做最小闭环：
   ① 这是什么 ② 先选口味 ③ 一轮怎么转 —— 三屏，看完就不再弹。
   重看入口在「设置」页。看没看过存 localStorage（每台设备各看一次；
   不写进 extension_settings —— 那是跨设备共享的，换设备应该再看一次）。 */
const GM_GUIDE_SEEN_KEY = 'gm_guide_seen_v1';

function gmGuideSeen() {
  try {
    /* ★ v0.80.1：localStorage 不可用（隐私模式 / 不透明 origin）时**不能当作"已看过"**，
       否则引导永远不弹 —— 真机上就出现过：srcdoc iframe 的 origin 是不透明的，
       一访问 localStorage 就抛 SecurityError，于是被 catch 成"看过了"。
       现在退化成「本次会话内弹一次」：用内存标记兜底。 */
    if (globalThis.__gmGuideSeenMem === true) { return true; }
    return localStorage.getItem(GM_GUIDE_SEEN_KEY) === '1';
  } catch (e) { return globalThis.__gmGuideSeenMem === true; }
}
function gmGuideMarkSeen() {
  try { localStorage.setItem(GM_GUIDE_SEEN_KEY, '1'); } catch (e) {}
  try { globalThis.__gmGuideSeenMem = true; } catch (e2) {}
}
function gmGuideDom() {
  try {
    const r = gmUiEnsurePanel();
    return (r && r.doc) ? r.doc : null;
  } catch (e) { return null; }
}

function gmGuideHtml(step) {
  const n = (step === 2 || step === 3) ? step : 1;
  const heads = {
    1: '这是「外部事件抽签机」',
    2: '先选个口味',
    3: '一轮是怎么转的',
  };
  const bodies = {
    1: '它每轮按你设的比例，从事件库里抽一条，交给叙事者，<b>按当前剧情以合理方式写进正文</b>。<br>'
     + '你不需要改卡，也不需要改世界书。',
    2: '两个按钮，选一个就把<b>权重、参与池、空轮推进方</b>一起配好。<br>'
     + '不确定选哪个 → 选「恋爱向」，以后随时能换。',
    3: '你发消息 → 引擎抽签 → 把「这一轮要发生什么」交给叙事者 → 它按当前剧情写进正文 → 收到回复后记账。<br><br>'
     + '<b>事件会被要求写进正文，不是模型的可选项</b>；但它可以选落地方式（直接 / 先写前兆 / 换个由头），实在不搭才允许留白。<br><br>'
     + '不喜欢就换：<b>抽签 / 注入 / 调权重 / 当轮立刻重roll</b>。',
  };
  const btn = function (label, click, arg, cls) {
    const esc = (typeof gmP1Esc === 'function') ? gmP1Esc : String;
    return '<button class="' + (cls || 'ghost') + '" style="flex:1 1 0;padding:9px 6px;font-size:12.5px;'
      + 'border-radius:9px;border:1px solid rgba(255,255,255,.22);cursor:pointer;'
      + 'background:' + (cls === 'draw' ? 'rgba(223,192,130,.92)' : 'rgba(255,255,255,.07)') + ';'
      + 'color:' + (cls === 'draw' ? '#181308' : '#e8e4dc') + ';font-weight:600"'
      + ' data-gm-click="' + click + '"' + (arg != null ? (' data-gm-a0="' + esc(arg) + '"') : '') + '>'
      + label + '</button>';
  };
  let foot = '';
  if (n === 1) {
    foot = btn('开始配置', 'gmGuideNext', '2', 'draw') + btn('跳过，我自己摸', 'gmGuideDone');
  } else if (n === 2) {
    foot = btn('恋爱向', 'gmGuidePick', '恋爱向', 'draw') + btn('一般向', 'gmGuidePick', '一般向')
      + btn('稍后再说', 'gmGuideNext', '3');
  } else {
    foot = btn('知道了，开始玩', 'gmGuideDone', null, 'draw');
  }
  return '<div style="position:relative;padding:18px 18px 14px;max-width:440px;width:100%;box-sizing:border-box;'
    + 'background:rgba(24,26,34,.97);color:#e8e4dc;border:1px solid rgba(255,255,255,.18);border-radius:14px;'
    + 'box-shadow:0 18px 48px rgba(0,0,0,.55);font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;'
    + 'font-size:13px;line-height:1.7">'
    + '<div style="font-size:10px;letter-spacing:.12em;color:#8f8a80;margin-bottom:3px">新手引导 ' + n + '/3</div>'
    + '<div style="font-weight:700;font-size:15px;margin-bottom:8px;color:#f0d8a4">' + heads[n] + '</div>'
    + '<div style="color:#d8d3c9">' + bodies[n] + '</div>'
    + '<div style="display:flex;gap:8px;margin-top:14px">' + foot + '</div>'
    + '<div style="text-align:right;margin-top:8px"><span data-gm-click="gmGuideDone" style="cursor:pointer;'
    + 'color:#8f8a80;font-size:11px">关闭（设置页可重看）</span></div>'
    + '</div>';
}

/* 显示第 N 屏（1~3）。节点只建一次：mask 里套 box（父子），抬 mask 即可抬整个引导。 */
function gmGuideShow(step) {
  try {
    const doc = gmGuideDom();
    if (!doc) { return false; }
    let mask = doc.getElementById('gmplug-guide-mask');
    let box = doc.getElementById('gmplug-guide');
    if (!box) {
      mask = doc.createElement('div');
      mask.id = 'gmplug-guide-mask';
      mask.style.cssText = 'position:fixed;inset:0;z-index:2147483500;background:rgba(0,0,0,.45);'
        + 'display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
      box = doc.createElement('div');
      box.id = 'gmplug-guide';
      box.style.cssText = 'max-width:100%';
      mask.appendChild(box);
      (doc.documentElement || doc.body).appendChild(mask);
    }
    box.innerHTML = gmGuideHtml(step);
    if (typeof gmUiShowOverlay === 'function') { gmUiShowOverlay(mask || box); }
    else { (mask || box).style.display = 'flex'; }
    return true;
  } catch (e) { console.warn('[GM引擎] 显示新手引导失败：', e); return false; }
}

function gmGuideHide() {
  try {
    const doc = gmGuideDom();
    if (!doc) { return false; }
    const mask = doc.getElementById('gmplug-guide-mask');
    const box = doc.getElementById('gmplug-guide');
    if (typeof gmUiHideOverlay === 'function') {
      if (mask) { gmUiHideOverlay(mask); } else if (box) { gmUiHideOverlay(box); }
    } else if (mask) { mask.style.display = 'none'; }
    return true;
  } catch (e) { return false; }
}

function gmGuideNext(n) {
  gmGuideShow(Number(n) || 1);
  return true;
}
function gmGuideDone() {
  gmGuideHide();
  gmGuideMarkSeen();
  try { gmUiStatus('新手引导已关闭。想重看：设置页 → 新手引导 → 重看'); } catch (e) {}
  return true;
}
/* 屏 2 选口味：直接调用现有的「一键开始」，不新写一套配置逻辑。 */
async function gmGuidePick(name) {
  try {
    gmGuideHide();
    gmGuideMarkSeen();
    if (typeof gmP1QuickStart === 'function') { await gmP1QuickStart(String(name || '恋爱向')); }
    return true;
  } catch (e) { console.warn('[GM引擎] 引导选口味失败：', e); return false; }
}
function gmGuideReplay() { return gmGuideShow(1); }
function gmGuideReset() {
  /* ★ v0.80.3（自查发现）：只删 localStorage 不够 —— 本次会话的内存标记还在，
     面板重开后 gmGuideSeen() 仍然返回 true → "下次开面板会再自动弹"说了做不到。
     这里把内存标记一起清掉。 */
  try { localStorage.removeItem(GM_GUIDE_SEEN_KEY); } catch (e) {}
  try { delete globalThis.__gmGuideSeenMem; } catch (e1) {}
  return gmGuideShow(1);
}

try { globalThis.gmGuideNext = gmGuideNext; } catch (e) {}
try { if (typeof gmUiExposeToParent === 'function') {
  gmUiExposeToParent('gmGuideNext', gmGuideNext);
  gmUiExposeToParent('gmGuideDone', gmGuideDone);
  gmUiExposeToParent('gmGuidePick', gmGuidePick);
  gmUiExposeToParent('gmGuideReplay', gmGuideReplay);
  gmUiExposeToParent('gmGuideReset', gmGuideReset);
} } catch (e) {}
