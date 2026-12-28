// GM 调度引擎 · 历史重放（回退内核）
// ─────────────────────────────────────────────────────────────
// 目标：让「重新生成 / 翻页 / 删楼」能把状态退回上一楼。
//
// 存储：每轮的快照写进【这一楼的楼层变量】variables[当前页].gm_turn
//   · 酒馆助手的 message 级变量是「每楼、每一页 swipe 各一份」
//   · 酒馆重建消息��只会重建 swipe_info，**不会碰 variables** → 不需要 V2.50 那套
//     「写完回读 + 看门狗重试」的补丁（那条路是它用 swipe_info 才被逼出来的）
//
// 语义（照 V2.50）：
//   · 抽到 ≠ 落地：抽到当轮只记进快照、不上冷却不上锁；下一轮重放时才登记
//     → 所以当轮重新生成/翻页可以自由换事件
//   · 状态 = 重放整段聊天的结果（不是增量累加）→ 删楼/翻页天然回退
// ─────────────────────────────────────────────────────────────

const GM_TURN_KEY = 'gm_turn';

// 重放起点：只放"轮次派生"的空壳（聊天级设置如权重/暂停/概率/生日不参与重放）
// ★ v0.72.0：顺延机制移除后，起点里不再有 顺延 / 顺延原文 两个字段。
function gmTurnDefault() {
  return {
    事件冷却: {},
    事件调度: { 占用: null, 本轮锁定: null, 轮序: 0, 余韵至: 0 },
    GM调度: { 暗线: [] },
    世界: {},
  };
}

function gmClone(x) {
  try { return JSON.parse(JSON.stringify(x === undefined ? null : x)); } catch (e) { return null; }
}

/** 读整份聊天（含所有 swipe 页） */
function gmReadChat() {
  try {
    if (typeof getChatMessages === 'function') {
      const a = getChatMessages('0-{{lastMessageId}}', { include_swipes: true });
      if (a && a.length) return a;
    }
  } catch (e) {}
  try { if (typeof getChatMessages === 'function') return getChatMessages() || null; } catch (e) {}
  return null;
}

/** 取一条消息"当前显示那一页"的正文（三种形状都试） */
function gmMsgBody(m) {
  try {
    if (!m) return undefined;
    if (m.message !== undefined) return m.message;
    if (m.mes !== undefined) return m.mes;
    if (Array.isArray(m.swipes) && m.swipes.length) {
      return m.swipes[typeof m.swipe_id === 'number' ? m.swipe_id : 0];
    }
  } catch (e) {}
  return undefined;
}

function gmIsUserMsg(m) {
  try {
    if (!m) return false;
    if (m.is_user === true || m.role === 'user') return true;
    return false;
  } catch (e) { return false; }
}
function gmIsSysMsg(m) {
  try { return !!(m && (m.is_system === true || m.role === 'system')); } catch (e) { return false; }
}

// 1.1.8 三处统一验签。开始时间以页内记录为准；结束时间可被宿主刷新，不单独否决。
function gmTurnVerdict(t, msg, id, page, strict = true) {
  const own=t?.归属;
  if (!own) return {ok:true}; // 兼容旧格式，不据此授权覆盖
  if (own.页!==page) return {ok:false,why:'页码不同'};
  if (!own.批次) return {ok:false,why:'缺少批次'};
  // 楼号只是查找原件的提示。删楼后楼号改变不能否决已经随消息移动的真签。
  if (Number.isInteger(own.楼) && own.楼<id && typeof gmAiCtx==='function') {
    const source=gmAiCtx()?.chat?.[own.楼]?.variables?.[own.页]?.gm_turn;
    if (source?.归属?.批次===own.批次) return {ok:false,why:'其他楼副本'};
  }
  if (!strict) return {ok:true}; // 续写收件时仍需读取原签
  const r=typeof gmPendingFloor!=='undefined' && gmPendingFloor;
  const expected=r && r.id===id && gmReceiptBound(r) && r.pages.get(page);
  if (expected && expected.归属.批次!==own.批次) return {ok:false,why:'批次不同'};
  const info=msg.swipes_info?.[page] ?? msg.swipe_info?.[page];
  // 翻页过渡时楼层顶层时间可能仍属于上一页，优先看宿主按页保存的开始时间。
  const raw=info?.gen_started==null && typeof gmAiCtx==='function' ? gmAiCtx()?.chat?.[id] : null;
  const start=info?.gen_started ?? (raw?.swipes?.[page] && raw.swipes[page]===raw.mes ? raw.gen_started : null);
  if (Number.isFinite(own.开始) && start!=null && new Date(start).getTime()!==own.开始)
    return {ok:false,why:'开始时间不同'};
  const end=msg.gen_finished ?? info?.gen_finished;
  const changed=Number.isFinite(own.结束) && end!=null && new Date(end).getTime()!==own.结束;
  if (changed && !expected && (!Number.isFinite(own.开始) || start==null)) return {ok:false,why:'生成证据不足'};
  return {ok:true,why:changed?'结束时间不同·已认可':undefined};
}

/** 读这一楼当前页的快照 */
function gmMsgTurn(msg, strict = false) {
  try {
    if (!msg) return null;
    const id = msg.message_id;
    if (typeof id !== 'number') return null;
    if (typeof getVariables !== 'function') { if (strict) throw Error('楼层变量接口未就绪'); return null; }
    const v = getVariables({ type: 'message', message_id: id }) || {};
    const t = v[GM_TURN_KEY];
    if (t?.归属 && msg.swipe_id!=null && !gmTurnVerdict(t,msg,id,Number(msg.swipe_id),strict).ok) return null;
    return (t && typeof t === 'object') ? t : null;
  } catch (e) { if (strict) throw e; return null; }
}

