const GM_PR_BOOK = 'GM引擎·自动';
// 两版共用 Gemini 的原序。文案与按需手册位置分别选择。
const GM_PR_ORDER = { channel:30550, gm:30545, detail:30525, tune:30535, pace:30510, rule:30200, dark:30150, mine:30500 };
const GM_PR_SUFFIX = '（引擎生成，手改会被覆盖）';

function gmPrAssemble(factory, user, flavor) {
  if (!factory.flavors.includes(flavor)) throw Error('请先选择提示词口味');
  const result = [];
  for (const m of factory.modules) {
    if (user.mods?.[m.id]?.off) continue;
    const parts = [];
    for (const section of m.sections || []) {
      if (section.flavor && section.flavor !== flavor) continue;
      const lines = [];
      for (const seg of section.segs) {
        if (seg.flavor && seg.flavor !== flavor) continue;
        const edit = user.segs?.[seg.id];
        if (!edit?.off) lines.push(edit?.text ?? seg.text);
        for (const a of user.added || []) if (a.after === seg.id) lines.push(a.text);
      }
      if (!section.segs.length || lines.some(Boolean))
        parts.push([section.title, ...lines].filter(Boolean).join('\n'));
    }
    const text = m.id === 'mine' ? user.mine || '' : user.full?.[flavor+'/'+m.id] ?? parts.filter(Boolean).join('\n\n');
    if (text.trim()) result.push({ moduleId: m.id, name: m.name, text, inject: m.inject[flavor] });
  }
  return result;
}

function gmPrConflicts(factory, user) {
  return factory.modules.flatMap(m => m.sections || []).flatMap(s => s.segs)
    .filter(g => user.segs?.[g.id] && user.segs[g.id].base !== g.base).map(g => g.id);
}

// 长规则由自动世界书承载，聊天中只插入调度台与协议。
function gmPrDepth1(dispatchText) {
  const out = dispatchText ? [String(dispatchText)] : [];
  try {
    if (gmProtoOn()) {
      const protocol = gmProtoEffText();
      if (protocol) out.push(protocol);
    }
  } catch (e) { console.warn('[GM引擎] 协议拼装失败', e); }
  return out.join('\n\n');
}

function gmPrModuleEnabled(id) {
  if (id !== 'rule' && id !== 'dark') return true;
  if (gmGlobRead()?.gm_engine_off === true) return false;
  return id !== 'dark' || typeof gmDarkOn !== 'function' || gmDarkOn();
}

function gmPrFactory() {
  const saved = gmGlobRead()?.gm_official_updates?.prompts?.base;
  return saved?.modules && saved?.flavors ? saved : GM_PROMPTS_FACTORY;
}

function gmPrEntries(user) {
  const factory = gmPrFactory();
  const flavor = user.flavor;
  return gmPrAssemble(factory, user, flavor)
    .filter(m => gmPrModuleEnabled(m.moduleId)).map(m => {
    const uid = factory.modules.findIndex(x => x.id === m.moduleId);
    const order = GM_PR_ORDER[m.moduleId];
    if (!Number.isInteger(order)) throw Error('缺少模块顺序：' + m.name);
    return {
      uid, name: m.name + GM_PR_SUFFIX, content: m.text, enabled: true,
      strategy: { type: 'constant' }, probability: 100,
      position: m.moduleId==='rule'&&gmGlobRead().gm_rule_on_demand&&user.placement?.custom
        ? {type:'at_depth',role:'system',depth:Math.min(10000,Math.max(0,Math.round(Number(user.placement.depth)||0))),order}
        : {type:'before_character_definition',role:'system',depth:m.inject.depth??2,order},
    };
  });
}

