"use client";
import BillingFields from './billing-fields';
import {billingFromForm,billingForProduct} from '@/lib/billing';
import FlightSelectionSummary from './flight-selection-summary';
import {appendHotelSearchPage,nextHotelSearchPage} from '@/lib/hotel-search-continuation';
import {flightDateTimeline,nearbyFlightSearch} from '@/lib/nearby-flight-dates';
import {submittedBookingSearch} from '@/lib/submitted-booking-search';
import {bookingSearchInput,searchFormIsValid,submittedFlightDateInput} from '@/lib/booking-search-input';
import {takeBackgroundSearchHeaders,invalidateBackgroundSearch} from '@/lib/background-search';
import useBackgroundSearch from './use-background-search';
import BookingSearchSummary from './booking-search-summary';
import BookingResultsHeading from './booking-results-heading';
import FlightTripIdeas from './flight-trip-ideas';
import {FlightPriceAlertBanner,FlightPriceAlertButton,FlightPriceAlertDialog} from './flight-price-alert';
import {flightPriceAlertWatch} from '@/lib/flight-price-alert-client';
import {lowestAdultFareMinor} from '@/lib/fare-calendar-core';
import {MaxAiInlineAction} from './max-ai-assistant';
import FlightDateTimeline from './flight-date-timeline';
import { FlightAdjacentDay, FlightJourneyButtons, FlightResultsRoute, PreferredAirlines, type FlightJourney } from './flight-results-search';
import {baggageDecisionLabel,fareDecisionName} from '@/lib/flight-decision';
import '@/app/booking-experience.css';
import '@/app/flight-results-polish.css';
import '@/app/hotel-results-polish.css';
import '@/app/flight-shopping.css';
import '@/app/hotel-shopping.css';
import '@/app/flight-filter-drawer.css';
import './flight-reference-filters.css';
import '@/app/booking-journey-visual.css';
import '@/app/hotel-reference.css';
import { Fragment,useCallback,useEffect, useMemo,useRef,useState,useSyncExternalStore,type MouseEvent } from 'react';

