(function(global){
  function ema(values, period){
    if(values.length<period)return null;
    const k=2/(period+1);let value=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
    for(let i=period;i<values.length;i++)value=values[i]*k+value*(1-k);
    return value;
  }
  function analyse(raw,hourlyRaw){
    if(!Array.isArray(raw)||raw.length<90)return {score:0,side:'WAIT',kind:'NO CONFIRMATION',confirmations:0,checks:[],reason:'Insufficient closed candles'};
    const bars=raw.slice(0,-1).map(x=>({o:+x[1],h:+x[2],l:+x[3],c:+x[4],v:+x[5]})).filter(x=>[x.o,x.h,x.l,x.c,x.v].every(Number.isFinite));
    if(bars.length<80)return {score:0,side:'WAIT',kind:'NO CONFIRMATION',confirmations:0,checks:[],reason:'Insufficient valid candles'};
    const i=bars.length-1,b=bars[i],prior=bars.slice(i-20,i),last5=bars.slice(i-5,i);
    const prevHigh=Math.max(...prior.map(x=>x.h)),prevLow=Math.min(...prior.map(x=>x.l));
    const swingHigh=Math.max(...last5.map(x=>x.h)),swingLow=Math.min(...last5.map(x=>x.l));
    const tr=[];for(let j=1;j<bars.length;j++)tr.push(Math.max(bars[j].h-bars[j].l,Math.abs(bars[j].h-bars[j-1].c),Math.abs(bars[j].l-bars[j-1].c)));
    const atr=tr.slice(-14).reduce((a,x)=>a+x,0)/Math.min(14,tr.slice(-14).length);
    const volAvg=bars.slice(i-20,i).reduce((a,x)=>a+x.v,0)/20;
    const bullSweep=b.l<prevLow&&b.c>prevLow,bearSweep=b.h>prevHigh&&b.c<prevHigh;
    const bullMss=b.c>swingHigh,bearMss=b.c<swingLow;
    const displacement=Math.abs(b.c-b.o)>=1.2*atr&&b.v>=1.15*volAvg;
    const bullDisplacement=displacement&&b.c>b.o,bearDisplacement=displacement&&b.c<b.o;
    let bullFvg=false,bearFvg=false;
    for(let j=Math.max(2,i-12);j<=i-1;j++){
      const left=bars[j-2],right=bars[j],middle=bars[j-1];
      if(left.h<right.l&&b.l<=right.l&&b.c>left.h)bullFvg=true;
      if(left.l>right.h&&b.h>=right.h&&b.c<left.l)bearFvg=true;
    }
    const hourly=Array.isArray(hourlyRaw)?hourlyRaw.slice(0,-1).map(x=>+x[4]).filter(Number.isFinite):[];
    const htfFast=ema(hourly,9),htfSlow=ema(hourly,21),htfBull=htfFast!==null&&htfSlow!==null&&htfFast>htfSlow,htfBear=htfFast!==null&&htfSlow!==null&&htfFast<htfSlow;
    const bullish=[bullSweep,bullMss,bullDisplacement,bullFvg,htfBull],bearish=[bearSweep,bearMss,bearDisplacement,bearFvg,htfBear];
    const weights=[20,25,20,15,20],bullScore=bullish.reduce((s,x,j)=>s+(x?weights[j]:0),0),bearScore=bearish.reduce((s,x,j)=>s+(x?weights[j]:0),0);
    const side=bullScore>bearScore?'BUY':bearScore>bullScore?'SELL':'WAIT',score=Math.max(bullScore,bearScore),checks=['Liquidity sweep','Market structure shift','Displacement + volume','FVG retest','1H trend confirmation'];
    const flags=side==='BUY'?bullish:side==='SELL'?bearish:[],confirmations=flags.filter(Boolean).length;
    let kind='NO CONFIRMATION';
    if((bullSweep&&bullMss)||(bearSweep&&bearMss))kind='REVERSAL LIKELY';
    else if((side==='BUY'&&htfBull&&bullDisplacement)||(side==='SELL'&&htfBear&&bearDisplacement))kind='TREND CONTINUATION LIKELY';
    if(side==='WAIT'||confirmations<3||score<60)kind='NO CONFIRMATION';
    return {score,side,kind,confirmations,checks:checks.map((name,j)=>({name,ok:!!flags[j]})),atr,prevHigh,prevLow};
  }
  global.JAMRUF_LIQUIDITY={analyse};
})(window);
