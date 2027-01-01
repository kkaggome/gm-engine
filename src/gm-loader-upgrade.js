// 随引擎携带经过构建核对的官方包。仅识别已核实的原版，不按名称猜测。
const GM_LOADER_OFFER=/*__LOADER_OFFER__*/null;
// 交付包来源按 v1 → v9：c068d0f、dca0bf1/259c4f0/3fca67e、9b02516、b48a942、f7025b9、99e07d5、c554960、aea61ab、fd7cc08。
const GM_LOADER_ORIGINALS={
  "1": [
    "8b01d18092037c34a6e0b64fa7e791a0b3c28f035b448f59be440a4adfc81c6a"
  ],
  "2": [
    "e4c1452d9b24c95209949f32d35fc61810cd3b438354a10ebb4c7e4357e53549",
    "82200e4939fd879233437009509319cc94c0090c80bf7b64c2ec2a895bceb051",
    "ba6e42c2500ecbca27d26fade9588fe1db887e923394a2148c6d45f1fd9dc219"
  ],
  "3": [
    "f7e92c78827386f47a53d4ced063627b352ed7e3a1b99f5c11ca05391c06a37d"
  ],
  "4": [
    "08b339b7287434afcb6ce62a140cfee2f5bb500ad1834968722b992cad99ee66"
  ],
  "5": [
    "d403ec031e0d1914af2abcfb9e63ee38c61f6649be74b17fd77b4b1b08d7d1c6"
  ],
  "6": [
    "5deb0ceef60db52358afe43f64c554d5be6f39525e78d59f3072e044ce5a1fa6"
  ],
  "7": [
    "83ede6fdfca99f79fba343895131408ee3e49f50f32717437a7a5368c55cdba5"
  ],
  "8": [
    "1c8938776288c4c69a58589262831d0facd974191667eb5f462a54a825d119ef"
  ],
  "9": [
    "07581783e0c6fc4188dd8d7ec5df4694fcdbb47afff7861e8a534a420d27771d"
  ]
};
const GM_LOADER_SCOPE={type:'global'};
let gmUpgradeBusy=false;
function gmLoaderOld(){
  const v=gmUiLoader()?.version;
  return Number.isInteger(v)&&v>0&&v<GM_LOADER_OFFER.version;
}
function gmLoaderRemind(){
  if(!gmLoaderOld())return false;
  try{return Date.now()>=Number(localStorage.getItem('gm_loader_later_'+GM_LOADER_OFFER.version)||0)}catch{return true}
}
function gmLoaderPackage(){
  const offer=GM_LOADER_OFFER;
  const pkg=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(offer.data),c=>c.charCodeAt(0))));
  if(pkg.id!==offer.id||pkg.type!=='script'||gmRxHash(pkg.content)!==offer.hash)throw Error('加载器文件校验失败，请重新获取官方包');
  return pkg;
}
function gmLoaderExact(trees,id){
  const matches=trees.flatMap(t=>t.type==='folder'?t.scripts:[t]).filter(t=>t.type==='script'&&t.id===id);
  if(matches.length!==1||!matches[0].enabled)throw Error('无法唯一定位已启用的全局加载器');
  return matches[0];
}
function gmLoaderInspect(){
  const api=window.parent.TavernHelper;
  if(typeof getScriptId!=='function'||typeof api?.getScriptTrees!=='function'||typeof api?.updateScriptTreesWith!=='function')
    throw Error('当前酒馆助手缺少脚本管理接口');
  const id=getScriptId(),version=gmUiLoader()?.version;
  if(!gmLoaderOld()||id!==GM_LOADER_OFFER.id)throw Error('当前脚本 ID 与官方加载器不符');
  for(const type of ['character','preset']){
    const others=api.getScriptTrees({type});
    if(others.flatMap(t=>t.type==='folder'?t.scripts:[t]).some(t=>t.id===id))throw Error('其他位置也有同 ID 的脚本');
  }
  const item=gmLoaderExact(api.getScriptTrees(GM_LOADER_SCOPE),id);
  if(!GM_LOADER_ORIGINALS[version]?.includes(gmRxHash(item.content.replace(/\r\n/g,'\n').trim())))
    throw Error('无法确认是未修改的官方加载器');
  return {api,id,version,content:item.content,info:item.info};
}
function gmLoaderRewrite(api,id,from,to){
  api.updateScriptTreesWith(trees=>{
    const item=gmLoaderExact(trees,id);
    if(item.content!==from.content||item.info!==from.info)throw Error('脚本已变化，已停止修改');
    item.content=to.content;item.info=to.info;
    return trees;
  },GM_LOADER_SCOPE);
}
function gmLoaderApply(){
  if(gmUpgradeBusy)throw Error('升级正在进行');
  const old=gmLoaderInspect(),pkg=gmLoaderPackage(),host=window.parent;
  const {api,id}=old,target=GM_LOADER_OFFER.version;
  const backup='gm_loader_backup_'+id+'_v'+old.version;
  const text=JSON.stringify({id,version:old.version,content:old.content,info:old.info});
  try{
    localStorage.setItem(backup,text);
    if(localStorage.getItem(backup)!==text)throw Error();
  }catch{throw Error('浏览器无法保存升级备份，请手动导入')}
  const frame=window.frameElement;
  if(!frame||!frame.isConnected)throw Error('无法确认加载器窗口');
  // 原脚本重载会销毁它创建的回调，因此由一个独立、短命的观察页负责恢复。
  const guard=host.document.createElement('iframe');
  guard.hidden=true;guard.setAttribute('aria-hidden','true');guard.style.display='none';
  guard.dataset.gmLoaderMonitor='1';
  host.document.body.appendChild(guard);
  gmUpgradeBusy=true;
  try{
    const doc=guard.contentDocument,script=doc.createElement('script');
    guard.contentWindow.job={id,old:{content:old.content,info:old.info},pkg,target,frame};
    script.textContent='('+gmLoaderMonitor.toString()+')()';
    doc.body.appendChild(script);
    if(!guard.contentWindow.ready)throw Error('浏览器不支持自动恢复，请手动导入');
    gmLoaderRewrite(api,id,old,pkg);
    const saved=gmLoaderExact(api.getScriptTrees(GM_LOADER_SCOPE),id);
    if(saved.content!==pkg.content||saved.info!==pkg.info)throw Error('写入未确认，请检查脚本列表');
  }catch(e){guard.remove();gmUpgradeBusy=false;throw e}
}
function gmLoaderMonitor(){
  // 在临时 iframe 中执行固定的观察逻辑，输入只作为数据传递，不执行脚本正文。
  const {id,old,pkg,target,frame}=window.job;
  const helper=window.frameElement,host=window.parent;
  const finish=(msg,kind)=>{
    clearInterval(timer);
    try{host.toastr[kind](msg,'GM 调度引擎')}catch{}
    helper.remove();
  };
  const start=Date.now(),timer=setInterval(()=>{
    try{
      if(frame.contentWindow?.GM_LOADER?.version===target){
        finish('加载器已升级到 v'+target+'。','success');return;
      }
      if(Date.now()-start<15000)return;
      host.TavernHelper.updateScriptTreesWith(trees=>{
        const hits=trees.flatMap(t=>t.type==='folder'?t.scripts:[t]).filter(t=>t.type==='script'&&t.id===id);
        const item=hits[0];
        if(hits.length!==1||!item.enabled||item.content!==pkg.content||item.info!==pkg.info)throw Error();
        item.content=old.content;item.info=old.info;
        return trees;
      },{type:'global'});
      finish('新版加载器未启动，已恢复原脚本。请稍后刷新核对。','warning');
    }catch{finish('无法确认启动结果，未继续覆盖脚本。请检查加载器版本。','warning')}
  },300);
  window.ready=true;
}
