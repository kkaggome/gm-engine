
  const ai={on:false,rate:30,count:1,range:'按权重随机',auto:false,refill:false,min:3,amount:5,seed:true,leap:true};
  const prefs={text:'',gender:'不指定',scale:'按池自带',tag:10,gm:10};
const drafts=gmAiDrafts(),stock=gmAiPoolEntries(),historyList=gmAiUsedList(),seedOn=gmAiSeedEnabledMap(ac);
  function excerpt(){
    const items=[...new Set(opt.mine.split(/\n+/).map(s=>s.trim()).filter(Boolean))], chosen=new Set();
    if(!items.length)return toast('请先在提示词页填写「我的需求」','warn');
    show('摘录我的需求',()=>items.map(t=>`<label class="xrow"><input type="checkbox" data-bind="${reg(()=>{if(chosen.has(t))chosen.delete(t);else chosen.add(t);$('#exPreview').textContent=[...chosen].join('\n')})}">${esc(t)}</label>`).join('')+note('待追加 · 跳过重复段落')+'<div class="xtext" id="exPreview"></div>',()=>btn('追加到偏好',()=>{prefs.text=[prefs.text,...[...chosen].filter(t=>!prefs.text.split('\n').map(s=>s.trim()).includes(t))].filter(Boolean).join('\n');closeModal()},'primary'));
  }

 function aiMeta(ev,item){
  const tags=Array.isArray(ev?.tags)?ev.tags:[];
  const pool=String(ev?.sourcePool||item?.pool||(/^AI生成·([^·]+)/.exec(ev?.来源||'')||[])[1]||'').trim();
  const sub=String(ev?.sub||'').trim();
  const hasGm=tags.includes('GM授权');
  const rawScale=String(ev?.scaleTag||ev?.scale||tags.find(t=>/^尺度-/.test(t))||'').trim();
  const tierM=/^尺度-(低|中|高)/.exec(rawScale);
  const scaleShort=rawScale?(tierM?'尺度·'+tierM[1]:rawScale.replace(/^尺度-/, '尺度·')):'';
  const actTag=tags.find(t=>/^推进方-/.test(t))||'';
  const actShort=actTag?actTag.replace(/^推进方-/, '推进·'):'';
  const extraTags=tags.filter(t=>t&&t!==GM_AI_TAG&&t!=='GM授权'&&!/^尺度-/.test(t)&&!/^推进方-/.test(t));
  const chips=[];
  if(ev?.warn)chips.push('<span class="badge warn">待检查 · '+esc(ev.warn)+'</span>');
  if(pool)chips.push('<span class="badge aw-meta-pool">'+esc(pool+(sub?' · '+sub:''))+'</span>');
  if(hasGm)chips.push('<span class="badge acc" title="本条生成时抽中了 GM 授权，允许外部变故直接改变玩家客观处境">GM授权</span>');
  for(const t of extraTags)chips.push('<span class="badge good" title="额外题材或自由元素标签">'+esc(t)+'</span>');
  if(scaleShort)chips.push('<span class="badge"'+(rawScale?' title="'+esc(rawScale)+'"':'')+'>'+esc(scaleShort)+'</span>');
  if(actShort)chips.push('<span class="badge" title="'+esc(actTag)+'">'+esc(actShort)+'</span>');
  if(Number.isInteger(ev?.land)&&ev.land>=1)chips.push('<span class="badge acc">落地 '+ev.land+' 轮</span>');
  return chips.length?'<div class="aw-meta">'+chips.join('')+'</div>':'';
 }
 function eventGroup(list){
  const draft=list===drafts,used=list===historyList;
  return (draft?[...list].reverse():list).map(item=>{
   const ev=draft?item.ev:item,id=item.id;
   const edit=async()=>{const body=await gmDlgPrompt('编辑草稿',ev.t,{multiline:true});if(!body?.trim())return;session.action(async()=>{const a=gmAiDrafts(),d=a.find(x=>x.id===id);if(!d)throw Error('草稿已变动');d.ev.t=body.trim();const bad=gmAiBadPhrase(d.ev.t);if(bad)d.ev.warn='含「'+bad+'」';else if(/^含「/.test(d.ev.warn||''))delete d.ev.warn;await gmAiWriteDrafts(a)})};
   const dest=async()=>{const pool=await gmDlgPrompt('目标池名称',gmAiGuessSourcePool(ev,item.pool)||'自定义');if(pool==null)return;if(!poolDef(pool))return toast('找不到目标池','warn');session.action(()=>draft?gmAiDraftToPool(id,pool):used?gmAiUsedRestore(id,pool):gmAiPromoteFromAiPool(id,pool))};
   return line(aiMeta(ev,item)+txt(ev.t)+row(draft?btn('编辑',edit):'',draft||used?btn(draft?'入盲盒':'恢复',()=>session.action(()=>draft?gmAiDraftToPool(id):gmAiUsedRestore(id))):'',btn('移到正式池',dest),btn('删除',async()=>await gmDlgConfirm('删除这条事件？')&&session.action(()=>draft?gmAiDraftDrop(id):used?gmAiUsedDel(id):gmAiPoolDel(id)),'danger')));
  }).join('');
 }

  const aiRow=(left,right,cls='')=>`<div class="aw-row ${cls}">${left}${right}</div>`;
  const aiSwitch=(label,obj,key)=>`<button type="button" class="aw-switch" role="switch" aria-label="${esc(label)}" aria-checked="${!!obj[key]}" data-act="studio" data-x="${reg(()=>refresh(()=>obj[key]=!obj[key]))}"></button>`;
  const aiLink=(text,fn)=>btn(text,fn,'aw-link');
  const aiSetting=(label,hint,obj,key)=>aiRow('<div><b>'+esc(label)+'</b>'+note(hint)+'</div>',aiSwitch(label,obj,key),'aw-setting');
  function aiPercent(label,obj,k){
    const number=reg(v=>{obj[k]=clamp(+v||0,0,100);$('#aw-'+k).value=obj[k]});
    const slider=reg(v=>{obj[k]=+v;$('#aw-num-'+k).value=v});
    return `<div class="aw-rate"><input id="aw-${k}" type="range" min="0" max="100" value="${obj[k]}" aria-label="${label}" data-bind="${slider}"><label><input id="aw-num-${k}" type="number" inputmode="numeric" min="0" max="100" value="${obj[k]}" aria-label="${label}数值" data-bind="${number}">%</label></div>`;
  }
  function aiShelf(list,title,recent=0){
    const draft=list===drafts;
    const clearHistory=async()=>{
      if(!await gmDlgConfirm('清空全部已用历史？草稿、盲盒库存和聊天剧情都会保留。此操作无法撤销。',{danger:true,ok:'清空历史'}))return;
      return session.action(async()=>{
        if(JSON.stringify(gmAiUsedList())!==JSON.stringify(historyList))throw Error('历史已变化，请重新打开后确认');
        if(!await gmAiUsedClear())throw Error('清空未保存，请重新核对');
        return '已清空已用历史';
      });
    };
    const clearDrafts=async()=>{
      if(await gmDlgConfirm('清空所有草稿？'))return session.action(async()=>{
        if(JSON.stringify(gmAiDrafts())!==JSON.stringify(drafts))throw Error('草稿已变化，请重新打开后确认');
        return gmAiWriteDrafts([]);
      });
    };
    show(title+' · '+list.length,()=>{
      const tools=draft?row(btn('全部入盲盒池',()=>session.action(gmAiAdoptAll)),btn('清空草稿',clearDrafts,'danger')):
        list===historyList?row(btn('清空已用历史',clearHistory,'danger')):'';
      return '<div class="aw-sheet">'+(list.length?tools+(recent?note('本次新增 '+recent+' 条，最新的排在前面。'):'')+eventGroup(list):note('暂无'+title+'记录。'))+'</div>';
    });
    state.modal.aiShelf=title;
  }
  function aiExamples(){
    const examples=[
      ['破镜重圆','故事可能关注角色旧伤、误会或重逢的胆怯，策划出能够铺展出这种关系氛围或故事张力的切片吧。'],
      ['古风日常','故事背景处于古风，器物、动作或情节不要挑选过于现代的例子。'],
      ['西幻旅途','故事背景是西幻，可以更加自由一点！旅途也随时可能带来的新的发现、相遇或分别。用丰富多彩的切片来点缀这个故事吧。'],
      ['末世求生','故事背景是末世，写戏核的时候要额外注意，如果角色此时生存危机了还能否落地？如果角色身边没有可交互NPC还能否落地？让事件的骨架有更多种解释的可能吧。']
    ];
    show('写作偏好范例',()=>note('点一条追加到末尾，保留你原来写的内容。')+examples.map(([name,t])=>line(head(name)+txt(t)+aiLink('＋ 追加这条',()=>{
      if(prefs.text.includes(t))return toast('已经有这条偏好啦');
      aiUndo={before:prefs.text,after:prefs.text+(prefs.text&&!prefs.text.endsWith('\n')?'\n':'')+t};
      prefs.text=aiUndo.after;closeModal();
      const el=$('#aw-pref');if(el)el.scrollTop=el.scrollHeight;
    }))).join(''));
  }
  let aiUndo=null;
  function aiPrefs(){
    const choose=(label,values,key)=>btn(label+' · '+prefs[key]+' ›',()=>show(label,()=>values.map(v=>pick(v,v===prefs[key],()=>{prefs[key]=v;closeModal()})).join(' ')),'aw-choice');
    const undo=aiUndo&&prefs.text===aiUndo.after?aiLink('撤销追加',()=>{if(prefs.text!==aiUndo.after)return toast('偏好已编辑，保留你的修改','warn');refresh(()=>{prefs.text=aiUndo.before;aiUndo=null})}):'';
    return box('',aiRow(head('我的写作偏好'),aiLink('偏好预设 ›',()=>show('写作偏好预设',()=>note('包含偏好、性别、尺度、概率和词库选择。载入会改变全局设置。')+preset('写作偏好'))))+
      field('',prefs.text,v=>{prefs.text=v},4,'id="aw-pref" aria-label="我的写作偏好" placeholder="偏爱什么场景？希望少出现什么？留空也能写。"')+
      aiRow(aiLink('看范例并追加 ›',aiExamples),aiLink('从「我的需求」摘录 ›',excerpt))+undo+
      note('所有聊天共用，只影响之后写的新事件。')+
      `<details data-fold="automation" ${folds.get('automation')?'open':''}><summary>角色与写作细节</summary>`+
      aiRow(choose('玩家性别',['不指定','女','男','自定义'],'gender'),choose('尺度',['按池自带','低','中','高'],'scale'))+
      (prefs.gender==='自定义'?bind('自定义性别',prefs,'custom'):'')+
      line('<b>额外题材标签</b>'+aiPercent('题材标签概率',prefs,'tag')+note('每条有机会多抽一个可用标签。比如写日常互动时，加一点「误会」。'))+
      line('<b>允许突发事件改变我的处境</b>'+aiPercent('GM 授权概率',prefs,'gm')+note('这就是「GM 授权」。比如末班车停运让你滞留车站。你怎么想、怎么做仍由你决定。'))+
      '<div class="aw-hint">两项按每条任务独立抽取，可以同时命中。屏蔽的标签不会抽到。</div></details>');
  }
  function seedPage(){
    const s=F.seeds,keys=Object.keys(s.种子包),enabled=keys.filter(k=>seedOn[k]);
    const edit=k=>{
      const leap=k==='跳板词',draft={text:(leap?s.跳板词:s.种子包[k]).join('\n')};
      show(leap?'通感跳板词':k+' · 灵感词库',()=>bind('每行一个词，保存时会去重',draft,'text',12),()=>row(btn('取消',closeModal),btn('保存',()=>{
        const a=words(draft.text);
        if(leap&&!a.length)return toast('请保留至少一个跳板词，不使用时可关掉开关','warn');
        if(leap)s.跳板词=a;else s.种子包[k]=a;
        closeModal();
      },'primary')));
    };
    const load=()=>loadFile(async data=>{
      const valid=a=>Array.isArray(a)&&a.every(t=>typeof t==='string');
      if(!valid(data.跳板词)||!data.跳板词.length||!keys.every(k=>valid(data.种子包?.[k])))throw Error();
      if(await gmDlgConfirm('用文件替换当前词库？'))refresh(()=>F.seeds={跳板词:data.跳板词,种子包:Object.fromEntries(keys.map(k=>[k,data.种子包[k]]))});
    });
    const seedLine=(k,a,leap=false)=>aiRow(`<button class="aw-seed" type="button" data-act="studio" data-x="${reg(()=>edit(k))}"><b>${leap?'通感跳板词':esc(k)}</b><span>${a.length} 词　›</span></button>`,aiSwitch(leap?'通感跳板词':k,leap?ai:seedOn,leap?'leap':k),'aw-setting');
    return box('',aiRow(head('灵感词库'),note('已选 '+enabled.length+' / '+keys.length+' 组'))+note('点名称编辑，右侧开关决定哪些词参与写作。')+
      keys.map(k=>seedLine(k,s.种子包[k])).join('')+note(enabled.some(k=>s.种子包[k].length)?'每条从已选词库合并抽取最多 5 个不同的词。':'没有选中可用词时，会尝试使用「通用」词库。')+
      seedLine('跳板词',s.跳板词,true)+note('独立于上面的词库，开启后每条另抽 1 个词作为联想起点。')+
      aiRow(btn('导入词库',load),btn('导出词库',()=>saveFile('词库',s)),'aw-tools'));
  }
  function aiConnection(){
    if(ac.src!=='external'||!ac.presets?.length)return api();
    show('写手连接',()=>note('当前使用外部 API，选择预设会立即切换。')+ac.presets.map(p=>pick(p.name,p.name===ac.presetCur,()=>session.action(()=>{
      const found=gmAiCfg().presets.find(x=>x.name===p.name);
      if(!found)throw Error('预设已变化，请重新打开');
      return gmAiSaveCfg({presetCur:found.name,url:found.url,key:found.key,model:found.model});
    }))).join(' '),()=>btn('连接设置 ›',api));
  }
  function aiRange(){
    const names=['按权重随机',...DATA.pools.filter(p=>p.writer?.on&&!GM_AI_SKIP_POOLS[p.name]).map(p=>p.name)];
    show('选择写作范围',()=>field('', '',v=>{
      document.querySelectorAll('.aw-option').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(v.trim().toLowerCase()));
    },'text','aria-label="搜索池" placeholder="搜索池名"')+names.map(n=>btn(n==='按权重随机'?'按「我的故事」权重随机':n,()=>{ai.range=n;closeModal()},'aw-option','aria-pressed="'+(ai.range===n)+'"')).join(''));
  }
  function aiGenerate(){
    const auto=ai.auto,count=ai.count,pool=ai.range==='按权重随机'?'':ai.range;
    return session.action(async()=>{
      if(!prefsUI.engine)throw Error('请先开启引擎');
      toast('正在写事件…');
      const button=$('#aw-write');
      if(button){button.disabled=true;button.textContent='正在写…'}
      try{
        const result=await gmAiGenerateBatch({count,pool});
        if(session.ctx.stamp!==gmRContext().stamp)throw Error('聊天已切换，已停止入库');
        let added=0,saved=0,blocked=0;
        const draft=async item=>{
          const ev=item.why?{...item.ev,id:item.ev.id||gmEvKey(item.ev.t),warn:item.why}:item.ev;
          await gmAiDraftAdd(ev,item.pool?.池名||item.pool?.名,item.pool?.名);
          if(!gmAiDrafts().some(d=>d.id===ev.id))throw Error('草稿未保存，请检查存储');
          saved++;
        };
        for(const item of result.items){
          if(auto){if(await gmAiAdoptOne(item.ev))added++}
          else await draft(item);
        }
        for(const item of result.blocked||[])if(item.ev){await draft(item);blocked++}
        const msg=(auto?'入盲盒 '+added+' 条'+(added<result.items.length?'，重复或未入池 '+(result.items.length-added)+' 条':''):'新增草稿 '+(saved-blocked)+' 条')+(blocked?'，另有 '+blocked+' 条待检查（已放进草稿）':'');
        if(!session.closed){
          await session.reload({aiNew:auto?0:saved});
          gmRSession?.status(msg);
        }
      }finally{if(button?.isConnected){button.disabled=false;button.textContent='写 '+ai.count+' 条事件'}}
    },false);
  }
  function writer(){
    const random=ai.range==='按权重随机',missing=ac.src==='external'&&(!ac.url||!ac.model);
    const apiLabel=missing?'先设置连接':ac.src==='local'?'酒馆当前 API':ac.presetCur||ac.model||'外部 API';
    const step=(d,label)=>btn(d>0?'＋':'−',()=>refresh(()=>ai.count=clamp(+ai.count+d,1,5)),'aw-step','aria-label="'+label+'"'+((d>0?ai.count>=5:ai.count<=1)?' disabled':''));
    const shelf=(label,list)=>btn(label+'  '+list.length,()=>aiShelf(list,label),'aw-shelf-btn');
    const recent=session.route?.aiNew, resume=session.route?.aiShelf;
    if(recent||resume){
      delete session.route.aiNew;
      delete session.route.aiShelf;
      const title=recent?'草稿':resume.title;
      const list={草稿:drafts,盲盒:stock,已用:historyList}[title];
      if(list?.length)setTimeout(()=>{
        if(session.closed||state.tab!=='library'||state.libraryTab!=='ai'||state.modal)return;
        aiShelf(list,title,recent);
        const body=$('.dialog-body');
        if(body&&resume)body.scrollTop=resume.top;
      },0);
    }
    const helpBtn='<button type="button" class="r17-help aw-help" data-act="openHelp" data-guide="ai" data-help-return="ai" aria-label="AI 写使用帮助" aria-haspopup="dialog" title="AI 写使用帮助"></button>';
    return '<div class="work aw">'+box('',
      aiRow('<span class="r17-titleline">'+head('写事件')+helpBtn+'</span>',btn(apiLabel+' ›',aiConnection,'aw-link aw-api','title="'+esc(apiLabel)+'"'))+
      btn((random?'按「我的故事」权重随机':ai.range)+'　›',aiRange,'aw-pool')+
      note(random?'也可以指定一个池，只写这个题材。':'这次只写指定池，不改变故事权重。')+
      aiRow('<div class="aw-count">'+step(-1,'少写一条')+'<b>'+ai.count+'</b>'+step(1,'多写一条')+'</div>',
        btn(missing?'设置连接':'写 '+ai.count+' 条事件',missing?aiConnection:aiGenerate,'primary','id="aw-write"'),'aw-generate')+
      '<div class="aw-center">'+note(!prefsUI.engine?'引擎已停用，请先到设置开启。':missing?'请先设置写手的 API 地址和模型。':ai.auto?'写完直接入盲盒，不提前展示正文。':'写完先看草稿，再决定要不要入池。')+'</div>'+
      '<div class="aw-shelf">'+shelf('草稿',drafts)+shelf('盲盒',stock)+shelf('已用',historyList)+'</div>')+
      box('',aiRow(head('自动化'),note('本故事可用 '+available()+' 条'))+
        aiSetting('写完自动入盲盒',ai.auto?'手动写完直接入池，保留惊喜。':'关闭时，手动写的事件先放进草稿。',ai,'auto')+
        refillPanel()+aiSetting('抽签时尝鲜','自动抽中事件后，有一定机会先从盲盒抽。',ai,'on')+
        (ai.on?aiPercent('尝鲜比例',ai,'rate')+(!available()?note('当前没有可用盲盒，仍按平常的权重抽。'):''):''))+
      aiPrefs()+seedPage()+'</div>';
  }
  const pin=mobile=>poolDef('自定义')?`<button class="${mobile?'cat-row xpin':'tree-cat'}" data-act="libPool" data-pool="自定义">★ 灵感池 <span>${poolDef('自定义').events.length} 条</span></button>`:'';
  const subChoice=(p,d)=>poolFlavorNames(p).size?`<div class="field">子风味${choices(['不指定',...poolFlavorNames(p)],d.sub||'不指定',v=>d.sub=v==='不指定'?'':v)}</div>`:'';
  function flavorFields(f){
    return `<div class="xbox">${row(bind('名称',f,'名'),bind('比例 %',f,'比例','number','max="100"'))+row(bind('默认尺度',f,'尺度',[...new Set(['',...DATA.tags.filter(t=>t.type==='尺度').map(t=>t.name),f.尺度||''])]),field('余韵',f.停顿,v=>{if(v==='')delete f.停顿;else f.停顿=Math.round(clamp(v,0,10))},'number','max="10" data-optional placeholder="跟随池"'))+bind('写手切面',f,'切面',2)+bind('专属基调',f,'基调',3)+btn('删除子风味',async()=>{if(await gmDlgConfirm('保存后相关事件将改为跟随池基调。继续？')){f.removed=true;f.node.remove()}},'danger')}</div>`;
  }
  function poolFields(p){
    const m=state.modal;
    m.extra??={tail:p.tail||'',flavors:clone(p.writer?.flavors||[]).map(f=>({...f,old:f.名})),dynamic:clone(p.dynamic||F.dynamic[p.name])};
    const x=m.extra;
    const draw=()=>{
      $('#moreFlavors').innerHTML=x.flavors.filter(f=>!f.removed).map(flavorFields).join('');
      x.flavors.filter(f=>!f.removed).forEach((f,i)=>f.node=$$('#moreFlavors>.xbox')[i]);
    };
    const DYN_LABELS={nsfw:'包含 NSFW',types:'画外类型',on:'启用番外',tpl:'生成模板',cd:'冷却轮数',
      critGood:'大成功概率 %',critBad:'大失败概率 %（填 0 关闭）',
      骰面:'常态骰面',大成功:'大成功暴击词',大失败:'大失败重挫词',遭遇:'遭遇切口',落点:'走向与落点'};
    const dynamic=()=>Object.keys(x.dynamic||{}).map(k=>{
      const v=x.dynamic[k],label=DYN_LABELS[k]||k,isLine=p.name==='番外'&&k==='types';
      if(typeof v==='boolean')return field(label,v?'开':'关',s=>x.dynamic[k]=s==='开',['开','关']);
      if(typeof v==='number')return bind(label,x.dynamic,k,'number',k==='cd'?'min="1" max="999"':'min="0" max="100"');
      return Array.isArray(v)?field(label,v.join(isLine?'\n':'、'),s=>x.dynamic[k]=words(s,isLine),isLine?6:3):bind(label,x.dynamic,k,k==='tpl'?6:4);
    }).join('');
    queueMicrotask(()=>{if($('#moreFlavors'))draw()});
    return bind('池基调 · 演出尾部要求',x,'tail',3,'id="tailText"')+btn('恢复官方基调',()=>{$('#tailText').value=x.tail=base.pools.find(b=>b.name===p.name)?.tail||''})+
    (x.dynamic?`<div class="xbox">${head(p.name+'专项设置')}<div id="dynamicFields">${dynamic()}</div>${btn('恢复默认',()=>{x.dynamic=clone(F.dynamic[p.name]);$('#dynamicFields').innerHTML=dynamic()})}</div>`:'')+
    '<div id="moreFlavors"></div>'+btn('＋ 新增子风味',()=>{x.flavors.push({名:'',比例:0});draw();$$('#moreFlavors input').at(-3)?.focus()});
  }
  function commitPool(p){
    const x=state.modal.extra,active=x.flavors.filter(f=>!f.removed);
    if(active.some(f=>!f.名?.trim())||new Set(active.map(f=>f.名.trim())).size!==active.length){toast('子风味名称不能为空或重复','warn');return false}
    for(const e of p.events){const f=x.flavors.find(v=>v.old&&v.old===e.sub);if(f){if(f.removed)delete e.sub;else e.sub=f.名.trim()}}
    p.tail=x.tail;p.dynamic=x.dynamic;p.writer??={};
    p.writer.flavors=active.map(({node,old,...f})=>({...f,名:f.名.trim(),比例:+f.比例||0}));
    return true;
  }
  let dynPreview={pool:'',text:''};
  function dynEnsure(p){
    if(!p||!F.dynamic[p.name])return null;
    p.dynamic??=clone(F.dynamic[p.name]);
    return p.dynamic;
  }
  function dynCombCount(name,d){
    if(!d)return 0;
    if(name==='超随机'){
      const t=(d.题材?.length||0)+(d.nsfw!==false?(d.NSFW?.length||0):0);
      return t*(d.基调?.length||0)*(d.落地?.length||0);
    }
    if(name==='超随机·大世界'){
      const dice=(d.骰面?.length||0)+((+d.critGood>0)?(d.大成功?.length||0):0)+((+d.critBad>0)?(d.大失败?.length||0):0);
      return dice*(d.遭遇?.length||0)*(d.落点?.length||0);
    }
    if(name==='番外')return d.types?.length||0;
    return 0;
  }
  function dynStatText(name,d){
    if(!d)return '';
    if(name==='番外')return d.on===false?'已停用':`启用中 · ${d.types?.length||0} 种类型 · cd ${d.cd||10} 轮`;
    if(name==='超随机')return `${dynCombCount(name,d).toLocaleString()} 种组合 · cd ${d.cd||5} 轮${d.nsfw===false?' · 不含 NSFW':' · 含 NSFW'}`;
    if(name==='超随机·大世界')return `${dynCombCount(name,d).toLocaleString()} 种组合 · 大成功 ${d.critGood??6}% / 大失败 ${d.critBad??4}% · cd ${d.cd||5} 轮`;
    return '';
  }
  function dynSample(name,d){
    if(name==='超随机')return genRandomEvent({cfg:{nsfwTopic:d.nsfw!==false}},Math.random,d).t;
    if(name==='超随机·大世界')return genWorldRandomEvent(null,Math.random,d).t;
    if(name==='番外')return (genOmakeEvent({...d,on:true},Math.random)||{}).t||'';
    return '';
  }
  function poolDynamicHtml(p){
    const d=dynEnsure(p);
    if(!d)return '';
    const listField=(key,label,hint,lineMode,rows)=>{
      const cid='dynCnt-'+key.replace(/[^\w\u4e00-\u9fa5]/g,'_');
      const list=Array.isArray(d[key])?d[key]:[];
      const val=lineMode?list.join('\n'):list.join('、');
      const set=reg(raw=>{
        const arr=words(raw,lineMode);
        d[key]=arr;
        const cntEl=$('#'+cid);
        if(cntEl)cntEl.textContent=arr.length+(lineMode?' 种':' 词');
        const combEl=$('#dynCombStat');
        if(combEl)combEl.textContent=dynStatText(p.name,d);
      });
      return `<label class="xfield dyn-field"><span class="dyn-flabel"><b>${esc(label)}</b><span class="badge acc" id="${cid}">${list.length}${lineMode?' 种':' 词'}</span></span>`+
        (hint?`<span class="dyn-fhint">${esc(hint)}</span>`:'')+
        `<textarea rows="${rows}" class="input" data-focus="dyn-${esc(p.name)}-${esc(key)}" data-bind="${set}">${esc(val)}</textarea></label>`;
    };
    const numField=(key,label,min,max)=>{
      const set=reg(raw=>{
        const n=clamp(Number(raw)||0,min,max);
        d[key]=n;
        const combEl=$('#dynCombStat');
        if(combEl)combEl.textContent=dynStatText(p.name,d);
      });
      return `<label class="xfield dyn-num"><span>${esc(label)}</span><input type="number" class="input" min="${min}" max="${max}" value="${esc(d[key])}" data-focus="dyn-${esc(p.name)}-${esc(key)}" data-bind="${set}"></label>`;
    };
    const tplField=(phHint,tokens)=>{
      const wid='dynTplWarn';
      const checkMiss=s=>tokens.filter(t=>String(s||'').indexOf(t)<0);
      const miss=checkMiss(d.tpl);
      const set=reg(raw=>{
        d.tpl=raw;
        const wEl=$('#'+wid);
        if(wEl){
          const m=checkMiss(raw);
          wEl.hidden=!m.length;
          wEl.textContent=m.length?'提醒：模板缺少占位符 '+m.join(' ')+'，抽出的对应词条将不会出现在事件里。':'';
        }
      });
      return `<label class="xfield dyn-field"><span class="dyn-flabel"><b>生成模板</b><span class="dyn-fhint-inline">${esc(phHint)}</span></span>`+
        `<textarea rows="6" class="input" data-focus="dyn-${esc(p.name)}-tpl" data-bind="${set}">${esc(d.tpl||'')}</textarea>`+
        `<span id="${wid}" class="dyn-warn"${miss.length?'':' hidden'}>${miss.length?esc('提醒：模板缺少占位符 '+miss.join(' ')+'，抽出的对应词条将不会出现在事件里。'):''}</span></label>`;
    };
    const previewBox=dynPreview.pool===p.name&&dynPreview.text
      ?`<div class="dyn-preview"><div class="dyn-preview-head"><b>试摇结果预览（仅展示，不写入本轮）</b><div class="xrow">${btn('再摇一次',()=>refresh(()=>{dynPreview={pool:p.name,text:dynSample(p.name,d)}}))}${btn('收起',()=>refresh(()=>{dynPreview={pool:'',text:''}}))}</div></div><div class="xtext">${esc(dynPreview.text)}</div></div>`
      :'';
    const rollBtn=btn('试摇一条',()=>refresh(()=>{dynPreview={pool:p.name,text:dynSample(p.name,d)}}));
    const resetBtn=btn('恢复默认',async()=>{
      if(await gmDlgConfirm(`把「${p.display}」的动态词表、开关与生成模板恢复为官方默认？`))refresh(()=>{
        p.dynamic=clone(F.dynamic[p.name]);
        if(dynPreview.pool===p.name)dynPreview={pool:'',text:''};
        toast(`已恢复「${p.display}」默认设置`,'ok');
      });
    });

    if(p.name==='番外'){
      const open=!!state.dynOmakeOpen;
      const sampleNames=(d.types||[]).slice(0,3).map(x=>String(x).replace(/（[\s\S]*$/,'')).filter(Boolean).join('、');
      const toggleOpen=()=>refresh(()=>{state.dynOmakeOpen=!state.dynOmakeOpen});
      const toggleOn=()=>refresh(()=>{d.on=d.on===false;toast(d.on?'已启用「番外·画外」动态事件':'已停用「番外·画外」（仅抽取下方固定事件）','ok')});
      return `<section class="dyn-pin-card${d.on===false?' is-off':''}" aria-label="动态事件 本轮番外·画外">`+
        `<div class="dyn-pin-head">`+
          `<button type="button" class="dyn-pin-main" data-act="studio" data-x="${reg(toggleOpen)}" aria-expanded="${open}">`+
            `<span class="badge acc">动态事件</span>`+
            `<b class="dyn-pin-title">本轮番外·画外</b>`+
            `<span class="badge ${d.on===false?'':'good'}" id="dynCombStat">${esc(dynStatText('番外',d))}</span>`+
          `</button>`+
          `<div class="dyn-pin-acts">`+
            pick(d.on===false?'已停用':'启用中',d.on!==false,toggleOn,' aria-label="启用番外画外"')+
            btn(open?'收起编辑 ▴':'展开编辑 ▾',toggleOpen,open?'':'primary')+
          `</div>`+
        `</div>`+
        (!open
          ?`<button type="button" class="dyn-pin-brief" data-act="studio" data-x="${reg(toggleOpen)}">抽中时从「${esc(sampleNames||'画外类型')}${(d.types?.length||0)>3?'…':''}」等 ${d.types?.length||0} 种类型随机取一则套入模板，在正文之外另起【画外】切片。点此展开编辑类型列表与生成模板。</button>`
          :`<div class="dyn-pin-body">`+
            `<div class="dyn-toolbar">${numField('cd','冷却轮数',1,999)}<div class="dyn-toolbtns">${rollBtn}${resetBtn}</div></div>`+
            previewBox+
            listField('types','画外类型','一行一项；括号（…）或句内逗号「，」不会把单条拆断',true,7)+
            tplField('保留 {类型} 占位符',['{类型}'])+
            note(`修改自动保存；下方 ${p.events.length} 条为番外池的固定事件，与本条动态画外共同参与抽取。`)+
          `</div>`)+
      `</section>`;
    }

    if(p.name==='超随机'){
      return `<section class="dyn-bench" aria-label="超随机动态词表与模板">`+
        `<div class="dyn-bench-head">`+
          `<div class="dyn-bench-title"><span class="badge acc">运行时动态生成</span><b id="dynCombStat">${esc(dynStatText(p.name,d))}</b></div>`+
          `<div class="dyn-toolbtns">${rollBtn}${resetBtn}</div>`+
        `</div>`+
        previewBox+
        `<div class="dyn-ctrl-grid">${numField('cd','冷却轮数',1,999)}<div class="dyn-toggle-cell">${toggle('包含 NSFW 题材',d,'nsfw')}</div></div>`+
        listField('题材','题材（SFW）','顿号、逗号或换行分隔；括号（…）内的逗号不会拆断',false,3)+
        listField('NSFW','NSFW 题材',d.nsfw===false?'上方「包含 NSFW 题材」当前为关，本组词暂不参与抽取':'开启上方开关后，与 SFW 题材合并抽取',false,2)+
        listField('基调','基调','定义这幕小剧场的情绪色调',false,2)+
        listField('落地','落地内容','正文中必须真实发生、可被读者指认的动作或物件',false,3)+
        tplField('占位符：{题材} {基调} {落地内容}',['{题材}','{基调}','{落地内容}'])+
        note('修改自动保存，下次抽签立即生效。若还想给本池补充固定事件，可点右上角「新建事件」。')+
      `</section>`;
    }

    return `<section class="dyn-bench" aria-label="超随机·大世界动态词表与模板">`+
      `<div class="dyn-bench-head">`+
        `<div class="dyn-bench-title"><span class="badge acc">运行时命运投骰</span><b id="dynCombStat">${esc(dynStatText(p.name,d))}</b></div>`+
        `<div class="dyn-toolbtns">${rollBtn}${resetBtn}</div>`+
      `</div>`+
      previewBox+
      `<div class="dyn-ctrl-grid dyn-ctrl-3">${numField('cd','冷却轮数',1,999)}${numField('critGood','大成功概率 %',0,100)}${numField('critBad','大失败概率 %（填 0 关）',0,100)}</div>`+
      listField('骰面','常态骰面','未命中大成功/大失败极值槽时抽取的常态顺逆成色（顿号、逗号或换行分隔）',false,2)+
      listField('大成功','大成功暴击词','命中大成功概率时抽取，拼为「大成功 · xxx」',false,2)+
      listField('大失败','大失败重挫词','命中大失败概率时抽取，拼为「大失败 · xxx」（概率填 0 则永不触发）',false,2)+
      listField('遭遇','遭遇切口','事件从什么器物、环境、线索或人事切入',false,3)+
      listField('落点','走向与落点','具体落到哪件实物、信息或局势拐点（含平实日常不拐弯项）',false,4)+
      tplField('占位符：{骰面} {遭遇} {落点}',['{骰面}','{遭遇}','{落点}'])+
      note('修改自动保存，下次抽签立即生效。骰面只管事件如何降临，不接管玩家后续应对成败。')+
    `</section>`;
  }
  let tagDraft;
  const tagTools=()=>row(btn('＋ 自由元素',async()=>{
    const names=words(await gmDlgPrompt('多个词用逗号、顿号分开','')||'');
    refresh(()=>{for(const name of names)if(!Object.hasOwn(Object.prototype,name)&&!findTag(name))DATA.tags.push({name,type:'元素',def:''});state.tagSearch=''})
  }),btn('＋ 带定义标签',()=>{
    const t={name:'',type:'元素',def:''};show('新增标签',()=>bind('标签名',t,'name')+bind('类型',t,'type',[...new Set(['元素',...DATA.tags.map(t=>t.type)])])+bind('定义',t,'def',4),()=>btn('添加',()=>{t.name=t.name.trim();if(!t.name||Object.hasOwn(Object.prototype,t.name)||findTag(t.name)||!t.def.trim())return toast('请填定义和不重复的标签名','warn');DATA.tags.push(t);state.tagSearch='';closeModal()},'primary'))
  }),btn('恢复官方标签',async()=>await gmDlgConfirm('补齐官方标签并恢复同名定义，保留自建标签？')&&refresh(()=>{for(const t of base.tags){const a=findTag(t.name);if(a)Object.assign(a,t);else DATA.tags.push(clone(t))}})));
  function tag(t){
    const save=remove=>{
      const old=t.name,n=remove?'':tagDraft.name.trim();
      if(!remove&&(!n||Object.hasOwn(Object.prototype,n)||(n!==old&&findTag(n))))return toast('名称不能为空或重复','warn');
      const events=DATA.pools.flatMap(p=>p.events).filter(e=>e.tags?.includes(old)||e.tail===old||e.scaleTag===old),poolRefs=DATA.pools.filter(p=>p.tail===old||p.scale===old||p.writer?.flavors?.some(f=>f.尺度===old));
      if(n!==old)return ask(`${remove?'删除':'改名'}「${old}」？同步更新 ${events.length} 条事件、${poolRefs.length} 个池设置${state.blockedTags.includes(old)?'、全局屏蔽列表':''}。`,commit);
      commit();
      function commit(){
      const replace=a=>[...new Set(a.map(v=>v===old?n:v).filter(Boolean))];
      refresh(()=>{
        for(const e of events){if(e.tags)e.tags=replace(e.tags);for(const key of ['tail','scaleTag'])if(e[key]===old){if(n)e[key]=n;else delete e[key]}}
        for(const p of poolRefs){if(p.tail===old)p.tail=n;if(p.scale===old)p.scale=n;for(const f of p.writer?.flavors||[])if(f.尺度===old)f.尺度=n}
        state.blockedTags=replace(state.blockedTags);state.libFilterTags=replace(state.libFilterTags);
        if(state.libEventDraft)state.libEventDraft.tags=replace(state.libEventDraft.tags);
        if(remove)DATA.tags.splice(DATA.tags.indexOf(t),1);else Object.assign(t,{name:n,def:tagDraft.def});
        tagDraft=null; state.modal=null;
      });
      }
    };
    return `<div class="tag-row">${tagDraft?.t===t?bind('名称',tagDraft,'name')+bind('定义',tagDraft,'def',3)+row(btn('保存',()=>save(false),'primary'),btn('取消',()=>refresh(()=>tagDraft=null)),btn('删除',()=>save(true),'danger')):`<button type="button" class="tag-row-head" style="width:100%;background:none;border:none;text-align:left" data-act="studio" data-x="${reg(()=>refresh(()=>tagDraft={...t,t}))}"><span class="tag-name">${esc(t.name)}</span><span class="tag-kind">${esc(t.type)} ›</span></button><div class="tag-def">${esc(t.def||'无定义')}</div>`}</div>`;
  }


  /* ★ v1.0.16：事件包批量导入导出 + 导入完成页。
     批量导入：多文件（.json 可多选）/ 文件夹（webkitdirectory）；先整体预检、坏文件逐个跳过并说明原因。
     批量导出：按池拆分，每池一份 JSON 打成 ZIP（gmEvZipStore，STORE）。 */
  function io(exporting){
    let pools=DATA.pools,chosen=new Set(pools),overwrite=false,importData;
    let fileInfo=null,exportMode='single';
    const keys={池子大标签:'category',池子尾部:'tail',池子落地:'land',池子尺度:'scale',池子余韵:'quiet',池子简介:'intro'};
    const PACK_POOL_KEYS=['事件库','池写作','动态池设置',...Object.keys(keys)];
    const badPoolName=n=>!String(n||'').trim()||Object.hasOwn(Object.prototype,n)||['__proto__','constructor','prototype','日程','AI 生成'].includes(n);

    function previewPools(pack){
      const allNames=[...new Set([...Object.keys(pack.事件库||{}),...Object.keys(pack.动态池设置||{})])];
      return allNames.filter(n=>![GM_AI_POOL,'日程'].includes(n)).map(name=>{
        const events=pack.事件库?.[name]??[];
        if(badPoolName(name)||!Array.isArray(events)||events.some(e=>typeof e?.t!=='string'||(e.tags!=null&&(!Array.isArray(e.tags)||e.tags.some(t=>typeof t!=='string')))))throw Error('事件包格式不兼容');
        const p={name,display:name==='自定义'?'灵感池':name,events:events.map(e=>({...e,id:String(e.id||crypto.randomUUID())})),hasDyn:!!pack.动态池设置?.[name],category:DATA.categories[0],writer:{on:true,topic:'',flavors:[]}};
        for(const [k,v] of Object.entries(keys))if(['number','string'].includes(typeof pack[k]?.[name]))p[v]=pack[k][name];
        const w=pack.池写作?.[name];
        if(w&&Array.isArray(w.子风味)&&w.子风味.every(f=>typeof f?.名==='string'))p.writer={on:!!w.开启,topic:String(w.命题||''),flavors:w.子风味};
        return p;
      });
    }
    function combinePacks(packs){
      const out={版本:(packs[0]&&packs[0].版本)||'',导出范围:'all'};
      const db={},tags={},cats=[];
      for(const pk of packs){
        for(const [n,list] of Object.entries(pk.事件库||{})){
          if(badPoolName(n)||!Array.isArray(list))continue;
          db[n]=(db[n]||[]).concat(list);
        }
        for(const n of Object.keys(pk.动态池设置||{})){
          if(!badPoolName(n)&&!db[n])db[n]=[];
        }
        for(const k of ['池子大标签','池子尾部','池子落地','池子尺度','池子余韵','池子简介','池写作','动态池设置'])
          if(pk[k]&&typeof pk[k]==='object'&&!Array.isArray(pk[k]))out[k]=Object.assign(out[k]||{},pk[k]);
        if(pk.标签库&&typeof pk.标签库==='object'&&!Array.isArray(pk.标签库))Object.assign(tags,pk.标签库);
        if(Array.isArray(pk.大类列表))for(const c of pk.大类列表)if(typeof c==='string'&&c.trim()&&!cats.includes(c))cats.push(c);
      }
      out.事件库=db;
      if(Object.keys(tags).length)out.标签库=tags;
      if(cats.length)out.大类列表=cats;
      return out;
    }
    async function readFiles(fileList){
      const list=Array.from(fileList||[]).filter(f=>/\.json$/i.test(String(f.name||'')));
      if(!list.length){toast('没有找到 .json 文件','warn');return;}
      const metas=[],packs=[];
      for(const f of list){
        const name=f.webkitRelativePath||f.name||'文件';
        try{
          const txt=(await f.text()).replace(/^\uFEFF/,'');
          let pack;try{pack=JSON.parse(txt)}catch(e){throw Error('JSON 解析失败')}
          if(!pack||typeof pack!=='object'||Array.isArray(pack))throw Error('不是事件包');
          if(!pack.事件库||typeof pack.事件库!=='object'||Array.isArray(pack.事件库))throw Error('不是事件包（缺少事件库）');
          gmEvValidateImport(pack,null);
          const names=Object.keys(pack.事件库).filter(n=>![GM_AI_POOL,'日程'].includes(n));
          if(!names.length)throw Error('没有可导入的事件池');
          const evN=names.reduce((s,n)=>s+(Array.isArray(pack.事件库[n])?pack.事件库[n].length:0),0);
          packs.push(pack);metas.push({name,ok:true,pools:names.length,events:evN});
        }catch(e){
          metas.push({name,ok:false,why:String(e&&e.message||e).replace('。已停止导入，未修改现有内容。','').replace(/。$/,'')});
        }
      }
      fileInfo={metas,valid:packs.length};
      if(!packs.length){importData=null;pools=[];chosen=new Set();refresh();return;}
      importData=combinePacks(packs);
      pools=previewPools(importData);
      chosen=new Set(pools);
      refresh();
    }
    function pickFiles(folder){
      const inp=document.createElement('input');
      inp.type='file';inp.accept='.json,application/json';inp.multiple=true;
      if(folder)inp.webkitdirectory=true;
      inp.style.position='fixed';inp.style.left='-9999px';inp.style.width='1px';inp.style.height='1px';inp.style.opacity='0';
      inp.onchange=async()=>{const fl=Array.from(inp.files||[]);try{await readFiles(fl)}catch(e){toast('读取失败：'+e.message,'warn')}finally{try{inp.remove()}catch(e0){}}};
      document.body.appendChild(inp);
      inp.click();
    }
    const selectedCounts=()=>{const ps=pools.filter(p=>chosen.has(p));return {pools:ps.length,events:ps.reduce((s,p)=>s+p.events.length,0)}};
    const changes=p=>{
      const old=poolDef(p.name)?.events||[];
      if(exporting){
        if(p.name==='超随机'||p.name==='超随机·大世界')return p.events.length?`${p.events.length} 条 + 动态`:'动态词表';
        if(p.name==='番外')return `${p.events.length} 条 + 画外`;
        return p.events.length+' 条';
      }
      const dynTag=p.hasDyn?' + 动态设置':'';
      if(overwrite)return old.length+' → '+p.events.length+' 条'+dynTag;
      const ids=new Set(old.map(e=>e.id)),texts=new Set(old.map(e=>e.t));
      let n=0;
      for(const e of p.events)if(!ids.has(e.id)&&!texts.has(e.t)){ids.add(e.id);texts.add(e.t);n++}
      return old.length+' + '+n+' 条'+dynTag;
    };
    function poolPickHtml(){
      return [...new Set(pools.map(p=>p.category))].map(c=>{
        const group=pools.filter(p=>p.category===c);
        return line(row(btn(c,()=>{const all=group.every(p=>chosen.has(p));refresh(()=>group.forEach(p=>all?chosen.delete(p):chosen.add(p)))}))+
          group.map(p=>pick(p.display+' · '+changes(p),chosen.has(p),()=>refresh(()=>chosen.has(p)?chosen.delete(p):chosen.add(p)))).join(' '));
      }).join('');
    }
    function fileListHtml(ms){
      return '<details class="io-files" open><summary>文件明细（'+ms.length+'）</summary>'+ms.map(m=>'<div class="io-file'+(m.ok?'':' bad')+'"><span class="io-file-name">'+esc(m.name)+'</span><span class="io-file-stat">'+(m.ok?m.pools+' 池 · '+m.events+' 条':'已跳过 · '+esc(m.why))+'</span></div>').join('')+'</details>';
    }
    function importIntroHtml(){
      let h='<div class="io-lead">选 JSON 文件或文件夹，先预检；确认前不会写入。</div>';
      if(fileInfo&&!fileInfo.valid)h='<div class="io-alert" style="margin:0 0 9px">没有可导入的事件包，已跳过 '+fileInfo.metas.length+' 个文件。</div>'+h;
      h+='<div class="io-pickgrid">'+
        '<button type="button" class="io-pickcard" data-io="pick-files" data-act="studio" data-x="'+reg(()=>pickFiles(false))+'"><span class="io-pickcard-title">选择文件</span><span class="io-pickcard-note">可一次选多个 .json</span></button>'+
        '<button type="button" class="io-pickcard" data-io="pick-folder" data-act="studio" data-x="'+reg(()=>pickFiles(true))+'"><span class="io-pickcard-title">选择文件夹</span><span class="io-pickcard-note">读取文件夹里的 .json（含子文件夹）</span></button>'+
        '</div>'+
        '<div class="xnote">一个文件夹里有很多份事件包时，用「选择文件夹」一次读完。不是事件包的 JSON 会被跳过，并列出原因。</div>';
      if(fileInfo&&!fileInfo.valid)h+=fileListHtml(fileInfo.metas);
      return h;
    }
    function importPreviewHtml(){
      const ms=fileInfo.metas,ok=ms.filter(m=>m.ok),bad=ms.filter(m=>!m.ok);
      const ct=selectedCounts();
      let h='<div class="io-summary"><div class="io-summary-main">已读取 <b>'+ms.length+'</b> 个文件 · <b>'+ok.length+'</b> 个可导入'+(bad.length?' · <b>'+bad.length+'</b> 个已跳过':'')+'</div><span class="xnote" style="margin:0">可导入 '+pools.length+' 个池 · '+pools.reduce((s,p)=>s+p.events.length,0)+' 条事件</span></div>';
      if(bad.length)h+='<div class="io-alert">跳过：'+esc(bad.slice(0,2).map(m=>m.name+' · '+m.why).join('；'))+(bad.length>2?' 等 '+bad.length+' 个':'')+'</div>';
      h+=fileListHtml(ms);
      h+='<div class="xrow io-pickrow">'+btn('重新选择文件…',()=>pickFiles(false),'','data-io="pick-files"')+btn('选择文件夹…',()=>pickFiles(true),'','data-io="pick-folder"')+'<span class="io-filehint">只读取 .json</span></div>';
      h+=choices(['合并导入','覆盖选中池'],overwrite?'覆盖选中池':'合并导入',x=>overwrite=x==='覆盖选中池');
      h+=note(overwrite?'将替换选中池的事件与设置':'仅追加，按编号或正文去重，保留已有标签。');
      h+='<div class="xrow" style="margin-top:8px">'+btn('全选',()=>refresh(()=>chosen=new Set(pools)))+btn('清除选择',()=>refresh(()=>chosen.clear()))+'<span class="io-selectedline">已选 '+ct.pools+' / '+pools.length+' 个池 · '+ct.events+' 条</span></div>';
      h+=poolPickHtml();
      return h;
    }
    function exportBodyHtml(){
      const ct=selectedCounts();
      return choices(['单个 JSON 文件','按池拆分（ZIP）'],exportMode==='split'?'按池拆分（ZIP）':'单个 JSON 文件',v=>exportMode=v==='按池拆分（ZIP）'?'split':'single')+
        note(exportMode==='split'?'每个池单独一份 JSON，全部打进一个 ZIP。对方在「导入事件包」里选文件夹，或全选这些 JSON，就能一次导入。':'所有选中的池装进一个 JSON 文件。')+
        note(ct.pools+' / '+pools.length+' 个池 · '+ct.events+' 条 · 请核对范围')+
        row(btn('整库',()=>refresh(()=>chosen=new Set(pools))),btn('清除选择',()=>refresh(()=>chosen.clear())))+
        poolPickHtml();
    }
    function fileSafeName(name){
      const s=String(name||'池').replace(/[\\/:*?"<>|]/g,'_').trim()||'池';
      return s.slice(0,80);
    }
    function buildZipFiles(pack,names){
      const files=[],used=new Set();
      for(const n of names){
        const p=pools.find(x=>x.name===n)||poolDef(n);
        if(!p)continue;
        const out={...pack};
        for(const k of PACK_POOL_KEYS)out[k]=Object.fromEntries(Object.entries(pack[k]||{}).filter(([pn])=>pn===n));
        out.导出范围='pools';out.导出时间=new Date().toISOString().slice(0,10);
        const base=fileSafeName(p.name);let fn=base+'.json',i=2;
        while(used.has(fn.toLowerCase()))fn=base+' ('+(i++)+').json';
        used.add(fn.toLowerCase());
        files.push({name:fn,data:JSON.stringify(out,null,2)});
      }
      return files;
    }
    function download(){
      const list=pools.filter(p=>chosen.has(p)).map(p=>p.name);
      if(!list.length)return toast('请先选择池','warn');
      session.action(async()=>{
        const pack=await gmEvBuildPack('all');
        if(exportMode==='split'){
          const files=buildZipFiles(pack,list);
          let bytes;
          try{bytes=gmEvZipStore(files)}catch(e){throw Error('打包失败：'+e.message)}
          const blob=new Blob([bytes],{type:'application/zip'});
          const url=URL.createObjectURL(blob);
          const a=document.createElement('a');a.href=url;a.download='GM事件包-分池-'+new Date().toISOString().slice(0,10)+'.zip';a.click();
          setTimeout(()=>URL.revokeObjectURL(url),3000);
          toast('已导出 ZIP · '+files.length+' 个池','ok');
          return;
        }
        const names=new Set(list);
        for(const k of PACK_POOL_KEYS)pack[k]=Object.fromEntries(Object.entries(pack[k]||{}).filter(([n])=>names.has(n)));
        saveFile('GM事件包',pack);
        toast('已导出单个事件包','ok');
      },false);
    }
    async function load(){
      if(!chosen.size)return toast('请先选择池','warn');
      if(overwrite&&!await gmDlgConfirm('以文件为准替换所选池及关联配置？请先导出备份。'))return;
      const picked=pools.filter(p=>chosen.has(p));
      const names=picked.map(p=>p.name);
      const evN=picked.reduce((s,p)=>s+p.events.length,0);
      return session.action(async()=>{
        const r=await gmEvMergeImport(importData,names,{force:overwrite,scoped:true});
        if(r.blocked)throw Error('导入未通过预检');
        const rep=r||{};
        const result={
          files:(fileInfo&&fileInfo.valid)||1,pools:names,events:evN,overwrite:!!overwrite,at:Date.now(),
          report:{added:rep.added||0,dup:rep.dup||0,otherPool:rep.otherPool||0,tagsAdded:rep.tagsAdded||0,tagConflicts:rep.tagConflicts||0,
            introSet:rep.introSet||0,writerSet:rep.writerSet||0,scaleSet:rep.scaleSet||0,quietSet:rep.quietSet||0,evReplaced:rep.evReplaced||0,
            tagsAuto:Array.isArray(rep.tagsAuto)?rep.tagsAuto.length:0,force:!!overwrite}
        };
        await session.reload({ioResult:result});
      },false);
    }
    show(exporting?'导出事件包':'导入事件包',
      ()=>exporting?exportBodyHtml():(!importData?importIntroHtml():importPreviewHtml()),
      ()=>{
        if(exporting){
          const n=selectedCounts().pools;
          return btn('取消',closeModal)+btn(exportMode==='split'?('导出 ZIP'+(n?'（'+n+' 个池）':'')):'导出 JSON',download,'primary');
        }
        if(!importData)return btn('取消',closeModal);
        const ct=selectedCounts();
        return btn('取消',closeModal)+btn(overwrite?'确认覆盖…':('确认合并（'+ct.pools+' 个池 · '+ct.events+' 条）'),load,'primary');
      });
  }
