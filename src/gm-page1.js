// GM 调度引擎 · 第一页（抽签 / 锁定 / 注入 / 清空 + 池子权重 + 自检）
// 交互与外观沿用 V2.50「事件调度台」的抽签框：概率滑块 → 暂停条 → 下一轮注入（hero）
//   → 屏蔽词 → 池子权重（折叠） → 自检。
// 刻意去掉的 V2.50 内容（用户明确不要）：批量档位按钮（全部关闭/全部恢复/存为自定义）、
//   推进权重（本轮主动方）——插件引擎目前不需要这两块。
//
// 本页所有 UI 挂在主页面(parent.document)，按钮 onclick 在父窗口作用域执行，
// 因此所有回调必须挂到 window.parent（gmP1Expose）。

const P1_PROB_DEFAULT = 50;

function gmP1Expose(name, fn) {
  try { globalThis[name] = fn; } catch (e) {}
  try { if (typeof window !== 'undefined' && window.parent && window.parent !== window) window.parent[name] = fn; } catch (e) {}
  try { if (typeof window !== 'undefined' && window.top && window.top !== window) window.top[name] = fn; } catch (e) {}
}

function gmP1Doc() {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent.document) return window.parent.document;
    if (typeof document !== 'undefined') return document;
  } catch (e) {}
  return null;
}

function gmP1Esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ★ v0.70.5：抽签要用同一份「我的故事」名单（以前只做第一页显示过滤，和实际抽签两套）
function gmMyPoolFilter() {
  if(typeof gmRSelection==='function'){
    const s=gmRSelection(gmRead(),gmGlobRead());
    if(s)return Object.keys(s.pools);
  }
  try {
    const g = gmGlobRead() || {};
    const a = g['gm_my_pools'];
    if (Array.isArray(a)) return a.slice();     // 空数组 = 一个都不要（用户明确挑过）
  } catch (e) {}
  return null;                                   // null = 从没挑过 → 全部
}

// 当前生效权重（chat 变量优先；缺 key 回退出厂值）
// ★「我的故事」：第一页只显示用户从「内容」页挑进集合的池子；没挑过（空）= 显示全部
function gmP1MyPools(db) {
  try {
    const g = gmGlobRead() || {};
    const arr = g['gm_my_pools'];
    // 数组（哪怕是空的）= 用户明确挑过；空数组就是"一个都不要"
    if (Array.isArray(arr)) return arr.filter(p => db && db[p] !== undefined);
  } catch (e) {}
  return null;   // null = 从没挑过 → 全部
}
function gmP1Weights(db) {
  const tree = gmRead() || {};
  const wsrc = (tree.事件调度 && tree.事件调度.权重) || {};
  const out = {};
  // ★ 返回【全部】池子（不再按「我的故事」过滤）—— 第一页要能看见没加入的池子，才能点「加入」
  for (const p of Object.keys(db || {})) {
    if (p === '日程') continue;
    /* ★ v0.74.0：「AI 生成」不再是可抽池 —— 它走「「AI写」页 → 尝鲜比例」那条独立通道。
       所以第一页不该再给它一行权重（否则你会以为调它能控制 AI 事件出现频率，其实不能）。 */
    if (p === 'AI 生成') continue;
    out[p] = (typeof wsrc[p] === 'number') ? wsrc[p]
      : ((typeof gmPoolDefaultWeight === 'function') ? gmPoolDefaultWeight(p)
        : (typeof DEF_WEIGHTS[p] === 'number' ? DEF_WEIGHTS[p] : 10));
  }
  /* ★ v0.97.12：超随机是**运行时动态生成**的池（事件库里永远 0 条），
     所以上面按事件库遍历时它不在里面 —— 于是「一般向」名单里给它写的 3 永远进不了权重表，
     抽签时 pickBucket 回退到 DEF_WEIGHTS 的 10（静默按 10 抽），面板上也看不见这一行。
     补一行，让方案里的数字能写进去、也能被用户看见和调。
     没参与它时（恋爱向）权重会被写成 0，行为不变。
     ★ 只在事件库非空时补：清空事件库后仍要显示「当前没有池子」，不能凭空留一行。 */
  if (Object.keys(db || {}).length && out['超随机'] === undefined) {
    out['超随机'] = (typeof wsrc['超随机'] === 'number') ? wsrc['超随机']
      : ((typeof DEF_WEIGHTS['超随机'] === 'number') ? DEF_WEIGHTS['超随机'] : 10);
  }
  if (Object.keys(db || {}).length && out['超随机·大世界'] === undefined) {
    out['超随机·大世界'] = (typeof wsrc['超随机·大世界'] === 'number') ? wsrc['超随机·大世界']
      : ((typeof DEF_WEIGHTS['超随机·大世界'] === 'number') ? DEF_WEIGHTS['超随机·大世界'] : 5);
  }
  return out;
}

// 注入槽状态行（贴着四个按钮，告诉你现在到底武装了什么）
function gmP1SlotInfo(tree) {
  const 调度 = tree.事件调度 || {};
  const force = 调度.强制注入 || null;
  const cd = tree.事件冷却 || {};
  const oc = 调度.占用 || null;
  const parts = [];
  if (force && force.t) {
    const p = [];
    p.push('已武装 <b>' + gmP1Esc(force.id || '?') + '</b>（' + gmP1Esc(force.桶 || force.bucket || '自定义') + '）');
    if (force.锁死 === true) p.push('锁定中');
    const left = Number(cd[force.id]) || 0;
    if (left > 0) p.push('冷却中剩 ' + left + ' 轮（注入无视冷却）');
    parts.push(p.join('｜'));
  } else {
    parts.push('未武装：抽签只填框，点「注入」才生效');
  }
  if (oc && Number(oc.剩余) > 0) parts.push('占用锁：' + gmP1Esc(oc.id) + ' 剩 ' + Number(oc.剩余) + ' 轮');
  return parts.join('<br>');
}