/** 把本轮快照写进这一楼（写的是"当前显示的那一页"的变量槽） */
async function gmWriteTurn(messageId, turn, valid, missingOnly) {
  try {
    if (typeof updateVariablesWith !== 'function') return false;
    await updateVariablesWith((v) => {
      v = v || {};
      if (valid && !valid()) return v;
      if (typeof missingOnly==='function' ? !missingOnly(v[GM_TURN_KEY]) : missingOnly && v[GM_TURN_KEY]!=null) return v;
      v[GM_TURN_KEY] = turn;
      return v;
    }, { type: 'message', message_id: messageId });
    // ★ v0.50.0：同时给聊天打一个标记。
    //   原因：swipe 时 ST 会先新建空页，此时【读不到】任何一页的快照（msg.variables 在真实环境里拿不到），
    //   于是"回到第 0 轮"会被误判成"老聊天"，保护分支又把暗线留下了。标记不依赖消息对象。
    try {
      const live = gmRead() || {};
      if ((!valid || valid()) && !live.__snap) { live.__snap = 1; await gmWrite(live, valid); }
    } catch (e0) {}
    return true;
  } catch (e) { console.warn('[GM引擎] 写楼层快照失败：', e); return false; }
}

/** 把一个快照应用到 tree（顺序照 V2.50：轮首冷却-1 → 暗线/世界 → 上一轮事件登记 → 占用-1 → 本轮锁定） */
function gmApplyTurn(tree, turn, prevTurn, opt) {
  if (!tree) tree = gmTurnDefault();
  if (!turn) return tree;
  tree.事件调度 = tree.事件调度 || {};
  tree.GM调度 = tree.GM调度 || {};

  /* ★ v0.70.7（用户方案）：**余韵接力** —— 余韵不在事件落地时就开始倒数，
     而是等「落地窗口（占用锁）结束那一刻」才开始，效果等价于「占用轮数 + N」。
     为什么必须这样：旧实现两者重叠——涩涩落地窗口 3 轮本身就在停抽，
     余韵的 2 轮在这期间被一起消耗掉，等真正需要它时已经是 0（实测日志可见）。
     实现用「轮序 + 截止轮」，没有 off-by-one 的加减魔法，也能跟着重放自动纠正。 */
  const _ord = (Number(tree.事件调度.轮序) || 0) + 1;
  tree.事件调度.轮序 = _ord;

  // ⓪ 轮首：既有冷却各扣 1
  // 仅重放私有树可原地扣减，保留归零键及独立调用的复制行为。
  const cd0 = opt?.replay ? tree.事件冷却 : Object.assign({}, tree.事件冷却 || {});
  for (const k of Object.keys(cd0)) {
    const v = Number(cd0[k]);
    cd0[k] = (!isNaN(v) && v > 1) ? v - 1 : 0;
  }
  tree.事件冷却 = cd0;

  // ①b 本轮真实产生的 暗线 / 世界（绝对值覆盖，不是增量）
  if (turn.暗线 !== undefined && turn.暗线 !== null) tree.GM调度.暗线 = gmClone(turn.暗线) || [];
  if (turn.世界 !== undefined && turn.世界 !== null) tree.世界 = Object.assign({}, tree.世界 || {}, gmClone(turn.世界) || {});

  // ② 上一轮抽中的事件：在【本轮】才确认登记冷却与占用（抽到 ≠ 落地）
  const pe = (prevTurn && prevTurn.事件) ? prevTurn.事件 : null;
  if (pe && pe.id) {
    /* ★ v0.84.3：同一条事件的「重演楼层」不再重复登记（用户 2026-12-01 日志实测）。
       病：注入/锁定来的事件因为「重写这一楼时保留注入」，会连续几楼都记着同一个事件
       且 __fromForce=true；而 2026-11-21 为了让「注入的锁一定挂上」跳过了防重复判断 →
       每一楼都重新挂锁、重新登记冷却 → 锁永远停在 land-1（日志里「剩2」卡死）、冷却也不往下走。
       判据：这条事件「更早的某一楼」已经落地过（firstSeen 不是本次 prevTurn）→ 只让 ⓪b 递减。
       ★ 不推翻 2026-11-21 的修复：首次落地仍然无条件登记（不看冷却），注入的锁照样挂得上。 */
    const _fs = (opt && opt.firstSeen) ? opt.firstSeen[pe.id] : undefined;
    const _isReplay = (_fs !== undefined && opt && opt.prevMid !== undefined
      && Number(_fs) !== Number(opt.prevMid));
    const pcd = tree.事件冷却 || {};
    /* ★ 一次性事件的语义（用户 2026-11-23 拍板，**不要再改成「落地才封印」**）：
       抽到即消耗。调度台要求模型在落地轮写【触发一次性事件】——那是给**玩家**看的信号：
       玩家若觉得当前剧情不适合落地这种重要事件，可以直接重新生成（swipe 掉这一楼）；
       那一页的快照被换掉 → 冷却不登记 → 这条事件会回到池子里。
       引擎**有意不读**这个标记：读了会把「模型漏写」变成永久重复抽到。 */
    const onceCd = gmIsOnce(pe) ? 9999 : 0;
    let touched = false;
    // ★ 2026-11-21：注入 / 锁定本来就是「无视冷却」的（面板能注入一条正在冷却的事件）。
    //   而原来用「冷却 > 0 = 已登记过」防重复 → 这条被注入的事件永远 touched=false：
    //   占用锁不挂（land=3 只占 1 轮，第 2 轮就被新事件盖掉）、冷却也不重新登记。
    const peForced = (pe.__fromForce === true);
    if (!_isReplay) {
      if (onceCd) { pcd[pe.id] = onceCd; touched = true; }
      else if (peForced) { pcd[pe.id] = pe.cd || 12; touched = true; }
      else if (!(Number(pcd[pe.id]) > 0)) { pcd[pe.id] = pe.cd || 12; touched = true; }
      tree.事件冷却 = pcd;
    }
    if (touched) {
      const land = Number(pe.land);
      const left = (land > 0 ? land : 1) - 1;
      // ★ v0.70.7：把「这条事件该给几轮余韵」记在锁上（池级可调，0 = 不进余韵）
      const qN = (typeof gmQuietRoundsForEvent === 'function') ? gmQuietRoundsForEvent(pe, opt?.replay) : 0;
      tree.事件调度.占用 = left > 0
        ? { id: pe.id, 剩余: left, t: pe.t, 桶: pe.bucket || '自定义', 余韵N: qN }
        : null;
      /* 落地窗口只有 1 轮（没有占用锁）→ 余韵紧接着现在就开始。
         ★ v0.71.3：锚点用 `_ord - 1`，不是 `_ord`。
         为什么：这里登记的是**上一楼（prevTurn）**落地的事件，而 `_ord` 是**本轮**的轮序。
         用 _ord 等于把余韵起点推后一轮 → land=1 的高冲击事件会停抽 qN+1 轮（review 报的就是这个）。
         同一条事件在生成前还会被 gmRegisterTurn 用「上一楼自己的轮序 + qN」登记一次，
         两边必须算出**同一个截止轮**，否则重放一跑就翻案。 */
      if (left <= 0 && qN > 0) { tree.事件调度.余韵至 = (_ord - 1) + qN; }
    }
  }

  // ⓪b 占用递减（必须在 ② 挂锁之后，否则新锁本轮没人减 → 多占一轮）
  const oc0 = tree.事件调度.占用;
  if (oc0 && typeof oc0 === 'object') {
    const left0 = Number(oc0.剩余);
    if (!isNaN(left0) && left0 > 1) { oc0.剩余 = left0 - 1; }
    else {
      /* 占用锁在**本轮结束** → 如果这条事件是高冲击，余韵从现在才开始倒数。
         用「截止轮」表达：余韵至 = 当前轮序 + N，判断时看 `轮序 <= 余韵至`。 */
      const qN = Math.max(0, Number(oc0.余韵N) || 0);
      tree.事件调度.占用 = null;
      if (qN > 0) { tree.事件调度.余韵至 = _ord + qN; }
    }
  }

  // ③ 本轮事件：只设「本轮锁定」，不在本轮登记冷却/占用
  const pick = turn.事件 || null;

  /* ③-0 ★ v0.70.7：旧的「落地即倒数」已删除（它和占用锁重叠消耗，见函数顶部注释）。
     余韵现在只由「⓪b 占用锁归零」那一刻启动；这里只负责把**开关关掉时**的残留清干净。 */
  try {
    const cfgQ = opt?.replay?.quiet ?? ((typeof gmQuietCfg === 'function') ? gmQuietCfg() : { on: false, rounds: 0, pools: [] });
    if (cfgQ.on !== true) { tree.事件调度.余韵至 = 0; }
    if (!tree.事件调度.余韵至) { tree.事件调度.余韵至 = 0; }
  } catch (eQ) {}

  if (pick && pick.id) {
    tree.事件调度.本轮锁定 = Object.assign({}, pick, {
      桶: pick.bucket || '自定义',
      cd: pick.cd || 12,
      来源: turn.来源 || '随机',
    });
  } else {
    tree.事件调度.本轮锁定 = null;
  }

  // ★ v0.72.0：顺延机制已整体移除（原来这里的 ③b 整体覆盖、③c 原文存档一并删除）。

  return tree;
}

