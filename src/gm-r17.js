
// r17 全局偏好与方案。保留原聊天字段，读取时按指针解析，避免覆写楼层快照。
const GM_R_KEY='gm_panel_r17';
function gmRContext(){
  const c=gmAiCtx();
  const card=c?.characters?.[c.characterId];
  const key=!c?.groupId&&card?.avatar?'avatar:'+card.avatar:'';
  const chat=c?.chatId||c?.getCurrentChatId?.()||'';
  return {key,chat,stamp:JSON.stringify([key,c?.groupId??null,chat]),name:c?.groups?.find(x=>String(x.id)===String(c.groupId))?.name||card?.name||c?.name2||'当前聊天'};
}
// 每份聊天微调只重放保存之后的改名和删除。删除终止旧引用，同名新池独立。
function gmRPoolRefs(pools,g,revision){
  const cfg=g[GM_R_KEY]||{},changes=cfg.poolChanges||[];
  const aliases=revision==null?cfg.aliases||{}:{};
  const out=[];
  for(let [name,w] of Object.entries(pools)){
    const seen=new Set();
    while(name&&Object.hasOwn(aliases,name)&&!seen.has(name)){seen.add(name);name=aliases[name]}
    for(let i=revision||0;name&&i<changes.length;i++){
      const [from,to]=changes[i];
      if(name===from)name=to;
    }
    if(name)out.push([name,w]);
  }
  return Object.fromEntries(out);
}
function gmRSaved(tree,g){
  const c=tree?.gm_r17?.choice;
  return c?.tuned?{...c,pools:gmRPoolRefs(c.pools,g,c.poolRev)}:c;
}
function gmRSchemes(g){
  const out=Object.create(null);
  function add(name,list,weights,push,pushOn,builtin){
    const pools=Object.fromEntries((list||Object.keys(weights||{})).map(n=>[n,weights?.[n]??gmPoolDefaultWeight(n)]));
    out[name]={name,pools:builtin?gmRPoolRefs(pools,g,g[GM_R_KEY]?.officialPoolRev):pools,push:{...DEF_PUSH,...push},pushOn:!!pushOn,builtin};
  }
  for(const n of gmP1PresetNames())add(n,gmP1PresetPools(n),gmP1PresetWeights(n),GM_SCHEME_PRESETS[n].push,false,true);
  for(const [n,v] of Object.entries(g[SCHEME_KEY]||{}))if(!out[n]&&v?.权重)add(n,v.我的故事,v.权重,v.推进权重,v.推进开关,false);
  return out;
}
function gmRSelection(tree,g){
  const cfg=g[GM_R_KEY];
  if(!cfg)return null;
  const all=gmRSchemes(g), card=cfg.cards?.[gmRContext().key], own=gmRSaved(tree,g);
  return (own?.tuned?own:null)||all[own?.schemeName]||all[card]||all[cfg.scheme]||all['恋爱向'];
}
function gmRPlay(tree){
  const g=gmGlobRead(),cfg=g[GM_R_KEY];
  /* 没进聊天时写的「暂定全局配置」不覆盖任何真实聊天数据，等首次进聊天再按该聊天的旧设置正式迁移。 */
  if(!cfg||cfg.provisional===true)return tree;
  const s=gmRSelection(tree,g);
  return {...tree,屏蔽事件:cfg.mask,事件开关:{...tree.事件开关,屏蔽标签:cfg.tags},
    事件调度:{...tree.事件调度,自然降权:cfg.adaptiveDecay!==false,随机概率:cfg.prob,权重:s.pools,推进权重:s.push,推进开关:s.pushOn}};
}
async function gmRMigrate(){
  const ctx=gmRContext();
  /* ★ v0.99.16（泠泠 2026-12-18）：没进入聊天也能用面板的全局内容。
     全局配置（概率 / 屏蔽 / 卡片默认 / 方案指针）不再要求先有聊天；
     有聊天时才额外写聊天级 gm_r17 与旧权重迁移。 */
  const hasChat=!!ctx.chat;
  const t=hasChat?(gmRead()||{}):{},g=gmGlobRead(),d=t.事件调度||{},prevRaw=g[GM_R_KEY];
  /* provisional = 无聊天时只为渲染全局页临时建的默认配置；其中主动编辑的屏蔽偏好单独保留。 */
  const prov=(prevRaw&&prevRaw.provisional===true)?prevRaw:null;
  const prev=prov?null:prevRaw;
  if(!hasChat){ if(prevRaw)return; } else if(prev&&t.gm_r17)return;
  const all=gmRSchemes(g), scheme=all[g[SCHEME_CUR]]?g[SCHEME_CUR]:'恋爱向';
  const cfg=prev?{...prev}:{prob:d.随机概率??50,mask:t.屏蔽事件||'',tags:gmBlockedTags(t),
    cards:(prov&&prov.cards)?prov.cards:{},
    scheme:(prov&&prov.scheme&&all[prov.scheme])?prov.scheme:scheme,
    seen:!!(d.权重||g.gm_my_pools||(typeof gmGuideSeen==='function'&&gmGuideSeen())||(prov&&prov.seen))};
  // 仅在还没有正式全局偏好时从首份旧档导入。后续旧档不得把已解除的屏蔽加回来。
  // 1.1.6 暂定配置没有编辑标记，非默认值也应保留。
  if(prov){
    if(Array.isArray(prov.tags)&&(prov.tagsEdited||JSON.stringify(prov.tags)!==JSON.stringify(gmBlockedTags({}))))cfg.tags=prov.tags.slice();
    if(typeof prov.mask==='string'&&(prov.maskEdited||prov.mask))cfg.mask=prov.mask;
  }
  // 有旧权重的存档保留原来实际的参与池与推进偏好；新聊天只存指针。
  const legacy=!hasChat?null:(t.gm_r17?null:d.权重||(!prev&&g.gm_my_pools?all[scheme].pools:null));
  let choice=null;
  if(legacy){
    const pools=Object.fromEntries((g.gm_my_pools||Object.keys(legacy)).map(n=>[n,legacy[n]??gmPoolDefaultWeight(n)]));
    choice={schemeName:scheme,tuned:true,pools,push:{...DEF_PUSH,...d.推进权重},pushOn:d.推进开关!==false};
  }
  if(!hasChat)cfg.provisional=true;
  if(JSON.stringify(prevRaw)!==JSON.stringify(cfg)&&!await gmGlobWrite({[GM_R_KEY]:cfg}))throw Error('全局偏好写入失败');
  if(!hasChat)return;
  if(ctx.stamp!==gmRContext().stamp)throw Error('迁移期间已切换聊天');
  if(!await gmWrite({...t,gm_r17:{choice}}))throw Error('聊天迁移未完成');
}
let gmRSession=null;
let gmRQueue=Promise.resolve();
function gmREnqueue(fn){
  const stamp=gmRContext().stamp;
  const run=gmRQueue.then(async()=>{
    if(gmRContext().stamp!==stamp)throw Error('聊天已切换，未写入其他聊天');
    return fn();
  });
  gmRQueue=run.catch(e=>{gmRSession?.warn(e.message);console.warn('[GM] 面板保存失败',e.message)});
  return run;
}

