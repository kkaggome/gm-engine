

 const clone=structuredClone,g=session.g,handlers=[],folds=new Map(Object.entries(session.route?.folds||{})),ac=gmAiCfg(),aw=gmAiAutoCfg(),fresh=gmFreshCfg();
 const official=gmUpBundle('events',g).cfg;
 const base={pools:Object.entries(official.gm_pool_tail||{}).map(([name,tail])=>({name,tail})),tags:Object.entries(official.gm_tag_db||{}).map(([name,t])=>({name,type:t.类型,def:t.定义}))};
 const F={factory:gmPrFactory(),tpl:{def:TPL_DEF,labels:TPL_LABELS,order:Object.keys(TPL_DEF)},proto:GM_PROTO_DEF,
 writer:[['sys','系统提示词',GM_AI_DEF_SYS],['user','用户提示词',GM_AI_DEF_USER],['seedUsage','种子用法',GM_AI_DEF_SEED_USAGE],['leapUsage','跳板词用法',GM_AI_DEF_LEAP_USAGE]].map(([key,label,text])=>({key,label,text})),
 seeds:clone({种子包:gmAiSeedPacksRead(),跳板词:gmAiLeapSeedsRead()}),dynamic:{'超随机':gmRandSuperCfg(),'超随机·大世界':gmRandWorldCfg(),'番外':gmOmakeCfg()}};
 for(const p of DATA.pools){
   if(p.name==='超随机')p.dynamic=clone(gmRandSuperCfg(g.gm_rand_super));
   else if(p.name==='超随机·大世界')p.dynamic=clone(gmRandWorldCfg(g.gm_rand_world));
   else if(p.name==='番外')p.dynamic=clone(gmOmakeCfg(g.gm_omake));
 }

  const reg=fn=>handlers.push(fn)-1, run=id=>handlers[id]?.(), refresh=(fn=()=>{},top=false)=>(apply(fn,{top}),session.sync(state.tab==='library'));
  const btn=(text,fn,cls='',attr='')=>`<button type="button" class="btn sm xbtn ${cls}" data-act="studio" data-x="${reg(fn)}" ${attr}>${esc(text)}</button>`;
  const row=(...xs)=>`<div class="xrow">${xs.join('')}</div>`, note=x=>`<div class="xnote">${esc(x)}</div>`, txt=x=>`<div class="xtext">${esc(x)}</div>`, head=x=>`<h3>${esc(x)}</h3>`, grow=x=>`<div class="xgrow">${x}</div>`;
  const wrap=x=>`<div class="work">${x}</div>`, box=(title,x)=>`<section class="block">${title?head(title):''}${x}</section>`, line=x=>`<div class="xline">${x}</div>`;
  const fold=(id,title,x,open=false)=>`<details class="block" data-fold="${esc(id)}" ${(folds.get(id)??open)?'open':''}><summary>${esc(title)}</summary>${x}</details>`;
  const bar=(x,foot=false)=>`<div class="xbar ${foot?'xfoot':''}">${x}</div>`;
  const pick=(label,on,fn,extra='')=>btn(label,fn,'',`aria-pressed="${!!on}"${extra}`);
  const toggle=(label,obj,k,after=()=>{},view={})=>{
    const on=!!obj[k],run=()=>refresh(()=>{if(!view.disabled){obj[k]=!obj[k];after()}});
    return `<div class="xswitch"><span>${esc(label)}</span>${pick(view.text??(on?'开':'关'),on,run,(view.disabled?' disabled':'')+(view.title?` title="${esc(view.title)}"`:'')).replace('aria-pressed',`aria-label="${esc(label)}" aria-pressed`)}</div>`;
  };
  /* 跟文字靠在一起的开关（不撑满整行） */
  const toggleNear=(label,obj,k,after=()=>{})=>toggle(label,obj,k,after).replace('class="xswitch"','class="xswitch near"');
  const choices=(options,v,set)=>row(...options.map(x=>pick(x,x===v,()=>refresh(()=>set(x)))));
  function field(label,value,set,kind='text',limits=''){
    const a=`class="input" data-bind="${reg(set)}" ${limits}`, v=esc(value);
    const c=Array.isArray(kind)?`<select ${a}>${kind.map(x=>`<option ${x===value?'selected':''}>${esc(x)}</option>`).join('')}</select>`:
    typeof kind==='number'?`<textarea rows="${kind}" ${a}>${v}</textarea>`:`<input type="${kind}" ${a} value="${v}">`;
    return `<label class="xfield">${esc(label)}${c}</label>`;
  }
  const bind=(l,o,k,t,a)=>field(l,o[k],v=>o[k]=v,t,a);
  document.addEventListener('input',e=>{
    const el=e.target;
    if(el.dataset.bind!=null)handlers[el.dataset.bind]?.(el.value);
  });
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.dataset.bind==null)return;
    if(el.tagName==='SELECT'){handlers[el.dataset.bind]?.(el.value);return}
    if(el.type==='number'){
      if(el.hasAttribute('data-optional')&&el.value==='')return;
      el.value=clamp(Number(el.value)||0,el.min===''?0:+el.min,el.max===''?999999:+el.max);
      handlers[el.dataset.bind]?.(+el.value);
    }
  });
  document.addEventListener('click',e=>{
    const details=e.target.closest('summary')?.parentElement;
    if(details?.dataset.fold){
      e.preventDefault();
      details.open=!details.open;
      folds.set(details.dataset.fold,details.open);
    }
  });
  let dialog,childView='',panel=0,unlocked=false;
  const show=(name,content,buttons)=>{dialog=()=>dialogHtml(name,content(),buttons?.()||btn('关闭',closeModal),{wide:true});openModal('studio')};
  function ask(message,yes){
    show('请确认',()=>txt(message),()=>row(btn('取消',closeModal),btn('确认',()=>{state.modal=null;yes()},'primary')));
  }
  const leave=()=>{childView='';unlocked=false;state.modal=null};
  const back=()=>refresh(leave);
  const navigate=to=>refresh(()=>childView=to,true);
  const child=()=>childView==='summary'?summaryPage():childView==='module'?modulePage():childView==='calendar'?calendar():childView==='review'?review():'';
