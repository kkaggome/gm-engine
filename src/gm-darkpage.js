/* ══════════════════════════════════════════════════════════════════════════
   GM 引擎 · 在册暗线页（独立视图）

   打开方式：第 1 页「一键开始」上方的入口 → 整块换成本页（左上角「← 返回跑团」）。
   做法照抄「日历页」（gm-calpage.js / gmUiOpenCalPage），共用同一个 #gmplug-page。

   ★ 为什么要这一页（2026-11-25 用户需求）
   v0.81.0 把 <mise-en-scene> 里的 DL 段删掉后，模型不再"双写"暗线（以前是
   memo 里写一份给人看、<GM变量> 里写一份给引擎），打卡感是双写造成的。
   但删掉之后，玩家在聊天里就看不到暗线了 —— 本页把 <GM变量> 那份机器数据
   直接渲染出来，补上"给人看"的那一份，并且可以直接编辑。

   ★ 编辑为什么必须同步楼层快照
   gm-replay.js 回退（swipe / 重生成 / 切聊天）时会用「每楼快照里的暗线」
   全量覆盖当前状态（gmReplay 的 applyTurn：tree.GM调度.暗线 = turn.暗线）。
   所以只写 gm_data 不改快照 → 玩家一 swipe 改动就被旧快照盖回去，
   表现就是"改了没用"（正是用户以前踩过的那个 bug 的同类）。
   因此每次落库都调 gmDarkSyncSnap()：从后往前找**第一条有快照的 AI 楼层**，
   把它的 暗线 字段一起换掉。

   数据真源：gm_data.GM调度.暗线（数组，上限 GM_DARK_CAP）
   字段：名称 / 真相 / 表象 / 线头 / 状态 / 引爆
   状态四档（离摊牌还有多远）：潜伏 → 留痕 → 裂缝 → 临界
   ══════════════════════════════════════════════════════════════════════════ */

const GM_DARK_STATES = ['潜伏', '留痕', '裂缝', '临界'];

/** 四档状态的说明（编辑卡里作提示，避免用户不知道档位什么意思） */
const GM_DARK_STATE_HINT = {
  '潜伏': '还没露痕迹，可以长期放着',
  '留痕': '已经漏出 1~2 个微弱破绽',
  '裂缝': '正在拉扯，双方都开始觉得不对',
  '临界': '只差最后一句点破，随时可能摊牌',
};

/* 字段兼容：v0.43.0 改过一轮字段名，老聊天里可能还是旧键 */
function gmDarkVal(l, field) {
  const g = (k) => (l && l[k] !== undefined && l[k] !== null && String(l[k]).trim() !== '') ? String(l[k]).trim() : '';
  if (field === '名称') return g('名称') || g('名') || '未命名';
  if (field === '真相') return g('真相') || g('实际');
  if (field === '表象') return g('表象') || g('表面');
  if (field === '线头') return g('线头') || g('破绽') || g('渗漏') || g('线索');
  if (field === '状态') return g('状态') || g('进度');
  if (field === '引爆') return g('引爆') || g('揭示') || g('条件') || g('引爆条件');
  return g(field);
}

/** 状态 → 0..3（认不出就按 潜伏） */
function gmDarkStateIdx(st) {
  const s = String(st || '').trim();
  for (let i = 0; i < GM_DARK_STATES.length; i++) {
    if (s.indexOf(GM_DARK_STATES[i]) >= 0) return i;
  }
  return 0;
}

/** 在册上限：优先用引擎里的 GM_DARK_CAP（同一作用域），拿不到就 3 */
function gmDarkCap() {
  try { if (typeof GM_DARK_CAP === 'number' && GM_DARK_CAP > 0) return GM_DARK_CAP; } catch (e) {}
  return 3;
}

/** 按名称找一条（名称是引擎的唯一标识；列表移动/删除后靠它定位） */
function gmDarkFindByName(list, name) {
  const n = String(name == null ? '' : name);
  const a = Array.isArray(list) ? list : [];
  for (let i = 0; i < a.length; i++) {
    if (gmDarkVal(a[i], '名称') === n) return i;
  }
  return -1;
}

/**
 * 当前这一楼是不是已定稿：
 *   最后一条非空、非 system 消息是用户消息 → true（它前面的 AI 楼已被接受）
 *   最后一条是 AI 回复 → false（这一楼还没被下一条用户消息接受，重生成会从上一楼重算）
 *   读不到 → null
 */