function gmRData(pack){
  const names=Object.keys(pack.事件库).filter(n=>!['AI 生成','日程'].includes(n));
  const categories=Array.from(new Set([...pack.大类列表,...names.map(n=>pack.池子大标签[n]||'通用')]));
  const pools=names.map(name=>{
    const w=pack.池写作[name]||{};
    return {name,display:name==='自定义'?'灵感池':name,category:pack.池子大标签[name]||'通用',
      land:pack.池子落地[name]??(typeof LANDMAP!=='undefined'?LANDMAP[name]:undefined)??2,quiet:pack.池子余韵[name]??null,scale:pack.池子尺度[name]||'',
      intro:pack.池子简介[name]||'',tail:pack.池子尾部[name]||'',events:pack.事件库[name],
      writer:{on:w.开启!==false,topic:w.命题||'',flavors:w.子风味||[]}};
  });
  const tags=Object.entries(pack.标签库).map(([name,t])=>({name,type:t.类型||'元素',def:t.定义||''}));
  return JSON.parse(JSON.stringify({pools,tags,categories,meta:{visiblePools:pools.length,sourcePack:pack.版本,events:pools.reduce((a,p)=>a+p.events.length,0)}}));
}
function gmRLibraryPatch(old,next,g,moves=[]){
  const delta={},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function put(key,name,val){
    if(!delta[key])delta[key]={...g[key]};
    if(val==null)delete delta[key][name];else Object.defineProperty(delta[key],name,{value:val,enumerable:true,configurable:true,writable:true});
  }
  const byName=a=>new Map(a.map(p=>[p.name,p]));
  const before=byName(old.pools), after=byName(next.pools);
  const fields={category:POOL_TAG_KEY,land:POOL_LAND_KEY,quiet:POOL_QUIET_KEY,scale:POOL_SCALE_KEY,tail:POOL_TAIL_KEY,intro:'gm_pool_intro'};
  for(const n of new Set([...before.keys(),...after.keys()])){
    const p=after.get(n),b=before.get(n);
    if(same(p,b))continue;
    if(!same(p?.events,b?.events)){
      const live=g[EVENT_DB_KEY]?.[n];
      if(!same(live,b?.events)&&!same(live,p?.events))throw Error('事件池已在别处变动，请重新打开面板');
      put(EVENT_DB_KEY,n,p?.events);
    }
    for(const [field,key] of Object.entries(fields))if(!same(p?.[field],b?.[field]))put(key,n,p?.[field]);
    if(!same(p?.writer,b?.writer))put(GM_POOL_WRITER_KEY,n,p?{...g[GM_POOL_WRITER_KEY]?.[n],开启:p.writer?.on!==false,命题:p.writer?.topic||'',子风味:p.writer?.flavors||[]}:null);
    const dynKey=({'番外':'gm_omake','超随机':'gm_rand_super','超随机·大世界':'gm_rand_world'})[n];
    if(dynKey&&p?.dynamic&&!same(p.dynamic,b?.dynamic))delta[dynKey]=p.dynamic;
  }
  // 基于保存时的库存改名，保留面板打开后新补的事件。
  for(const [from,to] of moves){
    const remap=e=>e?.sourcePool===from?{...e,sourcePool:to,...(!to?{formerPool:from}:{})}:e;
    for(const [pool,list] of Object.entries(delta[EVENT_DB_KEY]||g[EVENT_DB_KEY]||{})){
      if(Array.isArray(list)&&list.some(e=>e?.sourcePool===from))put(EVENT_DB_KEY,pool,list.map(remap));
    }
    for(const key of ['gm_ai_used','gm_ai_drafts']){
      const list=delta[key]||g[key];
      if(!Array.isArray(list))continue;
      const updated=list.map(d=>key==='gm_ai_used'?remap(d):d?{...d,...(d.pool===from?{pool:to}:{}),...(d.ev?{ev:remap(d.ev)}:{})}:d);
      if(!same(list,updated))delta[key]=updated;
    }
  }
  if(!same(old.categories,next.categories))delta.gm_tag_list=next.categories;
  if(!same(old.tags,next.tags)){
    if(!g[TAG_DB_KEY])delta[TAG_DB_KEY]={...gmTagDbEnsure()};
    const a=byName(old.tags),b=byName(next.tags);
    for(const n of new Set([...a.keys(),...b.keys()]))if(!same(a.get(n),b.get(n))){
      const t=b.get(n);
      put(TAG_DB_KEY,n,t?{...g[TAG_DB_KEY]?.[n],类型:t.type,定义:t.def}:null);
    }
  }
  return delta;
}
async function gmROpen(r,route){
  await gmRQueue;
  const ctx=gmRContext(),pack=await gmEvBuildPack('all'),tree=gmRead()||{},g=gmGlobRead();
  if(!g[GM_R_KEY]||ctx.stamp!==gmRContext().stamp)return;
  gmRSession?.destroy();
  const {panel,doc}=r;
  const frame=doc.createElement('iframe');
  frame.title='共梦 · 事件调度台';
  frame.id='gmplug-r17';
  frame.style.cssText='width:100%!important;height:100%!important;max-height:none!important;flex:1 1 auto!important;border:0!important;min-height:0!important;';
  const style=doc.createElement('style');
  const win=doc.defaultView;
  const narrow=win.innerWidth<769||(win.screen&&win.screen.width>0&&win.screen.width<769);
  /* 手机端沿用旧面板验证过的几何：right:10px / bottom:10px、宽 = 可视宽 - 20px、高 = 可视高 - 20px，
     四边留 10px、左右对称、圆角 16px。旧面板就是这么居中贴边的（gm-panel.css position:fixed right:10px + gmUiApplyPageWidth width=vw-20）。 */
  const _mb='calc(10px + env(safe-area-inset-bottom,0px))';
  const _mh='calc(var(--rheight,100dvh) - 20px - env(safe-area-inset-bottom,0px))';
  const mobileRule='left:auto!important;right:10px!important;top:auto!important;bottom:'+_mb+'!important;width:calc(100vw - 20px)!important;max-width:calc(100vw - 20px)!important;height:'+_mh+'!important;max-height:'+_mh+'!important;margin:0!important;transform:none!important;border-radius:16px!important';
  style.textContent=`#gmplug-panel[data-r17] {box-sizing:border-box!important;width:min(var(--rwidth),calc(100vw - 32px))!important;max-height:calc(100dvh - 32px)!important;max-width:none!important;padding:0!important}
    #gmplug-panel[data-r17]>:not(#gmplug-r17):not(.gmplug-win-resize){display:none!important}
    #gmplug-panel[data-r17]>#gmplug-r17{display:block!important}
    #gmplug-panel[data-sub17]>#gmplug-r17,#gmplug-panel[data-sub17]>.gmplug-tabs{display:none!important}
    /* v1.0.12：日历/API/自检等原生子页复用旧面板顶栏时，不显示可点的版本号入口，避免和共梦面板的新导航混在一起。 */
    #gmplug-panel[data-sub17]>.hd button[data-gm-click="gmUiHistory"]{display:none!important}
    #gmplug-panel[data-r17][data-r17m]{${mobileRule}}
    @media(max-width:768px){#gmplug-panel[data-r17]{${mobileRule}}}`;
  if(narrow)panel.setAttribute('data-r17m','');else panel.removeAttribute('data-r17m');
  const viewport=doc.defaultView.visualViewport;
  const fit=()=>panel.style.setProperty('--rheight',(viewport?.height||doc.defaultView.innerHeight)+'px');
  viewport?.addEventListener('resize',fit);fit();
  panel.appendChild(style);panel.appendChild(frame);
  /* ★ v0.99.17：打开新面板前，先清掉旧 gmUiEnsureVisible 可能留在这块 panel 上的内联几何（尤其内联 !important 的 left/width），
     再让 gmUiApplyPageWidth 按当前页签重设正常尺寸；移动端随后由新面板自己的全宽规则接管。 */
  try {
    ['inset', 'left', 'right', 'top', 'bottom', 'width', 'height', 'max-width', 'max-height', 'margin'].forEach(function (k) { panel.style.removeProperty(k); });
    if (typeof gmUiApplyPageWidth === 'function') gmUiApplyPageWidth(globalThis.__gmUiTab || 1);
  } catch (eReset) {}
  const html=frame.contentDocument;
  const css=html.createElement('style');
  css.textContent=GM_R_CSS;
  html.head.appendChild(css);
  html.body.className='embed';
  html.body.innerHTML='<main id="stage"></main><div id="toast" role="status"></div>';
  let observer;
  const session={
    ctx,tree,g,route,pack,frame,panel,
    status:t=>session.notify?.(t),warn:t=>session.notify?.(t,'warn'),
    width:n=>{
      panel.style.setProperty('--rwidth',n+'px');panel.setAttribute('data-r17','');
      /* v1.0.6：宽度变了（如进事件库-浏览 1280）后立刻按新宽度把窗口夹回屏内，不能只靠打开时那一次。 */
      try { if (typeof gmUiWinFit === 'function') gmUiWinFit(panel); } catch (eFit) {}
    },
    async reload(extra={}){
      const dest={...session.routeNow?.(),...extra};
      await gmRQueue;
      if(gmRSession===session&&ctx.stamp===gmRContext().stamp)await gmROpen(r,dest);
    },
    destroy(){
      observer?.disconnect();
      viewport?.removeEventListener('resize',fit);panel.style.removeProperty('--rheight');session.setOrbHidden(false);session.closed=true;frame.remove();style.remove();session.back?.remove();
      panel.removeAttribute('data-r17');panel.removeAttribute('data-sub17');panel.removeAttribute('data-r17m');
      panel.style.removeProperty('--rwidth');
      if(gmRSession===session)gmRSession=null;
    },
    /* 作用域跟随面板会话，兼容打开过程中重建悬浮球，不覆盖原来的可见性。 */
    setOrbHidden(hide){
      if(hide&&!session.orbStyle){
        const rule=doc.createElement('style');
        rule.textContent='#gmplug-orb{visibility:hidden!important}';
        panel.appendChild(rule);session.orbStyle=rule;
      }else if(!hide){session.orbStyle?.remove();session.orbStyle=null}
    },
    async native(kind){
      session.sync?.();
      await gmRQueue;
      if(session.closed||session.failed||session.back)return;
      panel.removeAttribute('data-r17');panel.setAttribute('data-sub17','');
      /* ★ v0.99.15：iframe 的 display 不能靠内联 important 写死 block，否则切到日历这类原生子页时
         盖过样式表的隐藏规则，出现「日历 + 新面板」两块同时显示（用户 2026-12-17 报障）。 */
      frame.style.setProperty('display','none','important');
      const button=doc.createElement('button');
      button.className='ghost';button.textContent='← 返回共梦';button.type='button';
      button.onclick=()=>session.reload();
      panel.querySelector('.hd').prepend(button);session.back=button;
      const page=doc.getElementById('gmplug-page');
      if(kind==='calendar'||kind==='holidays'){
        session.holidaysOnly=kind==='holidays';
        if(session.holidaysOnly)button.textContent='← 返回日历';
        gmUiApplyPageWidth(4);gmUiOpenCalPage();return
      }
      if(kind==='api'){
        session.renderApi=()=>{
          gmUiApplyPageWidth(4);
          page.innerHTML='<div class="card"><div class="ct">写手 API 连接</div>'+gmAiApiFieldsHtml()+'</div>';
          const save=page.querySelector('#gmai-save');
          if(save)save.textContent='保存连接设置';
          gmAiBind(doc);
        };
        session.renderApi();return;
      }
      if(kind==='check'){page.innerHTML=gmSelfCheckHtml(gmRPlay(gmRead()||{}),pack.事件库);return}
      gmUiShowTab(Number(kind));
    }
  };
  gmRSession=session;
  gmRMount(html,frame.contentWindow,gmRData(pack),session);
  /* v1.0.6：共梦顶栏（.productbar）在 iframe 里，父层收不到它的冒泡；这里在 iframe 的 document 上代听
     pointerdown，再交给父层面板几何。只认 .productbar，且点关闭按钮等可交互元素时不启动拖动。 */
  try { if (typeof gmUiWinBindHeaderDoc === 'function') gmUiWinBindHeaderDoc(panel, html, '.productbar'); } catch (eBindHeader) {}
  // 主题在首帧之后创建 fixed 包含块时，挂载时的同步测量还在屏内。
  const verify=()=>{
    if(session.closed||gmRSession!==session||!panel.isConnected||panel.style.display==='none')return;
    gmUiEnsureVisible();
  };
  verify();
  if(win.IntersectionObserver){
    observer=new win.IntersectionObserver(entries=>{
      if(entries.some(e=>!e.isIntersecting))verify();
    });
    observer.observe(panel);
  }
  win.requestAnimationFrame?.(verify);
}
