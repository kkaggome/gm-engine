// 本页签最近的诊断。只保存索引和枚举，绝不序列化聊天对象、异常、快照或事件正文。
const gmTurnDiag = (() => {
  const key='gm_dice_diag_v1', limit=60;
  const kinds=['骰台来源','骰台阶段','启动','切换聊天','抽签','重新生成','新候选','续写','提交','停止','收件','完结收件','忽略回调','首次写入','即时','延迟','末次','补写','翻页','定稿','删楼','删候选','骰台','复查异常','取消复查','分支检查','复查前','定稿未补齐','来源核验','本页写入','候选写入'];
  const values=['助手','本页变量','生成凭据','无可信签文','助手不可用','楼号不可用','助手读取失败','签文渲染失败','暗线渲染失败','本页读取失败','本页缺失','助手不同','—','有事件','无事件段','注入失败','未确认','成功','未读到','记录不同','读取失败','已取消','已恢复','已记录','待同步','已注入待同步','未能保存','归属不符','未就绪','已终止','已处理','未绑定','助手与本页不一致','已保留','其他楼副本','其他页副本','页码不同','缺少批次','批次不同','开始时间不同','结束时间不同·已认可','生成证据不足','已有记录待核对','已替换副本','本页已记录'];
  const number=x=>Number.isSafeInteger(x)&&x>=0?x:null;
  const safe=row=>Array.isArray(row)&&(row.length===5 || (row.length===6 && typeof row[5]==='string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(row[5])))&&kinds.includes(row[0])&&values.includes(row[1])&&row.slice(2,5).every(x=>x===null||number(x)!==null);
  let rows=[], timer=null;
  try {
    const saved=JSON.parse(sessionStorage.getItem(key)||'[]');
    if(Array.isArray(saved)) rows=saved.slice(-limit).filter(safe);
  } catch {}
  function flush(){
    timer=null;
    try{
      if(window.parent?.__gmActiveRun && window.parent.__gmActiveRun!==GM_RUN)return;
      if(rows.length)sessionStorage.setItem(key,JSON.stringify(rows));
      else sessionStorage.removeItem(key);
    }catch{}
  }
  function log(kind,result='—',id,page,seq){
    try{
      const row=[kind,result,number(id),number(page),number(seq)];
      row.push(GM_ENGINE_VERSION);
      if(!safe(row))return;
      if(kind==='切换聊天')last=null;
      rows.push(row);
      if(rows.length>limit)rows.shift();
      if(timer===null)timer=setTimeout(flush,0);
    }catch{}
  }
  function clear(){
    rows=[];last=null;
    if(timer!==null)clearTimeout(timer);
    timer=null;
    try{sessionStorage.removeItem(key)}catch{}
  }
  function report(){
    const header='GM '+GM_ENGINE_VERSION+' 导出 · 骰台诊断 · 楼和页从 0 起 · 批次按启动重新编号';
    return [header,...rows.filter(safe).map(([k,v,id,p,n,ver],i)=>
      [i===0 && k!=='启动'?(ver||'旧版未标注'):'',n===null?'':'批'+n,id===null?'':'楼'+id,p===null?'':'页'+p,k,k==='启动'?(ver||'旧版未标注'):'',v==='—'?'':v].filter(Boolean).join(' '))].join('\n');
  }
  // 状态仅在原消息、页和生成时间均相符时有效。历史日志不参与判定。
  const failures=new WeakMap(), seen=new WeakMap();
  const results={ok:'成功',missing:'未读到',different:'记录不同',unknown:'读取失败',cancelled:'已取消'};
  function check(job,phase,state){
    try{
      log(phase,results[state]||'未确认',job.id,job.page,job.generation?.seq);
      if(state==='ok') failures.delete(job.msg);
      else if(state==='missing' && (phase==='延迟'||phase==='末次')) {
        failures.set(job.msg,{page:job.page,start:gmTurnTime(job.started),end:gmTurnTime(job.msg.gen_finished),count:job.msg.swipes?.length});
      }
    }catch{}
  }
  function status(id,view){
    try{
      if(number(id)===null || (window.parent?.__gmActiveRun && window.parent.__gmActiveRun!==GM_RUN))return 'unknown';
      const chat=gmAiCtx()?.chat, m=chat?.[id];
      if(!m||m.is_user||m.is_system)return 'unknown';
      const page=gmPageOf(m), r=gmPendingFloor;
      const bound=r && r.id===id && gmReceiptBound(r);
      const expected=bound && r.pages.get(page);
      const same=expected && gmSameDates(r,m) && (!m.swipe_info?.[page] || gmSameDates(r,m.swipe_info[page]));
      const f=failures.get(m);
      const failed=f && f.page===page && f.count===m.swipes?.length && gmSameDates(f,m);
      let code='unknown', result='待同步';
      if(view==='error')result='读取失败';
      else if(view==='missing'){
        if(m.variables?.[page]?.gm_turn!=null){result='助手与本页不一致'}
        else if(failed){code='failed';result='未能保存'}
        else if(same && expected.手册事件===true && !expected.注入失败 && m.mes?.trim() && m.mes!=='...'){
          code='sent';result='已注入待同步';
        }
      } else if(view==='saved'){
        const t=m.variables?.[page]?.gm_turn;
        const verdict=gmTurnVerdict(t,m,id,page);
        if(!t){code='mismatch';result='助手与本页不一致'}
        else if(!verdict.ok){code='mismatch';result=verdict.why}
        else{code='saved';result=verdict.why||'已记录';if(f?.page===page)failures.delete(m)}
      }else return code;
      // 骰台每秒轮询。只记录末楼的变化，打开历史楼不刷掉当前生成的轨迹。
      const mark=page+'/'+result;
      if(id===chat.length-1 && seen.get(m)!==mark){
        seen.set(m,mark);
        log('骰台',result,id,page);
      }
      return code;
    }catch{return 'unknown'}
  }
  // 展示只读：绝不把助手传来的对象当作当前页原件，也不用历史日志恢复签文。
  let last=null;
  const summary=()=>last?.text || '暂无读数';
  function view(id,helper,stage){
    const faults=['助手不可用','楼号不可用','助手读取失败','签文渲染失败','暗线渲染失败'];
    const fault=faults.includes(stage)?stage:'';
    let m,page,tail=false;
    function finish(turn,source,reason=''){
      if(tail || number(id)===null){
        const text=[fault,reason===fault?'':reason,source].filter(Boolean).join(' · ');
        if(last?.id!==id || last?.page!==page || last?.text!==text){
          if(fault)log('骰台阶段',fault,id,page);
          if(reason && reason!==fault)log('骰台',reason,id,page);
          log('骰台来源',source,id,page);
          last={id,page,text};
        }
      }
      return {turn,page};
    }
    const empty=why=>finish(null,'无可信签文',why);
    try{
      if(window.parent?.__gmActiveRun && window.parent.__gmActiveRun!==GM_RUN)return {turn:null};
      if(number(id)===null)return empty('楼号不可用');
      const chat=gmAiCtx()?.chat;
      m=chat?.[id];tail=id===chat?.length-1;
      if(!m || m.is_user || m.is_system)return empty('未绑定');
      page=gmPageOf(m);
      if(number(page)===null || (m.swipes?.length && page>=m.swipes.length))return empty('页码不同');
      const r=gmPendingFloor;
      const expected=r && r.id===id && gmReceiptBound(r) && r.pages.get(page);
      const display=t=>gmClone({事件:t.事件,推送占用:t.推送占用,暗线:t.暗线});
      const usable=t=>t && typeof t==='object' && !Array.isArray(t) && ('事件' in t || '推送占用' in t || '手册事件' in t);
      let raw,why='本页缺失';
      try{raw=m.variables?.[page]?.gm_turn}catch{why='本页读取失败'}
      if(usable(raw)){
        const verdict=gmTurnVerdict(raw,m,id,page);
        const copy=!raw.归属 && gmInheritedSource(id,m,page,raw);
        if(verdict.ok && !copy && (!expected || raw.归属?.批次===r.token)){
          let match=false;
          try{match=raw===helper || (!!helper && JSON.stringify(raw)===JSON.stringify(helper))}catch{}
          return finish(display(raw),match?'助手':'本页变量',verdict.why || (!match && !fault?'助手不同':''));
        }
        why=copy||verdict.why||'批次不同';
        if(!expected || (!copy && !gmInheritedSource(id,m,page,raw)))return empty(why);
      }
      if(usable(expected) && expected.归属?.批次===r.token && expected.归属.页===page &&
         gmSameDates(r,m) && (!m.swipe_info?.[page] || gmSameDates(r,m.swipe_info[page])) &&
         m.mes?.trim() && m.mes!=='...' && (!m.swipes?.length || m.swipes[page]===m.mes))
        return finish(display(expected),'生成凭据',why);
      return empty(why);
    }catch{return empty('本页读取失败')}
  }
  log('启动');
  try{window.addEventListener('pagehide',flush,{once:true})}catch{}
  return {log,check,status,report,clear,view,summary};
})();