async function gmPrSync(user) {
  // 总开关只控制实际挂载，不覆盖提示词偏好。启动、编辑和内容更新共用此入口。
  const shouldBind = () => !!user.on && gmGlobRead()?.gm_engine_off !== true;
  if (shouldBind()) {
    const entries = gmPrEntries(user);
    const exists = getWorldbookNames().includes(GM_PR_BOOK);
    const current = exists ? await getWorldbook(GM_PR_BOOK) : [];
    if (current.some(e => !e.name?.endsWith(GM_PR_SUFFIX)))
      throw Error('已有同名的「' + GM_PR_BOOK + '」含非引擎条目，请先备份并改名。');
    const same = current.length === entries.length && entries.every(e => {
      const x = current.find(a => a.uid === e.uid);
      return x && x.name === e.name && x.content === e.content && x.enabled &&
        x.probability === 100 && x.strategy.type === 'constant' &&
        Object.keys(e.position).every(k => x.position[k] === e.position[k]);
    });
    if (!exists || !same) {
      // 酒馆助手替换成功也返回 false，只有新建失败时才用它判断错误。
      const created = await createOrReplaceWorldbook(GM_PR_BOOK, entries);
      if (!exists && created === false) throw Error('无法创建' + GM_PR_BOOK);
    }
  }
  const names = getGlobalWorldbookNames();
  const bind = shouldBind();
  if (!bind && names.includes(GM_PR_BOOK) && getWorldbookNames().includes(GM_PR_BOOK)) {
    // 同名手写书不归引擎管理。
    const existing = await getWorldbook(GM_PR_BOOK);
    if (existing.some(e => !e.name?.endsWith(GM_PR_SUFFIX))) return;
  }
  if (names.includes(GM_PR_BOOK) !== bind) {
    await rebindGlobalWorldbooks(bind ? [...names, GM_PR_BOOK] : names.filter(n => n !== GM_PR_BOOK));
  }
}

async function gmPrDetect() {
  const names = new Set(typeof getGlobalWorldbookNames === 'function' ? getGlobalWorldbookNames() : []);
  try {
    const c = getCharWorldbookNames('current');
    names.add(c.primary);
    c.additional.forEach(n => names.add(n));
  } catch (_) { /* 未选择角色 */ }
  try { names.add(getChatWorldbookName('current')); } catch (_) { /* 未进入聊天 */ }
  const old = [];
  for (const n of names) if (n && n !== GM_PR_BOOK && n.includes('GM调度引擎')) old.push(n);
  return old;
}

let gmPrOldSig = '';
let gmPrOldPromise = null;
async function gmPrGoPromptSettings() {
  try {
    const live = typeof gmRSession !== 'undefined' && gmRSession && !gmRSession.closed;
    if (!live || typeof gmUiIsOpen !== 'function' || !gmUiIsOpen()) await gmUiOpen();
    if (typeof gmRSession !== 'undefined' && gmRSession && !gmRSession.closed) {
      await gmRSession.reload({ tab: 'prompt', promptIndex: 0 });
    }
  } catch (e) { console.warn('[GM引擎] 打开提示词设置失败', e); }
}
function gmPrWarnOldBooksMaybe() {
  if (gmPrOldPromise) return gmPrOldPromise;
  gmPrOldPromise = (async () => {
    try {
      const u = gmPrRead();
      const old = await gmPrDetect();
      try { globalThis.__gmOldWorldbooks = old.slice(); } catch (_) {}
      if (!old.length) { gmPrOldSig = ''; return false; }
      const sig = old.join('\n');
      if (gmPrOldSig === sig) return false;
      const lead = u.on
        ? '这些旧 GM 世界书还挂着，会和「GM引擎·自动」重复发送：\n'
        : '这些旧 GM 世界书还挂着（若之后开启「GM引擎·自动」，会和自动书重复发送）：\n';
      const body = lead +
        old.map(n => '· ' + n).join('\n') +
        '\n\n请到世界书设置里把它们停用、移除或改名。改过名的旧书请手动核对；这里不会自动修改你的世界书。';
      let open = false, answered = false;
      try {
        const answer = await gmDlgConfirm(body, { title: '发现旧 GM 世界书', ok: '去提示词设置', cancel: '知道了' });
        answered = answer !== null;
        open = answer === true;
      } catch (e) { console.warn('[GM引擎] 旧世界书弹窗失败', e); }
      if (answered) gmPrOldSig = sig;
      if (open) await gmPrGoPromptSettings();
      return answered;
    } catch (e) { console.warn('[GM引擎] 旧世界书主动检测失败', e); return false; }
  })().finally(() => { gmPrOldPromise = null; });
  return gmPrOldPromise;
}

function gmPrRead() {
  return gmGlobRead().gm_prompts || { on: false, flavor: null };
}