/* ══════════ v0.70.6 平缓余韵期（静默 N 轮）══════════
   用户 2026-11-23 提出：抽到高尺度事件（或涩涩/暴雷/狗血/钩子/主动/争执）之后，
   让引擎自动停抽 N 轮，提示模型「刚落地了有分量的事 → 该演余韵，别马上再加新事件」。
   为什么用「轮次派生」而不是简单计数器：翻页 / 重新生成时，计数器会算歪，
   而重放派生（像占用锁那样）天然跟着历史走。 */
const GM_QUIET_DEF = { on: true, rounds: 2, pools: ['涩涩', '暴雷', '狗血', '钩子', '主动', '争执·关系', '争执·价值观', '争执'] };

function gmQuietCfg(globals) {
  try {
    const g = globals ?? gmGlobRead() ?? {};
    const on = (g['gm_quiet_on'] === undefined) ? GM_QUIET_DEF.on : (g['gm_quiet_on'] === true);
    let n = Number(g['gm_quiet_rounds']);
    if (!isFinite(n) || n < 0) { n = GM_QUIET_DEF.rounds; }
    n = Math.max(0, Math.min(10, Math.round(n)));
    const p = g['gm_quiet_pools'];
    const pools = Array.isArray(p) ? p.map(String) : GM_QUIET_DEF.pools.slice();
    return { on: on, rounds: n, pools: pools };
  } catch (e) {
    return { on: GM_QUIET_DEF.on, rounds: GM_QUIET_DEF.rounds, pools: GM_QUIET_DEF.pools.slice() };
  }
}

