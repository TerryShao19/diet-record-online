"use strict";

function validBackup(state) {
  const array = Array.isArray;
  const record = value => value && typeof value === "object" && !array(value);
  const nutrition = n => record(n) && NAMES.every(k => n[k] == null || (typeof n[k] === "number" && Number.isFinite(n[k]) && n[k] >= 0));
  const item = i => record(i) && typeof i.name === "string" && typeof i.unit === "string" && typeof i.qty === "number" && Number.isFinite(i.qty) && i.qty > 0 && nutrition(i.n);
  if (!record(state) || !record(state.settings) || !record(state.days) ||
      !["foods","venues","categories","entries","templates"].every(k => array(state[k]))) return false;
  const s=state.settings;
  if(!["macro","energy"].includes(s.mode)||!Object.hasOwn(GOALS,s.goal)||!record(s.ratios)||
     !Object.keys(GOALS).every(g=>record(s.ratios[g])&&["c","p","f"].every(k=>typeof s.ratios[g][k]==="number"&&Number.isFinite(s.ratios[g][k])))||
     !["weight","maintenance","bonus","bonusP","gain","loss","band"].every(k=>typeof s[k]==="number"&&Number.isFinite(s[k])))return false;
  return state.foods.every(f=>record(f)&&typeof f.name==="string"&&typeof f.id==="string"&&typeof f.unit==="string"&&nutrition(f.n)&&array(f.venues))&&
    state.venues.every(v=>record(v)&&typeof v.name==="string"&&typeof v.id==="string"&&array(v.hours))&&
    state.categories.every(c=>record(c)&&typeof c.id==="string"&&typeof c.name==="string")&&
    state.entries.every(e=>record(e)&&typeof e.day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(e.day)&&typeof e.time==="string"&&/^\d\d:\d\d$/.test(e.time)&&typeof e.id==="string"&&typeof e.name==="string"&&array(e.items)&&e.items.every(item))&&
    state.templates.every(t=>record(t)&&typeof t.id==="string"&&typeof t.name==="string"&&array(t.items)&&t.items.every(item));
}