function gmDarkFinalizeState() {
  try {
    if (typeof gmReadChat !== 'function') return null;
    const chat = gmReadChat();
    if (!chat || !chat.length) return null;
    for (let i = chat.length - 1; i >= 0; i--) {
      const m = chat[i];
      if (!m) continue;
      if (typeof gmIsSysMsg === 'function' && gmIsSysMsg(m)) continue;
      const body = (typeof gmMsgBody === 'function')
        ? gmMsgBody(m)
        : ((m.message !== undefined) ? m.message : m.mes);
      if (body !== undefined && String(body).trim() === '') continue;
      if (typeof gmIsUserMsg === 'function' && gmIsUserMsg(m)) return true;
      return false;
    }
  } catch (e) {}
  return null;
}

/** 页面顶部的“未定稿”说明（只是提示，不改任何写入逻辑） */
function gmDarkStateNoteHtml() {
  const fin = gmDarkFinalizeState();
  const state = (fin === true)
    ? '当前这一楼：<b>已定稿</b>（后面已有你的消息）'
    : '当前这一楼：<b>未定稿</b>（最后一条是 AI 回复；重生成/删楼会重算）';
  return '<div class="note" style="color:var(--dim);font-size:11px;line-height:1.75;margin:2px 0 8px">'
    + state + '<br>'
    + '暗线是伏笔蓄水池，建议只在模型明显写错时修改。修改只写当前这一楼；重生成/删楼会跟着这一页消失。'
    + '改完请直接继续发消息定稿。<br>'
    + '切到同一楼别的已有页会看到那一页自己的暗线；切回来还在。'
    + '</div>';
}

/** 失败时给用户看的一句话（区分“没写进聊天”和“快照没同步”） */
function gmDarkErrText(r) {
  const why = r && r.reason;
  if (why === 'snap-write') return '暗线已写入聊天，但楼层快照没同步（翻页/继续可能回退），请重试';
  if (why === 'tree-write') return '写不进聊天变量（gm_data 没保存），请重试或看控制台';
  if (why === 'write-api') return '当前环境没有变量写入接口，无法保存';
  return '写不进去：看控制台';
}

/* ★ v0.83.7：不再用原生 confirm。
   脚本跑在 iframe 里，window.parent.confirm 可能被浏览器当第三方弹窗**直接拦掉**（同步返回 false）
   → 表现为「永远点不动保存」。二次确认统一走 gmTagAskConfirm（内部是异步自绘弹窗）。 */

/** 读当前在册暗线（只读，不改状态） */
function gmDarkList() {
  try {
    const t = (typeof gmRead === 'function') ? (gmRead() || {}) : {};
    const a = (t.GM调度 && Array.isArray(t.GM调度.暗线)) ? t.GM调度.暗线 : [];
    return a.filter((x) => x && typeof x === 'object');
  } catch (e) { return []; }
}

