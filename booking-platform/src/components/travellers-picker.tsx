'use client';
import {useCallback,useId,useRef,useState} from 'react';
import SearchPickerDialog from './search-picker-dialog';
import {StitchSymbol} from './stitch-symbol';
import type {DraftHotelRoom} from '@/lib/hotel-occupancy';

export const cabinChoices=[['ECONOMY','Economy'],['PREMIUM_ECONOMY','Premium economy'],['BUSINESS','Business'],['FIRST','First']] as const;
export const cabinLabel=(value:string)=>cabinChoices.find(([key])=>key===value)?.[1]??'Economy';

function Stepper({label,hint,value,min,max,onChange,scope}:{label:string;hint:string;value:number;min:number;max:number;onChange:(value:number)=>void;scope?:string}){
 const name=scope?`${scope} ${label.toLowerCase()}`:label.toLowerCase();
 return <div className="travellers-row">
  <span><strong>{label}</strong><small>{hint}</small></span>
  <div className="travellers-stepper" role="group" aria-label={scope?name:label}>
   <button type="button" aria-label={`Fewer ${name}`} disabled={value<=min} onClick={()=>onChange(value-1)}>−</button>
   <output aria-live="polite">{value}</output>
   <button type="button" aria-label={`More ${name}`} disabled={value>=max} onClick={()=>onChange(value+1)}>+</button>
  </div>
 </div>;
}

const childAges=Array.from({length:18},(_,age)=>age);
const plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;

/** Rooms, adults and children with each child's age, kept per room. */
function HotelRooms({rooms,onChange}:{rooms:DraftHotelRoom[];onChange:(rooms:DraftHotelRoom[])=>void}){
 const many=rooms.length>1;
 const patch=(index:number,room:DraftHotelRoom)=>onChange(rooms.map((value,i)=>i===index?room:value));
 return <>
  <Stepper label="Rooms" hint="Up to 4 rooms" value={rooms.length} min={1} max={4} onChange={count=>onChange(Array.from({length:count},(_,index)=>rooms[index]??{adults:1,childAge:[]}))}/>
  {rooms.map((room,index)=><fieldset key={index} className="travellers-room">
   {many&&<legend>Room {index+1}</legend>}
   <Stepper scope={many?`Room ${index+1}`:undefined} label="Adults" hint="18 years and above" value={room.adults} min={1} max={4} onChange={adults=>patch(index,{...room,adults})}/>
   <Stepper scope={many?`Room ${index+1}`:undefined} label="Children" hint="0–17 years" value={room.childAge.length} min={0} max={3} onChange={count=>patch(index,{...room,childAge:Array.from({length:count},(_,i)=>room.childAge[i]??'')})}/>
   {room.childAge.length>0&&<div className="travellers-child-ages">
    {room.childAge.map((age,child)=><label key={child}><span>{many?`Room ${index+1} child ${child+1} age`:`Child ${child+1} age`}</span>
     <select value={age===''?'':String(age)} aria-invalid={age===''||undefined} onChange={event=>patch(index,{...room,childAge:room.childAge.map((value,i)=>i===child?(event.target.value===''?'':Number(event.target.value)):value)})}>
      <option value="">Age at check-in</option>
      {childAges.map(value=><option key={value} value={value}>{value===0?'Under 1':plural(value,'year','years')}</option>)}
     </select>
    </label>)}
   </div>}
  </fieldset>)}
 </>;
}

export default function TravellersPicker({product,adults,childCount:children,infants,cabin,onChange,rooms,onRoomsChange}:{
 product:'FLIGHT'|'HOTEL';adults:number;childCount:number;infants:number;cabin:string;
 onChange:(next:{adults:number;children:number;infants:number;cabin:string})=>void;
 rooms?:DraftHotelRoom[];onRoomsChange?:(rooms:DraftHotelRoom[])=>void;
}){
 const id=useId(),root=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 const [ageError,setAgeError]=useState(false);
 const close=useCallback(()=>{setOpen(false);setAgeError(false);},[]);
 const hotelRooms=product==='HOTEL'&&rooms&&onRoomsChange?rooms:null;
 function finish() {
  if(hotelRooms?.some(room=>room.childAge.some(age=>age===''))){setAgeError(true);return;}
  close();
  // Wait for the modal to release focus and the document scroll lock on phones.
  requestAnimationFrame(() => {
   const row = root.current?.closest('.home-search-fields');
   if (!row) return;
   const target = row.clientHeight <= document.documentElement.clientHeight
    ? row : row.querySelector('.home-search-submit');
   target?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  });
 }
 const flight=product==='FLIGHT';
 const hotelAdults=hotelRooms?hotelRooms.reduce((sum,room)=>sum+room.adults,0):adults;
 const hotelChildren=hotelRooms?hotelRooms.reduce((sum,room)=>sum+room.childAge.length,0):0;
 const total=flight?adults+children+infants:hotelAdults+hotelChildren;
 const hotelDetail=[plural(hotelRooms?.length??1,'room','rooms'),...(hotelChildren?[plural(hotelChildren,'child','children')]:[])].join(' · ');
 const set=(patch:Partial<{adults:number;children:number;infants:number;cabin:string}>)=>{
  const next={adults,children,infants,cabin,...patch};
  next.children=Math.min(next.children,9-next.adults);next.infants=Math.min(next.infants,next.adults);
  onChange(next);
 };
 return <div className="home-search-input home-guests travellers-picker" ref={root}>
  <span id={`${id}-label`} className="stitch-picker-caption"><StitchSymbol name="groups" size={16}/>{flight?'Travellers & class':'Guests'}</span>
  <button type="button" className="travellers-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={`${id}-panel`} aria-labelledby={`${id}-label ${id}-value`} onClick={()=>setOpen(value=>!value)}>
   <span id={`${id}-value`}><strong>{total}</strong> {flight?(total===1?'Adult':'Travellers'):hotelChildren?'Guests':(total===1?'Adult':'Adults')}</span>
  </button>
  <small>{flight?cabinLabel(cabin):hotelDetail}</small>
  {open&&<SearchPickerDialog fitToField className="travellers-panel" id={`${id}-panel`} label={flight?'Travellers and cabin class':'Guests'} onDismiss={close}>
   {hotelRooms?<HotelRooms rooms={hotelRooms} onChange={next=>{setAgeError(false);onRoomsChange!(next);}}/>:<Stepper label="Adults" hint={flight?'12 years and above':'Per room'} value={adults} min={1} max={flight?9:4} onChange={value=>set({adults:value})}/>}
   {ageError&&<p className="travellers-error" role="alert">Choose an age at check-in for each child.</p>}
   {flight&&<>
    <Stepper label="Children" hint="2–11 years" value={children} min={0} max={9-adults} onChange={value=>set({children:value})}/>
    <Stepper label="Infants" hint="Under 2, on an adult’s lap" value={infants} min={0} max={adults} onChange={value=>set({infants:value})}/>
    <fieldset className="travellers-cabins"><legend>Cabin class</legend>
     {cabinChoices.map(([value,text])=><label key={value}><input type="radio" name={`${id}-cabin`} value={value} checked={cabin===value} onChange={()=>set({cabin:value})}/>{text}</label>)}
    </fieldset>
    <p>Up to 9 adults and children. Ages apply on the travel date.</p>
   </>}
   <button type="button" className="travellers-done" onClick={finish}>Done</button>
  </SearchPickerDialog>}
 </div>;
}
