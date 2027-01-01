(function(global){
  function ema(values, period){
    if(values.length<period)return null;
    const k=2/(period+1);
    let value=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
    for(let i=period;i<values.length;i++)value=values[i]*k+value*(1-k);
    return value;
  }
  function validBars(raw){
    return Array.isArray(raw)?raw.map(x=>({
      o:Number(x&&x[1]),h:Number(x&&x[2]),l:Number(x&&x[3]),c:Number(x&&x[4]),v:Number(x&&x[5])
    })).filter(x=>[x.o,x.h,x.l,x.c,x.v].every(Number.isFinite)&&x.h>=x.l&&x.v>=0&&x.h>=Math.max(x.o,x.c)&&x.l<=Math.min(x.o,x.c)):[];
  }
  function lastConfirmedPivot(bars, side, end, lookback=30, radius=2){
    const first=Math.max(radius,end-lookback);
    for(let j=end-radius;j>=first+radius;j--){
      const value=side==="high"?bars[j].h:bars[j].l;
      let confirmed=true;
      for(let k=j-radius;k<=j+radius;k++){
        if(k===j)continue;
        if(side==="high"?(bars[k].h>value):(bars[k].l<value)){confirmed=false;break;}
      }
      if(confirmed)return value;
    }
    return null;
  }
  function fvgRetest(bars, side, end){
    const first=Math.max(2,end-30);
    for(let j=end-1;j>=first;j--){
      const left=bars[j-2],right=bars[j],test=bars[end];
      if(side==="bull"&&left.h<right.l){
        const lower=left.h,upper=right.l;
        const intersects=test.l<=upper&&test.h>=lower;
        if(intersects&&test.c>upper)return true;
      }
      if(side==="bear"&&left.l>right.h){
        const lower=right.h,upper=left.l;
        const intersects=test.h>=lower&&test.l<=upper;
        if(intersects&&test.c<lower)return true;
      }
    }
    return false;
  }
  function analyse(raw,hourlyRaw){
    if(!Array.isArray(raw)||raw.length<91)return {score:0,side:"WAIT",kind:"NO CONFIRMATION",confirmations:0,checks:[],reason:"Insufficient candles; 90 closed candles required"};
    const bars=validBars(raw.slice(0,-1));
    if(bars.length<90)return {score:0,side:"WAIT",kind:"NO CONFIRMATION",confirmations:0,checks:[],reason:"Insufficient valid closed candles"};
    const i=bars.length-1,b=bars[i],prior=bars.slice(Math.max(0,i-20),i);
    if(prior.length<20)return {score:0,side:"WAIT",kind:"NO CONFIRMATION",confirmations:0,checks:[],reason:"Insufficient lookback candles"};
    const prevHigh=Math.max(...prior.map(x=>x.h)),prevLow=Math.min(...prior.map(x=>x.l));
    const bullSweep=b.l<prevLow&&b.c>prevLow,bearSweep=b.h>prevHigh&&b.c<prevHigh;
    const pivotHigh=lastConfirmedPivot(bars,"high",i),pivotLow=lastConfirmedPivot(bars,"low",i);
    const previous=bars[i-1];
    const bullMss=pivotHigh!==null&&previous.c<=pivotHigh&&b.c>pivotHigh;
    const bearMss=pivotLow!==null&&previous.c>=pivotLow&&b.c<pivotLow;
    const tr=[];
    for(let j=1;j<bars.length;j++)tr.push(Math.max(bars[j].h-bars[j].l,Math.abs(bars[j].h-bars[j-1].c),Math.abs(bars[j].l-bars[j-1].c)));
    const tail=tr.slice(-14),atr=tail.reduce((a,x)=>a+x,0)/tail.length;
    const volWindow=prior.slice(-20),volAvg=volWindow.reduce((a,x)=>a+x.v,0)/volWindow.length;
    const displacement=Math.abs(b.c-b.o)>=1.2*atr&&b.v>=1.15*volAvg;
    const bullDisplacement=displacement&&b.c>b.o,bearDisplacement=displacement&&b.c<b.o;
    const bullFvg=fvgRetest(bars,"bull",i),bearFvg=fvgRetest(bars,"bear",i);
    const hourly=validBars(Array.isArray(hourlyRaw)?hourlyRaw.slice(0,-1):[]);
    const hourlyCloses=hourly.map(x=>x.c),htfFast=ema(hourlyCloses,9),htfSlow=ema(hourlyCloses,21);
    const htfBull=htfFast!==null&&htfSlow!==null&&htfFast>htfSlow,htfBear=htfFast!==null&&htfSlow!==null&&htfFast<htfSlow;
    const bullish=[bullSweep,bullMss,bullDisplacement,bullFvg,htfBull],bearish=[bearSweep,bearMss,bearDisplacement,bearFvg,htfBear];
    const weights=[20,25,20,15,20];
    const bullScore=bullish.reduce((s,x,j)=>s+(x?weights[j]:0),0),bearScore=bearish.reduce((s,x,j)=>s+(x?weights[j]:0),0);
    const side=bullScore>bearScore?"BUY":bearScore>bullScore?"SELL":"WAIT",score=Math.max(bullScore,bearScore);
    const names=["Liquidity sweep","Confirmed swing structure break","Displacement + volume","Fresh FVG retest","1H trend confirmation"];
    const flags=side==="BUY"?bullish:side==="SELL"?bearish:[];
    const confirmations=flags.filter(Boolean).length;
    let kind="NO CONFIRMATION";
    if((bullSweep&&bullMss)||(bearSweep&&bearMss))kind="REVERSAL LIKELY";
    else if((side==="BUY"&&htfBull&&bullDisplacement)||(side==="SELL"&&htfBear&&bearDisplacement))kind="TREND CONTINUATION LIKELY";
    if(side==="WAIT"||confirmations<3||score<60)kind="NO CONFIRMATION";
    return {score,side,kind,confirmations,checks:names.map((name,j)=>({name,ok:!!flags[j]})),atr,prevHigh,prevLow,pivotHigh,pivotLow};
  }
  global.JAMRUF_LIQUIDITY={analyse};
})(window);
