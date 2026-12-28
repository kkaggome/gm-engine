const GM_RX_KEY = 'gm_dice_regex';
const GM_RX_LABELS = ['骰台面板', '变量隐藏', '旧笔记清理'];
const gmRxDigest = r => gmRxHash(gmRxSignature(r));
const GM_RX_DIGESTS = GM_RX_PACK.map(gmRxDigest);

// 预留 META 的协议与独立正则入口。正文和触发条件定稿之前不产生任何输出。
function gmMetaNoteModule() {
  return { enabled: false, protocol: '', rules: [] };
}

function gmRxHost() {
  try {
    const local = typeof SillyTavern !== 'undefined' && SillyTavern;
    const c = local?.getContext?.() || window.parent.SillyTavern?.getContext?.();
    if (c?.extensionSettings && typeof c.saveSettingsDebounced === 'function') return c;
  } catch (_) {}
  return null;
}

// 不改传入数组。只有内容与出厂版或上次托管版本一致的条目才允许跟随更新。
// 多款皮肤曾共用 ID，不能单靠 ID 或名称认领。
function gmRxPlan(rows, state, manual, approved) {
  let conflict=null;
  const next = rows.slice(), owned = { ...state.owned }, skipped = [], changes = [];
  const meta = gmMetaNoteModule();
  const rules = meta.enabled ? GM_RX_PACK.concat(meta.rules) : GM_RX_PACK;
  rules.forEach((def, k) => {
    const old = owned[def.id];
    if (!manual && !old && state.excluded?.includes(def.id)) {
      skipped.push((GM_RX_LABELS[k] || def.scriptName) + '未托管');
      return;
    }
    const matches = rows.filter(r => r.id === (old?.id || def.id) || r.scriptName === def.scriptName ||
      r.findRegex === def.findRegex || (k === 0 && r.markdownOnly && !r.disabled &&
        (r.scriptName?.startsWith('GM美化-') || /mise-en-scene/i.test(r.findRegex || ''))));
    const label = GM_RX_LABELS[k] || def.scriptName;
    if (matches.length > 1) { skipped.push(label + '有多条候选'); return; }
    const hit = matches[0];
    if (!hit && old && !manual) { skipped.push(label + '已移除'); return; }
    const digest = hit && gmRxDigest(hit);
    const target = GM_RX_DIGESTS[k] || gmRxDigest(def);
    // 仅将已知的官方骰台正文按 LF 再比一次。手改、停用和多个候选均不自动覆盖。
    const known=k===0 && hit && digest!==target &&
      [digest,gmRxDigest({...hit,replaceString:String(hit.replaceString).replace(/\r\n/g,'\n')})]
        .some(h=>h===target||GM_RX_LEGACY[0].includes(h));
    const confirmed=k===0 && manual && approved && approved.id===hit?.id && approved.hash===digest;
    if (hit && (hit.disabled || !hit.id || (digest !== target &&
        !(old && old.id === hit.id && old.hash === digest) &&
        !(manual && GM_RX_LEGACY[k]?.includes(digest)) &&
        !(known && (manual || old?.id===hit.id)) && !confirmed))) {
      if(manual && k===0 && !hit.disabled && hit.id && hit.markdownOnly && !hit.promptOnly &&
         hit.placement?.length===1 && hit.placement[0]===2 &&
         (hit.scriptName===def.scriptName || hit.scriptName==='GM美化-命运骰台·单条')){
        conflict={id:hit.id,hash:digest,name:hit.scriptName};
      }
      skipped.push(label + (hit.disabled ? '已手动关闭' : '为其他样式或已修改'));
      return;
    }
    const id = hit?.id || def.id;
    if (rows.some(r => r !== hit && r.id === id)) { skipped.push(label + '标识重复'); return; }
    owned[def.id] = { id, hash: target };
    if (digest === target) return;
    const after = { ...hit, ...def, id, placement: [...def.placement], trimStrings: [...def.trimStrings] };
    const index = hit ? rows.indexOf(hit) : next.length;
    next[index] = after;
    changes.push({ id, label, before: hit || null, hash: target });
  });
  return { next, owned, skipped, changes, conflict };
}

