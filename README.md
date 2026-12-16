
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>JAMRUF Crypto Signals</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#080d18;color:#eaf0ff;font-family:Arial,sans-serif;padding:16px}
header{text-align:center;padding:20px 0}
header h1{color:#00e5a0;margin:0;font-size:27px}
header p{color:#8c9ab5}
.container{max-width:850px;margin:auto}
.card{background:#111b2d;border:1px solid #25344d;border-radius:14px;padding:17px;margin:13px 0}
select,button{background:#1b2940;color:white;border:1px solid #354966;padding:12px;border-radius:8px;margin:5px}
button{background:#00b889;color:#061b17;font-weight:bold}
.stats{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.stat{background:#17243a;padding:15px;border-radius:10px}
.stat small{color:#91a3bf}
.stat h3{margin:8px 0 0;overflow-wrap:anywhere}
.signal{text-align:center;padding:23px}
.signal h2{font-size:35px;margin:8px}
.buy{color:#00e5a0}
.sell{color:#ff5368}
.wait{color:#ffc857}
.muted{color:#91a3bf}
footer{text-align:center;color:#72809a;padding:25px;font-size:12px}
</style>
</head>
<body>
<div class="container">
<header>
<h1>⚡ JAMRUF</h1>
<p>24/7 LIVE CRYPTO TRADING SIGNAL PLATFORM</p>
</header>

<div class="card">
<h3>Market Settings</h3>
<select id="pair">
<option value="BTCUSDT">BTC / USDT</option>
<option value="ETHUSDT">ETH / USDT</option>
<option value="BNBUSDT">BNB / USDT</option>
<option value="SOLUSDT">SOL / USDT</option>
<option value="XRPUSDT">XRP / USDT</option>
<option value="DOGEUSDT">DOGE / USDT</option>
</select>
<select id="tf">
<option value="1m">1 Minute</option>
<option value="5m" selected>5 Minutes</option>
<option value="15m">15 Minutes</option>
</select>
<button onclick="update()">SCAN MARKET</button>
</div>

<div class="card">
<small class="muted">LIVE MARKET PRICE</small>
<h1 id="price">Loading...</h1>
<p id="change" class="muted">Binance Market</p>
</div>

<div class="card signal">
<p class="muted">JAMRUF AI SIGNAL ENGINE</p>
<h2 id="signal" class="wait">WAIT</h2>
<p id="reason">Analyzing market...</p>
</div>

<div class="stats">
<div class="stat"><small>ENTRY PRICE</small><h3 id="entry">--</h3></div>
<div class="stat"><small>STOP LOSS</small><h3 id="sl">--</h3></div>
<div class="stat"><small>TAKE PROFIT</small><h3 id="tp">--</h3></div>
<div class="stat"><small>RSI (14)</small><h3 id="rsi">--</h3></div>
<div class="stat"><small>EMA 7</small><h3 id="ema7">--</h3></div>
<div class="stat"><small>EMA 25</small><h3 id="ema25">--</h3></div>
<div class="stat"><small>EMA 99</small><h3 id="ema99">--</h3></div>
<div class="stat"><small>ATR (14)</small><h3 id="atr">--</h3></div>
<div class="stat"><small>MACD</small><h3 id="macd">--</h3></div>
<div class="stat"><small>LAST UPDATE</small><h3 id="time">--</h3></div>
</div>

<div class="card">
<h3>Signal Information</h3>
<p id="details" class="muted">Waiting for market data...</p>
</div>

<footer>
JAMRUF — THANIYAMAIYIN NANBAN<br>
Crypto market analysis platform<br>
Signals are analytical indicators, not guaranteed predictions.
</footer>
</div>

<script>
const $ = id => document.getElementById(id);

function ema(values, period){
 let k=2/(period+1), result=values[0];
 for(let i=1;i<values.length;i++)
 result=values[i]*k+result*(1-k);
 return result;
}

function rsi(values, period=14){
 let gains=0,losses=0;
 for(let i=values.length-period;i<values.length;i++){
 let d=values[i]-values[i-1];
 if(d>0) gains+=d;
 else losses-=d;
 }
 if(losses===0) return 100;
 let rs=(gains/period)/(losses/period);
 return 100-(100/(1+rs));
}

function atr(data, period=14){
 let tr=[];
 for(let i=1;i<data.length;i++){
 let h=data[i].h,l=data[i].l,prev=data[i-1].c;
 tr.push(Math.max(h-l,Math.abs(h-prev),Math.abs(l-prev)));
 }
 return tr.slice(-period).reduce((a,b)=>a+b,0)/period;
}

async function update(){
 const pair=$('pair').value;
 const tf=$('tf').value;
 $('signal').textContent='SCANNING...';
 $('signal').className='wait';

 try{
 const base='https://api.binance.com/api/v3/';
 const [ticker,klines]=await Promise.all([
 fetch(base+'ticker/24hr?symbol='+pair).then(r=>{
 if(!r.ok) throw Error('Ticker unavailable');
 return r.json();
 }),
 fetch(base+'klines?symbol='+pair+'&interval='+tf+'&limit=200').then(r=>{
 if(!r.ok) throw Error('Candle data unavailable');
 return r.json();
 })
 ]);

 const data=klines.slice(0,-1).map(k=>({
 h:+k[2],l:+k[3],c:+k[4]
 }));
 const closes=data.map(x=>x.c);
 const price=+ticker.lastPrice;
 const e7=ema(closes,7);
 const e25=ema(closes,25);
 const e99=ema(closes,99);
 const rv=rsi(closes);
 const av=atr(data);

 const macd=ema(closes,12)-ema(closes,26);
 const macdSignal=ema(
 closes.map((_,i)=>ema(closes.slice(0,i+1),12)-
 ema(closes.slice(0,i+1),26)),9);

 const buy=e7>e25 && e25>e99 && rv>50 && macd>macdSignal;
 const sell=e7<e25 && e25<e99 && rv<50 && macd<macdSignal;

 let direction='WAIT';
 if(buy) direction='BUY';
 if(sell) direction='SELL';

 $('price').textContent=price.toLocaleString('en-US',{maximumFractionDigits:8});
 $('change').textContent='24h Change: '+(+ticker.priceChangePercent).toFixed(2)+'%';

 $('signal').textContent=direction;
 $('signal').className=direction.toLowerCase();
 $('reason').textContent=buy?'Bullish trend confirmation':
 sell?'Bearish trend confirmation':'No clear confirmation';

 $('entry').textContent=price;
 $('sl').textContent=direction==='BUY'?(price-av*1.5).toFixed(8):
 direction==='SELL'?(price+av*1.5).toFixed(8):'--';
 $('tp').textContent=direction==='BUY'?(price+av*3).toFixed(8):
 direction==='SELL'?(price-av*3).toFixed(8):'--';

 $('rsi').textContent=rv.toFixed(2);
 $('ema7').textContent=e7.toFixed(4);
 $('ema25').textContent=e25.toFixed(4);
 $('ema99').textContent=e99.toFixed(4);
 $('atr').textContent=av.toFixed(6);
 $('macd').textContent=macd.toFixed(6);
 $('time').textContent=new Date().toLocaleTimeString();

 $('details').textContent=
 pair+' | '+tf+' | EMA trend: '+(e7>e25?'Bullish':'Bearish')+
 ' | RSI: '+rv.toFixed(2)+' | Risk/Reward: 1:2';

 }catch(error){
 $('signal').textContent='ERROR';
 $('signal').className='sell';
 $('reason').textContent=error.message;
 }
}

update();
setInterval(update,30000);
</script>
</body>
</html>