const localDatabase=(()=>{
  const enabled=document.documentElement.dataset.localBackend==="sqlite";
  const offline=document.querySelector('meta[name="diet-record-mode"]')?.content==="offline";
  const outboxKey=KEY+"-local-outbox";
  const revisionKey=KEY+"-local-revision";
  let revision=null, pending=null, running=false, blocked=false, online=false, conflictPending=false;
  let onStatus=()=>{}, onConflict=()=>{}, retryTimer=null;
  let status=enabled?(offline?"正在连接本机数据库":"正在连接 Mac 数据库"):"当前浏览器保存";
  const message=(text,announce=false)=>{status=text;if(announce)onStatus(text);};
  function remember(){
    try {
      if(pending)localStorage.setItem(outboxKey,JSON.stringify({base:revision,state:pending}));
      else localStorage.removeItem(outboxKey);
    } catch {}
  }
  function storedRevision(){
    try{
      const value=Number(localStorage.getItem(revisionKey));
      return Number.isInteger(value)&&value>=0?value:null;
    }catch{return null;}
  }
  function rememberRevision(){
    try{
      if(Number.isInteger(revision))localStorage.setItem(revisionKey,String(revision));
      else localStorage.removeItem(revisionKey);
    }catch{}
  }
  async function fetchState(){
    const res=await fetch("/api/state",{cache:"no-store"});
    if(!res.ok)throw new Error("数据库暂不可用");
    const body=await res.json();
    if(!Number.isInteger(body.revision)||(body.state!==null&&!validBackup(body.state)))throw new Error("数据格式无法读取");
    return body;
  }
  async function reconnect(){
    if(!enabled||running||!pending||revision!==null||blocked)return;
    try{
      const remote=await fetchState();
      online=true;revision=remote.revision;rememberRevision();
      if(remote.state===null||offline){await flush();return;}
      blocked=true;
      message("数据库已恢复连接，但其中已有数据。请选择保留哪一份。",true);
      onConflict();
    }catch{online=false;scheduleRetry();}
  }
  function scheduleRetry(){
    clearTimeout(retryTimer);
    retryTimer=setTimeout(()=>{
      if(!enabled||!pending||blocked||running)return;
      if(revision===null)void reconnect();else void flush();
    },20000);
  }
  async function flush(){
    if(!enabled||running||revision===null||!pending||blocked)return;
    running=true;
    let retries=0;
    try{
      while(pending){
        const outgoing=pending;
        const res=await fetch("/api/state",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision,state:outgoing})});
        if(res.status===409){
          if(offline&&retries<3){
            retries+=1;
            const remote=await fetchState();
            revision=remote.revision;rememberRevision();online=true;
            if(remote.state){
              pending=mergeStates(remote.state,pending).state;
              remember();
            }
            continue;
          }
          if(offline){
            message("本机数据库正忙，修改会在稍后自动保存",true);
            scheduleRetry();
            return;
          }
          blocked=true;
          message("数据库有另一台设备的更新。这台设备的修改还没有写入。",true);
          onConflict();
          return;
        }
        if(!res.ok)throw new Error("写入失败");
        const result=await res.json();
        revision=result.revision;online=true;rememberRevision();
        if(pending===outgoing)pending=null;
        remember();
      }
      clearTimeout(retryTimer);
      message(offline?"已保存到本机":"已保存到 Mac 数据库");
    }catch{
      online=false;remember();message(offline?"本机数据库暂未连接，修改暂存在浏览器":"数据库暂未连接。本机浏览器已保留待写入的记录。",true);scheduleRetry();
    }finally{running=false;}
  }
  window.addEventListener("online",()=>{
    if(!enabled||!pending||blocked||running)return;
    if(revision===null)void reconnect();else void flush();
  });
  return {
    enabled,
    offline,
    status:()=>status,
    blocked:()=>blocked,
    conflict:()=>{const value=conflictPending;conflictPending=false;return value;},
    async open(announce,conflict){
      if(!enabled)return null;
      onStatus=announce;onConflict=conflict||(()=>{});
      let queued=null;
      try{const candidate=JSON.parse(localStorage.getItem(outboxKey));if(validBackup(candidate?.state))queued=candidate;}catch{}
      try{
        const remote=await fetchState();
        online=true;revision=remote.revision;rememberRevision();
        if(queued){
          pending=queued.state;
          if(!offline&&queued.base!==null&&queued.base!==revision){
            revision=queued.base;blocked=true;conflictPending=true;
            message("数据库有另一台设备的更新。本机暂存的记录还没有写入。",true);
          }else{message("正在补写记录");await flush();}
          return queued.state;
        }
        message(remote.state===null?(offline?"本机数据库已连接":"Mac 数据库已连接"):(offline?"已从本机数据库读取":"已从 Mac 数据库读取"));
        return remote.state;
      } catch {
        if(queued){revision=Number.isInteger(queued.base)?queued.base:storedRevision();pending=queued.state;scheduleRetry();}
        else revision=storedRevision();
        message(offline?"本机数据库暂未连接，修改暂存在浏览器": "数据库暂未连接，当前使用浏览器记录。",true);
        return queued?.state||null;
      }
    },
    store(state){
      if(!enabled)return;
      pending=clone(state);remember();
      if(revision!==null)void flush();else void reconnect();
    },
    async refresh(){
      if(!enabled||offline||running||pending||!online)return null;
      try{
        const remote=await fetchState();
        if(running||pending||remote.revision===revision)return null;
        revision=remote.revision;rememberRevision();
        message("已从 Mac 数据库读取");
        return remote.state;
      }catch{return null;}
    },
    async syncNow(){
      if(!enabled||offline)return {mode:"local"};
      if(blocked)return {conflict:true};
      if(running)return {busy:true};
      try{
        if(pending){
          if(revision===null)await reconnect();
          else await flush();
          if(blocked)return {conflict:true};
          if(pending)return {offline:true};
          return {pushed:true};
        }
        const remote=await fetchState();
        online=true;
        const changed=remote.revision!==revision;
        revision=remote.revision;rememberRevision();
        message("已与 Mac 数据库同步");
        return {state:changed?remote.state:null};
      }catch{
        online=false;
        message("连不上 Mac 数据库，本机记录会保留");
        return {offline:true};
      }
    },
    async resolve(kind){
      if(!enabled||!blocked||!pending)return null;
      if(kind==="remote"){
        try{
          const remote=await fetchState();
          if(!remote.state){message("数据库还没有数据，本机记录已保留",true);return null;}
          revision=remote.revision;rememberRevision();pending=null;blocked=false;conflictPending=false;online=true;remember();
          message("已采用数据库版本");
          return {state:remote.state};
        }catch{
          message("数据库暂未连接，请稍后重试",true);return null;
        }
      }
      try{
        const remote=await fetchState();
        revision=remote.revision;rememberRevision();
      }catch{
        message("数据库暂未连接，本机记录已保留",true);return null;
      }
      blocked=false;conflictPending=false;
      await flush();
      return pending?null:{saved:true};
    }
  };
})();
