(function () {
  'use strict';


  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));



  // ───────────────────────────── 基础工具 ─────────────────────────────
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function clonePools(pools) {
    const out = {};
    if (!pools) return out;
    for (const k of Object.keys(pools)) out[k] = pools[k];
    return out;
  }
  const PUSH_KEYS = ['char', '双方', '外力', 'user'];
  const PUSH_LABELS = { char: '角色独立', '双方': '双方交集', '外力': '外力', user: '牵动玩家' };
  const DEFAULT_PUSH = { char: 40, '双方': 25, '外力': 20, user: 15 };
  function clonePush(src) {
    const raw = src && typeof src === 'object' ? src : DEFAULT_PUSH;
    const out = {};
    for (const key of PUSH_KEYS) {
      const n = Number(raw[key]);
      out[key] = Number.isFinite(n) ? n : Number(DEFAULT_PUSH[key]);
    }
    return out;
  }
  function sameWeights(a, b) {
    const ka = Object.keys(a || {});
    const kb = Object.keys(b || {});
    if (ka.length !== kb.length) return false;
    for (const k of ka) if (Number(a[k]) !== Number(b[k])) return false;
    return true;
  }
  function clamp(n, lo, hi) {
    number: {
      n = Number(n);
      if (!Number.isFinite(n)) n = 0;
    }
    return Math.max(lo, Math.min(hi, n));
  }
  function weightSum(pools) {
    let s = 0;
    for (const k of Object.keys(pools || {})) {
      const v = Number(pools[k]);
      if (v > 0) s += v;
    }
    return s;
  }
  function poolDef(name) {
    return DATA.pools.find((p) => p.name === name) || null;
  }
  function poolDisplay(name) {
    const p = poolDef(name);
    return p ? p.display : (name === '自定义' ? '灵感池' : name);
  }
  function poolCategory(name) {
    const p = poolDef(name);
    return p ? p.category : '';
  }
  function poolsOfCategory(cat) {
    return DATA.pools.filter((p) => p.category === cat);
  }
  function eventFound(poolName, id) {
    const p = poolDef(poolName);
    if (!p) return null;
    return p.events.find((e) => String(e.id) === String(id)) || null;
  }
  function findTag(name) {
    return DATA.tags.find((t) => t.name === name) || null;
  }
  function eventTagSectionFor(name) {
    const n = String(name || '');
    if (n === '一次性' || n === 'GM授权') return 'special';
    const t = findTag(n);
    if (!t) return 'other';
    if (t.type === '推进方' || n.indexOf('推进方-') === 0) return 'push';
    if (t.type === '尺度' || n.indexOf('尺度-') === 0) return 'scale';
    return 'other';
  }
  function countEventsInCat(cat) {
    return poolsOfCategory(cat).reduce((n, p) => n + p.events.length, 0);
  }
  function defaultWeight(name) {
    return Object.prototype.hasOwnProperty.call(DEF_WEIGHTS, name) ? DEF_WEIGHTS[name] : 10;
  }
  /* 2026-12-22：事件级落地轮数（land）。
     留空 = 不写 land 键（跟随池子）；填 1~20 整数 = 这条事件优先于池子设置。 */
  const EV_LAND_MIN = 1, EV_LAND_MAX = 20;
  function evLandOf(v) {
    if (v === '' || v == null) return null;
    const n = Number(v);
    return (Number.isFinite(n) && Math.floor(n) === n && n >= EV_LAND_MIN && n <= EV_LAND_MAX) ? n : null;
  }
  function evLandChip(v) {
    const n = evLandOf(v);
    return n == null ? '' : '<span class="ev-tag ev-tag-land" title="事件自带落地轮数，优先于池子设置">落地 ' + n + ' 轮</span>';
  }
  function evLandPlaceholder(p) {
    return '跟随池子 · 当前 ' + (p && Number.isFinite(Number(p.land)) ? Number(p.land) : 2) + ' 轮';
  }
  function parseEvLandRaw(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (s === '') return { ok: true, land: null };
    const n = Number(s);
    if (!Number.isFinite(n) || Math.floor(n) !== n || n < EV_LAND_MIN || n > EV_LAND_MAX) {
      return { ok: false, land: null, msg: '落地轮数要填 ' + EV_LAND_MIN + '~' + EV_LAND_MAX + ' 的整数；留空 = 跟随池子' };
    }
    return { ok: true, land: n };
  }
  function tagDefinitionsFor(tags) {
    return (Array.isArray(tags) ? tags : []).map((t) => findTag(t)).filter(Boolean);
  }
  function sampleEventText(ref) {
    const e = ref ? eventFound(ref.pool, ref.id) : null;
    return e ? String(e.t || '') : '';
  }


 const cfg=structuredClone(session.g[GM_R_KEY]),schemes=gmRSchemes(session.g),SCHEME_ORDER=Object.keys(schemes);
 let globalScheme=cfg.scheme;
 const cards={active:{id:'active',name:session.ctx.name,defaultScheme:cfg.cards[session.ctx.key]||null}};
 const saved=gmRSaved(session.tree,session.g);
 const chats={active:{id:'active',kind:session.ctx.key?'single':'group',cardId:'active',label:session.ctx.name,
 custom:saved?.tuned?structuredClone(saved):schemes[saved?.schemeName]?{...structuredClone(schemes[saved.schemeName]),schemeName:saved.schemeName}:null}};
 const sched=session.tree.事件调度||{},quiet=gmQuietLeft(session.tree),pendingPick=globalThis.__gmTurnPick;
 const current=pendingPick||(sched.占用?.剩余>0?sched.占用:quiet?null:sched.本轮锁定);

  const state = {
    chatBlocks: session.ctx.chat && Array.isArray(session.tree.本局屏蔽事件)
      ? structuredClone(session.tree.本局屏蔽事件) : [],
    layout: 'a',
    tab: 'run',
    scene: 'active',
    theme: 'night',
    tabsPos: 'top',


    firstUse: false,
    guide: null,
    paused: false,
    arranged: false,
    roundState: 'running',
    bProbOpen: false,

    runView: 'home',
    storyCollapsed: {},
    storyOutOpen: false,
    storyOutScroll: 0,

    arrangementText: '',
    arrangementFeedback: '',
    arrangementEvent: null,
    mask: '',
    darkOn: true,
    blockedTags: ['不洁系', '虐心系', '竞争者系-NPC方', '竞争者系-PC方'],

    libraryTab: 'browse',
    libraryCat: null,
    libraryPool: null,
    libSearch: '',
    libFilterCat: '',
    libFilterTags: [],
    libEventEdit: null,
    libEventDraft: null,
    uiIdSeq: 0,
    tagSearch: '',
    batchMode: false,
    batchSel: [],
    dynOmakeOpen: false,
    libFromStory: false,

    modal: null,
    scrolls: {}
  };

  // ───────────────────────────── 小工具 ─────────────────────────────
  let lastHint = { msg: '', kind: '' };
  function toast(msg, kind) {
    const el = document.getElementById('toast');
    const text = msg == null ? '' : String(msg);
    kind = kind || '';
    lastHint = { msg: text, kind };
    if (el) { el.textContent = text; el.className = 'show ' + kind; }
    const hint = document.getElementById('titleHint');
    if (hint) {
      hint.textContent = text;
      hint.title = text;
      hint.className = 'title-hint' + (kind ? ' ' + kind : '');
    }
  }

  function currentChat() {
    return chats[state.scene] || chats.active;
  }
  function currentCard() {
    const ch = currentChat();
return session.ctx.key?cards[ch.cardId]:null;
  }
  function currentSceneLabel() {
    return currentChat().label || '';
  }
  function titleInfo() {
    const ch = currentChat();
    const c = cards[ch.cardId];
    return { name: c ? c.name : '', tag: '' };
  }
  function viewKey() {
    if (studio.key()) return studio.key();
    const scene = state.scene;
    if (state.tab === 'run') {
      if (state.runView === 'story') return 'run:story:' + scene;
      if (state.runView === 'dark' || state.runView === 'calendar') return 'run:' + state.runView + ':' + scene;
      return 'run:home:' + state.layout + ':' + scene;
    }
    if (state.tab === 'library') {
      if (state.libraryTab === 'ai') return 'library:ai';
      if (state.libraryTab === 'tags') return 'library:tags:' + state.tagSearch.trim();
      if (state.libEventEdit) return 'library:edit:' + state.libEventEdit.pool + ':' + (state.libEventEdit.id || 'new');
      return 'library:browse:' + (state.libraryCat || '') + ':' + (state.libraryPool || '') +
        ':q=' + state.libSearch.trim() + ':fc=' + state.libFilterCat +
        ':ft=' + state.libFilterTags.slice().sort().join(',');
    }
    return state.tab;
  }

  // 统一提交：先记滚动位置/焦点，改状态并重绘，再把新视图的滚动与输入焦点放回去。
  function apply(mutator, opts) {
    opts = opts || {};
    const oldKey = viewKey();
    const screen = document.getElementById('screen');
    if (screen) state.scrolls[oldKey] = screen.scrollTop;
    /* ★ v1.0.17：内层滚动框（未加入的池 / 添加池弹窗列表）在整体重绘时也要保持位置。
       只在 opts.keepNestedScroll 的动作里记录，搜索过滤等照旧回到顶部。 */
    const nestedScroll = [];
    if (opts.keepNestedScroll) {
      for (const el of document.querySelectorAll('[data-scroll-keep]')) nestedScroll.push([el.dataset.scrollKeep, el.scrollTop]);
    }

    let focus = null;
    const active = document.activeElement;
    if (active && active.dataset && active.dataset.focus) {
      let s = null, e = null;
      try { s = active.selectionStart; e = active.selectionEnd; } catch (err) {}
      focus = { key: active.dataset.focus, s, e };
    }

    mutator();
    renderAll();

    const newKey = viewKey();
    const nextScreen = document.getElementById('screen');
    if (nextScreen) {
      nextScreen.scrollTop = opts.top === true ? 0 : (state.scrolls[newKey] || 0);
    }
    for (const [keepKey, top] of nestedScroll) {
      const el = Array.from(document.querySelectorAll('[data-scroll-keep]')).find((x) => x.dataset.scrollKeep === keepKey);
      if (el) el.scrollTop = top;
    }
    if (focus) {
      const matches = $$('[data-focus]');
      const el = matches.find((x) => x.dataset.focus === focus.key);
      if (el) {
        try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (e2) {} }
        if (focus.s != null && typeof el.setSelectionRange === 'function') {
          try { el.setSelectionRange(focus.s, focus.e); } catch (err) {}
        }
      }
    }
  }

  // ───────────────────────────── 跟卡 / 我的故事数据层 ─────────────────────────────
  function getEffective(chatId) {
    const chat = chats[chatId] || chats[state.scene];
    if (!chat) return { kind: 'none', schemeName: null, pools: {}, push: clonePush(null), pushOn: false, tuned: false, frozen: false };
    if (chat.custom) {
      return {
        kind: 'chat',
        schemeName: chat.custom.schemeName && schemes[chat.custom.schemeName] ? chat.custom.schemeName : null,
        rawSchemeName: chat.custom.schemeName || null,
        pools: chat.custom.pools,
        push: clonePush(chat.custom.push || (chat.custom.schemeName && schemes[chat.custom.schemeName] ? schemes[chat.custom.schemeName].push : null)),
        pushOn: chat.custom.pushOn === true,
        tuned: chat.custom.tuned === true,
        frozen: chat.custom.frozen === true
      };
    }
    if (chat.kind === 'single') {
      const card = cards[chat.cardId];
      if (card && card.defaultScheme && schemes[card.defaultScheme]) {
        return {
          kind: 'card', schemeName: card.defaultScheme, pools: schemes[card.defaultScheme].pools,
           push: clonePush(schemes[card.defaultScheme].push), pushOn: schemes[card.defaultScheme].pushOn === true,
          tuned: false, frozen: false
        };
      }
    }
    if (globalScheme && schemes[globalScheme]) {
      return {
        kind: 'global', schemeName: globalScheme, pools: schemes[globalScheme].pools,
        push: clonePush(schemes[globalScheme].push), pushOn: schemes[globalScheme].pushOn === true, tuned: false, frozen: false
      };
    }
    return { kind: 'none', schemeName: null, pools: {}, push: clonePush(null), pushOn: false, tuned: false, frozen: false };
  }
  function sourceLabel(eff) {
    if (eff.kind === 'card') return '跟随角色卡';
    if (eff.kind === 'global') return '全局默认';
    if (eff.kind === 'chat') {
      if (eff.tuned) return '本聊天专用 · 已微调';
      if (eff.frozen) return '本聊天专用 · 已保留';
      return '本聊天专用';
    }
    return '未配置';
  }
  function storySummary(eff) {
    const scheme = eff.schemeName && schemes[eff.schemeName] ? eff.schemeName : '';
    let src = sourceLabel(eff);
    if (eff.kind === 'none') return { scheme: '未配置', src: '' };
    return { scheme, src };
  }
  function schemeStats(name) {
    const s = schemes[name];
    if (!s) return { pools: 0, total: 0 };
    return { pools: Object.keys(s.pools).length, total: weightSum(s.pools) };
  }
  function cardsUsingScheme(name) {
    return Object.keys(cards).filter((id) => cards[id].defaultScheme === name);
  }
  function ensureChatCustom(chatId) {
    const chat = chats[chatId] || chats[state.scene];
    if (chat.custom) {
      if (!chat.custom.push) {
        const source = chat.custom.schemeName && schemes[chat.custom.schemeName] ? schemes[chat.custom.schemeName].push : null;
        chat.custom.push = clonePush(source);
      }
      if (typeof chat.custom.pushOn !== 'boolean') {
        const source = chat.custom.schemeName && schemes[chat.custom.schemeName] ? schemes[chat.custom.schemeName] : null;
        chat.custom.pushOn = source ? source.pushOn === true : false;
      }
      return chat.custom;
    }
    const eff = getEffective(chat.id);
    chat.custom = {
      schemeName: eff.schemeName || null,
      pools: clonePools(eff.pools),
      push: clonePush(eff.push),
      pushOn: eff.pushOn === true,
      tuned: false,
      frozen: false
    };
    return chat.custom;
  }
  function markChatTuned(chat) {
    chat.custom.tuned = true;
    chat.custom.frozen = false;
  }
  function currentEditCustom() {
    const chat = currentChat();
    const c = ensureChatCustom(chat.id);
    return c;
  }
  function applySchemeToChat(chatId, schemeName) {
    const s = schemes[schemeName];
    if (!s) return false;
    const chat = chats[chatId];
    if (!chat) return false;
    chat.custom = { schemeName, pools: clonePools(s.pools), push: clonePush(s.push), pushOn: s.pushOn === true, tuned: false, frozen: false };
    return true;
  }
  function addPoolToCurrent(poolName) {
    if (!poolDef(poolName)) return false;
    const custom = currentEditCustom();
    if (custom.pools[poolName] == null) custom.pools[poolName] = defaultWeight(poolName);
    markChatTuned(currentChat());
    return true;
  }
  function removePoolFromCurrent(poolName) {
    const custom = currentEditCustom();
    if (custom.pools[poolName] == null) return false;
    delete custom.pools[poolName];
    markChatTuned(currentChat());
    return true;
  }
  function addAllPoolsToCurrent() {
    const custom = currentEditCustom();
    for (const p of DATA.pools) {
      if (custom.pools[p.name] == null) custom.pools[p.name] = defaultWeight(p.name);
    }
    markChatTuned(currentChat());
  }
  // 只改当前名单中可见、已启用且需要调整的池。沿用逐池编辑的本聊天微调路径。
  function equalWeightTargets(pools) {
    return DATA.pools.map(p => p.name).filter(name =>
      Object.hasOwn(pools, name) && Number(pools[name]) > 0 && Number(pools[name]) !== 10);
  }
  function clearCurrentPools() {
    const custom = currentEditCustom();
    custom.pools = {};
    markChatTuned(currentChat());
  }
  // 方案应用是「实时指针」：本聊天 > 本卡 > 全局。
  // 改本卡/全局指针，不会复制或冻结别处的权重；没有本聊天覆盖的聊天会立即跟随。
  function setCardDefault(cardId, schemeName) {
    const card = cards[cardId];
    if (!card) return false;
    if (schemeName && !schemes[schemeName]) return false;
    card.defaultScheme = schemeName || '';
    return true;
  }
  function unbindCard(cardId) {
    const card = cards[cardId];
    if (!card) return false;
    card.defaultScheme = '';
    return true;
  }
  function deleteScheme(name) {
    const s = schemes[name];
    if (!s || s.builtin) return false;
    for (const cardId of cardsUsingScheme(name)) cards[cardId].defaultScheme = '';
    for (const id of Object.keys(chats)) {
      const ch = chats[id];
      if (ch.custom && ch.custom.schemeName === name) ch.custom.schemeName = null;
    }
    if (globalScheme === name) globalScheme = '恋爱向';
    delete schemes[name];
    return true;
  }
  function renamePoolData(oldName, newName) {
    const p = poolDef(oldName);
    if (!p) return false;
    studio.movePool(oldName,newName);
    (cfg.poolChanges??=[]).push([oldName,newName]);p.name = newName;
    p.display = newName;
    for (const s of Object.values(schemes)) {
      if (s.pools && Object.prototype.hasOwnProperty.call(s.pools, oldName)) {
        s.pools[newName] = s.pools[oldName];
        delete s.pools[oldName];
      }
    }
    for (const ch of Object.values(chats)) {
      if (ch.custom && ch.custom.pools && Object.prototype.hasOwnProperty.call(ch.custom.pools, oldName)) {
        ch.custom.pools[newName] = ch.custom.pools[oldName];
        delete ch.custom.pools[oldName];
      }
    }
    if (state.libraryPool === oldName) state.libraryPool = newName;
    if (state.arrangementEvent && state.arrangementEvent.pool === oldName) state.arrangementEvent.pool = newName;
    return true;
  }
  function removalNotice(names) {
    const affected=[];
    function include(label,pools){
      const list=names.filter(n=>Object.hasOwn(pools||{},n));
      if(list.length)affected.push(esc(label)+' · '+list.map(esc).join('、'));
    }
    for(const s of Object.values(schemes))include('「'+s.name+'」',s.pools);
    if(currentChat().custom?.tuned)include('当前聊天微调',currentChat().custom.pools);
    return '<div class="impact danger">'+(affected.length?'以下名单会移除这些池<br>'+affected.join('<br>')+'<br>':'')+
      '删除对所有角色和聊天生效。其他聊天的微调名单也会移除这些池。新建同名池后，需要在「我的故事」里手动加回。</div>';
  }
  function deletePoolData(poolName) {
    const p = poolDef(poolName);
    if (!p) return false;
    DATA.pools = DATA.pools.filter((x) => x !== p);
    for (const s of Object.values(schemes)) {
      if (s.pools) delete s.pools[poolName];
    }
    for (const ch of Object.values(chats)) {
      if (ch.custom && ch.custom.pools) delete ch.custom.pools[poolName];
    }
    studio.movePool(poolName,'');
    (cfg.poolChanges??=[]).push([poolName,'']);if (state.libraryPool === poolName) state.libraryPool = null;
    if (state.arrangementEvent && state.arrangementEvent.pool === poolName) state.arrangementEvent = null;
    if (state.libEventEdit && state.libEventEdit.pool === poolName) {
      state.libEventEdit = null;
      state.libEventDraft = null;
    }
    return true;
  }
  function schemeDiff(aPools, bPools) {
    const a = aPools || {};
    const b = bPools || {};
    const added = Object.keys(b).filter((k) => a[k] == null);
    const removed = Object.keys(a).filter((k) => b[k] == null);
    const changed = Object.keys(b).filter((k) => a[k] != null && Number(a[k]) !== Number(b[k]));
    return { added, removed, changed };
  }


 function roundEventRef(){return current?{pool:current.桶||current.bucket||'临时安排',id:current.id}:null}
 function roundStatusText(){return current?poolDisplay(roundEventRef().pool)+(pendingPick?' · 生成中':current.剩余?' · 剩 '+current.剩余+' 轮':' · 上一楼'):quiet?'余韵 · 剩 '+quiet+' 轮':'空轮'}

  function renderAll() {

    renderStage();
  }


  function productBarHtml() {
    return '<div class="productbar">' +
      '<span class="product-name">共梦 · 事件调度台</span>' +
      (gmUiLoader()?'<button type="button" class="product-ver" data-act="engineCheck" title="检查引擎更新">v'+GM_ENGINE_VERSION+' '+gmVersionLabel()+'</button>':'<span class="product-ver">v'+GM_ENGINE_VERSION+'</span>') +
      (gmLoaderRemind()?'<button type="button" class="product-ver" data-act="loaderHelp" title="加载器有新版">升级加载器</button>':'') +
      '<span class="spacer"></span>' +
      '<button type="button" class="close-x" data-act="closePanel" title="关闭面板" aria-label="关闭面板">×</button>' +
      '</div>';
  }

  function titlebarHtml() {
    const info = titleInfo();
    const isHome = state.tab === 'run' && state.runView === 'home';
    const showRunControls = isHome;
    const faqBtn = '<button type="button" class="home-faq" data-act="openHelp" data-guide="run" data-help-return="run" aria-label="打开跑团常见FAQ" aria-haspopup="dialog">常见FAQ</button>';
    let right = '';
    if (showRunControls) {
      const off = !studio.engine();
      if (off || state.layout === 'a') {
        const muted = off || state.paused ? ' paused' : '';
        right = faqBtn + '<span class="status-run' + muted + '">' +
          '<span class="dot' + muted + '"></span>' +
          (off ? '已关闭' : state.paused ? '已暂停' : '运行中') + '</span>';
      } else {
        right = faqBtn + '<button type="button" class="btn pause-btn' + (state.paused ? ' paused' : '') + '" data-act="togglePause">' +
          (state.paused ? '恢复' : '暂停') + '</button>';
      }
    }
    return '<div class="titlebar">' +
      '<div class="chat-title" title="' + esc(info.name) + '" aria-label="标题（只读）">' +
        '<span class="chat-name">' + esc(info.name) + '</span>' +
        (info.tag ? '<span class="chat-tag">' + esc(info.tag) + '</span>' : '') +
      '</div>' +
      '<span id="titleHint" class="title-hint' + (lastHint.kind ? ' ' + lastHint.kind : '') + '"' + (lastHint.msg ? ' title="' + esc(lastHint.msg) + '"' : '') + '>' + esc(lastHint.msg) + '</span>' +
      '<div class="titlebar-right">' + right + '</div>' +
      '</div>';
  }

  const TABS = [['run', '跑团'], ['library', '事件库'], ['prompt', '提示词'], ['settings', '设置']];
  /* 没进入聊天时面板仍打开（全局内容照常可用）；跑团首页顶部给一条轻提示，避免聊天级按钮点了没反馈。 */
  const NO_CHAT = !(session.ctx && session.ctx.chat);
  function tabsHtml() {
    return '<nav class="tabs' + (state.tabsPos === 'bottom' ? ' bottom' : '') + '" role="tablist" aria-label="页面">' +
      TABS.map(([id, name]) => '<button type="button" class="tab' + (state.tab === id ? ' on' : '') + '" data-act="goTab" data-tab="' + id + '" role="tab" aria-selected="' + (state.tab === id) + '">' + name + (id === 'settings' && studio.rxMissing?.() ? '<span class="tab-dot" title="消息美化正则还没安装" aria-label="消息美化正则还没安装"></span>' : '') + '</button>').join('') +
      '</nav>';
  }


  function renderStage() {
 studio.begin();
 /* v0.99.20：桌面端不再切页跳宽度 —— 全部 390px，只有「事件库-浏览」保留 1280px。 */
 session.width(state.tab==='library'?({browse:1280,ai:500}[state.libraryTab]||390):390);
    const stage = document.getElementById('stage');
    if (!stage) return;
const overlay=state.modal?'<div class="overlay">'+modalHtml()+'</div>':'';
    stage.innerHTML =
      '<div id="frame" data-library="' + state.libraryTab + '" data-theme="' + state.theme + '" data-layout="' + state.layout + '" data-tabs="' + state.tabsPos + '" data-tab="' + state.tab + '">' +
        productBarHtml() +
        titlebarHtml() +
        (state.tabsPos === 'top' ? tabsHtml() : '') +
        '<div class="body">' +
          '<section id="screen" tabindex="-1">' + screenHtml() + '</section>' +
          '<div id="overlayRoot" class="' + ((state.modal) ? 'open' : '') + '">' + overlay + '</div>' +
        '</div>' +
        (state.tabsPos === 'bottom' ? tabsHtml() : '') +
        (state.guide ? guideHtml() : '') +
      '</div>';
    session.setOrbHidden?.(true);

  }

  function screenHtml() {
    const subview=studio.child(); if(subview) return subview;
    if (state.tab === 'run') {
      if (state.runView === 'story') return storyHtml();
      if (state.runView === 'dark') return studio.dark();
      if (state.runView === 'calendar') return studio.calendar();
      return (NO_CHAT ? '<div class="nochat-banner">还没进入聊天：事件库、提示词、设置与全局方案可以正常用；抽签、注入、锁定、暂停与暗线等聊天内操作，请进入聊天后再试。</div>' : '') + homeHtml();
    }
    if (state.tab === 'library') return libraryScreenHtml();
    if (state.tab === 'prompt') return studio.prompts();
    if (state.tab === 'settings') return studio.settings();
    return homeHtml();
  }

  // ───────────────────────────── 首页 ─────────────────────────────
  function homeHtml() {
    return homeAHtml();
  }
  function storyValueParts() {
    return storySummary(getEffective(state.scene));
  }
  function storyValueSpans(parts) {
    let out = '';
    if (parts.scheme) out += '<span class="s1">' + esc(parts.scheme) + '</span>';
    if (parts.src) out += '<span class="s2">' + esc(parts.src) + '</span>';
    return out;
  }
  function usageLine(parts) {
    if (!parts) return '未配置';
    if (parts.scheme === '未配置' && !parts.src) return '未配置';
    const bits = [];
    if (parts.scheme) bits.push(parts.scheme);
    if (parts.src) bits.push(parts.src);
    return bits.join(' · ') || '未配置';
  }
  function homeAHtml() {
    return '<div class="home-a">' + (studio.engine()?'':'<div class="notice warn">引擎已关闭 · 可在设置中重新开启</div>') +
      homeProbCardHtml() +
      tempInlineHtml({ inlineMask: true }) +
      '<div class="a-list">' +
        '<button type="button" class="a-row" data-act="openRound" aria-expanded="'+!!state.roundOpen+'">' +
          '<span class="a-row-label">本轮</span><span class="a-row-value"><span class="s1">' + esc(studio.roundLabel()) + '</span><span class="chev">' + (state.roundOpen?'▴':'▾')+'</span></span>' +
        '</button>' +
        studio.roundBody() + '<div class="a-row is-static a-dark-row">' +
          '<span class="a-row-label">暗线</span>' +
          '<span class="a-row-value">' +
            '<button type="button" class="a-dark-open" data-act="openDark">' + studio.darkLabel() + '<span class="chev">›</span></button>' +
            '<button type="button" class="btn sm a-push-btn' + (state.darkOn ? ' on' : '') + '" data-act="toggleDark" aria-pressed="' + (state.darkOn ? 'true' : 'false') + '" title="全局设置 · 与提示词页同步">' + (state.darkOn ? '开' : '关') + '</button>' +
          '</span>' +
        '</div>' +
      studio.dashboard() + '</div>' +
      studio.calLink() +
      homeStoryCardHtml() +
      blockedTagsCardHtml() +
    '</div>';
  }
  function homeProbCardHtml() {
    const prob = Number(currentChat().prob) || 0;
    return '<section class="a-prob-card" aria-label="抽签概率">' +
      '<div class="a-module-head">' +
        '<span class="a-module-title">抽签概率</span><span class="a-module-note">每轮多大几率注入一个事件</span>' +
      '</div>' +
      '<div class="a-prob-controls">' +
        '<input type="range" class="a-prob-range" style="--p:' + prob + '%" min="0" max="100" step="1" value="' + prob + '" data-input="prob" aria-label="抽签概率">' +
        '<span class="a-prob-value" data-prob-label>' + prob + '%</span>' +
        '<button type="button" class="btn sm a-pause-btn' + (state.paused ? ' paused' : '') + '" data-act="togglePause">' + (state.paused ? '恢复' : '暂停') + '</button>' +
      '</div>' +
    '</section>';
  }
  function homeStoryCardHtml() {
    const eff = getEffective(state.scene);
    const parts = storySummary(eff);
    return '<button type="button" class="a-story-card" data-act="openStory">' +
      '<span class="a-story-card-main">' +
        '<span class="a-story-title">我的故事</span>' +
        '<span class="a-story-current">当前使用：<b>' + esc(usageLine(parts)) + '</b></span>' +
        '<span class="a-story-note">点进去调整参与池与权重</span>' +
      '</span>' +
      '<span class="chev">›</span>' +
    '</button>';
  }
  function setChatBlock(item, block) {
    if (!session.ctx.chat || session.ctx.stamp !== gmRContext().stamp || session.failed) {
      toast('请在当前聊天重新打开面板', 'warn');
      return;
    }
    apply(() => {
      state.chatBlocks = state.chatBlocks.filter(x => x.key !== item.key);
      if (block) state.chatBlocks.unshift(item);
    });
    toast(block ? '已屏蔽，可在下方「本局屏蔽」恢复' : '已解除本局屏蔽');
  }

  function chatBlockListHtml() {
    if (!session.ctx.chat) return '';
    const list = state.chatBlocks;
    return '<div class="xline"><button type="button" class="btn sm" data-act="chatBlockList" aria-expanded="' +
      !!state.chatBlockOpen + '">本局屏蔽（' + list.length + '）' + (state.chatBlockOpen?' ▴':' ▾') + '</button>' +
      (state.chatBlockOpen ? (list.length ? list.map((x,i) =>
        '<div class="xline"><div class="xrow"><strong class="xtext">' + esc(x.pool) +
        '</strong><button type="button" class="btn sm" data-act="chatBlockRestore" data-index="' + i +
        '">恢复</button></div><div class="xtext">' + esc(x.t || x.id) + '</div></div>').join('') :
        '<div class="xnote">展开上方「本轮」，可以屏蔽不想再抽到的事件。只影响当前聊天。</div>') : '') + '</div>';
  }

  function blockedTagsCardHtml() {
    const list = Array.isArray(state.blockedTags) ? state.blockedTags : [];
    const chips = list.length
      ? list.map((name) => '<span class="block-chip">' + esc(name) +
          '<button type="button" class="block-chip-x" data-act="blockedTagRemove" data-tag="' + esc(name) + '" aria-label="解除屏蔽 ' + esc(name) + '">×</button>' +
        '</span>').join('')
      : '<span class="note">当前不屏蔽任何标签。</span>';
    const options = DATA.tags.filter((t) =>
      t && !list.includes(t.name) && t.name !== '一次性' && t.type !== '尺度' && t.type !== '尾部'
    ).map((t) => '<option value="' + esc(t.name) + '">' + esc(t.name) + '</option>').join('');
    return '<section class="a-blocked-card" aria-label="屏蔽词与屏蔽标签">' +
      '<div class="a-module-head">' +
        '<span class="a-module-title">屏蔽</span><span class="a-module-note">换卡、开新聊天后仍生效</span>' +
      '</div>' +
      '<label class="a-mask-row">' +
        '<span class="a-mask-label">屏蔽词 · 全局</span>' +
        '<input class="input a-mask-input" type="text" data-input="maskText" value="' + esc(state.mask) + '" placeholder="事件正文含这些词就不抽（逗号或换行分隔）" aria-label="屏蔽词" title="对所有抽签生效">' +
      '</label>' +
      '<div class="a-block-sub">屏蔽标签 · 全局</div>' +
      '<div class="block-chips">' + chips + '</div>' +
      '<select class="input a-blocked-select" data-change="blockedTagAdd" aria-label="添加屏蔽标签">' +
        '<option value="">' + (options ? '+ 添加屏蔽标签…' : '（没有可加的标签了）') + '</option>' + options +
      '</select>' + chatBlockListHtml() +
    '</section>';
  }

  function schemeDescription(name) {
    if (name === '恋爱向') return '出厂预设 · 慢热的日常与关系推进';
    if (name === '一般向') return '探索、经营与日常穿插';
return '自定义方案';
  }
  function firstUseHtml() {
    const statsRomance = schemeStats('恋爱向');
    const statsGeneral = schemeStats('一般向');

      return '<div class="firstuse">' +
        '<div class="fu-kicker">首次使用</div>' +
        '<h1 class="fu-title">先选一个开局方向</h1>' +
        '<p class="fu-desc">选好后记为全局默认，换聊天不再重选；当前聊天已有自己的方案时不会被覆盖。之后可在「我的故事」里逐池调整。</p>' +
        '<div class="fu-presets">' +
          '<button type="button" class="fu-preset" data-act="quickStart" data-scheme="恋爱向">' +
            '<span class="fu-preset-head"><span class="fu-preset-name">恋爱向</span><span class="fu-preset-meta">' + statsRomance.pools + ' 池 · 自带预设</span></span>' +
            '<span class="fu-preset-desc">' + esc(schemeDescription('恋爱向')) + '</span><span class="chev">›</span>' +
          '</button>' +
          '<button type="button" class="fu-preset" data-act="quickStart" data-scheme="一般向">' +
            '<span class="fu-preset-head"><span class="fu-preset-name">一般向</span><span class="fu-preset-meta">' + statsGeneral.pools + ' 池 · 自带预设</span></span>' +
            '<span class="fu-preset-desc">' + esc(schemeDescription('一般向')) + '</span><span class="chev">›</span>' +
          '</button>' +
        '</div>' +
        '<div class="fu-api"><span class="fu-api-note">写手 API 配置（可跳过）</span><button type="button" class="link-btn" data-act="apiConfig">去配置 / 跳过</button></div>' +
      '</div>';

  }

  // ───────────────────────────── 本轮 / 暗线 / 日历 ─────────────────────────────
  function storyHtml() {
    const chat = currentChat();
    const eff = getEffective(chat.id);
    const card = currentCard();
    const schemeName = eff.schemeName;
    const scheme = schemeName ? schemes[schemeName] : null;
    const cardDefaultName = card && card.defaultScheme && schemes[card.defaultScheme] ? card.defaultScheme : '';
    const hasCardDefault = !!cardDefaultName;
    const hasChatCustom = !!chat.custom;
    const fallbackLabel = hasCardDefault ? '角色卡默认' : ((globalScheme && schemes[globalScheme]) ? '全局默认' : '');
    const canRestore = !!(hasChatCustom && fallbackLabel);
    const prob = Number(chat.prob) || 0;
    const pools = eff.pools || {};
    const poolNames = Object.keys(pools).filter((n) => pools[n] != null);
    const total = weightSum(pools);
    const totalPools = poolNames.length;
    const canEqualize = session.ctx.chat && equalWeightTargets(pools).length > 0;
    const pushWeights = clonePush(eff.push);
    const pushOn = eff.pushOn === true;
    const pushTotal = PUSH_KEYS.reduce((n, k) => n + (Number(pushWeights[k]) || 0), 0);

    // ── 当前使用 ──
    const schemeDisplay = schemeName || '未命名方案';
    let usageText;
    if (eff.kind === 'card') usageText = '跟随角色卡 · ' + schemeDisplay;
    else if (eff.kind === 'global') usageText = '全局默认 · ' + schemeDisplay;
    else if (eff.kind === 'chat') usageText = '本聊天专用 · ' + schemeDisplay + (eff.tuned ? ' · 已微调' : (eff.frozen ? ' · 已保留' : ''));
    else usageText = '未配置';
    const usageNote = eff.kind === 'card'
      ? '当前在跟随这张角色卡的默认方案。你在这里改任何一格，都会先变成「本聊天专用」，不会改角色卡默认。'
      : eff.kind === 'chat'
        ? '这些设置只属于当前聊天，不会写回角色卡默认或全局默认。' + (fallbackLabel ? '恢复跟随会回到' + fallbackLabel + '。' : '')
        : eff.kind === 'global'
          ? '当前跟随全局默认；改这里会先变成「本聊天专用」，不会改全局默认。'
          : '还没有可用的名单或方案。';

    // ── 方案区 ──
    const namedSchemes = SCHEME_ORDER.filter((n) => schemes[n]);
    const schemeOption = (n, sel) => '<option value="' + esc(n) + '"' + (sel ? ' selected' : '') + '>' + esc(n) + (schemes[n].builtin ? '（内置）' : '') + '</option>';
    const globalSchemeOptions = namedSchemes.map((n) => schemeOption(n, globalScheme === n)).join('');
    const cardSchemeOptions = '<option value="">未设置 · 跟随全局</option>' + namedSchemes.map((n) => schemeOption(n, cardDefaultName === n)).join('');
    const chatSchemeOptions = '<option value="">未设置 · 跟随本卡</option>' +
      (hasChatCustom
        ? '<option value="__custom__" selected>本聊天专用' + (schemeName ? ' · ' + esc(schemeName) : '') + (eff.tuned ? ' · 已微调' : (eff.frozen ? ' · 已保留' : '')) + '</option>'
        : '') +
      namedSchemes.map((n) => schemeOption(n, false)).join('');
    const saveDisabled = !scheme || scheme.builtin;
    const deleteDisabled = !scheme || scheme.builtin;

    const outPools = DATA.pools.filter((p) => pools[p.name] == null);
    // ── 参与池与权重：旧版那种直接列出来的权重行（不再按大类折叠） ──
    const flatRowsHtml = () => {
      let html = '';
      for (const p of DATA.pools) {
        if (pools[p.name] == null) continue;
        const w = Number(pools[p.name]) || 0;
        const pct = total > 0 && w > 0 ? '≈ ' + (w / total * prob).toFixed(1) + '%' : (w > 0 ? '—' : '0%');
        html += '<div class="wrow">' +
          '<button type="button" class="wrow-text wrow-jump" data-act="storyOpenPool" data-pool="' + esc(p.name) + '" title="点此跳转到事件库「' + esc(p.display) + '」查看或删改事件">' +
            '<span class="wrow-name-line"><span class="wrow-name">' + esc(p.display) + '</span><span class="wrow-count">' + p.events.length + ' 条</span><span class="wrow-chev" aria-hidden="true">›</span></span>' +
            (p.intro ? '<span class="wrow-intro">' + esc(p.intro) + '</span>' : '') +
          '</button>' +
          '<div class="wrow-weight">' +
            '<input class="input weight-input" type="number" min="0" max="60" step="1" value="' + w + '" data-change="weight" data-pool="' + esc(p.name) + '" aria-label="' + esc(p.display) + ' 权重" title="权重">' +
            '<span class="weight-prob">' + pct + '</span>' +
          '</div>' +
          '<button type="button" class="remove-pool" data-act="removePool" data-pool="' + esc(p.name) + '" title="从当前名单移出；可在下方未加入的池里加回">移出</button>' +
        '</div>';
      }
      return html;
    };
    const outBlockHtml = () => {
      if (!outPools.length) return '';
      let outRows = '';
      for (const p of outPools) {
        outRows += '<div class="wrow wrow-out" data-out-pool="' + esc(p.name) + '">' +
          '<button type="button" class="wrow-text wrow-jump" data-act="storyOpenPool" data-pool="' + esc(p.name) + '" title="点此跳转到事件库「' + esc(p.display) + '」查看或删改事件">' +
            '<span class="wrow-name-line"><span class="wrow-name">' + esc(p.display) + '</span><span class="wrow-count">' + p.events.length + ' 条</span><span class="wrow-chev" aria-hidden="true">›</span></span>' +
            (p.intro ? '<span class="wrow-intro">' + esc(p.intro) + '</span>' : '') +
          '</button>' +
          '<button type="button" class="story-out-add" data-act="addPoolFromStoryOut" data-pool="' + esc(p.name) + '" title="加入当前名单">加入</button>' +
        '</div>';
      }
      return '<div class="story-out">' +
        '<button type="button" class="story-out-toggle" data-act="toggleStoryOut" aria-expanded="' + (state.storyOutOpen ? 'true' : 'false') + '">' +
          '<span class="story-out-arrow">' + (state.storyOutOpen ? '▾' : '▸') + '</span>' +
          '<span class="story-out-title">未加入的池</span>' +
          '<span class="story-out-count">' + outPools.length + ' 个</span>' +
          '<span class="story-out-hint">' + (state.storyOutOpen ? '点「加入」可回来' : '点开展开') + '</span>' +
        '</button>' +
        (state.storyOutOpen ? '<div class="story-out-list" data-scroll-keep="story-out">' + outRows + '</div>' : '') +
      '</div>';
    };

    const noConfig = eff.kind === 'none';
    const emptyList = !noConfig && totalPools === 0;
    return '<div class="story-page">' +
      '<div class="subhead">' +
        '<button type="button" class="btn ghost backbtn" data-act="gotoHome">← 跑团</button>' +
        '<span class="r17-titleline"><span class="subhead-title">我的故事</span><button type="button" class="r17-help" data-act="openHelp" data-guide="story" data-help-return="story" aria-label="我的故事使用帮助" aria-haspopup="dialog" title="我的故事使用帮助"></button></span>' +
      '</div>' +
      '<div class="block story-old-block">' +
        '<div class="story-old-line">' +
          '<span class="story-old-kicker">当前生效</span>' +
          '<b class="story-old-name">' + esc(usageText) + '</b>' + studio.jump() +
        '</div>' +
        '<div class="note story-old-note">' + esc(usageNote) + '</div>' +
        '<div class="whead story-weight-head">' +
          '<div class="whead-main"><div class="whead-title">参与池与权重</div><div class="whead-note">' + totalPools + ' 池 · 权重合计 ' + total + ' · 按当前抽签概率 ' + prob + '% 估算基础概率</div></div>' +
          '<div class="whead-actions btn-row">' +
            '<button type="button" class="btn sm" data-act="addAllPools">全部加入</button>' +
            '<button type="button" class="btn sm" data-act="equalizePools" title="仅把本聊天已启用的池调至 10，保留零权重和未加入的池"' + (canEqualize ? '' : ' disabled') + '>全部均权</button>' +
            '<button type="button" class="btn sm" data-act="clearPools">清空名单</button>' +
            '<button type="button" class="btn sm" data-act="addPoolAsk">添加池</button>' +
          '</div>' +
        '</div>' +
        '<div class="story-decay">' +
          '<span class="story-push-title">自然降权 · 全局</span>' +
          '<span class="decay-switch">' +
            '<button type="button" class="btn sm story-push-toggle' + (cfg.adaptiveDecay !== false ? ' on' : '') + '" data-act="toggleDecay" data-focus="decay-toggle" aria-label="自然降权" aria-pressed="' + (cfg.adaptiveDecay !== false) + '"' + (cfg.adaptiveDecay === false ? ' aria-describedby="r17DecayHint"' : '') + '>' + (cfg.adaptiveDecay !== false ? '开' : '关') + '</button>' +
          '</span>' +
          (cfg.adaptiveDecay === false ? '<p class="decay-hint" id="r17DecayHint" role="status"><span>开启后可以让抽过的池下次减少抽到的几率，持续3抽</span></p>' : '') +
        '</div>' +
        studio.aiNotice() + '<div class="note story-old-note">改数字 / 加减池自动保存生效；0 仍留在名单里但不参与概率。</div>' +
        (noConfig ? '<div class="notice" style="margin-top:10px">还没配置：先选方案，或添加池；没有名单时抽签不会抽到事件。</div>' :
          emptyList ? '<div class="notice warn" style="margin-top:10px">名单为空：你清空过名单，抽签不会抽到任何事件。' + (canRestore ? ' 可在下方「方案应用」里恢复跟随' + esc(fallbackLabel) + '。' : '') + '</div>' :
          flatRowsHtml()) +
        outBlockHtml() +
      '</div>' +

      '<section class="block story-push-block" aria-label="空轮推进方">' +
        '<div class="story-push-head">' +
          '<span class="story-push-title">空轮推进方</span>' +
          '<button type="button" class="btn sm story-push-toggle' + (pushOn ? ' on' : '') + '" data-act="togglePush" aria-pressed="' + (pushOn ? 'true' : 'false') + '" title="默认关闭；打开后可调四项权重；开关与权重都随本聊天 / 方案保存">' + (pushOn ? '开' : '关') + '</button>' +
        '</div>' +
        '<div class="story-push-note">没抽到事件时，由谁来推动剧情' + (pushOn ? ' · 合计 ' + pushTotal : '') + '</div>' +
        (pushOn
          ? '<div class="story-push-rows">' +
              PUSH_KEYS.map((k) => {
                const pw = Number(pushWeights[k]) || 0;
                const rawPct = pushTotal > 0 ? pw / pushTotal * 100 : 0;
                const pct = pushTotal > 0 ? (Math.abs(rawPct - Math.round(rawPct)) < 0.05 ? Math.round(rawPct) + '%' : rawPct.toFixed(1) + '%') : '—';
                return '<label class="story-push-row"><span class="story-push-label">' + esc(PUSH_LABELS[k]) + '</span>' +
                  '<input class="input story-push-input" type="number" min="0" max="100" step="1" value="' + esc(pushWeights[k]) + '" data-change="pushWeight" data-key="' + esc(k) + '" aria-label="' + esc(PUSH_LABELS[k]) + ' 权重" title="权重">' +
                  '<span class="story-push-prob">' + pct + '</span>' +
                '</label>';
              }).join('') +
            '</div>' +
            '<div class="note story-push-help">开关与权重都随当前这份名单；保存方案时一起存下。打开后改动算本聊天微调。</div>'
          : '<div class="note story-push-help">默认关闭。打开后会展开四项权重；开关与权重都随方案保存。</div>') +
      '</section>' +

      studio.quietPanel() + '<section class="block story-save-block" aria-label="保存方案">' +
        '<div class="story-section-head"><span class="story-section-title">保存方案</span>' +
          (scheme ? '<span class="story-save-name">' + esc(schemeName) + (scheme.builtin ? ' · 内置' : '') + '</span>' : '<span class="story-save-name">还没有命名方案</span>') +
        '</div>' +
        '<div class="note story-save-help">' +
          (scheme && scheme.builtin ? '内置方案不能覆盖；可另存为自己的方案。' : '保存会覆盖同名方案，正在应用它的全局 / 角色卡 / 聊天会立即跟着变；要换哪一层用它，去下面的「方案应用」选。') +
        '</div>' +
        '<div class="btn-row story-save-actions">' +
          '<button type="button" class="btn" data-act="schemeSaveAsAsk">另存为</button>' +
          '<button type="button" class="btn" data-act="schemeSaveAsk" ' + (saveDisabled ? 'disabled title="内置方案不可覆盖，请用另存为"' : '') + '>保存</button>' +
          '<button type="button" class="btn" data-act="schemeRestore">还原</button>' +
          '<button type="button" class="btn ghost" data-act="schemeDeleteAsk" ' + (deleteDisabled ? 'disabled title="内置方案不可删除"' : '') + '>删除</button>' +
        '</div>' +
      '</section>' +

      '<section class="block story-apply-block" aria-label="方案应用">' +
        '<div class="story-section-head"><span class="story-section-title">方案应用</span>' +
          '<span class="story-apply-priority">本聊天 &gt; 角色卡 &gt; 全局</span></div>' +
        '<div class="note story-apply-help">这里只决定各层用哪个方案；直接改名单请回到上面的「我的故事」。改角色卡 / 全局会立即影响正在跟随它们的聊天。</div>' +
        '<div class="apply-row">' +
          '<label class="apply-label" for="applyGlobal">全局</label>' +
          '<select class="input select apply-select" id="applyGlobal" data-change="globalScheme" aria-label="全局默认方案">' + globalSchemeOptions + '</select>' +
          '<div class="apply-note">全局最后兜底：没有角色卡默认、也没有本聊天专用时用它。</div>' +
        '</div>' +
(card?'<div class="apply-row">'+
          '<label class="apply-label" for="applyCard">角色卡' + (card ? ' · ' + esc(card.name) : '') + '</label>' +
          '<select class="input select apply-select" id="applyCard" data-change="cardScheme" aria-label="角色卡默认方案">' + cardSchemeOptions + '</select>' +
          '<div class="apply-note">比全局优先；所有没有本聊天专用的这张卡聊天都会立刻跟着它。</div>' +
'</div>':'')+
        '<div class="apply-row apply-row-chat">' +
          '<div class="apply-head"><label class="apply-label" for="applyChat">聊天</label>' +
            (canRestore ? '<button type="button" class="btn ghost sm" data-act="restoreFollow">恢复跟随</button>' : '') +
          '</div>' +
          '<select class="input select apply-select" id="applyChat" data-change="storyScheme" aria-label="本聊天方案">' + chatSchemeOptions + '</select>' +
          '<div class="apply-note">最优先，默认留空；留空时跟随角色卡。改上面的名单会自动成为本聊天专用。</div>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  // ───────────────────────────── 临时安排 ─────────────────────────────
  function tempStatusText() {
if(state.arrangementFeedback==='locked')return '已锁定';if(state.arranged)return '已安排';
    if (state.arrangementFeedback === 'preview') return '预览';
    if (state.arrangementFeedback === 'locked') return '已锁定';
    if (state.arrangementFeedback === 'saved') return '已存库';
    if (state.arrangementFeedback === 'cleared') return '已清空';
    return '待填写';
  }
  function tempFeedbackNote() {
    if(state.arrangementFeedback==='locked')return '已锁定下一轮，清空后可另行安排。';if(state.arranged)return '已注入下一轮安排；内容仍留在框里。';
    if (state.arrangementFeedback === 'preview') return '已存入抽签槽，点注入才会安排。';
    if (state.arrangementFeedback === 'locked') return '已锁定并填入。还可以继续编辑，再点「注入」。';
    if (state.arrangementFeedback === 'saved') return '已存入灵感池（自定义）。';
    if (state.arrangementFeedback === 'cleared') return '已清空抽签槽与下一轮安排。';
    return '可以把下一轮想演的安排写在这里；框为空时点「注入」等于取消安排。';
  }
  function tempInlineHtml(opts) {
    opts = opts || {};
    const inlineMask = opts.inlineMask === true;
    const status = tempStatusText();
    return '<section class="temp-inline" aria-label="下一轮临时安排">' +
      '<div class="temp-inline-head">' +
        '<div class="temp-inline-title"><span class="temp-kicker">下一轮</span><span class="temp-name">临时安排</span>' +
          '<span class="badge ' + (state.arranged ? 'acc' : '') + '">' + esc(status) + '</span></div>' +
        (inlineMask
          ? '<span class="temp-inline-tip">抽签只看，注入才生效</span>'
          : '<button type="button" class="btn sm ghost" data-act="maskAsk">屏蔽词…</button>') +
      '</div>' +
      '<textarea class="input temp-inline-text" data-input="tempText" rows="4" placeholder="写下下一轮想看到的安排；留空时注入 = 取消安排" aria-label="下一轮临时安排">' + esc(state.arrangementText) + '</textarea>' +
      '<div class="temp-inline-actions">' +
        '<button type="button" class="btn primary" data-act="tempPreview" title="只填进框里，不自动生效">抽签</button>' +
        '<button type="button" class="btn sec" data-act="tempInject">注入</button>' +
        '<button type="button" class="btn" data-act="tempLock">锁定</button>' +
        '<button type="button" class="btn ghost" data-act="tempClear">清空</button>' +
      '</div>' +
      '<div class="temp-inline-foot">' +
        '<div class="note temp-inline-note">' + esc(tempFeedbackNote()) + '</div>' +
        '<button type="button" class="btn sm ghost temp-save-btn" data-act="tempSaveInspiration" title="把框里的内容存进灵感池">存灵感</button>' +
      '</div>' +
    '</section>';
  }

  // 临时安排动作（由点击/输入处理共享）

 let savedSlotText='';
 function refreshSlot(){
  const d=gmRead()?.事件调度||{},force=d.强制注入;
  state.arranged=!!force&&!force.已用;state.arrangementFeedback=force?.锁死?'locked':force?'':d.抽签槽?'preview':'';
  savedSlotText=state.arrangementText=force?.t||d.抽签槽?.t||'';
 }
 async function perform(fn){
  if(session.busy||session.failed)return;
  session.busy=true;
  try{
    await gmRQueue;
    if(session.closed||session.failed||gmRContext().stamp!==session.ctx.stamp)return;
    const d=session.panel.ownerDocument;
    if(!d.getElementById('gmplug-force'))gmUiShowTab(1);
    const ta=d.getElementById('gmplug-force');
    if(!ta)throw Error('临时安排框未就绪');
    ta.value=state.arrangementText;
    await fn();
    if(session.closed)return;
    if(fn===gmP1ToLib)await session.reload({tempDraft:state.arrangementText});
    else apply(refreshSlot);
  }catch(e){toast(e.message,'warn')}finally{session.busy=false}
 }
 const tempPreview=()=>state.paused||!studio.engine()?toast('请恢复抽签并开启引擎','warn'):perform(gmP1Roll);
 const tempLock=()=>perform(gmP1Lock),tempInject=()=>perform(gmP1Inject),tempClear=()=>perform(gmP1Clear),tempSaveInspiration=()=>perform(gmP1ToLib);

  function tempMaskSave() {
    const el = document.querySelector('[data-input="maskText"]');
    state.mask = el ? String(el.value || '') : String(state.mask || '');
    apply(() => { state.modal = null; });
    toast('屏蔽词已记录');
  }

  const LIB_TABS = [['browse', '浏览'], ['tags', '标签库'], ['ai', 'AI写']];
  function libCriteriaActive() {
    return !!(String(state.libSearch || '').trim() || state.libFilterCat || state.libFilterTags.length);
  }
  function libTerms() {
    return String(state.libSearch || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  }
  function libTextMatch(text, terms) {
    const hay = String(text || '').toLowerCase();
    for (const t of terms) if (!hay.includes(t)) return false;
    return true;
  }
  function libPoolSearchText(p) {
    return [p.name, p.display, p.category, p.intro].join(' ');
  }
  function libEventSearchText(ev, p) {
    const tagNames = Array.isArray(ev.tags) ? ev.tags : [];
    const defs = tagDefinitionsFor(tagNames).map((t) => t.def || '').join(' ');
    return [ev.t, ev.id, ev.note || '', tagNames.join(' '), defs, p.name, p.display, p.category, p.scale || '', p.intro || ''].join(' ');
  }
  function libTagSearchText(t) {
    return [t.name, t.type, t.def].join(' ');
  }
  function libEventMatchesFilter(ev, p) {
    if (state.libFilterCat && p.category !== state.libFilterCat) return false;
    const tags = Array.isArray(ev.tags) ? ev.tags : [];
    for (const t of state.libFilterTags) if (!tags.includes(t)) return false;
    return true;
  }
  function libSearchResults() {
    const terms = libTerms();
    const pools = [], events = [], tags = [];
    if (terms.length) {
      for (const p of DATA.pools) {
        if (libTextMatch(libPoolSearchText(p), terms)) pools.push(p);
      }
      for (const t of DATA.tags) {
        if (libTextMatch(libTagSearchText(t), terms)) tags.push(t);
      }
    }
    for (const p of DATA.pools) {
      for (const ev of p.events) {
        if (!libEventMatchesFilter(ev, p)) continue;
        if (terms.length && !libTextMatch(libEventSearchText(ev, p), terms)) continue;
        events.push({ pool: p, ev });
      }
    }
    return { pools, events, tags };
  }
  function libSubnavHtml() {
    return '<div class="lib-subnav" role="tablist" aria-label="事件库">' +
      LIB_TABS.map(([id, label]) =>
        '<button type="button" class="lib-subtab' + (state.libraryTab === id ? ' on' : '') +
        '" data-act="libTab" data-tab="' + id + '" role="tab" aria-selected="' + (state.libraryTab === id) + '">' + label + '</button>'
      ).join('') +
    '</div>';
  }
  function libSubnavWithEventGuard() {
    return state.libEventEdit ? '' : libSubnavHtml();
  }
  function libraryScreenHtml() {
    if (state.libraryTab === 'ai') return libSubnavHtml() + studio.writer();
    if (state.libraryTab === 'tags') return libSubnavHtml() + tagPageHtml();
    if (state.libEventEdit) return eventEditorHtml();
    return libSubnavHtml() + libBrowseHtml();
  }
  function libToolbarHtml() {
    const search = String(state.libSearch || '');
    const hasSearch = search.trim().length > 0;
    let html = '<div class="lib-toolbar" role="search">' +
      '<div class="searchbox"><input class="input" type="text" data-focus="lib-search" data-input="libSearch" placeholder="搜事件 / 池 / 标签定义…" aria-label="搜索事件、池、标签定义" value="' + esc(search) + '">' +
        (hasSearch ? '<button type="button" class="search-clear" data-act="libClearSearch" aria-label="清空搜索">×</button>' : '') +
      '</div>' +
      '<div class="toolbar-btns btn-row">' +
        '<button type="button" class="btn" data-act="libFilterAsk">筛选</button>' +
        '<button type="button" class="btn" data-act="libManageAsk">管理</button>' +
        '<button type="button" class="btn" data-act="newPoolAsk">新建池</button>' +
      '</div>' +
    '</div>';
    html += libCriteriaHtml();
    return html;
  }
  function libCriteriaHtml() {
    if (!libCriteriaActive()) return '';
    const search = String(state.libSearch || '').trim();
    let html = '<div class="criteria"><span class="c-label">当前条件</span>';
    if (search) html += '<span class="c-chip">搜索「' + esc(search) + '」</span>';
    if (state.libFilterCat) html += '<span class="c-chip">大类：' + esc(state.libFilterCat) + '</span>';
    for (const t of state.libFilterTags) html += '<span class="c-chip">标签：' + esc(t) + '</span>';
    html += '<button type="button" class="c-clear" data-act="libClearCriteria">清除全部</button></div>';
    return html;
  }
  function libTreeHtml() {
    const criteria = libCriteriaActive();
    let html = '<div class="lib-tree"><div class="tree-cap">大类与池</div>' +
      '<button type="button" class="tree-root' + (!criteria && !state.libraryCat ? ' active' : '') + '" data-act="libRoot">全部池<span>' + DATA.pools.length + ' 个</span></button>' + studio.pin();
    for (const cat of DATA.categories) {
      /* v0.99.15：灵感池（内部名 自定义）只在顶部 ★ 入口出现一次，不再混进「通用」大类里。 */
      const ps = poolsOfCategory(cat).filter((p) => p.name !== '自定义');
      const eventCount = ps.reduce((n, p) => n + p.events.length, 0);
      const catActive = !criteria && state.libraryCat === cat;
      html += '<button type="button" class="tree-cat' + (catActive ? ' active' : '') + '" data-act="libCat" data-cat="' + esc(cat) + '">' +
        esc(cat) + '<span>' + eventCount + ' 条</span></button>';
      html += '<div class="tree-pools">' + ps.map((p) => {
        const cnt = (p.name === '超随机' || p.name === '超随机·大世界')
          ? (p.events.length ? '动态+' + p.events.length : '动态')
          : (p.name === '番外' ? p.events.length + (p.dynamic && p.dynamic.on === false ? '' : '+画外') : p.events.length);
        return '<button type="button" class="tree-pool' + (!criteria && state.libraryPool === p.name ? ' active' : '') + '" data-act="libPool" data-pool="' + esc(p.name) + '">' +
          esc(p.display) + '<span>' + cnt + '</span></button>';
      }).join('') + '</div>';
    }
    html += '</div>';
    return html;
  }
  function libBrowseHtml() {
    return '<div class="lib-page">' + libToolbarHtml() +
      '<div class="lib-layout">' + libTreeHtml() +
        '<div class="lib-main">' + (libCriteriaActive() ? libResultsHtml() : libBrowseMainHtml()) + '</div>' +
      '</div>' +
    '</div>';
  }
  function libBrowseMainHtml() {
    const poolName = state.libraryPool && poolDef(state.libraryPool) ? state.libraryPool : null;
    if (poolName) return libPoolViewHtml(poolName);
    const cat = state.libraryCat && DATA.categories.includes(state.libraryCat) ? state.libraryCat : null;
    if (cat) return libCategoryViewHtml(cat);
    return libRootViewHtml();
  }
  function libRootViewHtml() {
    const total = DATA.pools.reduce((n, p) => n + p.events.length, 0);
    /* 全部池首页的轻量事件包入口（2026-12-19 定案 B）：桌面贴统计行右端，手机折成细条。
       两个按钮直接复用现有的导入 / 导出流程；「管理」弹窗里的原入口保持不动。 */
    const packEntry = '<span class="lib-pack-entry" role="group" aria-label="事件包">' +
      '<span class="lib-pack-label"><span class="lib-pack-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8.5 12 13 3 8.5"/><path d="M12 22V13"/><path d="M20 15.2V7.8L3.7 3.1A1 1 0 0 0 2.5 4.1V15l17.3 5.4a1 1 0 0 0 1.2-1V15.2Z"/><path d="M7.5 10.2V5.3L16.5 8"/></svg></span>事件包</span>' +
      '<button type="button" class="btn lib-pack-btn" data-act="evImportAsk" title="导入事件包…" aria-label="导入事件包"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v11"/><path d="m7.5 10 4.5 4.5L16.5 10"/><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17"/></svg>导入…</button>' +
      '<button type="button" class="btn lib-pack-btn" data-act="evExportAsk" title="导出事件包…" aria-label="导出事件包"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17"/></svg>导出…</button>' +
      '</span>';
    let html = '<div class="lib-scope lib-scope-pack">全部池 <b>' + DATA.pools.length + '</b> 个 · <b>' + total + '</b> 条事件 · <b>' + DATA.categories.length + '</b> 个大类 <span>隐藏系统池：日程</span>' + packEntry + '</div>';
    html += studio.pin(true) + '<div class="cat-list">' + DATA.categories.map((cat) => {
      const ps = poolsOfCategory(cat).filter((p) => p.name !== '自定义');
      const n = ps.reduce((s, p) => s + p.events.length, 0);
      return '<button type="button" class="cat-row" data-act="libCat" data-cat="' + esc(cat) + '">' +
        '<span class="cat-row-label">' + esc(cat) + '</span>' +
        '<span class="cat-row-stat">' + ps.length + ' 池 · ' + n + ' 条</span>' +
        '<span class="chev">›</span>' +
      '</button>';
    }).join('') + '</div>';
    if (!DATA.categories.length) html += '<div class="empty">还没有大类，去「管理」里新增。</div>';
    html += '<div class="note" style="margin-top:10px">搜索默认跨池，结果会标出大类和池。点池子旁的「⋯」可以移动到大类；也可以点「⚙︎」在池设置里修改大类。</div>';
    return html;
  }
  function libCategoryViewHtml(cat) {
    const ps = poolsOfCategory(cat).filter((p) => p.name !== '自定义');
    const total = ps.reduce((n, p) => n + p.events.length, 0);
    let html = libCrumbsHtml(cat, null);
    html += '<div class="lib-poolhead">' +
      '<div class="lib-poolhead-main"><h2 class="lib-poolhead-name">' + esc(cat) + '</h2>' +
      '<p class="lib-poolhead-intro">' + ps.length + ' 个池 · ' + total + ' 条事件</p></div>' +
      '<div class="lib-poolhead-actions"><button type="button" class="btn" data-act="libManageAsk">管理大类</button></div>' +
    '</div>';
    html += '<div class="pool-list">' + ps.map(poolRowHtml).join('') + '</div>';
    if (!ps.length) html += '<div class="empty">这个大类下面还没有池。</div>';
    return html;
  }
  function poolRowHtml(p) {
    const intro = p.intro ? '<div class="pool-intro">' + esc(p.intro) + '</div>' : '';
    const countLabel = (p.name === '超随机' || p.name === '超随机·大世界')
      ? (p.events.length ? '动态 + ' + p.events.length + ' 条' : '动态生成')
      : (p.name === '番外' ? p.events.length + ' 条' + (p.dynamic && p.dynamic.on === false ? '（画外关）' : ' + 动态画外') : p.events.length + ' 条');
    return '<div class="pool-row" data-act="libPool" data-pool="' + esc(p.name) + '">' +
      '<div class="pool-row-main">' +
        '<button type="button" class="pool-open" data-act="libPool" data-pool="' + esc(p.name) + '">' +
          '<span class="pool-name">' + esc(p.display) + '</span><span class="pool-count">' + countLabel + '</span>' +
        '</button>' +
        intro +
      '</div>' +
      '<div class="pool-actions">' +
        '<button type="button" class="btn icon-btn pool-set-btn" data-act="poolSettingsAsk" data-pool="' + esc(p.name) + '" title="池设置" aria-label="池设置">⚙︎</button>' +
        '<button type="button" class="btn more-btn icon-btn" data-act="poolMoreAsk" data-pool="' + esc(p.name) + '" title="更多操作" aria-label="更多操作">⋯</button>' +
      '</div>' +
    '</div>';
  }
  function libPoolViewHtml(poolName) {
    const p = poolDef(poolName);
    if (!p) {
      return libCrumbsHtml(null, null) + '<div class="empty">这个池已经不在了，返回全部池看看。</div>';
    }
    const isPureDyn = (p.name === '超随机' || p.name === '超随机·大世界');
    let html = libCrumbsHtml(p.category, p.name);
    html += '<div class="lib-poolhead">' +
      '<div class="lib-poolhead-main"><h2 class="lib-poolhead-name">' + esc(p.display) + '</h2>' +
      '<p class="lib-poolhead-intro">' + esc(p.intro || '（这个池还没有简介）') + '</p></div>' +
      '<div class="lib-poolhead-actions">' +
        '<button type="button" class="btn primary" data-act="newEventAsk" data-pool="' + esc(p.name) + '">' + (isPureDyn ? '＋ 附加固定事件' : '新建事件') + '</button>' +
        (p.events.length ? '<button type="button" class="btn" data-act="batchToggle">' + (state.batchMode ? '完成批量' : '批量管理') + '</button>' : '') +
        '<button type="button" class="btn icon-btn pool-set-btn" data-act="poolSettingsAsk" data-pool="' + esc(p.name) + '" title="池设置" aria-label="池设置">⚙︎</button>' +
        '<button type="button" class="btn more-btn icon-btn" data-act="poolMoreAsk" data-pool="' + esc(p.name) + '" title="更多操作" aria-label="更多操作">⋯</button>' +
      '</div>' +
    '</div>';
    const scopeLead = isPureDyn
      ? '运行时动态池' + (p.events.length ? ' · 附加固定 <b>' + p.events.length + '</b> 条' : '')
      : (p.name === '番外'
          ? '<b>' + p.events.length + '</b> 条固定事件 · <b>+1</b> 项动态画外'
          : '<b>' + p.events.length + '</b> 条事件');
    html += '<div class="lib-scope">' +
      scopeLead + ' · 落地 <b>' + esc(p.land) + '</b> 轮 · 尺度 <b>' + esc(p.scale || '未设置') + '</b> · 写手 <b>' + (p.writer && p.writer.on ? '开' : '关') + '</b>' +
    '</div>';
    /* v1.1.11：三大动态池直接在池主页就地编辑 ——
       · 超随机 / 超随机·大世界：在池主页直接铺开动态词表与生成模板工作台；
       · 番外（摆法 A）：在 3 条固定事件正上方置顶「动态事件 · 本轮番外·画外」卡片，默认紧凑折叠，点开就地编辑。 */
    html += studio.poolDynamicHtml(p);
    if (state.batchMode && p.events.length) html += batchPanelHtml(p);
    if (p.events.length) {
      if (isPureDyn) html += '<div class="result-section-title" style="margin-top:12px">附加固定事件<span class="count">' + p.events.length + '</span></div>';
      html += '<div class="ev-list">' + p.events.map((ev) => eventRowHtml(p, ev, { showPool: false, batch: state.batchMode })).join('') + '</div>';
    } else if (!isPureDyn) {
      const dynamicNote = p.name === '自定义'
        ? '这个池在引擎里用于临时的自定义/灵感内容，事件库里还没有静态条目。'
        : '这个池还没有事件。';
      html += '<div class="empty">' + dynamicNote + '<br><button type="button" class="btn" data-act="newEventAsk" data-pool="' + esc(p.name) + '">新建第一条事件</button></div>';
    }
    return html;
  }
  function libCrumbsHtml(cat, poolName) {
    const storyBack = state.libFromStory
      ? '<button type="button" class="btn sec backbtn lib-back-story" data-act="backToStory" title="返回跑团 · 我的故事（原滚动位置）">← 返回我的故事</button>'
      : '';
    const back = poolName && cat
      ? '<button type="button" class="btn ghost backbtn lib-back" data-act="libCat" data-cat="' + esc(cat) + '" title="返回大类：' + esc(cat) + '">← 返回上一级</button>'
      : '<button type="button" class="btn ghost backbtn lib-back" data-act="libRoot" title="返回全部池">← 返回上一级</button>';
    let html = '<div class="lib-navrow">' + storyBack + back + '<div class="breadcrumb">' +
      '<button type="button" class="crumb' + (!cat ? ' current' : '') + '" data-act="libRoot">全部池</button>';
    if (cat) {
      html += '<span class="crumb-sep">›</span><button type="button" class="crumb' + (!poolName ? ' current' : '') + '" data-act="libCat" data-cat="' + esc(cat) + '">' + esc(cat) + '</button>';
    }
    if (poolName) {
      html += '<span class="crumb-sep">›</span><span class="crumb current">' + esc(poolDisplay(poolName)) + '</span>';
    }
    html += '</div></div>';
    return html;
  }
  function tagChipsHtml(tags, ev) {
    const chips = (Array.isArray(tags) ? tags : []).map((t) => '<span class="ev-tag">' + esc(t) + '</span>').join('') + evLandChip(ev && ev.land);
    if (!chips) return '';
    return '<span class="ev-tags">' + chips + '</span>';
  }
  function eventRowHtml(p, ev, opts) {
    opts = opts || {};
    const tags = Array.isArray(ev.tags) ? ev.tags : [];
    const meta = opts.showPool
      ? '<span class="ev-meta">' + esc(p.category) + ' › ' + esc(p.display) + '</span>'
      : '';
    if (opts.batch) {
      const checked = (state.batchSel || []).some((id) => String(id) === String(ev.id));
      return '<div class="ev-row batch">' +
        '<label class="batch-check" title="选择这条事件">' +
          '<input type="checkbox" data-change="batchPick" data-id="' + esc(ev.id) + '"' + (checked ? ' checked' : '') + ' aria-label="选择事件">' +
        '</label>' +
        '<div class="ev-main ev-main-static">' +
          meta +
          '<span class="ev-text">' + esc(String(ev.t || '')) + '</span>' +
          tagChipsHtml(tags, ev) +
        '</div>' +
      '</div>';
    }
    return '<div class="ev-row">' +
      '<button type="button" class="ev-main" data-act="libOpenEvent" data-pool="' + esc(p.name) + '" data-id="' + esc(ev.id) + '" title="点击编辑这条事件">' +
        meta +
        '<span class="ev-text">' + esc(String(ev.t || '')) + '</span>' +
        tagChipsHtml(tags, ev) +
      '</button>' +
      '<div class="ev-side">' +
        '<button type="button" class="ev-del-x" data-act="deleteEventAsk" data-pool="' + esc(p.name) + '" data-id="' + esc(ev.id) + '" title="删除这条事件" aria-label="删除这条事件">×</button>' +
      '</div>' +
    '</div>';
  }
  function batchPool() {
    return state.libraryPool ? poolDef(state.libraryPool) : null;
  }
  function batchSelectedEvents(p) {
    if (!p) return [];
    const ids = new Set((state.batchSel || []).map(String));
    return p.events.filter((ev) => ids.has(String(ev.id)));
  }
  function allTagNames() {
    const names = [];
    const seen = {};
    for (const t of DATA.tags) {
      if (!seen[t.name]) { seen[t.name] = true; names.push(t.name); }
    }
    for (const p of DATA.pools) for (const ev of p.events) {
      for (const name of (Array.isArray(ev.tags) ? ev.tags : [])) {
        if (!seen[name]) { seen[name] = true; names.push(name); }
      }
    }
    return names;
  }
  function allFlavorNames() {
    const names = [];
    const seen = {};
    for (const p of DATA.pools) {
      const fls = p.writer && Array.isArray(p.writer.flavors) ? p.writer.flavors : [];
      for (const f of fls) {
        if (f && f.名 && !seen[f.名]) { seen[f.名] = true; names.push(f.名); }
      }
    }
    return names;
  }
  function poolFlavorNames(p) {
    const set = new Set();
    const fls = p && p.writer && Array.isArray(p.writer.flavors) ? p.writer.flavors : [];
    for (const f of fls) if (f && f.名) set.add(f.名);
    return set;
  }
  function moveEventsToPool(from, to, events) {
    const ids = new Set(events.map((ev) => String(ev.id)));
    const moving = from.events.filter((ev) => ids.has(String(ev.id)));
    from.events = from.events.filter((ev) => !ids.has(String(ev.id)));
    const allowed = poolFlavorNames(to);
    for (const ev of moving) {
      if (ev.sub != null && !allowed.has(String(ev.sub))) delete ev.sub;
      to.events.push(ev);
    }
    return moving.length;
  }
  function batchPanelHtml(p) {
    const selected = batchSelectedEvents(p);
    const n = selected.length;
    const dis = n ? '' : ' disabled';
    const moveOptions = '<option value="">选择目标池…</option>' + DATA.pools
      .filter((x) => x.name !== p.name)
      .map((x) => '<option value="' + esc(x.name) + '">' + esc(x.category) + ' / ' + esc(x.display) + '</option>')
      .join('');
    const tagOptions = allTagNames().map((name) => '<option value="' + esc(name) + '">' + esc(name) + '</option>').join('');
    const flavorOptions = '<option value="">不指定（跟随池基调）</option>' +
      allFlavorNames().map((name) => '<option value="' + esc(name) + '">' + esc(name) + '</option>').join('');
    return '<div class="batch-panel" aria-label="事件批量操作">' +
      '<div class="batch-row">' +
        '<b class="batch-count">已选 ' + n + ' 条</b>' +
        '<button type="button" class="btn sm" data-act="batchSelectAll">全选当前列表</button>' +
        '<button type="button" class="btn sm ghost" data-act="batchClear"' + dis + '>取消选择</button>' +
      '</div>' +
      '<div class="batch-row">' +
        '<span class="batch-group"><span class="batch-field">移动</span>' +
          '<select class="input batch-select" id="batchMoveTo" aria-label="批量移动的目标池">' + moveOptions + '</select>' +
          '<button type="button" class="btn sm" data-act="batchMove"' + dis + '>移动到</button></span>' +
        '<span class="batch-group"><span class="batch-field">冷却</span>' +
          '<input class="input batch-num" id="batchCd" type="number" min="0" max="9999" step="1" placeholder="新 cd" aria-label="批量修改的冷却">' +
          '<button type="button" class="btn sm" data-act="batchSetCd"' + dis + '>改冷却</button></span>' +
        '<span class="batch-group">' +
          '<button type="button" class="btn sm danger" data-act="batchDeleteAsk"' + dis + '>删除选中</button></span>' +
      '</div>' +
      '<div class="batch-row">' +
        '<span class="batch-group"><span class="batch-field">标签</span>' +
          '<select class="input batch-select" id="batchTag" aria-label="批量加删的标签">' + tagOptions + '</select>' +
          '<button type="button" class="btn sm" data-act="batchAddTag"' + dis + '>加标签</button>' +
          '<button type="button" class="btn sm" data-act="batchDelTag"' + dis + '>删标签</button></span>' +
        '<span class="batch-group"><span class="batch-field">子风味</span>' +
          '<select class="input batch-select" id="batchSub" aria-label="批量设置的子风味">' + flavorOptions + '</select>' +
          '<button type="button" class="btn sm" data-act="batchSetSub"' + dis + '>设定</button></span>' +
        '<span class="batch-group">' +
          '<button type="button" class="btn sm" data-act="batchOnceOn"' + dis + '>标一次性</button>' +
          '<button type="button" class="btn sm" data-act="batchOnceOff"' + dis + '>取消一次性</button></span>' +
      '</div>' +
    '</div>';
  }
  function libResultsHtml() {
    const r = libSearchResults();
    let html = '<div class="breadcrumb"><span class="crumb current">搜索结果</span></div>';
    html += '<div class="lib-scope">找到 <b>' + r.pools.length + '</b> 个池 · <b>' + r.events.length + '</b> 条事件 · <b>' + r.tags.length + '</b> 个标签</div>';
    if (!r.pools.length && !r.events.length && !r.tags.length) {
      html += '<div class="result-empty">没有匹配的池、事件或标签。<br><button type="button" class="btn" data-act="libClearCriteria">清除全部条件</button></div>';
      return html;
    }
    if (r.pools.length) {
      html += '<div class="result-section"><div class="result-section-title">池<span class="count">' + r.pools.length + '</span></div>' +
        r.pools.map((p) =>
          '<button type="button" class="result-pool-row" data-act="libPool" data-pool="' + esc(p.name) + '">' +
            '<span class="result-pool-name">' + esc(p.display) + '<span class="pool-count"> · ' + p.events.length + ' 条</span></span>' +
            '<span class="result-pool-meta">' + esc(p.category) + '</span>' +
          '</button>'
        ).join('') + '</div>';
    }
    if (r.events.length) {
      html += '<div class="result-section"><div class="result-section-title">事件<span class="count">' + r.events.length + '</span></div>' +
        '<div class="ev-list">' + r.events.map(({ pool, ev }) => eventRowHtml(pool, ev, { showPool: true })).join('') + '</div></div>';
    }
    if (r.tags.length) {
      html += '<div class="result-section"><div class="result-section-title">标签<span class="count">' + r.tags.length + '</span></div>' +
        r.tags.map((t) =>
          '<div class="tag-result"><div class="tag-result-head"><span class="tag-result-name">' + esc(t.name) + '</span>' +
            '<span class="tag-kind">' + esc(t.type) + '</span>' +
            '<button type="button" class="link-btn" data-act="openTagFromResult" data-tag="' + esc(t.name) + '">查看标签库</button></div>' +
            '<div class="tag-result-def">' + esc(t.def || '（没有定义）') + '</div></div>'
        ).join('') + '</div>';
    }
    return html;
  }
  function tagGroups(tags) {
    const order = ['事件', '尺度', '推进方', '元素', '方向', '尾部', '其他'];
    const map = {};
    for (const t of tags) {
      const type = t.type || '其他';
      if (!map[type]) map[type] = [];
      map[type].push(t);
    }
    const keys = order.filter((k) => map[k]).concat(Object.keys(map).filter((k) => !order.includes(k)));
    return keys.map((k) => [k, map[k]]);
  }
  function tagPageHtml() {
    const terms = String(state.tagSearch || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const visible = DATA.tags.filter((t) => !terms.length || libTextMatch(libTagSearchText(t), terms));
    let html = '<div class="lib-page tag-page">' +
      '<div class="tag-search-row"><div class="searchbox">' +
        '<input class="input" type="text" data-focus="tag-search" data-input="tagSearch" placeholder="搜标签名或定义…" aria-label="搜索标签名或定义" value="' + esc(state.tagSearch) + '">' +
        (state.tagSearch.trim() ? '<button type="button" class="search-clear" data-act="tagClearSearch" aria-label="清空标签搜索">×</button>' : '') +
      '</div></div>' +
      '<div class="lib-scope">标签 <b>' + DATA.tags.length + '</b> 个 · 当前显示 <b>' + visible.length + '</b> 个' +
        (terms.length ? ' · 搜索「' + esc(state.tagSearch.trim()) + '」' : '') +
      '</div>';
    html += studio.tagTools();
    if (!visible.length) {
      html += '<div class="empty">没有匹配的标签。<br><button type="button" class="btn" data-act="tagClearSearch">清空搜索</button></div>';
      return html + '</div>';
    }
    html += tagGroups(visible).map(([type, tags]) =>
      '<div class="tag-group"><div class="tag-group-head"><div class="tag-group-title">' + esc(type) + '</div><span class="tag-group-note">' + tags.length + ' 个</span></div>' +
      '<div class="tag-list">' + tags.map((t) =>
        studio.tag(t)
      ).join('') + '</div></div>'
    ).join('');
    return html + '</div>';
  }
  function eventEditorHtml() {
    const edit = state.libEventEdit;
    if (!edit) return '';
    const p = poolDef(edit.pool);
    const ev = edit.id ? eventFound(edit.pool, edit.id) : null;
    if (!p || (edit.id && !ev)) {
      return '<div class="event-editor"><div class="subhead"><button type="button" class="btn ghost backbtn" data-act="eventBack">← 返回列表</button><span class="subhead-title">事件库</span></div>' +
        '<div class="empty">事件或所在池已经不在了。</div></div>';
    }
    if (!state.libEventDraft || state.libEventDraft.pool !== edit.pool || String(state.libEventDraft.id || '') !== String(edit.id || '')) {
      state.libEventDraft = {
        pool: edit.pool,
        id: edit.id || null,
        isNew: !edit.id,
        t: ev ? String(ev.t || '') : '',
        cd: ev && ev.cd != null ? Number(ev.cd) : 60,
        sub: ev?.sub || '', tags: ev && Array.isArray(ev.tags) ? ev.tags.slice() : [],
        land: ev && ev.land != null ? String(ev.land) : ''
      };
    }
    const d = state.libEventDraft;
    const known = DATA.tags.slice();
    const extras = (d.tags || []).filter((name) => !known.some((t) => t.name === name)).map((name) => ({ name, type: '其他', def: '' }));
    const tagOptions = known.concat(extras);
    const tagBuckets = { push: [], scale: [], special: [], other: [] };
    for (const t of tagOptions) tagBuckets[eventTagSectionFor(t.name)].push(t);
    const tagSectionHtml = [
      ['push', '推进方', '单选'],
      ['scale', '尺度', '单选'],
      ['special', '特殊指定', '可多选'],
      ['other', '其他', '可多选']
    ].map(([key, label, mode]) => {
      if (!tagBuckets[key].length) return '';
      return '<div class="tag-section"><div class="tag-section-title">' + esc(label) + '<span>' + esc(mode) + '</span></div>' +
        '<div class="tag-pills">' + tagBuckets[key].map((t) => {
          const on = (d.tags || []).includes(t.name);
          return '<button type="button" class="tag-pill' + (on ? ' on' : '') + '" data-act="evTagPick" data-tag="' + esc(t.name) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(t.name) + '</button>';
        }).join('') + '</div></div>';
    }).join('');
    return '<div class="event-editor">' +
      '<div class="subhead"><button type="button" class="btn ghost backbtn" data-act="eventBack">← 返回列表</button><span class="subhead-title">' + (edit.id ? '编辑事件' : '新建事件') + '</span></div>' +
      '<div class="evpage-meta">' +
        '<span class="evpage-meta-info">所在池：<b>' + esc(p.display) + '</b>' + (edit.id ? ' · ID：' + esc(edit.id) : '') + '</span>' +
        '<label class="evpage-cd" for="evCd">冷却 <input id="evCd" class="input evpage-cd-input" type="number" min="0" max="9999" step="1" data-input="evCd" aria-label="冷却轮数" value="' + esc(d.cd) + '"> 轮</label>' +
      '</div>' +
      '<div class="field evpage-land-field"><label for="evLand">落地轮数</label>' +
        '<input id="evLand" class="input evpage-land-input" type="number" min="' + EV_LAND_MIN + '" max="' + EV_LAND_MAX + '" step="1" data-input="evLand" aria-label="落地轮数" value="' + esc(d.land) + '" placeholder="' + esc(evLandPlaceholder(p)) + '">' +
        '<span class="hint">留空 = 跟随池子；填 1~20 = 这条事件自己定（优先于池子设置）</span>' +
      '</div>' +
      '<div class="field"><label for="evText">事件正文</label>' +
        '<textarea id="evText" class="input evpage-body" data-input="evText" rows="8" aria-label="事件正文">' + esc(d.t) + '</textarea>' +
        '<span class="hint">只编辑事件库内容；保存后返回原来的列表位置。</span>' +
      '</div>' +
      studio.subChoice(p,d) + '<div class="field evpage-tags"><label>标签</label>' + tagSectionHtml + '</div>' +
      '<div class="evpage-foot">' +
        '<button type="button" class="btn ghost" data-act="eventBack">取消</button>' +
        (edit.id ? '<button type="button" class="btn danger" data-act="deleteEventAsk" data-pool="' + esc(edit.pool) + '" data-id="' + esc(edit.id) + '">删除这条</button>' : '') +
        '<button type="button" class="btn primary" data-act="eventSave">保存</button>' +
      '</div>' +
    '</div>';
  }

  // ───────────────────────────── 弹窗 ─────────────────────────────
  function openModal(type, extra) {
    apply(() => { state.modal = Object.assign({ type }, extra || {}); });
  }
  function closeModal() {
    const prev = state.modal;
    apply(() => { state.ioResult = null; state.modal = null; });
    if (prev && prev.type === 'help' && prev.returnKey) {
      const back = document.querySelector('[data-help-return="' + prev.returnKey + '"]');
      if (back) { try { back.focus({ preventScroll: true }); } catch (e) {} }
    }
  }
  function dialogHtml(title, body, actions, opts) {
    opts = opts || {};
    return '<div class="dialog' + (opts.wide ? ' wide' : '') + (opts.narrow ? ' narrow' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="dialog-head"><div class="dialog-title">' + esc(title) + '</div><button type="button" class="dialog-close" data-act="closeModal" aria-label="关闭弹窗">×</button></div>' +
      '<div class="dialog-body">' + body + '</div>' +
      (actions ? '<div class="dialog-actions">' + actions + '</div>' : '') +
    '</div>';
  }
  function actionsHtml(arr) {
    return arr.map((a) => '<button type="button" class="btn ' + (a.cls || '') + '" data-act="' + a.act + '"' + (a.id ? ' id="' + a.id + '"' : '') + (a.disabled ? ' disabled' : '') + '>' + esc(a.label) + '</button>').join('');
  }
  function modalHtml() {
    const m = state.modal;
    if (!m) return '';
    if (m.type === 'ioResult') {
      const r = state.ioResult;
      if (!r) return '';
      const rep = r.report || {};
      const pn = (Array.isArray(r.pools) ? r.pools : []).filter((n) => poolDef(n));
      const names = pn.slice(0, 4).map((n) => poolDisplay(n)).join('、') +
        (pn.length > 4 ? ' …共 ' + pn.length + ' 个' : '');
      const done = r.storyDone;
      let body = '';
      if (done) {
        body += '<div class="io-big">已加入「我的故事」</div>' +
          '<div class="io-substat">' + (done.added ? '新加入 ' + done.added + ' 个池' : '这些池已经在名单里') +
          (done.already ? ' · 已在名单 ' + done.already + ' 个' : '') +
          ' · 当前名单 ' + done.totalPools + ' 池 · 权重合计 ' + done.totalWeight + '</div>';
      } else {
        const bits = [];
        bits.push('新增 ' + (rep.added || 0) + ' 条');
        if (rep.dup) bits.push('重复 ' + rep.dup + ' 条');
        if (rep.evReplaced) bits.push('覆盖 ' + rep.evReplaced + ' 条');
        if (rep.otherPool) bits.push('其他池已有 ' + rep.otherPool + ' 条');
        if (rep.tagConflicts) bits.push('保留本地同名标签 ' + rep.tagConflicts + ' 个');
        if (rep.tagsAuto) bits.push('待补定义标签 ' + rep.tagsAuto + ' 个');
        body += '<div class="io-big">已导入 <b>' + pn.length + '</b> 个池 · <b>' + (r.events || 0) + '</b> 条事件</div>' +
          '<div class="io-substat">' + esc(bits.join(' · ')) + '</div>';
      }
      body += '<div class="io-block"><div class="io-block-title">去哪儿看</div>' +
        '<div class="io-block-text">事件库 → 全部池 → 点开池子就能看到新事件。</div>' +
        '<div class="xnote">本次导入：' + esc(names || '（无）') + '</div>' +
        '<div class="xrow"><button type="button" class="btn sm xbtn" data-act="ioGoLibrary">去事件库看看</button></div></div>';
      if (done) {
        body += '<div class="io-block"><div class="io-block-title">让它们参与抽签</div>' +
          '<div class="io-block-text">已加入当前聊天的「我的故事」。权重先用各池默认值，可随时调整。</div>' +
          '<div class="xrow"><button type="button" class="btn" disabled>已加入我的故事</button>' +
          '<button type="button" class="btn primary" data-act="ioGoStory">去我的故事里看看</button></div>' +
          '<div class="xnote">在「跑团 → 我的故事」里可以调权重、存为方案。</div></div>';
      } else {
        body += '<div class="io-block"><div class="io-block-title">让它们参与抽签</div>' +
          '<div class="io-block-text">把它们加入「我的故事」，就会进入当前聊天的参与池名单，按权重被抽到。</div>' +
          '<div class="xrow"><button type="button" class="btn primary" data-act="ioAddStory"' + (NO_CHAT ? ' disabled' : '') + '>一键加入我的故事</button>' +
          '<button type="button" class="btn" data-act="ioGoStory">去我的故事里看看</button></div>' +
          '<div class="xnote">' + (NO_CHAT ? '当前还没进入聊天；进入聊天后才能加入「我的故事」。' : '之后可在「跑团 → 我的故事」调整权重或选方案。') + '</div></div>';
      }
      return dialogHtml('导入完成', body, actionsHtml([{ label: '关闭', act: 'closeModal' }]));
    }
    if (m.type === 'help') return studio.helpDialog();
    if(m.type==='studio') return studio.modal();
    if (m.type === 'title') {
      return dialogHtml('当前标题', '<div class="fullname">' + esc(titleInfo().name || '（无可用名称）') + '</div>' +
        '<div class="note" style="margin-top:8px">面板固定在顶部；这里的名字只读，来自当前角色卡。</div>',
        actionsHtml([{ label: '关闭', cls: 'primary', act: 'closeModal' }]), { narrow: true });
    }
    if (m.type === 'round') {
      const ref = roundEventRef();
      const ev = ref ? eventFound(ref.pool, ref.id) : null;
      let body = '<p class="dialog-message"><b>' + esc(roundStatusText()) + '</b>' + (state.paused ? '（抽签已暂停）' : '') + '</p>';
      if (ev) {
        body += '<div class="block" style="margin:10px 0 0;background:var(--card)"><div class="block-title">本轮事件</div>' +
          '<div class="note" style="margin-top:3px">来源池：' + esc(poolDisplay(ref.pool)) + '</div>' +
          '<div class="tag-def" style="margin-top:8px">' + esc(String(ev.t || '')) + '</div></div>';
      } else {
        body += '<div class="notice">本轮没有外部事件。可以继续聊，或去「临时安排下一轮」安排下一条。</div>';
      }
      if (state.arranged) body += '<div class="notice acc" style="margin-top:10px">下一轮已注入；内容保留在临时安排的框里。</div>';
      if (state.paused) body += '<div class="notice warn" style="margin-top:10px">暂停只停新抽签：已抽到事件的占用 / 冷却仍按轮数递减；注入和锁定不受影响。</div>';
      return dialogHtml('本轮', body, actionsHtml([{ label: '关闭', act: 'closeModal' }]));
    }
    if (m.type === 'schemeSaveAs') {
      return dialogHtml('另存为方案',
        '<p class="dialog-message">把当前参与池名单、池权重、空轮推进开关与权重另存成一份新方案，并切到这份方案。只保存这些方案内容，不带写作设置。</p>' +
        '<div class="field"><label for="schemeSaveName">新方案名</label><input class="input" id="schemeSaveName" placeholder="例如：慢热悬疑·副本" value=""></div>' +
        '<div class="note" style="margin-top:7px">内置名不可用；已有同名方案不会覆盖。</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '另存并切换', cls: 'primary', act: 'schemeSaveAsDo' }]));
    }
    if (m.type === 'saveScheme') {
      const name = m.scheme;
      const cardsList = cardsUsingScheme(name);
      const isGlobalDefault = globalScheme === name;
      const holders = [];
      if (cardsList.length) holders.push('正被这些卡当作角色卡默认：' + cardsList.map((id) => esc(cards[id].name)).join('、'));
      if (isGlobalDefault) holders.push('当前是全局默认');
      const impact = holders.length
        ? '<div class="impact">方案「' + esc(name) + '」' + holders.join('；') + '。保存后，正在应用这份方案的聊天会立即使用新内容。</div>'
        : '<div class="impact acc">本卡和全局默认均未指向它；只影响把它设为本聊天方案的那些聊天。</div>';
      return dialogHtml('保存方案「' + name + '」',
        '<p class="dialog-message">用当前聊天生效的名单、权重、空轮推进开关与权重覆盖方案「' + esc(name) + '」。</p>' + impact +
        '<div class="note" style="margin-top:8px">当前聊天的改动会一并进入方案；保存后，所有正在应用这份方案的聊天都会立即跟着变。</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '确认保存', cls: 'primary', act: 'saveSchemeDo' }]));
    }
    if (m.type === 'cardDefault') {
      const chat = currentChat();
      const card = currentCard();
      const schemeName = m.scheme;
      const s = schemeName ? schemes[schemeName] : null;
      const oldName = card && card.defaultScheme ? card.defaultScheme : '';
      const oldS = oldName ? schemes[oldName] : null;
      const diff = schemeDiff(oldS ? oldS.pools : {}, s ? s.pools : {});
      const stats = s ? schemeStats(schemeName) : { pools: 0, total: 0 };
      const lines = [];
      if (!oldName) lines.push('原本卡没有默认方案。');
      else if (oldName === schemeName) lines.push('原本卡默认已经是「' + oldName + '」。');
      else {
        lines.push('原默认是「' + oldName + '」。');
        if (diff.added.length) lines.push('新增池：' + diff.added.map((x) => poolDisplay(x)).join('、'));
        if (diff.removed.length) lines.push('移出池：' + diff.removed.map((x) => poolDisplay(x)).join('、'));
        if (diff.changed.length) lines.push('权重变化：' + diff.changed.map((x) => poolDisplay(x)).join('、'));
        if (!diff.added.length && !diff.removed.length && !diff.changed.length) lines.push('名单与权重没有变化。');
      }
      if (chat.custom && s && !sameWeights(chat.custom.pools, s.pools)) {
        lines.push('当前聊天有临时权重，和方案「' + schemeName + '」不同；本操作只绑定方案，不会带上这些临时权重。');
      }
      const currentHasCustom = !!chat.custom;
      return dialogHtml('设为本卡默认',
        '<p class="dialog-message">把方案「' + esc(schemeName) + '」设为卡「' + esc(card ? card.name : '') + '」的默认。参与池 ' + stats.pools + ' 个，权重合计 ' + stats.total + '；会带上参与池名单、池权重与空轮推进权重，不带写作设置、概率、余韵、API。后续新聊天会跟随。</p>' +
        '<ul class="diff-list">' + lines.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
        '<div class="impact">角色卡默认是实时指针：所有没有本聊天专用的这张卡聊天都会立即跟随新默认；已有本聊天专用不受影响，可在「方案应用 → 聊天」里恢复跟随。</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '设为默认', cls: 'primary', act: 'cardDefaultDo' }]));
    }
    if (m.type === 'unbindCard') {
      const card = currentCard();
      if (!card) return '';
      return dialogHtml('解除本卡绑定？',
        '<p class="dialog-message">卡「' + esc(card.name) + '」当前默认方案是「' + esc(card.defaultScheme || '—') + '」。</p>' +
        '<div class="impact">解除后，所有没有本聊天专用、正在跟随这张卡的聊天会改用全局当前方案「' + esc(globalScheme) + '」；已有本聊天专用不受影响。</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '解除绑定', cls: 'danger', act: 'unbindCardDo' }]));
    }
    if (m.type === 'deleteScheme') {
      const name = m.scheme;
      const s = schemes[name];
      if (!s) return '';
      if (s.builtin) {
        return dialogHtml('删除方案', '<p class="dialog-message">「' + esc(name) + '」是内置方案，删不掉。</p>', actionsHtml([{ label: '关闭', cls: 'primary', act: 'closeModal' }]));
      }
      const cardsList = cardsUsingScheme(name);
      const impacts = [];
      if (cardsList.length) impacts.push('正被这些卡当作角色卡默认：' + cardsList.map((id) => cards[id].name).join('、') + '。删除后这些卡会解除默认，没有本聊天专用的聊天会改用全局默认。');
      if (globalScheme === name) impacts.push('当前也是全局默认；删除后全局默认会回到「恋爱向」，落到全局兜底的聊天会改用恋爱向。');
      impacts.push('已微调的聊天保留独立副本。其他引用此方案的聊天和角色卡将回到默认方案。');
      return dialogHtml('删除方案「' + name + '」？',
        '<p class="dialog-message">' + impacts.join('\n') + '</p>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '删除方案', cls: 'danger', act: 'schemeDeleteDo' }]));
    }
    if (m.type === 'addPool') {
      const eff = getEffective(state.scene);
      const query = String(m.query || '').trim().toLowerCase();
      const candidates = DATA.pools.filter((p) => eff.pools[p.name] == null &&
        (!query || (p.name + ' ' + p.display + ' ' + p.category).toLowerCase().includes(query)));
      return dialogHtml('添加池到我的故事',
        '<div class="note">搜索“池名 / 大类”，或直接从待添加列表里加。加入后会出现在本聊天；跟随本卡时加入变成「本聊天」副本。</div>' +
        '<div class="field"><input class="input" data-focus="addpool-search" data-input="addPoolSearch" placeholder="搜池名或大类…" value="' + esc(m.query || '') + '"></div>' +
        '<div class="modal-pool-list" data-scroll-keep="addpool-list">' +
          (candidates.length ? candidates.map((p) =>
            '<div class="modal-pool-row"><div class="modal-pool-name">' + esc(p.display) + '<span class="modal-pool-cat">' + esc(p.category) + '</span></div>' +
            '<button type="button" class="btn sm" data-act="addPoolFromModal" data-pool="' + esc(p.name) + '">加入</button></div>').join('') :
            '<div class="modal-empty">没有可加入的池。</div>') +
        '</div>',
        actionsHtml([{ label: '完成', cls: 'primary', act: 'closeModal' }]));
    }
    if (m.type === 'filter') {
      const groups = tagGroups(DATA.tags);
      const catRadios = '<div class="radio-list">' +
        '<label class="radio-row"><input type="radio" name="libFilterCat" value=""' + (!state.libFilterCat ? ' checked' : '') + '> 不限</label>' +
        DATA.categories.map((c) =>
          '<label class="radio-row"><input type="radio" name="libFilterCat" value="' + esc(c) + '"' + (state.libFilterCat === c ? ' checked' : '') + '> ' + esc(c) + '</label>'
        ).join('') + '</div>';
      const tagBoxes = groups.map(([type, tags]) =>
        '<div class="tag-section-sub">' + esc(type) + '</div>' + tags.map((t) =>
          '<label class="checkbox-row"><input type="checkbox" name="libFilterTag" value="' + esc(t.name) + '"' + (state.libFilterTags.includes(t.name) ? ' checked' : '') + '> ' + esc(t.name) + '</label>'
        ).join('')
      ).join('');
      return dialogHtml('筛选事件',
        '<div class="field"><label>大类</label>' + catRadios + '</div>' +
        '<div class="field"><label>标签</label><div class="checkbox-list">' + tagBoxes + '</div>' +
        '<span class="hint">同时选中多个标签时，只显示同时带这些标签的事件；可单独选一个。</span></div>',
        actionsHtml([{ label: '清除筛选', act: 'libFilterClearDo' }, { label: '应用', cls: 'primary', act: 'libFilterApply' }]));
    }
    if (m.type === 'newPool') {
      const defaultCat = state.libraryCat && DATA.categories.includes(state.libraryCat)
        ? state.libraryCat : (DATA.categories[0] || '');
      return dialogHtml('新建事件池',
        '<p class="dialog-message">新池会出现在选中的大类下，初始没有事件；不会自动加入当前聊天或方案。</p>' +
        '<div class="form-grid">' +
          '<div class="field"><label for="newPoolName">池名</label><input class="input" id="newPoolName" placeholder="例如：雨夜偶遇"></div>' +
          '<div class="field"><label for="newPoolCategory">大类</label><select class="input" id="newPoolCategory">' +
            DATA.categories.map((c) => '<option value="' + esc(c) + '"' + (defaultCat === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
          '</select></div>' +
        '</div>' +
        '<div class="field"><label for="newPoolIntro">简介（可稍后补）</label><textarea class="input" id="newPoolIntro" rows="2"></textarea></div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '新建', cls: 'primary', act: 'newPoolDo' }]));
    }
    if (m.type === 'poolMore') {
      const p = poolDef(m.pool);
      if (!p) return '';
      return dialogHtml('池「' + p.display + '」',
        '<div class="note">对池做管理操作。移动、改名和删除都会立刻影响事件库与本聊天的名单引用。</div>' +
        '<div class="mini-actions" style="flex-direction:column">' +
          '<button type="button" class="btn" data-act="poolMoveAsk" data-pool="' + esc(p.name) + '">移动到大类…</button>' +
          '<button type="button" class="btn" data-act="poolRenameAsk" data-pool="' + esc(p.name) + '">重命名池…</button>' +
          '<button type="button" class="btn danger" data-act="poolDeleteAsk" data-pool="' + esc(p.name) + '">删除池…</button>' +
        '</div>',
        actionsHtml([{ label: '关闭', act: 'closeModal' }]), { narrow: true });
    }
    if (m.type === 'renamePool') {
      const p = poolDef(m.pool);
      if (!p) return '';
      return dialogHtml('重命名池「' + p.display + '」',
        '<p class="dialog-message">改池名会同步方案、本聊天权重、我的故事和 AI 写事件里对它的引用；事件标签不会改。</p>' +
        '<div class="field"><label for="renamePoolName">新池名</label><input class="input" id="renamePoolName" value="' + esc(p.name) + '"></div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '重命名', cls: 'primary', act: 'poolRenameDo' }]));
    }
    if (m.type === 'deletePool') {
      const p = poolDef(m.pool);
      if (!p) return '';
      return dialogHtml('删除池「' + p.display + '」？',
        '<div class="dialog-message">这个池以及池内 ' + p.events.length + ' 条事件会一起删除。</div>' +
        removalNotice([p.name]),
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '删除池', cls: 'danger', act: 'poolDeleteDo' }]));
    }
    if (m.type === 'poolSettings') {
      const p = poolDef(m.pool);
      if (!p) return '';
      const chat = currentChat();
      const eff = getEffective(state.scene);
      const inStory = eff.pools[p.name] != null;
      const storyWeight = inStory ? Number(eff.pools[p.name]) : defaultWeight(p.name);
      const scales = DATA.tags.filter((t) => t.type === '尺度');
      const flavors = p.writer && Array.isArray(p.writer.flavors) ? p.writer.flavors : [];
      const catOptions = DATA.categories.map((c) => '<option value="' + esc(c) + '"' + (p.category === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
      const scaleOptions = '<option value="">— 不指定 —</option>' + scales.map((t) =>
        '<option value="' + esc(t.name) + '"' + (p.scale === t.name ? ' selected' : '') + '>' + esc(t.name) + '</option>'
      ).join('');
      return dialogHtml('池设置 · ' + p.display,
        '<div class="pool-settings-summary"><span class="badge">事件 ' + p.events.length + '</span><span class="badge">写手 ' + (p.writer && p.writer.on ? '开' : '关') + '</span><span>当前聊天：' + esc(chat.label || '') + '</span></div>' +
        '<div class="field"><label for="poolIntro">简介</label><textarea class="input" id="poolIntro" rows="2">' + esc(p.intro || '') + '</textarea></div>' +
        '<div class="form-grid">' +
          '<div class="field"><label for="poolCategory">大类</label><select class="input" id="poolCategory">' + catOptions + '</select></div>' +
          '<div class="field"><label for="poolScale">池默认尺度</label><select class="input" id="poolScale">' + scaleOptions + '</select></div>' +
        '</div>' +
        '<div class="form-grid">' +
          '<div class="field"><label for="poolLand">落地轮数</label><input class="input" id="poolLand" type="number" min="0" max="20" value="' + esc(p.land) + '"></div>' +
          '<div class="field"><label for="poolQuiet">余韵轮数 · 0 不停抽</label><input class="input" id="poolQuiet" type="number" min="0" max="10" placeholder="留空跟随全局" value="' + esc(p.quiet ?? '') + '"></div>' +
        '</div>' +
        '<div class="field"><label>AI 写手</label>' +
          '<label class="checkbox-row"><input type="checkbox" id="poolWriterOn"' + (p.writer && p.writer.on ? ' checked' : '') + '> 让写手写这个池</label>' +
          '<textarea class="input" id="poolWriterTopic" rows="3" placeholder="写这个池时给写手的命题…">' + esc(p.writer && p.writer.topic ? p.writer.topic : '') + '</textarea>' +
        '</div>' +
        studio.poolFields(p) +
        '<div class="field"><label>本聊天的名单</label>' +
          '<div class="form-grid">' +
            '<label class="checkbox-row"><input type="checkbox" id="poolInStory"' + (inStory ? ' checked' : '') + '> 加入当前聊天</label>' +
            '<div><label for="poolStoryWeight">权重</label><input class="input" id="poolStoryWeight" type="number" min="0" max="60" value="' + esc(storyWeight) + '"></div>' +
          '</div>' +
          '<span class="hint">这里直接改当前聊天，不写回本卡默认或方案；跟卡/方案统一去「我的故事」。</span>' +
        '</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '保存', cls: 'primary', act: 'poolSettingsDo' }]), { wide: true });
    }
    if (m.type === 'mask') {
      return dialogHtml('屏蔽词 · 全局',
        '<p class="dialog-message">所有抽签都会跳过正文含这些词的事件。用逗号、顿号或换行分隔。</p>' +
        '<textarea class="input" data-input="maskText" rows="4" placeholder="例：下雨、停电">' + esc(state.mask || '') + '</textarea>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '保存', cls: 'primary', act: 'maskSave' }]));
    }
    if (m.type === 'deleteCategory') {
      const cat = m.category;
      const pools = poolsOfCategory(cat);
      const events = pools.reduce((n, p) => n + p.events.length, 0);
      return dialogHtml('删除故事大类「' + cat + '」？',
        '<div class="dialog-message">这个大类下面的池和事件也会被删除。</div>' +
        '<div class="impact danger">将删除 ' + pools.length + ' 个池、' + events + ' 条事件，并清理引用它们的故事方案 / 权重 / 池设置。此操作不可恢复。</div>'+removalNotice(pools.map(p=>p.name)),
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '删除大类', cls: 'danger', act: 'deleteCategoryDo' }]));
    }
    if (m.type === 'movePool') {
      const pool = m.pool;
      const p = poolDef(pool);
      return dialogHtml('移动池「' + poolDisplay(pool) + '」',
        '<p class="dialog-message">当前大类：' + esc(p ? p.category : '') + '。选择新的大类（列表沿用当前大类）。</p>' +
        '<div class="radio-list">' + DATA.categories.map((c) =>
          '<label class="radio-row"><input type="radio" name="moveCat" value="' + esc(c) + '"' + (p && p.category === c ? ' checked' : '') + '> ' + esc(c) + '</label>').join('') +
        '</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '移动', cls: 'primary', act: 'movePoolDo' }]));
    }
    if (m.type === 'manage') {
      const body =
        '<div class="manage-section manage-data"><div class="manage-title">导入 / 导出</div>' +
          '<div class="manage-btn-row">' +
            '<button type="button" class="btn primary" data-act="evExportAsk">导出事件包…</button>' +
            '<button type="button" class="btn sec" data-act="evImportAsk">导入事件包…</button>' +
          '</div>' +
          '<div class="note" style="margin-top:6px">导出当前事件库、标签与池设置；导入可选合并，或以文件为准。导入不会自动改写你的「我的故事」。</div>' +
        '</div>' +
        '<div class="note">大类用来分组池子；删除大类只会删掉它下面的事件池与事件。</div>' +
        '<div class="manage-section"><div class="manage-title">新增故事大类</div>' +
          '<div style="display:flex;gap:6px"><input class="input" id="newCategoryName" placeholder="新大类名称" aria-label="新大类名称">' +
          '<button type="button" class="btn" data-act="newCategoryDo">新增</button></div></div>' +
        '<div class="manage-section"><div class="manage-title">现有大类</div>' +
          DATA.categories.map((c) => {
            const ps = poolsOfCategory(c);
            return '<div class="manage-row"><div class="manage-row-main"><div class="manage-row-name">' + esc(c) + '</div>' +
              '<div class="manage-row-stat">' + ps.length + ' 池 · ' + ps.reduce((n, p) => n + p.events.length, 0) + ' 条</div></div>' +
              '<button type="button" class="btn danger sm" data-act="deleteCategoryAsk" data-cat="' + esc(c) + '">删除</button></div>';
          }).join('') +
        '</div>' +
        '<details class="defaults-details manage-advanced">' +
          '<summary><span>高级重置</span><span class="sum-note">清空事件库 · 恢复官方 · 恢复出厂</span></summary>' +
          '<div class="defaults-body">' +
            '<div class="note">更新对比只处理「官方内容怎么采纳」，不替代这里：本地删错了、想白板重来、想彻底清空自定义时仍要用。</div>' +
            '<div class="manage-btn-row" style="margin-top:9px">' +
              '<button type="button" class="btn danger sm" data-act="resetAsk" data-kind="clear">清空事件库…</button>' +
              '<button type="button" class="btn sm" data-act="resetAsk" data-kind="official">恢复官方内容…</button>' +
              '<button type="button" class="btn danger sm" data-act="resetAsk" data-kind="factory">恢复出厂设置…</button>' +
            '</div>' +
          '</div>' +
        '</details>' +
        '<div class="footnote">现版事件库会隐藏系统池「日程」（出厂包 33 个池键中的 1 个）；浏览页显示 ' + DATA.pools.length + ' 池。</div>';
      return dialogHtml('事件库管理', body, actionsHtml([{ label: '完成', cls: 'primary', act: 'closeModal' }]), { wide: true });
    }
    if (m.type === 'resetConfirm') {
      const meta = {
        clear: {
          title: '清空事件库？',
          desc: '清空后事件库会变成空的；大类、标签库、池子设置与「我的故事」不会跟着清空（之后导入事件包也不会自动把名单加回来）。',
          action: '清空事件库'
        },
        official: {
          title: '恢复官方内容？',
          desc: '事件库、标签库、大类与池子设置会换回官方出厂内容；「我的故事」与权重保持不动。',
          action: '恢复官方'
        },
        factory: {
          title: '恢复出厂设置？',
          desc: '清空所有自定义，回到刚装好脚本的状态。API 配置与界面位置不动，本聊天进度也不动。',
          action: '恢复出厂'
        }
      };
      const x = meta[m.kind] || meta.clear;
      const body = '<p class="dialog-message">' + x.desc + '</p>' +
        '<div class="impact danger">这是不可撤销的操作。请核对操作范围。</div>' +
        '<div class="note">更新对比只处理「官方内容怎么采纳」，不替代本地清空、恢复或重置。</div>';
      return dialogHtml(x.title, body,
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '确认' + x.action, cls: 'danger-solid', act: 'resetAck' }]));
    }
    if (m.type === 'batchDelete') {
      const count = Number(m.count) || 0;
      return dialogHtml('删除选中的 ' + count + ' 条事件？',
        '<div class="dialog-message">这些事件会从当前池里删除。</div>' +
        '<div class="impact danger">只删除事件库里的条目；方案和聊天里的权重不受影响。删除不可恢复。</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '删除 ' + count + ' 条', cls: 'danger', act: 'batchDeleteDo' }]));
    }
    if (m.type === 'deleteEvent') {
      const p = m.pool, id = m.id;
      const ev = eventFound(p, id);
      if (!ev) return '';
      return dialogHtml('删除这条事件？',
        '<div class="dialog-message">' + esc(String(ev.t || '').slice(0, 180)) + (String(ev.t || '').length > 180 ? '…' : '') + '</div>' +
        '<div class="impact danger">删除后，它会从事件库消失；当前聊天/故事方案里的权重不受影响。</div>',
        actionsHtml([{ label: '取消', act: 'closeModal' }, { label: '删除事件', cls: 'danger', act: 'deleteEventDo' }]));
    }
    return dialogHtml('提示', '<p class="dialog-message">这个弹窗还没接通。</p>', actionsHtml([{ label: '关闭', act: 'closeModal' }]));
  }

  // ───────────────────────────── 页面动作（跑团） ─────────────────────────────

  function setProbValue(value, direct) {
    const n = clamp(value, 0, 100);
    currentChat().prob = n;
    if (direct) {
      for (const el of $$('[data-prob-label]')) el.textContent = n + '%';
      const slider = document.querySelector('[data-input="prob"]');
      if (slider) slider.value = String(n);
      if (slider) slider.style.setProperty('--p', n + '%');
    } else {
      apply(() => {});
    }
  }
  function setTheme(theme) {
    if (!['night', 'ocean', 'mono', 'ivory', 'rice', 'mist'].includes(theme)) return;
    state.theme=theme;
    const frame=$('#frame');
    if(frame)frame.dataset.theme=theme;
    for(const el of document.querySelectorAll('[data-color]'))el.setAttribute('aria-pressed',String(el.dataset.color===theme));

  }

  function goTab(tab) {
    if (!TABS.some(([id]) => id === tab)) return;
    if (state.tab === 'library' && tab !== 'library') {
      try { if (typeof session.sync === 'function') session.sync(true); } catch (e0) {}
    }
    apply(() => {
      studio.leave(); state.tab = tab;
      if (tab === 'run') state.runView = 'home';
      if (tab !== 'library') { state.batchMode = false; state.batchSel = []; state.libFromStory = false; }
      /* 「恢复首次使用状态」后：下次进入跑团时重新显示三屏引导。 */
      if (tab === 'run' && state.firstUse && !state.guide) state.guide = { step: 1, mode: 'first' };
    });
  }
  function quickStart(schemeName, opts) {
    if (!schemes[schemeName]) return;
    const keepGuide = !!(opts && opts.keepGuide);
    const chat = currentChat();
    const appliedToCurrent = !chat.custom;
    apply(() => {
      globalScheme = schemeName;
      if (appliedToCurrent) applySchemeToChat(chat.id, schemeName);
      if (keepGuide && state.guide) {
        if (state.guide.mode === 'first') state.firstUse = false;
        state.guide.step = 4;
      } else {
        state.firstUse = false;
        state.guide = null;
      }
      state.modal = null;
    });
    if (keepGuide) {
      try { if (typeof session.sync === 'function') session.sync(false); } catch (e0) {}
    }
    toast(appliedToCurrent ? '已把「' + schemeName + '」设为全局默认，并套用当前聊天' : '已把「' + schemeName + '」设为全局默认，当前聊天保留自己的方案', 'ok');
  }

  // ───────────────────────────── 新手引导（四屏）─────────────────────────────
  /* 1/4 这是什么 → 2/4 选模型与世界书设置（带平均每轮 Token 估算） → 3/4 先选个口味 → 4/4 一轮怎么转 */
  function guideHtml() {
    const g = state.guide;
    if (!g) return '';
    const n = (g.step === 2 || g.step === 3 || g.step === 4) ? g.step : 1;
    const defBook = {
      flavor: 'gemini', auto: true, activeLabel: '全开',
      modes: [
        { label: '极简', title: '① 极简', desc: '超省 token，只在有事件时推送 GM 规则，其他一律不开', avg: 1060 },
        { label: '推荐', title: '② 重预设推荐', desc: '10k+ 的重预设选这个，减少指令打架', avg: 2290 },
        { label: '全开', title: '③ 轻预设 & 完整体验（全开）', desc: '全部官方 GM 规则与暗线常驻，完整跑团体验（默认）', avg: 3710 },
      ],
    };
    const bs = (typeof studio !== 'undefined' && studio && typeof studio.guideBook === 'function') ? studio.guideBook() : defBook;
    const fmtTok = (v) => String(Math.max(0, Math.round(Number(v) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const heads = { 1: '这是「外部事件抽签机」', 2: '开启 GM 规则世界书', 3: '先选个口味', 4: '一轮是怎么转的' };
    const bodies = {
      1: '它每轮按你设的比例，从事件库里抽一条，交给叙事者，<b>按当前剧情以合理方式写进正文</b>。<br>'
        + '你不需要改卡；配套的《GM引擎·自动》规则世界书已默认开启，接下来两步选好世界书档位与故事口味即可开玩。',
      2: '<div class="guide-sublabel">第一步：你主要用哪类模型？</div>'
        + '<div class="guide-flavors" role="group" aria-label="选择模型口味">'
        + '<button type="button" class="btn sm guide-flavor-btn' + (bs.flavor === 'gemini' ? ' primary' : '') + '" data-act="guideFlavor" data-flavor="gemini" aria-pressed="' + (bs.flavor === 'gemini') + '">Gemini</button>'
        + '<button type="button" class="btn sm guide-flavor-btn' + (bs.flavor === 'claude' ? ' primary' : '') + '" data-act="guideFlavor" data-flavor="claude" aria-pressed="' + (bs.flavor === 'claude') + '">Claude</button>'
        + '</div>'
        + '<div class="guide-sublabel guide-sublabel-2">第二步：选一个世界书设置（点选即自动开启）</div>'
        + '<div class="guide-book-list">'
        + bs.modes.map((m) => {
          const cur = bs.auto && bs.activeLabel === m.label;
          return '<button type="button" class="guide-book-opt' + (cur ? ' is-cur' : '') + '" data-act="guideBook" data-mode="' + esc(m.label) + '" aria-pressed="' + cur + '">'
            + '<span class="guide-book-top"><span class="guide-book-name">' + esc(m.title) + '</span><span class="guide-book-tok">≈ ' + fmtTok(m.avg) + ' tok/轮</span></span>'
            + '<span class="guide-book-desc">' + esc(m.desc) + '</span>'
            + '</button>';
        }).join('')
        + '</div>'
        + '<div class="guide-token-note">* Token 仅为平均每轮估算值（含世界书、调度台与记账协议），具体消耗以模型为准。若挂过旧版 GM 世界书请先手动停用。</div>',
      3: '两个按钮，选一个就把<b>权重、参与池、空轮推进方</b>一起配好。<br>'
        + '不确定选哪个 → 选「恋爱向」，以后随时能换。',
      4: '你发消息 → 引擎抽签 → 把「这一轮要发生什么」交给叙事者 → 它按当前剧情写进正文 → 收到回复后记账。<br><br>'
        + '<b>事件会被要求写进正文，不是模型的可选项</b>；但它可以选落地方式（直接 / 先写前兆 / 换个由头），实在不搭才允许留白。<br><br>'
        + '不喜欢就换：<b>抽签 / 注入 / 调权重 / 当轮立刻重roll</b>。',
    };
    const btn = (label, attrs, primary) => '<button type="button" class="btn ' + (primary ? 'primary ' : '') + 'guide-btn" ' + attrs + '>' + esc(label) + '</button>';
    let foot = '';
    if (n === 1) {
      foot = btn('开始配置', 'data-act="guideStep" data-step="2"', true) + btn('跳过，我自己摸', 'data-act="guideClose"', false);
    } else if (n === 2) {
      foot = btn('上一步', 'data-act="guideStep" data-step="1"', false) + btn('稍后再说', 'data-act="guideStep" data-step="3"', false);
    } else if (n === 3) {
      foot = btn('恋爱向', 'data-act="guidePick" data-scheme="恋爱向"', true) + btn('一般向', 'data-act="guidePick" data-scheme="一般向"', false)
        + btn('稍后再说', 'data-act="guideStep" data-step="4"', false);
    } else {
      foot = btn('上一步', 'data-act="guideStep" data-step="3"', false) + btn('知道了，开始玩', 'data-act="guideClose"', true);
    }
    return '<div class="guide-mask" role="dialog" aria-modal="true" aria-label="新手引导">'
      + '<div class="guide-card">'
      + '<div class="guide-kicker">新手引导 ' + n + '/4</div>'
      + '<div class="guide-title">' + heads[n] + '</div>'
      + '<div class="guide-body">' + bodies[n] + '</div>'
      + '<div class="guide-actions">' + foot + '</div>'
      + '<button type="button" class="guide-skip" data-act="guideClose">关闭（设置页可重看）</button>'
      + '</div></div>';
  }
  function startGuide(mode) {
    apply(() => {
      if (state.modal) state.modal = null;
      state.guide = { step: 1, mode: mode === 'first' ? 'first' : 'replay' };
    });
  }
  function guideStep(n) {
    if (!state.guide) return;
    const step = Math.max(1, Math.min(4, Number(n) || 1));
    apply(() => { state.guide.step = step; });
  }
  function guidePick(name) {
    if (!state.guide) return;
    quickStart(String(name || '恋爱向'), { keepGuide: true });
    if (typeof maybeRxOnboard === 'function') maybeRxOnboard();
  }
  function guideClose() {
    const g = state.guide;
    if (!g) return;
    apply(() => {
      if (g.mode === 'first') state.firstUse = false;
      state.guide = null;
    });
    /* Esc / 遮罩关闭不走 click 按钮的冒泡：这里显式保存一次（首次引导把 seen 写回）。 */
    try { if (typeof session.sync === 'function') session.sync(false); } catch (e0) {}
    toast('新手引导已关闭 · 设置页可重看');
    if (typeof maybeRxOnboard === 'function') maybeRxOnboard();
  }

  // ───────────────────────────── 事件委派 ─────────────────────────────
  function handleClick(e) {
    // 点遮罩空白处关闭弹窗（点弹窗内容不关）
    if (e.target && (e.target.classList.contains('overlay') || e.target.id === 'overlayRoot')) {
closeModal();
      return;
    }
    if (e.target && e.target.classList && e.target.classList.contains('guide-mask')) {
      guideClose();
      return;
    }
    const actEl = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!actEl) return;
    const act = actEl.dataset.act;
    if(act==='loaderHelp')return studio.loaderHelp();
    if(act==='engineCheck')return gmUiCheckUpdate();
    const ds = actEl.dataset;
    if (act === 'openHelp') {
      if (!/^(run|story|ai)$/.test(ds.guide || '')) return;
      apply(() => { state.modal = { type: 'help', guide: ds.guide, returnKey: ds.helpReturn || '' }; });
      const dlg = document.querySelector('#overlayRoot .r17-help-dialog');
      if (dlg) { try { dlg.focus({ preventScroll: true }); } catch (e) {} }
      return;
    }
    if(NO_CHAT&&['togglePause','tempPreview','tempInject','tempClear','tempLock','openDark'].includes(act))return toast('请先进入聊天','warn');
    if (act === "studio") return studio.action(ds.x);


if(act==='closePanel'){session.sync();gmUiClose();return}

    if (act === 'goTab') { goTab(ds.tab); return; }
    if (act === 'closeModal') { closeModal(); return; }
    if (act === 'helpQ') { studio.helpToggle(actEl); return; }
    if (act === 'ioGoStory') {
      apply(() => { state.ioResult = null; state.modal = null; state.tab = 'run'; state.runView = 'story'; });
      return;
    }
    if (act === 'ioGoLibrary') {
      apply(() => { state.ioResult = null; state.modal = null; state.tab = 'library'; state.libraryTab = 'browse'; state.libraryCat = null; state.libraryPool = null; state.libFromStory = false; state.libSearch = ''; state.libFilterCat = ''; state.libFilterTags = []; });
      return;
    }
    if (act === 'storyOpenPool') {
      const p = poolDef(ds.pool);
      if (!p) { toast('这个池已经不在了', 'warn'); return; }
      const outList = document.querySelector('[data-scroll-keep="story-out"]');
      const outTop = outList ? outList.scrollTop : 0;
      apply(() => {
        studio.leave();
        state.storyOutScroll = outTop;
        state.tab = 'library';
        state.libraryTab = 'browse';
        state.libraryCat = p.category;
        state.libraryPool = p.name;
        state.libFromStory = true;
        state.batchMode = false;
        state.batchSel = [];
        state.libSearch = '';
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.libEventEdit = null;
        state.libEventDraft = null;
      }, { top: true });
      return;
    }
    if (act === 'backToStory') {
      if (state.tab === 'library') {
        try { if (typeof session.sync === 'function') session.sync(true); } catch (e0) {}
      }
      const restoreOutTop = state.storyOutScroll || 0;
      apply(() => {
        studio.leave();
        state.tab = 'run';
        state.runView = 'story';
        state.libFromStory = false;
        state.batchMode = false;
        state.batchSel = [];
        state.libEventEdit = null;
        state.libEventDraft = null;
      });
      if (restoreOutTop > 0) {
        const outList = document.querySelector('[data-scroll-keep="story-out"]');
        if (outList) outList.scrollTop = restoreOutTop;
      }
      return;
    }
    if (act === 'ioAddStory') {
      const r = state.ioResult;
      if (!r) return;
      if (NO_CHAT) { toast('进入聊天后，才能加入「我的故事」', 'warn'); return; }
      const list = (Array.isArray(r.pools) ? r.pools : []).filter((n) => poolDef(n));
      if (!list.length) { toast('没有可加入的池', 'warn'); return; }
      const eff = getEffective(state.scene);
      const missing = list.filter((n) => eff.pools[n] == null);
      apply(() => {
        for (const n of missing) addPoolToCurrent(n);
        const now = getEffective(state.scene);
        r.storyDone = { added: missing.length, already: list.length - missing.length, totalPools: Object.keys(now.pools || {}).length, totalWeight: weightSum(now.pools || {}) };
      });
      if (missing.length) toast('已把 ' + missing.length + ' 个池加入「我的故事」（本聊天）', 'ok');
      else toast('这些池已经在「我的故事」里了', '');
      return;
    }

    if (act === 'gotoHome') { apply(() => { state.runView = 'home'; }); return; }
    if (act === 'fullTitle') { openModal('title'); return; }
    if (act === 'togglePause') {
      apply(() => { state.paused = !state.paused; });
      return;
    }
    if (act === 'probMinus' || act === 'probPlus') {
      const delta = act === 'probMinus' ? -5 : 5;
      apply(() => { currentChat().prob = clamp((Number(currentChat().prob) || 0) + delta, 0, 100); });
      return;
    }
    if (act === 'toggleBProb') { apply(() => { state.bProbOpen = !state.bProbOpen; }); return; }
    if (act === 'openStory') { apply(() => { state.runView = 'story'; }); return; }
    if (act === 'chatBlockList') { apply(() => state.chatBlockOpen = !state.chatBlockOpen); return; }
    if (act === 'chatBlockRestore') {
      const item = state.chatBlocks[Number(actEl.dataset.index)];
      if (item) setChatBlock(item, false);
      return;
    }
    if (act === 'openRound') { if(state.layout==='a') apply(()=>state.roundOpen=!state.roundOpen); else openModal('round'); return; }
    if (act === 'openDark') { apply(() => { state.runView = 'dark'; }); return; }
    if(act==='openCalendar')return apply(()=>{state.runView='calendar'});
    if (act === 'quickStart') { quickStart(ds.scheme); return; }
    if (act === 'guideStep') { guideStep(ds.step); return; }
    if (act === 'guideFlavor') { if (studio.guideSetFlavor) studio.guideSetFlavor(ds.flavor); return; }
    if (act === 'guideBook') { if (studio.guidePickBook) studio.guidePickBook(ds.mode); return; }
    if (act === 'guidePick') { guidePick(ds.scheme); return; }
    if (act === 'guideClose') { guideClose(); return; }
    if (act === 'apiConfig') { studio.api(); return; }
    if (act === 'blockedTagRemove') {
      const name = String(ds.tag || '');
      if (!name) return;
      apply(() => { state.blockedTags = (state.blockedTags || []).filter((x) => x !== name); });
      toast('已解除屏蔽标签「' + name + '」', 'ok');
      return;
    }
    if (act === 'toggleDecay') {
      apply(() => { cfg.adaptiveDecay = cfg.adaptiveDecay === false; });
      return;
    }
    if (act === 'togglePush') {
      const eff = getEffective(state.scene);
      if (eff.kind === 'none') { toast('先给这个聊天选一份方案或添加池，再打开空轮推进', 'warn'); return; }
      let nowOn = false;
      apply(() => {
        const custom = currentEditCustom();
        custom.pushOn = custom.pushOn !== true;
        markChatTuned(currentChat());
        nowOn = custom.pushOn;
      });
      toast('空轮推进方：' + (nowOn ? '已开启' : '已关闭') + '（随本聊天 / 方案保存）', nowOn ? 'ok' : '');
      return;
    }
    if (act === 'toggleDark') {
      apply(() => { state.darkOn = !state.darkOn; });
      toast('暗线：' + (state.darkOn ? '已开启' : '已关闭（已有暗线冻结保留）'));
      return;
    }

    // 临时安排
    if (act === 'tempPreview') { tempPreview(); return; }
    if (act === 'tempLock') { tempLock(); return; }
    if (act === 'tempClear') { tempClear(); return; }
    if (act === 'tempInject') { if(!studio.engine())return toast('请先开启引擎','warn'); tempInject(); return; }
    if (act === 'tempSaveInspiration') { tempSaveInspiration(); return; }
    if (act === 'maskAsk') { openModal('mask'); return; }
    if (act === 'maskSave') { tempMaskSave(); return; }

    // 我的故事
    if (act === 'restoreFollow') {
      const chat = currentChat();
      const card = currentCard();
      if (!chat.custom) return;
      const hasCardDefault = !!(card && card.defaultScheme && schemes[card.defaultScheme]);
      const target = hasCardDefault ? '角色卡默认' : ((globalScheme && schemes[globalScheme]) ? '全局默认' : '');
      if (!target) { toast('当前没有可恢复的默认名单', 'warn'); return; }
      apply(() => { chat.custom = null; });
      toast('已恢复跟随' + target, 'ok');
      return;
    }
    if (act === 'schemeSaveAsAsk') { openModal('schemeSaveAs'); return; }
    if (act === 'schemeSaveAsDo') {
      const input = document.getElementById('schemeSaveName');
      const name = String(input ? input.value : '').trim();
      if (!name) { toast('先填一个方案名', 'warn'); return; }
      if (schemes[name]) { toast('已有同名方案，换个名字', 'warn'); return; }
if(schemes[name]?.builtin||Object.hasOwn(Object.prototype,name))return toast('请换一个方案名','warn');
      const eff = getEffective(state.scene);
      const pools = clonePools(eff.pools);
      if (!Object.keys(pools).length) { toast('当前没有名单可另存', 'warn'); return; }
      apply(() => {
        schemes[name] = { name, builtin: false, pools, push: clonePush(eff.push), pushOn: eff.pushOn === true, writingBound: false, snapshot: null };
        SCHEME_ORDER.push(name);
        applySchemeToChat(state.scene, name);
        state.modal = null;
      });
      toast('已另存为「' + name + '」并切过去', 'ok');
      return;
    }
    if (act === 'schemeSaveAsk') {
      const eff = getEffective(state.scene);
      if (!eff.schemeName || !schemes[eff.schemeName]) { toast('当前没有可保存的方案名', 'warn'); return; }
      if (schemes[eff.schemeName].builtin) { toast('内置方案不可覆盖，请用另存为', 'warn'); return; }
      openModal('saveScheme', { scheme: eff.schemeName });
      return;
    }
    if (act === 'saveSchemeDo') {
      const name = state.modal && state.modal.scheme;
      const s = schemes[name];
      if (!s || s.builtin) { closeModal(); return; }
      const eff = getEffective(state.scene);
      apply(() => {
        s.pools = clonePools(eff.pools);
        s.push = clonePush(eff.push);
        s.pushOn = eff.pushOn === true;
        applySchemeToChat(state.scene,name);
        state.modal = null;
      });
      toast('已保存方案「' + name + '」', 'ok');
      return;
    }
    if (act === 'schemeRestore') {
      const eff = getEffective(state.scene);
      const s = eff.schemeName ? schemes[eff.schemeName] : null;
      if (!s) { toast('当前没有可还原的方案', 'warn'); return; }
      if (!currentChat().custom) { toast('已经是方案存下的样子', ''); return; }
      apply(() => {
        const custom = currentChat().custom;
        custom.pools = clonePools(s.pools);
        custom.push = clonePush(s.push);
        custom.pushOn = s.pushOn === true;
        custom.tuned = false;
        custom.frozen = false;
      });
      toast('已还原到方案存下的样子', 'ok');
      return;
    }
    if (act === 'schemeDeleteAsk') {
      const eff = getEffective(state.scene);
      if (!eff.schemeName || !schemes[eff.schemeName]) { toast('当前没有可删除的方案', 'warn'); return; }
      if (schemes[eff.schemeName].builtin) { toast('内置方案不可删除', 'warn'); return; }
      openModal('deleteScheme', { scheme: eff.schemeName });
      return;
    }
    if (act === 'schemeDeleteDo') {
      const name = state.modal && state.modal.scheme;
      apply(() => {
        deleteScheme(name);
        state.modal = null;
      });
      toast('已删除方案「' + name + '」', 'ok');
      return;
    }

    if (act === 'cardDefaultAsk') {
      const chat = currentChat(); const card = currentCard();
      if (!card) { toast('当前聊天没有可绑定的角色卡', 'warn'); return; }
      const eff = getEffective(state.scene);
      if (!eff.schemeName || !schemes[eff.schemeName]) { toast('当前聊天没有可绑定的方案，请先选方案或另存为', 'warn'); return; }
      if (chat.custom && !sameWeights(chat.custom.pools, schemes[eff.schemeName].pools)) {
        // 仍然可以绑定方案本身；弹窗会明确提醒临时改动不会带入
      }
      openModal('cardDefault', { scheme: eff.schemeName });
      return;
    }
    if (act === 'cardDefaultDo') {
      const m = state.modal; if (!m) return;
      const card = currentCard();
      const applyNow = !!(document.getElementById('cardDefaultApply') && document.getElementById('cardDefaultApply').checked);
      if (!card || !schemes[m.scheme]) return;
      apply(() => {
        setCardDefault(card.id, m.scheme, applyNow);
        state.modal = null;
      });
      toast('已把「' + m.scheme + '」设为卡「' + card.name + '」的默认' + (applyNow ? '；本聊天已套用' : '；已有聊天保留'), 'ok');
      return;
    }
    if (act === 'unbindCardAsk') { openModal('unbindCard'); return; }
    if (act === 'unbindCardDo') {
      const card = currentCard();
      if (!card) return;
      apply(() => { unbindCard(card.id); state.modal = null; });
      toast('已解除本卡默认绑定，未微调的跟随聊天改用全局默认', 'ok');
      return;
    }
    if (act === 'addAllPools') {
      apply(() => { addAllPoolsToCurrent(); });
      toast('已把全部池加入我的故事（只改本聊天）', 'ok');
      return;
    }
    if (act === 'equalizePools') {
      const targets = equalWeightTargets(getEffective(state.scene).pools);
      if (!session.ctx.chat || !targets.length) return;
      studio.ask('将本聊天的 ' + targets.length + ' 个池调到 10，让所有已启用的池基础权重相同？权重为 0 的池、未加入的池和已存方案都不变。', () => {
        if (session.failed || session.ctx.stamp !== gmRContext().stamp) {
          apply(() => {});
          toast('请在当前聊天重新打开面板', 'warn');
          return;
        }
        apply(() => {
          const custom = currentEditCustom();
          for (const name of targets) custom.pools[name] = 10;
          markChatTuned(currentChat());
        }, { keepNestedScroll: true });
        toast('本聊天已均权，仍可逐池调整', 'ok');
      });
      return;
    }
    if (act === 'clearPools') {
      studio.ask('清空本聊天的参与池名单？空名单不会抽取常规池事件，已存方案不变。',()=>{
        apply(()=>{clearCurrentPools();state.storyOutOpen=true});
        toast('已清空本聊天的参与池名单，可在未加入的池里加回','ok');
      });
      return;
    }
    if (act === 'addPoolAsk') { openModal('addPool', { query: '' }); return; }
    if (act === 'addPoolFromModal' || act === 'addPoolFromStoryOut') {
      const pool = ds.pool;
      if (!pool) return;
      apply(() => { addPoolToCurrent(pool); }, { keepNestedScroll: true });
      toast('已加入「' + poolDisplay(pool) + '」', 'ok');
      return;
    }
    if (act === 'removePool') {
      const pool = ds.pool;
      apply(() => { removePoolFromCurrent(pool); });
      toast('已移出「' + poolDisplay(pool) + '」，可在下方未加入的池里点「加入」回来', 'ok');
      return;
    }
    if (act === 'toggleStoryOut') {
      state.storyOutOpen = !state.storyOutOpen;
      apply(() => {});
      return;
    }
    if (act === 'toggleStoryCat') {
      const cat = ds.cat;
      apply(() => { state.storyCollapsed[cat] = !state.storyCollapsed[cat]; });
      return;
    }

    // 事件库 / 标签库
    if (act === 'batchToggle') {
      const p = batchPool();
      if (!p) return;
      apply(() => {
        state.batchMode = !state.batchMode;
        state.batchSel = [];
      });
      return;
    }
    if (act === 'batchSelectAll') {
      const p = batchPool();
      if (!p) return;
      apply(() => { state.batchSel = p.events.map((ev) => String(ev.id)); });
      return;
    }
    if (act === 'batchClear') {
      apply(() => { state.batchSel = []; });
      return;
    }
    if (act === 'batchMove') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { toast('先勾选至少一条事件', 'warn'); return; }
      const el = document.getElementById('batchMoveTo');
      const to = poolDef(el ? el.value : '');
      if (!to || to.name === p.name) { toast('请选择一个别的目标池', 'warn'); return; }
      let moved = 0;
      apply(() => {
        moved = moveEventsToPool(p, to, events);
        state.batchSel = [];
        if (!p.events.length) state.batchMode = false;
      });
      if (moved) toast('已把 ' + moved + ' 条事件移到「' + to.display + '」', 'ok');
      return;
    }
    if (act === 'batchSetCd') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { toast('先勾选至少一条事件', 'warn'); return; }
      const el = document.getElementById('batchCd');
      const raw = el ? String(el.value).trim() : '';
      const num = Number(raw);
      if (!raw || !Number.isFinite(num) || num < 0) { toast('填一个不小于 0 的冷却', 'warn'); return; }
      const cd = clamp(Math.round(num), 0, 9999);
      apply(() => { for (const ev of events) ev.cd = cd; });
      toast('已把 ' + events.length + ' 条事件的冷却改为 ' + cd, 'ok');
      return;
    }
    if (act === 'batchAddTag' || act === 'batchDelTag') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { toast('先勾选至少一条事件', 'warn'); return; }
      const el = document.getElementById('batchTag');
      const tag = el ? el.value : '';
      if (!tag) { toast('先选一个标签', 'warn'); return; }
      const adding = act === 'batchAddTag';
      let changed = 0;
      apply(() => {
        for (const ev of events) {
          if (!Array.isArray(ev.tags)) ev.tags = [];
          const has = ev.tags.includes(tag);
          if (adding && !has) { ev.tags.push(tag); changed++; }
          else if (!adding && has) { ev.tags = ev.tags.filter((x) => x !== tag); changed++; }
        }
      });
      toast(changed
        ? (adding ? '已给 ' + events.length + ' 条事件加上标签「' + tag + '」' : '已从 ' + events.length + ' 条事件删除标签「' + tag + '」')
        : (adding ? '选中的事件都已经有「' + tag + '」' : '选中的事件都没有「' + tag + '」'), 'ok');
      return;
    }
    if (act === 'batchSetSub') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { toast('先勾选至少一条事件', 'warn'); return; }
      const el = document.getElementById('batchSub');
      const name = el ? el.value : '';
      apply(() => {
        for (const ev of events) {
          if (name) ev.sub = name;
          else delete ev.sub;
        }
      });
      toast(name ? '已把 ' + events.length + ' 条事件的子风味设为「' + name + '」' : '已把 ' + events.length + ' 条事件的子风味恢复为跟随池基调', 'ok');
      return;
    }
    if (act === 'batchOnceOn' || act === 'batchOnceOff') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { toast('先勾选至少一条事件', 'warn'); return; }
      const on = act === 'batchOnceOn';
      let changed = 0;
      apply(() => {
        for (const ev of events) {
          if (!Array.isArray(ev.tags)) ev.tags = [];
          const has = ev.tags.includes('一次性');
          if (on && !has) { ev.tags.push('一次性'); changed++; }
          else if (!on && has) { ev.tags = ev.tags.filter((x) => x !== '一次性'); changed++; }
        }
      });
      toast(changed
        ? (on ? '已把 ' + events.length + ' 条事件标为一次性' : '已取消 ' + events.length + ' 条事件的一次性')
        : (on ? '选中的事件已经都是一次性' : '选中的事件都不是一次性'), 'ok');
      return;
    }
    if (act === 'batchDeleteAsk') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { toast('先勾选至少一条事件', 'warn'); return; }
      openModal('batchDelete', { count: events.length });
      return;
    }
    if (act === 'batchDeleteDo') {
      const p = batchPool();
      const events = batchSelectedEvents(p);
      if (!events.length) { closeModal(); return; }
      const ids = new Set(events.map((ev) => String(ev.id)));
      apply(() => {
        p.events = p.events.filter((ev) => !ids.has(String(ev.id)));
        state.batchSel = [];
        state.modal = null;
        if (!p.events.length) state.batchMode = false;
      });
      toast('已删除 ' + events.length + ' 条事件', 'ok');
      return;
    }
    if (act === 'libTab') {
      const tab = ds.tab;
      if (!['browse', 'tags', 'ai'].includes(tab)) return;
      apply(() => {
        state.libraryTab = tab;
        state.libFromStory = false;
        state.libEventEdit = null;
        state.libEventDraft = null;
        state.modal = null;
        state.batchMode = false;
        state.batchSel = [];
      });
      return;
    }
    if (act === 'libRoot') {
      apply(() => {
        state.libraryTab = 'browse';
        state.libraryCat = null;
        state.libraryPool = null;
        state.libFromStory = false;
        state.batchMode = false;
        state.batchSel = [];
        state.libSearch = '';
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.libEventEdit = null;
        state.libEventDraft = null;
      });
      return;
    }
    if (act === 'libCat') {
      const cat = ds.cat;
      if (!cat || !DATA.categories.includes(cat)) return;
      apply(() => {
        state.libraryTab = 'browse';
        state.libraryCat = cat;
        state.libraryPool = null;
        state.libFromStory = false;
        state.batchMode = false;
        state.batchSel = [];
        state.libSearch = '';
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.libEventEdit = null;
        state.libEventDraft = null;
      });
      return;
    }
    if (act === 'libPool') {
      const p = poolDef(ds.pool);
      if (!p) { toast('这个池已经不在了', 'warn'); return; }
      apply(() => {
        state.libraryTab = 'browse';
        state.libraryCat = p.category;
        state.libraryPool = p.name;
        state.libFromStory = false;
        state.batchMode = false;
        state.batchSel = [];
        state.libSearch = '';
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.libEventEdit = null;
        state.libEventDraft = null;
      });
      return;
    }
    if (act === 'libClearSearch') {
      apply(() => { state.libSearch = ''; state.batchMode = false; state.batchSel = []; });
      return;
    }
    if (act === 'libClearCriteria') {
      apply(() => {
        state.libSearch = '';
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.batchMode = false;
        state.batchSel = [];
      });
      return;
    }
    if (act === 'tagClearSearch') {
      apply(() => { state.tagSearch = ''; });
      return;
    }
    if (act === 'libFilterAsk') { openModal('filter'); return; }
    if (act === 'libFilterApply') {
      const catEl = $$('input[name="libFilterCat"]').find((el) => el.checked);
      const tagEls = $$('input[name="libFilterTag"]').filter((el) => el.checked).map((el) => el.value);
      apply(() => {
        state.libFilterCat = catEl ? catEl.value : '';
        state.libFilterTags = tagEls;
        state.batchMode = false;
        state.batchSel = [];
        state.modal = null;
      });
      return;
    }
    if (act === 'libFilterClearDo') {
      apply(() => {
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.batchMode = false;
        state.batchSel = [];
        state.modal = null;
      });
      return;
    }
    if (act === 'libManageAsk') { openModal('manage'); return; }
    if (act === 'evExportAsk') { studio.io(true); return; }
    if (act === 'evImportAsk') { studio.io(false); return; }
if(act==='resetAsk')return session.action(({clear:gmEvClearAll,official:gmEvRestoreFactory,factory:gmResetAllCustom})[ds.kind]);
    if (act === 'newPoolAsk') { openModal('newPool'); return; }
    if (act === 'newPoolDo') {
      const nameEl = document.getElementById('newPoolName');
      const catEl = document.getElementById('newPoolCategory');
      const introEl = document.getElementById('newPoolIntro');
      const name = String(nameEl ? nameEl.value : '').trim();
      const category = String(catEl ? catEl.value : '').trim();
      const intro = String(introEl ? introEl.value : '').trim();
      if(Object.hasOwn(Object.prototype,name)||['日程','AI 生成','prototype'].includes(name))return toast('这个池名已保留','warn');if (!name) { toast('先填一个池名', 'warn'); return; }
      if (!DATA.categories.includes(category)) { toast('先选一个大类', 'warn'); return; }
      if (DATA.pools.some((p) => p.name === name || p.display === name)) { toast('已经有一个同名池了', 'warn'); return; }
      if (DATA.tags.some((t) => t.name === name)) { toast('池名不能和标签重名', 'warn'); return; }
      apply(() => {
        DATA.pools.push({
          name, display: name, category, land: 2, quiet: 1,
          scale: '尺度-中·位移与揭露', intro,
          writer: { on: false, topic: '', flavors: [] },
          events: []
        });
        state.libraryTab = 'browse';
        state.libraryCat = category;
        state.libraryPool = name;
        state.batchMode = false;
        state.batchSel = [];
        state.libSearch = '';
        state.libFilterCat = '';
        state.libFilterTags = [];
        state.libEventEdit = null;
        state.libEventDraft = null;
        state.modal = null;
      });
      toast('已新建池「' + name + '」', 'ok');
      return;
    }
    if (act === 'poolSettingsAsk') { openModal('poolSettings', { pool: ds.pool }); return; }
    if (act === 'poolSpecialAsk') {
      /* 直接打开池设置并滚到「超随机 / 番外专项设置」区（studio.poolFields 里的 #dynamicFields）。 */
      openModal('poolSettings', { pool: ds.pool });
      setTimeout(() => {
        try {
          const el = document.getElementById('dynamicFields');
          if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash-target'); }
        } catch (e0) {}
      }, 80);
      return;
    }
    if (act === 'poolMoreAsk') { openModal('poolMore', { pool: ds.pool }); return; }
    if (act === 'poolMoveAsk') { openModal('movePool', { pool: ds.pool }); return; }
    if (act === 'poolRenameAsk') {
      const p = poolDef(ds.pool);
      if (!p) return;
      if (p.name === '自定义' || p.name === '超随机' || p.name === '超随机·大世界') { toast('动态池暂时不支持重命名', 'warn'); return; }
      openModal('renamePool', { pool: ds.pool });
      return;
    }
    if (act === 'poolRenameDo') {
      const m = state.modal; if (!m) return;
      const p = poolDef(m.pool); if (!p) { closeModal(); return; }
      const el = document.getElementById('renamePoolName');
      const newName = String(el ? el.value : '').trim();
      if(Object.hasOwn(Object.prototype,newName)||['日程','AI 生成','prototype'].includes(newName))return toast('这个池名已保留','warn');if (!newName) { toast('先填一个新池名', 'warn'); return; }
      if (newName === p.name) { closeModal(); return; }
      if (DATA.pools.some((x) => x !== p && (x.name === newName || x.display === newName))) { toast('已经有一个同名池了', 'warn'); return; }
      if (DATA.tags.some((t) => t.name === newName)) { toast('池名不能和标签重名', 'warn'); return; }
      apply(() => { renamePoolData(m.pool, newName); state.modal = null; });
      toast('已把池改名为「' + newName + '」', 'ok');
      return;
    }
    if (act === 'poolDeleteAsk') {
      const p = poolDef(ds.pool);
      if (!p) return;
      if (p.name === '自定义' || p.name === '超随机' || p.name === '超随机·大世界') { toast('动态池暂时不支持删除', 'warn'); return; }
      openModal('deletePool', { pool: ds.pool });
      return;
    }
    if (act === 'poolDeleteDo') {
      const m = state.modal; if (!m) return;
      const p = poolDef(m.pool); if (!p) { closeModal(); return; }
      if (p.name === '自定义' || p.name === '超随机' || p.name === '超随机·大世界') { toast('动态池暂时不支持删除', 'warn'); return; }
      apply(() => { deletePoolData(m.pool); state.modal = null; });
      toast('已删除池「' + p.display + '」', 'ok');
      return;
    }
    if (act === 'poolSettingsDo') {
      const m = state.modal; if (!m) return;
      const p = poolDef(m.pool); if (!p) { closeModal(); return; }
      const catEl = document.getElementById('poolCategory');
      const introEl = document.getElementById('poolIntro');
      const scaleEl = document.getElementById('poolScale');
      const landEl = document.getElementById('poolLand');
      const quietEl = document.getElementById('poolQuiet');
      const writerOnEl = document.getElementById('poolWriterOn');
      const writerTopicEl = document.getElementById('poolWriterTopic');
      const inStoryEl = document.getElementById('poolInStory');
      const weightEl = document.getElementById('poolStoryWeight');
      const newCat = catEl ? catEl.value : p.category;
      if (!DATA.categories.includes(newCat)) { toast('请选择一个有效的大类', 'warn'); return; }
      const chat = currentChat();
      const eff = getEffective(state.scene);
      const wasIn = eff.pools[p.name] != null;
      if(!studio.commitPool(p)) return;
      const prevWeight = wasIn ? Number(eff.pools[p.name]) : null;
      const inStory = !!(inStoryEl && inStoryEl.checked);
      const weight = clamp(weightEl ? weightEl.value : 0, 0, 60);
      apply(() => {
        const oldName = p.name;
        p.category = newCat;
        p.intro = introEl ? String(introEl.value || '') : p.intro;
        p.scale = scaleEl ? scaleEl.value : p.scale;
        p.land = clamp(landEl ? landEl.value : p.land, 0, 20);
        if(quietEl)p.quiet = quietEl.value===''?null:Math.round(clamp(quietEl.value,0,10));
        p.writer = p.writer || { on: false, topic: '', flavors: [] };
        p.writer.on = !!(writerOnEl && writerOnEl.checked);
        p.writer.topic = writerTopicEl ? String(writerTopicEl.value || '') : p.writer.topic;
        if (inStory !== wasIn || (inStory && weight !== prevWeight)) {
          const custom = ensureChatCustom(chat.id);
          if (inStory) custom.pools[oldName] = weight;
          else delete custom.pools[oldName];
          markChatTuned(chat);
        }
        if (state.libraryPool === p.name) state.libraryCat = newCat;
        state.modal = null;
      });
      toast('已保存池设置', 'ok');
      return;
    }
    if (act === 'libOpenEvent') {
      const pool = ds.pool, id = ds.id;
      const ev = eventFound(pool, id);
      if (!ev) { toast('事件不存在', 'warn'); return; }
      apply(() => {
        state.libraryTab = 'browse';
        state.batchMode = false;
        state.batchSel = [];
        state.libEventEdit = { pool, id };
        state.libEventDraft = {
          pool, id: id, isNew: false,
          t: String(ev.t || ''),
          cd: ev.cd != null ? Number(ev.cd) : 60,
sub:ev.sub||'',tags:Array.isArray(ev.tags)?ev.tags.slice():[],land:ev.land!=null?String(ev.land):''
        };
      });
      return;
    }
    if (act === 'newEventAsk') {
      const p = poolDef(ds.pool);
      if (!p) { toast('这个池已经不在了', 'warn'); return; }
      apply(() => {
        state.libraryTab = 'browse';
        state.batchMode = false;
        state.batchSel = [];
        state.libEventEdit = { pool: p.name, id: null };
        state.libEventDraft = { pool: p.name, id: null, isNew: true, t: '', cd: 60, tags: [], land: '' };
      });
      return;
    }
    if (act === 'eventBack') {
      apply(() => { state.libEventEdit = null; state.libEventDraft = null; });
      return;
    }
    if (act === 'evTagPick') {
      const name = String(ds.tag || '');
      const draft = state.libEventDraft;
      if (!name || !draft) return;
      const section = eventTagSectionFor(name);
      apply(() => {
        const tags = Array.isArray(draft.tags) ? draft.tags.slice() : [];
        const has = tags.includes(name);
        if (section === 'push' || section === 'scale') {
          const rest = tags.filter((t) => eventTagSectionFor(t) !== section);
          draft.tags = has ? rest : rest.concat([name]);
        } else {
          draft.tags = has ? tags.filter((t) => t !== name) : tags.concat([name]);
        }
      });
      return;
    }
    if (act === 'eventSave') {
      const edit = state.libEventEdit;
      const d = state.libEventDraft;
      if (!edit || !d) return;
      const p = poolDef(d.pool);
      if (!p) { toast('所在池已经不在了', 'warn'); return; }
      const text = String(d.t || '').trim();
      if (!text) { toast('事件正文不能为空', 'warn'); return; }
      const cd = clamp(d.cd === '' ? 0 : d.cd, 0, 9999);
      const tags = Array.from(new Set(d.tags || [])).filter(Boolean);
      const rLand = parseEvLandRaw(d.land);
      if (!rLand.ok) { toast(rLand.msg, 'warn'); return; }
      if (edit.id) {
        const ev = eventFound(d.pool, edit.id);
        if (!ev) { toast('事件已经不存在了', 'warn'); return; }
        apply(() => {
          ev.t = text;
          ev.cd = cd;
          ev.tags = tags; if(d.sub) ev.sub=d.sub; else delete ev.sub;
          if (rLand.land == null) delete ev.land; else ev.land = rLand.land;
          state.libEventEdit = null;
          state.libEventDraft = null;
          state.modal = null;
        });
        toast('已保存事件', 'ok');
      } else {
        apply(() => {
          state.uiIdSeq += 1;
          p.events.push({
            id: 'e_ui_' + Date.now().toString(36) + '_' + state.uiIdSeq,
            cd, t: text, tags, ...(d.sub?{sub:d.sub}:{}), ...(rLand.land == null ? {} : { land: rLand.land })
          });
          state.libEventEdit = null;
          state.libEventDraft = null;
          state.modal = null;
        });
        toast('已新建事件', 'ok');
      }
      return;
    }
    if (act === 'openTagFromResult') {
      apply(() => {
        state.libraryTab = 'tags';
        state.tagSearch = String(ds.tag || '');
        state.libEventEdit = null;
        state.libEventDraft = null;
        state.modal = null;
      });
      return;
    }
    if (act === 'newCategoryDo') {
      const el = document.getElementById('newCategoryName');
      const name = String(el ? el.value : '').trim();
      if (!name) { toast('先填一个大类名', 'warn'); return; }
      if (DATA.categories.includes(name)) { toast('这个大类已经存在', 'warn'); return; }
      apply(() => { DATA.categories.push(name); state.modal = { type: 'manage' }; });
      toast('已新增大类「' + name + '」', 'ok');
      return;
    }
    if (act === 'deleteCategoryAsk') {
      const cat = ds.cat;
      if (!cat) return;
      openModal('deleteCategory', { category: cat });
      return;
    }
    if (act === 'deleteCategoryDo') {
      const cat = state.modal && state.modal.category;
      if (!cat) return;
      const removedPools = DATA.pools.filter((p) => p.category === cat).map((p) => p.name);
      for(const name of removedPools)deletePoolData(name);
      DATA.categories = DATA.categories.filter((c) => c !== cat);
      apply(() => {
        state.modal = { type: 'manage' };
        if (state.libraryCat === cat) { state.libraryCat = null; state.libraryPool = null; }
        if (removedPools.includes(state.libraryPool)) state.libraryPool = null;
        if (state.libFilterCat === cat) state.libFilterCat = '';
        state.libFilterTags = state.libFilterTags.filter((t) => findTag(t));
      });
      toast('已删除大类「' + cat + '」及它的 ' + removedPools.length + ' 个池', 'ok');
      return;
    }
    if (act === 'deleteEventAsk') {
      openModal('deleteEvent', { pool: ds.pool, id: ds.id });
      return;
    }
    if (act === 'deleteEventDo') {
      const m = state.modal;
      if (!m) return;
      const p = poolDef(m.pool); if (!p) return;
      const idx = p.events.findIndex((e) => String(e.id) === String(m.id));
      if (idx >= 0) p.events.splice(idx, 1);
      const wasEditing = state.libEventEdit &&
        String(state.libEventEdit.pool) === String(m.pool) &&
        String(state.libEventEdit.id) === String(m.id);
      apply(() => {
        state.modal = null;
        if (wasEditing) {
          state.libEventEdit = null;
          state.libEventDraft = null;
        }
      });
      toast('已删除事件', 'ok');
      return;
    }
    if (act === 'movePoolDo') {
      const m = state.modal; if (!m) return;
      const p = poolDef(m.pool); if (!p) return;
      const radio = document.querySelector('input[name="moveCat"]:checked');
      const newCat = radio ? radio.value : '';
      if (!newCat || !DATA.categories.includes(newCat)) { toast('请选择一个新大类', 'warn'); return; }
      const oldCat = p.category;
      p.category = newCat;
      apply(() => {
        state.modal = null;
        if (state.libraryPool === p.name) state.libraryCat = newCat;
      });
      toast('已把「' + poolDisplay(p.name) + '」移到「' + newCat + '」', 'ok');
      return;
    }
  }

  function handleChange(e) {
    const t = e.target;
    if (!t || !t.dataset) return;

    if (t.dataset.change === 'storyScheme') {
      const val = t.value;
      if (val === '__custom__') return;
      if (val === '') {
        const chat = currentChat();
        if (!chat.custom) return;
        const card = currentCard();
        const target = card && card.defaultScheme && schemes[card.defaultScheme] ? '角色卡默认' : ((globalScheme && schemes[globalScheme]) ? '全局默认' : '');
        apply(() => { chat.custom = null; });
        toast('已恢复跟随' + (target || '默认方案'), 'ok');
        return;
      }
      if (!schemes[val]) return;
      apply(() => { applySchemeToChat(state.scene, val); });
      toast('本聊天改用方案「' + val + '」；只影响本聊天', 'ok');
      return;
    }
    if (t.dataset.change === 'cardScheme') {
      const card = currentCard();
      if (!card) return;
      const val = String(t.value || '');
      if (val && !schemes[val]) return;
      apply(() => { setCardDefault(card.id, val); });
      toast(val ? '角色卡默认已改为「' + val + '」；没有本聊天专用的聊天会立即跟随' : '已清除角色卡默认；它们改为跟随全局', 'ok');
      return;
    }
    if (t.dataset.change === 'globalScheme') {
      const val = t.value;
      if (!schemes[val]) return;
      apply(() => { globalScheme = val; });
      toast('全局默认已改为「' + val + '」；只影响会落到全局的聊天', 'ok');
      return;
    }
    if (t.dataset.change === 'blockedTagAdd') {
      const name = String(t.value || '');
      if (!name) return;
      if (!state.blockedTags.includes(name)) {
        apply(() => { state.blockedTags.push(name); });
        toast('已屏蔽标签「' + name + '」', 'ok');
      }
      return;
    }
    if (t.dataset.change === 'batchPick') {
      const id = String(t.dataset.id || '');
      if (!id) return;
      apply(() => {
        const cur = state.batchSel || [];
        state.batchSel = t.checked ? Array.from(new Set(cur.concat([id]))) : cur.filter((x) => x !== id);
      });
      return;
    }
    if (t.dataset.change === 'weight') {
      const pool = t.dataset.pool;
      const value = clamp(t.value === '' ? 0 : t.value, 0, 60);
      apply(() => {
        const custom = ensureChatCustom(state.scene);
        custom.pools[pool] = value;
        markChatTuned(currentChat());
      });
      return;
    }
    if (t.dataset.change === 'pushWeight') {
      const key = String(t.dataset.key || '');
      if (!PUSH_KEYS.includes(key)) return;
      const value = clamp(t.value === '' ? 0 : t.value, 0, 100);
      apply(() => {
        const custom = ensureChatCustom(state.scene);
        custom.push = clonePush(custom.push);
        custom.push[key] = value;
        markChatTuned(currentChat());
      });
      return;
    }
    if (t.dataset.change === 'evTag') {
      apply(() => {
        if (!state.libEventDraft) return;
        const tags = state.libEventDraft.tags || [];
        if (t.checked) {
          if (!tags.includes(t.value)) tags.push(t.value);
        } else {
          state.libEventDraft.tags = tags.filter((x) => x !== t.value);
        }
      });
      return;
    }
  }

  function handleInput(e) {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.input === 'prob') {
      setProbValue(Number(t.value), true);
      return;
    }
    if (t.dataset.input === 'tempText') {
      state.arrangementText = String(t.value || '');
      return;
    }
    if (t.dataset.input === 'maskText') {
      state.mask = String(t.value || '');
      return;
    }
    if (t.dataset.input === 'addPoolSearch') {
      if (e.isComposing) return;
      const value = String(t.value || '');
      apply(() => { if (state.modal && state.modal.type === 'addPool') state.modal.query = value; });
      return;
    }
    if (t.dataset.input === 'libSearch') {
      if (e.isComposing) return;
      const value = String(t.value || '');
      apply(() => {
        state.libSearch = value;
        state.batchMode = false;
        state.batchSel = [];
      });
      return;
    }
    if (t.dataset.input === 'tagSearch') {
      if (e.isComposing) return;
      const value = String(t.value || '');
      apply(() => { state.tagSearch = value; });
      return;
    }
    if (t.dataset.input === 'evText') {
      if (state.libEventDraft) state.libEventDraft.t = String(t.value || '');
      return;
    }
    if (t.dataset.input === 'evCd') {
      if (state.libEventDraft) state.libEventDraft.cd = String(t.value || '');
      return;
    }
    if (t.dataset.input === 'evLand') {
      if (state.libEventDraft) state.libEventDraft.land = String(t.value || '');
      return;
    }
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);
  document.addEventListener('input', handleInput);
  document.addEventListener('compositionend', (e) => {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (!['libSearch', 'tagSearch', 'addPoolSearch'].includes(t.dataset.input)) return;
    setTimeout(() => {
      if (!t.isConnected) return;
      handleInput({ target: t, isComposing: false });
    }, 0);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.guide) { guideClose(); return; }
      if (state.modal) closeModal();else gmUiClose();
      return;
    }
    if (e.key !== 'Tab' || !state.modal || state.modal.type !== 'help') return;
    const dlg = document.querySelector('#overlayRoot .r17-help-dialog');
    if (!dlg) return;
    const nodes = Array.from(dlg.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
      .filter((x) => x.getClientRects().length > 0);
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1], active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || active === dlg || !dlg.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last || !dlg.contains(active)) { e.preventDefault(); first.focus(); }
  });


  let rxOnboardTimer = 0;
  function maybeRxOnboard() {
    try {
      if (state.guide || !studio.rxMissing?.()) return;
      let done = '';
      try { done = localStorage.getItem('gm_rx_onboard_v1') || ''; } catch (e0) {}
      if (done) return;
      if (rxOnboardTimer) clearTimeout(rxOnboardTimer);
      rxOnboardTimer = setTimeout(async function () {
        rxOnboardTimer = 0;
        try {
          if (state.guide || !studio.rxMissing?.()) return;
          try { localStorage.setItem('gm_rx_onboard_v1', '1'); } catch (e1) {}
          let yes = false;
          try {
            yes = await gmDlgConfirm('消息美化正则还没安装。安装后，骰台 / 隐藏变量 / 清理旧笔记会随引擎自动更新；可在 设置 → 消息美化正则 里暂停或撤销。', { title: '消息美化正则', ok: '立即安装并同步', cancel: '以后再说' });
          } catch (e2) {}
          if (yes) await session.action(() => gmRxAction('install', { confirmed: true }));
        } catch (e3) { try { console.warn('[GM引擎] 正则安装提示失败', e3); } catch (_) {} }
      }, 900);
    } catch (e) {}
  }

  // ───────────────────────────── 启动 ─────────────────────────────
  function boot() {
    if (!cfg.seen) state.guide = { step: 1, mode: 'first' };
    renderAll();
    if (state.ioResult && !state.guide) openModal('ioResult');
    const sc = document.getElementById('screen');
    if (sc) sc.scrollTop = 0;
    maybeRxOnboard();
  }

 let globalProb=cfg.prob;
 Object.defineProperty(chats.active,'prob',{get:()=>globalProb,set:v=>globalProb=v});
 Object.assign(state,{firstUse:!cfg.seen,theme:gmUiThemeName(),tabsPos:session.g.gm_nav_pos==='bottom'?'bottom':'top',mask:cfg.mask,blockedTags:[...cfg.tags],darkOn:gmDarkOn(),paused:!!sched.暂停,roundState:current?'running':quiet?'quiet':'empty'},session.route);
 refreshSlot();if(typeof session.route?.tempDraft==='string')state.arrangementText=session.route.tempDraft;
 session.notify=toast;

  const studio=createStudio();
 /*__STUDIO__*/
  boot();
})();