// 渲染第一页
function gmP1Render(state, lastPick) {
  const doc = gmP1Doc();
  if (!doc) return;
  const page = doc.getElementById('gmplug-page');
  if (!page) return;

  const tree = gmRead() || {};
  const 调度 = tree.事件调度 || {};
  const paused = 调度.暂停 === true;
  const prob = (typeof 调度.随机概率 === 'number') ? 调度.随机概率 : P1_PROB_DEFAULT;
  /* ★ v0.73.2：余韵从「设置页」搬到第一页（它管的是抽签行为，和概率/暂停同类）。
     用户要求：外面只留一句简单解释，详细说明收进问号里。 */
  const qc = (typeof gmQuietCfg === 'function') ? gmQuietCfg() : { on: true, rounds: 2, pools: [] };
  const g = gmGlobRead() || {};
  // ★ 合并种子：存储里缺的池子（例如后加的「超随机」「自定义」）也要显示出来。
  //   只读存储的话，新加的池子在面板上永远看不到，但抽签又用得着它。
  const rawDb = g[EVENT_DB_KEY] || {};
  // ★ 关键：只有「从没存过」才用内建种子补齐显示；
  //   如果存储里是**空对象**（用户点了「内容」页「🗑 清空事件库」），就说明他是真的一个池都不要了，
  //   此时再和 EVENT_DB 合并 → 20 个空池子又冒出来 → 「当前没有池子」的提示永远看不到。
  // ★ 2026-11-21：存储里只要有库，就**只用**存储里的库。
  //   原来无条件 Object.assign(EVENT_DB, rawDb)：单独删掉一个出厂池后，它会带着出厂条数复活
  //   （面板显示"池里 18 条"、权重也能调，但抽签读的是存储，实际永远抽不到）。
  const _storedDb = (g[EVENT_DB_KEY] && typeof g[EVENT_DB_KEY] === 'object') ? g[EVENT_DB_KEY] : null;
  const dbCleared = !!(_storedDb && Object.keys(_storedDb).length === 0);
  const hasStore = !!(_storedDb && Object.keys(_storedDb).length > 0);
  const db = hasStore
    ? Object.assign({}, _storedDb)
    : (dbCleared ? {} : JSON.parse(JSON.stringify((typeof EVENT_DB !== 'undefined' ? EVENT_DB : {}))));
  globalThis.__gmUiLastDb = db;   // 存一份给「出厂 / 还原」算池子清单（不必重复读全局变量）
  const force = 调度.强制注入 || null;
  const slot = 调度.抽签槽 || null;
  // ★ 框里显示什么：已武装 → 武装的那条；否则 → 刚抽到但还没武装的那条（抽签槽）。
  //   原来这里只读「强制注入」，于是抽签填进框 → 面板一刷新 → 框被回填成空，
  //   用户接着点「注入」就被当成「取消注入」（框空）—— 表现为「抽到了却注入不进去」。
  const forceText = (force && force.t) ? String(force.t)
    : ((slot && slot.t) ? String(slot.t) : '');
  const isLocked = !!(force && force.锁死 === true);
  const forceArmed = !!(force && force.t && force.已用 !== true);
  const mask = (typeof tree.屏蔽事件 === 'string') ? tree.屏蔽事件 : '';
  const W = gmP1Weights(db);
  const mineArr = gmP1MyPools(db);
  const inMineOf = (k) => (mineArr === null) ? true : (mineArr.indexOf(k) >= 0);

  // 权重总和只算「我的故事」里的池子（百分比才是"实际会被抽到的"）
  let tot = 0;
  for (const k of Object.keys(W)) {
    if (!inMineOf(k)) continue;
    const v = Number(W[k]) || 0;
    if (v > 0) tot += v;
  }

  // ★「自定义」池在界面上叫「灵感池」（数据 key 不动，只换显示名）
  const gmPoolName = (k) => (k === '自定义') ? '灵感池' : k;

  // 池子权重行：我的故事里的排前面，没加入的排后面并变淡
  const inList = [], outList = [];
  for (const k of Object.keys(W)) { (inMineOf(k) ? inList : outList).push(k); }

  function rowOf(k) {
    const isIn = inMineOf(k);
    const cnt = Array.isArray(db[k]) ? db[k].length : 0;
    const pctTxt = (tot > 0 && isIn) ? ('≈' + (Number(W[k]) / tot * prob).toFixed(1) + '%') : '—';
    /* ★ v0.94.1（用户 2026-12-04 采纳方案 A）：
       `.lb` 本来就是上下两行（池名 / 池里 N 条）。把「池里 N 条」收进第一行，
       第二行让给池简介 —— 默认零增高、一眼看清；长简介点一下原地展开，不再用 ? 和弹窗。 */
    const intro = (typeof gmEvPoolIntro === 'function') ? String(gmEvPoolIntro(k) || '').trim() : '';
    const subTxt = intro || '（暂无简介）';
    return '<div class="row bk" style="opacity:' + (isIn ? '1' : '.52') + '">'
      + '<span class="lb gm-plb" title="' + gmP1Esc(subTxt) + '" data-gm-click="gmP1ToggleIntro" data-gm-a0="@this">'
      + '<span class="gm-pnm">' + gmP1Esc(gmPoolName(k)) + '<em>' + cnt + '</em></span>'
      + '<i class="gm-pintro">' + gmP1Esc(subTxt) + '</i>'
      + '</span>'
      + '<input class="gmplug-w" data-b="' + gmP1Esc(k) + '" type="number" min="0" max="60" placeholder="0" value="' + (Number(W[k]) || 0) + '" data-gm-input="gmP1Recalc" data-gm-change="gmP1AutoSave">'
      + '<span class="pc">' + pctTxt + '</span>'
      + '<button class="evbtn gmplug-mine" data-pool="' + gmP1Esc(k) + '" data-mine="' + (isIn ? '1' : '0') + '" style="font-size:10.5px;margin-left:4px" data-gm-click="gmP1ToggleMy" data-gm-a0="@this">' + (isIn ? '移出' : '加入') + '</button>'
      + '</div>';
  }
  let wRows = '';
  if (Object.keys(W).length === 0) {
    wRows = '<div class="note" style="color:var(--warn);padding:10px 0;font-size:12.5px">当前没有池子，请先到<b>「内容」页「事件库」</b>新建池子。</div>';
  } else {
    for (const k of inList) wRows += rowOf(k);
    if (outList.length) {
      /* ★ v0.80.0（用户提的收纳）：未加入的池默认折叠起来。
         池子到 30 个之后，这堆"还没加入"的灰行会把卡片拉得很长，而平时根本不用看。
         折叠后默认视图只剩已加入的那些；折叠状态存 globalThis → 重绘后仍然保持。 */
      const _outOpen = globalThis.__gmOutOpen === true;
      wRows += '<div class="foldhead" data-gm-click="gmP1ToggleOut" data-gm-a0="@this" style="margin:8px 0 2px;cursor:pointer">'
        + '<span class="ar">' + (_outOpen ? '▾' : '▸') + '</span>'
        + '<span class="ft-label" style="color:var(--dim);font-size:11px">未加入的池（' + outList.length + ' 个）· 点开展开</span>'
        + '</div>'
        + '<div data-out="1" style="display:' + (_outOpen ? 'block' : 'none') + '">';
      for (const k of outList) wRows += rowOf(k);
      wRows += '</div>';
    }
  }

  // 屏蔽标签（v0.23.0）：勾上 = 带这个标签的事件不抽。
  //   候选 = 标签库里所有「事件标签」（排除尾部标签和「一次性」）；
  //   当前屏蔽集合里如果还有标签库没有的名字，也一起列出来（防止设置丢失看不见）。
  // ★ v0.24.0：不再把所有标签铺成一排勾选框（标签一多会撑爆面板）
  //   改成「已屏蔽的显示成 chips（点 × 解除）」+「下拉新增」
  const blockedList = gmBlockedTags(tree);
  /* ★ v0.80.2（用户新手机实测后）：gmBlockedTags 现在只推新名了，但用户库里
     （聊天级「屏蔽标签」数组 / 迁移前设过的）仍可能存着旧名 → 显示层再兜一次：
     旧名映射成新名显示、同一个显示名只出现一行；点 × 传的仍是**真实存着的那个名字**（否则删不掉）。 */
  const _compDisp = function (n) {
    try {
      const m = (typeof GM_COMP_RENAME !== 'undefined') ? GM_COMP_RENAME : null;
      const s = String(n == null ? '' : n);
      return (m && m[s]) ? String(m[s]) : s;
    } catch (e0) { return String(n == null ? '' : n); }
  };
  const _blkSeen = {};
  const _blkRows = [];
  for (const n of blockedList) {
    const d = _compDisp(n);
    if (_blkSeen[d]) { continue; }
    _blkSeen[d] = 1;
    _blkRows.push({ disp: d, real: n });
  }
  let blkChips = '';
  for (const r of _blkRows) {
    blkChips += '<span class="tagchip">' + gmP1Esc(r.disp)
      + '<b title="解除屏蔽" data-gm-click="gmP1BlockRemove" data-gm-a0="' + gmP1Esc(r.real) + '">×</b></span>';
  }
  if (!_blkRows.length) {
    blkChips = '<span class="note" style="color:var(--dim)">（当前不屏蔽任何标签：所有事件都可能被抽到）</span>';
  }
  let blkOpts = '<option value="">+ 添加屏蔽标签…</option>';
  try {
    const tagDb = gmTagDbEnsure();
    const cands = Object.keys(tagDb).filter(n =>
      n !== '一次性' && String((tagDb[n] || {}).类型 || '') !== '尾部' && String((tagDb[n] || {}).类型 || '') !== '尺度'
      && blockedList.indexOf(n) < 0
      /* ★ v0.80.2：已废弃的旧标签名不再出现在「添加屏蔽标签」下拉里（它们会被迁移改名）。 */
      && !(typeof GM_COMP_RENAME !== 'undefined' && GM_COMP_RENAME[n]));
    for (const n of cands) blkOpts += '<option value="' + gmP1Esc(n) + '">' + gmP1Esc(n) + '</option>';
    if (!cands.length) blkOpts = '<option value="">（没有可加的标签了）</option>';
  } catch (e) {}

  /* ★ v0.71.11（用户要求）：空轮推进方权重可调。
     引擎里原来写死 DEF_PUSH（char 40 / 双方 25 / 外力 20 / user 15）。
     好消息是不用改引擎：两个调用点本来就写的是「调度.推进权重 || DEF_PUSH」，
     所以只要把值写进 事件调度.推进权重 就生效。这里做界面 + 保存。 */
  const PUSH_KEYS = [['char', '角色独立', '由角色自己主动做一件事（不是被推着走）'],
    ['双方', '双方交集', '两人之间的互动把剧情往前带'],
    ['外力', '外力', '外部突发/环境/第三方推动'],
    ['user', '牵动玩家', '把球踢给玩家，等玩家回应']];
  const pushW = (function () {
    const cur = (tree && tree.事件调度 && tree.事件调度.推进权重) || {};
    const out = { char: 40, '双方': 25, '外力': 20, user: 15 };
    for (const k of ['char', '双方', '外力', 'user']) {
      if (typeof cur[k] === 'number' && isFinite(cur[k])) { out[k] = Math.max(0, Math.min(100, Math.round(cur[k]))); }
    }
    return out;
  })();
  const pushTot = pushW.char + pushW['双方'] + pushW['外力'] + pushW.user;
  /* ★ v0.87.0（用户 2026-12-03）：推进方总开关。
     默认开（undefined / 只有显式 false 才算关）—— 不打扰老用户。
     为什么不复用「推进权重全 0」：四个 0 会被 gmActText 兜底成「双方」，
     等于关不掉；必须给一个独立的开关字段。 */
  const pushOn = (tree && tree.事件调度 && tree.事件调度.推进开关 !== false);
  let pushRows = '';
  for (const it of PUSH_KEYS) {
    const k = it[0];
    const v = pushW[k];
    const pct = pushTot > 0 ? Math.round(v * 100 / pushTot) : 0;
    pushRows += '<div class="row" style="gap:8px;align-items:center;margin:5px 0">'
      + '<span class="lb" title="' + gmP1Esc(it[2]) + '">' + gmP1Esc(it[1]) + '</span>'
      + '<input class="gmplug-push" type="number" min="0" max="100" step="1" value="' + v + '"'
      + ' data-b="' + k + '" data-gm-change="gmP1PushSet" data-gm-a0="' + k + '" data-gm-a1="@value">'
      + '<span class="pc">' + pct + '%</span></div>';
  }

  page.innerHTML = `
    <div class="card">
      <div class="ct">抽签概率<span class="note">每轮多大几率注入一个事件</span></div>
      <div class="row" style="gap:8px;align-items:center;margin:2px 0">
        <input id="gmplug-prob" type="range" min="0" max="100" step="5" value="${prob}" style="--p:${prob}%" aria-label="抽签概率" data-gm-input="gmP1ProbInput|gmP1Recalc" data-gm-a0="@value" data-gm-change="gmP1SaveProb">
        <span class="big" id="gmplug-probv">${prob}%</span>
        <button id="gmplug-pausebtn" class="onoff ${paused ? 'on' : 'off'}" style="flex:0 0 42px" title="${paused ? '恢复抽签（当前已暂停）' : '暂停抽签（只停抽签：不再抽新事件；已抽到事件的冷却/占用仍随轮数递减；注入/锁定不受影响）'}" data-gm-click="gmP1TogglePause">${paused ? '▶&#xFE0E;' : '⏸&#xFE0E;'}</button>
      </div>
    </div>

    <div class="card hero">
      <div class="ct">下一轮注入<span class="note">抽签只看，注入才生效</span>${(typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('p1_inj') : ''}</div>
      ${(typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('p1_inj', '注入与锁定<b>无视冷却</b>，落地后冷却重新登记。<br>框里只放<b>正文</b>，方便你改；真正发出去时引擎会自动补上「<b>（标签：…）</b>」和「<b>（基调：…）</b>」。') : ''}
      <div class="mv" style="margin-top:0;margin-bottom:7px">
        <button id="gmplug-draw" class="draw" title="按权重抽一条，只填进框里给你看，不生效"${paused ? ' disabled' : ''} data-gm-click="gmP1Roll">&#x2684;&#xFE0E; 抽签</button>
        <button id="gmplug-inject" class="${forceArmed ? 'ghost' : 'draw'}" title="把框里的文字定为下一次生成的事件"${isLocked ? ' disabled' : ''} data-gm-click="gmP1Inject">注入</button>
        <button id="gmplug-lock" class="ghost" title="把上一条回复里实际发生的事件定为「下一轮再演一次」。只锁这一轮：下一条消息发出后自动失效；想提前解除点「清空」" data-gm-click="gmP1Lock">锁定</button>
        <button id="gmplug-forceclr" class="ghost" style="flex:0 0 52px" title="清掉框里的文字，同时解除注入和锁定" data-gm-click="gmP1Clear">&#x00D7; 清空</button>
      </div>
      <textarea id="gmplug-force" rows="4" data-orig="${gmP1Esc(forceText)}" placeholder="留空 = 不注入。&#10;例：两人被关进必须说真话才能出去的房间。">${gmP1Esc(forceText)}</textarea>
      <div class="note" id="gmplug-slotinfo" style="margin-top:7px;color:var(--dim);font-size:11px">${gmP1SlotInfo(tree)}</div>
      <div class="mv"><button id="gmplug-tolib" class="ghost" data-gm-click="gmP1ToLib">+ 把框内这条存进「灵感池」</button></div>
      <div class="maskrow">
        <div class="mt"><b style="color:var(--txt)">屏蔽词</b>　事件正文含这些词就不抽（逗号或换行分隔）</div>
        <input class="txt" id="gmplug-mask" value="${gmP1Esc(mask)}" placeholder="例如：手机、微信、同学（逗号或换行分隔）" data-gm-change="gmP1MaskSave" data-gm-a0="@value">
      </div>
    </div>

    ${gmP1TurnEntryHtml(tree)}

    ${gmP1DarkEntryHtml()}

    ${gmP1QuickStartHtml()}

    <div class="card">
      <div class="ct foldhead" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" data-f="w">
        <span class="ar">${gmFoldIsOpen('w', true) ? '▾' : '▸'}</span><span class="ft-label">我的故事</span><span class="note">改数字/加减池自动保存生效</span>
        <span id="gmplug-dirty" style="display:${(globalThis.__gmPDirty === true) ? 'inline' : 'none'};color:var(--warn);font-weight:700;margin-left:6px">● 未保存</span>
        ${(typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('p1_w') : ''}
      </div>
      ${(typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('p1_w', '在<b>「内容」页</b>每个池子行点「加入我的故事 / 移出我的故事」或在本页点右侧按钮来增删池子。<br>数字 = 权重，<b>0 = 关掉该池</b>，改动即自动生效；想留成可来回切换的预设请点「另存为…」。方案存在<b>全局</b>，换聊天/换卡都在。') : ''}
      <div class="foldbody" data-f="w" style="display:${gmFoldIsOpen('w', true) ? 'block' : 'none'}">
        <div class="mv" style="margin:4px 0 4px;align-items:center;gap:6px">
          <span class="note" style="color:var(--dim);font-size:11px">当前方案</span>
          <b id="gmplug-schemename" style="color:var(--acc);font-size:12px">${gmP1SchemeLabel()}</b>
          <button id="gmplug-schemedel" class="evdel" style="display:${gmP1SchemeCanDel() ? 'inline-flex' : 'none'}"
            title="删掉这个方案（不影响你当前正在用的权重）" data-gm-click="gmP1SchemeDel">×</button>
        </div>
        <div class="mv" style="margin:4px 0 6px">
          <select id="gmplug-schemesel" class="txt" style="flex:1 1 132px;min-width:104px;font-size:11.5px"
            title="选一个方案，立刻套用" data-gm-change="gmP1SchemeLoadSel" data-gm-a0="@value">${gmP1SchemeOptions()}</select>
          <button class="ghost" title="另起一个名字存成新方案，之后可以在左边下拉里来回切" data-gm-click="gmP1SchemeSaveAsAsk">另存为</button>
          <button class="ghost" title="把现在界面上的数字覆盖写进当前方案" data-gm-click="gmP1SchemeSave">保存</button>
          <button class="ghost" title="回到当前方案存下的样子" data-gm-click="gmP1SchemeRestore">↺ 还原</button>
        </div>
        <div id="gmplug-saveas" class="mv" style="display:none;margin:2px 0 6px">
          <input id="gmplug-schemenameinput" class="txt" placeholder="方案名，例如：甜蜜向 / 裂缝向" style="flex:1 1 120px;min-width:110px">
          <button class="draw" data-gm-click="gmP1SchemeSaveAsDo">确定</button>
          <button class="ghost" data-gm-click="gmP1SchemeSaveAsCancel">取消</button>
        </div>
        ${typeof gmRSelection==='function'?'':gmP1PresetAiRowHtml()}
        <div class="mv" style="margin:2px 0 6px">
          <button class="ghost" title="把所有池子都加进「我的故事」，权重统一写 10（立刻生效）" data-gm-click="gmP1WFactory">+ 全部加入</button>
          <button class="ghost" title="这次一个池都不抽（立刻生效）" data-gm-click="gmP1ClearMy">清空我的故事</button>
        </div>
        ${wRows}
      </div>
    </div>

    <div class="card">
      <div class="ct foldhead" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" data-f="quiet">
        <span class="ar">${gmFoldIsOpen('quiet', true) ? '▾' : '▸'}</span><span class="ft-label">余韵</span><span class="note">高烈度事件落地后，自动停抽几轮（余韵期）</span>
        ${(typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('p1_quiet') : ''}
      </div>
      ${(typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('p1_quiet', '落下一个<b>高烈度</b>事件之后，模型需要几轮把余韵/后果演出来，这期间<b>不抽新事件</b>。<br><br><b>怎么判「高烈度」</b>：只看事件的<b>尺度</b>——「高」才停，中/低都不停。<br>所以<b>同一个池里也能分开</b>：比如争执·关系抽到「相爱相杀」（低烈度）就不会硬停。<br><br><b>要让某个池强制停/不停</b>：去<b>「内容」页池子行 池设置</b>填「余韵」（0 = 不停）；<b>子风味也能单独填</b>，会盖过池级。<br><br><b>只停「随机抽签」</b>：你亲手注入的事件、面板 手动抽签都照常。<br><br>下面的「兜底名单」只在事件<b>没有明确尺度</b>时才生效（手写事件常见），平时不用管。') : ''}
      <div class="foldbody" data-f="quiet" style="display:${gmFoldIsOpen('quiet', true) ? 'block' : 'none'}">
        <div class="mv" style="margin:4px 0;align-items:center;gap:8px">
          <label class="ck" style="flex:0 0 auto"><input type="checkbox" id="gmplug-quieton"${qc.on ? ' checked' : ''} data-gm-change="gmQuietSave"> 启用</label>
          <input class="txt" type="number" min="0" max="10" id="gmplug-quietn" value="${qc.rounds}" data-gm-change="gmQuietSave" style="flex:0 0 64px">
          <span class="note" style="font-size:11px">轮</span>
        </div>
        <div class="note" style="color:var(--dim);font-size:10.5px;margin:2px 0 4px">只看尺度：高才停（细节点右上角 ?）。</div>
        <details style="margin-top:2px"><summary style="cursor:pointer;color:var(--dim);font-size:10.5px">兜底名单（只在事件没有明确尺度时生效）</summary>
          <input class="txt" id="gmplug-quietpools" value="${gmP1Esc((qc.pools || []).join('、'))}" data-gm-change="gmQuietSave" placeholder="池名，用、或逗号分隔" style="width:100%;box-sizing:border-box;margin-top:4px">
        </details>
      </div>
    </div>

    <div class="card">
      <div class="ct foldhead" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" data-f="blk">
        <span class="ar">${gmFoldIsOpen('blk', true) ? '▾' : '▸'}</span><span class="ft-label">屏蔽标签</span><span class="note">勾上就不抽</span>
        ${(typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('p1_blk') : ''}
      </div>
      ${(typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('p1_blk', '<b>添加进来的标签</b> = 带这个标签的事件不会被抽到。<br>默认屏蔽 4 个体裁：不洁系 / 虐心系 / 竞争者系-NPC方 / 竞争者系-PC方 —— 想看某一类就点 × 解除。') : ''}
      <div class="foldbody" data-f="blk" style="display:${gmFoldIsOpen('blk', true) ? 'block' : 'none'}">
        <div class="tagpick" style="margin:6px 0 4px">${blkChips}</div>
        <div class="mv" style="margin:2px 0 6px">
          <select class="txt gmplug-blkadd" style="flex:0 1 200px;font-size:11.5px" data-gm-change="gmP1BlockAdd" data-gm-a0="@this">${blkOpts}</select>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="ct foldhead" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" data-f="push">
        <span class="ar">${gmFoldIsOpen('push', false) ? '▾' : '▸'}</span><span class="ft-label">空轮推进方向</span><span class="note">没抽到事件时，谁来推剧情</span>
        <button class="onoff accent ${pushOn ? 'on' : 'off'}" style="flex:0 0 auto;margin-left:auto;padding:2px 9px;font-size:11px;border-radius:7px"
          title="${pushOn ? '当前：开 — 空轮时调度台会输出「▍推进方向」。点一下关闭（慢热/不想每轮都推时用）' : '当前：关 — 调度台不再输出「▍推进方向」。点一下开启'}"
          data-gm-click="gmP1PushToggle">${pushOn ? '开' : '关'}</button>
        ${(typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('p1_push') : ''}
      </div>
      ${(typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('p1_push', '这一轮<b>没抽到外部事件</b>（空轮）时，引擎会按这组权重指定一个「推进方向」，写进调度台的<b>▍推进方向</b>那一行，告诉模型该由谁把剧情往前带。<br>数字是<b>相对权重</b>（不用凑满 100，右边显示实际百分比）；<b>0 = 永不选它</b>。<br>四个都填 0 时按「<b>双方</b>」兜底，不会空着。<br>切换第一页的预设时，这组权重也会跟着换（恋爱向偏 [char]、一般向偏 外力 / 牵动玩家）。<br>这一行的<b>文案</b>在「设置 → 主模型侧文案 → 调度台文案」里改（默认「▍推进方向：{推进方}」）。') : ''}
      <div class="foldbody" data-f="push" style="display:${gmFoldIsOpen('push', false) ? 'block' : 'none'}">
        <div class="note" style="color:var(--dim);font-size:11px;margin:2px 0 6px">合计 ${pushTot}（按相对比例折算）· 只影响空轮，不影响抽到事件的那轮</div>
        ${pushRows}
      </div>
    </div>

    ${(typeof gmUiConfigCardHtml === 'function') ? gmUiConfigCardHtml() : ''}

    <div class="card">
      <div class="ct foldhead" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" data-f="chk">
        <span class="ar">${gmFoldIsOpen('chk', false) ? '▾' : '▸'}</span><span class="ft-label">自检</span><span class="note">排查用</span>
      </div>
      <div class="foldbody" data-f="chk" style="display:${gmFoldIsOpen('chk', false) ? 'block' : 'none'}">
        <div class="note" style="line-height:1.7;font-size:11.5px">${gmSelfCheckHtml(tree, db)}</div>
      </div>
    </div>
  `;
  /* ★ v0.79.6（review 指出、已核实）：这一行以前是**无条件**写，于是紧挨着它的所有操作反馈
     （抽签失败原因、注入成功提示、切换取向时"另有 N 个池不在你的事件库里、已跳过"…）
     都在同一个同步帧里被它洗掉 —— 用户点完只看到「抽签概率 50%」，以为按钮没反应。
     现在给"刚贴过的提示"留 1.2 秒避让窗口。
     两个必要条件都满足才避让：① 1.2 秒内贴过；② 状态栏现在**有字**。
     第二个条件防的是"面板刚重建"——新面板的状态栏是空的，此时必须照常写，否则会一直空白。 */
  try {
    const _sEl = doc.getElementById('gmplug-status');
    const _hasTxt = !!(_sEl && String(_sEl.textContent || '').trim());
    const _fresh = _hasTxt && (Date.now() - Number(globalThis.__gmStatusAt || 0) <= 1200);
    if (!_fresh) { gmUiStatus(paused ? '⏸ 抽签已暂停（冷却/占用仍随轮数递减）' : ('抽签概率 ' + prob + '%')); }
  } catch (eSt) {
    gmUiStatus(paused ? '⏸ 抽签已暂停（冷却/占用仍随轮数递减）' : ('抽签概率 ' + prob + '%'));
  }
  // 渲染后重算一次（保证空输入框也按出厂值算）
  try { gmP1Recalc(); } catch (e) {}
}

// 池简介：点池名区域原地展开/收起（长简介用；短简介一行已看全）
function gmP1ToggleIntro(el) {
  try { if (el && el.classList) { el.classList.toggle('open'); } } catch (e) {}
}

// 实时重算池子右侧百分比（对齐 V2.50 的 recalc）：
//   · 从**输入框**读值（改数字立刻变，不用点保存）
//   · 公式 = (该池权重 / 总权重) × 抽签概率 → "每轮实际被抽到的概率"
function gmP1Recalc() {
  try {
    const doc = gmP1Doc();
    if (!doc) return;
    const probEl = doc.getElementById('gmplug-prob');
    const pr = probEl ? (parseInt(probEl.value, 10) || 0) : 0;
    const inputs = doc.querySelectorAll('.gmplug-w');
    // 每行的「我的故事」状态（没加入的不计入总权重）
    const mineOf = {};
    for (const b of doc.querySelectorAll('.gmplug-mine')) {
      mineOf[b.getAttribute('data-pool')] = b.getAttribute('data-mine') === '1';
    }
    let tot = 0;
    const list = [];
    for (const el of inputs) {
      const b = el.getAttribute('data-b');
      const raw = String(el.value == null ? '' : el.value).trim();
      let v;
      if (raw === '') {
        v = (typeof DEF_WEIGHTS !== 'undefined' && typeof DEF_WEIGHTS[b] === 'number') ? DEF_WEIGHTS[b] : 10;
      } else {
        v = Number(raw);
      }
      if (!(v >= 0)) v = 0;
      const isIn = (mineOf[b] !== false);   // 没找到按钮 = 视为已加入
      list.push([el, v, isIn]);
      if (isIn) tot += v;
    }
    for (const it of list) {
      const row = it[0].parentElement;
      const box = row && row.querySelector ? row.querySelector('.pc') : null;
      if (!box) continue;
      box.textContent = (!it[2] || tot <= 0) ? '—' : ('≈' + (it[1] / tot * pr).toFixed(1) + '%');
    }
  } catch (e) {}
}

