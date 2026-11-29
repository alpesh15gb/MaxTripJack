import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bookingSearchPrefill,bookingSearchUrl,searchRooms,searchLegs} from '../src/lib/booking-search-state';
import {safeAccountReturn} from '../src/lib/account-return';
const today='2030-01-01';
const params=(url:string)=>Object.fromEntries(new URL(url,'https://test.invalid').searchParams);
const legs=[{from:'BOM',to:'DEL',date:'2030-02-01'},{from:'DEL',to:'GOI',date:'2030-02-04'},{from:'GOI',to:'BOM',date:'2030-02-06'}];
test('multicity criteria survive refresh and account return with cabin and party',()=>{
 const criteria={product:'FLIGHT',legs:JSON.stringify(legs),adults:'2',children:'1',infants:'1',cabin:'BUSINESS'};
 const url=bookingSearchUrl(criteria,today)!;
 assert.deepEqual(params(safeAccountReturn(url)),params(url));
 const restored=bookingSearchPrefill(Object.fromEntries(new URL(url,'https://test.invalid').searchParams),today);
 assert.deepEqual(searchLegs(restored.legs),legs);assert.equal(restored.from,'BOM');assert.equal(restored.cabin,'BUSINESS');assert.equal(restored.children,'1');assert.equal(restored.infants,'1');
});
test('rooms and ages survive without arbitrary nested identity fields',()=>{
 const rooms=[{adults:2,childAge:[0,17],name:'Secret'},{adults:1,childAge:[7]}];
 const url=bookingSearchUrl({product:'HOTEL',rooms:JSON.stringify(rooms),date:'2030-02-01',end:'2030-02-02',hotelIds:'10001,10002',email:'private@example.test',token:'secret'},today)!;
 assert.deepEqual(params(safeAccountReturn(url)),params(url));assert.ok(!url.includes('Secret'));assert.ok(!url.includes('private'));assert.ok(!url.includes('token'));
 assert.deepEqual(searchRooms(new URL(url,'https://test.invalid').searchParams.get('rooms')!),rooms.map(({adults,childAge})=>({adults,childAge})));
});
test('bad, expired, fractional and oversized inputs do not auto-search or silently change the trip',()=>{
 for(const bad of [{legs:'{'},{legs:JSON.stringify([...legs].reverse())},{rooms:JSON.stringify([{adults:1.5,childAge:[]}])},{rooms:JSON.stringify([{adults:1,childAge:[18]}])},{rooms:JSON.stringify(Array(5).fill({adults:1,childAge:[]}))},{date:'2020-01-01'},{date:'2030-02-30'},{adults:'2.5'},{children:'8',adults:'2'},{infants:'2',adults:'1'},{legs:'x'.repeat(1001)},{date:['2030-01-02','2030-01-03']}]){
  assert.deepEqual(bookingSearchPrefill({product:'FLIGHT',autoSearch:'1',...bad},today),{product:'FLIGHT',searchInvalid:'1'});
 }
});
test('URLs remain bounded and never truncate selected hotel inventory',()=>{
 const criteria={product:'HOTEL',hotelIds:Array.from({length:100},(_,i)=>String(100000000000000+i)).join(','),city:'A'.repeat(150),date:'2030-02-01',end:'2030-02-02',rooms:JSON.stringify(Array(4).fill({adults:4,childAge:[10,11,12]}))};
 assert.equal(bookingSearchUrl(criteria,today),null);
 const maxLegs=bookingSearchUrl({product:'FLIGHT',legs:JSON.stringify(Array(6).fill(legs[0])),adults:'9',infants:'9',cabin:'PREMIUM_ECONOMY'},today)!;
 assert.ok(maxLegs.length<2000);assert.deepEqual(params(safeAccountReturn(maxLegs+'&resumeSelection=1')),params(maxLegs+'&resumeSelection=1'));
});

test('selection history intent and opaque key are bounded and survive a safe return URL',()=>{
 const selectionKey='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const criteria={product:'FLIGHT',resumeSelection:'1',resumeReview:'0',selectionKey};
 assert.deepEqual(bookingSearchPrefill(criteria),criteria);
 const url=bookingSearchUrl(criteria);
 assert.ok(url?.includes('resumeReview=0'));
 assert.ok(url?.includes(`selectionKey=${selectionKey}`));
 for(const extra of [{selectionKey:'not-a-key'},{resumeReview:'yes'}])assert.equal(bookingSearchPrefill({...criteria,...extra}).searchInvalid,'1');
});

test('AI flight pointers stay on booking links, while authentication returns preserve only public criteria',()=>{
 const flightSearch='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const criteria={product:'FLIGHT',flightSearch,from:'BOM',to:'DEL',date:'2030-02-01'};
 const url=bookingSearchUrl(criteria,today)!;
 assert.deepEqual(params(url),criteria);
 // Guest searches are claimed only during authenticated review, through the
 // existing selected-fare handoff; a generic sign-in return cannot claim one.
 assert.deepEqual(params(safeAccountReturn(url)),{product:'FLIGHT',from:'BOM',to:'DEL',date:'2030-02-01'});
 for(const extra of [{flightSearch:'invalid'},{flightSearch:[flightSearch,flightSearch]},{product:'HOTEL'},{browseSearch:flightSearch},{stay:'10001'}]){
  assert.equal(bookingSearchPrefill({...criteria,...extra},today).searchInvalid,'1');
 }
});

test('AI result preferences are bounded display fields attached only to an owned flight search pointer',()=>{
 const criteria={product:'FLIGHT',flightSearch:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',flightStops:'0',flightSort:'departure',flightAirlineQuery:'IndiGo'};
 assert.deepEqual(bookingSearchPrefill(criteria,today),criteria);
 assert.deepEqual(params(bookingSearchUrl(criteria,today)!),criteria);
 for(const invalid of [{flightStops:'1'},{flightSort:'cheapest'},{flightAirlineQuery:'x'},{flightAirlineQuery:'A'.repeat(81)},{flightAirlineQuery:'6E\n'},{flightAirlineQuery:['IndiGo','Other']},{flightSearch:undefined},{product:'HOTEL'}]){
  assert.equal(bookingSearchPrefill({...criteria,...invalid},today).searchInvalid,'1');
 }
 assert.deepEqual(params(safeAccountReturn(bookingSearchUrl(criteria,today)!)),{product:'FLIGHT'});
});
test('a hotel URL may name the review or guests step, nothing else',()=>{
  const base={product:'HOTEL',city:'Goa',hotelIds:'10001',date:'2030-01-10',end:'2030-01-12',adults:'2',browseSearch:'11111111-1111-4111-8111-111111111111',stay:'10001'};
  for(const step of ['review','guests'])assert.equal(bookingSearchPrefill({...base,stayStep:step},today).stayStep,step);
  assert.equal(bookingSearchPrefill({...base,stayStep:'payment'},today).searchInvalid,'1');
});
