
  const modules=F.factory.modules, opt={auto:true,flavor:'gemini',mine:'',segs:{},added:[],mods:{},proto:true,NOW:true,NEXT:true,npcLife:false,demand:false,locks:{},tpl:{},raw:F.proto};
  const on=Object.fromEntries(modules.map(m=>[m.id,true]));


  const overrides=new Map(),buffers=new Map();
  const keyOf=m=>opt.flavor+'/'+m.id;
  const original=()=>gmPrAssemble(F.factory,opt,opt.flavor);
  function assembled(){
    const entries=original();
    for(const m of modules){
      const body=overrides.get(keyOf(m));
      if(body==null)continue;
      const entry=entries.find(e=>e.moduleId===m.id);
      if(entry)entry.text=body;
      else entries.push({moduleId:m.id,name:m.name,text:body});
    }
    return entries.sort((a,b)=>GM_PR_ORDER[a.moduleId]-GM_PR_ORDER[b.moduleId]);
  }
  const modText=id=>assembled().find(m=>m.moduleId===id)?.text||'';
  const enabled=id=>id==='dark'?state.darkOn&&on.dark:on[id];
  const allText=()=>assembled().filter(m=>enabled(m.moduleId)).map(m=>m.text).join('\n\n');
  let detail='预览';
  function modulePage(){
    const m=selected,k=keyOf(m),active=overrides.has(k),text=modText(m.id),draft=buffers.get(k)??text;
    const remove=()=>ask('停用当前口味的整篇稿，恢复分段稿？整篇文字会留在编辑框中。',()=>refresh(()=>{
      if(!buffers.has(k))buffers.set(k,text);
      overrides.delete(k);
      detail='分段微调';
    }));
    const header=bar(btn('← 模块列表',back)+grow(head(m.name))+(detail==='整篇编辑'?btn('复制草稿',()=>copy(m.name,buffers.get(k)??text)):modCopy(m)));
    const tools=box('',row(grow(flavors()),note(`当前生效 · ${active?'整篇稿':'分段稿'} · ≈ ${estimate(text)} tokens`))+
      choices(['预览','整篇编辑','分段微调'],detail,v=>detail=v)+
      toggle('锁定本模块 · 不自动更新',opt.locks,m.id));
    let body;
    if(detail==='整篇编辑'){
      const update=v=>{buffers.set(k,v);$('#fullCount').textContent=`草稿 ≈ ${estimate(v)} tokens`};
      body=box('',note('仅替换当前口味的文字。原分段稿保留，官方更新不会自动合入整篇稿。')+
        field('编辑完整模块',draft,update,16,'id="fullModule"')+
        row(grow(`<span id="fullCount">草稿 ≈ ${estimate(draft)} tokens</span>`),
          btn('撤销草稿',()=>refresh(()=>buffers.delete(k))),
          btn('保存整篇',()=>{
            const value=buffers.get(k)??text;
            if(!value.trim())return toast('原文不能为空，若不想发送请关闭模块','warn');
            refresh(()=>{overrides.set(k,value);buffers.delete(k);detail='预览'});
            toast('整篇稿已用于当前口味','ok');
          },'primary')));
    }else if(detail==='分段微调'){
      body=active?box('整篇稿正在生效',note('切回后才能按段编辑。另一种口味不受切回操作影响。')+btn('切回分段稿',remove)):
        note('分段保留每处修改，方便对照官方更新。共用段落会同时影响两种口味。')+segmentsPage();
    }else{
      body=box('',(active?row(btn('切回分段稿',remove)):'')+txt(text||'暂无生效文字'));
    }
    return wrap(header+tools+body);
  }

  const placement={custom:false,depth:2};
  const manualAtDepth=()=>opt.demand&&placement.custom;
  function demandOptions(){
    const sw=toggle('按需发送手册',opt,'demand');
    if(!opt.auto||!on.rule)return sw+note('自动挂载和手册模块都开启时才生效。手动复制到预设的内容不受控制。');
    if(!opt.demand)return sw+note('常驻在角色定义前。开启后，仅在调度台发出事件正文时附带手册。');
    const warning=()=>placement.depth===1?'深度 1 与调度台、协议同层，先后顺序需实测。':
      placement.depth===0?'深度 0 位于最新消息之后。':'从聊天末尾往前数，数值越大越靠前。调度台与协议在深度 1。';
    return sw+note('只在调度台发出事件正文时附带手册。')+
      '<div class="manual-place">'+head('手册位置')+
      choices(['角色定义前','聊天深度'],placement.custom?'聊天深度':'角色定义前',v=>placement.custom=v==='聊天深度')+
      (placement.custom?
        field('注入深度 · 系统消息',placement.depth,v=>{
          if(v!=='')placement.depth=Math.round(clamp(v,0,10000));
          $('#depthHint').textContent=warning();
        },'number','id="manualDepth" min="0" max="10000" step="1"')+
        '<div id="depthHint" class="xnote">'+warning()+'</div>':
        note('沿用自动世界书的原位置。'))+'</div>';
  }
  document.addEventListener('change',e=>{
    if(e.target.id==='manualDepth')e.target.value=placement.depth;
  });
  function activeTemplates(){return Object.fromEntries(Object.entries(opt.tpl).filter(([,v])=>typeof v==='string'&&v.trim()))}
  function injection(){
    
    const meta={},engine=prefsUI.engine;
const dispatch=engine?gmRenderDispatch(pendingPick||null,{暂停:state.paused,暗线:local().threads,占用:sched.占用,静默:quiet},{dispatchMeta:meta,preview:{_protoOn:opt.proto,_darkOn:state.darkOn,_npcLifeOn:opt.npcLife,gm_render_tpl:activeTemplates(),gm_prompts:{on:opt.auto,mods:{rule:{off:!on.rule},dark:{off:!on.dark}}}}}):'';
    const protocol=engine&&opt.proto?effective():'';
    const rules=assembled().filter(m=>opt.auto&&enabled(m.moduleId)&&
      engine&&
      !(m.moduleId==='rule'&&opt.demand&&meta.hasEvent===false));
    const world=rules.map(m=>m.text).join('\n\n');
    const total=estimate(world)+estimate(dispatch)+estimate(protocol);
    return {rules,world,dispatch,protocol,total};
  }
  const tokenLine=r=>`世界书 ${estimate(r.world)} · 调度台 ${estimate(r.dispatch)} · 协议 ${estimate(r.protocol)}`;
  const TOKEN_NOTE='按 Gemini 口径粗估（中文×0.75＋英文/符号×0.3）；Claude 实际通常会比估算更大。';
  function previewEntry(){
    const r=injection();
    return `<section class="block cost16">${row(grow(`<b id="tokenTotal">本轮 GM ≈ ${r.total} tokens</b><div class="xnote" id="tokenParts">${tokenLine(r)}</div><div class="xnote" id="tokenNote">${TOKEN_NOTE}</div>`),btn('合并预览',()=>navigate('summary')))}</section>`;
  }
  document.addEventListener('input',()=>{
    if(!$('#tokenTotal'))return;
    const r=injection();
    $('#tokenTotal').textContent=`本轮 GM ≈ ${r.total} tokens`;
    $('#tokenParts').textContent=tokenLine(r);
    const count=$('#mineCount');
    if(count)count.textContent=`≈ ${estimate(opt.mine.trim()?opt.mine:'')} tokens`;
  });
  function summaryPage(){
    const r=injection();
    const missing=!prefsUI.engine?'引擎已关闭，自动世界书已暂停挂载。':!opt.auto?'已关闭自动挂载，手动粘贴的预设不计入。':!r.world?'本轮无自动挂载条目。':'';
    const included=new Set(r.rules.map(m=>m.moduleId));
    const skipped=modules.filter(m=>!included.has(m.id)&&enabled(m.id)&&modText(m.id)).map(m=>m.name);
    return wrap(bar(btn('← 提示词',back)+head('本轮合并预览'))+
      box(`本轮 GM ≈ ${r.total} tokens`,note(tokenLine(r))+note(TOKEN_NOTE+'按当前聊天与开关估算，仅含 GM 新增文本。聊天历史、其他预设与独立写手请求不计入。实际用量取决于模型和最终组装。'))+
      box('自动世界书',note(missing)+(skipped.length?note('本轮未注入 · '+skipped.join('、')):'')+
        r.rules.filter(m=>m.moduleId!=='rule'||!manualAtDepth()).map(m=>fold('inspect'+m.moduleId,`${m.name} · ≈ ${estimate(m.text)} tokens`,txt(m.text))).join('')+
        (manualAtDepth()&&included.has('rule')?fold('inspectrule',`GM规则手册 · 聊天深度 ${placement.depth} · ≈ ${estimate(modText('rule'))} tokens`,note('系统消息 · 单独注入，仍计入世界书。本页按来源分组。')+txt(modText('rule'))):''))+
      (r.dispatch?fold('dispatch','调度台 · ≈ '+estimate(r.dispatch)+' tokens',txt(r.dispatch),true):note('引擎已关闭，调度台不注入。'))+
      (r.protocol?fold('protocol','引擎协议 · ≈ '+estimate(r.protocol)+' tokens',txt(r.protocol)):note('协议已关闭，不注入')));
  }

  const flavors=()=>choices(['Gemini','Claude'],opt.flavor==='gemini'?'Gemini':'Claude',v=>opt.flavor=v.toLowerCase());
  const modCopy=m=>btn('复制',()=>copy(m.name+' · '+opt.flavor,modText(m.id)));
