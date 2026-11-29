'use client';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {readHotelBrowse,writeHotelBrowse,hotelJourneyUrl} from '@/lib/hotel-journey-state';
import {emptyHotelFilters,filterHotelResults,hasHotelRateFilters,hotelAmenities,hotelAmenityOptions,hotelBoardLabels,hotelRateFacets,hotelTextFilterKeys,isHotelBoard,knownHotelTotal,lowestMatchingHotelRate,nextHotelCancellationChange,selectedHotelAmenities,stayNights,type HotelAmenityId,type HotelResult,type HotelStayContext} from '@/lib/hotel-results';
import {travelDateLabel} from '@/lib/travel-date';
import HotelPropertyMedia,{type HotelMetadataStatus} from './hotel-property-media';
import {estimateMoney as money} from '@/lib/display-money';
import {TravelIcon} from './travel-icon';
import {StitchSymbol} from './stitch-symbol';
import type {AvailableHotelOption} from './hotel-room-view';
import {hotelRoomLabel} from '@/lib/hotel-presentation';
import {hasFreeCancellation,includesBreakfast,roomMealLabel} from '@/lib/hotel-room-filters';
import BookingResultsHeading from './booking-results-heading';
import {useCompanyProfile} from './company-profile-context';

/** Keep supplier wording; prefer practical comparison facts and collapse formatting duplicates. */
export function hotelComparisonAmenities(values?:string[]){
 const seen=new Set<string>();
 const amenities=hotelAmenities(values).filter(value=>{const key=value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu,'');if(seen.has(key))return false;seen.add(key);return true;});
 const usefulness=(value:string)=>/wi[ -]?fi|internet|parking|pool|restaurant|fitness|gym|air.condition/i.test(value)?0:1;
 return amenities.sort((a,b)=>usefulness(a)-usefulness(b)).slice(0,3);
}

