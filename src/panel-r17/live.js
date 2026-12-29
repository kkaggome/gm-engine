
 function hydrate(){
  const u=clone(gmPrRead()),q=gmQuietCfg(),entry=gmUiEntryCfg(),tpl=g.gm_render_tpl||{};
  Object.assign(prefsUI,{reveal:g.gm_cfg_show_api===true,engine:g.gm_engine_off!==true,quiet:q.on,rounds:q.rounds,pools:q.pools.join('、'),script:entry.btn,ball:entry.orb,size:entry.orbSize,opacity:entry.orbOpacity,strip:gmBadgeOn()});
  Object.assign(ai,{rate:fresh.pct,on:fresh.on,count:ac.batchCount,refill:aw.on,min:aw.threshold,amount:aw.count,leap:ac.leapSeedOn,auto:ac.autoAdopt});
  Object.assign(prefs,{text:ac.pref,gender:({none:'不指定',female:'女',male:'男'})[ac.userGender]||'自定义',custom:ac.userGenderCustom,scale:ac.scaleOverride||'按池自带',tag:ac.tagProb,gm:ac.gmAuthProb});
  Object.assign(writerDraft,{sys:ac.promptSys,user:ac.promptUser,seedUsage:ac.seedUsageText,leapUsage:ac.leapUsageText,recent:ac.useRecentDedup});
  Object.assign(opt,{auto:!!u.on,flavor:u.flavor||'gemini',mine:u.mine||'',segs:u.segs||{},added:u.added||[],proto:gmProtoOn(),NOW:g.gm_output?.NOW!==false,NEXT:g.gm_output?.NEXT!==false,npcLife:g.gm_output?.npcLife===true,demand:!!g.gm_rule_on_demand,locks:u.hold||{},tpl:Object.fromEntries(Object.entries(tpl).filter(([k])=>Object.hasOwn(TPL_DEF,k))),raw:gmProtoText()});
  for(const m of modules)on[m.id]=!u.mods?.[m.id]?.off;
  Object.assign(placement,u.placement);
  for(const [key,value] of Object.entries(u.full||{}))overrides.set(key,value);
  if(session.route?.aiRange&&DATA.pools.some(p=>p.name===session.route.aiRange&&p.writer?.on&&!GM_AI_SKIP_POOLS[p.name]))ai.range=session.route.aiRange;
  panel=session.route?.promptIndex||0;
  if(session.route?.calendarChild)childView='calendar';
  /* 折叠状态跨 session.reload 保留：否则点「存为预设 / 载入」后重开页面会整片折叠。 */
  session.routeNow=()=>({
    aiShelf:state.modal?.aiShelf?{title:state.modal.aiShelf,top:$('.dialog-body')?.scrollTop||0}:null,
    tab:state.tab,aiRange:ai.range,calendarChild:childView==='calendar',libraryTab:state.libraryTab,libraryCat:state.libraryCat,libraryPool:state.libraryPool,libFromStory:!!state.libFromStory,storyOutScroll:state.storyOutScroll||0,runView:state.runView,promptIndex:panel,dynOmakeOpen:!!state.dynOmakeOpen,folds:Object.fromEntries(folds)});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function snapshot(){
   const c=currentChat().custom;
   const choice=c?.tuned||c?.frozen||c&&!c.schemeName?{...c,tuned:true,poolRev:cfg.poolChanges?.length||0}:c?{schemeName:c.schemeName}:null;
   const cardsMap={...cfg.cards};
   if(session.ctx.key)cardsMap[session.ctx.key]=cards.active.defaultScheme;
   for(const [k,v] of Object.entries(cardsMap))if(!schemes[v])delete cardsMap[k];
   const custom=Object.fromEntries(Object.values(schemes).filter(s=>!s.builtin).map(s=>[s.name,{...g[SCHEME_KEY]?.[s.name],权重:s.pools,我的故事:Object.keys(s.pools),推进权重:s.push,推进开关:s.pushOn}]));
   const mods={...u.mods};
   for(const m of modules){
     if(!on[m.id])mods[m.id]={...mods[m.id],off:true};
     else if(mods[m.id]?.off)delete mods[m.id];
   }
   const segs=Object.fromEntries(Object.entries(opt.segs).filter(([,v])=>v.off||v.text!=null));
   const render={...tpl};
   for(const k of Object.keys(TPL_DEF))delete render[k];
   Object.assign(render,activeTemplates(),{[GM_PROTO_ON_KEY]:opt.proto,[GM_DARK_ON_KEY]:state.darkOn});
   if(opt.raw===F.proto)delete render[GM_PROTO_KEY];else render[GM_PROTO_KEY]=opt.raw;
   const p=prefsUI;
   return clone({choice,chatBlocks:state.chatBlocks,paused:state.paused,threads:local().threads,engine:p.engine,dark:state.darkOn,auto:opt.auto,
    pr:{flavor:opt.flavor,mods,hold:opt.locks,mine:opt.mine,segs,added:opt.added,placement,full:Object.fromEntries(overrides)},
    global:{
     [GM_R_KEY]:{...cfg,prob:globalProb,mask:state.mask,tags:state.blockedTags,scheme:globalScheme,cards:cardsMap,seen:!state.firstUse},
     [SCHEME_KEY]:custom,[SCHEME_CUR]:globalScheme,gm_nav_pos:state.tabsPos,gm_ui_theme:state.theme,gm_entry_btn:p.script,gm_entry_orb:p.ball,gm_orb_size:+p.size,gm_orb_opacity:+p.opacity,
     gm_cfg_show_api:p.reveal,gm_quiet_on:p.quiet,gm_quiet_rounds:+p.rounds,gm_quiet_pools:words(p.pools),
     gm_render_tpl:render,gm_output:{...g.gm_output,NOW:opt.NOW,NEXT:opt.NEXT,npcLife:opt.npcLife},gm_rule_on_demand:opt.demand,
     gm_ai_seed_packs:F.seeds.种子包,gm_ai_leap_seeds:F.seeds.跳板词,gm_fresh_on:ai.on,gm_fresh_pct:ai.rate},
    writer:{batchCount:+ai.count,autoAdopt:ai.auto,autoWrite:{on:ai.refill,threshold:+ai.min,count:+ai.amount},leapSeedOn:ai.leap,seedPacks:seedOn,
     pref:prefs.text,userGender:({'不指定':'none','女':'female','男':'male'})[prefs.gender]||'custom',userGenderCustom:prefs.custom,scaleOverride:prefs.scale==='按池自带'?'':prefs.scale,tagProb:+prefs.tag,gmAuthProb:+prefs.gm,
     promptSys:writerDraft.sys||'',promptUser:writerDraft.user||'',seedUsageText:writerDraft.seedUsage||'',leapUsageText:writerDraft.leapUsage||'',useRecentDedup:!!writerDraft.recent}});
  }
  const diff=(a,b)=>Object.fromEntries(Object.entries(b).filter(([k,v])=>!same(a[k],v)));

  let prev=snapshot(),library=clone(DATA),timer;
  const moves=[];
  session.movePool=(from,to)=>{
    prefsUI.pools=words(prefsUI.pools).map(n=>n===from?to:n).filter(Boolean).join('、');
    // 保持面板中的事件与即将写入的来源一致，避免连续改名后误报外部变动。
    function moveSource(e){
      if(e?.sourcePool!==from)return;
      if(!to)e.formerPool=from;
      e.sourcePool=to;
    }
    for(const p of DATA.pools)p.events.forEach(moveSource);
    stock.forEach(moveSource);
    historyList.forEach(moveSource);
    for(const d of drafts){
      if(d?.pool===from)d.pool=to;
      moveSource(d?.ev);
    }
    moves.push([from,to]);
  }
  session.hasDiceDraft=()=>!!state.arrangementText.trim();
  session.fromDice=paused=>{
   if(session.closed||session.ctx.stamp!==gmRContext().stamp)return;
   if(typeof paused==='boolean')prev.paused=state.paused=paused;
   else {refreshSlot();Object.assign(sched,gmRead()?.事件调度)}
   if(state.tab==='run'&&state.runView==='home'&&!state.modal)apply(()=>{});
  };
  function checkChat(){if(session.ctx.stamp!==gmRContext().stamp)throw Error('聊天已切换，操作已停止')}
  session.sync=(checkLib=true)=>{
   clearTimeout(timer);
   if(session.closed||session.failed)return;
   const next=snapshot(),old=prev,before=library,after=checkLib&&!same(DATA,before)?clone(DATA):before;
   // 在首次进入聊天前也记住主动清空、或重新选回默认值的操作。
   if(cfg.provisional){
     const prior=old.global[GM_R_KEY],current=next.global[GM_R_KEY];
     if(!same(prior.tags,current.tags))cfg.tagsEdited=current.tagsEdited=true;
     if(prior.mask!==current.mask)cfg.maskEdited=current.maskEdited=true;
   }
   if(same(old,next)&&before===after)return;
   prev=next;library=after;
   const changes=checkLib?moves.splice(0):[];
   gmREnqueue(async()=>{
    if(session.failed)return;
    const noChat=!session.ctx.chat;   /* 无聊天时只同步全局内容，不写聊天级变量（gm_r17/暂停/暗线） */
    checkChat();
    const patch=diff(old.global,next.global),w=diff(old.writer,next.writer);
    if(before!==after)Object.assign(patch,gmRLibraryPatch(before,after,gmGlobRead(),changes));
    if(Object.keys(patch).length&&!await gmGlobWrite(patch))throw Error('全局设置保存失败');
    if(Object.keys(w).length&&!await gmAiSaveCfg(w))throw Error('写手设置保存失败');
    const blocksChanged=!same(old.chatBlocks,next.chatBlocks);
    if(!noChat&&(blocksChanged||!same(old.choice,next.choice)||old.paused!==next.paused)){
     checkChat();
     const t=gmRead()||{};
     if(blocksChanged)t.本局屏蔽事件=next.chatBlocks;
     if(!same(old.choice,next.choice))t.gm_r17={...t.gm_r17,choice:next.choice};
     if(old.paused!==next.paused)t.事件调度={...t.事件调度,暂停:next.paused};
     if(!await gmWrite(t))throw Error('聊天设置保存失败');
    }
    if(!noChat&&!same(old.threads,next.threads)){
     if(!same(readThreads(),old.threads))throw Error('暗线已随楼层变化，未覆盖新内容');
     checkChat();
     const r=await gmDarkCommit(next.threads);
     if(!r.ok)throw Error(gmDarkErrText(r));
     if(!r.synced)session.warn('暗线已保存，本楼尚无可同步的快照');
    }
    if(old.engine!==next.engine)await gmUiSetEngineOn(next.engine);
    if(!same(old.pr,next.pr)||next.auto!==old.auto){
      const delta=diff(old.pr,next.pr);
      if(!await gmPrRun('edit',v=>Object.assign(v,delta,{flavor:next.pr.flavor})))throw Error('提示词保存失败');
    }
    if(next.auto!==old.auto){
      if(!!gmPrRead().on!==next.auto&&!await gmPrRun('toggle'))throw Error('世界书挂载状态未改变');
    }else if(next.auto&&(old.dark!==next.dark||'gm_rule_on_demand' in patch||!same(old.pr.placement,next.pr.placement)||!same(old.pr.full,next.pr.full)||old.pr.flavor!==next.pr.flavor||!same(old.pr.mods,next.pr.mods))){
      clearTimeout(gmPrTimer);if(await gmPrRun('flush')===false)throw Error('手册同步失败');
    }
    if(Object.keys(patch).some(k=>/^gm_(ui_theme|entry_|orb_|nav_pos)/.test(k))){gmUiApplyTheme();gmUiApplyEntries()}
    if('gm_output' in patch||'gm_render_tpl' in patch||old.dark!==next.dark||old.engine!==next.engine||!same(old.threads,next.threads)){
      try{if(typeof gmNpcLifeEmit==='function')gmNpcLifeEmit();}catch(e1){}
    }
    gmBadgeSync();
   }).catch(e=>{session.failed=true;session.warn(e.message+'，请重开面板核对')});
  };
  for(const name of ['click','change','drop','input'])document.addEventListener(name,e=>{
   if(name==='input'&&e.target.matches('textarea,input[type=text],input[type=number],input[type=range]')){clearTimeout(timer);timer=setTimeout(()=>session.sync(state.tab==='library'),250)}
   else session.sync(name!=='input'&&state.tab==='library');
  });
  session.action=async(fn,reload=true)=>{
   if(session.busy||session.failed)return;
   session.busy=true;
   try{
    session.sync();await gmRQueue;
    if(session.closed||session.failed)return;
    checkChat();
    const result=await fn();
    if(result===false)return toast('未执行或未保存，请核对当前状态','warn');
    if(reload&&!session.closed){await session.reload();if(typeof result==='string')gmRSession?.status(result)}
   }catch(e){toast(e.message,'warn')}finally{session.busy=false}
  };
  session.refreshRound=()=>{
   if(session.closed||session.busy||session.back||state.modal||state.tab!=='run'||state.runView!=='home'||document.activeElement?.matches('textarea,input'))return;
   if(state.arrangementText!==savedSlotText)return;
   session.reload().catch(e=>session.warn(e.message));
  };
  session.refreshStock=()=>{
   if(session.closed)return;
   stock.splice(0,stock.length,...gmAiPoolEntries());
   refill.error=gmGlobRead().gm_refill_halt;refill.last=gmAiCfg().lastRefill;
   generated=drafts.length+stock.length+historyList.length;
   if(!state.modal&&((state.tab==='run'&&state.runView==='home')||(state.tab==='library'&&state.libraryTab==='ai'))&&!document.activeElement?.matches('textarea,input'))refresh();
  };
 }