// Phones collapse the results search to its one-line summary; tapping it edits the search.
const compactViewportQuery='(max-width: 600px)';
function subscribeCompactViewport(change:()=>void){const media=window.matchMedia(compactViewportQuery);media.addEventListener('change',change);return ()=>media.removeEventListener('change',change);}
const compactViewportSnapshot=()=>window.matchMedia(compactViewportQuery).matches;
import { guestDetailsIssues,panRequiredForTraveller,type GuestIssue,type PartySearch } from '@/lib/guest-validation-rules';
import { guestIssueField,guestNativeIssues,guestsFromForm,parseGuestIssues } from '@/lib/guest-form';
import { useRouter,useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {loadRazorpayCheckout,RazorpayCheckoutLoadError} from '@/lib/razorpay-checkout-loader';
import {hotelCancellationLabel,hotelRateContent,hotelRoomLabel,type HotelPropertyDetails,type HotelRoomOption} from '@/lib/hotel-presentation';
import {roomMealLabel} from '@/lib/hotel-room-filters';
import {BOOKING_HANDOFF_KEY,inspectBookingHandoff,parseBookingHandoff,type BookingHandoff} from '@/lib/booking-handoff';
import {completeHotelRooms,type DraftHotelRoom} from '@/lib/hotel-occupancy';
import {bookingSearchPrefill,bookingSearchUrl,searchRooms,searchLegs} from '@/lib/booking-search-state';
import {accountHref} from '@/lib/account-return';
import {nextBookingSessionBoundary,type BookingSessionBoundary} from '@/lib/booking-session';
import CheckoutVerification, {type VerifiedContact} from './checkout-verification';
import useFareCalendar from './use-fare-calendar';
import {bookingPriceLines,type BookingPriceBreakdown} from '@/lib/booking-price-breakdown';
import '@/app/search-pickers.css';
import {customerEmail,hasVerifiedCustomerIdentity} from '@/lib/customer-identity';
import {type AvailableHotelOption} from './hotel-room-view';
import HotelDetailView from './hotel-detail-view';
import {hotelJourneyUrl,readHotelBrowse,writeHotelBrowse} from '@/lib/hotel-journey-state';
import HotelResults from './hotel-results';
import {StitchSymbol} from './stitch-symbol';
import SearchJourneyPending, {type PendingSearch} from './search-journey-pending';
import BookingActivity from './booking-activity';
import BookingDateInput from './booking-date-input';
import {normalizeBookingDate,travelDateLabel,travelDateTimeLabel} from '@/lib/travel-date';
import SelectedJourneyReceipt from './selected-journey-receipt';
import {matchesArrivalWindows,matchesMaxConnection,flightHasCheckedBag,matchesFlightRefinements,matchesFlightAirlineQuery,matchesFlightStops,groupIdenticalFlights,flightConnectionAirports,type FlightDepartureWindow} from '@/lib/flight-results';
import {flightAlliance,type FlightAlliance} from '@/lib/flight-alliances';
import {hotelContentUnavailable,type HotelStayContext} from '@/lib/hotel-results';
import AirportPicker from './airport-picker';
import HotelDestination from './hotel-destination';
import NationalitySelect from './nationality-select';
import SavedProfileFill from './saved-profile-fill';
import SupplierPolicy from './supplier-policy';
import {hasFlightCancellationRules} from '@/lib/flight-fare-rules';
import {oneWayTrips} from '@/lib/flight-airport-scope';
import HotelCancellationTimeline from './hotel-cancellation-timeline';
import RefreshedTerms from './refreshed-terms';
import InitialReviewPriceNotice from './initial-review-price-notice';
import {initialReviewPriceChange,selectedFlightEstimate,selectedFlightsInJourneyOrder,selectedHotelEstimate,type InitialReviewPriceChange} from '@/lib/checkout-selection-context';
import {compareReviewedTerms,type ReviewTerm} from '@/lib/review-term-changes';
import CheckoutPromo, { type CheckoutPromoActions } from './checkout-promo';
import CheckoutExtras from './checkout-extras';
import CheckoutInsurance from "./checkout-insurance";
import {paymentPreference} from './checkout-payment-methods';
import {bookingCallingCodes, bookingPhoneParts} from '@/lib/booking-phone';
import BookingConcierge from './booking-concierge';
import {CheckoutPartySummary} from './checkout-party-summary';
import BookingFlightCard,{money} from './booking-flight-card';
import {displayMoney} from '@/lib/display-money';
import FlightResultShortcuts,{FlightResultColumns} from './flight-result-shortcuts';
import FlightResultsControls, {FlightDesktopFilters, FlightDeskLink} from './flight-results-controls';
import {bestFlightScore,flightArrivalKey,flightDepartureKey,type FlightSort} from '@/lib/flight-result-shortcuts';
import {TravelHeader,TravelFooter,TravelIcon} from './travel-shell';
import {authClient} from '@/lib/auth-client';
import useCheckoutRecovery from './use-checkout-recovery';
import {clearCheckoutMarker,readCheckoutMarkers,saveCheckoutMarker,isResumableCheckout,isResumableHostedCheckout,parseCheckoutRecoveryStatus,type CheckoutMarker,type CheckoutRecoveryStatus} from '@/lib/checkout-recovery';
import { compatibleReturnPair,estimatedFare,groupLabel,indiaToday,initialAdults,journeyMinutes,orderedGroups,parseHotelIds,paymentFailureAction,quoteRemaining,type Flight,type FlightFare } from '@/lib/booking-presentation';

import { FLIGHT_SEAT_INVENTORY_TTL_MS } from '@/lib/flight-seat-inventory';

type Product='FLIGHT'|'HOTEL';
type HotelOption=AvailableHotelOption;
type Hotel={originSearchId?:string;tjHotelId:string;name:string;options?:HotelOption[];customerEstimateMinor?:number|null;property?:HotelPropertyDetails;propertyContentStatus?:'pending'|'resolved'|'unavailable'};
type Results={searchId:string;propertyContentPending?:boolean;propertyContentUnavailable?:boolean;results:{searchResult?:{tripInfos?:Record<string,Flight[]>};hotels?:Hotel[];flightInventoryExpiresAt?:number}};
const callingCodes=bookingCallingCodes();

type Quote={extrasRefresh?:'kept'|'removed';baseTotalMinor?:number;savedFlightExtrasCount?:number;priceBreakdown?:BookingPriceBreakdown|null;discountMinor?:number;promoCode?:string|null;quoteId:string;product:Product;hotelName?:string|null;summary?:{from?:string;to?:string;date?:string;returnDate?:string;legs?:{from:string;to:string;date:string}[];checkIn?:string;checkOut?:string;adults:number;children?:number;infants?:number;childrenAges?:number[];rooms?:{adults:number;children:number;childAge:number[]}[]};totalMinor:number;expiresAt:string;review:{terms?:ReviewTerm[];fareRules?:unknown;conditions?:{pcs?:{pm?:boolean;pped?:boolean};dob?:{adobr?:boolean;cdobr?:boolean;idobr?:boolean};gst?:{igm?:boolean};iecr?:boolean;ipa?:boolean};option?:{roomInfo?:HotelRoomOption['roomInfo'];inclusions?:string[];mealBasis?:string;optionType?:string;cancellation?:unknown;compliance?:{passportRequired?:boolean;panRequired?:boolean;gstType?:string};bookingNotes?:string;pricing?:{mf?:number;mft?:number}};alerts?:unknown}};
function FlightReviewBaggage({terms}: {terms?: ReviewTerm[]}) {
  const bags = (kind:'cabin'|'checked') => (terms??[]).filter(term =>
    term.key.startsWith('trip.') && term.key.endsWith('.'+kind) && term.value);
  return <section className="flight-review-baggage" aria-label="Bags per traveller">
    <h3>Bags</h3>
    <p>Reviewed baggage per traveller</p>
    <div className="flight-review-baggage-options">
      {(['cabin','checked'] as const).map(kind => {
        const allowances = bags(kind);
        return <section key={kind}>
          <h4><TravelIcon name="bag" size={19}/>{kind==='cabin'?'Cabin baggage':'Checked baggage'}</h4>
          {allowances.length ? <dl>{allowances.map(term => <div key={term.key}>
            <dt>{term.label.replace(new RegExp(' '+kind+' baggage$'), '').replace(/\b(ADULT|CHILD|INFANT)\b/g, label=>label[0]+label.slice(1).toLowerCase()).replace(/\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?/, date=>travelDateLabel(date))}</dt>
            <dd>{baggageDecisionLabel(term.value)}</dd>
          </div>)}</dl> : <p>Allowance unavailable in this review.</p>}
        </section>;
      })}
    </div>
  </section>;
}
function refreshedReviewUnchanged(before:Quote,after:Quote){
  const oldTerms=before.review.terms,newTerms=after.review.terms;
  if(before.product!==after.product||before.totalMinor!==after.totalMinor||after.extrasRefresh==='removed'||!oldTerms?.length||!newTerms?.length)return false;
  if([...oldTerms,...newTerms].some(term=>term.value===null)||compareReviewedTerms(oldTerms,newTerms).length)return false;
  // The comparable terms are useful for focus, but supplier requirements and
  // the payable breakdown must also agree before we call a refresh unchanged.
  const stable=(key:string,review:Quote['review'])=>{
    const value=review[key as keyof Quote['review']]??null;
    if(key!=='conditions'||!value||typeof value!=='object')return JSON.stringify(value);
    const {st:_st,sct:_sct,...terms}=value as Record<string,unknown>;void _st;void _sct;
    return JSON.stringify(terms);
  };
  return ['conditions','fareRules','alerts'].every(key=>stable(key,before.review)===stable(key,after.review))
    &&JSON.stringify(before.review.option?.compliance??null)===JSON.stringify(after.review.option?.compliance??null)
    &&JSON.stringify(before.review.option?.cancellation??null)===JSON.stringify(after.review.option?.cancellation??null)
    &&JSON.stringify(before.priceBreakdown??null)===JSON.stringify(after.priceBreakdown??null)
    &&before.discountMinor===after.discountMinor&&before.promoCode===after.promoCode&&before.savedFlightExtrasCount===after.savedFlightExtrasCount;
}
type Selection={priceIds?:string[];hid?:string;optionId?:string};
type Payment={provider?:'RAZORPAY';bookingId:string;orderId:string;amount:number;currency:string;keyId:string}|{provider:'PAYGLOCAL';bookingId:string;checkoutUrl:string;amount:number;currency:'INR'};
class BookingApiError extends Error { constructor(message:string,public status:number,public code?:string,public fields:GuestIssue[]=[]){super(message);} }
async function api<T>(path:string,data:unknown,signal?:AbortSignal,headers:Record<string,string>={}):Promise<T>{
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data),signal});
  const result=await response.json().catch(error=>{if(response.ok||signal?.aborted)throw error;return {};});
  if(!response.ok)throw new BookingApiError(result.error||'We could not complete this request. Please try again.',response.status,result.code,parseGuestIssues(result.fields));
  return result;
}
function openGuestDetails(field:HTMLElement,form:HTMLFormElement|null){let parent=field.parentElement;while(parent&&parent!==form){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}}
function scrollToSection(id:string){requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'}));}
async function readExistingPaymentStatus(query:string){
  const controller=new AbortController();
  // A stalled read must release the UI without changing the preserved order.
  const timeout=setTimeout(()=>controller.abort(),20_000);
  try{
    const response=await fetch(`/api/payments/status?${query}`,{cache:'no-store',signal:controller.signal});
    return {ok:response.ok,body:await response.json()};
  }catch(error){
    if(controller.signal.aborted)throw Error('Checking your payment status took too long. Your original order is preserved. Check My trips before trying again.');
    throw error;
  }finally{clearTimeout(timeout);}
}

export default function LiveBooking({prefill={},checkoutConfigured=false,billingRequired=false}:{prefill?:Record<string,string>;checkoutConfigured?:boolean;billingRequired?:boolean}){
  const {data:session,isPending,error,refetch}=authClient.useSession();
  const resolvedIdentity=session?.user.id??null;
  const [stableIdentity,setStableIdentity]=useState<BookingSessionBoundary|null>(null);
  // Inline verification carries only a guest's public choice into their account.
  // Sign-out and account switching still remount and clear every private field.
  useEffect(()=>{
    if(isPending||error)return;
    const timer=setTimeout(()=>setStableIdentity(current=>nextBookingSessionBoundary(current,resolvedIdentity)),0);
    return()=>clearTimeout(timer);
  },[isPending,error,resolvedIdentity]);
  const changingIdentity=!isPending&&!error&&stableIdentity!==null&&stableIdentity.userId!==null&&stableIdentity.userId!==resolvedIdentity;
  if(stableIdentity===null||changingIdentity)return <><TravelHeader/><main id="main-content" className="page-shell live-booking"><div className="white-card" role="status"><h1>{error?'Let’s reconnect your account.':'Getting your journey ready…'}</h1><p>{error?'We could not verify your session. Try again before continuing.':'Checking secure access to your booking workspace.'}</p>{error&&<button className="primary" type="button" onClick={()=>void refetch()}>Check secure session again</button>}</div></main><TravelFooter/></>;
  return <BookingRouteWorkspace key={stableIdentity.revision} prefill={prefill} checkoutConfigured={checkoutConfigured} billingRequired={billingRequired}/>;
}

// Server route trees may be restored after our native history handler has run.
// Keep the account boundary stable; only the mounted workspace may accept a new
// route, after checking its current URL, search ownership and checkout locks.
function BookingRouteWorkspace({prefill,checkoutConfigured,billingRequired}:{prefill:Record<string,string>;checkoutConfigured:boolean;billingRequired:boolean}){
  const [entry,setEntry]=useState(()=>({prefill:typeof window==='undefined'?prefill:currentRoutePrefill(),revision:0}));
  const [bookingDifferentTrip,setBookingDifferentTrip]=useState(false);
  const adoptRoute=useCallback((next:Record<string,string>)=>setEntry(current=>({prefill:next,revision:current.revision+1})),[]);
  return <LiveBookingWorkspace key={entry.revision} prefill={entry.prefill} routePrefill={prefill} adoptRoute={adoptRoute} checkoutConfigured={checkoutConfigured} billingRequired={billingRequired} bookingDifferentTrip={bookingDifferentTrip} onBookDifferentTrip={()=>setBookingDifferentTrip(true)}/>;
}
function currentRoutePrefill(){
  const params=new URLSearchParams(window.location.search),query:Record<string,string|string[]>={};
  for(const key of new Set(params.keys())){const values=params.getAll(key);query[key]=values.length===1?values[0]:values;}
  return bookingSearchPrefill(query);
}
function routeFingerprint(value:Record<string,string>){return JSON.stringify(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)));}
function flightViewFingerprint(value:Record<string,string>){return JSON.stringify([value.flightSearch??'',value.flightStops??'',value.flightSort??'',value.flightAirlineQuery??'']);}
const flightDateFormatter = new Intl.DateTimeFormat('en-US', {weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
function shortFlightResultDate(value?:string){
  const timestamp=Date.parse(`${value??''}T00:00:00Z`);
  return Number.isFinite(timestamp)?flightDateFormatter.format(timestamp):travelDateLabel(value);
}
function prepareFlightDate(criteria:Record<string,string>,prepare:ReturnType<typeof useBackgroundSearch>['prepare']){
  const {fields,party}=submittedFlightDateInput(criteria);
  let input;
  try{input=bookingSearchInput(fields,{product:'FLIGHT',...party});}catch{return;}
  prepare(input);
}
function LiveBookingWorkspace({prefill={},routePrefill,adoptRoute,checkoutConfigured,billingRequired,bookingDifferentTrip,onBookDifferentTrip}:{prefill?:Record<string,string>;routePrefill:Record<string,string>;adoptRoute:(next:Record<string,string>)=>void;checkoutConfigured:boolean;billingRequired:boolean;bookingDifferentTrip:boolean;onBookDifferentTrip:()=>void}){
  const router=useRouter();
  const routeSearch=useSearchParams().toString();
  const {data:checkoutSession}=authClient.useSession();
  const [signInRequired,setSignInRequired]=useState(false);
  const [signInWithoutSelection,setSignInWithoutSelection]=useState(false);
  const [verificationSelection,setVerificationSelection]=useState<Selection|null>(null);
  const [verifiedEmail,setVerifiedEmail]=useState('');
  const [verifiedPhone,setVerifiedPhone]=useState('');
  const [freshSearchRequired,setFreshSearchRequired]=useState(false);
  const [resumeSelection,setResumeSelection]=useState<Selection|null>(null);
  const promoActions=useRef<CheckoutPromoActions>(null);
  const handoffRead=useRef(false),resumeReviewAllowed=useRef(false);
  const [savedHandoff,setSavedHandoff]=useState<BookingHandoff|null>(null);
  const [checkingSelection,setCheckingSelection]=useState<Selection|null>(null);
  const [retryFlightReview,setRetryFlightReview]=useState<Selection|null>(null);
  const [checkingHotelId,setCheckingHotelId]=useState<string|undefined>();
  const handoffFeedbackFocus=useRef<string|null>(null);
  const privateDraft=useRef<{party:string;values:[string,string][]}|null>(null);
  const recovery=useCheckoutRecovery();
  // A single previous checkout the server confirms is still open and unpaid does not block a new
  // search: payment creation compares trips against interrupted checkouts on the server anyway.
  const unpaidResumable=!recovery.checking&&recovery.pendingCount<=1&&Boolean(recovery.status&&(isResumableCheckout(recovery.status)||isResumableHostedCheckout(recovery.status)));
  const recoveryBlocked=recovery.blocked&&!bookingDifferentTrip&&!unpaidResumable;
  const initialProduct:Product=prefill.product==='HOTEL'?'HOTEL':'FLIGHT';
  const initialLegs=searchLegs(prefill.legs);
  const [submittedSearch,setSubmittedSearch]=useState(prefill);
  const submittedSearchRoute=useRef<string|null>(null);
  const [searchPrefill,setSearchPrefill]=useState(prefill);
  const restoredLegs=searchLegs(searchPrefill.legs);
  const [product,setProduct]=useState<Product>(initialProduct);
  const [adults,setAdults]=useState(()=>initialAdults(prefill.adults,initialProduct));
  const [children,setChildren]=useState(()=>Math.min(8,Math.max(0,Number(prefill.children)||0))),[infants,setInfants]=useState(()=>Math.min(initialAdults(prefill.adults),Math.max(0,Number(prefill.infants)||0)));
  const [cabin,setCabin]=useState(()=>['ECONOMY','PREMIUM_ECONOMY','BUSINESS','FIRST'].includes(prefill.cabin)?prefill.cabin:'ECONOMY');
  const [flightJourney,setFlightJourney]=useState<FlightJourney>(initialLegs||prefill.journey==='multi'?'multi-city':prefill.returnDate?'round-trip':'one-way');
  const [returnDateDraft,setReturnDateDraft]=useState(prefill.returnDate??'');
  const [legCount,setLegCount]=useState(initialLegs?.length??2);
  const multiCity=flightJourney==='multi-city';
  const [destinationResolving,setDestinationResolving]=useState(false);
  const [hotelOccupancy,setHotelOccupancy]=useState<DraftHotelRoom[]>(()=>searchRooms(prefill.rooms)??[{adults:initialAdults(prefill.adults,'HOTEL'),childAge:[] as number[]}]);
  const [pendingSearchContext,setPendingSearchContext]=useState<PendingSearch|null>(null);
  const stoppedSearchFocus=useRef(false);

  const [hotelStayContext,setHotelStayContext]=useState<HotelStayContext|null>(null);
  const [uncertainPromoQuote,setUncertainPromoQuote]=useState<string|null>(null);
  const [hotelReviewFailed,setHotelReviewFailed]=useState(false);
  const [busy,setBusy]=useState(false),[activity,setActivity]=useState(''),[message,setMessage]=useState(prefill.searchInvalid==='1'?'This search link is invalid or its dates have passed. Please choose your journey again.':'');
  const [searchValidation,setSearchValidation]=useState(false);
  // Multi-city: which flights (1-based) the browser found incomplete on the last submit attempt.
  const [incompleteLegs,setIncompleteLegs]=useState<number[]>([]);
  const invalidLegs=useRef<Set<number>|null>(null);
  function noteInvalidLeg(event:React.FormEvent<HTMLFormElement>){
    if(product!=='FLIGHT'||!multiCity||!(event.target instanceof Element))return;
    const leg=Number(event.target.closest<HTMLElement>('[data-flight-leg]')?.dataset.flightLeg??1);
    if(!invalidLegs.current){
      invalidLegs.current=new Set();
      requestAnimationFrame(()=>{const legs=[...invalidLegs.current??[]].sort((a,b)=>a-b);invalidLegs.current=null;setIncompleteLegs(legs);});
    }
    invalidLegs.current.add(leg);
  }
  // One route-entry handoff failure, after its alert commits. Never refocus later
  // messages or interrupt a person who has already started using a control.
  useEffect(()=>{
    const expected=handoffFeedbackFocus.current;if(!expected)return;
    if(message!==expected){handoffFeedbackFocus.current=null;return;}
    const frame=requestAnimationFrame(()=>{
      if(handoffFeedbackFocus.current!==expected)return;
      handoffFeedbackFocus.current=null;
      const active=document.activeElement;
      if(active instanceof HTMLElement&&active.matches('input,textarea,select,button,a[href],summary,[contenteditable="true"]'))return;
      const alert=document.querySelector<HTMLElement>('#booking-feedback [role="alert"]');
      alert?.focus({preventScroll:true});alert?.scrollIntoView({behavior:'auto',block:'center'});
    });
    return()=>cancelAnimationFrame(frame);
  },[message]);
  useEffect(()=>{if(busy||!stoppedSearchFocus.current)return;const frame=requestAnimationFrame(()=>{stoppedSearchFocus.current=false;if(document.activeElement!==document.body&&document.activeElement!==document.documentElement)return;const input=searchForm.current?.querySelector<HTMLInputElement>('input:not([type=hidden])');input?.focus();});return()=>cancelAnimationFrame(frame);},[busy]);
  const [results,setResults]=useState<Results|null>(null),[quote,setQuote]=useState<Quote|null>(null);
  const checkoutHistory=useRef<{quote:Quote;searchId:string}|null>(null);
  const checkoutQuoteIds=useRef(new Set<string>());
  const [previousReview,setPreviousReview]=useState<Quote|null>(null);
  const [initialPriceChange,setInitialPriceChange]=useState<(InitialReviewPriceChange&{quoteId:string;estimateBreakdown?:BookingPriceBreakdown})|null>(null);
  const [hasFullSearchResults,setHasFullSearchResults]=useState(false);
  const [searchRecovery,setSearchRecovery]=useState(false);
  const [rooms,setRooms]=useState<{searchId:string;hid:string;name:string;options:HotelOption[];property?:HotelPropertyDetails}|null>(null);
  const [roomView,setRoomView]=useState(false);
  const [selectedRoom,setSelectedRoom]=useState<HotelOption|null>(null);
  const roomReturn=useRef<{trigger:HTMLElement;scrollY:number}|null>(null);
  const [roomsStatus,setRoomsStatus]=useState<'loading'|'ready'|'error'>('ready');
  const [roomsError,setRoomsError]=useState('');
  const [galleryOpen,setGalleryOpen]=useState(false);
  const [snapshotLoading,setSnapshotLoading]=useState(false);
  const [hotelNextCursor,setHotelNextCursor]=useState(prefill.destinationCursor??''),[loadingMoreHotels,setLoadingMoreHotels]=useState(false),[hotelMoreError,setHotelMoreError]=useState('');
  const hotelMoreRequest=useRef<AbortController|null>(null);
  const hotelRequest=useRef<AbortController|null>(null);
  const hotelGeneration=useRef(0);
  const snapshotRead=useRef(false);
  const snapshotController=useRef<AbortController|null>(null);
  const restoreSelectedRate=useRef(false);
  const restoreRoomReturn=useRef(false);
  const restoreFlightResults=useRef(false);
  const flightReturn=useRef<{trigger:HTMLElement;scrollY:number}|null>(null);
  const flightSelectionFocus=useRef<'results'|'review'|null>(null);
  useEffect(()=>{
    if(quote||!results||!restoreFlightResults.current)return;
    const frame=requestAnimationFrame(()=>{restoreFlightResults.current=false;const saved=flightReturn.current;if(saved?.trigger.isConnected){saved.trigger.focus({preventScroll:true});window.scrollTo({top:saved.scrollY,behavior:'auto'});}else{const heading=document.getElementById('flight-results-title');heading?.focus({preventScroll:true});document.getElementById('booking-results')?.scrollIntoView({behavior:'auto',block:'start'});}});
    return()=>cancelAnimationFrame(frame);
  },[quote,results]);
  useEffect(()=>{
    if(!(signInRequired||signInWithoutSelection)||!message||busy)return;
    const frame=requestAnimationFrame(()=>{const heading=document.getElementById('booking-signin-title');heading?.focus({preventScroll:true});heading?.scrollIntoView({behavior:'auto',block:'start'});});
    return()=>cancelAnimationFrame(frame);
  },[signInRequired,signInWithoutSelection,message,busy]);
  function clearReviewSuccessFeedback(){setMessage(current=>current.startsWith('Price and rules updated.')?'':current);}
  function backToFlightResults(){if(!dismissSelectionGate())return;clearReviewSuccessFeedback();if(!hasFullSearchResults){recoverSearch();return;}restoreFlightResults.current=true;setQuote(null);if(!quote)requestAnimationFrame(()=>{restoreFlightResults.current=false;const target=document.getElementById('flight-results-title');target?.focus({preventScroll:true});target?.scrollIntoView({behavior:'auto',block:'start'});});}
  function recoverSearch(){resetSearchForBrowsing();setSearchRecovery(true);}
  function resetSearchForBrowsing(){snapshotController.current?.abort();setSnapshotLoading(false);hotelRequest.current?.abort();++hotelGeneration.current;const recoveryUrl=new URL(window.location.href);for(const key of ['browseSearch','flightSearch','flightStops','flightSort','flightAirlineQuery','stay','gallery','stayStep'])recoveryUrl.searchParams.delete(key);window.history.replaceState(null,'',recoveryUrl.pathname+recoveryUrl.search);setGalleryOpen(false);clearSelectionHandoff();setHasFullSearchResults(false);restoreRoomReturn.current=false;restoreFlightResults.current=false;roomReturn.current=null;flightReturn.current=null;flightSelectionFocus.current=null;setQuote(null);setResults(null);setRooms(null);setRoomView(false);setSelection(null);setSelectedFares({});setSelectedJourney([]);setSelectedRoom(null);setFreshSearchRequired(false);setMessage('');}
  useEffect(()=>{
    if(!searchRecovery)return;
    const frame=requestAnimationFrame(()=>{document.getElementById('booking-search-recovery')?.focus({preventScroll:true});document.getElementById('booking-search-recovery')?.scrollIntoView({behavior:'auto',block:'start'});});
    return()=>cancelAnimationFrame(frame);
  },[searchRecovery]);
  useEffect(()=>{
    if(quote)return;
    const frame=requestAnimationFrame(()=>{
      if(roomView&&rooms){
        if(galleryOpen)return;
        if(restoreSelectedRate.current&&selectedRoom){
          restoreSelectedRate.current=false;
          const rate=document.querySelector<HTMLElement>(`[data-room-option-id="${CSS.escape(selectedRoom.optionId)}"]`);
          if(rate){rate.querySelector<HTMLButtonElement>('button.primary')?.focus({preventScroll:true});rate.scrollIntoView({behavior:'auto',block:'center'});return;}
        }
        const showRates=window.history.state?.hotelSection==='rooms';
        const heading=document.getElementById(showRates?'hotel-room-options-title':'hotel-detail-title');
        heading?.focus({preventScroll:true});
        document.getElementById(showRates?'hotel-room-options':'booking-rooms')?.scrollIntoView({behavior:'auto',block:'start'});
      }
      else if(restoreRoomReturn.current){restoreRoomReturn.current=false;const saved=roomReturn.current;if(saved?.trigger.isConnected){saved.trigger.focus({preventScroll:true});window.scrollTo({top:saved.scrollY,behavior:'auto'});}else {document.getElementById('hotel-results-title')?.focus({preventScroll:true});window.scrollTo({top:readHotelBrowse(results?.searchId??'').scrollY??0,behavior:'auto'});}}
    });
    return()=>cancelAnimationFrame(frame);
  // Rate arrival must not steal focus from gallery or room controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[roomView,rooms?.hid,quote]);
  function backToStays(){if(!dismissSelectionGate())return;clearReviewSuccessFeedback();if(!hasFullSearchResults){recoverSearch();return;}
    if(window.history.state?.hotelEntry==='detail'&&!galleryOpen){window.history.back();return;}
    if(results)window.history.replaceState(null,'',hotelJourneyUrl(results.searchId));
    restoreRoomReturn.current=true;setRoomView(false);setGalleryOpen(false);
  }
  const [selectedFares,setSelectedFares]=useState<Record<string,string>>({}),[activeGroup,setActiveGroup]=useState('');
  const [departureWindows,setDepartureWindows]=useState<FlightDepartureWindow[]>([]),[flightBudget,setFlightBudget]=useState('');
  const [arrivalWindows,setArrivalWindows]=useState<FlightDepartureWindow[]>([]),[bagOnly,setBagOnly]=useState(false),[maxConnection,setMaxConnection]=useState('');
  const [connections,setConnections]=useState<string[]>([]);
  const [sortBy,setSortBy]=useState('price'),[stopFilter,setStopFilter]=useState('ALL');
  const [priceAlertOpener,setPriceAlertOpener]=useState<{searchId:string;scope:string;button:HTMLButtonElement}|null>(null);
  const [airlineFilters,setAirlineFilters]=useState<string[]>([]);
  const [allianceFilters,setAllianceFilters]=useState<FlightAlliance[]>([]);
  const [preferredAirline,setPreferredAirline]=useState('');
  const [airlineQuery,setAirlineQuery]=useState('');
  const [guestErrors,setGuestErrors]=useState<GuestIssue[]>([]);
  const [travellersStep,setTravellersStep]=useState(false);
  const guestErrorFocus=useRef(false);
  const [travellerSummary,setTravellerSummary]=useState<{quoteId:string;names:string[];email:string;phone:string}|null>(null);
  const [selectedJourney,setSelectedJourney]=useState<Flight[]>([]);
  const [providerUnavailable,setProviderUnavailable]=useState(!checkoutConfigured);
  const checkoutLaunch=useRef(0);
  const [extrasPending,setExtrasPending]=useState<false|'saving'|'failed'>(false);
  // TripSafe needs every traveller's date of birth once insurance is added.
  const [insuranceOpted,setInsuranceOpted]=useState(false);
  const [promoRevision,setPromoRevision]=useState(0);
  const [extrasResetNotice,setExtrasResetNotice]=useState(false);
  const [extrasRefreshBlockedQuote,setExtrasRefreshBlockedQuote]=useState<string|null>(null);
  const refreshedContinuation=useRef<{quoteId:string;validate:boolean;pay?:boolean}|null>(null);
  const [receivedReviewWindow,setReceivedReviewWindow]=useState<{quoteId:string;refreshAtSeconds:number}|null>(null);
  const [gstEntered,setGstEntered]=useState(false),[emergencyEntered,setEmergencyEntered]=useState(false);
  const [reviewBase,setReviewBase]=useState(0),[now,setNow]=useState<number|null>(null);
  const [selection,setSelection]=useState<Selection|null>(null),[payment,setPayment]=useState<Payment|null>(null);
  const [paymentUncertain,setPaymentUncertain]=useState(false),[needsReview,setNeedsReview]=useState(false);
  const enteringTravellers=travellersStep||Boolean(payment)||paymentUncertain;
  // Keep a hotel's URL step in line with the screen: review, then guests & payment.
  useEffect(()=>{
    if(quote?.product!=='HOTEL')return;
    const url=new URL(window.location.href),current=url.searchParams.get('stayStep'),next=enteringTravellers?'guests':'review';
    if(!current||current===next)return;
    url.searchParams.set('stayStep',next);window.history.replaceState(window.history.state,'',url.pathname+url.search);
  },[quote,enteringTravellers]);
  const searchForm=useRef<HTMLFormElement>(null),checkoutForm=useRef<HTMLFormElement>(null);
  const searchFocusFrame=useRef<number|null>(null);
  const autoSearchStarted=useRef(false),operation=useRef(0),requestController=useRef<AbortController|null>(null),busyRef=useRef(false);
  const mounted=useRef(true);

  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;operation.current+=1;checkoutLaunch.current+=1;requestController.current?.abort();hotelRequest.current?.abort();snapshotController.current?.abort();hotelMoreRequest.current?.abort();if(searchFocusFrame.current!==null)cancelAnimationFrame(searchFocusFrame.current);};},[]);
  const ownedRoute=useRef<{url:string;state:unknown}>({url:'/book?'+new URLSearchParams(prefill).toString(),state:null});
  const [flightDateTraversal,setFlightDateTraversal]=useState(0);
  useEffect(()=>{
    const restoreDate=(event:PopStateEvent)=>{
      if(event.state?.flightDateSearch)setFlightDateTraversal(revision=>revision+1);
    };
    window.addEventListener('popstate',restoreDate);
    return()=>window.removeEventListener('popstate',restoreDate);
  },[]);
  // Local filter controls update this before replaceState. Only a different
  // incoming view (for example reopening an AI card) reapplies its preferences.
  const flightViewRoute=useRef(flightViewFingerprint(prefill));
  useEffect(()=>{
    const rememberRoute=()=>{
      const {hotelEntry,bookingCheckout,flightDateSearch,flightDateComparison}=window.history.state??{};
      // Keep only our own state; Next must manage its private router tree.
      ownedRoute.current={url:window.location.pathname+window.location.search,state:{...(['detail','gallery','review'].includes(hotelEntry)?{hotelEntry}:{}),...(bookingCheckout?{bookingCheckout}:{}),...(flightDateSearch?{flightDateSearch:true,flightDateComparison:Boolean(flightDateComparison)}:{})}};
    };
    const currentRoute=currentRoutePrefill();
    if(submittedSearchRoute.current===window.location.pathname+window.location.search){rememberRoute();return;}
    // Native property/list/gallery traversal belongs to this loaded snapshot,
    // including the initial restoration while its request is still pending.
    if(currentRoute.flightSearch&&(currentRoute.flightSearch===results?.searchId||(!results&&currentRoute.flightSearch===prefill.flightSearch))){
      rememberRoute();
      const view=flightViewFingerprint(currentRoute);
      if(currentRoute.flightSearch!==results?.searchId||view===flightViewRoute.current||busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
      const timer=setTimeout(()=>{
        if(flightViewFingerprint(currentRoutePrefill())!==view||busyRef.current)return;
        flightViewRoute.current=view;
        setStopFilter(currentRoute.flightStops??'ALL');setSortBy(currentRoute.flightSort??'price');setAirlineQuery(currentRoute.flightAirlineQuery??'');
        setAirlineFilters([]);setAllianceFilters([]);setPreferredAirline('');setDepartureWindows([]);setArrivalWindows([]);setBagOnly(false);setMaxConnection('');setConnections([]);setFlightBudget('');
        setSubmittedSearch(current=>{const next={...current};for(const key of ['flightStops','flightSort','flightAirlineQuery']){delete next[key];if(currentRoute[key])next[key]=currentRoute[key];}return next;});
      },0);
      return()=>clearTimeout(timer);
    }
    if(currentRoute.browseSearch&&(currentRoute.browseSearch===results?.searchId||results?.results.hotels?.some(hotel=>hotel.originSearchId===currentRoute.browseSearch)||(!results&&currentRoute.browseSearch===prefill.browseSearch))){rememberRoute();return;}
    if(routeFingerprint(currentRoute)===routeFingerprint(submittedSearch)){rememberRoute();return;}
    if(currentRoute.selectionKey&&currentRoute.selectionKey===savedHandoff?.key){rememberRoute();return;}
    // A cached server tree is not authority for the current browser entry. Do
    // not remember a mismatching URL: it may be a new Link awaiting its RSC data.
    if(!window.history.state?.flightDateSearch&&routeFingerprint(currentRoute)!==routeFingerprint(routePrefill))return;
    const timer=setTimeout(()=>{
      if(routeFingerprint(currentRoutePrefill())!==routeFingerprint(currentRoute))return;
      if(payment||paymentUncertain||recoveryBlocked||busyRef.current){
        window.history.replaceState(ownedRoute.current.state,'',ownedRoute.current.url);
        if(recoveryBlocked&&!busyRef.current)setMessage('Choose “Book a different trip” to start a new search and keep your previous checkout.');
        else setMessage(payment||paymentUncertain?'Finish checking your current payment before starting a different search.':'Finish or stop the current availability or review request before starting a different search.');
        return;
      }
      // Unmount cleanup invalidates in-flight requests and private drafts. It is
      // deliberate only for a genuine new route, never a same-search traversal.
      adoptRoute(currentRoute);
    },0);
    return()=>clearTimeout(timer);
  },[routeSearch,flightDateTraversal,routePrefill,submittedSearch,results,prefill.browseSearch,prefill.flightSearch,savedHandoff?.key,busy,payment,paymentUncertain,recoveryBlocked,adoptRoute]);
  const propertyContentGeneration=useRef(0);
  const resultSearchId=results?.searchId;
  const propertyContentPending=results?.propertyContentPending===true;
  useEffect(()=>{
    const generation=++propertyContentGeneration.current;
    if(!resultSearchId||!propertyContentPending)return;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    let active=true;
    const isCurrent=()=>active&&propertyContentGeneration.current===generation;
    // Optional static content must never hold up rates or overwrite a newer search.
    void api<{searchId:string;properties:Record<string,HotelPropertyDetails>;propertyContentStatuses?:Record<string,'resolved'|'unavailable'>}>('/api/travel/hotel-content',{searchId:resultSearchId},controller.signal).then(content=>{
      if(!isCurrent())return;
      if(content.searchId!==resultSearchId){
        setResults(current=>isCurrent()&&current?.searchId===resultSearchId?{...current,propertyContentPending:false,propertyContentUnavailable:true,results:{...current.results,hotels:hotelContentUnavailable(current.results.hotels??[],resultSearchId)}}:current);
        return;
      }
      setResults(current=>isCurrent()&&current?.searchId===resultSearchId?{...current,propertyContentPending:false,propertyContentUnavailable:Object.values(content.propertyContentStatuses??{}).includes('unavailable'),results:{...current.results,hotels:current.results.hotels?.map((hotel):Hotel=>hotel.originSearchId&&hotel.originSearchId!==resultSearchId?hotel:({...hotel,propertyContentStatus:content.propertyContentStatuses?(content.propertyContentStatuses[hotel.tjHotelId]??'unavailable'):'resolved',property:content.properties[hotel.tjHotelId]??hotel.property}))}}:current);
    }).catch(()=>{
      if(isCurrent())setResults(current=>isCurrent()&&current?.searchId===resultSearchId?{...current,propertyContentPending:false,propertyContentUnavailable:true,results:{...current.results,hotels:hotelContentUnavailable(current.results.hotels??[],resultSearchId)}}:current);
    }).finally(()=>clearTimeout(timeout));
    return()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[resultSearchId,propertyContentPending]);
  useEffect(()=>{
    if(!resultSearchId||new URLSearchParams(window.location.search).has('stay'))return;
    // The results section is conditional. Scroll only after React has committed it,
    // not from the response callback where a single frame can precede that commit.
    const frame=requestAnimationFrame(()=>{
      if(document.querySelector('.has-inline-flight-search'))window.scrollTo({top:0,behavior:'instant'});
      else document.getElementById('booking-results')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
    });
    return()=>cancelAnimationFrame(frame);
  },[resultSearchId]);
  useEffect(()=>{
    const entry=new URLSearchParams(window.location.search);
    if(entry.has('browseSearch')||entry.has('flightSearch')||entry.get('resumeSelection')==='1'||entry.get('autoSearch')!=='1'||prefill.autoSearch!=='1'||autoSearchStarted.current||recoveryBlocked||paymentUncertain)return;
    const timer=setTimeout(()=>{
      const currentEntry=new URLSearchParams(window.location.search);
      if(currentEntry.has('browseSearch')||currentEntry.has('flightSearch')||autoSearchStarted.current||currentEntry.get('autoSearch')!=='1'||currentEntry.get('resumeSelection')==='1')return;
      autoSearchStarted.current=true;
      const form=searchForm.current;
      if(form?.checkValidity())form.requestSubmit();
    },0);
    return()=>clearTimeout(timer);
  },[prefill.autoSearch,prefill.resumeSelection,recoveryBlocked,paymentUncertain]);
  const reviewedQuoteId=quote?.quoteId;
  const checkoutSummaryRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!reviewedQuoteId||refreshedContinuation.current?.quoteId===reviewedQuoteId)return;
    const frame=requestAnimationFrame(()=>{
      document.getElementById('booking-review-title')?.focus({preventScroll:true});
      document.getElementById('booking-review')?.scrollIntoView({behavior:'instant',block:'start'});
    });
    return()=>cancelAnimationFrame(frame);
  },[reviewedQuoteId]);
  useEffect(()=>{
    const summary=checkoutSummaryRef.current;
    if(!reviewedQuoteId||!summary)return;
    const header = document.querySelector('.travel-navigation');
    // Keep short desktop summaries visible without clipping expanded terms,
    // multiple guests or billing controls in a nested scrolling panel.
    const update=()=>{
      const fits=summary.offsetHeight+(header?.getBoundingClientRect().height??0)+24<=window.innerHeight;
      const wasPinned=summary.hasAttribute('data-fits-viewport')&&window.innerWidth>1000;
      summary.toggleAttribute('data-fits-viewport',fits);
      const active=document.activeElement;
      if(wasPinned&&!fits&&active instanceof HTMLElement&&summary.contains(active))active.scrollIntoView({behavior:'instant',block:'nearest'});
    };
    const observer=new ResizeObserver(update);
    observer.observe(summary);
    if(header)observer.observe(header);
    window.addEventListener('resize',update);
    update();
    return()=>{observer.disconnect();window.removeEventListener('resize',update);};
  },[reviewedQuoteId]);
  useEffect(()=>{
    if(!quote&&!roomView)return;
    const tick=()=>setNow(Date.now());
    const immediate=setTimeout(tick,0);
    const timer=setInterval(tick,1000);
    return()=>{clearTimeout(immediate);clearInterval(timer);};
  },[quote,roomView]);

  const flightInventoryExpiresAt=results?.results.flightInventoryExpiresAt;
  const [visibleFlightInventory,setVisibleFlightInventory]=useState<number|null>(null);
  useEffect(()=>{
    if(typeof flightInventoryExpiresAt!=='number'||!Number.isSafeInteger(flightInventoryExpiresAt))return;
    const expiresAt=flightInventoryExpiresAt;
    const remaining=expiresAt-Date.now();
    if(remaining<=0||remaining>FLIGHT_SEAT_INVENTORY_TTL_MS)return;
    const deadline=performance.now()+remaining;
    const sync=()=>setVisibleFlightInventory(Date.now()<expiresAt&&performance.now()<deadline?expiresAt:null);
    const timer=setTimeout(sync,0);
    const expiry=setTimeout(()=>setVisibleFlightInventory(null),remaining);
    document.addEventListener('visibilitychange',sync);
    return()=>{clearTimeout(timer);clearTimeout(expiry);document.removeEventListener('visibilitychange',sync);};
  },[flightInventoryExpiresAt]);
  const seatInventoryScope=visibleFlightInventory!==null&&visibleFlightInventory===flightInventoryExpiresAt
    ? (Number(submittedSearch.children)>0||Number(submittedSearch.infants)>0?'mixed':'adult-only')
    : undefined;

  useEffect(()=>{
    // Read the actual history URL: Next may restore the previous route tree whose
    // server prefill predates our native replaceState at the sign-in gate.
    const entry=new URLSearchParams(window.location.search);
    if(entry.get('resumeSelection')!=='1'||handoffRead.current)return;
    let recovered=inspectBookingHandoff(null);
    try{recovered=inspectBookingHandoff(JSON.parse(sessionStorage.getItem(BOOKING_HANDOFF_KEY)||'null'),new Date().getTime(),{userId:checkoutSession?.user.id??null,key:entry.get('selectionKey')??undefined});}catch{}
    const timer=setTimeout(()=>{
      handoffRead.current=true;autoSearchStarted.current=true;
      resumeReviewAllowed.current=entry.get('resumeReview')!=='0';
      if(recovered.state!=='ready'){if(recovered.state==='expired')try{sessionStorage.removeItem(BOOKING_HANDOFF_KEY);}catch{}const feedback=recovered.state==='expired'?'Your previous selection has expired. Search again for current availability.':'We couldn’t recover your selection in this tab. Return to the original tab, or search again for current availability.';handoffFeedbackFocus.current=feedback;setMessage(feedback);return;}
      const handoff=recovered.handoff;
      setSavedHandoff(handoff);setProduct(handoff.product);setHasFullSearchResults(false);setResults({searchId:handoff.searchId,results:{}});setSelectedJourney(handoff.flights);setResumeSelection(handoff.selection);
    },0);
    return()=>clearTimeout(timer);
  },[prefill.resumeSelection,checkoutSession?.user.id]);


  useEffect(()=>{
    if(!savedHandoff||hasFullSearchResults||quote||signInRequired)return;
    const frame=requestAnimationFrame(()=>{const panel=document.getElementById('saved-selection-recovery');panel?.focus({preventScroll:true});panel?.scrollIntoView({behavior:'auto',block:'start'});});
    return()=>cancelAnimationFrame(frame);
  },[savedHandoff,hasFullSearchResults,quote,signInRequired]);

  const reviewedRooms=quote?.product==='HOTEL'&&quote.summary?(quote.summary.rooms??[{adults:quote.summary.adults,children:quote.summary.childrenAges?.length??0,childAge:quote.summary.childrenAges??[]}]):hotelOccupancy.map(room=>({...room,children:room.childAge.length}));
  const hotelParty=reviewedRooms.flatMap((room,roomIndex)=>[...Array.from({length:room.adults},()=>({pt:'ADULT',roomIndex})),...Array.from({length:room.children},()=>({pt:'CHILD',roomIndex}))]);
  const party=quote?.product==='HOTEL'?hotelParty.map(person=>person.pt):[...Array.from({length:quote?quote.summary?.adults??0:adults},()=>'ADULT'),...Array.from({length:quote?quote.summary?.children??0:children},()=>'CHILD'),...Array.from({length:quote?quote.summary?.infants??0:infants},()=>'INFANT')];
  function updateTravellerSummary(form:HTMLFormElement){
    if(!quote||!checkoutConfigured)return;
    const values=new FormData(form);
    const read=(name:string)=>String(values.get(name)??'').trim();
    const names=party.map((_,index)=>{
      const name=[read(`first-${index}`),read(`last-${index}`)].filter(Boolean).join(' ');
      return name?[read(`title-${index}`),name].filter(Boolean).join(' '):'';
    });
    const email=read('email'),phone=read('phone');
    setTravellerSummary({quoteId:quote.quoteId,names,email,phone});
  }
  const currentTravellerSummary=travellerSummary?.quoteId===quote?.quoteId?travellerSummary:null;
  useEffect(()=>{if(quote&&results)checkoutHistory.current={quote,searchId:results.searchId};},[quote,results]);
  useEffect(()=>{
    const draft=privateDraft.current,form=checkoutForm.current;
    if(!quote||!form)return;
    if(draft&&draft.party===party.join(',')){
      for(const [name,value] of draft.values){const field=form.elements.namedItem(name);if(field instanceof HTMLInputElement||field instanceof HTMLSelectElement)field.value=value;}
      setGstEntered(Boolean(form.elements.namedItem('gstNumber') instanceof HTMLInputElement&&(form.elements.namedItem('gstNumber') as HTMLInputElement).value.trim()));
      setEmergencyEntered(Boolean(form.elements.namedItem('emergencyName') instanceof HTMLInputElement&&(form.elements.namedItem('emergencyName') as HTMLInputElement).value.trim()));
      privateDraft.current=null;
    }
    const frame=requestAnimationFrame(()=>updateTravellerSummary(form));
    return()=>cancelAnimationFrame(frame);
    // Private values live only in this mounted account workspace, never storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[quote?.quoteId]);
  const focusGuestIssue=useCallback((issue:GuestIssue)=>{
    const field=checkoutForm.current?.elements.namedItem(guestIssueField(issue.path).name);
    const target=field instanceof HTMLElement?field:document.getElementById('traveller-errors');
    if(target){openGuestDetails(target,checkoutForm.current);target.focus({preventScroll:true});target.scrollIntoView({behavior:'auto',block:'center'});}
  },[]);
  useEffect(()=>{
    if(!guestErrorFocus.current||!guestErrors.length)return;
    const frame=requestAnimationFrame(()=>{
      guestErrorFocus.current=false;
      for(const issue of guestErrors){const name=guestIssueField(issue.path).name;const field=checkoutForm.current?.elements.namedItem(name);if(field instanceof HTMLElement)openGuestDetails(field,checkoutForm.current);}
      focusGuestIssue(guestErrors[0]);
    });
    return()=>cancelAnimationFrame(frame);
  },[guestErrors,focusGuestIssue]);
  function showGuestErrors(issues:GuestIssue[]){guestErrorFocus.current=true;setGuestErrors(issues);}
  function fieldIssues(name:string){return guestErrors.filter(issue=>guestIssueField(issue.path).name===name);}
  function fieldProps(name:string,hint?:string){return {id:`guest-${name}`,'aria-invalid':fieldIssues(name).length?true:undefined,'aria-describedby':[hint,fieldIssues(name).length?`guest-error-${name}`:undefined].filter(Boolean).join(' ')||undefined};}
  function fieldError(name:string){const issues=fieldIssues(name);return issues.length?<span className="guest-field-error" id={`guest-error-${name}`} aria-hidden="true">{issues.map(issue=>issue.message).join(' ')}</span>:null;}
  function guestIssueLabel(issue:GuestIssue){const field=guestIssueField(issue.path);return field.index===undefined?field.label:`${quote?.product==='HOTEL'?`Room ${hotelParty[field.index]?.roomIndex+1} · `:''}${party[field.index]==='CHILD'?'Child':party[field.index]==='INFANT'?'Infant':'Adult'} ${field.index+1} · ${field.label}`;}
  // summary is returned by reviewSupplier from the quote's persisted search.
  // Never validate against the editable search form or URL prefill.
  const reviewedSearch:PartySearch|undefined=quote?.summary&&(quote.product==='FLIGHT'&&quote.summary.date?{product:'FLIGHT',date:quote.summary.date,returnDate:quote.summary.returnDate,legs:quote.summary.legs,adults:quote.summary.adults,children:quote.summary.children??0,infants:quote.summary.infants??0}:quote.product==='HOTEL'&&quote.summary.checkIn&&quote.summary.checkOut?{product:'HOTEL',checkIn:quote.summary.checkIn,checkOut:quote.summary.checkOut,adults:quote.summary.adults,childrenAges:quote.summary.childrenAges??[],rooms:quote.summary.rooms}:undefined);
  function checkGuestFields(form:HTMLFormElement){
    if(!quote)return null;
    const values=new FormData(form);
    const guests=guestsFromForm(values,party,quote.product==='HOTEL'?hotelParty.map(person=>person.roomIndex):undefined);
    const issues=guestDetailsIssues(guests,reviewedSearch,quote.review);
    const today=indiaToday();
    const nativeFields=Array.from(form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('.booking-traveller-fields input, .booking-traveller-fields select, .booking-traveller-fields textarea')).filter(field=>field.willValidate);
    for(const field of nativeFields)if(field instanceof HTMLInputElement&&/^dob-\d+$/.test(field.name))field.max=today;
    // Collect native and supplier conditions together, including fields inside closed disclosures.
    for(const issue of guestNativeIssues(nativeFields,today))if(!issues.some(existing=>existing.path===issue.path))issues.push(issue);
    return {guests,issues};
  }
  function validatedGuests(form:HTMLFormElement){
    const checked=checkGuestFields(form);
    if(!checked)return null;
    if(checked.issues.length){showGuestErrors(checked.issues);return null;}
    setGuestErrors([]);
    return checked.guests;
  }
  function updateGuestDetails(form:HTMLFormElement,field:EventTarget){
    updateTravellerSummary(form);
    if(!(field instanceof HTMLInputElement||field instanceof HTMLSelectElement)||!guestErrors.length)return;
    const name=field.name==='phoneCountryCode'?'phone':field.name;
    if(!fieldIssues(name).length)return;
    const checked=checkGuestFields(form);
    if(!checked)return;
    const remaining=checked.issues.filter(issue=>guestIssueField(issue.path).name===name);
    setGuestErrors(current=>{
      const previous=current.filter(issue=>guestIssueField(issue.path).name===name);
      if(previous.length===remaining.length&&previous.every((issue,index)=>issue.message===remaining[index].message&&issue.path===remaining[index].path))return current;
      const first=current.indexOf(previous[0]);
      if(first===-1)return current;
      return [...current.slice(0,first),...remaining,...current.slice(first+1).filter(issue=>guestIssueField(issue.path).name!==name)];
    });
  }
  // Wait for refreshed requirements and restored fields before validating. A
  // price refresh never opens payment and requires a new explicit confirmation.
  useEffect(()=>{
    const pending=refreshedContinuation.current;
    if(busy||!quote||pending?.quoteId!==quote.quoteId)return;
    const timer=setTimeout(()=>{
      if(refreshedContinuation.current!==pending||busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
      refreshedContinuation.current=null;
      const form=checkoutForm.current;if(!form)return;
      updateTravellerSummary(form);
      // Only return to Agree & pay when every detail is already complete.
      const complete=pending.validate&&checkGuestFields(form)?.issues.length===0;
      // A refresh triggered by a click on Agree & pay with the same total and terms
      // carries straight on to payment: the customer already agreed to exactly this.
      // A button labelled as a price refresh never opens payment.
      const pay=form.querySelector<HTMLButtonElement>('button.booking-continue');
      // Not when unsaved extras were just cleared: the customer should see that first.
      if(pending.pay&&complete&&!extrasResetNotice&&previousReview&&refreshedReviewUnchanged(previousReview,quote)&&pay?.type==='submit'&&!pay.disabled){form.requestSubmit(pay);return;}
      requestAnimationFrame(()=>{
        // Changed or incomplete terms demand attention above the form.
        const target=complete&&previousReview&&refreshedReviewUnchanged(previousReview,quote)
          ?form.querySelector<HTMLElement>('.booking-continue')
          :document.getElementById('refreshed-terms-title');
        target?.focus({preventScroll:true});
        target?.scrollIntoView({behavior:'auto',block:target?.classList.contains('booking-continue')?'center':'nearest'});
      });
    },0);
    return()=>clearTimeout(timer);
    // Runs once per completed refresh, using committed fields and requirements.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[quote?.quoteId,busy,payment,paymentUncertain,recoveryBlocked]);
  const savedPhone=bookingPhoneParts(verifiedPhone||checkoutSession?.user.phoneNumber||'');
  const passportRequired=Boolean(quote?.review.conditions?.pcs?.pm||quote?.review.option?.compliance?.passportRequired);
  const expiryRequired=passportRequired||Boolean(quote?.review.conditions?.pcs?.pped);
  const gstRequired=Boolean(quote?.review.conditions?.gst?.igm||['PASSTHROUGH','RESELLER'].includes(quote?.review.option?.compliance?.gstType??''));
  const emergencyRequired=Boolean(quote?.review.conditions?.iecr);
  const flightSummary=quote?.product==='FLIGHT'?quote.summary:undefined;
  const reviewedJourney=flightSummary?.legs?.length?'multi-city':flightSummary?.returnDate?'round-trip':'one-way';
  const flightCriteria=flightSummary?.from&&flightSummary.to&&flightSummary.date
    ? {from:flightSummary.from,to:flightSummary.to,date:flightSummary.date,returnDate:flightSummary.returnDate,legs:flightSummary.legs}
    : undefined;
  const reviewFlights=reviewedJourney==='one-way'&&flightCriteria ? oneWayTrips(selectedJourney,flightCriteria) : selectedJourney;
  const journeyLabel=reviewedJourney==='one-way'?'One way':reviewedJourney==='round-trip'?'Round trip':'Multi-city';
  const cancellationTerms=quote?.review.option?.cancellation??quote?.review.fareRules;
  const hotelRate=hotelRateContent(quote?.review.option?.inclusions??selectedRoom?.inclusions,quote?.review.option?.bookingNotes??selectedRoom?.bookingNotes);
  const reviewedHotelMeal=roomMealLabel({
    mealBasis:quote?.review.option?.mealBasis??selectedRoom?.mealBasis,
    optionType:quote?.review.option?.optionType??selectedRoom?.optionType,
    inclusions:hotelRate.inclusions,
  });
  const selectedHotelMeal=selectedRoom?roomMealLabel(selectedRoom):savedHandoff?.hotel?.mealBasis?.replaceAll('_',' ');
  const hasCancellationTerms=cancellationTerms!==null&&cancellationTerms!==undefined&&(typeof cancellationTerms==='object'?Object.keys(cancellationTerms).length>0:typeof cancellationTerms==='string'?cancellationTerms.trim().length>0:true);
  const cancellationNeedsAttention=quote?.product==='FLIGHT'?!hasFlightCancellationRules(cancellationTerms):!hasCancellationTerms;
  const requiredBookingDetails=[
    passportRequired?'Passport number, nationality and expiry date for every traveller.':expiryRequired?'Passport expiry date for every traveller.':null,
    party.includes('ADULT')&&quote?.review.conditions?.dob?.adobr?'Date of birth for each adult.':null,
    party.includes('CHILD')?'Date of birth for each child.':null,
    party.includes('INFANT')?'Date of birth for each infant.':null,
    party.includes('ADULT')&&quote?.review.conditions?.ipa===true?'PAN for each adult, required by this fare.':party.includes('ADULT')&&quote?.review.option?.compliance?.panRequired===true?'PAN for the primary guest only, required by this room rate.':null,
    gstRequired?'GST number and registered business name.':null,
    emergencyRequired?'Emergency contact name, email address and phone number.':null,
  ].filter((detail):detail is string=>detail!==null);
  // Shown before guest details so nobody fills the form before learning PAN is needed.
  const panNotice=!party.includes('ADULT')?null:quote?.review.conditions?.ipa===true?'PAN required for each adult.':quote?.review.option?.compliance?.panRequired===true?'Primary guest PAN required.':null;
  const remaining=quote&&now!==null?quoteRemaining(quote.expiresAt,now):null;
  const expired=remaining!==null&&remaining<=0;
  // Supplier reviews are short lived. Give a checkout with saved extras enough
  // time for the prepayment fare check and gateway order before starting it.
  // Keep the buffer below one third of the actual supplier review window so
  // short-lived fares can still reach payment after a successful refresh.
  const extrasRefreshAt=!payment&&quote?.product==='FLIGHT'&&quote.savedFlightExtrasCount&&receivedReviewWindow?.quoteId===quote.quoteId?receivedReviewWindow.refreshAtSeconds:0;
  const extrasRefreshSoon=Boolean(!payment&&quote?.product==='FLIGHT'&&quote.savedFlightExtrasCount&&remaining!==null&&remaining<=extrasRefreshAt);
  const priceRefreshNeeded=expired||needsReview||extrasRefreshSoon;
  const refreshUnchanged=Boolean(previousReview&&quote&&refreshedReviewUnchanged(previousReview,quote));
  const groups=useMemo(()=>Object.fromEntries(Object.entries(results?.results.searchResult?.tripInfos??{}).map(([key,flights])=>[key,groupIdenticalFlights(flights)])),[results]);
  const fareGroups=orderedGroups(groups),pairedFares=fareGroups.length>1;
  const shownGroup=fareGroups.includes(activeGroup)?activeGroup:fareGroups[0];
  const airlines=[...new Set((groups[shownGroup]??[]).flatMap(flight=>flight.sI.map(segment=>segment.fD.aI.name)).filter(Boolean))].sort();
  const selectedFare=(group:string)=>groups[group]?.flatMap(flight=>flight.totalPriceList).find(fare=>fare.id===selectedFares[group]);
  const onwardFare=selectedFare('ONWARD');
  const compatibleFare=(fare:FlightFare)=>shownGroup!=='RETURN'||!onwardFare||compatibleReturnPair(onwardFare,fare);
  // Sorting and the budget use the same selectable offers as the visible headline.
  // The original flight retains every offer and ID for comparison and review.
  const comparableFlight=(flight:Flight):Flight=>({...flight,totalPriceList:flight.totalPriceList.filter(compatibleFare)});
  const groupFlights=groups[shownGroup]??[];
  const activeAirlineQuery=preferredAirline||airlineQuery;
  const flightsWithOtherFilters=groupFlights
    .filter(flight=>matchesFlightRefinements(comparableFlight(flight),shownGroup,departureWindows,flightBudget))
    .filter(flight=>matchesArrivalWindows(flight,shownGroup,arrivalWindows)&&matchesMaxConnection(flight,shownGroup,maxConnection)&&(!bagOnly||flightHasCheckedBag(flight,compatibleFare)))
    .filter(flight=>!connections.length||shownGroup==='COMBO'||flightConnectionAirports(flight,shownGroup).some(airport=>connections.includes(airport.code)))
    .filter(flight=>matchesFlightAirlineQuery(flight,activeAirlineQuery))
    .filter(flight=>{
      if(!allianceFilters.length)return true;
      const alliance=flightAlliance(flight);
      return alliance!==undefined&&allianceFilters.includes(alliance);
    })
    .filter(flight=>!airlineFilters.length||flight.sI.some(segment=>airlineFilters.includes(segment.fD.aI.name)));
  const nonstopCount=shownGroup==='COMBO'?0:flightsWithOtherFilters.filter(flight=>matchesFlightStops(flight,shownGroup,'0')).length;
  const filteredFlights=flightsWithOtherFilters.filter(flight=>matchesFlightStops(flight,shownGroup,stopFilter));
  const hasSortMetrics=(metric:(flight:Flight)=>string|number|null)=>filteredFlights.some(flight=>flight.totalPriceList.some(compatibleFare)&&metric(flight)!==null);
  let effectiveSort:FlightSort='price';
  if(sortBy==='duration'&&hasSortMetrics(flight=>journeyMinutes(flight,shownGroup)))effectiveSort='duration';
  if(sortBy==='departure'&&hasSortMetrics(flightDepartureKey))effectiveSort='departure';
  if(sortBy==='arrival'&&shownGroup!=='COMBO'&&hasSortMetrics(flightArrivalKey))effectiveSort='arrival';
  if(sortBy==='best'&&hasSortMetrics(flight=>Number.isFinite(estimatedFare(comparableFlight(flight)))?estimatedFare(comparableFlight(flight)):null))effectiveSort='best';
  const priceOf=(flight:Flight)=>{const fare=estimatedFare(comparableFlight(flight));return Number.isFinite(fare)?fare:null;};
  const lowestVisiblePrice=filteredFlights.reduce<number|null>((low,flight)=>{const fare=flight.totalPriceList.some(compatibleFare)?priceOf(flight):null;return fare!==null&&(low===null||fare<low)?fare:low;},null);
  const shortestVisible=filteredFlights.reduce((low,flight)=>Math.min(low,journeyMinutes(flight,shownGroup)??Infinity),Infinity);
  const compareTime=(left:Flight,right:Flight,key:(flight:Flight)=>string|null)=>{
    const a=key(left),b=key(right);
    if(a===null)return b===null?0:1;
    if(b===null)return -1;
    return a.localeCompare(b);
  };
  const flightRows=filteredFlights.sort((a,b)=>{
    const eligibility=Number(b.totalPriceList.some(compatibleFare))-Number(a.totalPriceList.some(compatibleFare));
    if(eligibility)return eligibility;
    if(effectiveSort==='departure')return compareTime(a,b,flightDepartureKey);
    if(effectiveSort==='arrival')return compareTime(a,b,flightArrivalKey);
    if(effectiveSort==='duration')return (journeyMinutes(a,shownGroup)??Number.MAX_SAFE_INTEGER)-(journeyMinutes(b,shownGroup)??Number.MAX_SAFE_INTEGER);
    if(effectiveSort==='best')return bestFlightScore(priceOf(a),journeyMinutes(a,shownGroup),a.sI.length-1,lowestVisiblePrice??Infinity,shortestVisible)-bestFlightScore(priceOf(b),journeyMinutes(b,shownGroup),b.sI.length-1,lowestVisiblePrice??Infinity,shortestVisible);
    return estimatedFare(comparableFlight(a))-estimatedFare(comparableFlight(b));
  });
  const FLIGHT_PAGE=30,flightListKey=`${results?.searchId}|${shownGroup}|${effectiveSort}|${stopFilter}|${JSON.stringify(airlineFilters)}|${activeAirlineQuery}|${allianceFilters.join(',')}|${departureWindows.join(',')}|${arrivalWindows.join(',')}|${bagOnly}|${maxConnection}|${connections.join(',')}|${flightBudget}`;
  const [flightLimit,setFlightLimit]=useState({key:'',count:FLIGHT_PAGE});
  const flightShown=flightLimit.key===flightListKey?flightLimit.count:FLIGHT_PAGE;
  const visibleFlightRows=flightRows.filter((flight,index)=>index<flightShown||flight.totalPriceList.some(fare=>fare.id===selectedFares[shownGroup]));

  const allSelected=fareGroups.every(group=>selectedFares[group]);
  useEffect(()=>{
    const target=flightSelectionFocus.current;if(!target)return;
    const frame=requestAnimationFrame(()=>{
      flightSelectionFocus.current=null;
      const reviewing=target==='review'&&allSelected;
      const element=document.getElementById(reviewing?'review-selected-journey':'flight-results-title');
      element?.focus({preventScroll:true});
      const context=reviewing?element?.closest<HTMLElement>('.flight-selection-summary'):null;
      if(!context||!element){element?.scrollIntoView({behavior:'instant',block:'start'});return;}
      const header=document.querySelector<HTMLElement>('.travel-navigation');
      const headerBottom=header&&['sticky','fixed'].includes(getComputedStyle(header).position)?header.getBoundingClientRect().bottom:0;
      const top=Math.max(0,headerBottom)+8;
      const bottom=window.innerHeight-8;
      const summaryBounds=context.getBoundingClientRect();
      // Keep both legs and the total in view when they fit. On long itineraries
      // the focused review button and its price stay within the viewport.
      const distance=summaryBounds.height<=bottom-top?summaryBounds.top-top:element.getBoundingClientRect().bottom-bottom;
      window.scrollBy({top:distance,behavior:'instant'});
    });
    return()=>cancelAnimationFrame(frame);
  },[selectedFares,shownGroup,allSelected]);
  const verificationActive=signInRequired||signInWithoutSelection;
  const checkoutStarted=Boolean(quote)||verificationActive||Boolean(busy&&verificationSelection);
  const inlineFlightSearch=product==='FLIGHT'&&hasFullSearchResults&&Boolean(results)&&!checkoutStarted;
  const compactViewport=useSyncExternalStore(subscribeCompactViewport,compactViewportSnapshot,()=>false);
  const compactInlineSearch=inlineFlightSearch&&compactViewport;
  const canWarmSearch=!busy&&!destinationResolving&&!roomView&&!checkoutStarted&&!payment&&!paymentUncertain&&!recoveryBlocked;
  const preloadSearch=Boolean(prefill.date&&!prefill.autoSearch&&!prefill.resumeSelection&&!prefill.flightSearch&&!prefill.browseSearch&&!prefill.searchInvalid);
  const backgroundSearch=useBackgroundSearch({form:searchForm,formKey:JSON.stringify(searchPrefill),enabled:canWarmSearch,editingResults:hasFullSearchResults,preloadOnMount:preloadSearch,read:()=>{
    if(busyRef.current||!searchForm.current||!searchFormIsValid(searchForm.current))return null;
    try{return bookingSearchInput(new FormData(searchForm.current),{product,adults,children,infants,multiCity,legCount,hotelOccupancy});}catch{return null;}
  }});
  const step=checkoutStarted?2:results?1:0;
  const today=indiaToday();
  const timeline=useMemo(()=>flightDateTimeline(submittedSearch,today),[submittedSearch,today]);
  const showTimelineFares=!submittedSearch.returnDate&&!Number(submittedSearch.children)&&!Number(submittedSearch.infants);
  const timelineCalendar=useFareCalendar({
    from:submittedSearch.from??'',to:submittedSearch.to??'',cabin:submittedSearch.cabin||'ECONOMY',
    start:timeline[0]?.date??'',days:timeline.length,anchor:submittedSearch.date,
    enabled:product==='FLIGHT'&&hasFullSearchResults&&!checkoutStarted&&showTimelineFares,
  });
  // A meaningfully cheaper day in the visible strip (both values are per-adult calendar fares).
  const cheaperDay=(()=>{
    if(product!=='FLIGHT'||!showTimelineFares)return null;
    const current=timelineCalendar.days[submittedSearch.date];if(!current)return null;
    let found:{date:string;minor:number;saving:number;criteria:Record<string,string>}|null=null;
    for(const day of timeline){
      if(day.date===submittedSearch.date||!day.search)continue;
      const fare=timelineCalendar.days[day.date];if(!fare)continue;
      const saving=current.minor-fare.minor;
      if(saving>=30000&&saving>=current.minor*0.05&&(!found||fare.minor<found.minor))found={date:day.date,minor:fare.minor,saving,criteria:day.search.criteria};
    }
    return found;
  })();
  const nextFlightDate=useMemo(()=>nearbyFlightSearch(submittedSearch,1,today),[submittedSearch,today]);
  const previousFlightDate=useMemo(()=>nearbyFlightSearch(submittedSearch,-1,today),[submittedSearch,today]);
  const prepareSearch=backgroundSearch.prepare;
  const preparedNearbyDate=useRef(false);
  const dateComparison=useRef<HTMLDetailsElement>(null);
  const restoreDateComparison=useCallback((panel:HTMLDetailsElement|null)=>{
    dateComparison.current=panel;
    if(panel&&window.history.state?.flightDateComparison)panel.open=true;
  },[]);
  function prepareNearbyDate(criteria:Record<string,string>){
    preparedNearbyDate.current=true;
    prepareFlightDate(criteria,prepareSearch);
  }
  useEffect(()=>{
    // Prepare one likely next day after a completed one-way search, including on touch screens.
    if(preparedNearbyDate.current||!canWarmSearch||!hasFullSearchResults||!nextFlightDate||submittedSearch.returnDate)return;
    const timer=setTimeout(()=>{
      if(document.querySelector<HTMLDetailsElement>('#booking-search:not(.has-inline-flight-search)')?.open)return;
      preparedNearbyDate.current=true;
      prepareFlightDate(nextFlightDate.criteria,prepareSearch);
    },600);
    return()=>clearTimeout(timer);
  },[canWarmSearch,hasFullSearchResults,nextFlightDate,submittedSearch.returnDate,prepareSearch]);
  const selectedEstimates=selectedJourney.map(estimatedFare);
  const selectedEstimate=hasFullSearchResults?(product==='HOTEL'
    ?(selectedRoom&&Number.isFinite(selectedRoom.pricing.totalPrice)&&selectedRoom.pricing.totalPrice>0?Math.round(selectedRoom.pricing.totalPrice*100):null)
    :(selectedEstimates.length&&selectedEstimates.every(Number.isFinite)?selectedEstimates.reduce((total,value)=>total+value,0):null)):null;
  const summaryTitle=quote?.product==='HOTEL'?quote.hotelName||'Your selected stay'
    :quote?.summary?.legs?.length?quote.summary.legs.map(leg=>`${leg.from} → ${leg.to}`).join(' · ')
    :quote?.summary?.from&&quote.summary.to?`${quote.summary.from} → ${quote.summary.to}`
    :quote?'Your selected flight':product==='HOTEL'?'A stay that suits you':'Your next journey';

  function clearFlightViewFields(keys=['flightStops','flightSort','flightAirlineQuery']){
    const url=new URL(window.location.href);for(const key of keys)url.searchParams.delete(key);
    flightViewRoute.current=flightViewFingerprint(bookingSearchPrefill(Object.fromEntries(url.searchParams)));
    if(url.href!==window.location.href)window.history.replaceState(window.history.state,'',url.pathname+url.search);
    setSubmittedSearch(current=>{const next={...current};for(const key of keys)delete next[key];return next;});
  }
  function changeFlightCarriers(values:string[]){setAirlineFilters(values);setPreferredAirline('');setAirlineQuery('');clearFlightViewFields(['flightAirlineQuery']);}
  function changePreferredAirline(value:string){changeFlightCarriers([]);setPreferredAirline(value);}
  function changeFlightJourney(journey:FlightJourney){
    setFlightJourney(journey);
    if(journey!=='round-trip')setReturnDateDraft('');
  }
  function changeFlightStops(value:string){setStopFilter(value);clearFlightViewFields(['flightStops']);}
  function changeFlightSort(value:string){setSortBy(value);clearFlightViewFields(['flightSort']);}
  const flightFilterProps={
    group:shownGroup,airlines,airlineFilters,airlineQuery:activeAirlineQuery,onAirlines:changeFlightCarriers,
    allianceFilters,onAlliances:setAllianceFilters,
    stops:stopFilter,onStops:changeFlightStops,departureWindows,onDeparture:setDepartureWindows,connections,onConnections:setConnections,
    arrivalWindows,onArrival:setArrivalWindows,bagOnly,onBagOnly:setBagOnly,maxConnection,onMaxConnection:setMaxConnection,
    budget:flightBudget,onBudget:setFlightBudget,count:flightRows.length,nonstopCount,disabled:busy,
  };
  function resetFlightGroupRefinements(){setStopFilter(submittedSearch.flightStops??'ALL');setAirlineFilters([]);setAllianceFilters([]);setAirlineQuery(submittedSearch.flightAirlineQuery??'');setDepartureWindows([]);setArrivalWindows([]);setBagOnly(false);setMaxConnection('');setConnections([]);setFlightBudget('');}
  function changeFlightGroup(group:string){
    if(busyRef.current)return;
    if(group===shownGroup){
      focusFlightResults();
      return;
    }
    flightSelectionFocus.current='results';
    setActiveGroup(group);
    resetFlightGroupRefinements();
  }
  function focusFlightResults(){
    const heading=document.getElementById('flight-results-title');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({behavior:'instant',block:'start'});
  }
  function editFlightSearch(){
    const panel=document.getElementById('booking-search');
    if(!(panel instanceof HTMLDetailsElement))return;
    panel.open=true;
    panel.scrollIntoView({behavior:'instant',block:'start'});
    const date=searchForm.current?.querySelector<HTMLInputElement>('input[name="date"]');
    date?.focus({preventScroll:true});
    date?.scrollIntoView({behavior:'instant',block:'nearest'});
  }
  function showMoreFlights(){
    const firstNewIndex=flightRows.findIndex((flight,index)=>index>=flightShown&&!visibleFlightRows.includes(flight));
    setFlightLimit({key:flightListKey,count:flightShown+FLIGHT_PAGE});
    if(firstNewIndex<0)return;
    requestAnimationFrame(()=>{
      const cards=document.querySelectorAll('#booking-results .flight-shopping-list > .live-flight-card');
      const nextFare=cards.item(firstNewIndex)?.querySelector<HTMLButtonElement>('.fare-comparison-trigger');
      nextFare?.focus({preventScroll:true});
      nextFare?.scrollIntoView({behavior:'instant',block:'nearest'});
    });
  }
  function begin(label:string){
    if(busyRef.current)return null;
    stoppedSearchFocus.current=false;busyRef.current=true;setBusy(true);setActivity(label);setMessage('');setSearchValidation(false);setRetryFlightReview(null);
    const id=++operation.current;
    requestController.current?.abort();
    const controller=new AbortController();requestController.current=controller;
    return {id,signal:controller.signal};
  }
  function stopAvailabilitySearch(){
    if(!busyRef.current||activity!=='Finding available journeys')return;
    ++operation.current;requestController.current?.abort();requestController.current=null;busyRef.current=false;stoppedSearchFocus.current=true;setBusy(false);setActivity('');setMessage('Search stopped on this page. Your details are kept; edit them or search again.');
  }
  function focusOpenedSearch(panel:HTMLDetailsElement){
    if(searchFocusFrame.current!==null){cancelAnimationFrame(searchFocusFrame.current);searchFocusFrame.current=null;}
    if(!panel.open||!results||quote||inlineFlightSearch)return;
    const origin=document.activeElement;
    const summary=panel.querySelector(':scope > summary');
    // Native toggle is deferred: never override a field the customer has already chosen.
    if(origin!==summary&&origin!==document.body&&origin!==document.documentElement)return;
    searchFocusFrame.current=requestAnimationFrame(()=>{
      searchFocusFrame.current=null;
      if(!mounted.current||!panel.isConnected||!panel.open||document.activeElement!==origin)return;
      panel.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
      searchForm.current?.querySelector<HTMLInputElement>(product==='HOTEL'?'input[name="city"]':'input:not([type=hidden])')?.focus({preventScroll:true});
    });
  }
  function editHotelSearch(field:'city'|'date'){
    const form=searchForm.current;
    const panel=form?.closest('details');
    if(!panel||panel.hidden)return;
    panel.open=true;
    form?.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus({preventScroll:true});
    panel.scrollIntoView({behavior:'auto',block:'start'});
  }
  function current(id:number){return mounted.current&&operation.current===id;}
  function savePrivateDraft(){
    const form=checkoutForm.current;
    const fields=form?.querySelector<HTMLFieldSetElement>('#booking-traveller-details');
    if(!form||!fields)return;
    const partyKey=party.join(',');
    if(fields.hidden){
      const email=form.elements.namedItem('email');
      if(quote?.product!=='FLIGHT'||!(email instanceof HTMLInputElement)||!email.getClientRects().length||email.matches(':disabled'))return;
      const saved=privateDraft.current;
      const values=new Map(saved?.party===partyKey?saved.values:[]);
      values.set('email',email.value);
      privateDraft.current={party:partyKey,values:[...values]};
      return;
    }
    if(fields.disabled)return;
    privateDraft.current={party:partyKey,values:Array.from(new FormData(form).entries()).filter((entry):entry is [string,string]=>typeof entry[1]==='string'&&entry[0]!=='consent')};
  }
  function checkoutHistoryState(nextQuote:Quote){
    return {...(nextQuote.product==='HOTEL'?{hotelEntry:'review'}:{}),bookingCheckout:{quoteId:nextQuote.quoteId}};
  }
  function changeSelection(){
    if(busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
    clearReviewSuccessFeedback();savePrivateDraft();setQuote(null);setExtrasPending(false);
    const stage=window.history.state?.bookingCheckout;
    if(product==='HOTEL'&&rooms&&hasFullSearchResults){
      restoreSelectedRate.current=true;setRoomView(true);
      if(stage||window.history.state?.hotelEntry==='review')window.history.back();
      else window.history.replaceState(null,'',hotelJourneyUrl(rooms.searchId,rooms.hid));
    }else{
      backToFlightResults();
      if(stage&&hasFullSearchResults)window.history.back();
    }
  }
  function finish(id:number){if(current(id)){busyRef.current=false;setBusy(false);setActivity('');setCheckingSelection(null);setCheckingHotelId(undefined);}}
  function report(error:unknown,id:number){if(current(id)){if(error instanceof BookingApiError&&[404,409].includes(error.status)&&/search.*(expired|no longer available)|expired.*search/i.test(error.message))setFreshSearchRequired(true);setMessage(error instanceof Error?error.message:'This request could not be completed.');scrollToSection('booking-feedback');}}
  function selectionReturnUrl(handoff=savedHandoff,review=true){
    const criteria={...submittedSearch,resumeSelection:'1',resumeReview:review?'1':'0',...(handoff?.key?{selectionKey:handoff.key}:{})};
    // Keep returnTo within its allowlisted size even for a large multi-city search.
    return bookingSearchUrl(criteria)??('/book?'+new URLSearchParams({product,resumeSelection:'1',resumeReview:review?'1':'0',...(handoff?.key?{selectionKey:handoff.key}:{})}).toString());
  }
  function clearSelectionHandoff(resetRoute=true){
    setSignInWithoutSelection(false);setSignInRequired(false);setVerificationSelection(null);setResumeSelection(null);setSavedHandoff(null);
    try{sessionStorage.removeItem(BOOKING_HANDOFF_KEY);}catch{}
    if(!resetRoute)return;
    const url=new URL(window.location.href);
    const keys=['resumeSelection','resumeReview','selectionKey','autoSearch'];
    const state=window.history.state;
    if(keys.some(key=>url.searchParams.has(key))||state?.bookingCheckout||state?.hotelEntry||state?.flightDateSearch){
      for(const key of keys)url.searchParams.delete(key);
      window.history.replaceState(null,'',url.pathname+url.search);
    }
  }
  /** An explicit return to browsing abandons the pending selection, not an
   * actual Sign in navigation. Never clear or restart an uncertain checkout. */
  function dismissSelectionGate(){
    if(payment||paymentUncertain||recoveryBlocked)return false;
    if(checkingSelection){++operation.current;requestController.current?.abort();busyRef.current=false;setBusy(false);setActivity('');setCheckingSelection(null);}
    if(signInRequired||signInWithoutSelection||savedHandoff){resumeReviewAllowed.current=false;clearSelectionHandoff();setMessage('');setSelection(null);setPreviousReview(null);}
    return true;
  }
  function returnToRoomOptions(){
    if(!dismissSelectionGate())return;
    if(!hasFullSearchResults||!rooms){recoverSearch();return;}
    setRoomView(true);window.history.replaceState(null,'',hotelJourneyUrl(rooms.searchId,rooms.hid));
    requestAnimationFrame(()=>{const selected=selectedRoom?document.querySelector<HTMLElement>(`[data-room-option-id="${CSS.escape(selectedRoom.optionId)}"] button.primary`):null;const target=selected??document.getElementById('hotel-room-options-title');target?.focus({preventScroll:true});target?.scrollIntoView({behavior:'auto',block:'center'});});
  }
  function switchProduct(next:Product){
    if(busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
    backgroundSearch.pause();invalidateBackgroundSearch();
    // A permitted product change supersedes asynchronous hotel browsing, but never
    // bypasses an in-flight checkout or uncertain-payment guard above.
    ++operation.current;snapshotController.current?.abort();hotelRequest.current?.abort();++hotelGeneration.current;
    setSnapshotLoading(false);setGalleryOpen(false);setRoomsStatus('ready');setRoomsError('');
    const url=new URL(window.location.href);for(const key of ['browseSearch','flightSearch','flightStops','flightSort','flightAirlineQuery','stay','gallery','stayStep'])url.searchParams.delete(key);url.searchParams.set('product',next);window.history.replaceState(null,'',url.pathname+url.search);
    clearSelectionHandoff();checkoutHistory.current=null;setHasFullSearchResults(false);setSearchRecovery(false);restoreRoomReturn.current=false;restoreFlightResults.current=false;privateDraft.current=null;setProduct(next);setAirlineQuery('');setPreferredAirline('');setAllianceFilters([]);setResults(null);setQuote(null);setRooms(null);setRoomView(false);setSelectedFares({});setMessage('');setSelection(null);setExtrasPending(false);
  }
  async function search(form:HTMLFormElement|null,dateSearch?:Record<string,string>){
    if((!form&&!dateSearch)||(product==='HOTEL'&&destinationResolving)||payment||paymentUncertain||recoveryBlocked)return;
    const nearby=dateSearch?submittedFlightDateInput(dateSearch):null;
    const fields=nearby?.fields??new FormData(form!);
    const party=nearby?.party??{adults,children,infants};
    const isMultiCitySearch=!nearby&&multiCity;
    backgroundSearch.pause();
    const task=begin('Finding available journeys');if(!task)return;snapshotController.current?.abort();setSnapshotLoading(false);if(!nearby){clearFlightViewFields();setAirlineQuery('');}hotelMoreRequest.current?.abort();setLoadingMoreHotels(false);setHotelMoreError('');privateDraft.current=null;checkoutHistory.current=null;setFreshSearchRequired(false);
    let validating=true;
    try{
      const date=normalizeBookingDate(String(fields.get('date')??''));
      if(date<indiaToday())throw Error('Choose today or a future travel date.');
      const origin=String(fields.get('from')??'').toUpperCase(),destination=String(fields.get('to')??'').toUpperCase();
      const returnDate=normalizeBookingDate(String(fields.get('returnDate')??''));
      if(fields.get('returnDate')&&!returnDate)throw Error('Enter a valid return date (DD/MM/YYYY).');
      if(product==='FLIGHT'&&origin===destination)throw Error('Choose different departure and arrival airports.');
      if(product==='FLIGHT'&&(party.adults+party.children>9||party.infants>party.adults))throw Error('Adults and children must total nine or fewer. Each infant needs an adult.');
      if(product==='FLIGHT'&&!isMultiCitySearch&&returnDate&&returnDate<date)throw Error('Your return date cannot be before departure.');
      const end=normalizeBookingDate(String(fields.get('end')??''));
      if(product==='HOTEL'&&end<=date)throw Error('Check-out must be after check-in.');
      const legs=[{from:origin,to:destination,date},...Array.from({length:legCount-1},(_,i)=>({from:String(fields.get(`leg-from-${i+1}`)).toUpperCase(),to:String(fields.get(`leg-to-${i+1}`)).toUpperCase(),date:normalizeBookingDate(String(fields.get(`leg-date-${i+1}`)??''))}))];
      if(product==='FLIGHT'&&isMultiCitySearch){
        const same=legs.findIndex(leg=>leg.from===leg.to);
        if(same>=0)throw Error(`Flight ${same+1}: choose different departure and arrival airports.`);
        const early=legs.findIndex((leg,index)=>index>0&&leg.date<legs[index-1].date);
        if(early>0)throw Error(`Flight ${early+1} departs before flight ${early}. Choose the same day or later.`);
      }
      const completeRooms=product==='HOTEL'?completeHotelRooms(hotelOccupancy):[];
      const numberOfGuests=completeRooms.reduce((sum,room)=>sum+room.adults+room.childAge.length,0);
      const travellerCount=party.adults+party.children+party.infants;
      const lastDate=product==='HOTEL'?end:returnDate;
      const displayDates=`${travelDateLabel(date)}${lastDate?` – ${travelDateLabel(lastDate)}`:''}`;
      const needsMapping=product==='HOTEL'&&!parseHotelIds(String(fields.get('hotelIds')??'')).length;
      const context:PendingSearch=product==='FLIGHT'?{
        title:isMultiCitySearch?legs.map(leg=>`${leg.from} → ${leg.to}`).join(' · '):`${origin} → ${destination}`,
        detail:`${displayDates} · ${travellerCount} traveller${travellerCount===1?'':'s'} · ${String(fields.get('cabin')||'Economy').replaceAll('_',' ').toLowerCase().replace(/^./,letter=>letter.toUpperCase())}`,
        phase:'availability',
        ...(nearby&&{departureDate:date}),
      }:{
        title:String(fields.get('city')||'Your selected destination'),
        detail:`${displayDates} · ${completeRooms.length} room${completeRooms.length===1?'':'s'} · ${numberOfGuests} guest${numberOfGuests===1?'':'s'}`,
        phase:needsMapping?'destination':'availability',
      };
      setPendingSearchContext(context);
      if(!nearby)requestAnimationFrame(()=>{if(!current(task.id)||!busyRef.current)return;const pending=document.getElementById('booking-pending');if(!pending)return;// Keep the site header in view while the search runs.
const top=pending.getBoundingClientRect().top+window.scrollY;window.scrollTo({top:top<window.innerHeight*0.6?0:Math.max(0,top-96),behavior:'auto'});});
      if(needsMapping){
        const regionId=String(fields.get('regionId')??'');let cursor=String(fields.get('destinationCursor')??'');
        if(!regionId||!cursor)throw Error('Choose a destination from the suggestions before searching for stays.');
        for(let attempt=0;attempt<5&&cursor;attempt++){
          const page=await api<{hotelIds:string[];nextCursor:string|null}>('/api/travel/destination-hotels',{regionId,cursor},task.signal);
          if(!current(task.id))return;
          fields.set('hotelIds',page.hotelIds.join(','));fields.set('destinationCursor',page.nextCursor??'');
          if(page.hotelIds.length)break;
          cursor=page.nextCursor??'';
          const cursorField=form?.elements.namedItem('destinationCursor');if(cursorField instanceof HTMLInputElement)cursorField.value=cursor;
        }
        if(!parseHotelIds(String(fields.get('hotelIds')??'')).length)throw Error(cursor?'No stays in these destination batches. Search again to check the next available batch.':'No hotels were found for this destination. Choose another destination.');
        setPendingSearchContext({...context,phase:'availability'});
      }
      const input=bookingSearchInput(fields,{product,...party,multiCity:isMultiCitySearch,legCount,hotelOccupancy});
      const flightCriteria=product==='FLIGHT'?dateSearch??{product,from:origin,to:destination,date,adults:String(adults),children:String(children),infants:String(infants),cabin:String(fields.get('cabin')),...(isMultiCitySearch?{legs:JSON.stringify(legs)}:returnDate?{returnDate}:{})}:null;
      // The inline results form unmounts during a new search. Keep its validated draft
      // in the form even if availability fails. The URL still commits only on success.
      if(flightCriteria&&!nearby&&hasFullSearchResults)setSearchPrefill(flightCriteria);
      const dateTraversal=Boolean(nearby||window.history.state?.flightDateSearch);
      validating=false;setSearchValidation(false);snapshotController.current?.abort();setSnapshotLoading(false);hotelRequest.current?.abort();++hotelGeneration.current;setGalleryOpen(false);clearSelectionHandoff(!dateTraversal);setSearchRecovery(false);restoreRoomReturn.current=false;restoreFlightResults.current=false;
      if(!nearby){setHasFullSearchResults(false);setResults(null);setSelectedFares({});}
      setQuote(null);setRooms(null);setRoomView(false);setSelection(null);setPayment(null);setPaymentUncertain(false);setNeedsReview(false);
      const data=await api<Results>('/api/travel/search',input,task.signal,takeBackgroundSearchHeaders(input));
      if(current(task.id)){
        setSelectedFares({});setSortBy('price');setStopFilter('ALL');setAirlineFilters([]);setAllianceFilters([]);setAirlineQuery('');setDepartureWindows([]);setArrivalWindows([]);setBagOnly(false);setMaxConnection('');setConnections([]);setFlightBudget('');
        // Commit only successful submitted criteria, never an unsubmitted edit or checkout fields.
        const criteria:Record<string,string>=flightCriteria??{product,city:String(fields.get('city')??''),hotelIds:String(fields.get('hotelIds')??''),date,end,adults:String(hotelOccupancy[0].adults),rooms:JSON.stringify(hotelOccupancy),nationality:String(fields.get('nationality')),regionId:String(fields.get('regionId')??''),destinationCursor:String(fields.get('destinationCursor')??'')};
        if(product==='HOTEL')setHotelNextCursor(criteria.destinationCursor);
        const autoSearch=prefill.autoSearch==='1'||window.history.state?.flightDateSearch;
        const committedSearch=submittedBookingSearch(autoSearch?{...criteria,autoSearch:'1'}:criteria);
        const searchUrl=committedSearch.shareable?committedSearch.url:null;
        setSubmittedSearch(committedSearch.criteria);submittedSearchRoute.current=committedSearch.url;
        if(nearby){
          const previous=submittedBookingSearch({...submittedSearch,autoSearch:'1'});
          const dateHistory={flightDateSearch:true,flightDateComparison:dateComparison.current?.open??false};
          const previousUrl=previous.url===window.location.pathname+window.location.search?undefined:previous.url;
          window.history.replaceState(dateHistory,'',previousUrl);
          window.history.pushState(dateHistory,'',committedSearch.url);
          setAdults(party.adults);setChildren(party.children);setInfants(party.infants);setCabin(criteria.cabin);
          setFlightJourney(criteria.returnDate?'round-trip':'one-way');setReturnDateDraft(criteria.returnDate??'');
          setSearchPrefill(committedSearch.criteria);
        }else{
          const currentDateEntry=product==='FLIGHT'&&window.history.state?.flightDateSearch;
          const dateHistory=currentDateEntry?{flightDateSearch:true,flightDateComparison:Boolean(window.history.state?.flightDateComparison)}:null;
          const nextUrl=committedSearch.url===window.location.pathname+window.location.search?undefined:committedSearch.url;
          window.history.replaceState(dateHistory,'',nextUrl);
          if(flightCriteria||needsMapping)setSearchPrefill(committedSearch.criteria);
        }
        if(!searchUrl)setMessage('Your search is ready. This large search cannot be saved in a link; after refreshing or signing in, choose your search again.');
        setHotelStayContext(product === 'HOTEL' ? {
          checkIn: date,
          checkOut: end,
          rooms: completeRooms.length,
          guests: numberOfGuests,
        } : null);
        setHasFullSearchResults(true);
        setResults(data);
        setActiveGroup(orderedGroups(data.results.searchResult?.tripInfos ?? {})[0] ?? '');
      }
    }catch(error){if(current(task.id)){setSearchValidation(validating);if(product==='HOTEL'&&fields.get('regionId'))setSearchPrefill(current=>({...current,city:String(fields.get('city')??''),hotelIds:String(fields.get('hotelIds')??''),regionId:String(fields.get('regionId')??''),destinationCursor:String(fields.get('destinationCursor')??''),date:normalizeBookingDate(String(fields.get('date')??'')),end:normalizeBookingDate(String(fields.get('end')??'')),nationality:String(fields.get('nationality')??'106')}));}report(error,task.id);}finally{finish(task.id);}
  }
  async function review(nextSelection:Selection,renew=false,validateAfterRefresh=false,removeFlightExtras=false,continueToPay=false){
    if(busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
    if(!hasFullSearchResults&&savedHandoff){
      const restored=inspectBookingHandoff(savedHandoff,new Date().getTime(),{userId:checkoutSession?.user.id??null,key:savedHandoff.key});
      if(restored.state!=='ready'){clearSelectionHandoff();setResults(null);setFreshSearchRequired(true);setMessage(restored.state==='expired'?'Your previous selection has expired. Search again for current availability.':'We couldn’t recover this selection for your current account. Search again for current availability.');scrollToSection('booking-feedback');return;}
    }
    const reviewSearchId=product==='HOTEL'&&rooms&&rooms.hid===nextSelection.hid?rooms.searchId:results?.searchId;
    const resetDraftExtras=renew&&Boolean(extrasPending);
    const previousQuoteId=renew&&quote?.product==='FLIGHT'?quote.quoteId:undefined;
    if(renew)savePrivateDraft();
    refreshedContinuation.current=null;
    const task=begin(renew?'Checking the latest price and rules':'Checking your fare and availability');if(!task)return;
    setHotelReviewFailed(false);setSignInRequired(false);setSignInWithoutSelection(false);setResumeSelection(null);setCheckingSelection(nextSelection);
    if(!renew&&document.activeElement instanceof HTMLElement&&!document.activeElement.closest('.flight-fares-dialog')&&document.getElementById('booking-results')?.contains(document.activeElement))flightReturn.current={trigger:document.activeElement,scrollY:window.scrollY};
    const chosenFlights=selectedFlightsInJourneyOrder(groups,nextSelection.priceIds);
    if(chosenFlights.length)setSelectedJourney(chosenFlights.map(flight=>({...flight,totalPriceList:flight.totalPriceList.filter(fare=>nextSelection.priceIds?.includes(fare.id))})));
    const room=rooms?.options.find(option=>option.optionId===nextSelection.optionId);if(room)setSelectedRoom(room);
    const selectedEstimate=renew?null:product==='FLIGHT'?selectedFlightEstimate(groups,nextSelection.priceIds):rooms?.hid===nextSelection.hid?selectedHotelEstimate(room):null;
    const deadline = new AbortController();
    const timeout = setTimeout(() => deadline.abort(), 20_000);
    try{
      const value=await api<Quote>('/api/travel/review',{searchId:reviewSearchId,...nextSelection,...(previousQuoteId?{previousQuoteId}:{}),...(removeFlightExtras?{removeFlightExtras:true}:{})},AbortSignal.any([task.signal,deadline.signal]));
      if(current(task.id)){
        setReceivedReviewWindow({quoteId:value.quoteId,refreshAtSeconds:Math.min(60,Math.floor(quoteRemaining(value.expiresAt,new Date().getTime())/3))});
        refreshedContinuation.current=renew?{quoteId:value.quoteId,validate:validateAfterRefresh,pay:continueToPay}:null;
        if(!renew){checkoutQuoteIds.current.clear();setTravellersStep(false);}
        checkoutQuoteIds.current.add(value.quoteId);
        setExtrasRefreshBlockedQuote(null);
        setExtrasResetNotice(resetDraftExtras);
        const priceChange=renew||value.product!==product?null:initialReviewPriceChange(selectedEstimate,value.totalMinor);
        setInitialPriceChange(priceChange?{...priceChange,quoteId:value.quoteId,estimateBreakdown:room?.priceBreakdown}:null);
        setPreviousReview(renew?quote:null);setGuestErrors([]);setQuote(value);setSelection(nextSelection);clearSelectionHandoff();setReviewBase(value.baseTotalMinor??value.totalMinor);setNow(null);setExtrasPending(false);setPayment(null);setPaymentUncertain(false);setNeedsReview(false);
        checkoutHistory.current=results?{quote:value,searchId:results.searchId}:null;
        let checkoutUrl=product==='HOTEL'&&results&&nextSelection.hid?hotelJourneyUrl(reviewSearchId??results.searchId,nextSelection.hid,false,true):window.location.pathname+window.location.search;
        if(product==='FLIGHT'&&results){
          const handoff=parseBookingHandoff({version:1,savedAt:savedHandoff?.savedAt??new Date().getTime(),key:renew&&savedHandoff?.searchId===results.searchId?savedHandoff.key:crypto.randomUUID(),...(checkoutSession?.user.id?{ownerId:checkoutSession.user.id}:{}),product,searchId:results.searchId,selection:nextSelection,flights:chosenFlights.map(flight=>({...flight,totalPriceList:flight.totalPriceList.filter(fare=>nextSelection.priceIds?.includes(fare.id))}))});
          if(handoff)try{sessionStorage.setItem(BOOKING_HANDOFF_KEY,JSON.stringify(handoff));setSavedHandoff(handoff);handoffRead.current=true;checkoutUrl=selectionReturnUrl(handoff,false);}catch{}
        }
        window.history[renew?'replaceState':'pushState'](checkoutHistoryState(value),'',checkoutUrl);
        if(!renew){setGstEntered(false);setEmergencyEntered(false);}
        if(renew)setMessage('Price and rules updated. Your traveller details are kept. Review the latest total before choosing Agree & pay.');
      }
    }catch(error){
      if(current(task.id)&&previousQuoteId&&error instanceof BookingApiError&&error.code==='FLIGHT_EXTRAS_REFRESH'&&!removeFlightExtras){
        // The airline no longer offers the saved extras on the refreshed fare.
        // Refresh once without them; the new total is shown before payment.
        setExtrasRefreshBlockedQuote(previousQuoteId);
        setTimeout(()=>{if(mounted.current)void review(nextSelection,true,false,true);},0);
      }else if(current(task.id)&&previousQuoteId&&error instanceof BookingApiError&&error.code==='FLIGHT_EXTRAS_REFRESH'){
        setExtrasRefreshBlockedQuote(previousQuoteId);
        setNeedsReview(true);
        report(error,task.id);
      }else if(current(task.id)&&(deadline.signal.aborted||(error instanceof BookingApiError&&error.status===504))){
        if(product==='FLIGHT'&&!renew)setRetryFlightReview(nextSelection);
        if(product==='HOTEL'&&!renew)setHotelReviewFailed(true);
        report(new Error(renew?'Checking the latest price took too long. Your details are kept. Try refreshing the price again.':product==='FLIGHT'?'This fare check took too long. Try again or choose another fare. No payment was started.':'This room check took too long. No payment was started.'),task.id);
      }else if(current(task.id)&&error instanceof BookingApiError&&(error.status===401||(error.status===403&&error.message==='Verify your email before continuing.'))&&results){
        const flights=chosenFlights.length?chosenFlights.map(flight=>({...flight,totalPriceList:flight.totalPriceList.filter(fare=>nextSelection.priceIds?.includes(fare.id))})):selectedJourney;
        const prior=savedHandoff?.searchId===reviewSearchId?savedHandoff:null;
        const sameSelection=prior&&JSON.stringify(prior.selection)===JSON.stringify(nextSelection);
        const handoff=parseBookingHandoff({version:1,savedAt:prior?.savedAt??new Date().getTime(),key:(sameSelection?prior?.key:undefined)??crypto.randomUUID(),...(checkoutSession?.user.id?{ownerId:checkoutSession.user.id}:{}),product,searchId:reviewSearchId,selection:nextSelection,flights,...(product==='HOTEL'?{hotel:rooms?{name:rooms.name,roomLabel:hotelRoomLabel({roomInfo:room?.roomInfo??[]}),mealBasis:room?roomMealLabel(room):undefined}:prior?.hotel}:{})});
        // The mounted checkout keeps the complete search and selection. Storage
        // is only a public-choice recovery aid if this tab is later reloaded.
        setVerificationSelection(nextSelection);setSavedHandoff(handoff);handoffRead.current=true;
        if(handoff)try{sessionStorage.setItem(BOOKING_HANDOFF_KEY,JSON.stringify(handoff));window.history.replaceState(null,'',selectionReturnUrl(handoff,false));}catch{}
        setSignInRequired(true);setSignInWithoutSelection(false);setMessage('Your choice is kept here while you verify your email. We’ll check its latest price and availability next.');
      }else {if(current(task.id)&&product==='HOTEL'&&!renew)setHotelReviewFailed(true);if(current(task.id)&&error instanceof BookingApiError&&[400,403,404,409].includes(error.status))clearSelectionHandoff();report(error,task.id);}
    }finally{clearTimeout(timeout);finish(task.id);}
  }
  function continueVerifiedSelection(contact:VerifiedContact){
    if(!mounted.current||busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
    setVerifiedEmail(contact.email);setVerifiedPhone(contact.phoneNumber??'');
    const nextSelection=verificationSelection??resumeSelection??savedHandoff?.selection;
    if(nextSelection&&results){resumeReviewAllowed.current=false;void review(nextSelection);}
    else {clearSelectionHandoff();setMessage('Sign-in verified. Choose your flight or room to continue.');}
  }
  useEffect(()=>{
    if(!resumeReviewAllowed.current||!resumeSelection||!results||!hasVerifiedCustomerIdentity(checkoutSession?.user)||recoveryBlocked)return;
    const timer=setTimeout(()=>{setResumeSelection(null);void review(resumeSelection);},0);
    return()=>clearTimeout(timer);
    // review is intentionally triggered once after account and recovered IDs resolve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[resumeSelection,results,checkoutSession?.user.emailVerified,checkoutSession?.user.phoneNumberVerified,recoveryBlocked]);
  // Browser Back returns to the selection while keeping private entries only in
  // this account's mounted workspace. History never contains traveller fields.
  useEffect(()=>{
    function restoreCheckout(event:PopStateEvent){
      if(window.location.pathname!=='/book')return;
      setPriceAlertOpener(null);
      const target=event.state?.bookingCheckout,cached=checkoutHistory.current;
      if(payment||paymentUncertain||recoveryBlocked||busyRef.current){
        if(quote)window.history.pushState(checkoutHistoryState(quote),'',ownedRoute.current.url);
        return;
      }
      if(cached&&cached.searchId===results?.searchId&&checkoutQuoteIds.current.has(target?.quoteId)){
        setQuote(cached.quote);setMessage('');return;
      }
      if(product==='FLIGHT'&&quote&&hasFullSearchResults){clearReviewSuccessFeedback();savePrivateDraft();setQuote(null);setExtrasPending(false);restoreFlightResults.current=true;}
    }
    window.addEventListener('popstate',restoreCheckout);return()=>window.removeEventListener('popstate',restoreCheckout);
    // Handlers read only the currently mounted account/search and payment locks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[quote,results,product,payment,paymentUncertain,recoveryBlocked,hasFullSearchResults]);
  async function loadMoreHotels(){
    if(!results||!hotelNextCursor||!submittedSearch.regionId||loadingMoreHotels||busyRef.current||payment||paymentUncertain||recoveryBlocked)return;
    const baseSearchId=results.searchId,generation=operation.current;
    const controller=new AbortController();hotelMoreRequest.current=controller;setLoadingMoreHotels(true);setHotelMoreError('');
    try{
      const occupancy=searchRooms(submittedSearch.rooms)??[{adults:Number(submittedSearch.adults)||1,childAge:[]}];
      const completeRooms=completeHotelRooms(occupancy);
      const page=await nextHotelSearchPage(hotelNextCursor,cursor=>api('/api/travel/destination-hotels',{regionId:submittedSearch.regionId,cursor},controller.signal),hotelIds=>api<Results>('/api/travel/search',{product:'HOTEL',hotelIds,checkIn:submittedSearch.date,checkOut:submittedSearch.end,adults:occupancy[0].adults,rooms:completeRooms,childrenAges:completeRooms[0].childAge,nationality:submittedSearch.nationality||'106'},controller.signal));
      if(!mounted.current||controller.signal.aborted||generation!==operation.current)return;
      if(page.result){
        const incoming=page.result;
        setResults(current=>current?.searchId===baseSearchId?{...current,results:{...current.results,hotels:appendHotelSearchPage(current.results.hotels??[],baseSearchId,incoming.results.hotels??[],incoming.searchId)}}:current);
        if(incoming.propertyContentPending){
          // Each optional metadata response belongs to its own search batch.
          void api<{searchId:string;properties:Record<string,HotelPropertyDetails>;propertyContentStatuses?:Record<string,'resolved'|'unavailable'>}>('/api/travel/hotel-content',{searchId:incoming.searchId},AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])).then(content=>{
            if(!mounted.current||controller.signal.aborted)return;
            if(content.searchId!==incoming.searchId)throw Error('Property metadata does not match this search.');
            setResults(current=>current?.searchId===baseSearchId?{...current,results:{...current.results,hotels:current.results.hotels?.map(hotel=>hotel.originSearchId===incoming.searchId?{...hotel,property:content.properties[hotel.tjHotelId]??hotel.property,propertyContentStatus:content.propertyContentStatuses?.[hotel.tjHotelId]??'unavailable'}:hotel)}}:current);
          }).catch(()=>{
            if(!mounted.current||controller.signal.aborted)return;
            setResults(current=>current?.searchId===baseSearchId?{...current,results:{...current.results,hotels:hotelContentUnavailable(current.results.hotels??[],baseSearchId,incoming.searchId)}}:current);
          });
        }
      }
      setHotelNextCursor(page.nextCursor??'');
      if(!page.result)setHotelMoreError(page.nextCursor?'No stays in this batch. Load more to check the next area.':'You have reached the end of this destination.');
    }catch(error){if(mounted.current&&!controller.signal.aborted&&generation===operation.current)setHotelMoreError(error instanceof Error?error.message:'More stays could not be loaded. Try again.');}
    finally{if(mounted.current&&hotelMoreRequest.current===controller)setLoadingMoreHotels(false);}
  }
  async function loadHotelRooms(hotel:Hotel,searchId:string){
    hotelRequest.current?.abort();const controller=new AbortController();hotelRequest.current=controller;
    const generation=++hotelGeneration.current;setRoomsStatus('loading');setRoomsError('');
    try{const detail=await api<{options:HotelOption[];property?:HotelPropertyDetails}>('/api/travel/hotel-detail',{searchId,hid:hotel.tjHotelId},controller.signal);
      if(mounted.current&&generation===hotelGeneration.current){setRooms({searchId,hid:hotel.tjHotelId,name:hotel.name,options:detail.options,property:detail.property??hotel.property});setRoomsStatus('ready');}
    }catch(error){if(mounted.current&&generation===hotelGeneration.current&&!controller.signal.aborted){setRoomsStatus('error');setRoomsError(error instanceof Error?error.message:'Room availability could not be checked. Try again.');if(error instanceof BookingApiError&&[404,409].includes(error.status)&&/search.*(expired|no longer available)|expired.*search/i.test(error.message)){setFreshSearchRequired(true);setMessage(error.message);}}}
  }
  function chooseHotel(hotel:Hotel,trigger:HTMLElement,section:'overview'|'rooms'='overview'){
    const searchId=hotel.originSearchId??results?.searchId;if(!searchId||busyRef.current||loadingMoreHotels||!dismissSelectionGate())return;
    roomReturn.current={trigger,scrollY:window.scrollY};writeHotelBrowse(searchId,{scrollY:window.scrollY});
    window.history.replaceState(null,'',hotelJourneyUrl(results?.searchId??searchId));
    window.history.pushState({hotelEntry:'detail',hotelSection:section},'',hotelJourneyUrl(searchId,hotel.tjHotelId));
    setRooms({searchId,hid:hotel.tjHotelId,name:hotel.name,options:[],property:hotel.property});setRoomView(true);setGalleryOpen(false);setSelectedRoom(null);setMessage('');
    void loadHotelRooms(hotel,searchId);
  }
  function changeHotelGallery(open:boolean){
    if(!rooms)return;
    if(!open&&window.history.state?.hotelEntry==='gallery'){window.history.back();return;}
    window.history[open?'pushState':'replaceState']({hotelEntry:open?'gallery':'detail'},'',hotelJourneyUrl(rooms.searchId,rooms.hid,open));setGalleryOpen(open);
  }
  // Browser history owns the property/gallery steps. Native history is supported by
  // Next and deliberately avoids remounting the mounted results and their filters.
  useEffect(()=>{
    function restore(){
      if(product!=='HOTEL')return;
      const stage=window.history.state?.bookingCheckout,cached=checkoutHistory.current;
      if(cached&&cached.searchId===results?.searchId&&checkoutQuoteIds.current.has(stage?.quoteId))return;
      const params=new URLSearchParams(window.location.search),id=params.get('stay');
      if(payment||paymentUncertain||recoveryBlocked||(busyRef.current&&!checkingSelection)){if(results&&rooms)window.history.replaceState(null,'',hotelJourneyUrl(rooms.searchId,rooms.hid,false,Boolean(quote)));return;}
      if(checkingSelection){++operation.current;requestController.current?.abort();busyRef.current=false;setBusy(false);setActivity('');setCheckingSelection(null);}
      if(quote){clearReviewSuccessFeedback();restoreSelectedRate.current=true;savePrivateDraft();}
      dismissSelectionGate();setQuote(null);setGalleryOpen(params.get('gallery')==='1'&&Boolean(id));
      if(!id){if(results&&params.get('browseSearch')!==results.searchId)window.history.replaceState(null,'',hotelJourneyUrl(results.searchId));restoreRoomReturn.current=true;setRoomView(false);return;}
      const hotel=results?.results.hotels?.find(item=>item.tjHotelId===id);
      const sourceSearchId=hotel?.originSearchId??results?.searchId;
      if(!hotel||!sourceSearchId||params.get('browseSearch')!==sourceSearchId){if(results)window.history.replaceState(null,'',hotelJourneyUrl(results.searchId));setRoomView(false);setGalleryOpen(false);setMessage('This property is not in your current search. Search again to continue.');return;}
      setRoomView(true);
      if(params.get('stayStep')==='review'||params.get('stayStep')==='guests'){window.history.replaceState(null,'',hotelJourneyUrl(sourceSearchId,id));setMessage('Select a room rate to check the current price and conditions again.');}
      if(rooms?.hid!==id||rooms.searchId!==sourceSearchId){setRooms({searchId:sourceSearchId,hid:id,name:hotel.name,options:[],property:hotel.property});void loadHotelRooms(hotel,sourceSearchId);}
    }
    window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);
    // The handler uses the committed search/checkout context, never persisted rates.
    // Party is read only when preserving an already rendered private in-memory draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[results,rooms,payment,paymentUncertain,recoveryBlocked,checkingSelection,quote,product,signInRequired,signInWithoutSelection,savedHandoff]);
  useEffect(()=>{
    if(snapshotRead.current||prefill.resumeSelection==='1'||!prefill.flightSearch||prefill.searchInvalid)return;
    snapshotRead.current=true;autoSearchStarted.current=true;
    const controller=new AbortController();snapshotController.current=controller;let active=true;const generation=operation.current;
    const timer=setTimeout(()=>{setSnapshotLoading(true);void api<Results&{criteria:Record<string,string>;expiresAt:string}>('/api/travel/flight-search-snapshot',{searchId:prefill.flightSearch},controller.signal).then(snapshot=>{
      if(!active||controller.signal.aborted||generation!==operation.current)return;
      if(snapshot.searchId!==prefill.flightSearch||!Number.isFinite(Date.parse(snapshot.expiresAt))||Date.parse(snapshot.expiresAt)<=Date.now())throw Error('This flight search has expired. Search again for current availability.');
      const criteria=bookingSearchPrefill(snapshot.criteria);
      if(criteria.searchInvalid||criteria.product!=='FLIGHT'||!criteria.from||!criteria.to||!criteria.date||!snapshot.results.searchResult)throw Error('This flight search could not be restored. Search again to continue.');
      const legs=searchLegs(criteria.legs);
      setSubmittedSearch({...criteria,flightSearch:snapshot.searchId,...(prefill.flightStops?{flightStops:prefill.flightStops}:{}),...(prefill.flightSort?{flightSort:prefill.flightSort}:{}),...(prefill.flightAirlineQuery?{flightAirlineQuery:prefill.flightAirlineQuery}:{})});setSearchPrefill(criteria);setProduct('FLIGHT');
      setStopFilter(prefill.flightStops??'ALL');setSortBy(prefill.flightSort??'price');setAirlineQuery(prefill.flightAirlineQuery??'');
      setAdults(initialAdults(criteria.adults));setChildren(Number(criteria.children)||0);setInfants(Number(criteria.infants)||0);setCabin(criteria.cabin||'ECONOMY');setFlightJourney(legs?'multi-city':criteria.returnDate?'round-trip':'one-way');setReturnDateDraft(criteria.returnDate??'');setLegCount(legs?.length??2);
      restoreFlightResults.current=true;setResults(snapshot);setHasFullSearchResults(true);
    }).catch(error=>{if(active&&!controller.signal.aborted&&generation===operation.current){setFreshSearchRequired(true);setMessage(error instanceof Error?error.message:'This flight search could not be restored. Search again.');}}).finally(()=>{if(active&&generation===operation.current)setSnapshotLoading(false);});},0);
    return()=>{active=false;controller.abort();clearTimeout(timer);snapshotRead.current=false;};
    // One owned snapshot per route/account boundary; superseded work is discarded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  // "Book this flight" from Max AI: once its own one-way search is restored, open that
  // fare's review directly. The usual review, price and payment checks all still apply.
  const flightPickHandled=useRef(false);
  useEffect(()=>{
    const pick=prefill.flightPick;
    if(flightPickHandled.current||!pick||!results||results.searchId!==prefill.flightSearch||quote||busy||payment||paymentUncertain||recoveryBlocked)return;
    flightPickHandled.current=true;
    const url=new URL(window.location.href);url.searchParams.delete('flightPick');window.history.replaceState(window.history.state,'',url);
    const groups=results.results.searchResult?.tripInfos??{};
    const available=Object.keys(groups).length===1&&Boolean(groups.ONWARD?.some(flight=>flight.totalPriceList.some(fare=>fare.id===pick)));
    const timer=setTimeout(()=>{
      if(available)void review({priceIds:[pick]});
      else setMessage('That fare is no longer in these results. Choose a flight below.');
    },0);
    return()=>clearTimeout(timer);
    // Runs once when the chat's search has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[results,quote,busy,payment,paymentUncertain,recoveryBlocked]);
  useEffect(()=>{
    if(snapshotRead.current||prefill.resumeSelection==='1'||!prefill.browseSearch||prefill.searchInvalid)return;
    snapshotRead.current=true;autoSearchStarted.current=true;
    const controller=new AbortController();snapshotController.current=controller;let active=true;const generation=operation.current;
    const timer=setTimeout(()=>{setSnapshotLoading(true);void api<Results&{criteria:Record<string,string>;expiresAt:string}>('/api/travel/hotel-search-snapshot',{searchId:prefill.browseSearch},controller.signal).then(snapshot=>{
      if(!active||controller.signal.aborted||generation!==operation.current)return;
      if(snapshot.searchId!==prefill.browseSearch||!Number.isFinite(Date.parse(snapshot.expiresAt))||Date.parse(snapshot.expiresAt)<=Date.now())throw Error('This hotel search has expired. Search again for current availability.');
      const criteria:Record<string,string>={...snapshot.criteria,...(prefill.city?{city:prefill.city}:{}),...(prefill.regionId?{regionId:prefill.regionId,destinationCursor:prefill.destinationCursor??''}:{})},occupancy=searchRooms(criteria.rooms)??[{adults:Number(criteria.adults)||1,childAge:[]}];
      setSubmittedSearch(criteria);setSearchPrefill(criteria);setHotelNextCursor(criteria.regionId?'0:0':criteria.destinationCursor??'');setProduct('HOTEL');setHotelOccupancy(occupancy);setResults(snapshot);setHasFullSearchResults(true);
      setHotelStayContext({checkIn:criteria.date,checkOut:criteria.end,rooms:occupancy.length,guests:occupancy.reduce((sum,room)=>sum+room.adults+room.childAge.length,0)});
      const hotel=snapshot.results.hotels?.find(item=>item.tjHotelId===prefill.stay);
      if(prefill.stay&&!hotel){setMessage('This property is not in this search. Choose another stay.');window.history.replaceState(null,'',hotelJourneyUrl(snapshot.searchId));}
      if(hotel){setRooms({searchId:snapshot.searchId,hid:hotel.tjHotelId,name:hotel.name,options:[],property:hotel.property});setRoomView(true);setGalleryOpen(prefill.gallery==='1');void loadHotelRooms(hotel,snapshot.searchId);}
      else restoreRoomReturn.current=true;
      if(prefill.stayStep==='review'||prefill.stayStep==='guests')setMessage('Your property is restored. Select a room rate to check the latest price and conditions again.');
    }).catch(error=>{if(active&&!controller.signal.aborted&&generation===operation.current){setFreshSearchRequired(true);setMessage(error instanceof Error?error.message:'This search could not be restored. Search again.');}}).finally(()=>{if(active&&generation===operation.current)setSnapshotLoading(false);});},0);
    return()=>{active=false;controller.abort();clearTimeout(timer);snapshotRead.current=false;};
    // Initial route restoration runs once per mounted account identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  function chooseFare(group:string,fare:FlightFare,trigger:HTMLButtonElement){
    flightReturn.current={trigger,scrollY:window.scrollY};
    if(busyRef.current||!dismissSelectionGate())return;
    if(!pairedFares){setSelectedFares({[group]:fare.id});return review({priceIds:[fare.id]});}
    flightSelectionFocus.current=fareGroups[fareGroups.indexOf(group)+1]?'results':'review';
    setSelectedFares(previous=>{
      const next={...previous,[group]:fare.id};
      if(group==='ONWARD'&&next.RETURN){const back=selectedFare('RETURN');if(back&&!compatibleReturnPair(fare,back))delete next.RETURN;}
      return next;
    });
    const nextGroup=fareGroups[fareGroups.indexOf(group)+1];
    if(nextGroup){setActiveGroup(nextGroup);resetFlightGroupRefinements();}
  }
  const checkoutPrefill = useRef<{bookingId:string;contact:ReturnType<typeof paymentPreference>} | null>(null);
  async function openCheckout(order:Payment,quoteId:string){
    if(order.provider==='PAYGLOCAL'){
      if(!isResumableHostedCheckout({...order,canResume:true}))throw Error('Hosted checkout details could not be verified. Check My trips before paying again.');
      setActivity('Redirecting to secure checkout; payment verification follows in My trips');
      window.location.assign(order.checkoutUrl);return;
    }
    const launch=++checkoutLaunch.current;
    setActivity('Loading secure checkout');
    try{
    const Razorpay=await loadRazorpayCheckout();
    if(!mounted.current||launch!==checkoutLaunch.current)return;
    let verifying=false;
    const currentLaunch=()=>mounted.current&&launch===checkoutLaunch.current;
    const prefill=checkoutPrefill.current?.bookingId===order.bookingId?checkoutPrefill.current.contact:undefined;
    const checkout=new Razorpay({prefill,theme:{color:'#0a6b73'},key:order.keyId,amount:order.amount,currency:order.currency,order_id:order.orderId,name:'MaxTravel',description:`${quote?.product==='HOTEL'?'Hotel':'Flight'} booking${order.keyId.startsWith('rzp_test_')?' · test mode':''}`,handler:async result=>{
      if(verifying||!currentLaunch())return;
      verifying=true;
      try{
        const verified=await api<{bookingId?:string;status?:string}>('/api/payments/verify',{bookingId:order.bookingId,...result});
        if(verified.bookingId!==order.bookingId||verified.status!=='PAYMENT_VERIFIED')throw Error('Payment verification is pending.');
        const marker={quoteId,bookingId:order.bookingId};
        if(currentLaunch()){recovery.clear(marker);router.push(`/my-trips/${encodeURIComponent(order.bookingId)}`);}
        else clearCheckoutMarker(marker);
      }
      catch(error){if(currentLaunch()){setPaymentUncertain(true);setMessage(`${error instanceof Error?error.message:'Payment verification is pending.'} Check My trips before attempting another payment.`);scrollToSection('booking-feedback');}}
      finally{if(currentLaunch()){busyRef.current=false;setBusy(false);setActivity('');}}
    },modal:{ondismiss:()=>{if(!currentLaunch()||verifying)return;busyRef.current=false;setBusy(false);setActivity('');setMessage('Checkout closed. Your payment order is preserved. Resume the same checkout or check My trips.');scrollToSection('booking-feedback');}}});
    checkout.on('payment.failed',()=>{if(currentLaunch()&&!verifying){busyRef.current=false;setBusy(false);setActivity('');setMessage('This payment attempt failed. Your existing order is preserved; resume the same checkout to retry.');scrollToSection('booking-feedback');}});
    checkout.open();
    setActivity('Complete secure checkout');
    }catch(error){if(mounted.current&&launch===checkoutLaunch.current){
      busyRef.current=false;setBusy(false);setActivity('');
      setMessage(`${error instanceof RazorpayCheckoutLoadError?error.message:'Secure checkout could not open.'} Your existing payment order is preserved. Use Resume secure checkout to try again, or check My trips.`);
      scrollToSection('booking-feedback');
    }}
  }
  function editGuestField(name:string){
    const field=checkoutForm.current?.elements.namedItem(name);
    if(field instanceof HTMLElement){field.focus({preventScroll:true});field.scrollIntoView({behavior:'instant',block:'center'});}
  }
  function showCheckoutSummary(){
    const heading=document.getElementById('checkout-summary-heading');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({behavior:'instant',block:'start'});
  }
  function showCheckoutDisclosure(id:string){
    const details=document.getElementById(id);
    if(!(details instanceof HTMLDetailsElement))return;
    details.open=true;
    const summary=details.querySelector('summary');
    summary?.focus({preventScroll:true});
    summary?.scrollIntoView({behavior:'instant',block:'start'});
  }
  async function submitCheckout(form:HTMLFormElement){
    if(!quote||!checkoutConfigured||providerUnavailable||busy||busyRef.current||refreshedContinuation.current||paymentUncertain||recoveryBlocked)return;
    // An expired primary action only refreshes and revalidates. Paying always
    // requires a separate explicit click against the newly displayed total.
    if(quoteRemaining(quote.expiresAt,new Date().getTime())<=extrasRefreshAt||needsReview){
      if(payment){setMessage('Your reviewed price has expired. Your original order is preserved; check My trips before making another payment.');return;}
      // Only a click on a button that said Agree & pay may carry on to payment after an unchanged refresh.
      if(selection)await review(selection,true,true,false,true);
      return;
    }
    if(extrasPending){setMessage(extrasPending==='saving'?'Your flight extras are still updating the total. Try again in a moment.':'Your flight extras could not be added. Try again or discard them in flight extras.');return;}
    const values=new FormData(form);
    // Existing payment recovery uses the original order, never edited draft data.
    const guests=payment?undefined:validatedGuests(form);
    if(!payment&&!guests)return;
    const contact=guests?paymentPreference(form,guests):undefined;
    // An unconfirmed promo total blocks payment, not navigation back to the
    // visible promo controls or a fresh review of an expired quote.
    if(uncertainPromoQuote===quote.quoteId){setMessage('Apply or remove the promo code to confirm your total before paying.');return;}
    if(billingRequired&&!payment){const billing=billingForProduct(quote.product).safeParse(billingFromForm(values));if(!billing.success){setMessage("Complete the payer billing details before opening checkout.");form.querySelector<HTMLInputElement>(".payer-billing input:invalid, .payer-billing select:invalid")?.reportValidity();return;}}
    busyRef.current=true;setBusy(true);setActivity('Opening secure payment');setMessage('');
    let storedNewAttempt=false;
    try{
      if(payment){
        const {ok,body}=await readExistingPaymentStatus(`bookingId=${encodeURIComponent(payment.bookingId)}`);
        const status=parseCheckoutRecoveryStatus(body);
        if(!ok||!status||status.bookingId!==payment.bookingId||(!isResumableCheckout(status)&&!isResumableHostedCheckout(status))){setPaymentUncertain(true);throw Error(status?.message||'Your order may already be processing. Check its status in My trips before paying again.');}
        if(Date.parse(quote.expiresAt)<=new Date().getTime())throw Error('This reviewed price has expired. Your original order is preserved; check My trips before making another payment.');
        const verifiedOrder:Payment=isResumableHostedCheckout(status)?status:{bookingId:status.bookingId,orderId:status.orderId,keyId:status.keyId,amount:status.amount,currency:status.currency};
        setPayment(verifiedOrder);await openCheckout(verifiedOrder,quote.quoteId);return;
      }
      let interruptedQuoteIds:string[];
      try{interruptedQuoteIds=readCheckoutMarkers().map(marker=>marker.quoteId);}catch{throw new BookingApiError('Your browser could not read previous checkouts. Check My trips before starting payment.',409,'CHECKOUT_TRIP_UNVERIFIED');}
      if(interruptedQuoteIds.includes(quote.quoteId))throw new BookingApiError('This checkout already has a payment attempt. Check its status above or open My trips.',409,'CHECKOUT_TRIP_CONFLICT');
      if(!saveCheckoutMarker({quoteId:quote.quoteId}))throw new BookingApiError('Your browser could not preserve checkout recovery. Enable session storage before starting payment.',400);
      storedNewAttempt=true;
      const order=await api<Payment>('/api/payments/create',{quoteId:quote.quoteId,acceptedTotalMinor:quote.totalMinor,guests,...(interruptedQuoteIds.length?{interruptedQuoteIds}:{}),...(billingRequired?{billingData:billingFromForm(values)}:{})});
      if(!isResumableCheckout({...order,canResume:true})&&!isResumableHostedCheckout({...order,canResume:true}))throw Error('Payment order details could not be verified. The original attempt is preserved.');
      if(!saveCheckoutMarker({quoteId:quote.quoteId,bookingId:order.bookingId}))throw Error('Your payment order was created, but its recovery details could not be saved.');
      if(!mounted.current)return;
      checkoutPrefill.current={bookingId:order.bookingId,contact};
      setPayment(order);
      if(quoteRemaining(quote.expiresAt,new Date().getTime())<=0){setPaymentUncertain(true);throw Error('The price review expired while checkout was being prepared. Your original order is preserved.');}
      await openCheckout(order,quote.quoteId);
    }catch(error){if(mounted.current){
      const failureMessage=error instanceof Error?error.message:'Checkout unavailable.';
      const action=paymentFailureAction(error instanceof BookingApiError?error.status:undefined,failureMessage,error instanceof BookingApiError?error.code:undefined);
      if(action==='status')setPaymentUncertain(true);else if(storedNewAttempt)clearCheckoutMarker({quoteId:quote.quoteId});
      if(action==='refresh')setNeedsReview(true);
      if(action==='unavailable')setProviderUnavailable(true);
      if(action==='edit'&&error instanceof BookingApiError&&error.fields.length)showGuestErrors(error.fields);
      setMessage(`${failureMessage}${action==='status'?' Check My trips before attempting another payment.':action==='refresh'?' Refresh the reviewed price before continuing.':''}`);scrollToSection('booking-feedback');busyRef.current=false;setBusy(false);setActivity('');
    }}
  }

  async function resumeInterrupted(){
    if(!recovery.pending||busyRef.current||payment||paymentUncertain)return;
    busyRef.current=true;setBusy(true);setActivity('Checking your existing payment order');setMessage('');
    try{
      const marker=recovery.pending;
      const query=marker.bookingId?`bookingId=${encodeURIComponent(marker.bookingId)}`:`quoteId=${encodeURIComponent(marker.quoteId)}`;
      const {ok,body}=await readExistingPaymentStatus(query);
      const data:CheckoutRecoveryStatus|null=parseCheckoutRecoveryStatus(body);
      if(!ok||!data||(marker.bookingId&&data.bookingId!==marker.bookingId)||(!isResumableCheckout(data)&&!isResumableHostedCheckout(data))||!data.quoteExpiresAt||quoteRemaining(data.quoteExpiresAt,new Date().getTime())<=0)throw Error(data?.message||'This checkout cannot be resumed safely. Check My trips before paying again.');
      if(!mounted.current)return;
      const order:Payment=isResumableHostedCheckout(data)?data:{bookingId:data.bookingId,orderId:data.orderId,keyId:data.keyId,amount:data.amount,currency:data.currency};
      if(!saveCheckoutMarker({...marker,bookingId:order.bookingId}))throw Error('Your original checkout could not be preserved. Check My trips before paying.');
      await openCheckout(order,marker.quoteId);
    }catch(error){if(mounted.current){recovery.invalidate();setMessage(error instanceof Error?error.message:'Check the existing payment in My trips.');busyRef.current=false;setBusy(false);setActivity('');}}
  }

  function bookDifferentTrip(){
    if(busyRef.current)return;
    let markers:CheckoutMarker[];
    try{markers=readCheckoutMarkers();}catch{setMessage('Your browser could not read previous checkouts. Check My trips before starting a new payment.');return;}
    const original=(payment?markers.find(marker=>marker.bookingId===payment.bookingId):undefined)
      ?? markers.find(marker=>marker.quoteId===quote?.quoteId)
      ?? recovery.pending ?? markers[0];
    if(!original)return;
    checkoutLaunch.current+=1;
    checkoutHistory.current=null;checkoutQuoteIds.current.clear();privateDraft.current=null;
    refreshedContinuation.current=null;resumeReviewAllowed.current=false;
    setPayment(null);setPaymentUncertain(false);setTravellerSummary(null);setGuestErrors([]);setNeedsReview(false);setExtrasPending(false);
    setSearchRecovery(false);resetSearchForBrowsing();onBookDifferentTrip();
    if(original.quoteId!==recovery.pending?.quoteId)void recovery.reconcile(original);
    requestAnimationFrame(()=>{const summary=document.querySelector<HTMLElement>('#booking-search > summary');summary?.focus({preventScroll:true});summary?.scrollIntoView({block:'start'});});
  }

  // Enrichment is display-only: never replace the chosen room's live rates or policies.
  // Deriving from matching results also handles content arriving before room detail.
  const roomListing=rooms?.searchId===results?.searchId?results?.results.hotels?.find(hotel=>hotel.tjHotelId===rooms?.hid):undefined;
  const roomProperty=roomListing?.propertyContentStatus==='resolved'?roomListing.property??rooms?.property:rooms?.property??roomListing?.property;
  const searchingAvailability=busy&&activity==='Finding available journeys';
  const switchingDate=searchingAvailability?pendingSearchContext?.departureDate??null:null;
  const showSearchScene=searchingAvailability&&!switchingDate;
  const hasPreviousCheckout=Boolean(recovery.pending)||recovery.pendingCount>0;
  const checkoutLocked=busy||Boolean(payment)||paymentUncertain||recoveryBlocked;
  const journeySteps=['Search',product==='HOTEL'?'Choose stay':'Choose flight','Review trip',...(checkoutConfigured?[product==='HOTEL'?'Guests & payment':'Travellers & payment','Confirmation']:[])];
  const progressStep=(label:string,index:number,current:number)=><li key={label} aria-current={index===current?'step':undefined} className={index<current?'is-complete':index===current?'is-current':''}><span aria-hidden="true">{index<current?'✓':index+1}</span>{label}{index===current&&<small className="journey-step-count"> · Step {index+1} of {journeySteps.length}</small>}</li>;
  function showTravellerStep(){
    setTravellersStep(true);
    requestAnimationFrame(()=>{
      if(checkoutForm.current)updateTravellerSummary(checkoutForm.current);
      document.getElementById('checkout-stage-title')?.focus({preventScroll:true});
      document.getElementById('booking-review')?.scrollIntoView({block:'start'});
    });
  }
  const bookingProgress=<ol className="booking-progress" aria-label="Booking progress">{journeySteps.map((label,index)=>progressStep(label,index,step))}</ol>;
  useEffect(()=>{
    const workflow=document.getElementById('main-content');
    const header=document.querySelector('.travel-navigation');
    if(!workflow||!header)return;
    const setOffset=()=>workflow.style.setProperty('--booking-header-offset',`${Math.ceil(header.getBoundingClientRect().height)+12}px`);
    setOffset();
    const observer=new ResizeObserver(setOffset);
    observer.observe(header);
    return ()=>observer.disconnect();
  },[]);
  const outward=groups.ONWARD?.[0]?.sI;
  const originCity=outward?.[0]?.da.code===submittedSearch.from?outward?.[0]?.da.city:undefined;
  const arrivalAirport=outward?.at(-1)?.aa;
  const arrivalCity=arrivalAirport?.code===submittedSearch.to?arrivalAirport?.city:undefined;
  const watch=product==='FLIGHT'&&hasFullSearchResults?flightPriceAlertWatch(submittedSearch):null;
  const reviewAlertQuoteId=watch&&quote?.product==='FLIGHT'&&!enteringTravellers&&quote.summary?.from===watch.from
    &&quote.summary.to===watch.to&&quote.summary.date===watch.date&&quote.summary.adults===1
    &&!quote.summary.returnDate&&!quote.summary.legs?.length&&!quote.summary.children&&!quote.summary.infants?quote.quoteId:null;
  const priceAlertScope=inlineFlightSearch?'results':reviewAlertQuoteId;
  const watchedEstimate=watch&&priceAlertScope?lowestAdultFareMinor(results?.results,{...watch,adults:1}):null;
  const priceAlert=watch&&watchedEstimate!==null?{watch,searchEstimate:watchedEstimate,
    route:`${originCity||watch.from} to ${arrivalCity||watch.to}`}:null;
  function openPriceAlert(event:MouseEvent<HTMLButtonElement>){
    if(results&&priceAlert&&priceAlertScope&&!busyRef.current){
      setPriceAlertOpener({searchId:results.searchId,scope:priceAlertScope,button:event.currentTarget});
    }
  }
  const reviewPriceAlert=reviewAlertQuoteId&&priceAlert&&<button type="button" className="flight-review-price-alert" aria-haspopup="dialog" aria-label="Set a price alert" disabled={checkoutLocked} onClick={openPriceAlert}>
    <TravelIcon name="bell" size={18}/><span>Set a price alert</span>
  </button>;
  const submittedLegs=searchLegs(submittedSearch.legs);
  const mobileRoute=submittedLegs?.length?'Multi-city':`${submittedSearch.from} → ${submittedSearch.to}`;
  const shoppingHeader=Boolean(results&&hasFullSearchResults&&!checkoutStarted&&!roomView&&!showSearchScene);
  const travellerCount=Number(submittedSearch.adults||1)+Number(submittedSearch.children||0)+Number(submittedSearch.infants||0);
  const mobileCabin=(submittedSearch.cabin||'ECONOMY').replaceAll('_',' ').toLowerCase().replace(/^./,letter=>letter.toUpperCase());
  const mobileDate=(date?:string)=>travelDateLabel(date).replace(/\s+\d{4}$/,'');
  const flightDisplayDate=shortFlightResultDate(submittedSearch.date);
  const mobileParty=product==='HOTEL'&&hotelStayContext
    ? `${hotelStayContext.guests} guest${hotelStayContext.guests===1?'':'s'}, ${hotelStayContext.rooms} room${hotelStayContext.rooms===1?'':'s'}`
    : `${travellerCount} traveller${travellerCount===1?'':'s'} · ${mobileCabin}`;
  const resultJourney=submittedLegs?.length?'Multi-city':submittedSearch.returnDate?'Round trip':'One way';
  const hotelPropertyHeader=product==='HOTEL'&&roomView&&Boolean(hotelStayContext);
  const mobileStayEnd=hotelStayContext?.checkOut??submittedSearch.end;
  const resultMobileSubtitle=shoppingHeader||hotelPropertyHeader?`${mobileDate(hotelStayContext?.checkIn??submittedLegs?.[0]?.date??submittedSearch.date)}${product==='HOTEL'&&mobileStayEnd?' – '+mobileDate(mobileStayEnd):''} · ${mobileParty}`:undefined;
  const mobileHeading=checkoutStarted?'Booking review':hotelPropertyHeader?(submittedSearch.city||'Room selection'):roomView?'Room selection':shoppingHeader?(product==='HOTEL'?submittedSearch.city||'Hotel results':`${mobileRoute} Flight Results`):product==='FLIGHT'?'Find a flight':'Find a stay';
  const flightReview=quote?.product==='FLIGHT';
  const reviewExpiry=<div className={`booking-expiry${priceRefreshNeeded?' is-expired':''}`} role={priceRefreshNeeded?'alert':undefined}>
    <div>
      <strong>{payment?'Payment order created':expired?'Price review expired':needsReview?'Price review needed':extrasRefreshSoon?'Refresh fare & extras before payment':`Price reviewed · ${remaining===null?'checking validity':`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')} remaining`}`}</strong>
      <p className={!priceRefreshNeeded&&!payment?'booking-expiry-helper':undefined}>{payment?'Your original order is preserved. Check My trips if your payment status is unclear.':priceRefreshNeeded?quote?.product==='HOTEL'?'Your guest details are kept. Refresh the room price below, then choose Agree & pay for the latest total. Refreshing does not start payment.':'Your selected extras and traveller details are kept. Refresh the fare below, then choose Agree & pay for the latest total. Refreshing does not start payment.':'We’ll check the price again if needed before payment.'}</p>
      <small className="checkout-test-mode">In testing · You can complete checkout to try the flow; no live booking or payment is made</small>
    </div>
    {busy&&checkingSelection&&<p role="status">Checking the latest price and rules… Please wait before continuing.</p>}
    {!payment&&!paymentUncertain&&selection&&(!priceRefreshNeeded||!enteringTravellers)&&<button type="button" className="secondary" disabled={busy} aria-label={busy&&checkingSelection?'Checking current price…':'Refresh reviewed price'} onClick={()=>void review(selection,true)}>
      <span className="clock-refresh-wide">{busy&&checkingSelection?'Checking current price…':'Refresh reviewed price'}</span>
      <span className="clock-refresh-short">{busy&&checkingSelection?'Checking…':'Refresh'}</span>
    </button>}
  </div>;
  const flightReviewContext=flightReview&&<div className="flight-review-trip-facts">
    <TravelIcon name="airplane" size={20}/>
    <div><strong>{summaryTitle}</strong><small>{[[quote.summary?.date,quote.summary?.returnDate].filter(Boolean).map(date=>mobileDate(date)).join(' – '),journeyLabel,submittedSearch.cabin&&mobileCabin,`${party.length} traveller${party.length===1?'':'s'}`].filter(Boolean).join(' · ')}</small></div>
  </div>;
  function showSelectedFlightItinerary() {
    const heading=document.getElementById('booking-review-title');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'center'});
  }
  const checkoutContact=<section id="booking-contact-details" className="booking-contact">
    <h3><StitchSymbol name="contact_mail" size={21}/> Contact information</h3>
    <p className="muted">Booking updates and confirmation will go to these contact details.</p>
    {!checkoutSession&&<p className="guest-checkout-note"><strong>Booking as a guest.</strong> No account or code needed. Your confirmation and updates go to this email; sign in with it later to manage the trip in My trips. <Link href={accountHref('/book?'+new URLSearchParams(submittedSearch).toString())}>Sign in instead</Link></p>}
    <fieldset className="booking-contact-fields" disabled={checkoutLocked||!checkoutConfigured}>
      <div className="form-row">
        <label>Email<input {...fieldProps('email')} name="email" type="email" autoComplete="section-contact email" defaultValue={verifiedEmail||customerEmail(checkoutSession?.user)} required maxLength={254}/>{fieldError('email')}</label>
        <fieldset className="booking-phone-fields" hidden={!enteringTravellers} disabled={!enteringTravellers}>
          <label>Country code<select name="phoneCountryCode" autoComplete="section-contact tel-country-code" defaultValue={savedPhone?.code??'+91'}>{callingCodes.map(({code,label})=><option key={code} value={code}>{label}</option>)}</select></label>
          <label>Mobile number<input {...fieldProps('phone')} name="phone" type="tel" autoComplete="section-contact tel-national" defaultValue={savedPhone?.national??''} required maxLength={40} placeholder="Mobile number"/>{fieldError('phone')}</label>
        </fieldset>
      </div>
      <details className="review-contact-gst" open={gstRequired} hidden={!enteringTravellers}><summary>GST billing details{gstRequired?' · Required':' · Optional'}</summary><div className="form-row"><label>GST number<input {...fieldProps('gstNumber')} name="gstNumber" onChange={event=>setGstEntered(Boolean(event.target.value.trim()))} required={gstRequired} minLength={15} maxLength={15}/>{fieldError('gstNumber')}</label><label>Registered business name<input {...fieldProps('gstName')} name="gstName" required={gstRequired||gstEntered} maxLength={35}/>{fieldError('gstName')}</label><label>Billing address<input {...fieldProps('gstAddress')} name="gstAddress" maxLength={70}/>{fieldError('gstAddress')}</label></div></details>
    </fieldset>
  </section>;
  const departureField=<BookingDateInput name="date" label={product==='FLIGHT'?'Departure':'Check-in'} caption={inlineFlightSearch?'Depart':undefined} min={today} initial={searchPrefill.date} compact={inlineFlightSearch}
    previousDate={inlineFlightSearch&&<FlightAdjacentDay direction="previous" day={previousFlightDate} onPrepare={prepareNearbyDate} onSelect={criteria=>void search(null,criteria)}/>}
    nextDate={inlineFlightSearch&&<FlightAdjacentDay direction="next" day={nextFlightDate} onPrepare={prepareNearbyDate} onSelect={criteria=>void search(null,criteria)}/>}/>;
  const flightReturnField=product==='FLIGHT'&&flightJourney==='round-trip'?<BookingDateInput name="returnDate" label="Return date" caption={inlineFlightSearch?'Return':undefined} min={today} initial={returnDateDraft} onDateChange={setReturnDateDraft} compact={inlineFlightSearch}/>:undefined;
  const draftTravellerCount=adults+children+infants;
  const submitSearch=<button className="primary booking-search-submit" aria-label={product==='FLIGHT'?'Search flights':undefined} disabled={busy||(product==='HOTEL'&&destinationResolving)}>{busy?'Checking availability…':inlineFlightSearch?<><TravelIcon name="search" size={17}/>Search</>:product==='FLIGHT'?'Search flights':destinationResolving?'Finding your destination…':'Search stays'}</button>;
  const preferredAirlineChoices=[...new Map(groupFlights.flatMap(item=>item.sI.map(segment=>segment.fD.aI)).map(airline=>[airline.code||airline.name,airline])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  const selectedItinerary=quote?<SelectedJourneyReceipt context={<div className="review-selection-context">
            <h2 id="booking-review-title" tabIndex={-1}>{!checkoutConfigured?'Your reviewed selection':quote.product==='HOTEL'?'Hotel stay':'Flight itinerary'}</h2>
            <button type="button" className="inline-link" aria-label="Change selection" disabled={checkoutLocked} onClick={changeSelection}>Change <TravelIcon name="chevron" size={13}/></button>
          </div>} fallbackFlight={{title:quote.summary?.from&&quote.summary.to?summaryTitle:'Your selected flight',date:quote.summary?.date}} flights={reviewFlights} flightCriteria={flightCriteria} flightJourney={quote.product==='FLIGHT'?journeyLabel:undefined} totalMinor={quote.totalMinor} hotel={quote.product==='HOTEL'?{name:quote.hotelName||rooms?.name||savedHandoff?.hotel?.name||'Selected stay',property:rooms?.hid===selection?.hid?roomProperty:undefined,guests:party.length,rooms:reviewedRooms.length,inclusions:hotelRate.inclusions,bookingNotes:hotelRate.bookingNotes??undefined,checkIn:quote.summary?.checkIn,checkOut:quote.summary?.checkOut,room:hotelRoomLabel({roomInfo:quote.review.option?.roomInfo??selectedRoom?.roomInfo??[]}),meal:reviewedHotelMeal,cancellation:hotelCancellationLabel(quote.review.option?.cancellation,now??undefined)}:undefined}><h3>{quote.product==='FLIGHT'?'Your selected flights':'Your selected room'}</h3>{quote.product==='FLIGHT'?reviewFlights.map((flight,index)=><BookingFlightCard key={index} flight={flight} group={reviewedJourney==='one-way'?'ONWARD':reviewFlights.length===1?'COMBO':reviewedJourney==='round-trip'?(index===0?'ONWARD':'RETURN'):String(index+1)} busy={true} readOnly onSelect={()=>{}} selectedFareId={flight.totalPriceList[0]?.id}/>):<><p>{quote.hotelName||rooms?.name||savedHandoff?.hotel?.name||'Selected stay'}</p><h4>{hotelRoomLabel({roomInfo:quote.review.option?.roomInfo??selectedRoom?.roomInfo??[]})}</h4>{hotelRate.inclusions.length>0&&<ul>{hotelRate.inclusions.map(item=><li key={item}>{item}</li>)}</ul>}<p>{reviewedHotelMeal}</p>{hotelRate.bookingNotes&&<section><h4>Property instructions</h4><p className="stay-booking-notes">{hotelRate.bookingNotes}</p></section>}</>}<p className="muted">Search details are shown for your selection. The latest reviewed price and supplier conditions below take precedence.</p></SelectedJourneyReceipt>:null;
  return <><TravelHeader active={product==='FLIGHT'?'flights':'hotels'} mobileTitle={inlineFlightSearch?null:mobileHeading} mobileSubtitle={checkoutStarted?'Details & payment':resultMobileSubtitle}
    onMobileBack={checkoutStarted?(payment||paymentUncertain||recoveryBlocked?undefined:changeSelection):roomView?backToStays:shoppingHeader?()=>router.push('/'):undefined}
    onMobileEdit={results&&!checkoutStarted&&!showSearchScene&&!inlineFlightSearch?()=>{const panel=searchForm.current?.closest('details');if(!panel)return;panel.open=true;panel.scrollIntoView({block:'start'});searchForm.current?.querySelector<HTMLInputElement>(product==='HOTEL'?'input[name="city"]':'input:not([type=hidden])')?.focus({preventScroll:true});}:undefined}/><main id="main-content" className={`page-shell live-booking booking-workflow journey-flow revamp-journey revamp-booking${results||quote?' has-journey':''}${!checkoutStarted?' booking-shopping':' checkout-active'}${showSearchScene?' is-searching':''}${product==='HOTEL'&&results&&!checkoutStarted?' hotel-results-page':''}${product==='FLIGHT'&&results&&!checkoutStarted?' flight-results-page':''}${results&&!checkoutStarted?' results-only':''}${inlineFlightSearch?' destina-flight-results':''}`}>
    {!results&&!quote&&<nav className="revamp-booking-breadcrumb" aria-label="Booking breadcrumb">
      <Link href="/" className="back">Explore</Link><span aria-hidden="true">/</span>
      <span aria-current="page">{checkoutStarted?'Booking review':roomView?'Room selection':product==='FLIGHT'?'Flights':'Stays'}</span>
    </nav>}
    {showSearchScene&&<SearchJourneyPending product={product} context={pendingSearchContext} onStop={stopAvailabilitySearch}/>}
    {busy&&activity!=='Finding available journeys'&&!checkingSelection&&!checkingHotelId&&
      <BookingActivity id="booking-pending" title={`${activity}…`} detail="We’re checking the details. Please wait before trying again."/>}
    {snapshotLoading&&<BookingActivity title={`Restoring your ${product==='FLIGHT'?'flight':'hotel'} search…`}
      detail="Checking this browser’s search and dates." product={product}/>}
    {!inlineFlightSearch&&<div className="page-heading booking-intro"><div className="booking-heading-copy"><span className="booking-heading-icon" aria-hidden="true"><TravelIcon name={product === "FLIGHT" ? "plane" : "hotel"} size={28}/></span><div><h1>{checkoutStarted?('Checkout'):results?(product==='FLIGHT'?'Choose your flight':roomView?'Choose your room':'Choose your stay'):(product==='FLIGHT'?'Find your flight':'Find your stay')}</h1>{!results&&!quote&&<p>{product==='FLIGHT'?'Compare fares, flight times and baggage for your trip.':'Compare properties and room rates for your full stay.'}</p>}</div></div><span className="booking-test-badge">In Testing · No live bookings or payments</span></div>}
    {!checkoutConfigured&&<section className="booking-status info-message booking-availability-notice" aria-label="Online payment availability"><h2>Online payment is currently unavailable.</h2><p>Explore options and compare terms, but you cannot complete a booking here. Traveller details and new payments are disabled.</p><Link className="inline-link" href="/customer-support">Contact Max Travel for booking help →</Link></section>}
    {!results&&!quote&&!showSearchScene&&bookingProgress}
    <div className={quote?"booking-layout is-inline-checkout":"booking-layout"} hidden={showSearchScene}><div className="booking-main">
      {recovery.checking&&!hasPreviousCheckout&&<div className="booking-status info-message" role="status">Checking for an interrupted checkout…</div>}
      {hasPreviousCheckout&&<section className="white-card booking-recovery" aria-label="Interrupted checkout">
        <details open={!bookingDifferentTrip}>
        <summary><h2>{bookingDifferentTrip?'Previous payment status':'Check your previous payment'}</h2></summary>
        <p role="status">{recovery.message}</p>
        <p>{bookingDifferentTrip?'You can continue with a different trip. We’ll check for overlap before starting payment.':unpaidResumable?'Our records show this checkout is still open and unpaid. Resume it here, or search for another trip below; we’ll check for overlap before starting payment.':'You can check this payment here or continue with a different trip.'}</p>
        <div className="booking-recovery-actions">
          {!bookingDifferentTrip&&!payment&&!paymentUncertain&&<button type="button" className="primary" disabled={busy} onClick={bookDifferentTrip}>Book a different trip</button>}
          {!payment&&!paymentUncertain&&recovery.status&&(isResumableCheckout(recovery.status)||isResumableHostedCheckout(recovery.status))&&<button type="button" className="secondary" disabled={busy||recovery.checking} onClick={()=>void resumeInterrupted()}>Resume existing checkout · {money(recovery.status.amount)}</button>}
          {recovery.pending&&<button type="button" className="secondary" disabled={busy||recovery.checking} onClick={()=>{if(recovery.pending)void recovery.reconcile(recovery.pending);}}>Check payment status again</button>}
          {recovery.pendingCount>(recovery.pending?1:0)&&<button type="button" className="secondary" disabled={busy||recovery.checking} onClick={recovery.checkAnother}>Check another previous checkout</button>}
          <Link className="secondary" href="/my-trips">Open My trips</Link>
        </div>
        {/sign in/i.test(recovery.message)&&<Link className="inline-link" href={accountHref('/book?'+new URLSearchParams(submittedSearch).toString())}>Sign in to check your payment</Link>}
        </details>
      </section>}
      {!hasPreviousCheckout&&recovery.message&&<p className="info-message" role="status">{recovery.message} <Link href="/my-trips">My trips →</Link></p>}
      {!results&&!quote&&<div className="account-tabs booking-product-tabs" aria-label="Booking product"><button type="button" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} aria-pressed={product==='FLIGHT'} onClick={()=>switchProduct('FLIGHT')}><TravelIcon name="plane" size={17}/>Flights</button><button type="button" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} aria-pressed={product==='HOTEL'} onClick={()=>switchProduct('HOTEL')}><TravelIcon name="hotel" size={17}/>Stays</button></div>}
      {searchRecovery&&<section id="booking-search-recovery" tabIndex={-1} className="info-message" role="status"><h2>Search again to compare options</h2><p>Previous search results are not available in this tab. Search again to compare other options.</p><p>Your search criteria are kept below. No new availability request is made until you search.</p></section>}
      <details id="booking-search" className={`booking-search-panel${inlineFlightSearch?' has-inline-flight-search':''}${compactInlineSearch?' is-compact-inline':''}`} hidden={checkoutStarted} open={(inlineFlightSearch&&!compactViewport)||!results&&!quote} onToggle={event=>focusOpenedSearch(event.currentTarget)}>
        {results && hasFullSearchResults ? <summary className="booking-criteria-strip">
          <BookingSearchSummary criteria={submittedSearch} fromCity={originCity} toCity={arrivalCity} stay={product === 'HOTEL' ? hotelStayContext : null}/>
          {compactInlineSearch&&<span className="booking-criteria-edit"><TravelIcon name="search" size={14}/>Edit</span>}
        </summary> : <summary>
          <span className="search-panel-icon" aria-hidden="true"><TravelIcon name="search" size={18}/></span>
          {results || quote ? <><span>{summaryTitle}</span><small className="search-edit-label">Modify search</small></> : (product==='FLIGHT'?'Flight search details':'Stay search details')}
        </summary>}
      <form key={JSON.stringify(searchPrefill)} ref={searchForm} onInvalidCapture={noteInvalidLeg} onChange={()=>{if(incompleteLegs.length)setIncompleteLegs([]);if(searchValidation){setMessage('');setSearchValidation(false);}}} aria-label="Search availability" className={`white-card live-search${inlineFlightSearch?' flight-inline-search':''}`} onSubmit={event=>{event.preventDefault();void search(event.currentTarget);}}>
        <fieldset className="live-search-controls" disabled={busy||Boolean(quote)||Boolean(payment)||paymentUncertain||recoveryBlocked}>
          {product==='FLIGHT'&&(inlineFlightSearch?<FlightJourneyButtons value={flightJourney} onChange={changeFlightJourney}/>:<label>Journey type<select value={flightJourney} onChange={event=>changeFlightJourney(event.target.value as FlightJourney)}><option value="one-way">One way</option><option value="round-trip">Round trip</option><option value="multi-city">Multi-city</option></select></label>)}
          {inlineFlightSearch?<FlightResultsRoute from={searchPrefill.from||'BOM'} to={searchPrefill.to||'DEL'} departure={departureField} returning={flightReturnField} searchButton={submitSearch}/>:<>
            <div className="form-row">{product==='FLIGHT'?<><AirportPicker name="from" label="From airport" initialCode={searchPrefill.from||'BOM'}/><AirportPicker name="to" label="To airport" initialCode={searchPrefill.to||'DEL'}/></>:<><HotelDestination initialQuery={searchPrefill.city||''} initialHotelIds={parseHotelIds(searchPrefill.hotelIds)} initialRegionId={searchPrefill.regionId} initialDestinationCursor={searchPrefill.destinationCursor} onResolvingChange={setDestinationResolving}/><NationalitySelect initialValue={/^\d+$/.test(searchPrefill.nationality??'')?searchPrefill.nationality:'106'}/></>}</div>
            <div className="form-row">{departureField}{product==='HOTEL'&&<BookingDateInput name="end" label="Check-out" min={today} initial={searchPrefill.end}/>} {flightReturnField}</div>
          </>}
          {product==='FLIGHT'?<details className="booking-party-picker"><summary>{inlineFlightSearch&&<TravelIcon name="user" size={16}/>}<span className="booking-party-description"><strong>Travellers & cabin</strong><small>{inlineFlightSearch?`${draftTravellerCount} traveller${draftTravellerCount===1?'':'s'}`:<>{adults} adult{adults===1?'':'s'}{children?` · ${children} child${children===1?'':'ren'}`:''}{infants?` · ${infants} infant${infants===1?'':'s'}`:''}</>} · {cabin==='PREMIUM_ECONOMY'?'Premium economy':cabin.charAt(0)+cabin.slice(1).toLowerCase()}</small></span><span className="party-edit">Edit</span></summary><div className="form-row"><label>Adults<select value={adults} onChange={event=>{const count=Number(event.target.value);setAdults(count);setInfants(value=>Math.min(value,count));}}>{[1,2,3,4,5,6,7,8,9].map(count=><option key={count}>{count}</option>)}</select></label><label>Children · age 2–11<select value={children} onChange={event=>setChildren(Number(event.target.value))}>{[0,1,2,3,4,5,6,7,8].map(count=><option key={count}>{count}</option>)}</select></label><label>Infants · under 2<select value={infants} onChange={event=>setInfants(Number(event.target.value))}>{Array.from({length:adults+1},(_,count)=><option key={count}>{count}</option>)}</select></label><label>Cabin<select name="cabin" value={cabin} onChange={event=>setCabin(event.target.value)}><option value="ECONOMY">Economy</option><option value="PREMIUM_ECONOMY">Premium economy</option><option value="BUSINESS">Business</option><option value="FIRST">First</option></select></label></div><p className="muted">Children are aged 2–11. Each infant under 2 must travel with an adult.</p></details>:<><label>Rooms<select value={hotelOccupancy.length} onChange={event=>{const count=Number(event.target.value);setHotelOccupancy(current=>Array.from({length:count},(_,index)=>current[index]??{adults:2,childAge:[]}));}}>{[1,2,3,4].map(count=><option key={count}>{count}</option>)}</select></label>{hotelOccupancy.map((room,roomIndex)=><fieldset key={roomIndex}><legend>Room {roomIndex+1} · Guests</legend><div className="form-row"><label>Adults<select value={room.adults} onChange={event=>setHotelOccupancy(current=>current.map((value,index)=>index===roomIndex?{...value,adults:Number(event.target.value)}:value))}>{[1,2,3,4].map(count=><option key={count}>{count}</option>)}</select></label><label>Children<select value={room.childAge.length} onChange={event=>{const count=Number(event.target.value);setHotelOccupancy(current=>current.map((value,index)=>index===roomIndex?{...value,childAge:Array.from({length:count},(_,child)=>value.childAge[child]??'')}:value));}}>{[0,1,2,3].map(count=><option key={count}>{count}</option>)}</select></label>{room.childAge.map((age,childIndex)=><label key={childIndex}>Child {childIndex+1} age at check-in<input type="number" required min={0} max={17} value={age} onChange={event=>setHotelOccupancy(current=>current.map((value,index)=>index===roomIndex?{...value,childAge:value.childAge.map((child,i)=>i===childIndex?(event.target.value===''?'':Number(event.target.value)):child)}:value))}/></label>)}</div></fieldset>)}</>}
          {product==='FLIGHT'&&multiCity&&incompleteLegs.length>0&&<div className="multi-city-error-summary" role="alert"><strong>{incompleteLegs.length===1?`Flight ${incompleteLegs[0]} is incomplete.`:`Flights ${incompleteLegs.join(', ')} are incomplete.`}</strong> Choose both airports and a departure date for each flight.{incompleteLegs.map(leg=><button key={leg} type="button" className="link-button" onClick={()=>searchForm.current?.querySelector<HTMLElement>(leg===1?'.live-search-controls input:invalid, .live-search-controls [aria-invalid="true"]':`[data-flight-leg="${leg}"] :is(input:invalid,[aria-invalid="true"],input:not([type=hidden]))`)?.focus()}>Go to flight {leg}</button>)}</div>}
          {product==='FLIGHT'&&multiCity&&<div className="multi-city-legs">{Array.from({length:legCount-1},(_,index)=><fieldset key={index} data-flight-leg={index+2} aria-invalid={incompleteLegs.includes(index+2)||undefined} aria-describedby={incompleteLegs.includes(index+2)?`flight-leg-${index+2}-error`:undefined}><legend>Flight {index+2}</legend>{incompleteLegs.includes(index+2)&&<p id={`flight-leg-${index+2}-error`} className="multi-city-leg-error">Flight {index+2}: choose both airports and a departure date.</p>}<div className="form-row"><AirportPicker name={`leg-from-${index+1}`} label="From airport" initialCode={restoredLegs?.[index+1]?.from??''}/><AirportPicker name={`leg-to-${index+1}`} label="To airport" initialCode={restoredLegs?.[index+1]?.to??''}/><BookingDateInput name={`leg-date-${index+1}`} label="Departure" initial={restoredLegs?.[index+1]?.date} min={indiaToday()}/></div></fieldset>)}<button className="secondary" type="button" disabled={legCount>=6} onClick={()=>setLegCount(value=>value+1)}>+ Add flight</button>{legCount>2&&<button className="secondary" type="button" onClick={()=>setLegCount(value=>value-1)}>Remove last flight</button>}</div>}
          {inlineFlightSearch?<PreferredAirlines choices={preferredAirlineChoices} value={activeAirlineQuery} onChange={changePreferredAirline}/>:<><p className="muted search-footnote">{product==='FLIGHT'?'Up to 9 adults and children, plus infants. All results show the estimated total for all travellers.':'Set guests for each room. Child ages must match their dates of birth at check-in.'}</p>{submitSearch}</>}
        </fieldset>{quote&&<p className="muted">To edit your search, return to your selection first.</p>}
      </form></details>
      {busy&&verificationSelection&&checkingSelection&&<section className="white-card" role="status"><h2>Checking your selected {product==='HOTEL'?'room':'flight'}</h2><p>Your sign-in is verified. We’re confirming the latest price and availability.</p></section>}
      {verificationActive&&<section className="white-card checkout-verification-stage" aria-labelledby="booking-signin-title">
        <h2 id="booking-signin-title" tabIndex={-1}>{product==='HOTEL'?'Continue to guest details':'Continue to traveller details'}</h2>
        <div className="booking-verification-summary signin-selection-context"><strong>{product==='HOTEL'?rooms?.name||savedHandoff?.hotel?.name||'Selected stay':'Your selected flight'}</strong><p>{product==='HOTEL'?(savedHandoff?.hotel?.roomLabel||hotelRoomLabel({roomInfo:selectedRoom?.roomInfo??[]})):selectedJourney.map(flight=>flight.sI[0]?.da.code+' → '+flight.sI.at(-1)?.aa.code+' · '+travelDateTimeLabel(flight.sI[0]?.dt)).join(' / ')}</p>{product==='FLIGHT'&&<p>Selected fare: {selectedJourney.flatMap(flight=>flight.totalPriceList.map(fare=>fareDecisionName(fare))).join(' / ')}</p>}{product==='HOTEL'&&selectedHotelMeal&&<p>{selectedHotelMeal}</p>}{selectedEstimate!==null&&<p className="booking-verification-estimate"><strong>{money(selectedEstimate)}</strong> estimated {product==='HOTEL'?'stay total':'total for all travellers'}</p>}<p className="muted">Your choice stays here. We’ll confirm the latest price and availability before you enter traveller details.</p></div>
        <CheckoutVerification initialEmail={customerEmail(checkoutSession?.user)} initialPhoneNumber={checkoutSession?.user.phoneNumber??undefined} onVerified={continueVerifiedSelection}/>
        <div className="booking-verification-actions"><button type="button" className="secondary" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} onClick={()=>{if(product==='HOTEL')returnToRoomOptions();else backToFlightResults();}}>{product==='HOTEL'?'Back to room options':'Back to flights'}</button></div>
      </section>}
      <div id="booking-feedback" tabIndex={-1}>{message&&!verificationActive&&<div className="booking-status info-message" role="alert" tabIndex={-1}>
        <p>{message}</p>{quote?.quoteId===extrasRefreshBlockedQuote&&selection&&<button type="button" className="secondary" disabled={busy} onClick={()=>void review(selection,true,true,true)}>Review price without saved extras</button>}{retryFlightReview&&product==='FLIGHT'&&!quote&&<button type="button" className="secondary" disabled={busy} onClick={()=>void review(retryFlightReview)}>Retry fare check</button>}{hotelReviewFailed&&rooms&&!quote&&<div className="hotel-review-recovery"><p>Choose another room or refresh the available options. Your search details are kept.</p><button type="button" className="secondary" disabled={busy} onClick={()=>{setHotelReviewFailed(false);setMessage('');void loadHotelRooms({tjHotelId:rooms.hid,name:rooms.name,property:roomProperty},rooms.searchId);}}>Refresh room options</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setHotelReviewFailed(false);setMessage('');backToStays();}}>Browse other stays</button></div>}
        {!signInRequired&&/sign in/i.test(message)&&<Link className={signInWithoutSelection?"primary signin-search-again":"inline-link"} href={accountHref('/book?'+new URLSearchParams(Object.fromEntries(Object.entries(submittedSearch).filter(([key])=>!signInWithoutSelection||!['resumeSelection','resumeReview','selectionKey','autoSearch'].includes(key)))).toString())}>{signInWithoutSelection?'Sign in, then search again':'Sign in or create an account'}</Link>}
        {freshSearchRequired&&!payment&&!paymentUncertain&&<button className="secondary" type="button" disabled={busy||recoveryBlocked} onClick={recoverSearch}>Start a fresh search</button>}{(payment||paymentUncertain)&&<div className="booking-recovery-actions"><button type="button" className="secondary" disabled={busy} onClick={bookDifferentTrip}>Book a different trip</button><Link className="inline-link" href="/my-trips">View payment and booking status →</Link></div>}
      </div>}</div>

      {results&&!hasFullSearchResults&&!quote&&!signInRequired&&<section id="saved-selection-recovery" tabIndex={-1} className="white-card saved-selection-recovery" aria-label="Saved selection"><h2>Your saved selection</h2><p>This tab has your selected option, not the complete previous search results. No price or availability is confirmed; nothing is reserved. For privacy, traveller and contact details must be entered again after a reload.</p>{product==='FLIGHT'?selectedJourney.map((flight,index)=><div key={index}><h3>{flight.sI[0]?.da.code} → {flight.sI.at(-1)?.aa.code}</h3><p>{flight.sI[0]?.fD.aI.name} · {travelDateTimeLabel(flight.sI[0]?.dt)}</p><p>Selected fare: {flight.totalPriceList.map(fare=>fareDecisionName(fare)).join(' / ')}</p></div>):savedHandoff?.hotel&&<div><h3>{savedHandoff.hotel.name}</h3><p>{savedHandoff.hotel.roomLabel}</p>{savedHandoff.hotel.mealBasis&&<p>{savedHandoff.hotel.mealBasis.replaceAll('_',' ')}</p>}</div>}{busy&&checkingSelection?<p role="status">Checking the current price and conditions… Nothing is reserved yet.</p>:resumeSelection&&!hasVerifiedCustomerIdentity(checkoutSession?.user)?<><p>Verify your email to reopen your saved selection and check the current price. Your flight or room is checked again at this step.</p><CheckoutVerification initialEmail={checkoutSession?.user.email} onVerified={continueVerifiedSelection}/></>:<>{savedHandoff&&<button type="button" className="primary" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} onClick={()=>void review(savedHandoff.selection)}>Check current price and conditions</button>}<p>To compare other options, search again using your retained criteria.</p></>}<button type="button" className="secondary" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} onClick={recoverSearch}>Search again</button></section>}

      {results&&hasFullSearchResults&&<section id="booking-results" className="live-results" hidden={checkoutStarted||showSearchScene||(product==='HOTEL'&&roomView)} aria-label="Available options" aria-busy={busy&&!switchingDate}>
        {product==='FLIGHT'?<div className="flight-results-breadcrumb-row">
          <nav className="revamp-booking-breadcrumb" aria-label="Booking breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/flights">Flights</Link><span aria-hidden="true">/</span><span aria-current="page">{submittedLegs?.length?'Multi-city':`${originCity||submittedSearch.from} to ${arrivalCity||submittedSearch.to}`}</span></nav>
          {timeline.length>0&&<details className="flight-nearby-comparison" ref={restoreDateComparison}><summary>Compare nearby dates<span className="flight-nearby-current"> · {travelDateLabel(submittedSearch.date)} selected</span></summary><FlightDateTimeline days={timeline} selectedDate={submittedSearch.date} returnDate={submittedSearch.returnDate} pendingDate={switchingDate} disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} onPrepare={prepareNearbyDate} onSelect={criteria=>void search(null,criteria)} showFares={showTimelineFares} fares={timelineCalendar.days} pendingFares={timelineCalendar.pending}/></details>}
          {cheaperDay&&<p className="flight-cheaper-day" role="note"><TravelIcon name="bell" size={15}/><span>Fares from <strong>{displayMoney(cheaperDay.minor)}</strong> per adult on {travelDateLabel(cheaperDay.date)}, about {displayMoney(cheaperDay.saving)} less than your date.</span><button type="button" className="inline-link" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} onClick={()=>void search(null,cheaperDay.criteria)}>Search {travelDateLabel(cheaperDay.date)}</button></p>}
          {!checkoutStarted&&<MaxAiInlineAction ariaLabel="Open Max AI travel assistant"/>}
        </div>:<nav className="revamp-booking-breadcrumb" aria-label="Booking breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/hotels">Hotels</Link><span aria-hidden="true">/</span><span aria-current="page">{submittedSearch.city||'Hotel results'}</span></nav>}
        {switchingDate&&<div id="booking-pending" className="flight-date-progress"><div role="status" aria-label="Search and booking activity"><span className="booking-spinner" aria-hidden="true"/><strong>Checking flights for {travelDateLabel(switchingDate)}…</strong></div><button className="secondary" type="button" onClick={stopAvailabilitySearch}>Stop search</button></div>}
        {product==='FLIGHT'&&!switchingDate&&<>
          {pairedFares&&<div className="flight-group-tabs" aria-label="Choose each flight">{fareGroups.map(group=><button type="button" key={group} className={shownGroup===group?'is-active':''} aria-pressed={shownGroup===group} disabled={busy} onClick={()=>{setActiveGroup(group);resetFlightGroupRefinements();}}>{groupLabel(group)} {selectedFares[group]?'✓':''}</button>)}</div>}
          {pairedFares&&<FlightSelectionSummary groups={fareGroups.map(group=>{const fare=selectedFare(group);return {group,fare,flight:groups[group]?.find(item=>item.totalPriceList.some(option=>option.id===fare?.id))};})} activeGroup={shownGroup} busy={busy} checking={Boolean(busy&&checkingSelection)} allSelected={allSelected} onChange={changeFlightGroup} onReview={()=>void review({priceIds:fareGroups.map(group=>selectedFares[group])})}/>}
          <div className="flight-shopping">
          {!checkoutStarted&&<FlightDesktopFilters {...flightFilterProps} flights={groupFlights.map(comparableFlight)} topAction={priceAlert&&<FlightPriceAlertButton disabled={busy} onClick={openPriceAlert}/>}/>}
          <div className="flight-shopping-list">
          <div className="flight-shopping-sort-row booking-results-toolbar">
            <BookingResultsHeading id="flight-results-title"
              title={pairedFares?(allSelected&&shownGroup===fareGroups.at(-1)?(fareGroups.length===2?'Both flights selected':'All flights selected'):`Choose your ${groupLabel(shownGroup).toLowerCase()} flight`):submittedLegs?.length?'Multi-city flights':`Flights from ${originCity||submittedSearch.from} to ${arrivalCity||submittedSearch.to}`}
              context={!pairedFares?`${resultJourney} · ${flightDisplayDate} · ${mobileParty}`:undefined}
              status={`${flightRows.length} ${flightRows.length===1?'flight':'flights'} found`} level={1}/>
            <div className="stitch-sort-buttons"><FlightResultShortcuts flights={flightRows} group={shownGroup} isCompatible={compatibleFare} sortBy={effectiveSort} onSort={changeFlightSort} disabled={busy}/></div>
          <div className="flight-comparison-bar">
            {flightRows.length>0&&<div className="flight-sort-heading">
              <span>Sort by</span>
              <p id="flight-sort-fare-scope">Estimated fares for all travellers</p>
            </div>}
            {!checkoutStarted&&<FlightResultsControls {...flightFilterProps} flights={groupFlights.map(comparableFlight)} summary={flightRows.length>0&&<div className="flight-results-count-and-alert">
              <p className="flight-visible-count" role="status">Showing <strong>1–{visibleFlightRows.length}</strong> of {flightRows.length} {flightRows.length===1?'flight':'flights'}{lowestVisiblePrice!==null&&<span className="flight-visible-lowest"> · lowest <strong>{displayMoney(lowestVisiblePrice)}</strong></span>}</p>
              {priceAlert&&visibleFlightRows.length<3&&<FlightPriceAlertButton compact disabled={busy} onClick={openPriceAlert}/>}
            </div>}/>}
          </div></div>
          {flightRows.length>0&&shownGroup!=='COMBO'&&<FlightResultColumns/>}
          {visibleFlightRows.length>0&&<FlightDeskLink/>}
          {visibleFlightRows.map((flight,index)=><Fragment key={`${shownGroup}-${flight.totalPriceList[0]?.id??index}`}>
            <BookingFlightCard flight={flight} group={shownGroup} journeyContext={`${resultJourney} · ${mobileParty}`} seatInventoryScope={seatInventoryScope} selectionMode={pairedFares?'leg':'review'} busy={busy} checkingFareId={checkingSelection?.priceIds?.find(id=>flight.totalPriceList.some(fare=>fare.id===id))} selectedFareId={selectedFares[shownGroup]} onSelect={(fare,trigger)=>chooseFare(shownGroup,fare,trigger)} isCompatible={compatibleFare} onChangeOutbound={shownGroup==='RETURN'&&onwardFare?()=>changeFlightGroup('ONWARD'):undefined} onEditSearch={editFlightSearch}/>
            {index===5&&shownGroup==='ONWARD'&&arrivalCity&&<FlightTripIdeas destination={arrivalCity}/>}
            {(index===2||index===9)&&priceAlert&&<FlightPriceAlertBanner route={priceAlert.route} disabled={busy} onClick={openPriceAlert}/>}
          </Fragment>)}
          {flightRows.length>flightShown&&<div className="flight-load-more"><p className="muted" role="status">Showing {Math.min(flightShown,flightRows.length)} of {flightRows.length} flights</p><button type="button" className="secondary" disabled={busy} onClick={showMoreFlights}>Show {Math.min(FLIGHT_PAGE,flightRows.length-flightShown)} more flights</button></div>}
          {!flightRows.length&&<div className="empty-results">
            <h3>{groupFlights.length?'No flights match these filters':'No flights found for these airports'}</h3>
            <p>{groupFlights.length?'Clear the filters to see all flights for this search.':'Try a different date, route or cabin. Your search details are kept.'}</p>
            {groupFlights.length?<button className="secondary" type="button" disabled={busy} onClick={()=>{changeFlightStops('ALL');changeFlightCarriers([]);setAllianceFilters([]);setDepartureWindows([]);setArrivalWindows([]);setBagOnly(false);setMaxConnection('');setConnections([]);setFlightBudget('');requestAnimationFrame(focusFlightResults);}}>Reset filters</button>:<button className="primary" type="button" disabled={busy} onClick={editFlightSearch}>Edit flight search</button>}
          </div>}
          </div></div>
        </>}
        {product==='HOTEL'&&<HotelResults destination={submittedSearch.city} active={!checkoutStarted&&!roomView} key={results.searchId} hotels={results.results.hotels??[]} context={hotelStayContext} checkingHotelId={checkingHotelId} metadataStatus={results.propertyContentPending?'loading':results.propertyContentUnavailable||results.results.hotels?.some(hotel=>hotel.propertyContentStatus==='unavailable')?'unavailable':'ready'} busy={busy||loadingMoreHotels} searchId={results.searchId} hasMore={Boolean(submittedSearch.regionId&&hotelNextCursor)} loadingMore={loadingMoreHotels} loadMoreError={hotelMoreError} onLoadMore={()=>void loadMoreHotels()} onEditSearch={()=>editHotelSearch('city')} onChoose={chooseHotel}/>}
      </section>}
      {rooms&&roomView&&!checkoutStarted&&product==='HOTEL'&&<HotelDetailView name={rooms.name} options={rooms.options} property={roomProperty} context={hotelStayContext} metadataStatus={roomListing?.propertyContentStatus==='pending'?'loading':roomListing?.propertyContentStatus==='unavailable'?'unavailable':'ready'} roomsStatus={roomsStatus} roomsError={roomsError} onRetry={()=>void loadHotelRooms({tjHotelId:rooms.hid,name:rooms.name,property:roomProperty},rooms.searchId)} galleryOpen={galleryOpen} onGalleryChange={changeHotelGallery} busy={busy} checkingOptionId={checkingSelection?.optionId} selectedOptionId={selectedRoom?.optionId} now={now} onBack={backToStays} onEditSearch={()=>editHotelSearch('date')} onReview={optionId=>void review({hid:rooms.hid,optionId})}/>}
      {quote&&<form ref={checkoutForm} noValidate id="booking-review" aria-label="Review and travellers" className={`white-card booking-review is-inline-checkout stitch-checkout ${enteringTravellers?'checkout-step-travellers':'checkout-step-review'}${flightReview?' flight-reference-checkout':' hotel-checkout-reference'}`}
        onKeyDown={event=>{
          if(event.key!=='Enter'||!(event.target instanceof HTMLInputElement))return;
          event.preventDefault();
          if(flightReview&&!enteringTravellers&&!checkoutLocked&&event.target.name==='email')showTravellerStep();
        }}
        onSubmit={event=>{
          event.preventDefault();
          if(enteringTravellers&&(event.nativeEvent as SubmitEvent).submitter?.classList.contains('booking-continue'))void submitCheckout(event.currentTarget);
        }}>

        <header className="booking-checkout-hero">
          <ol className="booking-checkout-progress" aria-label="Booking progress">{journeySteps.map((label,index)=>progressStep(label,index,2+Number(enteringTravellers)))}</ol>
          <h1 id="checkout-stage-title" tabIndex={-1}>{enteringTravellers?(quote.product==='HOTEL'?'Who’s staying?':'Who’s travelling?'):'Review your trip'}</h1>
          <p>{enteringTravellers?'Enter the details required to complete your booking.':'Check the itinerary, price and booking conditions before continuing.'}</p>
          <div className="booking-checkout-context-row">
            <div className="booking-review-context"><strong>{summaryTitle}</strong><span>{flightReview&&`${journeyLabel} · `}{party.length} {quote.product==='HOTEL'?'guest':'traveller'}{party.length===1?'':'s'}</span>{enteringTravellers&&!checkoutLocked&&!extrasPending&&<button type="button" onClick={()=>{savePrivateDraft();setTravellersStep(false);requestAnimationFrame(()=>document.getElementById('checkout-stage-title')?.focus());}}>Review trip</button>}</div>
            {flightReview&&<div className="checkout-stages">{reviewExpiry}</div>}
          </div>
        </header>

        {!checkoutConfigured&&<section className="review-unavailable" aria-label="Payment unavailable"><h3>Payment unavailable</h3><p>This selection has been reviewed, but no booking has been made. Online payment and traveller entry are disabled.</p><div><button type="button" className="primary" disabled={busy||Boolean(payment)||paymentUncertain||recoveryBlocked} onClick={()=>{setQuote(null);setExtrasPending(false);if(product==='HOTEL')backToStays();else backToFlightResults();}}>Back to results</button><Link className="secondary" href="/customer-support">Contact MaxTravel</Link></div></section>}
        {previousReview&&<RefreshedTerms before={previousReview} after={quote} extrasRefresh={quote.extrasRefresh}/>}
        {!enteringTravellers&&initialPriceChange?.quoteId===quote.quoteId&&initialPriceChange.reviewedMinor===quote.totalMinor&&!extrasPending&&<InitialReviewPriceNotice change={initialPriceChange} product={quote.product} estimateBreakdown={initialPriceChange.estimateBreakdown} reviewedBreakdown={quote.priceBreakdown}/>}
        {!flightReview&&<div className="checkout-stages">{reviewExpiry}</div>}
        <div className="booking-inline-grid"><div className="booking-details-column">
          {!enteringTravellers&&selectedItinerary}
        {flightReview&&enteringTravellers&&<button type="button" className="flight-mobile-itinerary" onClick={showSelectedFlightItinerary}><TravelIcon name="airplane" size={20}/><span><strong>{summaryTitle}</strong><small>{travelDateLabel(quote.summary?.date)}</small></span><span>Itinerary <TravelIcon name="chevron" size={15}/></span></button>}
        {Boolean(quote.review.alerts)&&<div className="info-message"><strong>Supplier update</strong><SupplierPolicy title="Review these fare alerts" value={quote.review.alerts}/></div>}
        <details id="booking-fare-conditions" className="review-conditions" open={cancellationNeedsAttention&&(flightReview||!enteringTravellers)}>
          <summary>{flightReview?<><TravelIcon name="bag" size={16}/><strong>Notices</strong><span aria-hidden="true">|</span>Baggage &amp; policies</>:'Stay conditions, cancellation & documents'}</summary>
          {hasCancellationTerms?(quote.product==='HOTEL'&&quote.review.option?.cancellation?<HotelCancellationTimeline value={quote.review.option.cancellation}/>:<SupplierPolicy title="Cancellation and fare rules" value={cancellationTerms}/>):<section className="supplier-policy" aria-label="Cancellation and fare rules"><h4>Cancellation and fare rules</h4><p className="policy-note">Cancellation terms unavailable. Do not assume this fare is refundable. Contact support for the terms before paying.</p></section>}
          <section className="supplier-policy" aria-label="Required booking details"><h4>Required booking details</h4>{requiredBookingDetails.length?<ul className="fare-features">{requiredBookingDetails.map(detail=><li key={detail}>{detail}</li>)}</ul>:<p className="policy-note">No additional documents are requested in this review. Traveller names must match their travel documents.</p>}</section>
          {flightReview&&enteringTravellers&&<FlightReviewBaggage terms={quote.review.terms}/>}
        </details>
        {flightReview&&!enteringTravellers&&<FlightReviewBaggage terms={quote.review.terms}/>}
        {guestErrors.length>0&&<section id="traveller-errors" className="guest-error-summary" role="alert" aria-labelledby="traveller-errors-title" tabIndex={-1}><h3 id="traveller-errors-title">Check these details before payment</h3><p>Your entries are kept. Correct the highlighted fields before paying.</p><ul>{guestErrors.map((issue,index)=><li key={`${issue.path}:${index}`}><button type="button" onClick={()=>focusGuestIssue(issue)}>{guestIssueLabel(issue)}: {issue.message}</button></li>)}</ul></section>}
        <fieldset id="booking-traveller-details" className="booking-traveller-fields" onChange={event=>{if(checkoutForm.current)updateGuestDetails(checkoutForm.current,event.target);}} disabled={!checkoutConfigured||checkoutLocked||!enteringTravellers} hidden={!checkoutConfigured||!enteringTravellers}>
          <div className="review-guests"><h3>{flightReview?<span className="flight-review-section-number" aria-hidden="true">1</span>:<TravelIcon name="user" size={20}/>} {quote.product==='HOTEL'?'Guest details':'Traveller details'}</h3>
          {party.map((pt,index)=>{
            const dobRequired=pt!=='ADULT'||Boolean(quote.review.conditions?.dob?.adobr)||insuranceOpted;
            const panRequired=panRequiredForTraveller(quote.review,quote.product==='HOTEL'?hotelParty:party.map(pt=>({pt})),index);
            const passportField=<label>Passport number{passportRequired?'':' (optional)'}<input {...fieldProps(`passport-${index}`)} name={`passport-${index}`} required={passportRequired} maxLength={30} autoComplete="off"/>{fieldError(`passport-${index}`)}</label>;
            const expiryField=<label>Passport expiry{expiryRequired?'':' (optional)'}<input {...fieldProps(`expiry-${index}`)} name={`expiry-${index}`} required={expiryRequired} type="date"/>{fieldError(`expiry-${index}`)}</label>;
            const nationalityField=<label>Passport nationality · 2-letter code<input {...fieldProps(`nationality-${index}`)} name={`nationality-${index}`} required={passportRequired} pattern="[A-Za-z]{2}" maxLength={2} placeholder="IN"/>{fieldError(`nationality-${index}`)}</label>;
            // PAN is collected only when the supplier review flags it as required.
            const panField=panRequired?<label>PAN<input {...fieldProps(`pan-${index}`,`pan-hint-${index}`)} name={`pan-${index}`} required={panRequired} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" maxLength={10} autoComplete="off" autoCapitalize="characters" spellCheck={false}/><small id={`pan-hint-${index}`} className="document-field-hint">{quote.product==='HOTEL'?'This room rate requires PAN for the primary guest only.':'The airline requires PAN for this fare.'}</small>{fieldError(`pan-${index}`)}</label>:null;
            const documentFields=[{key:"passport",required:passportRequired,field:passportField},{key:"expiry",required:expiryRequired,field:expiryField},{key:"nationality",required:passportRequired,field:nationalityField},{key:"pan",required:panRequired,field:panField}].filter(item=>item.field);
            return <fieldset key={index} className="traveller-card"><legend>{quote.product==='HOTEL'?`Room ${hotelParty[index].roomIndex+1} · `:''}{pt==='ADULT'?'Adult':pt==='CHILD'?'Child':'Infant'} {index+1}</legend><p className="muted">Enter the name exactly as shown on the travel document.</p>{checkoutSession&&<SavedProfileFill index={index} type={pt}/>}<div className="form-row traveller-identity"><label>Title<select {...fieldProps(`title-${index}`)} name={`title-${index}`} autoComplete={`section-traveller${index} honorific-prefix`} defaultValue={pt==='ADULT'?'Mr':'Master'}><option>Mr</option><option>Ms</option><option>Mrs</option><option>Master</option><option>Miss</option></select>{fieldError(`title-${index}`)}</label><label>First name<input {...fieldProps(`first-${index}`)} name={`first-${index}`} required maxLength={80} autoComplete={`section-traveller${index} given-name`}/>{fieldError(`first-${index}`)}</label><label>Last name<input {...fieldProps(`last-${index}`)} name={`last-${index}`} required maxLength={80} autoComplete={`section-traveller${index} family-name`}/>{fieldError(`last-${index}`)}</label>{dobRequired&&<label>Date of birth<input {...fieldProps(`dob-${index}`)} name={`dob-${index}`} type="date" autoComplete={`section-traveller${index} bday`} max={indiaToday()} required/>{fieldError(`dob-${index}`)}</label>}</div>{!dobRequired&&<details><summary>Add date of birth (optional)</summary><label>Date of birth<input {...fieldProps(`dob-${index}`)} name={`dob-${index}`} type="date" autoComplete={`section-traveller${index} bday`} max={indiaToday()}/>{fieldError(`dob-${index}`)}</label></details>}{documentFields.some(item=>item.required)&&<div className="required-documents"><h4>Required for this booking</h4><div className="form-row">{documentFields.filter(item=>item.required).map(item=><div className="document-field" key={item.key}>{item.field}</div>)}</div></div>}{documentFields.some(item=>!item.required)&&<details><summary>{quote.product==='HOTEL'?'Travel documents (optional)':'Travel documents (optional for this fare)'}</summary><div className="form-row">{documentFields.filter(item=>!item.required).map(item=><div className="document-field" key={item.key}>{item.field}</div>)}</div></details>}</fieldset>;
          })}
          <details open={emergencyRequired}><summary>Emergency contact{emergencyRequired?' · Required':' · Optional'}</summary><div className="form-row"><label>Contact name<input {...fieldProps('emergencyName')} name="emergencyName" onChange={event=>setEmergencyEntered(Boolean(event.target.value.trim()))} required={emergencyRequired} maxLength={100}/>{fieldError('emergencyName')}</label><label>Contact email<input {...fieldProps('emergencyEmail')} name="emergencyEmail" required={emergencyRequired||emergencyEntered} type="email"/>{fieldError('emergencyEmail')}</label><label>Contact phone with country code<input {...fieldProps('emergencyPhone')} name="emergencyPhone" required={emergencyRequired||emergencyEntered} type="tel" minLength={10} maxLength={20}/>{fieldError('emergencyPhone')}</label></div></details>
          </div>
          {extrasResetNotice&&<p className="info-message" role="status">Unapplied changes to flight extras were cleared on refresh. Open flight extras to make those changes again.</p>}
          {quote.product==='FLIGHT'&&<details id="booking-flight-extras" className="checkout-optional-extras"><summary><span>Seats, meals & extra baggage</span><small>{extrasPending==='saving'?'Updating total…':extrasPending?'Needs attention':quote.savedFlightExtrasCount?`${quote.savedFlightExtrasCount} saved`:'Optional'}</small></summary><CheckoutExtras key={quote.quoteId} quoteId={quote.quoteId} disabled={busy||expired} onPending={setExtrasPending} onSaved={(total,savedFlightExtrasCount)=>{setPreviousReview(null);setPromoRevision(n=>n+1);setExtrasResetNotice(false);setQuote(current=>current?.quoteId===quote.quoteId?{...current,totalMinor:total,savedFlightExtrasCount,discountMinor:0,promoCode:null}:current);}}/></details>}
          {quote.product==='FLIGHT'&&<CheckoutInsurance key={quote.quoteId} quoteId={quote.quoteId} form={checkoutForm} disabled={busy||expired} onOptedChange={setInsuranceOpted} onSaved={total=>{setPreviousReview(null);setPromoRevision(n=>n+1);setQuote(current=>current?.quoteId===quote.quoteId?{...current,totalMinor:total,discountMinor:0,promoCode:null}:current);}}/>}
          {!flightReview&&checkoutContact}
        </fieldset>
        {flightReview&&checkoutConfigured&&<div className="flight-booking-contact" onChange={event=>{if(checkoutForm.current)updateGuestDetails(checkoutForm.current,event.target);}}>{checkoutContact}</div>}
        {enteringTravellers&&flightReview&&selectedItinerary}
        </div>
        <aside ref={checkoutSummaryRef} id="booking-summary" className="booking-summary booking-review-column" aria-label="Your journey summary">
          <h3 className="checkout-summary-kicker" id="checkout-summary-heading" tabIndex={-1}>{checkoutConfigured?'Review your booking':'Your journey summary'}</h3>
          {flightReviewContext}
          {enteringTravellers&&quote.product==='HOTEL'&&selectedItinerary}

          <details className="checkout-price-breakdown" open>
            <summary><span>{quote.product==='HOTEL'?'Stay price breakdown':'Fare breakdown'}</span><small>INR · {quote.product==='HOTEL'?'entire stay':'all travellers'}</small></summary>
            <dl className="booking-summary-lines">
              <div className="summary-party-count"><dt>{quote.product==='HOTEL'?'Guests':'Travellers'}</dt><dd>{party.length}{quote.product==='HOTEL' ? ` · ${reviewedRooms.length} room${reviewedRooms.length===1?'':'s'}` : ''}</dd></div>
              {quote.priceBreakdown ? bookingPriceLines(quote.product,quote.priceBreakdown).map(([label,amount])=><div key={label}><dt>{label}</dt><dd>{money(amount)}</dd></div>) : <div><dt>Reviewed {quote.product==='HOTEL'?'stay':'fare'}</dt><dd>{money(reviewBase)}</dd></div>}
              {quote.totalMinor+(quote.discountMinor??0)!==reviewBase&&<div><dt>Selected flight extras</dt><dd>{money(quote.totalMinor+(quote.discountMinor??0)-reviewBase)}</dd></div>}
              {Boolean(quote.discountMinor)&&<div><dt>Promo {quote.promoCode}</dt><dd>−{money(quote.discountMinor!)}</dd></div>}
              <div className="booking-total"><dt>{checkoutConfigured?'Total payable':'Reviewed total'}</dt><dd>{money(quote.totalMinor)}</dd></div>
              {quote.product==='HOTEL'&&<div className="checkout-pay-split checkout-pay-now"><dt>Pay now</dt><dd>{money(quote.totalMinor)}</dd></div>}
              {quote.product==='HOTEL'&&<div className="checkout-pay-split checkout-pay-property"><dt>Pay at property</dt><dd>Not confirmed by the supplier</dd></div>}
              {quote.product==='HOTEL'&&<div className="checkout-pay-split checkout-stay-times"><dt>Check-in / check-out times</dt><dd>Set by the property; not supplied for this booking</dd></div>}
            </dl>
            <p className="muted">{quote.product==='HOTEL'?'For all guests and rooms. Local charges such as city tax or a deposit, if any, are set by the property and paid there.':'For all travellers. Supplier taxes and applicable booking charges are included in the reviewed total.'}</p>
          </details>
          <div className="checkout-summary-policy">
            <button type="button" className="inline-link" aria-controls="booking-fare-conditions" onClick={()=>showCheckoutDisclosure('booking-fare-conditions')}>View cancellation rules</button>
          </div>
          {checkoutConfigured&&!enteringTravellers&&panNotice&&<p className="checkout-pan-notice" role="note"><TravelIcon name="shield" size={16}/><span><strong>{panNotice}</strong> The supplier asks for it to issue this booking. Keep it ready, or go back to choose another {quote.product==='HOTEL'?'room':'fare'}.</span></p>}
          {checkoutConfigured&&!enteringTravellers&&<div className="booking-review-next-dock">
            <span className="booking-review-next-total" aria-hidden="true"><small>Reviewed total</small><strong>{money(quote.totalMinor)}</strong></span>
            <button type="button" className="primary booking-travellers-next" disabled={checkoutLocked} onClick={showTravellerStep}>{quote.product==='HOTEL'?'Continue to guests':'Continue to travellers'} <TravelIcon name="chevron" size={17}/></button>
            {reviewPriceAlert}
          </div>}
          {!checkoutConfigured&&reviewPriceAlert}
          {checkoutConfigured&&enteringTravellers&&<>

            <CheckoutPromo actionsRef={promoActions} key={`${quote.quoteId}:${promoRevision}`} quoteId={quote.quoteId} needsConfirmation={uncertainPromoQuote===quote.quoteId} disabled={checkoutLocked||expired||needsReview||Boolean(extrasPending)} onBusy={pending=>{busyRef.current=pending;setBusy(pending);if(pending)setActivity('Confirming promo total');}} onUncertain={uncertain=>setUncertainPromoQuote(uncertain?quote.quoteId:null)} onUpdate={result=>setQuote(current=>current?.quoteId===result.quoteId?{...current,totalMinor:result.totalMinor,discountMinor:result.discountMinor,promoCode:result.code}:current)}/>
            {billingRequired&&<BillingFields addressRequired={quote.product==='FLIGHT'} disabled={checkoutLocked}/>}
            {previousReview&&!payment&&!paymentUncertain&&!expired&&!needsReview&&!providerUnavailable&&<p className={`checkout-refresh-guidance${refreshUnchanged?' is-unchanged':' is-changed'}`} role="status">{refreshUnchanged?'Price and comparable terms rechecked. Your details are kept; choose Agree & pay below to open secure checkout.':'The price review is updated. Check the refreshed terms above before you pay.'}</p>}
            {uncertainPromoQuote===quote.quoteId&&<div className="info-message" role="status" aria-label="Promo total confirmation"><p>{expired||needsReview?'Your promo total is unconfirmed. Check the latest price to continue with a fresh quote.':'Payment is paused until you apply or remove the promo code to confirm the total.'}</p></div>}
            {extrasPending&&<div className="checkout-pending-extras">
              <p role="status">{expired||needsReview?'Check the latest price, then choose your extras again.':extrasPending==='saving'?'Adding your flight extras and updating the total…':'Your flight extras could not be added.'}</p>
              {!expired&&!needsReview&&extrasPending==='failed'&&<button type="button" className="inline-link" aria-controls="booking-flight-extras" onClick={()=>showCheckoutDisclosure('booking-flight-extras')}>Fix flight extras</button>}
            </div>}
            {!payment&&!paymentUncertain&&<p id="checkout-consent" className="checkout-acknowledgement">By paying, you accept the total, supplier rules and <Link href="/terms-of-use" target="_blank" rel="noopener noreferrer">booking terms</Link>. Confirmation follows once the supplier accepts your booking.</p>}
            <div className={`checkout-submit-action${!paymentUncertain?' mobile-booking-action':''}`}>
              <div className="mobile-action-total"><button type="button" className="checkout-summary-jump" aria-label="View booking summary" aria-controls="booking-summary" onClick={showCheckoutSummary}><small>View summary</small><strong>{money(quote.totalMinor)}</strong></button></div>
              {paymentUncertain?<Link className="primary" href="/my-trips">Check payment status in My trips</Link>:<button type={priceRefreshNeeded&&!payment?'button':'submit'} onClick={priceRefreshNeeded&&!payment?()=>{if(selection)void review(selection,true,true);}:undefined} className="primary booking-continue" aria-describedby={!payment&&!priceRefreshNeeded?'checkout-consent':undefined} disabled={busy||(!priceRefreshNeeded&&(uncertainPromoQuote===quote.quoteId||Boolean(extrasPending)))||Boolean(payment&&priceRefreshNeeded)||(priceRefreshNeeded&&!selection)||providerUnavailable||recoveryBlocked}>
                {providerUnavailable?'Online payment unavailable':busy?'Processing…':extrasPending==='saving'&&!priceRefreshNeeded?'Updating total…':payment?'Resume secure checkout':priceRefreshNeeded?'Refresh price to pay':<>Agree &amp; pay <span className="checkout-pay-amount">{money(quote.totalMinor)}</span></>}
              </button>}
              {!paymentUncertain&&!payment&&!priceRefreshNeeded&&<p className="checkout-sticky-terms" aria-hidden="true">You accept the total and <Link href="/terms-of-use" target="_blank" rel="noopener noreferrer" tabIndex={-1}>booking terms</Link></p>}
            </div>
            <CheckoutPartySummary party={party} roomIndexes={quote.product==='HOTEL'?hotelParty.map(guest=>guest.roomIndex):undefined}
              entered={currentTravellerSummary} disabled={checkoutLocked} onEdit={editGuestField}/>
          </>}
        </aside><BookingConcierge/></div>
      </form>}
      {priceAlert&&results&&priceAlertOpener?.searchId===results.searchId&&priceAlertOpener.scope===priceAlertScope&&<FlightPriceAlertDialog {...priceAlert} opener={priceAlertOpener.button}
        initialEmail={checkoutSession?.user.emailVerified?customerEmail(checkoutSession.user):undefined} onDismiss={()=>setPriceAlertOpener(null)}/>}
    </div>
    {!results&&!quote&&<aside id="booking-summary" className="booking-summary is-planning" aria-label="Your journey summary">
      <div className="booking-planning-photo"><Image src={product === "FLIGHT" ? "/travel/dubai.jpg" : "/travel/bali.jpg"} alt={product === "FLIGHT" ? "Dubai skyline at sunset" : "Lakeside temple in Bali"} fill sizes="(max-width: 900px) 100vw, 360px"/><span>{product === "FLIGHT" ? "Dubai" : "Bali"} · Travel inspiration</span></div>
      <div className="stitch-booking-help">
        <h2>Need a hand with your trip?</h2>
        <p>Our team can help with flights, stays or an existing booking.</p>
        <Link className="inline-link" href="/customer-support">Get booking help <StitchSymbol name="arrow_forward" size={16}/></Link>
        <Link className="inline-link" href="/my-trips">Find an existing booking <StitchSymbol name="arrow_forward" size={16}/></Link>
      </div>
    </aside>}</div>
  </main><TravelFooter/></>;
}