// 自检信息
function gmSelfCheckHtml(tree, db) {
  const out = [];
  if(typeof gmTurnDiag!=='undefined') out.push('骰台（最近一次末楼或未定位读数）：'+gmTurnDiag.summary());
  try { out.push('版本：v' + (typeof GM_ENGINE_VERSION !== 'undefined' ? GM_ENGINE_VERSION : '?')); } catch (e) {}
  try {
    const m = globalThis.__gmMounted || {};
    out.push('挂载：生成' + (m.gen ? '√' : '×') + '／消息' + (m.msg ? '√' : '×') + '／切聊天' + (m.chat ? '√' : '×') + '／按钮' + (m.btn ? '√' : '×'));
  } catch (e) {}
  /* ★ v0.94.2：手机看不到控制台时，用这一行判断「生成中/停止生成」是否清干净。 */
  try {
    const p = globalThis.__gmTurnPick;
    out.push('本轮暂存：' + (p && (p.id || p.t) ? ('有（' + gmP1Esc(p.id || '?') + '）') : '无')
      );
  } catch (eP) {}
  /* ★ v0.97.3：上一次下拉弹层的现场尺寸 —— 专门用来定位「下拉只显示一条窄条」。
     手机看不到控制台时，点开任意下拉，再回这一页读这一行即可。 */
  try {
    const sd = globalThis.__gmSelLast;
    if (!sd) {
      out.push('上次下拉：还没开过');
    } else {
      out.push('上次下拉：' + gmP1Esc(String(sd.id || '')) + '｜' + sd.h + '×' + sd.w
        + '｜选项 ' + sd.rows + '（列表 ' + (sd.listH == null ? '?' : sd.listH) + ' / 首项 ' + (sd.optH == null ? '?' : sd.optH) + '）'
        + '｜popover=' + (sd.open ? '开' : '关')
        + '｜maxH=' + gmP1Esc(String(sd.maxH || '空'))
        + '｜父=' + gmP1Esc(String(sd.parent || '')));
    }
  } catch (eSel) {}
  /* ★ v0.85.0：面板层级自检 —— 手机上看不到控制台时，这一行能直接判断
     面板是不是被塞进了 Top Layer（Top Layer 无视 z-index，会盖住外部下拉/菜单，
     表现为「点了下拉框没反应」）。数据来自 gmUiEnsureVisible 写下的 __gmEdgeLast。 */
  try {
    const eL = globalThis.__gmEdgeLast;
    if (!eL) {
      out.push('面板层级：还没量过（打开面板时会自动量一次）');
    } else if (eL.fixedBy === 'toplayer') {
      out.push('<b style="color:var(--warn)">面板层级：⚠ 在 Top Layer（会盖住外部下拉/菜单）</b>'
        + '｜窗口 ' + eL.vw + '×' + eL.vh + '｜html.tf=' + gmP1Esc(String(eL.tfHtml || 'none'))
        + '｜body.tf=' + gmP1Esc(String(eL.tfBody || 'none')));
    } else {
      out.push('面板层级：正常（' + gmP1Esc(String(eL.fixedBy || '无需修复')) + '）｜窗口 ' + eL.vw + '×' + eL.vh);
    }
  } catch (e) {}
  try {
    const g = gmGlobRead() || {};
    const edb = g[EVENT_DB_KEY] || db || {};
    const poolN = Object.keys(edb).length;
    const evN = Object.values(edb).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
    out.push('事件库：' + poolN + ' 池／' + evN + ' 条（全局变量）');
  } catch (e) {}
  /* ★ v0.95.0：标签可识别性 —— 玩家自写包最容易在这里静默失效。
     v0.96.0（2026-12-06）：自建推进方向 / 自建尺度现在都能用了，所以不再报「未识别」，
     改成如实列出「自建」与「类型待规范」——它们是提示，不是错误。 */
  try {
    const g2 = gmGlobRead() || {};
    const tdb = g2[TAG_DB_KEY] || {};
    const tagN = Object.keys(tdb).length;
    if (typeof gmTagAudit === 'function') {
      const a = gmTagAudit(tdb);
      const bits = ['标签库：' + tagN + ' 个'];
      if (a.pushBad.length) {
        bits.push('自建推进方向 ' + a.pushBad.length + '（'
          + a.pushBad.slice(0, 3).map(gmP1Esc).join('、') + (a.pushBad.length > 3 ? '…' : '') + '）');
      }
      if (a.scaleBad.length) {
        bits.push('尺度类型待规范 ' + a.scaleBad.length + '（'
          + a.scaleBad.slice(0, 3).map(gmP1Esc).join('、') + '）');
      }
      const pushNoDef = a.noDef.filter(function (n) { return n.indexOf('推进方') === 0; });
      if (pushNoDef.length) { bits.push('推进方向缺定义 ' + pushNoDef.length); }
      if (!a.pushBad.length && !a.scaleBad.length && !pushNoDef.length) { bits.push('命名检查通过'); }
      out.push(bits.join('｜'));
    } else {
      out.push('标签库：' + tagN + ' 个');
    }
  } catch (e) {}
  try {
    const cdN = Object.keys(tree.事件冷却 || {}).filter(k => Number(tree.事件冷却[k]) > 0).length;
    const oc = tree.事件调度 && tree.事件调度.占用;
    const dl = (tree.GM调度 && Array.isArray(tree.GM调度.暗线)) ? tree.GM调度.暗线 : [];
    out.push('冷却：' + cdN + ' 项｜占用锁：' + (oc && Number(oc.剩余) > 0 ? (oc.id + ' 剩' + oc.剩余 + '轮') : '无'));
    out.push('暗线：' + dl.length + ' 条' + (dl.length ? '（' + dl.map(x => x.名称 || '未命名').join('、') + '）' : ''));
    const f = tree.事件调度 && tree.事件调度.强制注入;
    const s = tree.事件调度 && tree.事件调度.抽签槽;
    const pz = tree.事件调度 && tree.事件调度.暂停 === true;
    out.push('调度：暂停=<b>' + (pz ? '是' : '否') + '</b>｜注入=<b>' + (f ? (f.id + (f.锁死 === true ? '(锁)' : '')) : '无') + '</b>｜抽签槽=' + (s ? s.id : '无'));
  } catch (e) {}
  try {
    const li = globalThis.__gmLastInject;
    out.push('注入：' + (li ? (li.ok ? '成功（' + li.len + ' 字）' : '失败') + ' · ' + li.time : '尚无记录'));
  } catch (e) {}
  /* ★ v0.75.3（review 建议⑤）：依赖自检结果 —— 缺函数时界面上一眼可见，不必开控制台 */
  try {
    const miss = globalThis.__gmMissingDeps;
    const total = (typeof GM_REQUIRED_FNS !== 'undefined' && GM_REQUIRED_FNS.length) ? GM_REQUIRED_FNS.length : '?';
    if (!miss) { out.push('依赖自检：还没跑（刷新一次页面即可）'); }
    else if (!miss.length) { out.push('依赖自检：全部就绪（' + total + ' 项）'); }
    else { out.push('<b style="color:var(--danger)">依赖自检：缺 ' + miss.length + '/' + total + ' 项</b> → ' + miss.map(gmP1Esc).join('、')); }
  } catch (e) {}
  /* ★ v0.75.3（review 建议④）：最近被吞掉的错误（只写内存，玩家看不到明细之外的任何东西） */
  try {
    const log = (typeof GM_ERRLOG !== 'undefined') ? GM_ERRLOG : (globalThis.__gmErrLog || []);
    const cap = (typeof GM_ERRLOG_CAP !== 'undefined') ? GM_ERRLOG_CAP : 120;
    if (!log.length) { out.push('错误日志：空（最近 ' + cap + ' 条缓冲）'); }
    else {
      const last = log.slice(-6).reverse();
      out.push('错误日志：共 ' + log.length + ' 条（最近 6 条，时间↓）<br>' + last.map(function (x) {
        const d = new Date(Number(x.t) || Date.now());
        const hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
        return '· <span style="color:var(--dim)">' + hh + '</span> <b>' + gmP1Esc(x.tag) + '</b> ' + gmP1Esc(x.msg);
      }).join('<br>'));
    }
  } catch (e) {}
  return out.join('<br>');
}

/* ── 界面小交互 ── */
function gmP1ProbInput(v) {
  const doc = gmP1Doc();
  const el = doc && doc.getElementById('gmplug-probv');
  if (el) el.textContent = v + '%';
  const sl = doc && doc.getElementById('gmplug-prob');
  if (sl) sl.style.setProperty('--p', v + '%');
}
async function gmP1SaveProbVal(v) {
  try {
    const tree = gmRead() || {};
    tree.事件调度 = tree.事件调度 || {};
    tree.事件调度.随机概率 = Math.max(0, Math.min(100, parseInt(v, 10) || 0));
    await gmWrite(tree);
    gmUiStatus('抽签概率已保存：' + tree.事件调度.随机概率 + '%');
    console.log('[GM引擎] 已保存抽签概率 =', tree.事件调度.随机概率);
  } catch (e) { console.warn('[GM引擎] 保存概率失败：', e); }
}
// 滑块松手就保存（onchange）
function gmP1SaveProb() {
  const doc = gmP1Doc();
  const sl = doc && doc.getElementById('gmplug-prob');
  return gmP1SaveProbVal(sl ? sl.value : P1_PROB_DEFAULT);
}

// 折叠状态记在 globalThis.__gmFold 里：重绘/切页后不会被重置（长面板友好）
function gmFoldIsOpen(f, defOpen) {
  try {
    const m = globalThis.__gmFold || {};
    if (typeof m[f] === 'boolean') return m[f];
  } catch (e) {}
  return defOpen !== false;
}
/* ★ v0.78.1：「一键开始」卡片底部那个「展开『我的故事』以细调」**必须走这个函数**。
   不能直接复用 gmP1ToggleFold —— 原因（review 指出，已核实）：
     ① 那个按钮自己带 data-f="w"，但按钮内部没有 .ar 箭头 → toggleFold 只改折叠体、
        卡片标题栏上的 ▸/▾ 不动 → 状态脱节；
     ② toggleFold 是「按当前状态取反」→ 卡片本来开着时点它反而**关掉**；
     ③ 手机小屏上「我的故事」在下面很远处，折叠体展开了但视野没动 → 看起来像没反应。
   所以这里做三件事：**强制展开**（已开就不动）、**同步箭头**、**滚过去**。 */
function gmP1OpenMyStory() {
  try {
    const doc = gmP1Doc();
    if (!doc) { return; }
    const head = doc.querySelector('.foldhead[data-f="w"]');
    const body = doc.querySelector('.foldbody[data-f="w"]');
    if (!head || !body) { gmUiStatus('没找到「我的故事」卡片：刷新面板再试'); return; }
    const isOpen = (body.style.display !== 'none');
    if (!isOpen) { gmP1ToggleFold(head); }   // 走同一条路径：折叠体 + .ar 箭头一起同步
    try { head.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e1) { try { head.scrollIntoView(); } catch (e2) {} }
    gmUiStatus(isOpen ? '「我的故事」已经是展开的（已帮你滚过去）' : '已展开「我的故事」：改数字即可，改动自动生效');
  } catch (e) { console.warn('[GM引擎] 展开「我的故事」失败：', e); }
}
/* ★ v0.80.0：未加入的池折叠（点标题展开/收起）。状态存 globalThis → 重绘后保持。 */
function gmP1ToggleOut(head) {
  try {
    const doc = gmP1Doc();
    if (!doc) return;
    const body = doc.querySelector('[data-out="1"]');
    const ar = head ? head.querySelector('.ar') : null;
    const isNowOpen = body ? (body.style.display !== 'none') : (globalThis.__gmOutOpen === true);
    const open = !isNowOpen;
    globalThis.__gmOutOpen = open;
    if (body) body.style.display = open ? 'block' : 'none';
    if (ar) ar.textContent = open ? '▾' : '▸';
  } catch (e) {}
}

function gmP1ToggleFold(head) {
  try {
    const doc = gmP1Doc();
    if (!doc || !head) return;
    const f = head.getAttribute('data-f');
    const body = doc.querySelector('.foldbody[data-f="' + f + '"]');
    const ar = head.querySelector('.ar');
    /* ★ v0.75.1：**按 DOM 当前状态取反**，不要用 gmFoldIsOpen(f, true) 反推。
       默认收起的卡片（我的故事 / 空轮推进方向 / 危险操作…）第一次点会因为
       "没存过记录 → 默认 true" 而算成"关闭"，表现是点一下没反应、要点两下。 */
    const isNowOpen = body ? (body.style.display !== 'none') : gmFoldIsOpen(f, true);
    const open = !isNowOpen;
    globalThis.__gmFold = globalThis.__gmFold || {};
    globalThis.__gmFold[f] = open;
    if (body) body.style.display = open ? 'block' : 'none';
    if (ar) ar.textContent = open ? '▾' : '▸';
  } catch (e) {}
}

// 我的故事：第一页的「加入/移出」（只改界面，点保存才写盘 —— 防误触）
// ★ v0.22.0：数字跟着一起动 —— 移出 → 0；加入 → 若原来是 0 则回默认 10
//   否则会出现"点加入后权重还是 0 → 抽不到"的困惑（用户 2026-11-15 实测踩到）
// v0.69.0：改动权重/加入移出后自动保存生效（无需再专门点保存按钮；保留另存为/还原）
async function gmP1AutoSave() {
  try {
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    const cur = gmSchemeCurName();
    const all = gmSchemeAll();
    const named = (cur && !gmSchemeIsBuiltin(cur) && all[cur]) ? cur : '';
    if (named) {
      all[named] = { 权重: Object.assign({}, snap.w), 我的故事: snap.mine.slice(), 推进权重: gmP1PushRead(), 时刻: Date.now() };
      await gmSchemeWriteAll(all);
    } else {
      /* ★ v0.80.4：改过数字就记基线，之后显示「X（已修改）」。三种来源：
         ① 正牌内置方案 → 记它自己；② 老值「出厂」→ 记恋爱向；
         ③ cur 为空（从没选过方案、显示的是默认恋爱向）→ 沿用已有基线，没有就按恋爱向记。
         为什么不只处理 ①：用户实测时就是"从没选过 → 改数字 → 显示还是恋爱向"，等于告诉他没改。 */
      const _b0 = gmSchemeIsBuiltin(cur)
        ? (cur === SCHEME_FACTORY ? SCHEME_ROMANCE : cur)
        : (cur ? '' : (gmSchemeBaseName() || SCHEME_ROMANCE));
      if (_b0) { await gmSchemeSetBase(_b0); }
      if (gmSchemeIsBuiltin(cur)) { await gmSchemeSetCurName(''); }
      try {
        const doc = gmP1Doc();
        const sn = doc && doc.getElementById('gmplug-schemename');
        if (sn) sn.textContent = gmP1SchemeLabel();
      } catch (e2) {}
    }
    gmP1ClearDirty();
    gmUiStatus('权重已自动保存（' + snap.mine.length + ' 池在「我的故事」，' + onN + ' 个开启）');
  } catch (e) { console.warn('[GM引擎] 自动保存权重失败：', e); }
}

function gmP1ToggleMy(btn) {
  try {
    if (!btn) return;
    const cur = btn.getAttribute('data-mine') === '1';
    const next = !cur;
    btn.setAttribute('data-mine', next ? '1' : '0');
    btn.textContent = next ? '移出' : '加入';
    // 同一行里的权重输入框
    let inp = null;
    try {
      const row = btn.parentElement;
      if (row) {
        if (row.style) row.style.opacity = next ? '1' : '.45';
        if (row.querySelector) inp = row.querySelector('.gmplug-w');
      }
    } catch (e2) {}
    if (inp) {
      const v = parseInt(inp.value, 10) || 0;
      if (!next) inp.value = 0;            // 移出 → 显示 0（保存时也记 0）
      else if (v === 0) inp.value = 10;    // 加入 → 原来是 0 才回默认 10
    }
    try { gmP1Recalc(); } catch (e3) {}
    try { gmP1AutoSave(); } catch (e4) {}
  } catch (e) {}
}
// 一键清空「我的故事」（v0.69.0：改完立刻自动保存生效）
function gmP1ClearMy() {
  try {
    const doc = gmP1Doc();
    if (!doc) return;
    for (const b of doc.querySelectorAll('.gmplug-mine')) {
      b.setAttribute('data-mine', '0');
      b.textContent = '加入';
      try { if (b.parentElement) b.parentElement.style.opacity = '.45'; } catch (e2) {}
    }
    try { gmP1Recalc(); } catch (e3) {}
    try { gmP1AutoSave(); } catch (e4) {}
    gmUiStatus('已清空「我的故事」（已自动生效）');
  } catch (e) {}
}

// 标记「有未保存的改动」：面板上亮起 ● 未保存，保存后消失
function gmP1MarkDirty() {
  try {
    globalThis.__gmPDirty = true;
    const doc = gmP1Doc();
    const el = doc && doc.getElementById('gmplug-dirty');
    if (el) el.style.display = 'inline';
    gmUiStatus('有未保存的改动（点「保存」才会生效）');
  } catch (e) {}
}
function gmP1ClearDirty() {
  try {
    globalThis.__gmPDirty = false;
    const doc = gmP1Doc();
    const el = doc && doc.getElementById('gmplug-dirty');
    if (el) el.style.display = 'none';
  } catch (e) {}
}