const modSwitch=m=>(m.id==='dark'?toggle('',state,'darkOn')+(!on.dark?btn('恢复手册',()=>refresh(()=>on.dark=true)):''):toggle('',on,m.id)).replace('aria-label=""','aria-label="'+esc(m.name)+'"');
  const tabNames=['GM 规则','调度与协议','AI 写手'];
  // 只写原有开关。由实际组合反推档位，跑团页切换暗线后也不会留下过时的标签。
  const bookModes = [
    {label:'极简', ids:['rule'], hint:'只在有事件或事件进行中时加载手册，关闭暗线。'},
    {label:'推荐', ids:['gm','dark','rule'], hint:'心法与暗线常驻，事件手册按需加载。'},
    {label:'全开', ids:null, hint:'默认搭配 · 官方规则与暗线常驻，适合完整叙事体验。'}
  ];
  function bookShortcuts(){
    const official=modules.filter(m=>m.id!=='mine');
    const wants=(mode,id)=>!mode.ids||mode.ids.includes(id);
    const current=opt.auto?bookModes.find(mode=>opt.demand===!!mode.ids&&state.darkOn===wants(mode,'dark')
      &&official.every(m=>enabled(m.id)===wants(mode,m.id))):null;
    const custom=!current;
    function useMode(mode){
      refresh(()=>{
        opt.auto=true;
        opt.demand=!!mode.ids;
        for(const m of official)on[m.id]=wants(mode,m.id);
        state.darkOn=on.dark;
        // 暗线由跑团页与协议页共享的总开关控制，重新开启时规则也能同步恢复。
        on.dark=true;
      });
    }
    return box('快捷搭配 · 全局','<div class="xrow book-modes">'+bookModes.map(m=>pick(m.label==='推荐'?'重预设':m.label,current===m,()=>useMode(m))).join('')+
      btn('自定义',()=>{if(current)toast('手动切换下方任意开关后，「自定义」会自动亮起','');},'',`aria-pressed="${custom}" title="按当前开关组合实时判断；手动调整后自动亮起"`)+'</div>'+
      note(current?current.hint:custom&&opt.auto?'自定义 · 下方可逐项调整，保留当前搭配。':'自定义 · 自动挂载未开启，下方可逐项调整。')+
      note('轻预设推荐「全开」，10k+ 推荐「重预设」。点选即挂载，保留个人微调、日历和骰台。')+
      (state.darkOn&&!opt.proto?note('自动记账协议已关闭。如需暗线回写，请自行提供协议或到「调度与协议」开启。'):'')+
      (!state.darkOn&&(opt.raw.trim()!==F.proto||opt.tpl.ev_empty!==undefined)?note('自写内容已保留，请检查是否仍要求输出暗线。'):''));
  }
  const guideMeta = [
    {label:'极简', title:'① 极简', desc:'超省 token，只在有事件时推送 GM 规则，其他一律不开'},
    {label:'推荐', title:'② 重预设推荐', desc:'10k+ 的重预设选这个，减少指令打架'},
    {label:'全开', title:'③ 轻预设 & 完整体验（全开）', desc:'全部官方 GM 规则与暗线常驻，完整跑团体验（默认）'}
  ];
  function currentBookMode(){
    const official=modules.filter(m=>m.id!=='mine');
    const wants=(mode,id)=>!mode.ids||mode.ids.includes(id);
    return opt.auto?bookModes.find(mode=>opt.demand===!!mode.ids&&state.darkOn===wants(mode,'dark')
      &&official.every(m=>enabled(m.id)===wants(mode,m.id))):null;
  }
  function estimateModeAvg(mode,flavor){
    const official=modules.filter(m=>m.id!=='mine');
    const wants=id=>!mode.ids||mode.ids.includes(id);
    const dark=wants('dark'),demand=!!mode.ids;
    const entries=gmPrAssemble(F.factory,{mods:{},segs:opt.segs,added:opt.added,mine:''},flavor);
    const emptyParts=[],eventParts=[];
    for(const e of entries){
      if(!official.some(m=>m.id===e.moduleId)||!wants(e.moduleId))continue;
      const body=overrides.get(flavor+'/'+e.moduleId)??e.text;
      eventParts.push(body);
      if(!(e.moduleId==='rule'&&demand))emptyParts.push(body);
    }
    const wbEmpty=estimate(emptyParts.join('\n\n')),wbEvent=estimate(eventParts.join('\n\n'));
    const protoTok=opt.proto?estimate(gmProtoCompose(opt.raw.trim()||F.proto,opt,dark)):0;
    const prevOpt={_protoOn:opt.proto,_darkOn:dark,_npcLifeOn:opt.npcLife,gm_render_tpl:activeTemplates(),gm_prompts:{on:true,mods:{rule:{off:false},dark:{off:!dark}}}};
    const dEmpty=estimate(gmRenderDispatch(null,{暂停:false,暗线:[],占用:null,静默:0},{preview:prevOpt}));
    const dEvent=estimate(gmRenderDispatch({id:'_g',pool:'日常互动',t:'夜里饿了出门觅食，路上撞见一桩意料之外的小插曲。',land:2,scale:'尺度-低·微澜与插曲',tags:['推进方-双方交集']},{暂停:false,暗线:[],占用:null,静默:0},{preview:prevOpt}));
    return Math.round(((wbEmpty+protoTok+dEmpty)+(wbEvent+protoTok+dEvent))/20)*10;
  }
  function guideBook(){
    const fl=opt.flavor==='claude'?'claude':'gemini',cur=currentBookMode();
    return {
      flavor:fl,
      auto:!!opt.auto,
      activeLabel:cur?cur.label:null,
      modes:guideMeta.map(gm=>{
        const mode=bookModes.find(m=>m.label===gm.label);
        return {...gm,avg:mode?estimateModeAvg(mode,fl):0};
      })
    };
  }
  function guideSetFlavor(fl){
    const next=fl==='claude'?'claude':'gemini';
    refresh(()=>{opt.flavor=next;});
  }
  function guidePickBook(label){
    const mode=bookModes.find(m=>m.label===label);
    const gm=guideMeta.find(x=>x.label===label);
    if(!mode)return;
    const official=modules.filter(m=>m.id!=='mine');
    const wants=(md,id)=>!md.ids||md.ids.includes(id);
    refresh(()=>{
      opt.auto=true;
      opt.demand=!!mode.ids;
      for(const m of official)on[m.id]=wants(mode,m.id);
      state.darkOn=on.dark;
      on.dark=true;
      if(state.guide)state.guide.step=3;
    });
    toast('已开启世界书 · '+(opt.flavor==='claude'?'Claude':'Gemini')+' · '+(gm?gm.title.replace(/^[①②③]\s*/,''):label),'ok');
  }
  function prompts(){
    const mine=modules.find(m=>m.id==='mine');
    return `<div class="lib-subnav">${tabNames.map((t,i)=>`<button class="lib-subtab ${panel===i?'on':''}" data-act="studio" data-x="${reg(()=>refresh(()=>panel=i))}">${t}</button>`).join('')}</div>`+wrap(
      (panel===2?'':previewEntry())+(panel===1?protocol():panel===2?writerTemplates():
      bookShortcuts()+box('',toggle('自动挂载世界书「GM引擎·自动」',opt,'auto')+row(grow(flavors()),btn('复制全部已开模块',()=>copy('已开模块',allText()),'primary'))+
      (!prefsUI.engine?note('引擎已关闭，自动挂载偏好将在重新开启后生效。'):'')+note('手动复制到预设后，可关闭自动挂载以免重复。暗线总开关与跑团页同步。复制全部包含开启但本轮按需省略的模块。')+
      '<div class="xnote" style="color:var(--warn)">开启前请先关闭旧 GM 世界书（名字含「GM调度引擎」的旧规则书），否则会和「GM引擎·自动」重复发送。从关到开时会自动检查并提醒；改过名的旧书请手动核对。</div>')+
      box('',row(grow(head('我的需求')+`<small id="mineCount">≈ ${estimate(opt.mine.trim()?opt.mine:'')} tokens</small>`),btn('预览',()=>preview('我的需求',[['当前内容',opt.mine]])),modCopy(mine),modSwitch(mine))+bind('留空不生成条目',opt,'mine',3)+
      (mine.example?btn('填入官方范例',()=>{const fill=()=>refresh(()=>opt.mine=mine.example);if(opt.mine)ask('用范例替换当前需求？',fill);else fill()}):''))+
      box('官方 GM 规则',modules.filter(m=>m!==mine).map(m=>line(row(grow(head(m.name)+note('≈ '+estimate(modText(m.id))+' tokens · '+(overrides.has(keyOf(m))?'整篇稿':m.sections.some(s=>s.flavor||s.segs.some(g=>g.flavor))?'含专属段落':'共用')+(opt.locks[m.id]?' · 已锁定':''))),modCopy(m),btn('查看 / 编辑 ›',()=>{selected=m;detail='预览';navigate('module')}),modSwitch(m))+
      (m.id==='rule'?demandOptions():m.id==='dark'?note('与跑团和协议同步。关闭后保留已有暗线，暂停记账。'):''))).join(''))));
  }
  let selected,editing;
  const matches=x=>!x.flavor||x.flavor===opt.flavor;
  const diff=(a,b)=>`<div class="xcols"><div>${note('我的内容')+txt(a)}</div><div>${note('官方内容')+txt(b)}</div></div>`;
  function segmentsPage(){
    const m=selected, ids=m.sections.flatMap(s=>s.segs.map(x=>x.id));
    const editor=(id,val,save)=>editing?.id===id?bind('编辑段落',editing,'value',5)+row(btn('取消',()=>refresh(()=>{if(editing.fresh)opt.added=opt.added.filter(a=>a!==id);editing=null})),btn('保存',()=>refresh(()=>{save(editing.value);editing=null}),'primary')):
       btn('编辑',()=>refresh(()=>editing={id,value:val}));
    return (box('',btn('分段稿恢复官方',async()=>await gmDlgConfirm('恢复两种口味的全部段落并移除追加内容？')&&refresh(()=>{ids.forEach(k=>delete opt.segs[k]);opt.added=opt.added.filter(a=>!ids.includes(a.after));editing=null})))+
      m.sections.filter(matches).map(s=>box(s.title,s.segs.filter(matches).map(g=>{
        const u=opt.segs[g.id]??={base:g.base},v=u.text??g.text;
        return line(note((u.off?'已关闭':u.text!=null?'我改过':'官方原文')+' · '+(g.flavor||s.flavor||'两口味共用')+(g.base!==u.base?' · 官方有新版':''))+
          (editing?.id===g.id?'':txt(v))+row(editor(g.id,v,t=>u.text=t),btn(u.off?'开启':'关掉此段',()=>refresh(()=>u.off=!u.off)),btn('＋ 在后方加一段',()=>refresh(()=>{const a={after:g.id,text:''};opt.added.push(a);editing={id:a,value:'',fresh:true}})),
          u.text!=null||u.off?btn('恢复官方',()=>refresh(()=>{delete opt.segs[g.id];editing=null})):'' )+
          (u.text!=null?fold(g.id,'对比差异',diff(v,g.text)):'')+
          opt.added.filter(a=>a.after===g.id).map(a=>line(note('我的追加')+txt(a.text)+row(editor(a,a.text,t=>a.text=t),btn('移除',()=>refresh(()=>opt.added.splice(opt.added.indexOf(a),1)))))).join(''));
      }).join(''))).join(''));
  }
  const estimate=gmTokenEstimate;
  const preview=(title,parts)=>show(title,()=>note('本地估算 ≈ '+parts.reduce((sum,p)=>sum+estimate(p[1]),0)+' tokens')+note(TOKEN_NOTE)+parts.map(([k,v])=>line(head(k+' ≈ '+estimate(v))+txt(v))).join(''));
  const effective=()=>gmProtoCompose(opt.raw.trim()||F.proto,opt,state.darkOn);
  const common=['ev_empty','oc_mid','oc_last','ev_window','dark_empty','paused'];

  function protocol(){
    const templateValue=k=>opt.tpl[k]??F.tpl.def[k];
    const npcLocked=!!opt.npcLife;
    const npcNextTitle='活世界联动开启中：已自动暂停输出 NEXT，关闭联动后恢复此项原选择。';
    const npcExternal='<section class="block xext"><h3><span>外部插件联动</span><span class="xext-badge">外部内容</span></h3>'+
      toggle('活世界（NPC Life）联动',opt,'npcLife')+
      note(opt.npcLife?'已开启 · 自动暂停输出 NEXT，按需在调度台补充碰撞合流指引，并只读递送日程与在册暗线。':'与「NPC Life · 活世界」同开时点亮：自动压掉 NEXT，按需在调度台补充碰撞合流指引，并只读递送日程与在册暗线。')+'</section>';

    const edit=k=>line(field(F.tpl.labels[k]||k,templateValue(k),v=>opt.tpl[k]=v,3,`placeholder="${esc(F.tpl.def[k])}"`)+row(grow(note((F.tpl.def[k].match(/\{[^}]+\}/g)||[]).join(' '))),btn('恢复',()=>refresh(()=>delete opt.tpl[k]))));
    return box('引擎协议',toggle('自动注入记账协议',opt,'proto')+note('让模型按引擎格式回写日期、暗线等信息。预设已包含同一份协议时，可关闭自动注入。')+toggle('场景锚点 NOW',opt,'NOW')+note('记录当前时间和地点。预设或角色卡已有时空锚点时，可关闭以免重复。')+
    toggle('后续动向 NEXT',opt,'NEXT',()=>{},npcLocked?{text:'ー',disabled:true,title:npcNextTitle}:{})+
    note(npcLocked?'活世界联动开启中：已自动暂停输出 NEXT，关闭联动即恢复此项原选择。':'提示 NPC 接下来的行动。角色卡或预设已有角色日程时，可单独关闭。')+
    toggle('暗线总开关 · 与跑团同步',state,'darkOn')+
    (!state.darkOn&&opt.raw.trim()!==F.proto?note('已保留自写内容，请检查是否仍要求输出暗线。关闭期间引擎不会采纳暗线变更。'):'')+
    (!opt.proto?note('关闭协议后，调度台也会隐藏暗线段落，保留暗线总开关的选择。'):'')+note((unlocked?'微调已解锁':'解析接口已锁定')+(opt.proto?'':' · 已停止注入，仍可复制到预设'))+
    row(btn('复制协议',()=>copy('协议',effective()),'primary'),btn(unlocked?'锁回':'解锁微调',()=>{if(unlocked)refresh(()=>unlocked=false);else ask('修改字段名可能导致暗线或日期无法解析，仍要解锁？',()=>refresh(()=>unlocked=true))}))+
    (unlocked?bind('原稿 · 开关只裁剪输出，不会删除原文',opt,'raw',12)+btn('恢复官方',async()=>await gmDlgConfirm('清除协议微调？')&&refresh(()=>opt.raw=F.proto)):''))+
    npcExternal+
    box('GM 调度台文案',note('留空沿用官方原句，修改时保留花括号变量。')+row(btn('全部恢复官方',async()=>await gmDlgConfirm('恢复全部 '+F.tpl.order.length+' 句？')&&refresh(()=>opt.tpl={})))+
    fold('common','常用项 · '+common.length+' 句',common.map(edit).join(''),true)+fold('other','其他格式句 · '+(F.tpl.order.length-common.length)+' 句',F.tpl.order.filter(k=>!common.includes(k)).map(edit).join('')));
  }
  const writerDraft={},templates=F.writer.filter(p=>p.key!=='tagDef');

 const choicesByType={};
 function preset(id){
   const pref=id==='写作偏好',key=pref?'prefPresets':'promptTemplates',cur=pref?'prefCur':'promptCur';
   const list=ac[key]||[],names=list.map(p=>p.name);
   const chosen=choicesByType[id]??=names.includes(ac[cur])?ac[cur]:names[0];
   const current=()=>list.find(p=>p.name===choicesByType[id]);
   const save=()=>session.action(async()=>{
    const name=(await gmDlgPrompt('预设名称',choicesByType[id]||''))?.trim();
    if(!name||names.includes(name)&&!await gmDlgConfirm('覆盖已有预设？'))return;
    const entry={name,ts:Date.now()};
    if(pref)entry.snap=gmAiPrefSnapshot(gmAiCfg());
    else{
      const group=await gmDlgPrompt('预设分组',current()?.group||'默认分组');
      if(group==null)return;
      Object.assign(entry,writerDraft,{group:group.trim()||'默认分组'});
    }
    return gmAiSaveCfg({[key]:[...list.filter(p=>p.name!==name),entry],[cur]:name});
   });
   const load=()=>session.action(()=>{
    const t=current();
    return gmAiSaveCfg(pref?{...gmAiPrefSnapshot(t.snap||{}),prefCur:t.name}:{promptCur:t.name,promptSys:t.sys||'',promptUser:t.user||'',seedUsageText:t.seedUsage,leapUsageText:t.leapUsage,useRecentDedup:t.recent});
   });
   const remove=()=>session.action(async()=>{
     const t=current();
     if(await gmDlgConfirm('删除预设「'+t.name+'」？'))return gmAiSaveCfg({[key]:list.filter(p=>p!==t),[cur]:ac[cur]===t.name?'':ac[cur]});
   });
   return '<div class="preset-row">'+(list.length?(pref?row(...names.map(n=>pick(n,n===chosen,()=>refresh(()=>choicesByType[id]=n)))):field(id,chosen,v=>choicesByType[id]=v,names)):'<div class="preset-empty">还没有预设</div>')+'<div class="preset-actions">'+btn('存为预设',save)+(list.length?btn('载入',load)+btn('删除',remove):'')+'</div></div>';
 }
 function writerTemplates(){
 return box('AI 写手模板',note('所有聊天共用，仅用于独立写事件。留空＝使用内置默认（仍会发送）；点「填入默认原文」只是把内置文本拷进编辑框，保存后会固定为你的自定义。预览时随机抽取任务，不发送请求。')+preset('写手模板')+
 btn('预览写手报文 · Token',()=>session.action(async()=>{
  const messages=await gmAiGenerateBatch({count:ai.count,pool:ai.range==='按权重随机'?'':ai.range,previewOnly:true});
  preview('写手报文预览',messages.map(m=>[m.role==='system'?'系统':'用户',m.content]));
 },false)))+

    templates.map(p=>fold('tpl'+p.key,p.label+(writerDraft[p.key]?' · 已自定义':' · 使用内置默认'),bind('模板',writerDraft,p.key,9)+note([...new Set(p.text.match(/\{\{.*?\}\}/g)||[])].join(' '))+row(btn('填入默认原文',()=>refresh(()=>writerDraft[p.key]=p.text)),btn('清空回默认',()=>refresh(()=>delete writerDraft[p.key]))))).join('')+
toggle('附带最近 5 条防撞车',writerDraft,'recent')+bar(btn('保存写手提示词',()=>{session.sync();gmRQueue.then(()=>{if(!session.failed)toast('写手提示词已保存','ok')})},'primary'),true);
  }