const api=()=>session.native('api');
  const goAI=()=>refresh(()=>{leave();state.libraryTab='ai';state.tab='library'},true);
  async function copy(label,s){
    if(!s.trim())return toast('没有可复制的内容','warn');
    try{await navigator.clipboard.writeText(s);toast(`已复制「${label}」· ${s.length} 字`,'ok')}
    catch{show('请长按或全选复制',()=>field(label,s,()=>{},12,'readonly'))}
  }
  function saveFile(name,data){
    const a=document.createElement('a');a.download=name+'.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  function loadFile(fn){
    const input=document.createElement('input');input.type='file';input.accept='.json';
    input.onchange=async()=>{try{const f=input.files[0];if(!f)return;await fn(JSON.parse((await f.text()).replace(/^\uFEFF/,'')))}catch{toast('文件格式不符，原数据已保留','warn')}};
    input.click();
  }
  const words=(s,lineMode=false)=>gmDynSplit(s,lineMode);
  const stages=['潜伏','留痕','裂缝','临界'], dk=['名称','状态','真相','表象','线头','引爆'];
const readThreads=()=>gmDarkList().map(t=>({...t,...Object.fromEntries(dk.map(k=>[k,gmDarkVal(t,k)]))}));
const chatData={threads:readThreads(),cal:gmCalCurTpl().cur,calendar:gmCalendarFlags(session.tree.事件开关),birth:parseBirthdays(session.tree.生日||{}).length},local=()=>chatData;
  const darkLabel=()=>{const a=local().threads,n=a.filter(t=>t.状态==='临界').length;return state.darkOn?`${a.length} / 3 条${n?' · '+n+' 条临界':''}`:`冻结 · ${a.length} 条`};
  function dark(){
    const o=local(),a=o.threads;
    const edit=i=>refresh(()=>{o.edit=i;o.draft=clone(a[i]||{状态:'潜伏'})});
    function form(i){
      const t=o.draft;
      return box(i===a.length?'新增暗线':'编辑暗线',bind('名称（最多 6 字）',t,'名称','text','maxlength="6"')+choices(stages,t.状态,v=>t.状态=v)+note(['尚未露面','留下可察觉的痕迹','表象出现破绽','即将揭晓'][stages.indexOf(t.状态)])+dk.slice(2).map(k=>bind(k,t,k,2)).join('')+row(btn('取消',()=>refresh(()=>delete o.draft)),btn('保存',()=>{
        t.名称=t.名称?.trim();
        if(!t.名称||a.some((x,j)=>j!==i&&x.名称===t.名称))return toast('请填写不重复的名称','warn');
        refresh(()=>{a[i]=t;delete o.draft});
      },'primary')));
    }
    return wrap(bar(btn('← 跑团',()=>refresh(()=>state.runView='home'))+head('在册暗线 · '+a.length+'/3'))+
      box('',toggle('暗线总开关',state,'darkOn')+note('手改随本楼快照保存，重生成或删楼时会回退。')+
      (!state.darkOn?note('自动记账已冻结，已有内容保留。'):'')+(a.length>=3?note('已满 3 条，请先整理已有暗线。'):o.draft?'':btn('＋ 新增暗线',()=>edit(a.length))))+
      (o.draft&&o.edit===a.length?form(a.length):'')+a.map((t,i)=>o.draft&&o.edit===i?form(i):box('',row(grow(head(t.名称)),`<b class="${t.状态==='临界'?'xwarn':''}">${esc(t.状态)} ${stages.indexOf(t.状态)+1}/4</b>`)+dk.slice(2).map(k=>row(`<b>${k}</b>`,grow(txt(t[k])))).join('')+(o.draft?'':row(t.状态==='临界'?'':btn('推进一档',()=>refresh(()=>t.状态=stages[stages.indexOf(t.状态)+1])),btn('编辑',()=>edit(i)),btn('删除',async()=>await gmDlgConfirm('删除暗线「'+t.名称+'」？')&&refresh(()=>a.splice(i,1)),'danger'))))).join(''));
  }
  const calLink=()=>calAgenda(local().calendar.birth?'生日 '+local().birth+' 条':'');