/* ★ v0.73.0（用户 2026-11-23 拍板）：**尺度优先**，池名单降级为兜底。

   旧逻辑的病：先查池名单、命中就 return true，**尺度连看都没看**
   —— 而名单出厂默认里就有「争执·关系 / 争执·价值观」，
   于是争执池不管抽到什么（包括本该轻量的「相爱相杀」）都会被强行停 2 轮。

   新逻辑：
     ① 事件有明确尺度档位（低/中/高）→ **只看档位**（高才停）
     ② 没有明确档位（随机自评 / 手写事件没填）→ 才看池名单兜底
   要「某池无论尺度都停/都不停」→ 用池设置里的停顿框（gm_pool_quiet），
   或子风味自己的停顿值，见 gmQuietRoundsForEvent。 */

// 从事件上取明确尺度档位；返回 '低'/'中'/'高'，取不到返回 ''
function gmEvScaleTier(ev) {
  try {
    const cands = [];
    if (ev && ev.scaleTag) { cands.push(ev.scaleTag); }
    if (ev && ev.scale) { cands.push(ev.scale); }
    if (ev && ev.__flavorScale) { cands.push(ev.__flavorScale); }
    if (ev && Array.isArray(ev.tags)) {
      for (const t of ev.tags) {
        const s = String(t || '');
        if (s.indexOf('尺度-') === 0) { cands.push(s); }
      }
    }
    for (const raw of cands) {
      const s = String(raw || '').trim();
      if (!s) { continue; }
      if (s.indexOf('尺度-随机') === 0) { return ''; }     // 随机自评 = 没有明确档位
      if (s.indexOf('尺度-高') === 0 || s.indexOf('高·') === 0) { return '高'; }
      if (s.indexOf('尺度-中') === 0 || s.indexOf('中·') === 0) { return '中'; }
      if (s.indexOf('尺度-低') === 0 || s.indexOf('低·') === 0) { return '低'; }
    }
  } catch (e) {}
  return '';
}

// 这条事件算不算「高冲击」：有明确尺度就只看尺度，没有才看池名单
function gmIsHighImpact(ev, cfgQ) {
  try {
    if (!ev) { return false; }
    const c = cfgQ || gmQuietCfg();
    const tier = gmEvScaleTier(ev);
    if (tier) { return tier === '高'; }
    const bucket = String(ev.bucket || ev.桶 || '');
    const pools = c.pools || [];
    // 池名可能是「争执·关系」这类，也允许用户只写前缀「争执」
    for (const p of pools) {
      const k = String(p || '').trim();
      if (!k) { continue; }
      if (bucket === k || bucket.indexOf(k + '·') === 0) { return true; }
    }
    const scaleTxt = String(ev.scaleTag || ev.scale || '');
    if (scaleTxt.indexOf('尺度-高') === 0 || scaleTxt.indexOf('高·') === 0) { return true; }
  } catch (e) {}
  return false;
}

/* 这条事件落地后该停几轮。优先级（v0.73.0）：
     ① 子风味自己的「停顿」（显式填了才算，0 = 这个口味不停）
     ② 池设置里的停顿（gm_pool_quiet[池]，0 = 这个池不停）
     ③ 按尺度判定（gmIsHighImpact）→ 命中给全局轮数，否则 0
   ①② 是**显式**设置，压过尺度；这样「同一个池里，相爱相杀不停、关系摩擦停 2」可以共存。 */
function gmQuietRoundsForEvent(ev, replay) {
  try {
    const cfgQ = replay?.quiet ?? ((typeof gmQuietCfg === 'function') ? gmQuietCfg() : { on: false, rounds: 0, pools: [] });
    if (cfgQ.on !== true) { return 0; }
    const bucket = String((ev && (ev.bucket || ev.桶)) || '');
    const clampQ = (v) => Math.max(0, Math.min(10, Math.round(Number(v) || 0)));
    // ① 子风味停顿
    const flName = (ev && ev.flavor) ? String(ev.flavor) : '';
    if (flName && typeof gmPoolFlavorList === 'function') {
      let list = replay?.flavors.get(bucket);
      if (!list) {
        list = gmPoolFlavorList(bucket);
        replay?.flavors.set(bucket, list);
      }
      const f = list.find(function (x) { return x.名 === flName; });
      if (f && typeof f.停顿 === 'number') { return clampQ(f.停顿); }
    }
    // ② 池级停顿
    try {
      const g = replay?.globals ?? gmGlobRead() ?? {};
      const m = (g['gm_pool_quiet'] && typeof g['gm_pool_quiet'] === 'object') ? g['gm_pool_quiet'] : {};
      if (Object.prototype.hasOwnProperty.call(m, bucket)) {
        const v = Number(m[bucket]);
        if (isFinite(v) && v >= 0) { return clampQ(v); }
      }
    } catch (e1) {}
    // ③ 按尺度
    if (typeof gmIsHighImpact !== 'function' || !gmIsHighImpact(ev, cfgQ)) { return 0; }
    return clampQ(cfgQ.rounds);
  } catch (e) { return 0; }
}

// 当前还剩几轮余韵（渲染与抽签共用同一口径）
function gmQuietLeft(tree) {
  try {
    const sed = (tree && tree.事件调度) || {};
    const ord = Number(sed.轮序) || 0;
    const until = Number(sed.余韵至) || 0;
    return Math.max(0, until - ord);
  } catch (e) { return 0; }
}