export default function HotelResults<T extends HotelResult & {options?:AvailableHotelOption[]}>({hotels,context,destination,busy,checkingHotelId,onChoose,searchId,metadataStatus='ready',hasMore=false,loadingMore=false,loadMoreError,onLoadMore,onEditSearch,active=true}:{destination?:string;active?:boolean;hasMore?:boolean;loadingMore?:boolean;loadMoreError?:string;onLoadMore?:()=>void;onEditSearch?:()=>void;hotels:T[];context:HotelStayContext|null;metadataStatus?:HotelMetadataStatus;busy:boolean;checkingHotelId?:string;searchId:string;onChoose:(hotel:T,trigger:HTMLElement,section?:'overview'|'rooms')=>void}){
 const company=useCompanyProfile();
 const [filters,setFilters]=useState(()=>readHotelBrowse(searchId).filters??{...emptyHotelFilters}),[sort,setSort]=useState(()=>readHotelBrowse(searchId).sort??'price'),[expanded,setExpanded]=useState(false);
 const [now,setNow]=useState(()=>Date.now());
 const drawer=useRef<HTMLDialogElement>(null),filterTrigger=useRef<HTMLButtonElement>(null);
 const filterHelpId=useId();
 useEffect(()=>{if(!active&&drawer.current?.open)drawer.current.close();},[active]);
 useEffect(()=>{
  if(!expanded||!active)return;
  const dialog=drawer.current;if(!dialog)return;
  const previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  if(!dialog.open)dialog.showModal();
  const desktop=window.matchMedia('(min-width: 901px)');
  const closeOnDesktop=()=>{if(desktop.matches)dialog.close();};
  desktop.addEventListener('change',closeOnDesktop);
  return()=>{document.body.style.overflow=previousOverflow;desktop.removeEventListener('change',closeOnDesktop);if(dialog.open)dialog.close();};
 },[expanded,active]);
 useEffect(()=>{
  if(!active)return;
  let timer:number;
  const updateClock=()=>{
   window.clearTimeout(timer);
   const current=Date.now();
   setNow(current);
   const next=nextHotelCancellationChange(hotels,current);
   if(next!==null)timer=window.setTimeout(updateClock,Math.min(next-current,2_147_483_647));
  };
  timer=window.setTimeout(updateClock,0);
  window.addEventListener('focus',updateClock);
  return()=>{window.clearTimeout(timer);window.removeEventListener('focus',updateClock);};
 },[active,hotels]);
 useEffect(()=>{writeHotelBrowse(searchId,{filters,sort});},[searchId,filters,sort]);
 const shown=filterHotelResults(hotels,filters,sort,now),nights=stayNights(context);
 const categories=[...new Set(hotels.flatMap(h=>h.property?.starRating?[h.property.starRating]:[]))].sort((a,b)=>b-a);
 const types=[...new Set(hotels.flatMap(h=>h.property?.propertyType?[h.property.propertyType]:[]))].sort();
 const activeFilters=hotelTextFilterKeys.filter(key=>key!=='amenities'&&filters[key].trim());
 const selectedAmenities=selectedHotelAmenities(filters.amenities);
 const amenities=useMemo(()=>hotelAmenityOptions(hotels,filters.amenities),[hotels,filters.amenities]);
 const activeRateFilters=hasHotelRateFilters(filters);
 const rateFacets=useMemo(()=>hotelRateFacets(hotels,now),[hotels,now]);
 const boards=Object.keys(hotelBoardLabels).filter(isHotelBoard).filter(board=>rateFacets.boards.has(board)||board===filters.board);
 const refundable=rateFacets.freeCancellation||filters.freeCancellation;
 const activeFilterCount=activeFilters.length+selectedAmenities.length+Number(Boolean(filters.board))+Number(filters.freeCancellation);
 const hasLocations=hotels.some(hotel=>hotel.property?.city?.trim()||hotel.property?.address?.trim());
 const stayLabel=context?`${nights?`${nights} night${nights===1?'':'s'} · `:''}${context.rooms} room${context.rooms===1?'':'s'} · ${context.guests} guest${context.guests===1?'':'s'}`:'All selected rooms and guests';
 const stayCountLabel=shown.length===hotels.length?`${hotels.length} stay${hotels.length===1?'':'s'}`:`${shown.length} of ${hotels.length} stays`;
 const update=<K extends keyof typeof filters>(key:K,value:(typeof filters)[K])=>setFilters(current=>({...current,[key]:value}));
 const toggleAmenity=(id:HotelAmenityId)=>setFilters(current=>{const selected=selectedHotelAmenities(current.amenities);return {...current,amenities:(selected.includes(id)?selected.filter(item=>item!==id):[...selected,id]).join(',')};});
 const focusResults=()=>requestAnimationFrame(()=>document.getElementById('hotel-results-title')?.focus({preventScroll:true}));
 const propertySearch=<label className="hotel-property-search"><TravelIcon name="search" size={17}/><input type="search" aria-label="Property name" maxLength={150} value={filters.name} onChange={event=>update('name',event.target.value)} placeholder="Search by property name"/></label>;
 const filterFields=()=><>
   <div className="hotel-filter-heading"><h3>Refine your stay</h3><button type="button" className="hotel-reset" disabled={!activeFilterCount} onClick={()=>setFilters({...emptyHotelFilters})}>Reset filters</button></div>
   {hasMore&&<p>Filters apply to the stays shown. Load more stays to see further matches.</p>}
   {expanded&&propertySearch}
   <label>Area or address<input type="search" maxLength={150} value={filters.area} onChange={e=>update('area',e.target.value)} placeholder="Search a location" aria-describedby={`${filterHelpId}-location`} disabled={!hasLocations&&!filters.area}/></label>
   <small id={`${filterHelpId}-location`}>{hasLocations?'Search the city or address shown on these stays. Properties without a matching location are excluded.':metadataStatus==='loading'?'Location details are still loading.':'Location details have not been supplied for these stays yet.'}</small>
   {boards.length>0&&<label>Meal plan<select value={filters.board} onChange={event=>update('board',isHotelBoard(event.target.value)?event.target.value:'')} aria-describedby={`${filterHelpId}-rates`}><option value="">Any meal plan</option>{boards.map(board=><option key={board} value={board}>{hotelBoardLabels[board]}</option>)}</select></label>}
   {refundable&&<fieldset className="hotel-practical-amenities"><legend>Cancellation</legend><label className="hotel-amenity-filter-option"><input type="checkbox" checked={filters.freeCancellation} onChange={event=>update('freeCancellation',event.target.checked)} aria-describedby={`${filterHelpId}-rates`}/><span>Free cancellation available now</span></label></fieldset>}
   {(boards.length>0||refundable)&&<small id={`${filterHelpId}-rates`}>Filters require one room rate with the selected terms. We recheck the terms at review.</small>}
   <fieldset className="hotel-practical-amenities"><legend>Practical amenities</legend>{amenities.length?<>{amenities.map(item=><label key={item.id} className="hotel-amenity-filter-option"><input type="checkbox" aria-label={item.label} checked={selectedAmenities.includes(item.id)} onChange={()=>toggleAmenity(item.id)}/><span>{item.label}</span><span className="hotel-filter-option-count" aria-label={`${item.count} stay${item.count===1?'':'s'}`}>{item.count}</span></label>)}<small>Counts cover the stays shown. Select several to require all of them; stays without these details will not appear. Charges and availability can vary.</small></>:<p className="hotel-filter-unavailable">{metadataStatus==='loading'?'Adding supplied amenities…':'No matching practical amenities have been supplied for these stays yet.'}</p>}</fieldset>
   <label>Maximum stay total (₹)<input type="number" min="0" step="1" inputMode="numeric" value={filters.budget} onChange={e=>update('budget',e.target.value)} placeholder="No limit"/></label>
   <small>Estimated total for all selected rooms. Unpriced stays are excluded when a limit is set.</small>
   <label>Property category<select aria-label="Property category" value={filters.category} onChange={e=>update('category',e.target.value)}><option value="">All categories</option>{categories.map(rating=><option key={rating} value={rating}>{rating} star{rating===1?'':'s'}</option>)}</select></label>
   <label>Property type<select aria-label="Property type" value={filters.type} onChange={e=>update('type',e.target.value)}><option value="">All property types</option>{types.map(type=><option key={type}>{type}</option>)}</select></label>
   <small>Star categories are supplied by the property provider. Guest review scores are unavailable.</small>
 </>;
 return <div className="hotel-shopping hotel-comparison hotel-reference-results">
  <div className="hotel-shopping-toolbar booking-results-toolbar">
   <BookingResultsHeading id="hotel-results-title" title={destination?`Hotels in ${destination}`:'Available hotels'}
    status={<>{stayCountLabel}{hotels.length>0&&metadataStatus!=='ready'&&<span className="hotel-content-status">{metadataStatus==='loading'?'Adding property details…':'Some details unavailable.'}</span>}</>}>
    {context&&<p className="hotel-search-dates" aria-label="Selected check-in and check-out dates">{travelDateLabel(context.checkIn)} – {travelDateLabel(context.checkOut)}</p>}
    <p className="hotel-search-scope">{stayLabel}</p>
   </BookingResultsHeading>
   <div className="hotel-reference-controls">{!expanded&&propertySearch}<div className="hotel-sort-filter"><label><span>Sort stays</span><select aria-label="Sort stays" value={sort} onChange={e=>setSort(e.target.value)}><option value="price">Lowest stay total</option><option value="price-desc">Highest stay total</option><option value="name">Property name</option><option value="supplier">Supplier order</option></select></label>
   <button ref={filterTrigger} className="secondary hotel-filter-toggle" type="button" aria-haspopup="dialog" aria-expanded={expanded} aria-controls="hotel-filter-dialog" onClick={()=>{if(drawer.current&&!drawer.current.open)drawer.current.showModal();setExpanded(true);}}>Filters{activeFilterCount?` (${activeFilterCount})`:''}</button>
   {destination?.trim()&&<a className="hotel-map-action" aria-label="View destination on map" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`} target="_blank" rel="noreferrer"><TravelIcon name="pin" size={14}/> Map</a>}</div></div>
  </div>
  <aside id="hotel-search-filters" className="hotel-search-filters hotel-filter-sidebar" aria-label="Filter stays">
   {destination?.trim()&&<a className="hotel-location-map" data-map={/\bgoa\b/i.test(destination)?'goa':undefined} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`} target="_blank" rel="noreferrer">
    <span><TravelIcon name="pin" size={19}/>{destination}</span><strong>View destination map <TravelIcon name="arrow-up-right" size={15}/></strong>
   </a>}
   {!expanded&&filterFields()}
  </aside>
  <dialog ref={drawer} id="hotel-filter-dialog" className="hotel-filter-drawer" aria-labelledby="hotel-filter-dialog-title" onClose={event=>{if(event.currentTarget.open)return;setExpanded(false);if(active)filterTrigger.current?.focus({preventScroll:true});}} onClick={event=>{if(event.target===event.currentTarget){const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)event.currentTarget.close();}}}>
   <header><h2 id="hotel-filter-dialog-title">Filter stays</h2><button type="button" className="secondary" onClick={()=>drawer.current?.close()} aria-label="Close filters">Close <span aria-hidden="true">×</span></button></header>
   <div className="hotel-search-filters">{expanded&&filterFields()}</div>
   <footer><p role="status">{stayCountLabel}</p><button type="button" className="primary" onClick={()=>drawer.current?.close()}>Show {shown.length} stay{shown.length===1?'':'s'}</button></footer>
  </dialog>
  <div className="hotel-shopping-results">
   {amenities.length>0&&<div className="stay-quick-amenities" role="group" aria-label="Quick amenity filters">
    {amenities.slice(0,4).map(item=><button type="button" key={item.id} aria-pressed={selectedAmenities.includes(item.id)} onClick={()=>toggleAmenity(item.id)}>{item.label}</button>)}
   </div>}
   {activeFilterCount>0&&<div className="hotel-active-filters" aria-label="Active hotel filters">
    {activeFilters.map(key=>{
     const value=filters[key];
     return <button className="hotel-filter-chip" key={key} type="button" aria-label={`Remove ${key} filter`} onClick={()=>{update(key,'');focusResults();}}>{key==='budget'?`Up to ₹${value} / stay`:key==='category'?`${value} stars`:key==='area'?`Area: ${value}`:value}<span aria-hidden="true"> ×</span></button>;
    })}
    {filters.board&&<button className="hotel-filter-chip" type="button" aria-label="Remove meal plan filter" onClick={()=>{update('board','');focusResults();}}>{hotelBoardLabels[filters.board]}<span aria-hidden="true"> ×</span></button>}
    {filters.freeCancellation&&<button className="hotel-filter-chip" type="button" aria-label="Remove free cancellation filter" onClick={()=>{update('freeCancellation',false);focusResults();}}>Free cancellation available now<span aria-hidden="true"> ×</span></button>}
    {amenities.filter(item=>selectedAmenities.includes(item.id)).map(item=><button className="hotel-filter-chip" key={item.id} type="button" aria-label={`Remove ${item.label} filter`} onClick={()=>{toggleAmenity(item.id);focusResults();}}>{item.label}<span aria-hidden="true"> ×</span></button>)}
   </div>}
   <div className="booking-hotel-list">{shown.map(hotel=>{
    const contentState=hotel.propertyContentStatus==='resolved'?'ready':hotel.propertyContentStatus==='unavailable'?'unavailable':hotel.propertyContentStatus==='pending'?'loading':metadataStatus;
    const matchingRate=activeRateFilters?lowestMatchingHotelRate(hotel.options,filters,now):null;
    const total=activeRateFilters?matchingRate?.totalMinor??null:knownHotelTotal(hotel);
    const amenities=hotelComparisonAmenities(hotel.property?.amenities);
    const room=activeRateFilters?matchingRate?.rate:hotel.options?.find(option=>total!==null&&Math.round(option.pricing.totalPrice*100)===total);
    const freeCancellation=room&&hasFreeCancellation(room,now);
    const breakfast=room&&includesBreakfast(room);
    const rateHighlights=(freeCancellation||breakfast)&&<ul className="hotel-amenity-list hotel-rate-highlights" aria-label="Lowest rate benefits">
     {freeCancellation&&<li><TravelIcon name="shield" size={14}/>Free cancellation</li>}
     {breakfast&&<li><StitchSymbol name="restaurant" size={14}/>Breakfast included</li>}
    </ul>;
    const amenityList=amenities.length>0&&<ul className="hotel-amenity-list" aria-label="Property amenities">{amenities.map(item=><li key={item.toLocaleLowerCase()}><span aria-hidden="true" className="stitch-symbol hotel-amenity-icon" data-icon={/pool/i.test(item)?'pool':/breakfast|restaurant/i.test(item)?'restaurant':'check_circle'}/>{item}</li>)}</ul>;
    const propertyHref=hotelJourneyUrl(hotel.originSearchId??searchId,hotel.tjHotelId);
    return <article className="white-card booking-record booking-hotel-card hotel-shopping-card" key={hotel.tjHotelId} aria-label={hotel.name}>
     <div className="hotel-card-photo">
      <a href={propertyHref} aria-label={`View ${hotel.name} property details`} onClick={event=>{if(event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();onChoose(hotel,event.currentTarget);}}}>
       <HotelPropertyMedia name={hotel.name} photos={hotel.property?.photos} metadataStatus={contentState} showPhotoCount/>
      </a>
     </div>
     <div className="hotel-result-content">
      <div className="hotel-result-title">
      <h3 id={`hotel-name-${hotel.tjHotelId}`}><a href={propertyHref} onClick={event=>{if(event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();onChoose(hotel,event.currentTarget);}}}>{hotel.name}</a></h3>
      {hotel.property?.starRating ? <span className="hotel-property-category"><span aria-hidden="true">{'★'.repeat(Math.min(5,Math.max(0,Math.floor(hotel.property.starRating))))}</span>{' '}<span className="sr-only">{hotel.property.starRating}-star property category</span></span> : null}
      </div>
      <div className="hotel-location-line">
       <p className="hotel-property-address"><TravelIcon name="pin" size={15}/><span>{[hotel.property?.city,hotel.property?.address].filter(Boolean).join(' · ')||(contentState==='loading'?'Property details loading…':contentState==='unavailable'?'Property details unavailable right now':'Address details not supplied')}</span></p>
       {hotel.property?.address&&<a className="hotel-address-map" aria-label={`Show ${hotel.name} on map`} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.name}, ${hotel.property.address}`)}`} target="_blank" rel="noreferrer">Show on map <TravelIcon name="arrow-up-right" size={13}/></a>}
      </div>
      <div className="hotel-property-benefits">{rateHighlights}{amenityList}</div>
      {room&&<div className="hotel-picked-room">
        <span className="sr-only">{activeRateFilters?'Lowest matching room option':'Lowest priced room option'}</span>
        <TravelIcon name="bed" size={16}/><span>{hotelRoomLabel(room)}{(filters.board||room.mealBasis)&&` · ${filters.board?hotelBoardLabels[filters.board]:roomMealLabel(room)}`}</span>
      </div>}
     </div>
     <div className="hotel-result-action">
      <div className="hotel-stay-price">
       {total!==null?<><span>Estimated stay total</span><strong><span className="hotel-price-from">From </span>{money(total)}</strong></>:<strong className="hotel-price-unknown">Price available with rooms</strong>}
       {total!==null&&nights&&nights>1&&<small className="hotel-nightly-estimate">{money(Math.round(total/nights))} average per night{context&&context.rooms>1?' across all rooms':''}</small>}
       <small className="hotel-price-scope">{stayLabel}</small>
       <small className="hotel-price-review-note">Final price and terms checked at review.</small>
      </div>
      {busy&&checkingHotelId===hotel.tjHotelId&&<p className="booking-selection-status" role="status">Checking available rooms… Your stay is not reserved yet.</p>}
      <button type="button" className="primary" aria-describedby={`hotel-name-${hotel.tjHotelId}`} disabled={busy} onClick={event=>onChoose(hotel,event.currentTarget,'rooms')}>{busy&&checkingHotelId===hotel.tjHotelId?'Checking rooms…':<>Choose room <span aria-hidden="true">→</span></>}</button>
     </div>
    </article>;
   })}</div>
   {!shown.length&&<div className="empty-results">
    <h3>{hotels.length?'No stays match your filters':'No stays found'}</h3>
    <p>{hotels.length?'Try a different location or name, remove an amenity, or adjust your category and stay budget.':hasMore?'Try new dates or check more stays in this destination.':'Try a different destination or date range.'}</p>
    {hotels.length>0&&(filters.area||selectedAmenities.length>0)&&<p>Some stays may not list the location or amenities you selected.</p>}
    {hotels.length>0&&activeRateFilters&&<p>Try another meal plan or clear free cancellation to see more stays.</p>}
    {!hotels.length&&onEditSearch&&<button className="primary" type="button" disabled={busy} onClick={onEditSearch}>Edit stay search</button>}
    {activeFilterCount>0&&<button className="secondary" type="button" onClick={()=>{setFilters({...emptyHotelFilters});focusResults();}}>Clear hotel filters</button>}
   </div>}
   {(hasMore||loadingMore||loadMoreError)&&<div className="hotel-load-more"><p>{hasMore||loadingMore?'Showing stays checked so far. More properties in this destination can be checked for your dates.':'All destination pages have been checked for your dates.'}</p>{loadMoreError&&<p role="alert">{loadMoreError}</p>}{(hasMore||loadingMore)&&<button type="button" className="secondary" disabled={busy||loadingMore} onClick={onLoadMore}>{loadingMore?'Checking more stays…':loadMoreError?'Retry loading stays':'Load more stays'}</button>}</div>}
   {shown.length>0&&<aside className="stay-help-banner" aria-label="Hotel booking help"><TravelIcon name="shield" size={25}/><div><strong>{company.name} stays desk</strong><p>Speak to our team about rooms, rates or your booking.</p></div><a href={company.phoneHref}>Call desk <TravelIcon name="arrow-up-right" size={15}/></a></aside>}
  </div>
 </div>;
}
