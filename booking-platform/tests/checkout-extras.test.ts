import test from "node:test";
import assert from "node:assert/strict";
import { checkoutCatalogue,customerCheckoutOptions,remapCheckoutChoices,selectCheckoutExtras,checkoutExtrasFulfilled } from "../src/lib/checkout-extras-contract";
import { customerTotal } from "../src/lib/pricing-calculation";
import { validateParty } from "../src/lib/guest-validation";
import { searchSchema,bookingBody,type Guests } from "../src/lib/providers/contracts";
const criteria={product:"FLIGHT" as const,from:"BOM",to:"DEL",date:"2027-01-01",adults:2,children:1,infants:1,cabin:"ECONOMY" as const};
const review={tripInfos:[{sI:[{id:"one",da:{code:"BOM"},aa:{code:"JAI"},ssrInfo:{BAGGAGE:[{code:"BAG",amount:1000}],MEAL:[{code:"FOOD",amount:250}]}},{id:"two",da:{code:"JAI"},aa:{code:"DEL"},ssrInfo:{BAGGAGE:[{code:"BAG"}],MEAL:[{code:"FREE",amount:0}]}}]}]};
const seats={tripSeatMap:{tripSeat:{one:{sInfo:[{code:"1A",seatNo:"1A",amount:500,isBooked:false},{code:"1B",amount:500,isBooked:true},{code:"EXIT",amount:1000,isBooked:false,isExitRow:true}]}}}};
test("a 786 rupee seat shows the same customer price increase as checkout, without charging fixed fees again",()=>{
 const source={tripInfos:[{sI:[{id:"one",da:{code:"HYD"},aa:{code:"BOM"},dt:"2026-12-15T05:05"}]}]};
 const seatMap={tripSeatMap:{one:{sInfo:[{code:"6A",seatNo:"6A",amount:786,isBooked:false}]}}};
 const baseline=400000,rule={markup_minor:10000,markup_basis_points:1500,service_fee_minor:2000};
 const catalogue=checkoutCatalogue(source,seatMap);
 const [segment]=customerCheckoutOptions(catalogue,baseline,rule);
 assert.equal(segment.label,"HYD → BOM · 15 Dec 2026 · 05:05");
 assert.equal(segment.options[0].amountMinor,90390);
 assert.equal(segment.options[0].amountMinor,customerTotal(baseline+catalogue[0].options[0].amountMinor,rule)-customerTotal(baseline,rule));
 assert.equal(customerCheckoutOptions(catalogue,baseline)[0].options[0].amountMinor,78600);
});
test("cabin display carries only explicit occupancy and extra-legroom metadata",()=>{
 const seatMap={tripSeatMap:{one:{sInfo:[
  {code:"6A",seatNo:"6A",amount:777,isBooked:false,isLegRoom:true},
  {code:"6B",seatNo:"6B",isBooked:true},
  {code:"6C",seatNo:"6C",amount:100},
  {code:"invalid occupied",isBooked:true},
 ]}}};
 const [segment]=checkoutCatalogue(review,seatMap);
 assert.deepEqual(segment.occupiedSeats,["6B"]);
 assert.deepEqual(segment.options.filter(option=>option.kind==="SEAT").map(option=>[option.seatNumber,option.extraLegroom]),[["6A",true]]);
});
test("refresh carries a still-offered paid seat only for an identical flight segment",()=>{
 const leg={id:"one",da:{code:"HYD"},aa:{code:"DEL"},dt:"2026-12-04T08:30",at:"2026-12-04T10:50",fD:{aI:{code:"6E"},fN:"889"}};
 const previous={tripInfos:[{sI:[leg]}]};
 const latest={tripInfos:[{sI:[{...leg,id:"renumbered"}]}]};
 const selections=[{segmentId:"one",travellerIndex:0,kind:"SEAT" as const,code:"10A"}];
 const seatMap={tripSeatMap:{renumbered:{sInfo:[{code:"new-code",seatNo:"10A",amount:630,isBooked:false}]}}};
 const summary=[{kind:"SEAT",travellerIndex:0,label:"Seat 10A"}];
 const mapped=remapCheckoutChoices(previous,latest,checkoutCatalogue(latest,seatMap),selections,summary);
 assert.deepEqual(mapped,[{...selections[0],segmentId:"renumbered",code:"new-code"}]);
 assert.equal(selectCheckoutExtras(latest,seatMap,criteria,mapped!).amountMinor,63000);
 assert.equal(remapCheckoutChoices(previous,latest,checkoutCatalogue(latest,{}),selections),null);
 const changed={tripInfos:[{sI:[{...leg,id:"renumbered",at:"2026-12-04T10:30"}]}]};
 assert.equal(remapCheckoutChoices(previous,changed,checkoutCatalogue(changed,seatMap),selections),null);
});
test("initial extras charge server options once and carry baggage across connections",()=>{const selected=selectCheckoutExtras(review,seats,criteria,[{segmentId:"one",travellerIndex:0,kind:"BAGGAGE",code:"BAG"},{segmentId:"one",travellerIndex:0,kind:"SEAT",code:"1A"},{segmentId:"two",travellerIndex:2,kind:"MEAL",code:"FREE"}]);assert.equal(selected.amountMinor,150000);assert.deepEqual(selected.travellers[0].ssrBaggageInfos,[{key:"one",code:"BAG"},{key:"two",code:"BAG"}]);assert.equal(checkoutCatalogue(review,seats)[0].options.some(o=>o.code==="1B"),false);});
test("initial extras reject forged codes, duplicate seats, infants and exit rows",()=>{for(const choices of [[{segmentId:"one",travellerIndex:0,kind:"MEAL" as const,code:"FAKE"}],[{segmentId:"one",travellerIndex:3,kind:"MEAL" as const,code:"FOOD"}],[{segmentId:"one",travellerIndex:0,kind:"SEAT" as const,code:"EXIT"}],[{segmentId:"one",travellerIndex:0,kind:"SEAT" as const,code:"1A"},{segmentId:"one",travellerIndex:1,kind:"SEAT" as const,code:"1A"}]])assert.throws(()=>selectCheckoutExtras(review,seats,criteria,choices));});
test("supplier success must include selected SSR codes per passenger and segment",()=>{const selected=selectCheckoutExtras(review,seats,criteria,[{segmentId:"one",travellerIndex:0,kind:"MEAL",code:"FOOD"}]);const guests={travellers:[{fN:"First",lN:"Guest",pt:"ADULT"},{fN:"Second",lN:"Guest",pt:"ADULT"},{fN:"Third",lN:"Guest",pt:"CHILD"},{fN:"Fourth",lN:"Guest",pt:"INFANT"}]};assert.equal(checkoutExtrasFulfilled({},guests,selected),false);assert.equal(checkoutExtrasFulfilled({travellerInfos:[{...guests.travellers[0],ssrMealInfos:[{key:"one",code:"FOOD"}]}]},guests,selected),true);});
test("mixed hotel occupancy preserves room order and sends lead adults first",()=>{
 const search=searchSchema.parse({product:"HOTEL",hotelIds:["100001"],checkIn:"2027-01-01",checkOut:"2027-01-03",adults:2,childrenAges:[5],nationality:"106",rooms:[{adults:2,children:1,childAge:[5]},{adults:1,children:2,childAge:[8,10]}]});
 const adult={ti:"Mr" as const,pt:"ADULT" as const,fN:"Adult",lN:"Guest",pan:"ABCDE1234F"},child={ti:"Master" as const,pt:"CHILD" as const,fN:"Child",lN:"Guest"};
 const guests:Guests={email:"test@example.test",phone:"9000000000",travellers:[
  {...child,roomIndex:1,dob:"2018-03-01"},{...child,roomIndex:0,dob:"2021-03-01"},
  {...adult,fN:"Lead",roomIndex:0},{...adult,roomIndex:0},
  {...adult,roomIndex:1},{...child,roomIndex:1,dob:"2016-03-01"},
 ]};
 assert.doesNotThrow(()=>validateParty(search,guests));
 const payload=bookingBody("HOTEL","test",10000,guests);
 assert.ok("roomTravellerInfo" in payload);
 assert.deepEqual(payload.roomTravellerInfo.map(r=>r.travellerInfo.map(t=>t.pt)),[["ADULT","ADULT","CHILD"],["ADULT","CHILD","CHILD"]]);
 assert.deepEqual(payload.roomTravellerInfo.map(r=>r.travellerInfo[0].fN),["Lead","Adult"]);
 assert.deepEqual(payload.roomTravellerInfo.map(r=>r.travellerInfo[0].pan),["ABCDE1234F","ABCDE1234F"]);
 assert.throws(()=>validateParty(search,{...guests,travellers:guests.travellers.map((g,i)=>i===1?{...g,dob:"2020-03-01"}:g)}));
});

test("a meal or baggage option the supplier lists twice is offered once",()=>{
 const review={tripInfos:[{sI:[{id:"s1",ssrInfo:{MEAL:[{code:"VGML",amount:300,desc:"Veg meal"},{code:"VGML",amount:300,desc:"Veg meal"}],BAGGAGE:[{code:"B5",amount:900,desc:"5 Kg"},{code:"B5",amount:900,desc:"5 Kg"}]}}]}]};
 const [segment]=checkoutCatalogue(review,{});
 assert.deepEqual(segment.options.map(option=>`${option.kind}:${option.code}`),["BAGGAGE:B5","MEAL:VGML"]);
});