/** 重放结束后对最后一条快照「补登记」——让占用锁在生成前就生效 */function gmRegisterTurn(tree, turn, opt) {
  if (!tree || !turn) return tree;
  const ev = turn.事件;
  if (!ev || !ev.id) return tree;
  /* ★ v0.84.3：最后一楼若是这条事件的「重演」（更早的楼已经落地过），不补挂锁。
     否则每轮重放都会把锁重置回 land-1 —— 日志里「占用 e_disc_005剩2」永远不动就是这个。
     首次落地仍然照常补挂（2026-11-21 的修复保留）。 */
  const _rfs = (opt && opt.firstSeen) ? opt.firstSeen[ev.id] : undefined;
  if (_rfs !== undefined && opt && opt.lastMid !== undefined && Number(_rfs) !== Number(opt.lastMid)) return tree;
  tree.事件调度 = tree.事件调度 || {};
  tree.GM调度 = tree.GM调度 || {};
  const pcd = tree.事件冷却 || {};
  // ★ 2026-11-21：注入/锁定来的事件无视冷却（同一条件见 gmApplyTurn 的 peForced）
  if (Number(pcd[ev.id]) > 0 && ev.__fromForce !== true) return tree;   // 已登记过，不重复
  pcd[ev.id] = gmIsOnce(ev) ? 9999 : (ev.cd || 12);
  tree.事件冷却 = pcd;
  const land = Number(ev.land);
  const left = (land > 0 ? land : 1) - 1;
  const qN = (typeof gmQuietRoundsForEvent === 'function') ? gmQuietRoundsForEvent(ev, opt?.replay) : 0;
  tree.事件调度.占用 = left > 0 ? { id: ev.id, 剩余: left, t: ev.t, 桶: ev.bucket || '自定义', 余韵N: qN } : null;
  // 落地窗口只有 1 轮 → 余韵紧接着现在就开始
  if (left <= 0 && qN > 0) {
    const ord = Number(tree.事件调度.轮序) || 0;
    tree.事件调度.余韵至 = ord + qN;
  }
  return tree;
}

/** 重放到「messageId 这一楼之前」的所有轮次；messageId 为空 = 重放全部 */
// 一次同步重放内复用，返回时不保留聊天、配置或楼层引用。
function gmReplayUntil(messageId, messages) {
  try {
    const begin = Date.now();
    const chat = messages || gmReadChat();
    const loaded = Date.now();
    let globals = {};
    try { globals = gmGlobRead() || {}; } catch (e) {}
    const replay = {globals, quiet:gmQuietCfg(globals), flavors:new Map()};
    let missing = 0, lastMissing = -1, tracked = false;
    const gaps = [];
    if (!chat) return null;
    let tree = gmTurnDefault();
    let prevTurn = null, applied = 0, prevMid = null, lastMid = null;
    /* ★ v0.84.3：firstSeen[事件id] = 这条事件第一次出现在哪一楼。
       用来识别「同一条事件被连续几楼重演」（注入保留导致），见 gmApplyTurn / gmRegisterTurn。 */
    const firstSeen = {};
    /* ★ v0.83.9 只读诊断：记下「参与重放的每一楼」（消息号 + 该楼快照记着的事件）。
       只给 gmDiagLockTrace 打日志用，不参与计算、不写存储。 */
    const seen = [];
    const recent = [];
    let lastEventId = null;
    for (let i = 0; i < chat.length; i++) {
      const m = chat[i];
      if (!m || gmIsSysMsg(m) || gmIsUserMsg(m)) continue;
      const body = gmMsgBody(m);
      if (body !== undefined && String(body).trim() === '') continue;   // 跳过空占位
      if (messageId !== undefined && messageId !== null &&
          typeof m.message_id === 'number' && Number(m.message_id) >= Number(messageId)) break;
      const turn = gmMsgTurn(m, true);
      if (!turn) {
        missing++;
        lastMissing = m.message_id;
        if (tracked) gaps.push(lastMissing);
        continue;
      }
      if (turn.归属?.批次) tracked=true;
      const mid = Number(m.message_id);
      try {
        const _pe = turn.事件 || null;
        // 仅当前分支实际留下的事件推进一档。空轮、连续重演和同楼其它页不计。
        if (_pe && _pe.id && _pe.bucket) {
          if (_pe.id !== lastEventId || !_pe.__fromForce) {
            recent.unshift(_pe.bucket);
            if (recent.length > 3) recent.pop();
          }
          lastEventId = _pe.id;
        }
        if (_pe && _pe.id && firstSeen[_pe.id] === undefined) { firstSeen[_pe.id] = mid; }
        seen.push({
          id: mid,
          ev: (_pe && _pe.id) ? String(_pe.id) : null,
          land: (_pe && _pe.land != null) ? Number(_pe.land) : null,
          force: !!(_pe && _pe.__fromForce === true),
        });
      } catch (eS) {}
      tree = gmApplyTurn(tree, turn, prevTurn, { firstSeen: firstSeen, prevMid: prevMid, replay });
      prevTurn = turn; prevMid = mid; lastMid = mid;
      applied++;
    }
    tree = gmRegisterTurn(tree, prevTurn, { firstSeen: firstSeen, lastMid: lastMid, replay });
    tree.事件调度.近期事件池 = recent;
    console.debug?.('[GM引擎][重放] 取聊天=' + (messages ? '复用' : (loaded-begin)+'ms') +
      '｜读变量及推演=' + (Date.now()-loaded) + 'ms｜已用=' + applied +
      '｜无快照(含旧楼)=' + missing + (missing ? '｜末个=' + lastMissing : ''));
    if (gaps.length) console.warn('[GM引擎][重放] 有记录后的快照缺口',gaps.length,'末个',gaps.at(-1));
    return { tree, applied, turns: seen, gaps };
  } catch (e) { console.warn('[GM引擎] 重放失败：', e); return null; }
}