// 屏蔽标签（v0.23.0 起）：数组存 事件开关.屏蔽标签；v0.24.0 改成「下拉新增 / chip × 解除」
async function gmP1BlockWrite(cur, note) {
  const tree = gmRead() || {};
  tree.事件开关 = tree.事件开关 || {};
  tree.事件开关['屏蔽标签'] = cur;
  await gmWrite(tree);
  if (note) gmUiStatus(note);
  try { gmP1Refresh(); } catch (e) {}
}
async function gmP1BlockAdd(sel) {
  try {
    const tag = String((sel && sel.value) || '').trim();
    if (!tag) return;
    const tree = gmRead() || {};
    const cur = Array.isArray(tree.事件开关 && tree.事件开关['屏蔽标签'])
      ? tree.事件开关['屏蔽标签'].slice() : gmBlockedTags(tree);
    if (cur.indexOf(tag) < 0) cur.push(tag);
    try { sel.value = ""; } catch (e) {}
    await gmP1BlockWrite(cur, '已屏蔽「' + tag + '」：带这个标签的事件不会抽到');
    console.log('[GM引擎] 屏蔽标签 +「' + tag + '」｜当前共屏蔽 ' + cur.length + ' 个');
  } catch (e) { console.warn('[GM引擎] 添加屏蔽标签失败：', e); }
}
async function gmP1BlockRemove(tag) {
  try {
    const name = String(tag || '').trim();
    if (!name) return;
    const tree = gmRead() || {};
    const cur = Array.isArray(tree.事件开关 && tree.事件开关['屏蔽标签'])
      ? tree.事件开关['屏蔽标签'].slice() : gmBlockedTags(tree);
    const i = cur.indexOf(name);
    if (i >= 0) cur.splice(i, 1);
    await gmP1BlockWrite(cur, '已解除屏蔽「' + name + '」');
    console.log('[GM引擎] 屏蔽标签 -「' + name + '」｜当前共屏蔽 ' + cur.length + ' 个');
  } catch (e) { console.warn('[GM引擎] 移除屏蔽标签失败：', e); }
}

/* ── 权重批量操作（只改框里的数字，点「💾 保存」才真正写入）── */
function gmP1SetAllWeights(map) {
  const doc = gmP1Doc();
  if (!doc) return;
  const inputs = doc.querySelectorAll('.gmplug-w');
  for (const el of inputs) {
    const k = el.getAttribute('data-b');
    if (!k) continue;
    const v = (map && typeof map[k] === 'number') ? map[k] : 0;
    el.value = v;
  }
  try { gmP1Recalc(); } catch (e) {}
  gmP1MarkDirty();
}
/* ══════════ 权重方案（v0.21.0 · 全局共享：换聊天/换卡都还在）══════════
   存储（都在**全局变量**里）：
     gm_weight_schemes = { 方案名: { 权重:{池:数字}, 我的故事:[池…], 时刻:毫秒 } }
     gm_scheme_cur     = 当前方案名（'出厂' = 随附默认，不单独存）
   交互规则：
     · 改数字 / 点开点关 / 加入移出  → 只改界面，亮「● 未保存」
     · 保存      → 界面写进正在用的权重表；当前是已存方案时同步更新它
     · 另存为…   → 起个名字存成新方案，并切过去
     · 载入 / 出厂 / ↩ 还原 → **立刻生效**，不用再点保存
   为什么这么设计：原来「存档」只有一个格子，存第二次就把第一次冲掉
   → 想回到"之前的自定义"根本做不到。改成多方案后，想存几套存几套。
*/
const SCHEME_KEY = 'gm_weight_schemes';
const SCHEME_CUR = 'gm_scheme_cur';
/* ★ v0.80.4：从哪个内置方案改来的（内置方案改过数字后 cur 会被清空，用这个记住基线）。 */
const SCHEME_BASE = 'gm_scheme_base';
const SCHEME_FACTORY = '出厂';
const SCHEME_ALL = '全部加入';
/* ★ 2026-11-24 定稿（用户拍板）：内置两套「口味」权重方案。
     · 恋爱向 = 现在的出厂预设（13 池 + DEF_WEIGHTS），数值不复制第二份
     · 一般向 = 大世界玩法：只留 12 个池，未列出的池 = 不参与（权重 0）
   方案名进下拉，点一下立刻生效；它们和「出厂 / 全部加入」一样是内置的（删不掉、不会被覆盖）。 */
const SCHEME_ROMANCE = '恋爱向';
const SCHEME_GENERAL = '一般向';
/* ★ 2026-11-28（用户拍板）：原「一般向」改名「一般向」。
   旧名必须继续认：老聊天里 gm_scheme_cur / gm_scheme_base / gm_preset_ai 的键可能还是旧值，
   不归一的话 → 下拉选中态消失、写作设置快照读不到、界面显示「未选择」。
   做法与标签改名一致：数据改干净，读的时候统一归一。 */
const SCHEME_ALIAS = { ['探' + '索向']: '一般向' };
function gmSchemeNormName(n) {
  const s = String(n == null ? '' : n);
  return SCHEME_ALIAS[s] ? String(SCHEME_ALIAS[s]) : s;
}
const GM_SCHEME_PRESETS = {
  /* push = 空轮推进方权重（聊天变量 事件调度.推进权重）。恋爱向以 [char] 推为主；
     一般向以「外力 / 牵动玩家」为主（用户 2026-11-24 定：10 / 10 / 50 / 30）。 */
  [SCHEME_ROMANCE]: { 参与: null, 权重: null, push: { char: 40, '双方': 25, '外力': 20, user: 15 } },
  [SCHEME_GENERAL]: {
    /* ★ 2026-12-10（用户正式版名单）→ 2026-12-28 将恋爱向「超随机」替换为「超随机·大世界」：14 池，权重合计 50。
       裂缝1 钩子3 日轻2 超随机·大世界3 争执·价值观1 未知遭遇5 恶搞支线2 环境动向3
       突发情况1 队友互动6 轻松一刻5 人际博弈5 日常·通用10 资源运转3
       未列出的池 = 不参与（权重 0）。
       「各种玩梗」不在名单里 = 不参与；异常池随新大类「异能异变」独立，也不在一般向。 */
    参与: [
      '裂缝', '钩子', '日轻', '超随机·大世界', '争执·价值观',
      '未知遭遇', '恶搞支线', '环境动向', '突发情况',
      '队友互动', '轻松一刻', '人际博弈', '日常·通用', '资源运转',
    ],
    权重: {
      '裂缝': 1, '钩子': 3, '日轻': 2, '超随机·大世界': 3, '争执·价值观': 1,
      '未知遭遇': 5, '恶搞支线': 2, '环境动向': 3, '突发情况': 1,
      '队友互动': 6, '轻松一刻': 5, '人际博弈': 5, '日常·通用': 10, '资源运转': 3,
    },
    push: { char: 10, '双方': 10, '外力': 50, user: 30 },
  },
};

/* ★ v0.71.2（2026-11-23 用户拍板）：官方出厂预设 = **哪些池参与**。
   这是「小白开盖即食」的那一套，三个地方共用它，不许各写一份：
     · 恢复官方（「内容」页「↺ 恢复官方」）
     · 第一页下拉选「出厂」/ 点「↺ 还原」
     · 新聊天没有权重时的自动套用（gmP1AutoApplyScheme）
   v0.75.3（review 建议②）：**这里只留名单，数值不再复制第二份**。
     以前这里手抄了 13 个数字，注释还写着"要和 gm-pick.js 的 DEF_WEIGHTS 保持一致"——
     那正是最典型的"两处手动同步"：改一处忘一处就会静默错位（面板显示 15、抽签按 10）。
     现在数值统一由 gmPoolDefaultWeight()（唯一真源 DEF_WEIGHTS）派生。
   池名必须是事件库里的真名（争执用中点 `·`，不是连字符）。
   没列出来的池 = 不参与（不进「我的故事」）—— 用户 2026-11-23 原话「其他不加入」。 */
const GM_FACTORY_SCHEME = {
  参与: [
    '日常互动', '互相了解', '日轻', '甜蜜', '钩子',
    '主动', '番外', '超随机', '争执·价值观', '狗血',
    '涩涩', '裂缝', '争执·关系',
  ],
};
function gmP1FactoryWeights() {
  const out = {};
  for (const p of GM_FACTORY_SCHEME.参与) {
    out[p] = (typeof gmPoolDefaultWeight === 'function') ? gmPoolDefaultWeight(p) : 10;
  }
  return out;
}
function gmP1FactoryPools() { return GM_FACTORY_SCHEME.参与.slice(); }
// 内置口味方案（恋爱向 / 一般向）：取它们的参与名单与权重
function gmP1PresetNames() { return Object.keys(GM_SCHEME_PRESETS); }
function gmP1PresetPools(name) {
  const p = GM_SCHEME_PRESETS[name];
  if (!p) { return null; }
  return p.参与 ? p.参与.slice() : gmP1FactoryPools();
}
function gmP1PresetWeights(name) {
  const p = GM_SCHEME_PRESETS[name];
  if (!p) { return {}; }
  if (p.权重) { return Object.assign({}, p.权重); }
  return gmP1FactoryWeights();   // 恋爱向 = 出厂权重，不复制数字
}
/* ★ 2026-11-24（用户拍板）：预设可携带一份「AI 写作设置」快照。
   存全局 gm_preset_ai = { 方案名: {…} }；内置方案默认不带值（未绑定 = 切换时不动 AI 设置）。
   只抓「写作品味」字段 —— 不含 API 地址/密钥/模型、自动写开关、提示词模板存档。 */
