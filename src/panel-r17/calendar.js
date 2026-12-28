// 日历主页沿用共梦会话。草稿只在点击保存时写入，不随输入失焦重绘。
let calDraft=null;
const calFold=(id,label,body)=>'<details class="cal-fold" data-fold="'+id+'" '+(folds.get(id)?'open':'')+'><summary>'+label+'</summary>'+body+'</details>';
function calCommit(work,success,done=()=>{}){
  return session.action(async()=>{
    const tree=gmRead()||{};
    const result=await work(tree);
    if(result===false)throw Error('保存失败，请重试');
    if(session.closed||session.ctx.stamp!==gmRContext().stamp)return;
    const now=gmRead()||{};
    Object.assign(local(),{calendar:gmCalendarFlags(now.事件开关),birth:parseBirthdays(now.生日||{}).length,cal:gmCalendarCur()});
    done();
    state.modal=null;
    if(typeof gmNpcLifeEmit==='function')gmNpcLifeEmit();
    refresh();
    toast(typeof result==='string'?result:success,'ok');
  },false);
}
function calChat(change,success,done){
  if(!session.ctx.chat)return toast('请先进入聊天','warn');
  return calCommit(tree=>{change(tree);return gmWrite(tree)},success,done);
}
function calAgenda(birthCount){
  const tree=gmRead()||{},w=tree.世界||{},flags=gmCalendarFlags(tree.事件开关);
  const c=computeCalendar(w.日期||w.时间||w.当前日期||'',tree.生日,tree.事件冷却||{},tree.事件开关);
  const open='<button type="button" class="cal-entry" data-act="openCalendar">';
  if(!c.ok)return open+'<span class="cal-date">日历<small>'+(birthCount?birthCount+' · ':'')+'暂无剧情日期 ›</small></span></button>';
  const title=`<span class="cal-date"><strong>${c.mo} 月 ${c.da} 日</strong><small>日历${c.yr?' · '+c.yr+' 年':''} ›</small></span>`;
  const events=[...c.hol.生日,...c.hol.现在,...c.hol.临近].sort((a,b)=>(a.左||0)-(b.左||0));
  const lines=events.map(e=>{
    const name=String(e.名).replaceAll('{{user}}','我').replaceAll('{{char}}',()=>session.ctx.name||'角色').replace(/([^的])生日$/,'$1的生日');
    const when=e.左===1?'明天':e.左?e.左+' 天后':e.剩>0?'进行中':'今天';
    return '<span class="cal-date"><span>'+esc(name)+'</span><em>'+when+'</em></span>';
  });
  const hint=c.lunOff?'缺少年份，暂不计算农历日程':c.lunMiss.length?'部分农历节日缺少当年日期':'';
  const more=lines.length>3?btn(state.calMore?'收起日程':'还有 '+(lines.length-3)+' 项',()=>refresh(()=>state.calMore=!state.calMore),'cal-more','aria-expanded="'+!!state.calMore+'"'):'';
  return '<section class="cal-agenda">'+open+title+
    (lines.length?(state.calMore?lines:lines.slice(0,3)).join(''):'<small>'+(flags.birth||flags.holiday?'近期没有提醒':'本聊天已关闭提醒')+'</small>')+
    (hint?'<small>'+hint+'</small>':'')+'</button>'+more+'</section>';
}
function calPackLabel(name){
  return gmCalIsBuiltin(name)?name.split('（由@')[0].replace('泛欧美+现代香港','泛欧美/现代香港可用'):name;
}
function calPackChoice(name,current){
  const label=calPackLabel(name),credit=gmCalIsBuiltin(name)&&name.includes('（由@')?name.slice(name.indexOf('（由@')):'';
  const id=reg(()=>{if(name!==current)calCommit(()=>gmGlobWrite({[CAL_CUR_KEY]:name}),'已切换节日模板')});
  return `<button type="button" class="cal-choice" data-act="studio" data-x="${id}" aria-pressed="${name===current}">${esc(label)}${credit?'<small>'+esc(credit.slice(1,-1))+'</small>':''}</button>`;
}
function calSwitch(label,key,on){
  return '<div class="cal-date"><h3>'+label+' <small>本聊天</small></h3>'+
    btn(on?'开':'关',()=>calChat(t=>{t.事件开关={...t.事件开关,[key]:!on}},label+(on?'已关闭':'已开启')),
      'cal-switch','aria-label="'+label+'" aria-pressed="'+on+'"')+'</div>';
}
function calEdit(kind,name,date){
  if(calDraft)return toast('请先保存或取消当前编辑','warn');
  const v=gmBdayParseVal(date);
  refresh(()=>{calDraft={kind,original:name,name,lunar:!!v?.lunar,m:v?.m||'',d:v?.d||'',date}});
}
function calSave(remove=false){
  const draft=calDraft;
  if(!draft)return;
  const {kind,original,lunar}=draft, m=Number(draft.m),d=Number(draft.d),name=draft.name.trim();
  if(!remove){
    if(!Number.isInteger(m)||m<1||m>12||!Number.isInteger(d)||d<1||
        d>(lunar?30:[0,31,29,31,30,31,30,31,31,30,31,30,31][m]))return toast('请填写有效的月份和日期','warn');
    if(kind==='manual'&&(!name||/[<>{}\[\]\r\n]/.test(name)))return toast('请填写角色姓名，不要填入标签或宏','warn');
  }
  const date=remove?null:(lunar?'农历:':'')+m+'-'+d;
  const done=()=>{calDraft=null},msg=remove?'已清除生日记录':'生日已保存';
  if(kind!=='manual')return calCommit(t=>{
    const bd=t.生日||{};
    const current=kind==='user'?bd.user||bd[bd.__人]:bd.char||bd[gmBdayCharName()||bd.__卡];
    if(current!==draft.date)throw Error('生日已变化，请取消后重新编辑');
    return gmBdaySaveRaw(kind,date,true);
  },msg,done);
  return calChat(t=>{
    const bd=t.生日||(t.生日={}), rows=bd.__手填||[];
    if(original&&!rows.some(x=>x.name===original&&x.date===draft.date))throw Error('记录已变化，请重新打开日历');
    if(remove){bd.__手填=rows.filter(x=>x.name!==original);return}
    if(['user','char',bd.__卡,bd.__人].includes(name)||Object.hasOwn(bd,name)||rows.some(x=>x.name===name&&name!==original))
      throw Error('与已有记录或当前身份同名，请修改原记录');
    const item={name,date};
    bd.__手填=original?rows.map(x=>x.name===original?item:x):rows.concat(item);
  },msg,done);
}
function calEditor(){
  const x=calDraft;
  const radio=(label,value)=>pick(label,x.lunar===value,()=>refresh(()=>x.lunar=value));
  const num=(key,label)=>bind(label,x,key,'text','inputmode="numeric" maxlength="2" autocomplete="off"');
  return '<div class="cal-editor">'+(x.kind==='manual'?bind('角色姓名',x,'name','text','maxlength="48"'):'')+
    row(radio('公历',false),radio('农历',true),num('m','月'),num('d','日'))+
    row(x.date?btn('清除',()=>ask('清除这条生日？自动读取开启时，资料中的生日可能再次出现。',()=>calSave(true)),'danger'):'',
      grow(''),btn('取消',()=>refresh(()=>calDraft=null)),btn('保存',()=>calSave(),'primary'))+'</div>';
}
function calPeople(bd){
  const manual=bd.__手填||[],r=bd.__多人, roster=r?.card===bd.__卡&&r?.rows?.length?r:null;
  function person(kind,name,date,label,source=''){
    const active=calDraft?.kind===kind&&calDraft.original===name;
    const val=gmBdayParseVal(date);
    const text=val?(val.lunar?'农历 ':'公历 ')+val.m+' 月 '+val.d+' 日':date?'日期待确认':'未设置';
    return '<div class="cal-person">'+
      '<button type="button" class="cal-person-line" data-act="studio" data-x="'+reg(()=>{if(!active)calEdit(kind,name,date)})+'" aria-expanded="'+active+'">'+
      '<b>'+esc(label)+'</b><small>'+esc(source)+'</small><span>'+esc(text)+' ›</span></button>'+
      (active?calEditor():'')+'</div>';
  }
  const char=bd.char||bd[gmBdayCharName()||bd.__卡];
  const people=person('user','',bd.user||bd[bd.__人],'我的生日')+
    (!roster||char?person('char','',char,roster?'旧卡记录':'角色生日'):'')+
    manual.map(x=>person('manual',x.name,x.date,x.name,'手填')).join('');
  const cardRows=roster?calFold('calRoster','卡内角色 · '+r.rows.length+' 人',r.rows.map(x=>{
    const off=r.ignored?.includes(x.name),over=manual.some(y=>y.name===x.name);
    return row(grow(txt(x.name+' · '+gmBirthdayDateLabel(x.date))),over?note('已手填'):
      btn(off?'恢复提醒':'暂停提醒',()=>calChat(t=>{
        const cur=t.生日?.__多人;
        if(cur?.card!==r.card||!cur.rows.some(y=>y.name===x.name))throw Error('名单已更新，请重新打开日历');
        const ignored=new Set(cur.ignored||[]);
        if(off)ignored.delete(x.name);else ignored.add(x.name);
        cur.ignored=[...ignored];
      },off?'已恢复提醒':'已暂停提醒')));
  }).join('')):'';
  return people+cardRows+'<div class="cal-person">'+
    (calDraft?.kind==='manual'&&!calDraft.original?calEditor():btn('＋ 添加角色生日',()=>calEdit('manual','',''),'cal-add'))+'</div>';
}
function calSources(tree){
  const {mode,persona}=gmBirthdaySources(tree);
  const set=(m,p)=>calChat(t=>{t.事件调度={...t.事件调度,生日自动读取:true,生日读角色卡:m,生日读玩家:p}},'已更新生日来源');
  const labels={auto:'自动读取',on:'群聊也读',off:'不读取'};
  const options=Object.entries(labels).map(([k,v])=>pick(v,mode===k,()=>set(k,persona))).join('');
  return calFold('calRead','自动读取 <small>角色卡 · '+labels[mode]+'</small>',
    note('自动读取会跳过群聊。关闭读取会保留已有记录。')+row(options)+
    row(grow('读取玩家资料'),pick(persona?'开':'关',persona,()=>set(mode,!persona)))+
    btn('立即读取',()=>calCommit(async t=>await gmEnsureBirthdays(t)?'已更新生日名单':'未读取到新增或变化的生日')));
}
function calendar(){
  if(holidayView)return holidays();
  const tree=gmRead()||{},flags=gmCalendarFlags(tree.事件开关),bd=tree.生日||{};
  const run=state.tab==='run',x=gmCalCurTpl();
  const title=bar(row(btn(run?'← 跑团':'← 设置',()=>refresh(()=>{leave();state.runView='home'})),head('日历')));
  const birth=session.ctx.chat?box('',calSwitch('生日提醒','_生日',flags.birth)+
    note('有效生日 '+parseBirthdays(bd).length+' 条 · 提前 7 个剧情日提醒，手填优先。')+calPeople(bd)+calSources(tree)):note('进入聊天后可设置提醒和生日。');
  const names=Object.keys(x.tpls);
  const pack=box('',(session.ctx.chat?calSwitch('节日提醒','_节日',flags.holiday):'')+
    '<div class="cal-date cal-current"><strong>'+esc(calPackLabel(x.cur))+'</strong><small>全局共用</small></div>'+
    row(btn('导入节日包',()=>holidayGo({page:'import',raw:''})),btn('导出节日包',holidayExport))+
    holidayTemplates(x)+holidaySection(x,'公历')+holidaySection(x,'农历'));
  return '<div class="work cal-home holiday-page">'+title+pack+birth+'</div>';
}
function holidaySection(x,kind){
  const items=x.tpl[kind]||[];
  const rows=items.map((item,i)=>`<button type="button" class="holiday-item" data-act="studio" data-x="${reg(()=>holidayEdit(x,kind,i))}"><span>${esc(item.名)}</span><small>${esc(holidayDate(item))} ›</small></button>`).join('');
  return calFold('holiday'+kind,kind+'节日 <small>'+items.length+' 条</small>',
    btn('＋ 添加'+kind+'节日',()=>holidayEdit(x,kind),'cal-add')+rows);
}
let holidayView=null;
function holidayGo(next){
  if(next&&calDraft)return toast('请先保存或取消生日编辑','warn');
  refresh(()=>{holidayView=next},true);
}
function holidayDate(e){
  if(e.除夕)return '除夕';
  if(e.农历)return Array.isArray(e.农历)?gmCalMd(e.农历):'按年份';
  return gmCalMd(e.起)+(gmCalMd(e.止)&&gmCalMd(e.起)!==gmCalMd(e.止)?' 至 '+gmCalMd(e.止):'');
}
function holidayEdit(x,kind,i=-1){
  const original=x.tpl[kind]?.[i],e=original||{};
  const years=e.农历&&!Array.isArray(e.农历)?Object.entries(e.农历).map(([y,d])=>y+': '+gmCalMd(d)).join('\n'):'';
  holidayGo({page:'edit',cur:x.cur,kind,i,original:JSON.stringify(original),name:e.名||'',text:e.文||'',days:e.法定||0,
    before:e.前||0,after:e.后||0,start:gmCalMd(e.起||e.农历),end:gmCalMd(e.止),years,
    mode:e.除夕?'除夕':years?'按年份':'月日'});
}
function holidayPair(s,lunar=false){
  const m=/^(\d{1,2})\s*[-./月]\s*(\d{1,2})日?$/.exec(s.trim());
  if(!m)return null;
  const a=+m[1],b=+m[2];
  return a>=1&&a<=12&&b>=1&&b<=(lunar?30:[31,29,31,30,31,30,31,31,30,31,30,31][a-1])?[a,b]:null;
}
function holidaySave(d,remove=false){
  const lunar=d.kind==='农历',bad=msg=>toast(msg,'warn');
  const entry={名:d.name.trim(),文:d.text,法定:+d.days};
  if(!remove){
    if(!entry.名)return bad('请填写节日名称');
    if(![d.days,d.before,d.after].every(v=>Number.isInteger(+v)&&+v>=0&&+v<=30))return bad('天数请填 0 到 30 的整数');
    if(lunar){
      entry.前=+d.before;entry.后=+d.after;
      if(d.mode==='除夕')entry.除夕=true;
      else if(d.mode==='按年份'){
        entry.农历={};
        for(const line of d.years.trim().split(/[\n,，;；]+/)){
          const m=/^(\d{4})\s*[:：]\s*(.+)$/.exec(line.trim()),pair=m&&holidayPair(m[2]);
          if(!pair||entry.农历[m[1]])return bad('每年填一次，如 2026: 2-17');
          entry.农历[m[1]]=pair;
        }
      }else if(!(entry.农历=holidayPair(d.start,true)))return bad('请填写农历月日，如 8-15');
    }else{
      entry.起=holidayPair(d.start);
      entry.止=d.end.trim()?holidayPair(d.end):entry.起;
      if(!entry.起||!entry.止)return bad('请检查公历日期，如 10-1');
    }
  }
  calCommit(()=>{
    const x=gmCalCurTpl(),list=x.tpl[d.kind]??=[];
    if(x.cur!==d.cur||JSON.stringify(list[d.i])!==d.original)throw Error('模板已变化，请返回重新编辑');
    if(remove)list.splice(d.i,1);
    else if(d.i<0)list.push({...entry,id:'h_'+Date.now().toString(36)});
    else{
      const item=list[d.i];
      delete item.农历;delete item.除夕;
      Object.assign(item,entry);
    }
    return gmCalTplsWrite(x.tpls);
  },remove?'节日已删除':'节日已保存',()=>{holidayView=null});
}
function holidayEditor(d){
  const lunar=d.kind==='农历';
  const num=(label,k)=>bind(label,d,k,'number','min="0" max="30" step="1"');
  return box('',bind('节日名称',d,'name')+
    (lunar?choices(d.years?['月日','除夕','按年份']:['月日','除夕'],d.mode,v=>d.mode=v):'')+
    (!lunar?row(bind('开始月日',d,'start','text','placeholder="10-1"'),bind('结束月日',d,'end','text','placeholder="当天可留空"')):
      d.mode==='除夕'?note('自动取春节前一天。'):d.mode==='按年份'?bind('逐年填写公历日期，每行如 2026: 2-17',d,'years',4):bind('农历月日',d,'start','text','placeholder="8-15"'))+
    row(lunar?num('提前天数','before')+num('延后天数','after'):'',num('法定天数','days'))+
    bind('节日氛围',d,'text',5)+note('保存会更新所有使用该模板的聊天。')+
    row(d.i>=0?btn('删除节日',()=>ask('确定从当前模板删除这条节日？',()=>holidaySave(d,true))):'',grow(''),btn('取消',()=>holidayGo(null)),btn('保存',()=>holidaySave(d),'primary')));
}
function holidayImport(d){
  const preview=pack=>{
    const norm=gmCalPackNormalize(pack,'导入的模板');
    if(!Object.keys(norm.模板).length)return toast('没有找到有效节日，请检查文件内容','warn');
    holidayGo({page:'preview',norm,source:d,pack});
  };
  if(d.page==='import')return box('',btn('选择 JSON 文件',()=>loadFile(preview),'cal-add')+
    bind('或粘贴节日包 JSON',d,'raw',7)+btn('预览导入',()=>{
      try{preview(JSON.parse(d.raw.trim()))}catch{toast('JSON 格式有误，请检查后重试','warn')}
    },'primary'));
  if(d.page==='complete')return box('已导入 '+d.added.length+' 套模板',note('当前选择未变。点名称即可切换。')+
    d.added.map(name=>calPackChoice(name,gmCalendarCur())).join(''));
  return box('导入预览',Object.entries(d.norm.模板).map(([name,t])=>line(esc(name)+note(gmCalCountText(t)))).join('')+
    note('跳过 '+d.norm.跳过+' 项。同名自动加编号，不覆盖现有模板。')+
    row(btn('重新选择',()=>holidayGo(d.source)),btn('确认导入',()=>calCommit(async()=>{
      const r=await gmCalImportPack(d.pack,'导入的模板');
      if(!r.ok)throw Error(r.msg);
      holidayView={page:'complete',added:r.added};
    },'导入完成'),'primary')));
}
function holidayTemplates(x){
  const current=x.cur,builtin=gmCalIsBuiltin(current),label=calPackLabel(current);
  function update(op){
    calCommit(()=>{
      const y=gmCalCurTpl();
      if(y.cur!==current||JSON.stringify(y.tpl)!==JSON.stringify(x.tpl))throw Error('模板已变化，请返回重试');
      let next=current;
      if(op==='delete'){if(builtin)return false;delete y.tpls[current];next=CAL_TPL_DEF}
      else if(op==='reset')y.tpls[current]=gmCalOriginal(current);
      else{
        next=op.name.trim();
        if(!next||next in y.tpls)throw Error('请换一个未使用的模板名');
        y.tpls[next]=op.blank?{公历:[],农历:[]}:y.tpl;
      }
      return gmCalTplsWrite(y.tpls,next);
    },'模板已更新',()=>{holidayView=null});
  }
  const create=blank=>{
    const draft={blank,name:''};
    show(blank?'新建空白模板':'另存为新模板',()=>bind('模板名称',draft,'name')+note('保存后全局切换至新模板。'),
      ()=>row(btn('取消',closeModal),btn('保存',()=>update(draft),'primary')));
  };
  return calFold('holidayManage','管理模板',row(btn('另存为',()=>create(false)),btn('新建空白',()=>create(true)),
    builtin?btn('恢复内置',()=>ask('确认恢复「'+label+'」？你改过的节日会被覆盖。',()=>update('reset'))):
    btn('删除模板',()=>ask('确认删除「'+label+'」并切回现代中国？',()=>update('delete'))))+
    note('切换模板会影响所有聊天。')+Object.keys(x.tpls).map(n=>calPackChoice(n,current)).join('')+
    (GM_CAL_PACKS[current]?.说明?note(GM_CAL_PACKS[current].说明):''));
}
function holidayExport(){
  const d={mode:'当前模板'};
  show('导出节日包',()=>choices(['当前模板','全部模板'],d.mode,v=>d.mode=v)+note('导出的 JSON 也可以在其他设备导入。'),()=>{
    const all=d.mode==='全部模板',pack=gmCalBuildPack(all?'all':'cur');
    return row(btn('复制 JSON',()=>copy('节日包',JSON.stringify(pack,null,2))),btn('下载 JSON',()=>saveFile('GM节日模板-'+(all?'全部':gmCalendarCur().replace(/[\\/:*?"<>|]/g,'_')),pack),'primary'));
  });
}
function holidays(){
  const d=holidayView;
  const backTo=()=>holidayGo(d.page==='preview'?d.source:null);
  const title=d.page==='edit'?(d.i<0?'添加':'编辑')+d.kind+'节日':'导入节日包';
  return '<div class="work cal-home holiday-page">'+bar(row(btn('← 返回',backTo),head(title)))+
    (d.page==='edit'?holidayEditor(d):holidayImport(d))+'</div>';
}