/** 非破坏性投影：只用重放结果覆盖「轮次派生」字段，聊天级设置一律保留 live 的 */
function gmProject(live, rtree) {
  const merged = Object.assign({}, live || {});
  merged.世界 = gmClone((rtree && rtree.世界) || {}) || {};
  merged.事件冷却 = gmClone((rtree && rtree.事件冷却) || {}) || {};
  merged.GM调度 = Object.assign({}, merged.GM调度 || {}, {
    暗线: gmClone((rtree && rtree.GM调度 && rtree.GM调度.暗线) || []) || [],
    // ★ v0.72.0：顺延机制已移除。这里**显式写空**，是为了让老存档里残留的
    //   GM调度.顺延 在第一次重放/回退时就被清掉（不然会一直躺在聊天变量里没人管）。
    顺延: [],
  });
  merged.事件调度 = Object.assign({}, merged.事件调度 || {}, {
    近期事件池: (rtree?.事件调度?.近期事件池 || []).slice(0, 3),
    占用: gmClone(rtree && rtree.事件调度 ? rtree.事件调度.占用 : null),
    本轮锁定: gmClone(rtree && rtree.事件调度 ? rtree.事件调度.本轮锁定 : null),
    // 同上：老聊天里的 顺延原文 存档也一并清掉。
    顺延原文: {},
    // ★ v0.70.7：余韵也是「轮次派生」（轮序 + 截止轮）→ 必须跟着覆盖
    轮序: Number((rtree && rtree.事件调度 && rtree.事件调度.轮序) || 0) || 0,
    余韵至: Number((rtree && rtree.事件调度 && rtree.事件调度.余韵至) || 0) || 0,
  });
  // 强制注入 / 抽签槽 / 权重 / 暂停 / 概率 / 生日 / 事件开关 / 屏蔽事件 —— 全部保留 live（上面没覆盖就是保留）
  return merged;
}

/**
 * 生成前回退：把状态退回到「messageId 这一楼之前」。
 * 返回 { ok, applied }：
 *   applied = 0 表示这段历史里一条快照都没有（老聊天/插件装上之前的楼）→ 调用方应"不回退但允许换事件"
 */
/** 聊天里是否存在任意一条楼层快照。
 *  用来区分「老聊天（全程没快照）」与「回到第 0 轮（这一楼之前本来就没有轮次）」——
 *  前者要保护暗线/冷却，后者必须清空，否则新一版会叠在被丢弃那一页的暗线上写。 */
function gmChatHasAnySnapshot(messages) {
  try {
    // ① 聊天级标记优先（最可靠：不依赖消息对象形状）
    try {
      const live = gmRead() || {};
      if (Number(live.__snap) === 1) { return true; }
    } catch (e1) {}
    const chat = messages || gmReadChat();
    if (!chat || !chat.length) { return false; }
    for (let i = chat.length - 1; i >= 0; i--) {
      const m = chat[i];
      if (!m || gmIsSysMsg(m) || gmIsUserMsg(m)) { continue; }
      // ① 当前页
      if (gmMsgTurn(m)) { return true; }
      // ② ★ v0.49.1：其它 swipe 页也必须扫。
      //   swipe 时 ST 先新建一个【空页】并把 swipe_id 指过去，旧页的快照还在
      //   variables[旧页] 里 —— 只读当前页会一直读不到，于是「回到第 0 轮」被误判成老聊天。
      // ★ v0.50.0：getChatMessages({include_swipes:true}) 可能把各页放在 msg.swipes[] 里
      const sw = m.swipes;
      if (Array.isArray(sw)) {
        for (let j = 0; j < sw.length; j++) {
          const sv = sw[j] && sw[j].variables;
          if (sv && typeof sv === "object" && sv[GM_TURN_KEY] && typeof sv[GM_TURN_KEY] === "object") { return true; }
        }
      }
      const vs = m.variables;
      if (Array.isArray(vs)) {
        for (let k = 0; k < vs.length; k++) {
          const v = vs[k];
          if (v && typeof v === "object" && v[GM_TURN_KEY] && typeof v[GM_TURN_KEY] === "object") { return true; }
        }
      }
    }
    return false;
  } catch (e) { return false; }
}
/* ★ v0.83.9（只读诊断，不改任何状态）：占用锁为什么在 / 为什么不在。
   为什么需要它：锁不是独立计数器，是「重放到边界」之后由 gmApplyTurn ② 挂锁 + ⓪b 递减 +
   gmRegisterTurn 补挂 三步算出来的。任何一步没走到，锁就没了，而旧日志只看到结果「占用=无」。
   这三行把「边界 / 末3楼 / 关键楼」摊开，能直接区分三种情况：
     · 落地轮根本不在重放窗口里（边界取错 → 末3楼里没有它）
     · 落地轮在，但它的冷却已 >0 → gmRegisterTurn 的守卫跳过（重复落地）
     · 落地轮在、冷却为 0 → land≤1 或已被本轮递减吃掉（本来就不该有锁） */