function gmRxRestore(rows, backup) {
  const next = rows.slice();
  for (const change of backup) {
    const matches = next.filter(r => r.id === change.id);
    if (matches.length !== 1 || gmRxDigest(matches[0]) !== change.hash)
      throw Error('正则已经被修改或移除，保留现状，未回退。');
    const i = next.indexOf(matches[0]);
    if (change.before) next[i] = change.before;
    else next.splice(i, 1);
  }
  return next;
}

// 酒馆助手的全量写回会重置其他规则的 substituteRegex。按酒馆原生全局保存路径写入。
// 设置与规则同步保存；只在实际变化时替换数组，避免启动时反复触发 CHAT_CHANGED。
function gmRxCommit(ctx, next, state) {
  const ext = ctx.extensionSettings;
  const prev = ext[GM_RX_KEY], rows = ext.regex;
  try {
    if (next) ext.regex = next;
    ext[GM_RX_KEY] = state;
    ctx.saveSettingsDebounced();
  } catch (e) {
    if (next) ext.regex = rows;
    ext[GM_RX_KEY] = prev;
    throw e;
  }
}

function gmRxSync(ctx, action, approved) {
  const ext = ctx.extensionSettings;
  const state = ext[GM_RX_KEY] || {};
  if (action === 'boot' && !state.auto) return;
  if (action === 'pause') {
    gmRxCommit(ctx, null, { ...state, auto: false });
    return '已暂停自动更新，现有正则继续生效';
  }
  if (ext.disabledExtensions?.includes('regex')) throw Error('请先在酒馆启用正则扩展。');
  const rows = ext.regex ?? [];
  if (!Array.isArray(rows)) throw Error('无法识别酒馆正则列表，未写入。');
  if (action === 'undo') {
    if (!state.backup?.length) return '暂无可回退的改动';
    gmRxCommit(ctx, gmRxRestore(rows, state.backup), { auto: false });
    return '已撤销上次安装或更新，自动同步暂停。重新打开聊天可刷新旧楼。';
  }
  const plan = gmRxPlan(rows, state, action === 'install', approved);
  if(approved && !plan.changes.some(c=>c.id===approved.id && c.before && gmRxDigest(c.before)===approved.hash))
    throw Error('等待确认期间正则有变化，未覆盖。请重新检查。');
  const changed = plan.changes.length > 0;
  const auto = Object.keys(plan.owned).length > 0;
  const excluded = GM_RX_PACK.filter(def => !plan.owned[def.id]).map(def => def.id);
  const updated = { ...state, auto, owned: plan.owned, skipped: plan.skipped, excluded };
  if (changed) updated.backup = plan.changes;
  if (changed || JSON.stringify(updated) !== JSON.stringify(state)) {
    gmRxCommit(ctx, changed ? plan.next : null, updated);
  }
  const message = changed ? '已同步 ' + plan.changes.length + ' 条正则，重新打开聊天可刷新旧楼。' : '没有需要写入的正则。';
  return message + (plan.skipped.length ? '已保留原状：' + plan.skipped.join('、') : '');
}

function gmRxBoot() {
  const c = gmRxHost();
  if (!c?.extensionSettings[GM_RX_KEY]?.auto) return;
  try {
    const old = c.extensionSettings.regex;
    const note = gmRxSync(c, 'boot');
    if (old !== c.extensionSettings.regex && typeof toastr !== 'undefined') toastr.info(note);
  } catch (e) { console.warn('[GM引擎] 配套正则同步失败', e); }
}