function gmDarkEsc(s) {
  try { if (typeof gmP1Esc === 'function') return gmP1Esc(s); } catch (e) {}
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ───────────────────────── HTML ───────────────────────── */

/** 显示态一张卡 */
function gmDarkCardHtml(l, i, listLen) {
  const si = gmDarkStateIdx(gmDarkVal(l, '状态'));
  const st = GM_DARK_STATES[si];
  const nm = gmDarkVal(l, '名称');
  const truth = gmDarkVal(l, '真相');
  const rows = [
    ['表象', gmDarkVal(l, '表象')],
    ['线头', gmDarkVal(l, '线头')],
    ['引爆', gmDarkVal(l, '引爆')],
  ].map(([k, v]) => '<div class="gm-dark-rw"><span class="k">' + k + '</span><span class="v">' + (v ? gmDarkEsc(v) : '—') + '</span></div>').join('');

  const track = GM_DARK_STATES.map((_, k) => '<i class="' + (k <= si ? 'on' : '') + '"></i>').join('');

  return '<div class="gm-dark" data-st="' + si + '">'
    + '<div class="gm-dark-hd">'
    + '<span class="gm-dark-badge">' + gmDarkEsc(st) + '</span>'
    + '<span class="gm-dark-nm" title="' + gmDarkEsc(nm) + '">' + gmDarkEsc(nm) + '</span>'
    + '<span class="gm-dark-trk" title="离摊牌还有多远">' + track + '</span>'
    + '</div>'
    + '<div class="gm-dark-bd">'
    + rows
    + '<details class="gm-dark-tru"><summary>真相 · 已遮蔽</summary>'
    + '<div class="gm-dark-tv">' + (truth ? gmDarkEsc(truth) : '（还没写）') + '</div></details>'
    + '<div class="mv" style="margin-top:8px;gap:6px">'
    + '<button class="ghost" style="font-size:11px;padding:3px 11px" data-gm-click="gmDarkEdit" data-gm-a0="@num:' + i + '" data-gm-a1="' + gmDarkEsc(nm) + '">编辑</button>'
    + (si < GM_DARK_STATES.length - 1
        ? '<button class="ghost" style="font-size:11px;padding:3px 11px" title="把状态推进一档（' + gmDarkEsc(st) + ' → ' + GM_DARK_STATES[si + 1] + '）" data-gm-click="gmDarkAdvance" data-gm-a0="@num:' + i + '" data-gm-a1="' + gmDarkEsc(nm) + '">推进一档</button>'
        : '')
    + '<button class="evdel" style="margin-left:auto" title="从在册里删掉这条" data-gm-click="gmDarkAskDel" data-gm-a0="@num:' + i + '" data-gm-a1="' + gmDarkEsc(nm) + '">×</button>'
    + '</div>'
    + '</div></div>';
}

/** 编辑态一张卡 */
function gmDarkEditHtml(d, i, isNew) {
  const si = gmDarkStateIdx(d.状态);
  const fld = (k, ph, big) => {
    const v = gmDarkEsc(d[k] || '');
    return big
      ? '<textarea class="txt gm-dark-in" rows="2" placeholder="' + ph + '" data-gm-change="gmDarkField" data-gm-a0="@num:' + i + '" data-gm-a1="' + k + '" data-gm-a2="@value">' + v + '</textarea>'
      : '<input class="txt gm-dark-in" placeholder="' + ph + '" value="' + v + '" data-gm-change="gmDarkField" data-gm-a0="@num:' + i + '" data-gm-a1="' + k + '" data-gm-a2="@value">';
  };
  const seg = GM_DARK_STATES.map((s, k) =>
    '<label class="gm-dark-seg' + (k === si ? ' on' : '') + '" data-st="' + k + '" title="' + gmDarkEsc(GM_DARK_STATE_HINT[s]) + '">'
    + '<input type="radio" name="gmds' + i + '" value="' + s + '"' + (k === si ? ' checked' : '')
    + ' data-gm-change="gmDarkField" data-gm-a0="@num:' + i + '" data-gm-a1="状态" data-gm-a2="@value">'
    + '<span>' + s + '</span></label>').join('');

  return '<div class="gm-dark gm-dark-edit" data-st="' + si + '">'
    + '<div class="gm-dark-hd">'
    + '<span class="gm-dark-badge">' + (isNew ? '新增' : '编辑中') + '</span>'
    + '<span class="gm-dark-nm">' + (isNew ? '新的一条暗线' : gmDarkEsc(d.名称 || '未命名')) + '</span>'
    + '</div>'
    + '<div class="gm-dark-bd">'
    + '<div class="gm-dark-lb">名称<span>≤6 字，作为唯一标识（改名等于新建）</span></div>' + fld('名称', '例如：旧照片的另一半')
    + '<div class="gm-dark-lb">状态<span>' + gmDarkEsc(GM_DARK_STATE_HINT[GM_DARK_STATES[si]] || '') + '</span></div>'
    + '<div class="gm-dark-segs">' + seg + '</div>'
    + '<div class="gm-dark-lb">表象<span>不知情方现在以为是什么</span></div>' + fld('表象', '他认定那件事早就过去了')
    + '<div class="gm-dark-lb">线头<span>已经漏出去的痕迹（没有就写「无」）</span></div>' + fld('线头', '抽屉被翻过、袖口沾了显影液')
    + '<div class="gm-dark-lb">引爆<span>GM 能主动促成的客观节点（不依赖 PC 主动配合）</span></div>' + fld('引爆', '有人当面提起那次旅行')
    + '<div class="gm-dark-lb">真相<span>客观事实 —— 面板上默认遮住，看的人点开才露</span></div>' + fld('真相', '照片一直收在[char]手里…', true)
    + '<div class="note" style="color:var(--warn);font-size:10.5px;line-height:1.65;margin-top:9px">'
    + '只保留在当前这一楼；保存后请继续发消息定稿。重生成/删楼会丢失这次修改。'
    + '</div>'
    + '<div class="mv" style="margin-top:9px;gap:6px">'
    + '<button class="draw" style="flex:1;font-size:11.5px;padding:4px 0" data-gm-click="gmDarkSave" data-gm-a0="@num:' + i + '">保存</button>'
    + '<button class="ghost" style="flex:1;font-size:11.5px;padding:4px 0" data-gm-click="gmDarkCancel">取消</button>'
    + '</div>'
    + '</div></div>';
}

/** 删除二次确认条 */
function gmDarkDelAskHtml(i, name) {
  return '<div class="gm-dark gm-dark-ask" data-st="3">'
    + '<div class="gm-dark-hd"><span class="gm-dark-badge">删掉？</span>'
    + '<span class="gm-dark-nm">' + gmDarkEsc(name) + '</span></div>'
    + '<div class="gm-dark-bd"><div class="note" style="color:var(--dim);font-size:11px;line-height:1.65;margin-bottom:7px">'
    + '删掉后这条暗线不再出现在调度台里，模型也不会再演它。<b>这一步不能撤销。</b></div>'
    + '<div class="mv" style="gap:6px">'
    + '<button class="evdel" style="flex:1;padding:4px 0" data-gm-click="gmDarkDoDel" data-gm-a0="@num:' + i + '">确认删掉</button>'
    + '<button class="ghost" style="flex:1;padding:4px 0" data-gm-click="gmDarkCancel">算了</button>'
    + '</div></div></div>';
}

/** 底部帮助（讲清暗线是什么、和 NEXT 的分界、上限 3 条的现实） */
function gmDarkHelpHtml() {
  return '<div class="card"><div class="ct">暗线是什么<span class="note">点标题展开</span></div>'
    + '<details><summary style="cursor:pointer;color:var(--dim);font-size:11.5px;padding:3px 0">为什么会有暗线 / 和「下一步」的区别 / 上限</summary>'
    + '<div class="note" style="color:var(--dim);font-size:11.5px;line-height:1.8;margin-top:6px">'
    + '<b>暗线</b>＝已经定下、还没摊到明面上、<b>迟早要摊牌</b>的长线戏剧冲突（「暗中的主线」）。<br>'
    + '它<b>不是</b>「接下来要发生什么」—— 那是调度台里的「下一步」（NEXT，短期）。<br>'
    + '分界：一条记录如果下一轮就会被人看到，那属于 NEXT；只有「已经发生/已经定下、但某些人还不知道」才登记成暗线。<br><br>'
    + '<b>真相</b>＝客观事实；<b>表象</b>＝不知情方以为的是什么；<b>线头</b>＝已经漏出去的痕迹；<br>'
    + '<b>引爆</b>＝GM 能主动促成的客观节点（必须不依赖 PC 主动配合，否则它永远爆不了）。<br><br>'
    + '在册上限 <b>' + gmDarkCap() + ' 条</b>：满了之后模型不会再加新的，只会更新或删除现有的。<br>'
    + '想让新线进来，先在下面删掉一条最不要紧的。'
    + '</div></details></div>';
}

/* ───────────────────────── 页面渲染 ───────────────────────── */

function gmDarkRenderPage() {
  try {
    const r = gmUiEnsurePanel();
    if (!r) return;
    const d = r.doc;
    const page = d.getElementById('gmplug-page');
    if (!page) return;

    const list = gmDarkList();
    const cap = gmDarkCap();
    const edit = (typeof globalThis.__gmDarkEdit === 'number') ? globalThis.__gmDarkEdit : -1;
    const askDel = (typeof globalThis.__gmDarkAskDel === 'number') ? globalThis.__gmDarkAskDel : -1;
    const draft = globalThis.__gmDarkDraft || null;

    /* 「← 返回跑团」由本页自己画：本页每次操作都会整页重绘，
       拼在外面的话点一下按钮就消失了（日历页踩过这个坑）。 */
    const back = (globalThis.__gmDarkBack === true)
      ? '<div class="mv" style="margin-bottom:7px"><button class="ghost" data-gm-click="gmUiShowTab" data-gm-a0="@num:1">← 返回跑团</button></div>'
      : '';

    let body = '';
    for (let i = 0; i < list.length; i++) {
      if (askDel === i) { body += gmDarkDelAskHtml(i, gmDarkVal(list[i], '名称')); continue; }
      if (edit === i && draft) { body += gmDarkEditHtml(draft, i, false); continue; }
      body += gmDarkCardHtml(list[i], i);
    }
    /* 新增：edit 指向 list.length（编辑态但还没有对应数据） */
    if (edit === list.length && draft) { body += gmDarkEditHtml(draft, list.length, true); }

    if (!list.length && edit !== 0) {
      body = '<div class="note" style="color:var(--dim);line-height:1.8;margin:2px 0 4px">'
        + '当前<b>没有在册暗线</b>。<br>'
        + '它通常由模型在剧情里自然浮现时自己登记；你也可以在下面手动记一条。</div>';
    }

    const fin = gmDarkFinalizeState();
    const cnt = list.length + ' / ' + cap + ' 条' + (fin === false ? ' · 未定稿' : '');
    const crit = list.filter((x) => gmDarkStateIdx(gmDarkVal(x, '状态')) === GM_DARK_STATES.length - 1).length;

    page.innerHTML = back
      + ((typeof gmDarkOn === 'function' && !gmDarkOn())
        ? ('<div class="card" style="border-color:var(--warn)"><div class="note" style="color:var(--warn);font-size:11.5px;line-height:1.7">'
          + '<b>暗线模块已关闭</b>：不会注入调度台、不点名临界、不要求开线，模型写回的暗线增量也会被忽略。'
          + '这里的 ' + list.length + ' 条<b>冻结保留</b>；在跑团页点「暗线：关」可随时重新开启。'
          + '（关闭期间手动编辑仍会保存，只是不生效。）</div></div>')
        : '')
      + '<div class="card"><div class="ct">在册暗线<span class="note">' + cnt + (crit ? ' · ' + crit + ' 条临界' : '') + '</span></div>'
      + '<div class="note" style="color:var(--dim);font-size:11px;line-height:1.7;margin:4px 0 9px">'
      + '这一份<b>就是模型写进引擎的暗线数据</b>。改聊天正文里的字没用（引擎读的是变量），要改就在这里改。<br>'
      + '真相默认遮住，点那条虚线才露出来。</div>'
      + gmDarkStateNoteHtml()
      + body
      + ((list.length + (edit === list.length ? 0 : 1) <= cap)
          ? '<div class="mv" style="margin-top:9px"><button class="ghost" style="flex:1" data-gm-click="gmDarkAdd">＋ 记一条新的暗线</button></div>'
          : '<div class="note" style="color:var(--dim);font-size:11px;margin-top:8px">已满 ' + cap + ' 条 —— 想加新的，先删一条最不要紧的。</div>')
      + '</div>'
      + gmDarkHelpHtml();
  } catch (e) { console.warn('[GM引擎] 暗线页渲染失败：', e); }
}

/* ───────────────────────── 操作 ───────────────────────── */

/** 进入编辑态：把当前值抄进草稿（不落库，点保存才写） */
function gmDarkEdit(i, name) {
  try {
    const list = gmDarkList();
    let idx = Number(i);
    /* 卡片上的按钮带名称：列表在编辑期间移动/删除过时，按名称重新定位，
       不要拿旧下标去改别人。 */
    if (name) {
      const at = gmDarkFindByName(list, name);
      if (at < 0) { gmUiStatus('这条暗线已不在册：刷新面板再试'); return; }
      idx = at;
    }
    if (!isFinite(idx) || idx < 0) idx = 0;
    const src = list[idx];
    if (!src) { gmUiStatus('这条暗线不见了：刷新面板再试'); return; }
    const d = {
      名称: gmDarkVal(src, '名称'),
      状态: GM_DARK_STATES[gmDarkStateIdx(gmDarkVal(src, '状态'))],
      表象: gmDarkVal(src, '表象'),
      线头: gmDarkVal(src, '线头'),
      引爆: gmDarkVal(src, '引爆'),
      真相: gmDarkVal(src, '真相'),
    };
    globalThis.__gmDarkDraft = d;
    globalThis.__gmDarkEdit = idx;
    globalThis.__gmDarkEditName = gmDarkVal(src, '名称');
    globalThis.__gmDarkAskDel = -1;
    globalThis.__gmDarkAskDelName = '';
    gmDarkRenderPage();
  } catch (e) { console.warn('[GM引擎] 暗线编辑失败：', e); }
}

/** 新增：编辑态挂到 list.length */
function gmDarkAdd() {
  try {
    const list = gmDarkList();
    if (list.length >= gmDarkCap()) { gmUiStatus('在册已满 ' + gmDarkCap() + ' 条，先删一条'); return; }
    globalThis.__gmDarkDraft = { 名称: '', 状态: '潜伏', 表象: '', 线头: '', 引爆: '', 真相: '' };
    globalThis.__gmDarkEdit = list.length;
    globalThis.__gmDarkEditName = '';
    globalThis.__gmDarkAskDel = -1;
    globalThis.__gmDarkAskDelName = '';
    gmDarkRenderPage();
  } catch (e) { console.warn('[GM引擎] 暗线新增失败：', e); }
}

function gmDarkCancel() {
  globalThis.__gmDarkEdit = -1;
  globalThis.__gmDarkDraft = null;
  globalThis.__gmDarkEditName = '';
  globalThis.__gmDarkAskDel = -1;
  globalThis.__gmDarkAskDelName = '';
  gmDarkRenderPage();
}

/* ★ 字段改动只写内存草稿，不重绘 —— 重绘会让输入框失焦，打一个字跳一次。
   落库统一在「保存」时做。 */
function gmDarkField(i, field, value) {
  try {
    const d = globalThis.__gmDarkDraft;
    if (!d) return;
    /* ★ v0.84.4：没拿到值（undefined）时**什么都不做**，绝不当成"清空"。
       事故：v0.82.0 的字段控件漏写 `data-gm-a2="@value"` → 委派只传了 i 和字段名，
       `value` 是 undefined → 下面那句旧写法 `(value == null) ? '' : …` 把字段清成空串。
       表现：改了哪个字段，哪个字段保存后变空；改名称后点保存被「名称不能空」挡住。
       注意 `''` 仍然要照常写入 —— 用户手动删光内容是合法操作。 */
    if (value === undefined) { return; }
    d[field] = (value === null) ? '' : String(value);
    /* 状态档位变了 → 卡片左边条要变色，但重绘会打断输入。
       所以这里只原地改 data-st（颜色立刻变），不重建 DOM。 */
    if (field === '状态') {
      const page = (function () {
        try { const r = gmUiEnsurePanel(); return r && r.doc ? r.doc.getElementById('gmplug-page') : null; } catch (e) { return null; }
      })();
      if (page) {
        const ed = page.querySelector('.gm-dark-edit');
        if (ed) ed.setAttribute('data-st', String(gmDarkStateIdx(d.状态)));
        const segs = page.querySelectorAll('.gm-dark-seg');
        for (let k = 0; k < segs.length; k++) {
          segs[k].className = 'gm-dark-seg' + (String(k) === String(gmDarkStateIdx(d.状态)) ? ' on' : '');
        }
      }
    }
  } catch (e) { console.warn('[GM引擎] 暗线字段暂存失败：', e); }
}

/** 推进一档（显示态快捷按钮，直接落库） */
async function gmDarkAdvance(i, name) {
  try {
    const list = gmDarkList();
    let idx = Number(i);
    if (name) {
      const at = gmDarkFindByName(list, name);
      if (at < 0) { gmUiStatus('这条暗线已不在册：刷新面板再试'); return; }
      idx = at;
    }
    if (!isFinite(idx) || idx < 0) idx = 0;
    const it = list[idx];
    if (!it) { gmUiStatus('这条暗线不见了：刷新面板再试'); return; }
    const si = gmDarkStateIdx(gmDarkVal(it, '状态'));
    if (si >= GM_DARK_STATES.length - 1) { gmUiStatus('已经是「临界」了'); return; }
    const next = GM_DARK_STATES[si + 1];
    const d = {
      名称: gmDarkVal(it, '名称'), 状态: next,
      表象: gmDarkVal(it, '表象'), 线头: gmDarkVal(it, '线头'),
      引爆: gmDarkVal(it, '引爆'), 真相: gmDarkVal(it, '真相'),
    };
    list[idx] = d;
    const r = await gmDarkCommit(list);
    gmUiStatus(r.ok ? ('已推进到「' + next + '」') : gmDarkErrText(r));
    gmDarkRenderPage();
  } catch (e) { console.warn('[GM引擎] 暗线推进失败：', e); }
}

function gmDarkAskDel(i, name) {
  try {
    const list = gmDarkList();
    let idx = Number(i);
    if (name) {
      const at = gmDarkFindByName(list, name);
      if (at < 0) { gmUiStatus('这条暗线已不在册：刷新面板再试'); return; }
      idx = at;
    }
    if (!isFinite(idx) || idx < 0) idx = 0;
    globalThis.__gmDarkAskDel = idx;
    globalThis.__gmDarkAskDelName = name || (list[idx] ? gmDarkVal(list[idx], '名称') : '');
    globalThis.__gmDarkEdit = -1;
    globalThis.__gmDarkDraft = null;
    globalThis.__gmDarkEditName = '';
    gmDarkRenderPage();
  } catch (e) { console.warn('[GM引擎] 暗线删除确认失败：', e); }
}

async function gmDarkDoDel(i) {
  try {
    const list = gmDarkList();
    const want = String(globalThis.__gmDarkAskDelName || '');
    let idx = Number(i);
    if (want) {
      const at = gmDarkFindByName(list, want);
      if (at < 0) {
        globalThis.__gmDarkAskDel = -1;
        globalThis.__gmDarkAskDelName = '';
        gmUiStatus('这条暗线已不在册：刷新面板再试');
        gmDarkRenderPage();
        return;
      }
      idx = at;
    }
    if (idx < 0 || idx >= list.length) { gmDarkCancel(); return; }
    const nm = gmDarkVal(list[idx], '名称');
    list.splice(idx, 1);
    const r = await gmDarkCommit(list);
    globalThis.__gmDarkAskDel = -1;
    globalThis.__gmDarkAskDelName = '';
    gmUiStatus(r.ok ? ('已删掉「' + nm + '」') : gmDarkErrText(r));
    gmDarkRenderPage();
  } catch (e) { console.warn('[GM引擎] 暗线删除失败：', e); }
}

async function gmDarkSave(i) {
  try {
    const d = globalThis.__gmDarkDraft;
    if (!d) { gmDarkCancel(); return; }
    const nm = String(d.名称 || '').trim();
    if (!nm) { gmUiStatus('名称不能空'); return; }
    const list = gmDarkList();
    let idx = Number(i);
    if (!isFinite(idx) || idx < 0) idx = list.length;
    const orig = String(globalThis.__gmDarkEditName || '');
    let asNew = false;

    /* ★ 按名称重新定位，不拿旧下标硬写：
       编辑期间模型可能删掉/改名了这条，或者删了前面的线导致下标整体移动。 */
    if (orig) {
      const at = gmDarkFindByName(list, orig);
      if (at >= 0) {
        idx = at;
      } else {
        const add = (typeof gmTagAskConfirm === 'function')
          ? await gmTagAskConfirm('这条暗线已被模型删掉或改名。\n要把当前内容作为新的一条加入吗？')
          : false;
        if (!add) {
          /* 不覆盖任何现有行；把草稿保留成“新增”态，用户可改个名字再存。 */
          globalThis.__gmDarkEdit = list.length;
          gmUiStatus('已停止保存：这条暗线已不在册（草稿还在，可改个名字再存）');
          gmDarkRenderPage();
          return;
        }
        idx = list.length;
        asNew = true;
      }
    } else if (idx < list.length) {
      /* 兼容直接调用（没有记录原名）：按当前下标当作已有，记下它的名字。 */
      globalThis.__gmDarkEditName = gmDarkVal(list[idx], '名称');
    } else {
      asNew = true;
    }

    /* ★ 新增（含“原线被删后确认作为新线加入”）不能超过在册上限。
       否则 gmDarkCommit 末尾的 slice 会把新加的这条静默截掉。 */
    if (asNew && list.length >= gmDarkCap()) {
      globalThis.__gmDarkEdit = list.length;
      gmUiStatus('在册已满 ' + gmDarkCap() + ' 条，先删一条再保存');
      gmDarkRenderPage();
      return;
    }

    /* 改名撞车检查：名称是唯一标识，重名会让引擎的增量更新认错对象 */
    for (let k = 0; k < list.length; k++) {
      if (!asNew && k === idx) continue;
      if (gmDarkVal(list[k], '名称') === nm) { gmUiStatus('已有同名暗线（名称是唯一标识）'); return; }
    }

    const row = {
      名称: nm,
      状态: GM_DARK_STATES[gmDarkStateIdx(d.状态)],
      表象: String(d.表象 || '').trim(),
      线头: String(d.线头 || '').trim(),
      引爆: String(d.引爆 || '').trim(),
      真相: String(d.真相 || '').trim(),
    };
    if (asNew || idx >= list.length) { list.push(row); }
    else { list[idx] = row; }

    const r = await gmDarkCommit(list);
    if (!r.ok) {
      /* 失败时保留编辑态和草稿，让用户能直接重试，不用重打。 */
      globalThis.__gmDarkEdit = Math.min(idx, list.length);
      gmUiStatus(gmDarkErrText(r) + '（内容还在，可重试）');
      gmDarkRenderPage();
      return;
    }

    globalThis.__gmDarkEdit = -1;
    globalThis.__gmDarkDraft = null;
    globalThis.__gmDarkEditName = '';
    globalThis.__gmDarkAskDelName = '';
    gmUiStatus('已保存「' + nm + '」' + (r.synced ? '' : '（当前没有楼层快照可同步，属正常）'));
    gmDarkRenderPage();
  } catch (e) { console.warn('[GM引擎] 暗线保存失败：', e); }
}

/* ───────────────────────── 落库 + 快照同步 ───────────────────────── */

/** 写 gm_data.GM调度.暗线，并把当前楼层快照一起换掉（否则回退就丢） */
async function gmDarkCommit(list) {
  try {
    const tree = (typeof gmRead === 'function') ? (gmRead() || {}) : {};
    tree.事件调度 = tree.事件调度 || {};
    tree.GM调度 = tree.GM调度 || {};
    const clean = (list || []).filter((x) => x && typeof x === 'object').slice(0, gmDarkCap());
    tree.GM调度.暗线 = clean;
    if (typeof gmWrite !== 'function') {
      console.warn('[GM引擎][暗线] gmWrite 不可用，无法保存');
      return { ok: false, synced: false, reason: 'write-api' };
    }
    const wrote = await gmWrite(tree);
    if (wrote === false) {
      console.warn('[GM引擎][暗线] gm_data 写入失败（gmWrite 返回 false）');
      return { ok: false, synced: false, reason: 'tree-write' };
    }
    const snap = await gmDarkSyncSnap(clean);
    const synced = !!(snap && snap.synced === true);
    if (snap && snap.ok === false) {
      console.warn('[GM引擎][暗线] 楼层快照写入失败：' + (snap.reason || 'unknown'));
      return { ok: false, synced: false, reason: 'snap-write' };
    }
    console.log('[GM引擎][暗线] 面板写入 ' + clean.length + ' 条｜快照'
      + (synced ? '已同步' : '未同步（' + ((snap && snap.reason) || '这一楼还没有快照') + '）'));
    return { ok: true, synced: synced, reason: (snap && snap.reason) || '' };
  } catch (e) {
    console.warn('[GM引擎] 暗线写库失败：', e);
    return { ok: false, synced: false, reason: 'exception' };
  }
}

/**
 * 从后往前找第一条有快照的 AI 楼层，把它的 暗线 字段换成新列表。
 * 返回 { ok, synced, reason }：
 *   ok=false  = 真的写失败（不能报“已保存”）
 *   ok=true, synced=false = 没有可同步的楼层（新聊天/第一楼），属于正常
 */
async function gmDarkSyncSnap(list) {
  try {
    if (typeof gmReadChat !== 'function') return { ok: true, synced: false, reason: 'no-read-chat' };
    if (typeof gmMsgTurn !== 'function') return { ok: true, synced: false, reason: 'no-msg-turn' };
    if (typeof gmWriteTurn !== 'function') return { ok: true, synced: false, reason: 'no-write-turn' };
    const chat = gmReadChat() || [];
    for (let i = chat.length - 1; i >= 0; i--) {
      const m = chat[i];
      if (!m) continue;
      if (typeof gmIsUserMsg === 'function' && gmIsUserMsg(m)) continue;
      if (typeof gmIsSysMsg === 'function' && gmIsSysMsg(m)) continue;
      const t = gmMsgTurn(m);
      if (!t) continue;
      t.暗线 = (typeof gmClone === 'function') ? gmClone(list) : JSON.parse(JSON.stringify(list));
      const wrote = await gmWriteTurn(m.message_id, t);
      if (wrote === false) {
        console.warn('[GM引擎][暗线] 楼层快照写入失败（gmWriteTurn 返回 false，消息 ' + m.message_id + '）');
        return { ok: false, synced: false, reason: 'snap-write' };
      }
      return { ok: true, synced: true, reason: 'ok' };
    }
  } catch (e) { console.warn('[GM引擎][暗线] 同步楼层快照失败：', e); return { ok: false, synced: false, reason: 'snap-exception' }; }
  return { ok: true, synced: false, reason: 'no-target' };
}

/* ───────────────────────── 暴露给内联事件（父窗口） ───────────────────────── */
try {
  if (typeof gmEvExpose === 'function') {
    gmEvExpose('gmDarkRenderPage', gmDarkRenderPage);
    gmEvExpose('gmDarkEdit', gmDarkEdit);
    gmEvExpose('gmDarkAdd', gmDarkAdd);
    gmEvExpose('gmDarkCancel', gmDarkCancel);
    gmEvExpose('gmDarkField', gmDarkField);
    gmEvExpose('gmDarkAdvance', gmDarkAdvance);
    gmEvExpose('gmDarkAskDel', gmDarkAskDel);
    gmEvExpose('gmDarkDoDel', gmDarkDoDel);
    gmEvExpose('gmDarkSave', gmDarkSave);
  }
} catch (e) {}

/* 供测试用：把内部函数表挂到 globalThis（不依赖面板） */
try {
  if (typeof globalThis !== 'undefined') {
    globalThis.__gmDarkApi = {
      GM_DARK_STATES: GM_DARK_STATES,
      gmDarkStateIdx: gmDarkStateIdx,
      gmDarkVal: gmDarkVal,
      gmDarkCardHtml: gmDarkCardHtml,
      gmDarkEditHtml: gmDarkEditHtml,
      gmDarkHelpHtml: gmDarkHelpHtml,
      gmDarkCap: gmDarkCap,
      gmDarkFinalizeState: gmDarkFinalizeState,
      gmDarkStateNoteHtml: gmDarkStateNoteHtml,
      gmDarkErrText: gmDarkErrText,
      gmDarkFindByName: gmDarkFindByName,
    };
  }
} catch (e) {}
