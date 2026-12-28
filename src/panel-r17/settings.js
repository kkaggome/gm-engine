
  const prefsUI={engine:true,quiet:true,rounds:2,script:true,ball:false,size:48,opacity:90,channel:'测试版',sync:true};

 const updates=['events','prompts'].map((kind,i)=>({kind,name:i?'提示词':'事件库',mode:gmUpMode(g,kind)}));
 const pending=u=>g[GM_UP_KEY]?.[u.kind]?.pending||0;
 const connection={source:ac.src==='local'?'酒馆当前 API':'外部 API'};
 const rx=gmRxHost()?.extensionSettings?.[GM_RX_KEY]||{};
 const review=()=>'';

  const themes={night:'曜石香槟',ocean:'深海墨银',mono:'钛灰冷银',ivory:'羊皮暖白',rice:'宣纸米灰',mist:'极简雾白'};
  /* 主题色卡：用该主题真实底色 + 主色做双色点，并直接标「深色 / 浅色」，按深浅分组。 */
  const themeTones={night:{bg:'#131419',accent:'#dfc082',tone:'深色'},ocean:{bg:'#101620',accent:'#8fbbe5',tone:'深色'},mono:{bg:'#1b1e24',accent:'#d5dce7',tone:'深色'},ivory:{bg:'#f4efe6',accent:'#8f642d',tone:'浅色'},rice:{bg:'#eceae3',accent:'#3c5c55',tone:'浅色'},mist:{bg:'#eef1f5',accent:'#4f6885',tone:'浅色'}};
  const themeBtn=id=>`<button type="button" class="btn sm xbtn theme-pick" data-act="studio" data-x="${reg(()=>setTheme(id))}" data-color="${id}" aria-pressed="${id===state.theme}" title="${esc(themes[id])}"><span class="theme-dot" style="--tone-a:${themeTones[id].bg};--tone-b:${themeTones[id].accent}"></span><span>${esc(themes[id])}</span><span class="theme-tag">${themeTones[id].tone}</span></button>`;
  const themeGroup=(label,ids)=>'<div class="theme-group-label">'+label+'</div>'+row(...ids.map(themeBtn));
  function settings(){
    const p=prefsUI,o=local(),cnt=updates.reduce((n,u)=>n+pending(u),0);
    const rxStatus=!gmRxHost()?'当前环境无法管理酒馆正则':(rx.auto?'自动同步已开启':(Object.keys(rx).length?'自动同步已暂停':'尚未安装 · 安装后会自动同步'));
    const rxBox=box('消息美化正则',
      row(note(rxStatus),btn(rx.auto?'检查并同步':'安装并同步',()=>session.action(()=>gmRxAction('install'))))+
      (gmRxHost()?note('骰台 / 隐藏变量 / 清理旧笔记 · 同步后请重开聊天。'):'')+
      (rx.skipped?.length?note('保留原状 · '+esc(rx.skipped.join('、'))):'')+
      (gmRxHost()&&(rx.auto||rx.backup?.length)?row(rx.auto?btn('暂停同步',()=>session.action(()=>gmRxAction('pause'))):'',rx.backup?.length?btn('撤销上次改动',()=>session.action(()=>gmRxAction('undo'))):''):''));

    return wrap((gmLoaderOld()?box('',row(grow(head('加载器 v'+gmUiLoader().version+' → v'+GM_LOADER_OFFER.version)),btn('查看升级',()=>loaderHelp(),'primary'))+note('建议升级，避免更新后仍回到旧版本。')):'')+box('',toggle('启用 GM 调度引擎',p,'engine')+(!p.engine?note('已停用 · 停止抽签、注入和后台补货，暂停挂载自动世界书。'):''))+
    box('外部插件联动',toggle('活世界（NPC Life）联动',opt,'npcLife')+note(opt.npcLife?'已开启 · 自动暂停输出 NEXT，按需投递合流指引，并只读向活世界副 API 同步日程与在册暗线（与「提示词 → 调度与协议」同步）。':'与「NPC Life · 活世界」同开时点亮：台前碰撞合流、自动暂停 NEXT，并只读向对方副 API 同步日程与在册暗线。'))+
box('写手 API 连接',row(note(connection.source),btn('连接设置 ›',api)))+
    directCalendar(o)+
    fold('appearance','主题与入口',head('主题')+themeGroup('深色主题',['night','ocean','mono'])+themeGroup('浅色主题',['ivory','rice','mist'])+
      head('页签位置')+choices(['顶部','底部'],state.tabsPos==='top'?'顶部':'底部',v=>state.tabsPos=v==='顶部'?'top':'bottom')+note('魔杖菜单常驻')+
      toggleNear('输入框上方脚本按钮',p,'script')+toggleNear('可拖动悬浮球',p,'ball')+
      toggleNear('本轮事件徽记',p,'strip',()=>gmBadgeSet(p.strip))+
      note('在聊天中显示本轮注入与记录状态。可拖动，贴边后轻点展开。仅在本机生效。'))+
    rxBox+
    fold('updates','版本与官方内容 · '+cnt+' 项待审',updateControls(),cnt>0)+
    fold('help','帮助、状态与重置',row(btn('重看新手引导',()=>startGuide('replay')),btn('恢复首次使用状态',()=>{state.firstUse=true;toast('下次进入跑团时显示向导')}))+
      note('桌面端：拖动顶部「共梦 · 事件调度台」横条移动窗口，拖动底边小横条调整高度；位置和高度只记在这台设备。')+
      row(btn('重置面板位置与大小',()=>{if(typeof gmUiWinResetPanel==='function'&&gmUiWinResetPanel())toast('已恢复面板默认位置与大小','ok')}))+
      head('骰台诊断')+
      note('本标签页最近 60 条，可能跨聊天。仅含版本、批次、楼页编号和处理状态，不含正文或姓名。复制后由你决定是否发送。')+
      row(btn('复制脱敏诊断',()=>copy('骰台诊断',gmTurnDiag.report())),btn('清空记录',()=>{gmTurnDiag.clear();toast('已清空骰台诊断')}))+
      fold('overview','当前配置概览',txt(['抽签概率 '+currentChat().prob+'%','故事 '+(getEffective(state.scene).schemeName||'自定义'),'暗线 '+darkLabel(),'日历 '+gmCalendarLabel(o.calendar),'活世界联动 '+(opt.npcLife?'已开启':'关闭'),'主题 '+themes[state.theme],'写手 '+(p.reveal?connection.source:'来源已隐藏')].join('\n'))+toggle('显示写手来源',p,'reveal'))+
line(btn('运行自检',()=>session.native('check'))+btn('恢复出厂设置…',()=>session.action(gmResetAllCustom),'danger'))));
  }
hydrate();
return {movePool:(a,b)=>session.movePool(a,b),dashboard,loaderHelp,rxMissing,quietPanel,ask,engine:()=>prefsUI.engine,begin:()=>handlers.length=0,action:run,modal:()=>dialog(),lock:()=>unlocked=false,key:()=>childView?childView+(childView==='module'?selected.id:''):state.tab==='prompt'?'prompt'+panel:'',leave,child,api,calLink,roundLabel,roundBody,dark,darkLabel,jump,aiNotice,prompts,writer,settings,calendar,pin,tagTools,tag,subChoice,poolFields,poolDynamicHtml,commitPool,io,guideBook,guideSetFlavor,guidePickBook,helpDialog:gmR17HelpDialog,helpToggle:gmR17HelpToggle};
