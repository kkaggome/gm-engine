// 第五页：📝 文案（调度台模板逐句编辑，v0.28.0）
// 存储：全局变量 gm_render_tpl = { key: 文案 }；没改过的项永远跟代码里的默认走。
// 规则：空 = 用默认；「（不输出）」= 这一行不输出。
//
// v0.28.0：按用户意见分两组 ——
//   「常用」（这 6 句最可能需要改）默认展开；
//   其余折进「其它（一般不用改）」，默认收起，并标注不建议修改。
//   预览改成弹出面板（不再让人去按 F12）。

// 常用（用户 2026-11-16 亲自挑的）：空轮 / 落地中两条 / 窗口行 / 暗线空的时候 / 暂停
const TPL_COMMON = ['ev_empty', 'oc_mid', 'oc_last', 'ev_window', 'dark_empty', 'paused'];

function gmTplGetDoc() {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent.document) return window.parent.document;
    if (typeof document !== 'undefined') return document;
  } catch (e) {}
  return null;
}

function gmTplUserMap() {
  try {
    const g = gmGlobRead() || {};
    const m = g['gm_render_tpl'];
    return (m && typeof m === 'object') ? JSON.parse(JSON.stringify(m)) : {};
  } catch (e) { return {}; }
}
async function gmTplWriteMap(m) {
  try {
    await gmGlobWrite({ 'gm_render_tpl': m });
    return true;
  } catch (e) { console.warn('[GM引擎] 写文案失败：', e); return false; }
}

// 保存一句（空 = 恢复默认）
async function gmTplSave(key, val) {
  try {
    const k = String(key || '').trim();
    if (!k) return;
    const m = gmTplUserMap();
    const v = String(val == null ? '' : val);
    if (!v.trim() || v === (typeof TPL_DEF !== 'undefined' ? TPL_DEF[k] : null)) delete m[k];
    else m[k] = v;
    await gmTplWriteMap(m);
    gmUiStatus('已保存文案「' + (TPL_LABELS[k] || k) + '」');
    console.log('[GM引擎] 文案已改：' + k + '（' + v.length + ' 字）');
    gmTplRefresh();
  } catch (e) { console.warn('[GM引擎] 保存文案失败：', e); }
}

// 恢复一句
async function gmTplReset(key) {
  try {
    const k = String(key || '').trim();
    if (!k) return;
    const m = gmTplUserMap();
    if (!(k in m)) { gmUiStatus('「' + (TPL_LABELS[k] || k) + '」本来就没改过'); return; }
    delete m[k];
    await gmTplWriteMap(m);
    gmUiStatus('↩ 已把「' + (TPL_LABELS[k] || k) + '」恢复成官方原文');
    console.log('[GM引擎] 文案已恢复官方：' + k);
    gmTplRefresh();
  } catch (e) { console.warn('[GM引擎] 恢复文案失败：', e); }
}

// 全部恢复官方
async function gmTplResetAll() {
  try {
    const ok = await gmTagAskConfirm('把所有改过的调度台文案恢复成官方原文？\n（只影响调度台文案；引擎协议、协议开关、标签库都不动）');
    if (!ok) return;
    /* ★ v0.94.1：保留**所有** `__` 开头的内部配置。
       以前只白名单保留 __proto / __protoOn → 点「全部恢复官方」会把
       __darkOn（暗线开关）和 __anchor（抽中提示）一起清掉（暗线被静默重开、提示被重置）。
       以后新增任何内部键都不用再改这里。 */
    const cur = gmTplUserMap() || {};
    const keep = {};
    Object.keys(cur).forEach(function (k) {
      if (k.indexOf('__') === 0) { keep[k] = cur[k]; }
    });
    await gmTplWriteMap(keep);
    const _names = { '__proto': '协议正文', '__protoOn': '协议开关', '__darkOn': '暗线开关', '__anchor': '抽中提示' };
    const kept = Object.keys(keep).map(function (k) { return _names[k] || k; });
    gmUiStatus('已全部恢复成官方文案' + (kept.length ? ('（' + kept.join('、') + ' 保留原样）') : ''));
    console.log('[GM引擎] 全部文案已恢复官方' + (kept.length ? ('｜保留：' + kept.join('、')) : ''));
    gmTplRefresh();
  } catch (e) { console.warn('[GM引擎] 全部恢复失败：', e); }
}

// 从默认文案里抽出占位符清单（面板上提示"这些别删"）
function gmTplVarsOf(text) {
  const out = [];
  const re = /\{([^{}]+)\}/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    if (out.indexOf(m[1]) < 0) out.push(m[1]);
  }
  return out;
}