let gmPrQueue = Promise.resolve();
let gmPrTimer;
function gmPrRun(action, id) {
  gmPrQueue = gmPrQueue.then(async () => {
    const raw = gmGlobRead()?.gm_prompts;
    if (action === 'boot' && !raw) {
      const canWb = typeof getWorldbookNames === 'function' && typeof createOrReplaceWorldbook === 'function'
        && typeof getGlobalWorldbookNames === 'function' && typeof rebindGlobalWorldbooks === 'function';
      if (!canWb) return;
      const old = await gmPrDetect();
      if (old.length) return;
      const init = { on: true, flavor: 'gemini' };
      await gmPrSync(init);
      if (typeof updateVariablesWith === 'function') {
        await updateVariablesWith(v => {
          const out = { ...v, gm_prompts: init };
          if (typeof gmUpBundle === 'function' && !v.gm_official_updates?.prompts)
            out.gm_official_updates = { ...v.gm_official_updates, prompts: {
              mode: 'smart', version: GM_ENGINE_VERSION, base: gmUpBundle('prompts')
            }};
          return out;
        }, GLOB);
      }
      return true;
    }
    const prior = gmPrRead();
    const u = { ...prior };
    if (['boot', 'flush'].includes(action) && !u.on) return;
    if (action === 'edit') id(u);
    if (action === 'detect' || (action === 'toggle' && !u.on)) {
      const old = await gmPrDetect();
      if (old.length) await gmDlgAlert('这些旧 GM 世界书还开着，会和引擎提示词重复发送，请到世界书里手动关掉\n' + old.join('\n'));
      else if (action === 'detect') await gmDlgAlert('按书名未发现旧 GM 世界书。改过名的书请手动检查。');
      if (action === 'detect') return;
    }
    if (action === 'toggle') u.on = !u.on;
    if (action === 'flavor') u.flavor = id;
    if (action === 'mod') {
      u.mods = { ...u.mods };
      if (u.mods[id]?.off) delete u.mods[id];
      else u.mods[id] = { off: true };
    }
    if (action === 'sync' && !u.on) throw Error('请先开启提示词');
    const save = !['boot', 'sync', 'flush'].includes(action);
    if (save && typeof updateVariablesWith !== 'function') throw Error('酒馆助手缺少全局变量写入接口');
    if (action !== 'edit' && (u.on || prior.on)) await gmPrSync(u);
    if (save) {
      try {
        await updateVariablesWith(v => {
          const out={ ...v, gm_prompts: u };
          if(typeof gmUpBundle==='function' && !v.gm_official_updates?.prompts)
            out.gm_official_updates={...v.gm_official_updates,prompts:{
              mode:'smart',version:GM_ENGINE_VERSION,base:gmUpBundle('prompts')
            }};
          return out;
        }, GLOB);
      } catch (e) {
        if (u.on || prior.on) await gmPrSync(prior);
        throw e;
      }
      if (action === 'edit' && u.on) {
        clearTimeout(gmPrTimer);
        gmPrTimer = setTimeout(() => {gmPrTimer=null;gmPrRun('flush')}, 1000);
      }
      if (action !== 'edit') gmUiRenderSettingsPage();
    }
    if (action === 'sync') await gmDlgAlert('提示词已同步');
    return true;
  }).catch(e => {
    console.warn('[GM引擎] 提示词', e);
    return Promise.resolve(gmDlgAlert('提示词操作失败，请检查世界书绑定。\n' + e.message)).then(() => false);
  });
  return gmPrQueue;
}

// 酒馆在合并各来源前传入本次加载的全局条目。只移除自动书自己的手册。
function gmPrFilterRule({globalLore} = {}) {
  try {
    if (globalThis.__gmRuleNeeded !== false || !Array.isArray(globalLore)) return;
    const g = gmGlobRead();
    if (!g.gm_rule_on_demand || !g.gm_prompts?.on) return;
    const m = gmPrFactory().modules.find(x=>x.id==='rule');
    if (!m) return;
    for (let i=globalLore.length-1;i>=0;i--) {
      const e=globalLore[i];
      if (e?.world===GM_PR_BOOK && e.comment===m.name+GM_PR_SUFFIX) globalLore.splice(i,1);
    }
  } catch(e) { console.warn('[GM引擎] 手册判定失败，保留常驻',e); }
}