function gmDiagLockTrace(r, messageId) {
  try {
    if (!r) { return; }
    const turns = Array.isArray(r.turns) ? r.turns : [];
    const sed = (r.tree && r.tree.事件调度) || {};
    const oc = sed.占用 || null;
    const hasOc = !!(oc && Number(oc.剩余) > 0);
    const cdMap = (r.tree && r.tree.事件冷却) || {};
    const cdOf = function (id) { return Number(cdMap[id] || 0) || 0; };
    let lastEv = null;
    for (let i = turns.length - 1; i >= 0; i--) { if (turns[i] && turns[i].ev) { lastEv = turns[i]; break; } }
    let why = '';
    if (hasOc) {
      let hit = null;
      for (let i = turns.length - 1; i >= 0; i--) { if (turns[i] && turns[i].ev === oc.id) { hit = turns[i]; break; } }
      why = '挂锁来源=' + (hit ? ('消息 ' + hit.id) : '未在参与重放的楼里（可能是注入/锁定）');
    } else if (!lastEv) {
      why = '原因=参与重放的楼里没有任何一楼记着事件';
    } else if (cdOf(lastEv.ev) > 0 && lastEv.force !== true) {
      why = '原因=最后一楼事件 ' + lastEv.ev + '（消息 ' + lastEv.id + '）冷却已 ' + cdOf(lastEv.ev) + ' → 补挂锁被跳过';
    } else {
      why = '原因=最后一楼事件 ' + lastEv.ev + '（消息 ' + lastEv.id + '）落地窗口已用完（land=' + (lastEv.land == null ? '?' : lastEv.land) + ' 或已被本轮递减吃掉）';
    }
    console.log('[GM引擎][占用诊断] 边界=' + (messageId == null ? '全部楼层' : ('到消息 ' + messageId + ' 之前'))
      + '｜参与重放 ' + turns.length + ' 楼｜占用=' + (hasOc ? (oc.id + '剩' + Number(oc.剩余)) : '无') + '｜' + why);
    const tail = turns.slice(-3).map(function (t) { return '消息 ' + t.id + '｜事件=' + (t.ev || '无'); }).join(' ／ ');
    console.log('[GM引擎][占用诊断] 末 3 楼：' + (tail || '（无）'));
    if (lastEv) {
      console.log('[GM引擎][占用诊断] 关键楼：消息 ' + lastEv.id + '｜事件=' + lastEv.ev
        + '｜land=' + (lastEv.land == null ? '?' : lastEv.land)
        + '｜冷却(终态)=' + cdOf(lastEv.ev) + '｜强制=' + (lastEv.force === true));
    }
  } catch (e) {}
}

// 后到的翻页、删除、切聊和新生成使旧回写失效。仅保留序号。
let gmReplayEpoch = 0;
function gmReplayGuard() {
  const epoch = ++gmReplayEpoch;
  const stamp = typeof gmRContext === 'function' ? gmRContext().stamp : null;
  return () => epoch === gmReplayEpoch && (stamp === null || gmRContext().stamp === stamp);
}

async function gmPreGenClean(messageId, why, messages) {
  const valid = gmReplayGuard();
  try {
    const r = gmReplayUntil(messageId, messages);
    if (!r) return { ok: false, applied: 0 };
    gmDiagLockTrace(r, messageId);   // ★ v0.83.9 只读诊断：占用锁为什么在/不在
    const live = gmRead() || {};
    if (r.applied === 0) {
      /* ★ 历史里一条快照都没有（插件装上之前的楼）。
         此时【不能】用空的重放树覆盖 live —— 那会把暗线/冷却清空。
         但【必须】清掉「占用锁 / 本轮锁定」：它们属于即将被重写的那一轮，
         不清的话重新生成会被自己的锁挡住，抽不到新事件（这就是「老聊天换不了事件」的根因）。 */
      const fixed = Object.assign({}, live);
      fixed.事件调度 = Object.assign({}, fixed.事件调度 || {}, { 占用: null, 本轮锁定: null });
      /* ★ v0.49.0：两种情况必须分开 ——
         ① 老聊天（插件装上之前玩的）：全聊天没有任何快照 → 保护性保留暗线/冷却；
         ② 回到第 0 轮（重抽第一楼）：这一楼之前本来就没有轮次，applied=0 是【正确结果】，
            必须清空轮次派生状态，否则新一版会叠在被丢弃那一页的暗线上写。
         判据：聊天里存在任意一条快照 = 插件在这段聊天里正常工作过。 */
      if (gmChatHasAnySnapshot(messages)) {
        /* ★ v0.71.4：改用 gmProject(空树) 一次性归零，而不是手写几个字段。
           原来只清了 暗线/冷却/占用，**漏了 轮序 / 余韵至 / 世界** ——
           第 0 轮恰好触发过余韵时，重抽后余韵期会残留（review 指出）。
           gmProject 的字段表就是「轮次派生」的清单（世界/冷却/暗线/占用/本轮锁定/轮序/余韵至），
           用它正好对齐，以后新增派生字段也不会再漏。 */
        const zero = gmZeroTurnState(live);
        await gmWrite(zero, valid);
        if (!valid()) return false;
        console.log('[GM引擎][回退] ' + (why || '') + '｜回到第 0 轮（聊天有快照，但这一楼之前没有）'
          + ' → 已把轮次派生状态归零（暗线/冷却/占用/轮序/余韵；世界保留）');
        return { ok: true, applied: 0, cleared: true };
      }
      await gmWrite(fixed, valid);
      if (!valid()) return false;
      console.log('[GM引擎][回退] ' + (why || '') + '｜历史里 0 条快照'
        + ' → 保留暗线/冷却，只清占用锁（这样你仍能换事件）');
      return { ok: true, applied: 0, relaxed: true };
    }
    const merged = gmProject(live, r.tree);
    await gmWrite(merged, valid);
    if (!valid()) return false;
    const oc = (merged.事件调度 && merged.事件调度.占用) || null;
    const cdN = Object.keys(merged.事件冷却 || {}).filter(k => Number(merged.事件冷却[k]) > 0).length;
    const dlN = ((merged.GM调度 && merged.GM调度.暗线) || []).length;
    console.log('[GM引擎][回退] ' + (why || '') + '｜到消息 ' + (messageId == null ? '最新' : messageId) + ' 之前｜回放 ' + r.applied
      + ' 轮｜暗线 ' + dlN + ' 条｜冷却 ' + cdN + ' 项｜占用 ' + (oc && Number(oc.剩余) > 0 ? (oc.id + '剩' + oc.剩余) : '无'));
    return { ok: true, applied: r.applied };
  } catch (e) { console.warn('[GM引擎] 回退失败：', e); return { ok: false, applied: 0 }; }
}

