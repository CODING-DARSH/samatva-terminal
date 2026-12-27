import test from 'node:test';
import assert from 'node:assert/strict';
import {closedSession,scanIssue,listingIssue,sessionGroup,directionTotals} from './hosted-assets/closing-quality.js';
const date='2026-12-11', now=Date.parse('2026-12-14T09:59Z');
const row={symbol:'A',shortScore:27,shortBias:'BULLISH',swingScore:-38,swingBias:'BEARISH'};
const scan={date,expectedDate:date,rows:[row],qualifiedCount:1};
test('closing checks reject pre-close and impossible dates',()=>{
 assert.equal(closedSession('2026-12-14',now),false);
 assert.equal(closedSession('2026-12-14',now+60000),true);
 assert.equal(closedSession('2026-11-31',now),false);
});
test('reject incomplete, contradictory and regressed scans',()=>{
 assert.equal(scanIssue(scan,null,now),'');
 for(const invalid of [{rows:[]},{rows:[row,row],qualifiedCount:2},{qualifiedCount:2},{rows:[{...row,shortScore:101}]},{rows:[{...row,swingScore:20}]},{archive:true},{baselineMinimum:10,baselineSessions:5}])assert.ok(scanIssue({...scan,...invalid},null,now));
 assert.ok(scanIssue(scan,{...scan,rows:[row,{...row,symbol:'B'}]},now));
});
test('missing information is distinct from zero and mixed signals are not counted twice',()=>{
 const counts=directionTotals([row,{...row,symbol:'B',shortBias:'BEARISH',shortScore:-39}]);
 assert.deepEqual(counts,{shortBullish:1,shortBearish:1,swingBullish:0,swingBearish:2,dualBullish:0,dualBearish:1});
 assert.equal(directionTotals([{...row,shortScore:null}]).dualBearish,null);
});
test('exclude cached and out-of-session listings from combined view while retaining exchange access',()=>{
 const a={exchange:'NSE',date},b={exchange:'BSE',date:'2026-12-10'};
 const reports=new Map([['NSE',a],['BSE',b]]);
 assert.deepEqual(sessionGroup(reports).selected,[a]);
 assert.deepEqual(sessionGroup(reports,'BSE').selected,[b]);
 b.date=date;b.retained=true;
 assert.deepEqual(sessionGroup(reports).selected,[a]);
 assert.ok(listingIssue({...a,rows:[{symbol:'A'}],total:1},'NSE',null,now));
});