function gmRxSettings(fold, g) {
  const prefs = g.gm_output || {};
  const ctx = gmRxHost();
  const state = ctx?.extensionSettings[GM_RX_KEY] || {};
  const button = (action, label, attrs = '') =>
    '<button type="button" class="ghost" data-gm-click="gmRxAction" data-gm-a0="' + action + '" ' + attrs + '>' + label + '</button>';
  const field = (key, name) => {
    const on = prefs[key] !== false;
    const present = new RegExp('^\\s*' + key + '\\s*[｜|：:]', 'm').test(gmProtoText());
    return '<div class="mv" style="justify-content:space-between;align-items:center;gap:8px"><span>' + name + ' · ' + key + '</span>'
      + (present ? button(key, on ? '已开' : '已关', 'aria-pressed="' + on + '"') : '<span class="note">原稿无此行</span>') + '</div>';
  };
  let body = field('NOW', '此刻') + field('NEXT', '下一步')
    + '<div class="mv" style="justify-content:space-between"><span>GM 小纸条 · META</span><span class="note">未开放</span></div>'
    + '<div class="note">' + (gmProtoOn() ? '预设或角色卡已提供的字段可以关闭。只影响后续回写，保留原稿和历史楼层。' : '协议已关闭。重新开启回写后，字段选择生效。') + '</div>'
    + '<div style="border-top:1px solid var(--line);margin-top:12px;padding-top:10px">命运骰台 · StateLink</div>'
    + '<div class="note">面板美化、隐藏 GM 变量、只发送最近三轮笔记（自带防跨块吞正文限界）。安装后随引擎同步，保留手改和其他皮肤。</div>';
  if (ctx) {
    if (state.skipped?.length) body += '<div class="note" style="color:var(--warn)">保留原状 · ' + gmP1Esc(state.skipped.join('、')) + '</div>';
    body += '<div class="mv" style="flex-wrap:wrap;gap:6px">' + button('install', state.auto ? '检查并同步' : '安装并同步')
      + (state.auto ? button('pause', '暂停同步') : '')
      + (state.backup?.length ? button('undo', '撤销上次改动') : '') + '</div>';
  } else body += '<div class="note">当前环境无法管理酒馆正则。</div>';
  return fold('set_output', '记账与显示', state.auto ? (state.skipped?.length ? '部分正则已保留' : '正则自动同步') : '可安装命运骰台', body, !!ctx && !ctx.extensionSettings[GM_RX_KEY]);
}

let gmRxBusy = false;
async function gmRxAction(action, opts) {
  if (gmRxBusy) return;
  gmRxBusy = true;
  try {
    if (action === 'NOW' || action === 'NEXT') {
      await updateVariablesWith(v => {
        const prefs = { ...v.gm_output };
        prefs[action] = prefs[action] === false;
        return { ...v, gm_output: prefs };
      }, GLOB);
    } else {
      const ctx = gmRxHost();
      if (!ctx) throw Error('当前环境无法管理酒馆正则');
      if (!['install','pause','undo'].includes(action)) return;
      if (action === 'install' && !opts?.confirmed && !await gmDlgConfirm('安装或更新命运骰台的三条全局正则，并随引擎自动同步。已手改、已停用或其他皮肤的条目会保留。', { title: '同步配套正则', ok: '同步' })) return;
      if (action === 'undo' && !await gmDlgConfirm('撤销上一次正则改动并暂停同步。该次新增的条目会移除，更新的条目会还原。', {ok:'撤销'})) return;
      let approved;
      if(action==='install'){
        const ext=ctx.extensionSettings;
        const {conflict}=gmRxPlan(ext.regex??[],ext[GM_RX_KEY]||{},true);
        if(conflict && await gmDlgConfirm('「'+conflict.name+'」与已知官方版不同，可能是旧版或手改版。要备份这条正则并换成当前官方骰台吗？换回后会开启自动同步，可用「撤销上次改动」还原。保留原样仍会同步其余配套正则。',{title:'发现不同版本的骰台',ok:'备份并换回官方版',cancel:'保留原样'})){
          approved=conflict;
        }
      }
      await gmDlgAlert(gmRxSync(ctx, action, approved));
    }
    gmUiRenderSettingsPage();
  } catch (e) { await gmDlgAlert('未能完成操作。' + e.message); }
  finally { gmRxBusy = false; }
}
if (typeof gmEvExpose === 'function') gmEvExpose('gmRxAction', gmRxAction);
