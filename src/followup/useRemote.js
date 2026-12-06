import { useCallback, useEffect, useRef, useState } from 'react';
import { friendlyError } from './model.js';
// Account/route changes invalidate pending requests; stale responses cannot overwrite a new account.
export function useRemote(key, loader, interval = 30000, clearOnError = false) {
  const fn=useRef(loader); fn.current=loader;
  const reload=useRef(async()=>{});
  const [state,setState]=useState({key,data:null,loading:true,error:''});
  useEffect(()=>{
    let alive=true,busy=false,queued=false;
    setState({key,data:null,loading:true,error:''});
    const run=async()=>{
      if (!alive || document.visibilityState==='hidden') return;
      if (busy) { queued=true; return; }
      busy=true;
      try { const data=await fn.current(); if(alive)setState({key,data,loading:false,error:''}); }
      catch(e){if(alive)setState(s=>({...s,key,data:(typeof clearOnError==='function'?clearOnError(e):clearOnError)?null:s.data,loading:false,error:friendlyError(e)}));}
      finally {busy=false;if(alive&&queued){queued=false;void run();}}
    };
    reload.current=run;void run();
    const on=()=>void run();
    ['focus','online','pageshow','tibyan:data-refresh'].forEach(e=>window.addEventListener(e,on));
    document.addEventListener('visibilitychange',on);
    const timer=setInterval(on,interval);
    return()=>{alive=false;clearInterval(timer);['focus','online','pageshow','tibyan:data-refresh'].forEach(e=>window.removeEventListener(e,on));document.removeEventListener('visibilitychange',on);};
  },[key,interval,clearOnError]);
  const refresh=useCallback(()=>reload.current(),[]);
  return {...(state.key===key?state:{data:null,loading:true,error:''}),refresh};
}