const roundLabel=roundStatusText;
  function roundBlockHtml() {
    const item = session.ctx.chat && gmChatBlockItem(current);
    if (!item) return '';
    const blocked = state.chatBlocks.some(x => x.key === item.key);
    return row(btn(blocked ? '解除本局屏蔽' : '本局屏蔽', () => setChatBlock(item, !blocked)),
      btn('?', () => refresh(() => state.blockHelp = !state.blockHelp), '',
        'aria-label="本局屏蔽说明" aria-expanded="' + !!state.blockHelp + '"')) +
      (state.blockHelp ? note('只影响本聊天以后的随机抽签。当前剧情照常继续，手动锁定或注入仍可用。在下方「屏蔽」里可随时恢复。') : '');
  }
  const roundBody=()=>{const r=roundEventRef();return state.roundOpen?`<div class="xround">${note(r?'来源 · '+poolDisplay(r.pool):'本轮没有外部事件')}${txt(r?current.t||eventFound(r.pool,r.id)?.t||'原事件已移出事件库':'')}${roundBlockHtml()}${state.paused?note('已暂停新抽签，冷却和占用继续递减。'):''}</div>`:''};
  const jump=()=>btn('切换方案 ↓',()=>$('.story-apply-block')?.scrollIntoView({block:'start'}));
  const aiNotice=()=>ai.on?row(note(`自动抽签 · 盲盒尝鲜 ${ai.rate}% · 库存 ${stock.length} 条，未命中再按权重抽取。`),btn('去 AI 写调整 ›',goAI)):'';
