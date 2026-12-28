
  let generated=drafts.length+stock.length+historyList.length;
const refill={error:g.gm_refill_halt,last:ac.lastRefill};
  const available=()=>{const pools=getEffective(state.scene).pools;return stock.filter(e=>Object.hasOwn(pools,e.sourcePool)).length};
 const refillState=()=>!ai.refill?'关闭':refill.error?'异常暂停':!prefsUI.engine||state.paused?'暂停':available()>=+ai.min?'库存充足':'待补';
  function rxMissing(){
    try{
      if(typeof gmRxHost!=='function')return false;
      const h=gmRxHost();
      return !!(h&&h.extensionSettings&&!h.extensionSettings[GM_RX_KEY]);
    }catch(e){return false}
  }
  function dashboard(){
    const count=updates.reduce((sum,u)=>sum+pending(u),0);
    const goUpdates=()=>{
      folds.set('updates',true);
      goTab('settings');
      $('[data-fold="updates"]')?.scrollIntoView({block:'start'});
    };
    const link=(title,content,fn,warning=false)=>`<button class="a-row dash-link" data-act="studio" data-x="${reg(fn)}"><span class="a-row-label">${title}</span><span class="a-row-value ${warning?'xwarn':''}">${content} <span class="chev">›</span></span></button>`;
    return link('AI 写手',`<span>尝鲜 ${ai.on?ai.rate+'%':'关闭'} · 补货${refillState()}<small>记录 ${generated} · 可用 ${available()}/${stock.length} · 已用 ${historyList.length}</small></span>`,goAI,!!refill.error)+
      (count?link('内容更新',`${count} 项待审`,goUpdates,true):'');
  }

 function refillPanel(){
    return aiSetting('自动补货','库存不足时后台写入盲盒，可能产生费用。',ai,'refill')+
      (ai.refill?row(bind('低于几条补货',ai,'min','number','min="1" max="20"'),bind('每次补几条',ai,'amount','number','min="1" max="5"'))+
        note(refillState()+' · '+(refill.last?'上次 '+new Date(refill.last.ts).toLocaleString()+' 新增 '+refill.last.added+' 条':'还没有补货记录')):'')+
      (refill.error?row(note(refill.error),btn('恢复自动补货',()=>session.action(()=>gmGlobWrite({gm_refill_halt:''})))):'');
  }
  function quietPanel(){
    const p=prefsUI;
    return `<div class="rhythm">${fold('rhythm','平缓余韵期 · 全局'+(p.quiet?'':' · 已关闭'),
      toggle('落地后暂停新抽签',p,'quiet')+
      note('所有聊天共用，不随方案切换。关闭后，池和子风味设置也暂停生效。')+
      (p.quiet?bind('高烈度事件默认停抽轮数',p,'rounds','number','max="10"')+
      note('先看子风味，再看事件池。两处都留空时才用全局规则，填 0 表示不停抽。')+
      fold('fallback','无明确尺度时按池判断',bind('视为高烈度的池名，用顿号分隔',p,'pools',2)):'')
    )}</div>`;
  }
  function directCalendar(o){
    return `<button type="button" class="block direct-cal" data-act="studio" data-x="${reg(()=>navigate('calendar'))}"><b>日历与纪念日</b><span>${gmCalendarLabel(o.calendar)}${o.calendar.holiday?' · '+esc(o.cal):''} ›</span></button>`;
  }

 function loaderHelp(reason=''){
   let problem=reason;
   if(!problem)try{gmLoaderInspect()}catch(e){problem=e.message}
   const v=GM_LOADER_OFFER.version;
   const download=()=>{try{saveFile('GM调度引擎-加载器-v'+v,gmLoaderPackage())}catch(e){toast(e.message,'warn')}};
   const install=async()=>{
     try{
       session.sync?.();await gmRQueue;
       if(session.closed||session!==gmRSession)return;
       gmLoaderApply();
       gmUiClose();
     }catch(e){loaderHelp(e.message)}
   };
   const later=()=>{
     try{localStorage.setItem('gm_loader_later_'+v,String(Date.now()+86400000))}catch{}
     closeModal();
   };
   show('加载器 v'+gmUiLoader().version+' → v'+v,()=>txt('新版修复更新后仍回到旧版本的问题。')+
     (problem?note(problem+'，请先备份旧脚本再手动导入。'):note('确认后会在本机备份旧加载器，并重载 GM 脚本。请等当前回复生成结束再升级。保留脚本名称、按钮和数据。'))+
     note('手动安装时，在酒馆助手的全局脚本中导入下载的 JSON，覆盖原加载器。请勿同时启用两份。'),
     ()=>row(btn('稍后提醒',later),btn('下载 JSON',download),problem?'':btn('确认升级',install,'primary')));
 }
 function updateControls(){
  return note('引擎 v'+GM_ENGINE_VERSION+(gmUiLoader()?' · 加载器 v'+gmUiLoader().version:' · 手动导入版，通道仅用于内容更新'))+'<div class="update-tools">'+
    ['stable','beta'].map((k,i)=>pick(i?'测试版':'稳定版',gmUiLoaderChannel()===k,()=>session.action(()=>gmUiSetChannel(k)))).join('')+
    btn('检查引擎更新',gmUiCheckUpdate)+btn('更新日志',gmUiHistory)+'</div>'+
    updates.map(u=>line(row(grow(head(u.name)),pending(u)?'<span class="pending-pill">'+pending(u)+' 项待审</span>':note('0 项待审'),btn('审阅 / 设置 ›',()=>session.action(()=>{
     gmUpOpen(u.kind);session.panel.ownerDocument.getElementById('gmplug-review')?.addEventListener('close',()=>session.reload(),{once:true})
    },false)))+
    toggle('自动采用无冲突项',{active:u.mode==='smart'},'active',()=>session.action(()=>gmUpWrite(u.kind,u.mode==='smart'?'manual':'smart',undefined,gmUpView(gmGlobRead(),u.kind))))+
    note(u.mode==='smart'?'智能跟随 · 冲突项仍需确认':u.mode==='manual'?'手动审阅':'完全自主'))).join('')+
    btn('检查内容更新',()=>session.action(()=>gmContentCheck(true)));
 }
