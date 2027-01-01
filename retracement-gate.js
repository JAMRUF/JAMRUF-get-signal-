(function(root){
  "use strict";
  const KEY="jamruf-retracement-v1";
  function evaluate(symbol,side,price,storage,consume=true){
    const p=Number(price);
    if(!symbol||!["BUY","SELL"].includes(side)||!Number.isFinite(p)||p<=0)
      return {ready:false,reason:"Invalid symbol, side, or price"};
    let store=storage;
    if(!store){try{store=root.localStorage;}catch(_){store=null;}}
    if(!store)return {ready:false,reason:"Persistent browser storage unavailable"};
    let all={};
    try{
      all=JSON.parse(store.getItem(KEY)||"{}");
      if(!all||typeof all!=="object"||Array.isArray(all))all={};
    }catch(_){return {ready:false,reason:"Could not read retracement state"};}
    const id=String(symbol)+":"+side;
    let state=all[id];
    if(!state||!Number.isFinite(Number(state.reference))||Number(state.reference)<=0){
      state={reference:p,triggered:false};
      all[id]=state;
      try{store.setItem(KEY,JSON.stringify(all));}catch(_){return {ready:false,reason:"Could not save retracement reference"};}
      return {ready:false,reference:p,trigger:p*(side==="BUY"?0.7:1.3),reason:"Waiting for 30% retracement from initial reference"};
    }
    const reference=Number(state.reference),trigger=reference*(side==="BUY"?0.7:1.3);
    const reached=side==="BUY"?p<=trigger:p>=trigger;
    if(state.triggered){
      const recovered=side==="BUY"?p>trigger:p<trigger;
      if(recovered){
        state={reference:p,triggered:false};all[id]=state;
        try{store.setItem(KEY,JSON.stringify(all));}catch(_){return {ready:false,reason:"Could not reset retracement state"};}
        return {ready:false,reference:p,trigger:p*(side==="BUY"?0.7:1.3),reason:"Retracement cycle reset; waiting for a new 30% move"};
      }
      return {ready:false,reference,trigger,reason:"This retracement signal has already triggered; waiting for reset"};
    }
    if(reached){
      if(consume){
        state.triggered=true;all[id]=state;
        try{store.setItem(KEY,JSON.stringify(all));}catch(_){return {ready:false,reason:"Could not save triggered signal state"};}
      }
      return {ready:true,reference,trigger,price:p,movePercent:30,reason:"30% retracement threshold reached"};
    }
    return {ready:false,reference,trigger,reason:"30% retracement not reached"};
  }
  const api={evaluate};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.JAMRUF_RETRACEMENT=api;
})(typeof window!=="undefined"?window:globalThis);