// 「其它」折叠区开关（记住状态）
function gmTplToggleOther() {
  try {
    const cur = gmFoldIsOpen('tpl_other', false);
    globalThis.__gmFold = globalThis.__gmFold || {};
    globalThis.__gmFold['tpl_other'] = !cur;
    gmTplRefresh();
  } catch (e) {}
}

// 单句编辑卡片
function gmTplItemHtml(k, user) {
  const def = TPL_DEF[k];
  const cur = (typeof user[k] === 'string') ? user[k] : def;
  const changed = (typeof user[k] === 'string');
  const vars = gmTplVarsOf(def);
  const varTip = vars.length
    ? ('占位符（别删）：' + vars.map(v => '{' + v + '}').join(' '))
    : '这一句没有占位符，随便改';
  return '<div class="tagbox">'
    + '<div class="tagrow">'
    + '<b style="font-size:12px">' + gmP1Esc(TPL_LABELS[k] || k) + '</b>'
    + (changed ? '<span class="tagchip" style="font-size:10px">已改</span>' : '')
    + '<span style="flex:1 1 auto"></span>'
    + '<button class="evbtn" title="恢复这句官方原文" data-gm-click="gmTplReset" data-gm-a0="' + k + '">↺</button>'
    + '</div>'
    + '<textarea class="txt" rows="3" style="width:100%;box-sizing:border-box;font-size:11.5px"'
    + ' data-gm-change="gmTplSave" data-gm-a0="' + k + '" data-gm-a1="@value">' + gmP1Esc(cur) + '</textarea>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px">' + gmP1Esc(varTip)
    + '　·　填「（不输出）」= 这一行不输出</div>'
    + '</div>';
}

function gmTplRenderPage() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const page = d.getElementById('gmplug-page');
    if (!page) return;
    const user = gmTplUserMap();
    const allKeys = Object.keys(TPL_DEF);
    const commonKeys = TPL_COMMON.filter(k => allKeys.indexOf(k) >= 0);
    const otherKeys = allKeys.filter(k => TPL_COMMON.indexOf(k) < 0);
    const otherOpen = gmFoldIsOpen('tpl_other', false);

    let commonHtml = '';
    for (const k of commonKeys) commonHtml += gmTplItemHtml(k, user);

    let otherHtml = '';
    // 收起时**不渲染**（不是只藏起来）—— 满足"点进去才看到"
    if (otherOpen) for (const k of otherKeys) otherHtml += gmTplItemHtml(k, user);

    // ★ v0.63.0：整块「调度台文案」可折叠
    // ★ v0.65.2：默认也改成收起（用户：主模型侧文案内部也要自己点开）
    const _docOpen = gmFoldIsOpen('tpl_doc', false);
    const _mainOpen = gmFoldIsOpen('set_main_text', false);
    page.innerHTML = '<div class="card">'
      + '<div class="ct foldhead" data-f="set_main_text" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none">'
      + '<span class="ar">' + (_mainOpen ? '▾' : '▸') + '</span> <span class="ft-label">主模型侧文案</span>'
      + '<span class="note">注入给写正文的主模型 · 与 AI 事件提示词无关 · 点标题展开</span></div>'
      + '<div class="foldbody" data-f="set_main_text" style="display:' + (_mainOpen ? 'block' : 'none') + '">'
      + '<div class="note" style="color:var(--dim);font-size:10.5px;margin:4px 0 2px">'
      + '这两块决定「模型怎么回写」和「它每轮看到什么」，影响<b>所有聊天</b>。改之前建议先用「预览」看一眼效果。</div>'
      + (typeof gmProtoCardHtml === 'function' ? gmProtoCardHtml() : '')
      /* 2026-12-14：锚定注入已停用，编辑卡片一并摘掉 */
      + '<div class="ct foldhead" data-f="tpl_doc" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" style="cursor:pointer;user-select:none;margin-top:10px">'
      + '<span class="ar">' + (_docOpen ? '▾' : '▸') + '</span> <span class="ft-label">调度台文案</span>'
      + '<span class="note">改完点别处（失焦）即保存 · 点标题收起</span></div>'
      + '<div class="foldbody" data-f="tpl_doc" style="display:' + (_docOpen ? 'block' : 'none') + '">'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:4px 0 6px">'
      + '这里就是注入给模型的「GM 调度台」那一段。<b>{xxx}</b> 是自动填的变量，<b>删了那块就是空的</b>；'
      + '整行不想要 → 填「<b>（不输出）</b>」。</div>'
      /* ★ v0.80.3（用户实测）：两个预览按钮位置不一致——这里是 2 个按钮均分（预览落左半），
         AI 提示词那边是 4 个按钮均分（预览在最右）。统一成「预览贴右」：
         把预览放到行末 + margin-left:auto 吸收左侧空间，它就会固定停在右边。 */
      + '<div class="mv"><button class="ghost" style="flex:0 0 auto" data-gm-click="gmTplResetAll">↺ 全部恢复官方</button>'
      + '<button class="draw" style="margin-left:auto;flex:0 0 auto;min-width:96px" data-gm-click="gmTplPreview">预览</button></div>'
      + '<div class="ct" style="font-size:12.5px;margin-top:10px">常用（建议改这里）</div>'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:4px 0 8px">这几句是最可能要按你的口味调的地方。</div>'
      + commonHtml
      + '<div class="ct foldhead" data-gm-click="gmTplToggleOther" data-f="tpl_other" style="cursor:pointer;user-select:none;margin-top:10px;font-size:12.5px">'
      + '<span class="ar">' + (otherOpen ? '▾' : '▸') + '</span>'
      + '<span class="ft-label">其它（一般不用改，' + otherKeys.length + ' 句）</span>'
      + '<span class="note">点标题展开 · 不建议修改</span></div>'
      + '<div class="foldbody" data-f="tpl_other" style="display:' + (otherOpen ? 'block' : 'none') + '">'
      + '<div class="note" style="color:var(--warn);font-size:11px;margin:4px 0 8px">'
      + '这些是引擎跟调度台之间的固定格式（尤其带 {ID} {轮数} {事件} 的），'
      + '改坏了会读不到状态。除非你很清楚，否则别动。</div>'
      + otherHtml + '</div>'
      + '</div></div></div>';
  } catch (e) { console.warn('[GM引擎] 文案页渲染失败：', e); }
}

