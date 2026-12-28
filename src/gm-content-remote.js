// 清单与内容文件分开。固定仓库、固定路径，镜像只提供 JSON，不接受远端脚本或跳转地址。
const GM_CONTENT_HOSTS = [
  'https://raw.githubusercontent.com/kkaggome/gm-engine/main/content/',
  'https://cdn.jsdelivr.net/gh/kkaggome/gm-engine@main/content/'
];
async function gmContentFetch(host,path) {
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),10000);
  try {
    const response=await fetch(host+path,{signal:ctl.signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('HTTP '+response.status);
    return await response.text();
  } finally {clearTimeout(timer);}
}
async function gmContentIndexes(){
  const list=await Promise.all(GM_CONTENT_HOSTS.map(async host=>{
    try {
      const doc=JSON.parse(await gmContentFetch(host,'index.json?t='+Date.now()));
      if(doc?.schema===1&&doc.latest)return {host,doc};
    } catch(_) {}
    return null;
  }));
  const valid=list.filter(Boolean);
  if(!valid.length)throw Error('无法读取官方内容清单，继续使用本地内容');
  return valid;
}
function gmContentSelect(indexes,kind,channel) {
  const candidates=[];
  for(const {doc,host} of indexes){
    const row=doc.latest[kind]?.[channel];
    if(!row)continue;
    if(!gmContentVersion(row.version)||!gmContentVersion(row.minEngine)||!/^[a-f0-9]{64}$/.test(row.sha256))
      throw Error('内容清单格式不符');
    candidates.push({...row,host});
  }
  candidates.sort((a,b)=>gmContentCompare(b.version,a.version));
  const best=candidates[0];
  if(best&&candidates.some(x=>x.version===best.version&&x.sha256!==best.sha256))
    throw Error('同版本校验值不一致，稍后再试');
  return best;
}
async function gmContentDownload(row,kind,channel){
  if(gmContentCompare(row.minEngine,GM_ENGINE_VERSION)>0)throw Error('请先升级引擎至 '+row.minEngine);
  let failure;
  for(const host of new Set([row.host,...GM_CONTENT_HOSTS])){
    try{
      const raw=await gmContentFetch(host,kind+'/'+row.version+'.json');
      if(gmRxHash(raw)!==row.sha256)throw Error('内容文件校验失败');
      const pkg=JSON.parse(raw);
      if(pkg.schema!==1||pkg.kind!==kind||pkg.version!==row.version||pkg.minEngine!==row.minEngine||typeof pkg.notes!=='string')
        throw Error('包类型或版本不符');
      gmContentValidate(kind,pkg.data,kind==='prompts'?GM_PROMPTS_FACTORY:null,gmRxHash);
      return {version:pkg.version,notes:pkg.notes,channel,sha256:row.sha256,data:pkg.data};
    }catch(e){failure ||= e;}
  }
  throw failure;
}
let gmContentBusy=null;
async function gmContentRun(){
  const channel=gmUiLoaderChannel(), labels={events:'事件库',prompts:'提示词'};
  const kinds=Object.keys(labels).filter(k=>gmUpMode(gmGlobRead(),k)!=='local');
  if(!kinds.length)return '完全自主已暂停内容检查';
  const indexes=await gmContentIndexes();
  const results=[];
  for(const kind of kinds){
    const label=labels[kind];
    try{
      const row=gmContentSelect(indexes,kind,channel);
      if(!row){results.push(label+'暂无独立发布');continue;}
      if(kind==='events'&&!gmGlobRead().gm_event_db && typeof gmEventDbEnsure==='function')await gmEventDbEnsure();
      const g=gmGlobRead(), state=g[GM_UP_KEY]?.[kind]||{};
      if(kind==='events'&&!g.gm_event_db)throw Error('事件库尚未初始化');
      const official=gmUpOfficial(kind,g),current=official.version;
      const cmp=gmContentCompare(row.version,current);
      if(!cmp&&official.source==='remote'&&state.remote&&state.remote.sha256!==row.sha256)throw Error('同版本内容变化，已拒绝覆盖');
      if(cmp<=0){results.push(label+(cmp<0?'保留较新版本 ':'已是最新 ')+current);continue;}
      const pkg=await gmContentDownload(row,kind,channel);
      await gmUpWrite(kind,state.mode||'smart',null,null,false,pkg);
      const after=gmGlobRead()[GM_UP_KEY][kind];
      const msg=label+' '+row.version+(after.pending?' · 待审阅 '+after.pending+' 项':' · 已检查');
      results.push(msg);
      if(typeof toastr!=='undefined')toastr.info(msg+'，可在设置 → 内容更新查看');
    }catch(e){results.push(label+'：'+e.message);}
  }
  return results.join(' / ');
}
function gmContentCheck(manual=true){
  if(!gmContentBusy)gmContentBusy=gmContentRun().catch(e=>e.message).finally(()=>{gmContentBusy=null;});
  if(!manual)return gmContentBusy;
  const doc=gmUiEnsurePanel().doc;
  const show=msg=>{const el=doc.getElementById('gm-content-result');if(el)el.textContent=msg;};
  show('正在检查独立内容包…');
  return gmContentBusy.then(msg=>{
    if(doc.getElementById('gm-content-result')){gmUiRenderSettingsPage();show(msg);}
    return msg;
  });
}
function gmContentSchedule(){
  // 只在加载器环境自动检查，离线导入版保留手动入口。网络不阻塞抽签或启动。
  if(typeof gmUiLoader!=='function'||!gmUiLoader())return;
  setTimeout(()=>gmContentCheck(false),4000);
}
if(typeof gmEvExpose==='function')gmEvExpose('gmContentCheck',gmContentCheck);
