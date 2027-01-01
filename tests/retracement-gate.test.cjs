const test=require('node:test');
const assert=require('node:assert/strict');
const {evaluate}=require('../retracement-gate.js');
function memory(){let value=null;return {getItem:()=>value,setItem:(_k,v)=>{value=v;}};}
test('BUY waits until price is 30% below initial reference',()=>{const s=memory();assert.equal(evaluate('BTCUSDT','BUY',100,s).ready,false);assert.equal(evaluate('BTCUSDT','BUY',70,s).ready,true);});
test('SELL waits until price is 30% above initial reference',()=>{const s=memory();assert.equal(evaluate('ETHUSDT','SELL',100,s).ready,false);assert.equal(evaluate('ETHUSDT','SELL',130,s).ready,true);});
test('does not emit duplicate signal before retracement cycle resets',()=>{const s=memory();evaluate('BTCUSDT','BUY',100,s);assert.equal(evaluate('BTCUSDT','BUY',70,s).ready,true);assert.equal(evaluate('BTCUSDT','BUY',65,s).ready,false);});
test('resets cycle after price recovers beyond trigger',()=>{const s=memory();evaluate('BTCUSDT','BUY',100,s);evaluate('BTCUSDT','BUY',70,s);assert.equal(evaluate('BTCUSDT','BUY',71,s).ready,false);assert.equal(evaluate('BTCUSDT','BUY',71,s).reference,71);});
test('rejects invalid inputs',()=>{assert.equal(evaluate('BTCUSDT','BUY',0,memory()).ready,false);});