// 预览：弹出面板，显示用「当前文案 + 示例数据」拼出来的调度台
function gmTplPreview() {
  try {
    const d = gmTplGetDoc();
    if (!d) return;
    const pick = {
      id: 'e_sample', t: '示例事件正文（这里是你抽到的那条事件）', bucket: '甜蜜', scale: '低·心动冲动',
      land: 2, once: false,
    };
    const state = {
      暗线: [{ 名称: '示例暗线', 表面: '他最近总是晚归', 线索: '口袋里的陌生收据', 引爆条件: '被发现', 进度: '未推进' }],
      占用: null,
      暂停: false,
      why: '随机·甜蜜桶',
      pool: [],
    };
    const txt = gmRenderDispatch(pick, state, {});
    const ZD = ((typeof GM_Z !== 'undefined' && GM_Z.dlg) ? GM_Z.dlg : 2147483401);
    const ZM = ((typeof GM_Z !== 'undefined' && GM_Z.dlgMask) ? GM_Z.dlgMask : 2147483400);
    /* ★ v0.70.6：改成真弹窗，并修掉「预览跑很下面」。
       根因：原来 `appendChild(d.body)`。美化主题常给 body 加 transform/filter，
       而 `position:fixed` 一旦遇到祖先有 transform，就改成"相对那个祖先定位" →
       窗子被推到文档很下面（本项目 2026-11-13 踩过的同一个坑）。
       正确做法：**挂 documentElement**（html 一般不会被 transform），并加一层遮罩 —— 这才是"弹窗"。 */
    let mask = d.getElementById('gmplug-tplprev-mask');
    if (!mask) {
      mask = d.createElement('div');
      mask.id = 'gmplug-tplprev-mask';
      mask.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:' + ZM + ';'
        + 'background:rgba(0,0,0,.5);display:none';
      try { gmUiStamp(mask); } catch (eM) {}
      (d.documentElement || d.body).appendChild(mask);
      /* ★ v0.78.1：点遮罩关闭，但**点弹窗自己不能关**。
         弹窗现在是遮罩的子节点（见下），点击会冒泡到遮罩 → 不判 target 会把弹窗点没了。 */
      mask.addEventListener('click', function (ev) {
        if (ev && ev.target !== mask) { return; }
        const b0 = d.getElementById('gmplug-tplprev');
        try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(mask, b0); } } catch (eU) {}
        try { mask.style.display = 'none'; } catch (e1) {}
        if (b0) { b0.style.display = 'none'; }
      });
    }
    let box = d.getElementById('gmplug-tplprev');
    if (!box) {
      box = d.createElement('div');
      box.id = 'gmplug-tplprev';
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);'
        // ★ v0.70.5：原来写死 z-index:100001，而主面板是 2147483000 → 手机/窄屏上预览窗被面板严严实实盖住。
        //   统一走 GM_Z.dlg（和所有弹窗同一层），并带上主题属性，浅色主题下不会发黑。
        + 'z-index:' + ZD + ';'
        + 'background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:14px;'
        + 'width:min(92vw,600px);max-height:82vh;box-shadow:0 8px 24px rgba(0,0,0,.6)';
      try { box.setAttribute('data-theme', gmUiThemeName()); } catch (eT) {}
      try { gmUiStamp(box); } catch (eS) {}
      /* ★ v0.78.1（review 指出、机制已核实）：弹窗必须是**遮罩的子节点**。
         原来是兄弟结构（都挂在 documentElement）→ gmUiPlaceOverlay 只能把 box 单独送进
         浏览器的 Top Layer，而遮罩留在普通层。Top Layer 的叠放**无视 z-index**，
         一旦主面板也在 Top Layer（手机上 html 带 transform 时会发生），
         遮罩就跑到面板下面 → 玩家点弹窗外面时**根本挡不住**，会直接点中底下主面板的按钮。
         改成父子后：只需把遮罩一个节点送进 Top Layer，既挡住面板、又绝不会盖住弹窗自己。 */
      mask.appendChild(box);
    } else if (box.parentNode !== mask) {
      // 老版本把弹窗挂在 body / documentElement 上（兄弟结构）→ 收回遮罩里
      try { mask.appendChild(box); } catch (e2) {}
    }
    /* ★ v0.78.2（用户 2026-11-24 要求）：预览里给出「这次大约要花多少 token」。
       主模型实际收到的是**两块**：调度台（含抽中的事件）+ 协议块（六段回写要求），
       所以分开列、再给合计 —— 只报一个总数的话，你不知道钱花在哪一块。
       协议块开关关着时明确写「已关闭，不注入」，否则 0 会被当成「漏算了」。 */
    let _tokLine = '';
    try {
      let _proto = '', _protoOn = false;
      try { _protoOn = (typeof gmProtoOn === 'function') && gmProtoOn(); } catch (e1) {}
      try { if (_protoOn && typeof gmProtoEffText === 'function') { _proto = gmProtoEffText() || ''; } } catch (e2) {}
      if (typeof gmTokenLineHtml === 'function') {
        _tokLine = gmTokenLineHtml([
          { label: '调度台', text: txt },
          { label: '协议块', text: _proto, note: '（已关闭，不注入）' },
        ]);
      }
    } catch (eTok) {}
    box.innerHTML = '<div style="font-weight:700;margin-bottom:8px">预览（示例数据）</div>'
      + _tokLine
      + '<div style="font-size:11px;color:#9a9ab0;margin-bottom:6px">'
      + '这是模型实际会看到的样子 —— 换成示例事件/示例暗线渲染的，你改的每一句都会体现在里面。</div>'
      + '<textarea readonly rows="16" style="width:100%;box-sizing:border-box;background:var(--bg);color:var(--txt);'
      + 'border:1px solid var(--line);border-radius:6px;padding:8px;font-size:11.5px;line-height:1.5">'
      + gmP1Esc(txt) + '</textarea>'
      + '<div style="text-align:right;margin-top:10px">'
      /* ★ v0.80.0（review 指出、已核实）：关闭按钮原来写死 background:#555 + color:var(--txt)。
         而 --txt 只定义在 #gmplug-panel 上，这个弹窗挂在 documentElement 外取不到 →
         浅色主题下变成"深灰底 + 深色字"，几乎看不见。改成透明底 + 继承当前文字色。 */
      + '<button id="gmplug-tplprev-close" style="background:transparent;color:inherit;border:1px solid rgba(127,127,127,.45);'
      + 'border-radius:4px;padding:6px 14px;cursor:pointer">关闭</button></div>';
    box.style.display = 'block';
    try { if (mask) { mask.style.display = 'block'; } } catch (e3) {}
    // ★ v0.71.9：手机上贴边全宽 + 送进置顶层（否则 html 有 transform 时会跑到面板后面）
    try { if (typeof gmUiPlaceOverlay === 'function') { gmUiPlaceOverlay(mask, box); } } catch (eP) {}
    const closePrev = function () {
      // ★ v0.72.0：先摘置顶层再藏（这两个节点是常驻的，不摘会一直以 :popover-open 留在 top layer）
      try { if (typeof gmUiUnpopoverPair === 'function') { gmUiUnpopoverPair(mask, box); } } catch (e0) {}
      try { box.style.display = 'none'; } catch (e1) {}
      try { if (mask) { mask.style.display = 'none'; } } catch (e2) {}
    };
    const cb = d.getElementById('gmplug-tplprev-close');
    if (cb) cb.onclick = closePrev;
    console.log('[GM引擎] 文案预览：\n' + txt);
  } catch (e) { console.warn('[GM引擎] 预览失败：', e); }
}

gmEvExpose('gmTplSave', gmTplSave);
gmEvExpose('gmTplReset', gmTplReset);
gmEvExpose('gmTplResetAll', gmTplResetAll);
gmEvExpose('gmTplRenderPage', gmTplRenderPage);
gmEvExpose('gmTplPreview', gmTplPreview);
gmEvExpose('gmTplToggleOther', gmTplToggleOther);