/* ★ v0.71.4：把「轮次派生」状态归零（回到第 0 轮 / 删光楼层时用）。
   为什么用 gmProject(空树) 而不是手写字段：它的字段表就是派生清单
   （世界 / 冷却 / 暗线 / 占用 / 本轮锁定 / 轮序 / 余韵至），
   以后新增派生字段也不会再漏（review 报的"漏了 轮序/余韵至"就是这么来的）。
   ★ 例外：世界**不归零**。日期是"时间不能倒退"的锚点，清掉模型就不知道今天几号；
   重放有数据时会覆盖它，没有数据时保留旧值更安全（既有测试也守着这条）。 */
function gmZeroTurnState(live) {
  const out = gmProject(live, gmTurnDefault());
  out.世界 = gmClone((live && live.世界) || {}) || {};
  return out;
}

/** 删楼层/收到回复/切页后的整段重放校正 */
/* ★ v0.80.0（review 指出、已核实）：重放/校正之后，让开着的面板跟着更新。
   以前只有 CHAT_CHANGED 分支刷面板，而 MESSAGE_RECEIVED / 切 swipe / 删楼层都只重放不刷新 →
   面板上还是上一轮的事件、占用锁、暗线，用户会以为"没生效"，只能手动切一下页签。
   只刷当前页；并保留输入框里**还没提交**的草稿（重绘会把框还原成已保存的值）。 */
function gmSyncPanelAfterReplay(tag) {
  try {
    if (typeof gmUiIsOpen !== 'function' || !gmUiIsOpen()) { return false; }
    const r = (typeof gmUiEnsurePanel === 'function') ? gmUiEnsurePanel() : null;
    const doc = r && r.doc;
    const ta0 = doc && doc.getElementById('gmplug-force');
    const keep = ta0 ? String(ta0.value || '') : null;
    const orig = ta0 ? String(ta0.getAttribute('data-orig') || '') : '';
    if (typeof gmUiRefreshCurrentPage === 'function') { gmUiRefreshCurrentPage(); }
    if (ta0 && keep !== null && keep !== orig) {
      const ta1 = doc.getElementById('gmplug-force');
      if (ta1) { ta1.value = keep; }
    }
    console.log('[GM引擎][重放校正] ' + (tag || '') + ' → 面板已按新状态重绘');
    return true;
  } catch (e) { console.warn('[GM引擎][重放校正] 面板重绘失败（不影响状态）：', e); return false; }
}

async function gmReplayApply(reason) {
  const valid = gmReplayGuard();
  try {
    const r = gmReplayUntil(undefined);
    if (!r) return false;
    const live = gmRead() || {};
    if (r.applied === 0) {
      /* ★ v0.71.4：区分「老聊天（全程没快照）」与「把带快照的楼删光了」。
         review 指出：删光所有 AI 回复后这里不判 gmChatHasAnySnapshot()，
         于是暗线/冷却还留在聊天变量里（界面上看是"删了记录状态还在"）。
         判据和 gmPreGenClean 保持一致：聊天里曾经有过快照 → 现在是"删光了" → 全部归零。 */
      if (gmChatHasAnySnapshot()) {
        const zero = gmZeroTurnState(live);
        await gmWrite(zero, valid);
        if (!valid()) return false;
        console.log('[GM引擎][重放校正] ' + (reason || '')
          + '｜0 条快照（聊天曾有过快照 = 已删光）→ 轮次派生状态归零（世界保留）');
        gmSyncPanelAfterReplay(reason || '删光归零');
        return true;
      }
      /* 真正的老聊天（插件装上之前的楼）→ 只清「占用锁 / 本轮锁定」，保留暗线/冷却/世界 */
      const ev = live.事件调度 || {};
      if (ev.占用 || ev.本轮锁定) {
        const fixed = Object.assign({}, live);
        fixed.事件调度 = Object.assign({}, ev, { 占用: null, 本轮锁定: null });
        await gmWrite(fixed, valid);
        if (!valid()) return false;
        console.log('[GM引擎][重放校正] ' + (reason || '') + '｜0 条快照 → 只清占用锁，暗线/冷却保留');
        gmSyncPanelAfterReplay(reason || '老聊天只清占用');
      }
      return false;
    }
    const merged = gmProject(live, r.tree);
    await gmWrite(merged, valid);
    if (!valid()) return false;
    const oc = (merged.事件调度 && merged.事件调度.占用) || null;
    const cdN = Object.keys(merged.事件冷却 || {}).filter(k => Number(merged.事件冷却[k]) > 0).length;
    const dlN = ((merged.GM调度 && merged.GM调度.暗线) || []).length;
    console.log('[GM引擎][重放校正] ' + (reason || '') + '｜回放 ' + r.applied + ' 轮｜暗线 ' + dlN
      + ' 条｜冷却 ' + cdN + ' 项｜占用 ' + (oc && Number(oc.剩余) > 0 ? (oc.id + '剩' + oc.剩余) : '无'));
    gmSyncPanelAfterReplay(reason || '常规');
    return true;
  } catch (e) { console.warn('[GM引擎] 重放校正失败：', e); return false; }
}