const PRESET_AI_KEY = 'gm_preset_ai';
const GM_PRESET_AI_FIELDS = ['promptSys', 'promptUser', 'seedUsageText', 'leapUsageText', 'userGender', 'userGenderCustom', 'toneMode', 'seedPacks', 'leapSeedOn', 'tagProb', 'gmAuthProb'];
function gmP1PresetAiMap() {
  try {
    const g = gmGlobRead() || {};
    const m = g[PRESET_AI_KEY];
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}
function gmP1PresetAiGet(name) {
  const m = gmP1PresetAiMap();
  const k = gmSchemeNormName(name);
  let v = m[k];
  /* ★ 2026-11-28：旧键（改名前的「探」+「索向」）也要认，否则老用户的绑定快照读不到。 */
  if (!v) { for (const old of Object.keys(SCHEME_ALIAS)) { if (SCHEME_ALIAS[old] === k && m[old]) { v = m[old]; break; } } }
  return (v && typeof v === 'object') ? v : null;
}
function gmP1PresetAiRowHtml() {
  const cur = gmSchemeCurName();
  if (!GM_SCHEME_PRESETS[cur]) { return ''; }
  const bound = !!gmP1PresetAiGet(cur);
  return '<div class="mv" style="margin:0 0 6px;align-items:center;gap:6px">'
    + '<span class="note" style="color:var(--dim);font-size:11px">写作设置</span>'
    + '<b style="font-size:11.5px;color:' + (bound ? 'var(--acc)' : 'var(--dim)') + '">' + (bound ? '已绑定' : '未绑定（切换时不动）') + '</b>'
    + '<button class="ghost" title="把当前的写作品味设置（提示词/种子/风味/概率 + 空轮推进方向）存进这个预设；存完立即生效，以后切回来一起还原" data-gm-click="gmP1PresetAiSave">⇩ 存当前写作设置</button>'
    + (bound ? '<button class="ghost" title="解除绑定：以后切到这个预设不再动 AI 设置" data-gm-click="gmP1PresetAiClear">解绑</button>' : '')
    + '</div>';
}
async function gmP1PresetAiSave() {
  try {
    const cur = gmSchemeCurName();
    if (!GM_SCHEME_PRESETS[cur]) { gmUiStatus('还没选方案：先在“权重方案”下拉里选“恋爱向”或“一般向”，再回来保存'); return; }
    if (typeof gmAiCfg !== 'function') { gmUiStatus('AI 写事件模块没加载，存不了'); return; }
    const cfg = gmAiCfg();
    const snap = {};
    for (const k of GM_PRESET_AI_FIELDS) { if (cfg[k] !== undefined) { snap[k] = JSON.parse(JSON.stringify(cfg[k])); } }
    /* ★ v0.78.1：尝鲜是「开关 + 比例」两个全局变量，**必须一起存**。
       只存比例的话：在「一般向」开了尝鲜 50%，去别的预设把它关掉，
       再切回「一般向」→ 比例恢复成 50%、开关却仍是关的 → 尝鲜实际没生效，
       而界面上还写着「50%」，看着像开了。 */
    try {
      const g = gmGlobRead() || {};
      snap.freshPct = Number(g['gm_fresh_pct'] || 0) || 0;
      snap.freshOn = (g['gm_fresh_on'] === true);
    } catch (e) { snap.freshPct = 0; snap.freshOn = false; }
    // 空轮推进方（聊天变量）：和权重一样属于“口味”，一起存
    snap.push = gmP1PushRead();
    const m = gmP1PresetAiMap();
    m[cur] = snap;
    await gmGlobWrite({ [PRESET_AI_KEY]: m });
    gmUiStatus('⇩ 已把当前 AI 写作设置存进「' + cur + '」');
    console.log('[GM引擎] 预设 AI 快照已保存：' + cur + '｜字段 ' + Object.keys(snap).join(','));
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 保存预设 AI 快照失败：', e); gmUiStatus('保存失败：' + ((e && e.message) || e)); }
}
async function gmP1PresetAiClear() {
  try {
    const cur = gmSchemeCurName();
    const m = gmP1PresetAiMap();
    if (!m[cur]) { gmUiStatus('这个预设本来就没绑定 AI 设置'); return; }
    delete m[cur];
    await gmGlobWrite({ [PRESET_AI_KEY]: m });
    gmUiStatus('已解绑「' + cur + '」的 AI 设置（以后切换不再动它）');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 解绑预设 AI 失败：', e); }
}
async function gmP1ApplyPresetAi(name) {
  try {
    // 共梦只跟随方案的推进权重，写手使用玩家选择的全局预设。
    const snap = typeof gmRSelection==='function'?null:gmP1PresetAiGet(name);
    const preset = GM_SCHEME_PRESETS[name] || {};
    /* 推进方：快照（用户点过「存当前写作设置」）优先，否则用预设自带默认。
       它必须**独立于 AI 快照**判断 —— 否则没绑定 AI 的预设就带不动推进方。 */
    const pushW = (snap && snap.push) ? snap.push : (preset.push || null);
    if (pushW) {
      try {
        const tr = gmRead() || {};
        tr.事件调度 = tr.事件调度 || {};
        tr.事件调度.推进权重 = Object.assign({}, pushW);
        await gmWrite(tr);
      } catch (e1) { console.warn('[GM引擎] 还原推进方权重失败：', e1); }
    }
    if (!snap) { return !!pushW; }
    const patch = {};
    for (const k of GM_PRESET_AI_FIELDS) { if (snap[k] !== undefined) { patch[k] = snap[k]; } }
    if (typeof gmAiSaveCfg === 'function' && Object.keys(patch).length) { await gmAiSaveCfg(patch); }
    /* ★ v0.78.1：开关与比例一起还原。老快照没有 freshOn 字段 → **保持当前开关不动**，
       不能硬写成 false（否则升级后第一次切预设就把用户手开的尝鲜关掉了）。 */
    const _freshPatch = {};
    if (snap.freshPct !== undefined) { _freshPatch['gm_fresh_pct'] = Number(snap.freshPct) || 0; }
    if (snap.freshOn !== undefined) { _freshPatch['gm_fresh_on'] = (snap.freshOn === true); }
    if (Object.keys(_freshPatch).length) { await gmGlobWrite(_freshPatch); }
    console.log('[GM引擎] 预设「' + name + '」已还原 AI 写作设置｜' + Object.keys(patch).join(',')
      + (snap.freshPct !== undefined ? ('、尝鲜 ' + (snap.freshOn === true ? '开·' : '关·') + snap.freshPct + '%') : ''));
    return true;
  } catch (e) { console.warn('[GM引擎] 还原预设 AI 设置失败：', e); return false; }
}

// 内置方案（不可删、不可覆盖）
function gmSchemeIsBuiltin(n) { return n === SCHEME_FACTORY || n === SCHEME_ALL || !!GM_SCHEME_PRESETS[n]; }

function gmSchemeAll() {
  try {
    const g = gmGlobRead() || {};
    const m = g[SCHEME_KEY];
    return (m && typeof m === 'object') ? JSON.parse(JSON.stringify(m)) : {};
  } catch (e) { return {}; }
}
async function gmSchemeWriteAll(m) {
  try { await gmGlobWrite({ [SCHEME_KEY]: m }); return true; } catch (e) { return false; }
}
function gmSchemeCurName() {
  try {
    const g = gmGlobRead() || {};
    const n = g[SCHEME_CUR];
    return (typeof n === 'string') ? gmSchemeNormName(n) : '';
  } catch (e) { return ''; }
}
async function gmSchemeSetCurName(n) {
  try { await gmGlobWrite({ [SCHEME_CUR]: gmSchemeNormName(n) }); } catch (e) {}
}
function gmSchemeBaseName() {
  try {
    const g = gmGlobRead() || {};
    const n = g[SCHEME_BASE];
    return (typeof n === 'string') ? gmSchemeNormName(n) : '';
  } catch (e) { return ''; }
}
async function gmSchemeSetBase(n) {
  try { await gmGlobWrite({ [SCHEME_BASE]: gmSchemeNormName(n) }); } catch (e) {}
}
function gmP1SchemeLabel() {
  const n = gmSchemeCurName();
  /* ★ v0.80.4（用户实测纠正）：从内置方案改过数字后，cur 会被清空（这是对的——它已经不是那个内置方案了），
     但 v0.80.0 让空名显示成「恋爱向」→ 用户改了「一般向」的权重、保存后看到"恋爱向"，以为预设被重置。
     现在：记住"从哪个内置方案改来的"，显示「一般向（已修改）」；从没选过（没有基线）才显示默认的恋爱向。 */
  if (!n || n === SCHEME_FACTORY) {
    const b = gmSchemeBaseName();
    if (b) { return b + '（已修改）'; }
    return SCHEME_ROMANCE;
  }
  return n;
}
function gmP1SchemeCanDel() {
  const n = gmSchemeCurName();
  return !!(n && !gmSchemeIsBuiltin(n) && gmSchemeAll()[n]);
}
/* ★ v0.80.0（用户拍板）：「出厂」与「恋爱向」本来就是**同一套**（13 池 + DEF_WEIGHTS，数值都不复制第二份），
   下拉里摆两个只会让人困惑"到底差在哪"。现在删掉「出厂」这一项：
   · 从没选过（空）与老值「出厂」→ 一律按「恋爱向」显示、按恋爱向生效；
   · `gmP1SchemeApplyFactory` 仍保留（「内容」页「恢复官方」走它），只是不再占一个下拉项。 */
function gmP1SchemeOptions() {
  const all = gmSchemeAll();
  let cur = gmSchemeCurName();
  /* ★ v0.80.4：空名 + 有基线 → 下拉里显示「（X·已修改）」并选中它；从未选过才默认选恋爱向。 */
  const _base = gmSchemeBaseName();
  let _modOpt = '';
  if (!cur && _base) {
    _modOpt = '<option value="" selected>（' + gmP1Esc(_base) + '·已修改）</option>';
  } else if (!cur || cur === SCHEME_FACTORY) { cur = SCHEME_ROMANCE; }
  let out = _modOpt;
  for (const n of gmP1PresetNames()) {
    out += '<option value="' + gmP1Esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + gmP1Esc(n) + '（内置）</option>';
  }
  out += '<option value="' + SCHEME_ALL + '"' + (cur === SCHEME_ALL ? ' selected' : '') + '>全部加入（所有池 · 权重 10）</option>';
  for (const n of Object.keys(all).sort()) {
    out += '<option value="' + gmP1Esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + gmP1Esc(n) + '</option>';
  }
  return out;
}

/* ★ v0.78.0：空轮推进方的「读 / 写」收口（review 指出、已核到代码）。
   为什么要有这两个函数：
     推进权重存在**聊天变量**里，和权重表是两套东西。v0.76.8 只让「一般向」写它，
     却没让「出厂 / 全部加入」复位、自定义方案也没把它存进快照 ——
     于是点过一次一般向后切回出厂，推进方永远停在 10/10/50/30（外力 50%），
     角色再也不主动找玩家，而界面上看不出任何异常。 */
function gmP1PushRead() {
  try {
    const tr = gmRead() || {};
    const pw = (tr.事件调度 && tr.事件调度.推进权重) || null;
    return Object.assign({}, DEF_PUSH, pw || {});
  } catch (e) { return Object.assign({}, DEF_PUSH); }
}
/* ★ v0.87.0：推进方总开关（用户 2026-12-03 反馈「每轮必须推影响慢热，Gemini 尤其明显」）。
   写 事件调度.推进开关：false = 关；其它（含 undefined）= 开。
   注意：**不要**用「四个权重都填 0」来关 —— gmActText 会把全 0 兜底成「双方」，关不掉。 */
async function gmP1PushToggle() {
  try {
    const tr = gmRead() || {};
    tr.事件调度 = tr.事件调度 || {};
    const cur = (tr.事件调度.推进开关 !== false);
    tr.事件调度.推进开关 = !cur;
    await gmWrite(tr);
    /* cur = 点击**之前**的状态。所以 cur=true → 刚被关掉；cur=false → 刚被打开。 */
    gmUiStatus(cur
      ? '空轮推进方向：已关闭（调度台不再输出「▍推进方向」，剧情靠事件与角色自己走）'
      : '空轮推进方向：已开启（空轮时按权重指定谁推剧情）');
    console.log('[GM引擎] 空轮推进方开关 → ' + (cur ? '关' : '开'));
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 切换推进方开关失败：', e); }
}

async function gmP1PushWrite(pushW) {
  try {
    const tr = gmRead() || {};
    tr.事件调度 = tr.事件调度 || {};
    const v = Object.assign({}, DEF_PUSH, pushW || {});
    tr.事件调度.推进权重 = v;
    await gmWrite(tr);
    console.log('[GM引擎] 空轮推进方已设为：' + JSON.stringify(v));
    return true;
  } catch (e) { console.warn('[GM引擎] 写推进方权重失败：', e); return false; }
}

/* ★ v0.71.11：空轮推进方权重保存（第一页「空轮推进方」卡片）。
   写进 事件调度.推进权重（聊天变量）→ 引擎两个调用点都是「调度.推进权重 || DEF_PUSH」，立刻生效。
   夹取 0~100 的整数；四项都 0 时引擎按「双方」兜底（pickActor 的行为，不改）。 */
async function gmP1PushSet(key, value) {
  try {
    const k = String(key || '');
    if (['char', '双方', '外力', 'user'].indexOf(k) < 0) { return; }
    let v = parseInt(value, 10);
    if (!isFinite(v) || v < 0) { v = 0; }
    if (v > 100) { v = 100; }
    const tree = gmRead() || {};
    tree.事件调度 = tree.事件调度 || {};
    const cur = Object.assign({ char: 40, '双方': 25, '外力': 20, user: 15 }, tree.事件调度.推进权重 || {});
    cur[k] = v;
    tree.事件调度.推进权重 = cur;
    await gmWrite(tree);
    const tot = ['char', '双方', '外力', 'user'].reduce((s, x) => s + (Number(cur[x]) || 0), 0);
    gmUiStatus('推进方向权重已保存（合计 ' + tot + (tot === 0 ? '：全 0 时按「双方」兜底' : '') + '）');
    console.log('[GM引擎] 空轮推进方权重：' + JSON.stringify(cur));
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 保存推进方权重失败：', e); }
}

// 把界面上的权重 / 我的故事 / 屏蔽词收成一份快照（不写盘）
function gmP1CollectUI() {
  const doc = gmP1Doc();
  if (!doc) return null;
  const tree = gmRead() || {};
  const mine = [], mineOf = {};
  for (const b of doc.querySelectorAll('.gmplug-mine')) {
    const p = b.getAttribute('data-pool');
    const isIn = b.getAttribute('data-mine') === '1';
    mineOf[p] = isIn;
    if (isIn) mine.push(p);
  }
  const w = Object.assign({}, (tree.事件调度 && tree.事件调度.权重) || {});
  for (const p of Object.keys(mineOf)) { if (!mineOf[p]) w[p] = 0; }   // 没加入的池权重记 0
  for (const el of doc.querySelectorAll('.gmplug-w')) {
    const b = el.getAttribute('data-b');
    if (!b) continue;
    if (mineOf[b] === false) { w[b] = 0; continue; }
    const v = parseInt(el.value, 10);
    w[b] = isNaN(v) ? 0 : Math.max(0, Math.min(60, v));
  }
  const maskEl = doc.getElementById('gmplug-mask');
  return { w: w, mine: mine, mask: maskEl ? String(maskEl.value || '') : null };
}

// 把快照写进正在用的权重表（聊天变量）+ 我的故事（全局变量）
async function gmP1Commit(snap) {
  const tree = gmRead() || {};
  tree.事件调度 = tree.事件调度 || {};
  tree.事件调度.权重 = Object.assign({}, snap.w);
  if (snap.mask !== null && snap.mask !== undefined) tree.屏蔽事件 = String(snap.mask);
  await gmWrite(tree);
  try { await gmGlobWrite({ 'gm_my_pools': snap.mine }); } catch (e) {}
  return Object.keys(snap.w).filter(k => Number(snap.w[k]) > 0).length;
}

// 把一份权重 + 池子选择套到界面上
function gmP1ApplyUI(weightMap, mineArr) {
  gmP1SetAllWeights(weightMap);
  const doc = gmP1Doc();
  if (doc) {
    const set = Array.isArray(mineArr) ? new Set(mineArr) : null;
    for (const b of doc.querySelectorAll('.gmplug-mine')) {
      const p = b.getAttribute('data-pool');
      const isIn = set ? set.has(p) : true;
      b.setAttribute('data-mine', isIn ? '1' : '0');
      b.textContent = isIn ? '移出' : '加入';
    }
  }
  try { gmP1Recalc(); } catch (e) {}
}

// 💾 保存：让界面上的数字**立刻生效**（写进正在用的权重表）
//    · 当前有名字的方案 → 同时更新那份方案
//    · 当前是「出厂」或「未命名」→ 只生效，不起名（想起名请点「另存为…」）
async function gmP1SchemeSave() {
  try {
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    const cur = gmSchemeCurName();
    const all = gmSchemeAll();
    const named = (cur && !gmSchemeIsBuiltin(cur) && all[cur]) ? cur : '';
    if (named) {
      all[named] = { 权重: Object.assign({}, snap.w), 我的故事: snap.mine.slice(), 推进权重: gmP1PushRead(), 时刻: Date.now() };
      await gmSchemeWriteAll(all);
      gmUiStatus('已保存并生效（同时更新了方案「' + named + '」｜' + snap.mine.length + ' 个池在「我的故事」里，' + onN + ' 个开着）');
      console.log('[GM引擎] 方案已保存：' + named + '｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    } else {
      /* ★ v0.80.4：同上——记住基线，显示「X（已修改）」，数字照样生效。
         cur 为空时沿用已有基线，没有就按默认的恋爱向记（否则用户看到"还是恋爱向"）。 */
      const _b = gmSchemeIsBuiltin(cur)
        ? (cur === SCHEME_FACTORY ? SCHEME_ROMANCE : cur)
        : (cur ? '' : (gmSchemeBaseName() || SCHEME_ROMANCE));
      if (_b) { await gmSchemeSetBase(_b); }
      await gmSchemeSetCurName('');
      gmUiStatus('已保存并生效（未起名｜' + snap.mine.length + ' 个池在「我的故事」里，' + onN + ' 个开着）'
        + '｜想把这套留成可切换的方案，点「另存为…」');
      console.log('[GM引擎] 权重已保存并生效（未命名）：我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    }
    gmP1ClearDirty();
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 保存失败：', e); }
}

// 💾 另存为…：显示起名框
function gmP1SchemeSaveAsAsk() {
  try {
    const doc = gmP1Doc();
    const box = doc && doc.getElementById('gmplug-saveas');
    const inp = doc && doc.getElementById('gmplug-schemenameinput');
    if (!box || !inp) return;
    const cur = gmSchemeCurName();
    inp.value = (cur && !gmSchemeIsBuiltin(cur)) ? cur + '·副本' : '';
    box.style.display = 'flex';
    try { inp.focus(); } catch (e) {}
    gmUiStatus('给这套权重起个名字（比如「甜蜜向」），点确定');
  } catch (e) {}
}
function gmP1SchemeSaveAsCancel() {
  try {
    const doc = gmP1Doc();
    const box = doc && doc.getElementById('gmplug-saveas');
    if (box) box.style.display = 'none';
  } catch (e) {}
}
async function gmP1SchemeSaveAsDo() {
  try {
    const doc = gmP1Doc();
    const inp = doc && doc.getElementById('gmplug-schemenameinput');
    const name = String(inp ? inp.value : '').trim();
    if (!name) { gmUiStatus('方案名不能为空。起一个便于区分的名字，例如“慢热向”'); return; }
    if (gmSchemeIsBuiltin(name)) { gmUiStatus('「' + name + '」是内置方案名，换一个'); return; }
    const all = gmSchemeAll();
    if (all[name]) {
      const ok = await gmTagAskConfirm('已有同名方案「' + name + '」，覆盖它吗？');
      if (!ok) return;
    }
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    all[name] = { 权重: Object.assign({}, snap.w), 我的故事: snap.mine.slice(), 推进权重: gmP1PushRead(), 时刻: Date.now() };
    await gmSchemeWriteAll(all);
    await gmSchemeSetCurName(name);
    await gmSchemeSetBase('');   // ★ v0.80.4：已经是有名字的方案了，不再挂「已修改」
    gmP1ClearDirty();
    gmP1SchemeSaveAsCancel();
    gmUiStatus('已另存为方案「' + name + '」并切过去（' + snap.mine.length + ' 个池在「我的故事」里，' + onN + ' 个开着）');
    console.log('[GM引擎] 方案另存为：' + name + '｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 另存为失败：', e); }
}

// 📂 载入（下拉）
async function gmP1SchemeLoadSel(val) {
  try {
    const name = String(val || '');
    if (!name) return;
    /* ★ v0.80.0：老值「出厂」按「恋爱向」生效（同一套预设，不再单独维护一条路径）。 */
    if (name === SCHEME_FACTORY) { return gmP1SchemeApplyPreset(SCHEME_ROMANCE); }
    if (name === SCHEME_ALL) return gmP1WFactory();
    if (GM_SCHEME_PRESETS[name]) return gmP1SchemeApplyPreset(name);
    return gmP1SchemeLoad(name);
  } catch (e) { console.warn('[GM引擎] 载入方案失败：', e); }
}
/* ★ v0.50.0：新聊天自动套用「当前方案」
   权重存在聊天变量里（tree.事件调度.权重），所以每开一个新聊天都是官方默认。
   用户以为「更新插件权重就被重置」，其实是换了聊天。方案本身是全局的，这里自动套一次。
   只在：① 本聊天没有任何权重  ② 用户确实存过方案并选中过  才动手。 */
async function gmP1AutoApplyScheme() {
  if(typeof GM_R_KEY!=='undefined'&&gmGlobRead()[GM_R_KEY])return false;
  try {
    const tree = gmRead() || {};
    const w = (tree.事件调度 && tree.事件调度.权重) || null;
    if (w && Object.keys(w).length) { return false; }     // 本聊天已有自己的权重 → 不碰
    const g = gmGlobRead() || {};
    const curRaw = String(g[SCHEME_CUR] || "");
    /* ★ v0.80.0：老值「出厂」与「从没选过」一律按「恋爱向」处理（同一套预设）。 */
    const cur = (!curRaw || curRaw === SCHEME_FACTORY) ? SCHEME_ROMANCE : curRaw;
    /* ★ v0.71.2：**开盖即食** —— 新聊天没有权重、而且用户从没挑过「我的故事」时，
       直接把预设装上（参与名单 + 权重）。只在「从没挑过」时动手：
       gm_my_pools 是全局的（跨聊天共用），已经是数组就说明用户自己挑过，绝不覆盖。 */
    if (cur === SCHEME_ROMANCE && !Array.isArray(g['gm_my_pools'])) {
      tree.事件调度 = Object.assign({}, tree.事件调度 || {}, { 权重: gmP1PresetWeights(SCHEME_ROMANCE) });
      await gmWrite(tree);
      await gmGlobWrite({ 'gm_my_pools': gmP1PresetPools(SCHEME_ROMANCE) });
      await gmSchemeSetCurName(SCHEME_ROMANCE);
      console.log('[GM引擎] 新聊天没有权重 + 从没挑过池子 → 已套用「恋爱向」预设（'
        + gmP1PresetPools(SCHEME_ROMANCE).length + ' 个池）');
      return true;
    }
    // ★ 2026-11-24：内置口味方案（恋爱向 / 一般向）也走自动套用 ——
    //   否则你切到「一般向」后开新聊天，权重表是空的，会退回全部池。
    if (GM_SCHEME_PRESETS[cur]) {
      tree.事件调度 = Object.assign({}, tree.事件调度 || {}, { 权重: gmP1PresetWeights(cur) });
      await gmWrite(tree);
      await gmGlobWrite({ 'gm_my_pools': gmP1PresetPools(cur) });
      // ★ 2026-11-24：绑定了 AI 写作设置的预设，新聊天也一起还原（没绑定就不动）
      await gmP1ApplyPresetAi(cur);
      console.log('[GM引擎] 新聊天没有权重 → 已自动套用内置方案「' + cur + '」（'
        + gmP1PresetPools(cur).length + ' 个池' + (typeof gmRSelection!=='function'&&gmP1PresetAiGet(cur) ? '、含 AI 设置' : '') + '）');
      return true;
    }
    const all = (g[SCHEME_KEY] && typeof g[SCHEME_KEY] === "object") ? g[SCHEME_KEY] : {};
    const snap = cur ? all[cur] : null;
    if (!snap || !snap.权重 || !Object.keys(snap.权重).length) { return false; }
    tree.事件调度 = Object.assign({}, tree.事件调度 || {}, { 权重: Object.assign({}, snap.权重) });
    await gmWrite(tree);
    if (Array.isArray(snap.我的故事)) { await gmGlobWrite({ "gm_my_pools": snap.我的故事 }); }
    /* ★ v0.78.0：新聊天套用自定义方案时，空轮推进方也一起还原（老方案没存 → 不动）。 */
    if (snap.推进权重 && typeof gmP1PushWrite === 'function') { await gmP1PushWrite(snap.推进权重); }
    console.log("[GM引擎] 新聊天没有权重 → 已自动套用方案「" + cur + "」（" + Object.keys(snap.权重).length + " 个池）");
    return true;
  } catch (e) { console.warn("[GM引擎] 自动套用权重方案失败：", e); return false; }
}
async function gmP1SchemeLoad(name) {
  try {
    const all = gmSchemeAll();
    const s = all[name];
    if (!s) { gmUiStatus('找不到方案「' + name + '」'); return; }
    gmP1ApplyUI(Object.assign({}, s.权重 || {}), Array.isArray(s.我的故事) ? s.我的故事 : null);
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    /* ★ v0.78.0：自定义方案也带空轮推进方（老方案没存这字段 → 保持当前不动，不硬改）。 */
    if (s.推进权重 && typeof gmP1PushWrite === 'function') { await gmP1PushWrite(s.推进权重); }
    await gmSchemeSetCurName(name);
    gmP1ClearDirty();
    gmUiStatus('已载入方案「' + name + '」（' + snap.mine.length + ' 个池在「我的故事」里，' + onN + ' 个开着'
      + (s.推进权重 ? '、推进方向已还原' : '') + '）');
    console.log('[GM引擎] 方案已载入：' + name + '｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 载入方案失败：', e); }
}

/* ↩ 还原：丢掉未保存改动，回到当前方案存下的样子（v0.80.0：**并落盘生效**）
   以前只改界面、不写盘，提示里还写着「未写盘」：关面板重开后数字又变回去，
   用户会以为"还原根本没生效"；而且它顺手 ClearDirty() 把「未保存」提示也清掉了，
   于是连"我改过、还没保存"这条线索都没了。
   现在：还原 = 按方案写回（和「载入」同一条路径），文案改为「已还原并生效」。 */
async function gmP1SchemeRestore() {
  try {
    const cur = gmSchemeCurName();
    let w = null, pools = null, pushW = null, label = '';
    if (cur === SCHEME_ALL) {
      const db = globalThis.__gmUiLastDb || {};
      pools = Object.keys(gmP1Weights(db));
      w = {};
      for (const k of pools) w[k] = 10;
      pushW = DEF_PUSH;
      label = '「全部加入」（所有池都参与、权重统一 10）';
    } else if (!cur || cur === SCHEME_FACTORY) {
      /* ★ v0.80.0：没选过 / 老值「出厂」→ 按「恋爱向」还原（同一套预设）。 */
      w = gmP1PresetWeights(SCHEME_ROMANCE); pools = gmP1PresetPools(SCHEME_ROMANCE); pushW = DEF_PUSH;
      label = '「恋爱向」（内置，' + pools.length + ' 个池）';
    } else if (GM_SCHEME_PRESETS[cur]) {
      w = gmP1PresetWeights(cur); pools = gmP1PresetPools(cur);
      pushW = (GM_SCHEME_PRESETS[cur] && GM_SCHEME_PRESETS[cur].push) ? GM_SCHEME_PRESETS[cur].push : null;
      label = '内置方案「' + cur + '」（' + pools.length + ' 个池）';
    } else {
      const s = gmSchemeAll()[cur];
      if (!s) { gmUiStatus('找不到方案「' + cur + '」'); return; }
      w = Object.assign({}, s.权重 || {});
      pools = Array.isArray(s.我的故事) ? s.我的故事 : null;
      pushW = s.推进权重 || null;
      label = '方案「' + cur + '」存下的样子';
    }
    gmP1ApplyUI(w, pools);
    const snap = gmP1CollectUI();
    if (!snap) { gmUiStatus('还原失败：界面还没渲染好，刷新面板再试'); return; }
    const onN = await gmP1Commit(snap);
    if (pushW && typeof gmP1PushWrite === 'function') { await gmP1PushWrite(pushW); }
    gmP1ClearDirty();
    gmUiStatus('↩ 已还原到' + label + '并生效（' + snap.mine.length + ' 个池在「我的故事」里，' + onN + ' 个开着'
      + (pushW ? '、推进方向已还原' : '') + '）');
    await gmSchemeSetBase('');   // ★ v0.80.4：还原到方案本身，清掉「已修改」
    console.log('[GM引擎] 方案已还原并写盘：' + (cur || SCHEME_FACTORY) + '｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 还原失败：', e); }
}

// 🗑 删掉当前方案
async function gmP1SchemeDel() {
  try {
    const cur = gmSchemeCurName();
    if (!cur || gmSchemeIsBuiltin(cur)) { gmUiStatus('「' + gmP1SchemeLabel() + '」是内置方案，删不掉'); return; }
    const ok = await gmTagAskConfirm('删掉方案「' + cur + '」吗？\n（只删这份存档，你当前正在用的权重不受影响）');
    if (!ok) return;
    const all = gmSchemeAll();
    delete all[cur];
    await gmSchemeWriteAll(all);
    await gmSchemeSetCurName(SCHEME_ROMANCE);   // ★ v0.80.0：删掉自定义方案后回到默认（恋爱向）
    await gmSchemeSetBase('');                  // ★ v0.80.4：删除后不再挂「已修改」
    gmUiStatus('已删掉方案「' + cur + '」');
    console.log('[GM引擎] 方案已删除：' + cur);
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 删方案失败：', e); }
}
// ＋全部加入：把所有池都加进「我的故事」、权重统一 10，并**立刻生效**
async function gmP1WFactory() {
  try {
    const db = (typeof globalThis.__gmUiLastDb !== 'undefined' && globalThis.__gmUiLastDb) ? globalThis.__gmUiLastDb : {};
    const w0 = gmP1Weights(db);
    const pools = Object.keys(w0);
    // ★ v0.59.3：按用户要求「🏭出厂」改成「＋全部加入」——把所有池子都加进我的故事，权重统一写 10。
    //   （原来是把每个池重置成各自的出厂权重；但用户想要的是"一键全加进来，从同一个起点开始调"。）
    const w = {};
    for (const k of pools) { w[k] = 10; }
    gmP1ApplyUI(w, pools);
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    /* ★ v0.78.0：与「出厂」同理 —— 换方案就换整套口味，推进方一起复位。 */
    await gmP1PushWrite(DEF_PUSH);
    await gmSchemeSetCurName(SCHEME_ALL);
    gmP1ClearDirty();
    gmUiStatus('＋ 已全部加入（所有池都在「我的故事」里、权重统一 10；' + onN + ' 个开着；空轮推进方向已复位）');
    console.log('[GM引擎] 方案：全部加入（已生效）｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 全部加入失败：', e); }
}

// ★ v0.71.2：套用「出厂」官方预设（下拉选「出厂」/ 恢复官方走同一条路）。
//   以前下拉选「出厂」调的是「+ 全部加入」→ 两个概念被混成一件，点「↺ 还原」又回到另一套数
//   （用户 2026-11-23 由 review 指出）。现在出厂 = 预设名单 + 预设权重，全部加入 = 另一套。
// ★ 2026-11-24 定稿：套用内置口味方案（恋爱向 / 一般向）。
//   · 参与名单 + 权重一起套（未列出的池由 gmP1Commit 写成 0 → 真正不抽）
//   · 与「出厂」同一条路径：立刻生效、记下方案名、刷新界面
/* ★ v0.78.0：这套方案的池里，哪些在自己的事件库里根本没有？
   只用来在「点了方案」那一下的反馈里如实说一句 —— **不做常驻提醒、不弹窗、不写库**。
   为什么不做自动补齐 / 常驻提示（用户 2026-11-24 明确否决）：
   用户主动删掉或改名池子是他的自由，常驻检查会变成每次开面板都催他「恢复官方」，很烦。
   所以只在用户亲手点方案的那一下说一次；他不点，就不会再被提起。 */
function gmP1MissingPools(poolNames) {
  const out = [];
  if (!Array.isArray(poolNames) || !poolNames.length) { return out; }
  const doc = gmP1Doc();
  if (!doc) { return out; }
  const have = {};
  for (const b of doc.querySelectorAll('.gmplug-mine')) {
    have[String(b.getAttribute('data-pool') || '')] = 1;
  }
  for (const p of poolNames) { if (!have[p]) { out.push(p); } }
  return out;
}
async function gmP1SchemeApplyPreset(name) {
  try {
    const p = GM_SCHEME_PRESETS[name];
    if (!p) { gmUiStatus('找不到内置方案「' + name + '」'); return; }
    gmP1ApplyUI(gmP1PresetWeights(name), gmP1PresetPools(name));
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    await gmSchemeSetCurName(name);
    const aiDone = await gmP1ApplyPresetAi(name);
    /* ★ v0.78.0：这套方案里有几个池不在你库里 —— 只在这次反馈里说一句，不阻断也不反复提醒。 */
    const _miss = gmP1MissingPools(gmP1PresetPools(name));
    gmP1ClearDirty();
    gmUiStatus('已套用「' + name + '」（' + snap.mine.length + ' 个池参与、' + onN + ' 个开着'
      + (typeof gmRSelection==='function'?'':aiDone ? '、写作设置已还原' : '、写作设置未绑定（推进方向用预设默认）') + '）'
      + (_miss.length
        ? ('｜另有 ' + _miss.length + ' 个池不在你的事件库里、已跳过（'
          + _miss.slice(0, 3).join('、') + (_miss.length > 3 ? '…' : '')
          + '）。想用它们：「内容」页「导入事件包」，或「↺ 恢复官方」')
        : ''));
    await gmSchemeSetBase('');   // ★ v0.80.4：现在是正牌内置方案，清掉「已修改」基线
    console.log('[GM引擎] 方案：' + name + '（内置，已生效）｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 套用内置方案失败：', e); }
}

/* ★ v0.87.0（用户 2026-12-03 反馈「希望看到抽到了什么事件」）：
   只读的「本轮事件」折叠区，摆在「在册暗线」入口上面。
   数据源全部是现成的聊天变量：
     · 事件调度.占用     —— 正在演的那条（id / 剩几轮 / 正文 / 桶）
     · 事件调度.本轮锁定 —— 上一楼实际落地的那条（占用结束后还能看到"刚演完什么"）
   只读：要改事件走上面的「下一轮注入」，这里不做编辑入口。 */
function gmP1TurnEntryHtml(tree) {
  let oc = null, lock = null;
  try { oc = (tree && tree.事件调度 && tree.事件调度.占用) || null; } catch (e0) {}
  try { lock = (tree && tree.事件调度 && tree.事件调度.本轮锁定) || null; } catch (e1) {}
  const ocOn = !!(oc && Number(oc.剩余) > 0);
  const hasLock = !!(lock && lock.id);
  /* ★ v0.94.1：与悬浮球/徽标对齐 —— 生成中先看内存里的 __gmTurnPick，
     再看占用锁，再看余韵锁。以前只看占用/本轮锁定 → 生成中显示「空轮」。 */
  const pending = globalThis.__gmTurnPick || null;
  const qLeft = (typeof gmQuietLeft === 'function') ? Number(gmQuietLeft(tree)) || 0 : 0;
  let main = null;
  if (pending && (pending.id || pending.t)) {
    main = { id: pending.id || '', t: pending.t || '', bucket: pending.bucket || '', left: Number(pending.land) || 0, src: '刚抽到（生成中）', kind: 'pending' };
  } else if (ocOn) {
    main = { id: oc.id, t: oc.t || '', bucket: oc.桶 || '', left: Number(oc.剩余) || 0, src: '占用中（这一轮还在演它）', kind: 'oc' };
  } else if (qLeft > 0) {
    main = { id: '', t: '', bucket: '', left: qLeft, src: '余韵期（高烈度事件消化中）', kind: 'quiet' };
  } else if (hasLock) {
    main = { id: lock.id, t: lock.t || '', bucket: lock.桶 || '', left: 0, src: '已落地（上一楼）', kind: 'lock' };
  }
  const open = gmFoldIsOpen('turn', false);
  let ct = '';
  if (main && main.kind === 'quiet') {
    ct = '<span class="nm">本轮事件</span><span class="ct2">余韵期 · 剩 ' + main.left + ' 轮</span>';
  } else if (main) {
    ct = '<span class="nm">本轮事件</span><span class="ct2">' + gmP1Esc(main.id)
      + (main.bucket ? ' · ' + gmP1Esc(main.bucket) : '')
      + (main.kind === 'pending' ? ' · 生成中' : (main.kind === 'oc' ? ' · 剩 ' + main.left + ' 轮' : '')) + '</span>';
  } else {
    ct = '<span class="nm">本轮事件</span><span class="ct2">无（空轮）</span>';
  }
  let body = '';
  if (main && main.kind === 'quiet') {
    body = '<div class="foldbody" data-f="turn" style="display:' + (open ? 'block' : 'none') + '">'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:2px 0 5px">'
      + '高烈度事件刚演完，正在消化余韵；这期间不抽新事件。' + '</div></div>';
  } else if (main) {
    body = '<div class="foldbody" data-f="turn" style="display:' + (open ? 'block' : 'none') + '">'
      + '<div class="note" style="color:var(--dim);font-size:11px;margin:2px 0 5px">'
      + gmP1Esc(main.src) + '｜只读；要换事件请用上面「下一轮注入」</div>'
      + '<div style="font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word">'
      + gmP1Esc(main.t || '（这条没有存正文）') + '</div></div>';
  }
  return '<div class="card" style="padding:9px 12px;margin:9px 0">'
    + '<div class="ct foldhead" style="margin-bottom:0" data-gm-click="gmP1ToggleFold" data-gm-a0="@this" data-f="turn">'
    + '<span class="ar">' + (open ? '▾' : '▸') + '</span>' + ct + '</div>'
    + body + '</div>';
}

/* ★ v0.82.0：在册暗线入口（摆在「一键开始」上方）。
   数据来自 gm-darkpage.js 的 gmDarkList() —— 就是模型 <GM变量> 记进引擎的那份暗线。
   为什么要有入口：v0.81.0 删掉 <mise-en-scene> 里的 DL 段后，暗线在聊天里已经看不见了，
   只能从面板查（顺便能改）。 */
function gmP1DarkEntryHtml() {
  let n = 0, crit = 0, cap = 3;
  try {
    const dl = (typeof gmDarkList === 'function') ? gmDarkList() : [];
    n = dl.length;
    if (typeof gmDarkCap === 'function') cap = gmDarkCap();
    for (const x of dl) {
      let si = 0;
      try {
        si = (typeof gmDarkStateIdx === 'function')
          ? gmDarkStateIdx((typeof gmDarkVal === 'function') ? gmDarkVal(x, '状态') : (x && x.状态))
          : 0;
      } catch (e) {}
      if (si >= 3) crit++;
    }
  } catch (e) {}
  const darkOn = (typeof gmDarkOn === 'function') ? gmDarkOn() : true;
  const info = darkOn
    ? (n + ' / ' + cap + ' 条' + (crit ? ' · <b style="color:var(--danger)">' + crit + ' 条临界</b>' : ''))
    : ('已关闭 · 保留 ' + n + ' 条');
  return '<div class="mv" style="margin:0 0 7px">'
    + '<button type="button" class="gm-dark-entry" style="flex:1 1 auto;width:auto;min-width:0" data-gm-click="gmUiOpenDarkPage">'
    + '<span class="nm">在册暗线</span>'
    + '<span class="ct2">' + info + '</span>'
    + '<span class="ar">&#x203A;</span>'
    + '</button>'
    + '<button type="button" class="ghost" style="flex:0 0 auto" data-gm-click="gmDarkToggle" title="'
    + (darkOn ? '关闭暗线：不再推送 / 推进 / 要求开线；已有暗线冻结保留，随时可再开' : '重新开启暗线') + '">'
    + (darkOn ? '暗线：开' : '暗线：关') + '</button>'
    + '</div>';
}

/* ★ 2026-11-24（用户要求）：**玩家入口**。一张「一键开始」卡 + 两个大按钮，
   点一下把整套口味配好（权重 / 参与池 / 空轮推进方向 / 已绑定的写作设置），
   让不打算研究设置的人也能直接开玩；AI 写事件属于“加装件”，不填 API 也能玩。 */
function gmP1QuickStartHtml() {
  const cur = gmSchemeCurName();
  const isRomance = cur === '恋爱向';
  const isExplore = cur === '一般向';
  const btn = function (name, label, on) {
    return '<button class="' + (on ? 'draw' : 'ghost') + '" style="flex:1 1 0;padding:10px 6px;font-size:13px"'
      + ' title="一键套用「' + label + '」：权重、参与池、空轮推进方向一起调好"'
      + ' data-gm-click="gmP1QuickStart" data-gm-a0="' + gmP1Esc(name) + '">'
      + gmP1Esc(label) + '</button>';
  };
  const state = cur ? cur : '未选择（默认按「恋爱向」运行）';
  return '<div class="card hero" style="border-color:rgba(120,170,255,.35)">'
    + '<div class="ct" style="font-size:14px">一键开始<span class="note">选择叙事取向，其余自动配置</span>'
    + ((typeof gmUiTipBtnHtml === 'function') ? gmUiTipBtnHtml('p1_quick') : '') + '</div>'
    + ((typeof gmUiTipBoxHtml === 'function') ? gmUiTipBoxHtml('p1_quick',
        '点一个取向，会一起配好三样：<br>'
        + '① <b>权重</b>：哪些池参与、各自占比；<br>'
        + '② <b>空轮推进方向</b>：这一轮没抽到事件时，由谁把剧情往前带；<br>'
        + '③ 若该取向<b>已绑定写作设置</b>，连提示词 / 风味 / 种子库 / 概率一起还原。<br><br>'
        + '<b>AI 新写事件是可选加装</b>：需要在「设置 → API 设置」填地址与密钥。不配置也能玩，只是只用预写事件库。') : '')
    + '<div class="mv" style="gap:8px;margin:0 0 6px">'
    + btn('恋爱向', '恋爱向', isRomance)
    + btn('一般向', '一般向', isExplore)
    + '</div>'
    + '<div class="note" style="color:var(--dim);font-size:10.5px">当前：<b>' + gmP1Esc(state) + '</b>'
    + '　·　AI 写事件：' + (typeof gmAiCfg === 'function' ? '可选（未配置时跳过）' : '未加载') + '</div>'
    + '<div class="mv" style="margin-top:6px">'
    + '<button class="ghost" data-gm-click="gmP1GotoSettings">前往设置 / 配置 API</button>'
    + '<button class="ghost" data-gm-click="gmP1OpenMyStory">展开「我的故事」以细调</button>'
    + '</div>'
    + '</div>';
}
async function gmP1QuickStart(name) {
  try {
    const nm = gmSchemeNormName(name);
    if (!GM_SCHEME_PRESETS[nm]) { gmUiStatus('找不到这个取向（' + nm + '）。回到下拉里重新选一次'); return; }
    await gmP1SchemeApplyPreset(nm);
    gmUiStatus('已切换至「' + nm + '」：权重、参与池与推进方向已配置完成');
  } catch (e) { console.warn('[GM引擎] 一键开始失败：', e); gmUiStatus('一键开始失败：' + ((e && e.message) || e)); }
}
function gmP1GotoSettings() {
  try {
    if (typeof gmUiShowTab === 'function') { gmUiShowTab(4); return; }
    gmUiStatus('没能自动跳转，请手动点上方「设置」页签');
  } catch (e) { gmUiStatus('没能自动跳转，请手动点上方「设置」页签'); }
}

async function gmP1SchemeApplyFactory() {
  try {
    gmP1ApplyUI(gmP1FactoryWeights(), gmP1FactoryPools());
    const snap = gmP1CollectUI();
    if (!snap) return;
    const onN = await gmP1Commit(snap);
    /* ★ v0.78.0：出厂 = 官方那套口味，空轮推进方也要一起复位。
       不复位的话，点过「一般向」之后再切回出厂，外力仍是 50%、角色不再主动找玩家，
       而界面上看不出任何异常（推进权重不在这个下拉的管辖范围内）。 */
    await gmP1PushWrite(DEF_PUSH);
    /* ★ v0.80.0：写入的方案名统一成「恋爱向」（不再写老值「出厂」）。
       两者是同一套预设；继续写老值会让下拉选中态与自动套用逻辑各判一套。 */
    await gmSchemeSetCurName(SCHEME_ROMANCE);
    gmP1ClearDirty();
    gmUiStatus('已套用「恋爱向」内置预设（' + snap.mine.length + ' 个池参与、' + onN + ' 个开着；空轮推进方向已复位）');
    console.log('[GM引擎] 方案：恋爱向（内置预设，已生效）｜我的故事 ' + snap.mine.length + ' 个池｜开启 ' + onN + ' 个');
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 套用出厂预设失败：', e); }
}

/* ── 四个按钮 ── */
async function gmP1Roll() {
  const blind=arguments[0]===true;
  try {
    /* ★ v0.78.1（review 指出）：手动抽签前先把「当前选中的方案」套上。
       不套的话场景是这样的：切到一个新聊天（这个聊天还没有权重表）→ 直接点「抽签」
       → 用的是 DEF_WEIGHTS（恋爱向那套 13 池），而「我的故事」却是一般向的 12 个池，
       抽出来的比例和玩家以为的完全不是一回事，而且只有这一条路会漏。
       （自动抽签走 runDispatch → gmRunMigrations → gmP1AutoApplyScheme，一直是对的。）
       gmP1AutoApplyScheme 本身是「本聊天没有权重才动手」，所以这里调它不会覆盖已有数据。 */
    try { if (typeof gmP1AutoApplyScheme === 'function') { await gmP1AutoApplyScheme(); } } catch (e0) {}
    const tree = gmRead() || {};
    const play=gmRPlay(tree);
    const 调度 = play.事件调度 || {};
    if (调度.暂停 === true) { if(blind)return null; gmUiStatus('现在是暂停状态，抽签不会执行。点顶部“继续”解除暂停后再试'); await gmDlgAlert('[GM引擎] 现在是暂停状态，抽签不会执行。\n怎么办：点顶部“继续”解除暂停，再抽一次。'); return; }
    const eventDb = await gmEventDbEnsure();
    const state = {
      cd: tree.事件冷却 || {},
      sw: tree.事件开关 || {},
      cfg: {
        prob: (typeof 调度.随机概率 === 'number') ? 调度.随机概率 : P1_PROB_DEFAULT,
        w: 调度.权重 || DEF_WEIGHTS,
        blockedEventKeys: gmChatBlockKeys(tree),
        recentPools: 调度.自然降权 === false ? null : 调度.近期事件池,
        tpSoft: 调度.开关软门槛 === true,
        nsfwTopic: 调度['包含NSFW题材'] !== false,
        mask: (typeof play.屏蔽事件 === 'string') ? play.屏蔽事件 : '',
        blocked: gmBlockedTags(play),   // ② 屏蔽标签（v0.23.0）
        myPools: gmMyPoolFilter(),      // v0.70.5：未加入「我的故事」的池真的不抽
      },
      落地窗口: typeof gmGlobRead==="function"?gmGlobRead()?.gm_pool_land||{}:{},
      强制注入: null,
      cal: [], 暂停: 调度.暂停 === true,
      占用: 调度.占用 || null,
      推进权重: 调度.推进权重 || DEF_PUSH,
      手动: true,
    };
    // ★ v0.33.0：手动抽签也能抽到随机池（超随机 / 灵感池 / 番外池）
    const dynManual = [];
    try {
      const gR = gmGlobRead() || {};
      if (!(Number((tree.事件冷却 || {})['e_rand']) > 0)) {
        dynManual.push(genRandomEvent(state, null, gR['gm_rand_super'] || null));
      }
      if (!(Number((tree.事件冷却 || {})['e_rand_world']) > 0)) {
        dynManual.push(genWorldRandomEvent(state, null, gR['gm_rand_world'] || null));
      }
      if (!(Number((tree.事件冷却 || {})['e_omake']) > 0)) {
        const omk = genOmakeEvent(gR['gm_omake'] || null);
        if (omk) dynManual.push(omk);
      }
    } catch (e) {}
    const r = gmPickEvent(eventDb, state, null, dynManual);
    if(blind&&!r.pick)return null;
    const doc = blind?null:gmP1Doc();
    if (r.pick) {
      const slot = {
        id: r.pick.id, cd: r.pick.cd, t: r.pick.t, 桶: r.pick.bucket,
        once: r.pick.once === true, act: r.pick.act, tp: r.pick.tp, scale: r.pick.scale,
        scaleTag: r.pick.scaleTag, land: r.pick.land, note: r.pick.note,
        // ★ 把事件标签一起存进槽：点了「🎯 注入」后这些标签仍要拼进提示词
        tags: (Array.isArray(r.pick.tags) && r.pick.tags.length) ? r.pick.tags.slice() : undefined,
        /* ★ v0.75.2（review 修复）：子风味与出处也要存进槽。
           以前这里是手写字段列表，漏了 sub / flavor / __flavorScale / sourcePool →
           面板抽到一条「自带子风味」的事件再点注入时，引擎读不到它属于哪个口味，
           会当场重抽一个口味（正文与拼上去的基调打架），余韵也会按父池设置算错。 */
        sub: r.pick.sub, flavor: r.pick.flavor, __flavorScale: r.pick.__flavorScale,
        sourcePool: r.pick.sourcePool,
        /* ★ v0.79.6（review 指出、已核实）：子风味尺度的判据也必须进槽。
            以前槽里只存了 __flavorScale（值），却没存 __scaleFrom（许可）→
            点「🎯 注入」后引擎拿不到"允许覆盖"的标记，子风味专属尺度直接失效。 */
        __scaleFrom: r.pick.__scaleFrom, __landFromScale: r.pick.__landFromScale,
      };
      if(blind)return slot;
      tree.事件调度 = tree.事件调度 || {};
      // ★ 2026-11-21 修复：下面那句注释一直写着「抽到不同事件时解除旧的武装」，但代码从没清过。
      //   结果是：抽签槽换了新事件，gmP1Render 却优先显示旧的「强制注入」→ 输入框瞬间弹回旧内容。
      //   锁死中的（用户手动 📌 锁定）不动它。
      const _of = tree.事件调度.强制注入;
      if (_of && _of.锁死 !== true && String(_of.id) !== String(r.pick.id)) {
        tree.事件调度.强制注入 = null;
        console.log('[GM引擎] 抽到不同事件 → 已解除旧的强制注入（' + (_of.id || '?') + '）');
      }
      tree.事件调度.抽签槽 = slot;
      await gmWrite(tree);
      if (doc) {
        const ta = doc.getElementById('gmplug-force');
        if (ta) { ta.value = r.pick.t || ''; ta.setAttribute('data-orig', r.pick.t || ''); }
      }
      // 抽到不同事件时解除旧的武装（对齐 V2.50）
      gmUiStatus('抽到 ' + r.pick.id + '（' + (r.pick.bucket || '') + '）— 已填入框内，点「注入」才会生效');
      console.log('[GM引擎] 面板抽签：' + r.pick.id + '｜' + r.why);
    } else {
      // ★ 抽不到时把原因说清（对齐 V2.50：原来只写"空轮"，用户不知道是被什么挡了）
      const d = r.diag || {};
      const W = gmP1Weights(eventDb);
      const onN = Object.keys(W).filter(k => k !== '自定义' && k !== '日程' && Number(W[k]) > 0).length;
      const cdN = Object.keys(tree.事件冷却 || {}).filter(k => Number(tree.事件冷却[k]) > 0).length;
      let why;
      if (d.pool === 0) {
        if (onN === 0) why = '所有池权重都是 0，这一轮没有可抽的（去「我的故事」打开几个池子）';
        else if (cdN > 0) why = '可抽的事件都在冷却中（冷却 ' + cdN + ' 项）';
        else if (d.paused === true) why = '已暂停抽签';
        else why = '被题材开关 / 屏蔽词过滤了';
      } else {
        why = '池里 ' + d.pool + ' 条但没抽中（可再点一次）';
      }
      gmUiStatus('抽不到：' + why);
      console.log('[GM引擎] 面板抽签：空轮｜池 ' + d.pool + ' 条｜' + why);
    }
    gmP1Refresh();
  } catch (e) { if(blind)throw e; console.warn('[GM引擎] 面板抽签失败：', e); }
}

// 注入：把抽签槽武装为下一轮强制注入（对齐 V2.50：锁定优先 / 框空=取消注入 / 沿用真身）
async function gmP1Inject() {
  try {
    const tree = gmRead() || {};
    tree.事件调度 = tree.事件调度 || {};
    const 调度 = tree.事件调度;
    const curF = 调度.强制注入 || null;

    if (curF && curF.锁死 === true) {
      gmUiStatus('这一轮已锁定，注入不会覆盖它。要换事件，先点「清空」解除锁定');
      return;
    }

    const doc = gmP1Doc();
    const ta = doc && doc.getElementById('gmplug-force');
    // 框里的字 + 屏蔽词一起保存
    const maskEl = doc && doc.getElementById('gmplug-mask');
    if (maskEl && (typeof gmRSession==='undefined'||!gmRSession)) tree.屏蔽事件 = String(maskEl.value || '');
    const text = ta ? String(ta.value || '').trim() : '';

    if (!text) {
      调度.强制注入 = null;
      调度.抽签槽 = null;
      await gmWrite(tree);
      console.log('[GM引擎] 注入按钮：框是空的 → 已取消注入');
      gmUiStatus('已取消注入');
      gmP1Refresh();
      return;
    }

    const slot = 调度.抽签槽 || null;
    /* ★ v0.84.2（用户 2026-11-30 报障）：抽签后不动、直接注入，被重建成「自定义」事件。
       两个缺口（都把原事件丢成 e_manual_*：桶/标签/基调/尺度全丢）：
        ① 旧比较是「去空白的框内容 === 未去空白的槽正文」—— 正文末尾多一个空格/换行就静默落到手写；
        ② 第一次注入成功会把抽签槽清空；再点一次注入时 slot=null → 必然落进「手写」分支。
       修法：比较统一 trim；并且「框里的字 == 已武装的那条」时原样保留（注入幂等，不重建）。 */
    const _sameTxt = function (a, b) { return String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim(); };
    if (curF && curF.t && _sameTxt(curF.t, text)) {
      const keep = Object.assign({}, curF, { t: text, 已用: false });
      调度.强制注入 = keep;
      await gmWrite(tree);
      gmUiStatus('已是这条（内容没改）：' + keep.id + ' — 下次生成必定发生');
      console.log('[GM引擎] 注入：内容未改 → 保持原事件 ' + keep.id);
      gmP1Refresh();
      return;
    }
    const useSlot = !!(slot && slot.id && _sameTxt(slot.t, text));
    let force;
    if (useSlot) {
      force = Object.assign({}, slot, { 来源: '面板抽签·' + (slot.桶 || '—') });
    } else {
      /* ★ v0.70.0（用户 2026-11-22 拍板）：**改过字 = 视作灵感池**，不再继承原事件的池子与标签。
         旧写法是"沿用抽签槽的池子和标签，这样基调才拼得上"——
         结果是你抽到一条暴雷事件、把字删光手写成「逛超市买冰淇淋」，它照样被挂上暴雷的基调与标签（串味）。
         新语义：改过字就是你自己写的一条灵感 → 池子记「自定义」（界面上叫「灵感池」），
         不带原事件的任何标签、也不带它的基调。想把它留成正式事件，点「+ 把框内这条存进「灵感池」」。 */
      force = {
        id: gmEvKey(text), cd: 12, t: text, 桶: '自定义', once: false,
        来源: (slot && slot.id) ? '手写（改自抽签）' : '手写',
      };
    }
    force.t = text;
    // ★ v0.38.4：沿用抽签槽真身时，text 本身就是拼过基调/尺度的正文 → 打上标记，
    //   别让引擎下一轮再拼一遍（否则基调和尺度各出现两次）。
    if (useSlot) {
      force.tailApplied = (slot.tailApplied === true) || /（基调：|（尺度·/.test(String(text || ''));
      if (!Array.isArray(force.tags) && Array.isArray(slot.tags) && slot.tags.length) { force.tags = slot.tags.slice(); }
      if (force.scaleTag === undefined) { force.scaleTag = slot.scaleTag; }
    }
    force.已用 = false;
    调度.强制注入 = force;
    调度.抽签槽 = null;
    await gmWrite(tree);
    gmUiStatus(useSlot
      ? ('已武装注入：' + force.id + '（抽签抽到的）— 下次生成必定发生')
      : ('已武装注入：' + force.id + '（手写 = 灵感池，不带原事件基调）— 想留存点「+ 把框内这条存进「灵感池」」'));
    console.log('[GM引擎] 已武装注入：' + force.id);
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 注入失败：', e); }
}

// 锁定：取上一楼实际发生的事件 → 填框 + 武装
//   ★ 语义（用户 2026-11-21 确认）：**只锁当前这一轮**。锁死=true 只表示"别被注入/抽签覆盖"，
//     发下一条消息后这条注入被消费掉，锁定自然失效（不是"永锁到点清空"）。
async function gmP1Lock() {
  try {
    const tree = gmRead() || {};
    const 调度 = tree.事件调度 || {};
    let src = 调度.本轮锁定 || null;
    let _fromOcc = false;
    /* ★ v0.84.1（用户 2026-11-30）：空轮兜底 —— 本轮没落地事件、但占用锁里还有一条在演时，
       允许锁「占用锁里那条」。为什么需要：占用锁生效的轮次抽签被挡住（空轮），
       这一楼快照记的是「事件=无」→ 原来的锁定按钮必然拒绝（用户实测：锁里点不动）。
       字段来源：事件库按 id 回查（cd / tags / tp / act / scale / note）；落地轮数按池子设置算；
       查不到（AI 生成 / 已删）就用锁里存的正文（它已经拼过基调，tailApplied=true 防重复拼）。 */
    if (!src || !src.t) {
      const oc = 调度.占用;
      if (oc && Number(oc.剩余) > 0 && oc.t) {
        let found = null;
        try {
          const db = await gmEventDbEnsure();
          const pools = Object.keys(db || {});
          for (let i = 0; i < pools.length && !found; i++) {
            const arr = db[pools[i]] || [];
            for (let k = 0; k < arr.length; k++) {
              if (arr[k] && arr[k].id === oc.id) { found = arr[k]; break; }
            }
          }
        } catch (eF) {}
        const _bucket = oc.桶 || (found && found._pool) || '自定义';
        let _land = 0;
        try {
          const _g = gmGlobRead() || {};
          const _m = _g['gm_pool_land'];
          if (_m && typeof _m === 'object' && Number(_m[_bucket]) > 0) { _land = Number(_m[_bucket]); }
        } catch (eL) {}
        if (!_land) { _land = Number(LANDMAP[_bucket]) || 0; }
        if (!_land) { _land = Math.max(1, Number(oc.剩余) + 1); }
        src = found
          ? Object.assign({}, found, { 桶: _bucket, land: _land })
          : { id: oc.id, t: oc.t, 桶: _bucket, land: _land, tailApplied: true };
        _fromOcc = true;
      }
    }
    /* ★ v0.97.2（用户 2026-12-08 选「方案 A」）：429 / 生成失败时没收到回复 →
       「本轮锁定」和「占用」都还是旧的，但这一轮抽到的事件还在内存 __gmTurnPick 里
       （t 已拼过基调，带 tailApplied）。把它作为第三级兜底：只用于「锁住这次抽到、下一轮再演」，
       不写占用 / 冷却 / 已用区。
       限制（用户已知并接受）：刷新页面、或再点一次生成（runDispatch 开头会清它）就没了；
       但**按下锁定之后**事件已写进聊天变量（强制注入 / 抽签槽），刷新不会丢。 */
    let _fromPending = false;
    if (!src || !src.t) {
      let pend = null;
      try { pend = globalThis.__gmTurnPick || null; } catch (eP0) {}
      if (pend && (pend.id || pend.t)) {
        /* pending 用的是 bucket（与 pick 一致的字段名），下游统一读 桶 → 拷一份补上，别改原对象。 */
        src = Object.assign({}, pend, { 桶: pend.bucket || pend.桶 || '自定义' });
        _fromPending = true;
      }
    }
    const doc = gmP1Doc();
    if (!src || !src.t) { gmUiStatus('暂时没有可锁定的事件：这一轮没抽到事件，也没有上一楼可回放的事件'); return; }
    const ta = doc && doc.getElementById('gmplug-force');
    if (ta) { ta.value = src.t || ''; ta.setAttribute('data-orig', src.t || ''); }
    const once = (src.once === true) || (typeof gmIsOnce === 'function' && gmIsOnce(src));
    // ★ v0.38.4：src.t 是【已经拼过基调/尺度】的正文。原样搬回去时必须带上 tailApplied，
    //   否则下一轮 gmApplyTail 会再拼一遍（同一段「（基调：…）」「（尺度·…）」重复出现）。
    //   老快照没有这个字段 → 用正文特征兜底判断。
    const _tailDone = (src.tailApplied === true) || /（基调：|（尺度·/.test(String(src.t || ''));
    const _tags = (Array.isArray(src.tags) && src.tags.length) ? src.tags.slice() : undefined;
    调度.强制注入 = {
      id: src.id, cd: src.cd || 12, t: src.t, 桶: src.桶 || '自定义',
      once: once, 已用: false, 来源: '锁定', 锁死: true,
      act: src.act, tp: src.tp, scale: src.scale, scaleTag: src.scaleTag, land: src.land, note: src.note,
      sub: src.sub, flavor: src.flavor, __flavorScale: src.__flavorScale, sourcePool: src.sourcePool,
      tags: _tags, tailApplied: _tailDone,
      /* ★ v0.79.6：锁定要保住子风味尺度判据（见 gmRememberTurn 的说明）。
         src 是本轮锁定 = 上一楼的 pick 快照，这两个字段在快照里。 */
      __scaleFrom: src.__scaleFrom, __landFromScale: src.__landFromScale,
    };
    调度.抽签槽 = {
      id: src.id, cd: src.cd || 12, 桶: src.桶 || '自定义', t: src.t, once: once,
      act: src.act, tp: src.tp, scale: src.scale, scaleTag: src.scaleTag, land: src.land, note: src.note,
      sub: src.sub, flavor: src.flavor, __flavorScale: src.__flavorScale, sourcePool: src.sourcePool,
      tags: _tags, tailApplied: _tailDone,
      __scaleFrom: src.__scaleFrom, __landFromScale: src.__landFromScale,
    };
    tree.事件调度 = 调度;
    await gmWrite(tree);
    gmUiStatus('已锁定 ' + src.id + '：这一轮会再演一次，发下一条消息后自动失效（提前解除点「清空」）'
      + (_fromOcc ? '（来源：占用锁兜底）' : '') + (_fromPending ? '（来源：本轮抽到，还没收到回复）' : ''));
    console.log('[GM引擎] 已锁定并武装：' + src.id + (_fromOcc ? '（来源：占用锁兜底）' : '') + (_fromPending ? '（来源：本轮抽到）' : ''));
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 锁定失败：', e); }
}

// 清空：清框 + 清武装 + 清本轮锁定（对齐 V2.50；占用锁/冷却是剧情状态，不动）
async function gmP1Clear() {
  try {
    const tree = gmRead() || {};
    tree.事件调度 = tree.事件调度 || {};
    const before = {
      注入: tree.事件调度.强制注入 ? (tree.事件调度.强制注入.id || '有') : '无',
      槽: tree.事件调度.抽签槽 ? (tree.事件调度.抽签槽.id || '有') : '无',
      锁: tree.事件调度.本轮锁定 ? (tree.事件调度.本轮锁定.id || '有') : '无',
      占用: (tree.事件调度.占用 && Number(tree.事件调度.占用.剩余) > 0)
        ? (tree.事件调度.占用.id + '剩' + tree.事件调度.占用.剩余) : '无',
    };
    tree.事件调度.抽签槽 = null;
    tree.事件调度.强制注入 = null;
    tree.事件调度.本轮锁定 = null;
    const ok = await gmWrite(tree);

    // ★ 复查：写回后立刻读一次，确认三样真的清掉了，并核对占用锁**没被碰**
    const chk = gmRead() || {};
    const f = (chk.事件调度 && chk.事件调度.强制注入) || null;
    const s = (chk.事件调度 && chk.事件调度.抽签槽) || null;
    const l = (chk.事件调度 && chk.事件调度.本轮锁定) || null;
    const oc = (chk.事件调度 && chk.事件调度.占用) || null;
    const cdN = Object.keys(chk.事件冷却 || {}).filter(k => Number(chk.事件冷却[k]) > 0).length;
    const clean = !f && !s && !l;
    const ocNow = (oc && Number(oc.剩余) > 0) ? (oc.id + '剩' + oc.剩余) : '无';

    const doc = gmP1Doc();
    if (doc) { const ta = doc.getElementById('gmplug-force'); if (ta) { ta.value = ''; ta.setAttribute('data-orig', ''); } }
    try { globalThis.__gmLastPick = null; } catch (e) {}

    console.log('[GM引擎] 清空' + (clean ? '完成' : '未清干净')
      + '｜写回=' + ok
      + '｜原：注入=' + before.注入 + ' 槽=' + before.槽 + ' 锁=' + before.锁 + ' 占用=' + before.占用
      + '｜现：注入=' + (f ? f.id : '无') + ' 槽=' + (s ? s.id : '无') + ' 锁=' + (l ? l.id : '无')
      + ' 占用=' + ocNow + ' 冷却=' + cdN + ' 项');

    gmUiStatus(clean ? '已清空注入与锁定（占用锁=' + ocNow + '，冷却 ' + cdN + ' 项 未动）'
      : '没清干净：注入=' + (f ? f.id : '无'));
    if (!clean) await gmDlgAlert('[GM引擎] 清空没有生效，请把这条提示截图给我：注入=' + (f ? f.id : '无'));
    gmP1Refresh();
  } catch (e) { console.warn('[GM引擎] 清空失败：', e); }
}

// 暂停所有抽签（对齐 V2.50：自动与手动都停；注入/锁定不受影响）

let gmDiceBusy=false;
function gmDiceReason(id){
  const c=gmAiCtx(),chat=c?.chat;
  if(!chat?.length||id!==chat.length-1||!gmRContext().chat||chat[id]?.is_user||chat[id]?.is_system)return '历史楼';
  if(gmGlobRead()?.gm_engine_off)return '引擎已关';
  if(gmRSession?.failed)return '重开面板';
  if(gmRSession?.busy)return '面板忙';
  if(globalThis.__gmTurnPick||(typeof c.isGenerating==='function'?c.isGenerating():c.isGenerating===true))return '生成中';
  const d=gmRead()?.事件调度||{};
  if(d.暂停)return '已暂停';
  if(d.强制注入?.锁死)return '已锁定';
  if(d.强制注入)return '已安排';
  if(Number(d.占用?.剩余)>0)return '落地中';
  if(d.抽签槽||gmRSession?.hasDiceDraft?.())return '面板有签';
  return '';
}
async function gmP1Blind(id){
  if(gmDiceBusy)return '抽取中';
  const stamp=gmRContext().stamp;
  const guard=()=>stamp===gmRContext().stamp?gmDiceReason(id):'聊天已切换';
  gmDiceBusy=true;
  try{
    const blocked=guard();if(blocked)return blocked;
    await gmRunMigrations();
    const migrated=guard();if(migrated)return migrated;
    return await gmREnqueue(async()=>{
      const before=guard();if(before)return before;
      const slot=await gmP1Roll(true);
      const after=guard();if(after)return after;
      if(!slot?.id||!slot.t)return '无可抽事件';
      const t=gmRead()||{};
      t.事件调度={...t.事件调度,抽签槽:null,强制注入:{...slot,来源:'盲盒抽签',已用:false,
        tailApplied:slot.tailApplied===true||/（基调：|（尺度·/.test(slot.t)}};
      if(!await gmWrite(t))return '保存失败';
      if(stamp===gmRContext().stamp){gmRSession?.fromDice?.();gmBadgeRefresh()}
      return '已安排';
    });
  }finally{gmDiceBusy=false}
}
async function gmP1BlindUndo(id){
  if(gmDiceBusy)return '操作中';
  const stamp=gmRContext().stamp;
  gmDiceBusy=true;
  try{
    return await gmREnqueue(async()=>{
      if(stamp!==gmRContext().stamp)return '聊天已切换';
      const tree=gmRead()||{},sched=tree.事件调度||{},forced=sched.强制注入;
      if(!forced||forced.来源!=='盲盒抽签')return '没有可撤销的盲盒安排';
      if(forced.锁死)return '已锁定';
      tree.事件调度={...sched,强制注入:null};
      if(!await gmWrite(tree))return '保存失败';
      if(stamp===gmRContext().stamp){gmRSession?.fromDice?.();gmBadgeRefresh()}
      console.log('[GM引擎] 已撤销盲盒安排');
      return '已撤销';
    });
  }catch(e){console.warn('[GM引擎] 撤销盲盒失败',e);return '撤销失败'}
  finally{gmDiceBusy=false}
}
async function gmP1TogglePause(forceVal) {
  try {
    gmRSession?.sync?.();
    return await gmREnqueue(async()=>{
      if(gmRSession?.failed||(gmAiCtx()&&!gmRContext().chat))return false;
      const tree=gmRead()||{};
      const next=typeof forceVal==='boolean'?forceVal:tree.事件调度?.暂停!==true;
      tree.事件调度={...tree.事件调度,暂停:next};
      if(!await gmWrite(tree))return false;
      if(gmRSession)gmRSession.fromDice?.(next);
      else gmP1Refresh();
      gmBadgeRefresh();
      return true;
    });
  } catch(e){console.warn('[GM引擎] 暂停开关失败：',e);return false}
}


// 把框里这条存进「灵感池」（= 自定义池，v0.25.0 起是真实事件）
//   以前存进全局变量「灵感库」，抽签时才动态生成 → 事件库里看不到、不能编辑。
async function gmP1ToLib() {
  try {
    const doc = gmP1Doc();
    if (!doc) return;
    const ta = doc.getElementById('gmplug-force');
    const t = ta ? String(ta.value || '').trim() : '';
    if (!t) { gmUiStatus('框里还是空的。先写一条事件，或点「抽签」抽一条，再注入'); return; }
    const db = await gmEventDbEnsure();
    if (!Array.isArray(db['自定义'])) db['自定义'] = [];
    if (db['自定义'].some(e => String(e.t || '').trim() === t)) {
      gmUiStatus('灵感池里已经有完全相同的一条了');
      return;
    }
    db['自定义'].push({ id: gmEvKey(t), cd: 12, t: t });
    await gmEvWriteDb(db);
    gmUiStatus('已存进「灵感池」→ 去「内容」页可以编辑正文 / 加标签 / 改尾部 / 挪到别的池子');
    console.log('[GM引擎] 已存进灵感池：' + gmEvKey(t) + '（自定义池现有 ' + db['自定义'].length + ' 条）');
    try { gmP1Refresh(); } catch (e) {}
  } catch (e) { console.warn('[GM引擎] 存进灵感池失败：', e); }
}

// 重绘第一页（保留框里正在编辑的文字）
/* 屏蔽词：改完就存（失焦/回车触发）。
   原来只有点「注入」或「保存权重」才会顺带落盘，
   用户填完直接关面板 = 白填，而且自动抽签那时读不到。 */
async function gmP1MaskSave(v) {
  try {
    const tree = gmRead() || {};
    const s = String(v == null ? '' : v);
    if (String(tree.屏蔽事件 || '') === s) { return; }
    tree.屏蔽事件 = s;
    await gmWrite(tree);
    console.log('[GM引擎] 屏蔽词已保存：' + (s || '（空）'));
    gmUiStatus(s ? ('屏蔽词已保存：' + s) : '屏蔽词已清空');
  } catch (e) { console.warn('[GM引擎] 保存屏蔽词失败：', e); }
}

function gmP1Refresh() {
  try {
    const doc = gmP1Doc();
    const ta = doc && doc.getElementById('gmplug-force');
    const keep = ta ? String(ta.value || '') : null;
    const dirty = !!(ta && keep !== null && keep !== String(ta.getAttribute('data-orig') || ''));
    gmP1Render(globalThis.__gmUiState || {}, globalThis.__gmUiLastPick || null);
    if (dirty) {
      const ta2 = doc && doc.getElementById('gmplug-force');
      if (ta2) ta2.value = keep;
    }
    /* ★ v0.89.0：面板上的抽签/注入/锁定/暂停/清空都会走这里 → 顺手刷新浮动徽标。 */
    try { if (typeof gmBadgeRefresh === 'function') { gmBadgeRefresh(); } } catch (eB) {}
  } catch (e) { console.warn('[GM引擎] 重绘失败：', e); }
}

gmP1Expose('gmP1Roll', gmP1Roll);
gmP1Expose('gmP1MaskSave', gmP1MaskSave);
gmP1Expose('gmP1Inject', gmP1Inject);
gmP1Expose('gmP1Lock', gmP1Lock);
gmP1Expose('gmP1Clear', gmP1Clear);
gmP1Expose('gmP1TogglePause', gmP1TogglePause);
gmP1Expose('gmP1Blind',gmP1Blind);
gmP1Expose('gmP1BlindUndo',gmP1BlindUndo);
gmP1Expose('gmDiceReason',gmDiceReason);
if(typeof gmTurnDiag!=='undefined') { gmP1Expose('gmDiceStatus',gmTurnDiag.status); gmP1Expose('gmDiceView',gmTurnDiag.view); }
gmP1Expose('gmP1ToggleMy', gmP1ToggleMy);
gmP1Expose('gmP1ClearMy', gmP1ClearMy);
gmP1Expose('gmP1BlockAdd', gmP1BlockAdd);
gmP1Expose('gmP1BlockRemove', gmP1BlockRemove);
gmP1Expose('gmP1SchemeSave', gmP1SchemeSave);
gmP1Expose('gmP1SchemeSaveAsAsk', gmP1SchemeSaveAsAsk);
gmP1Expose('gmP1SchemeSaveAsDo', gmP1SchemeSaveAsDo);
gmP1Expose('gmP1SchemeSaveAsCancel', gmP1SchemeSaveAsCancel);
gmP1Expose('gmP1SchemeLoad', gmP1SchemeLoad);
gmP1Expose('gmP1SchemeLoadSel', gmP1SchemeLoadSel);
gmP1Expose('gmP1SchemeRestore', gmP1SchemeRestore);
gmP1Expose('gmP1SchemeDel', gmP1SchemeDel);
gmP1Expose('gmP1WFactory', gmP1WFactory);
gmP1Expose('gmP1PushSet', gmP1PushSet);
gmP1Expose('gmP1PushToggle', gmP1PushToggle);
gmP1Expose('gmP1SchemeApplyFactory', gmP1SchemeApplyFactory);
gmP1Expose('gmP1FactoryPools', gmP1FactoryPools);
gmP1Expose('gmP1FactoryWeights', gmP1FactoryWeights);
gmP1Expose('gmP1ToggleFold', gmP1ToggleFold);
gmP1Expose('gmP1ToggleOut', gmP1ToggleOut);
gmP1Expose('gmP1OpenMyStory', gmP1OpenMyStory);
gmP1Expose('gmP1ProbInput', gmP1ProbInput);
gmP1Expose('gmP1Recalc', gmP1Recalc);
gmP1Expose('gmP1ToggleIntro', gmP1ToggleIntro);
gmP1Expose('gmP1MarkDirty', gmP1MarkDirty);
gmP1Expose('gmP1AutoSave', gmP1AutoSave);
gmP1Expose('gmP1SaveProb', gmP1SaveProb);
gmP1Expose('gmP1ToLib', gmP1ToLib);
gmP1Expose('gmP1Refresh', gmP1Refresh);
gmP1Expose('gmP1PresetAiSave', gmP1PresetAiSave);
gmP1Expose('gmP1QuickStart', gmP1QuickStart);
gmP1Expose('gmP1GotoSettings', gmP1GotoSettings);
gmP1Expose('gmP1PresetAiClear', gmP1PresetAiClear);
