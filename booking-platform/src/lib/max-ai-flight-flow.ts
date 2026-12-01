import {z} from 'zod';
import airports from '@/data/airports.json';
import {resolveAirport, resolveDate} from './max-ai-flight-intent';

/** Scripted flight booking steps for Max AI. Route, dates and passengers are read
 * by code, not the model: each turn asks only for what is still missing, with
 * one-tap answers, and searches as soon as route and date are known. A message
 * that names both airports starts a new trip, so an earlier route or date is
 * never silently reused. Anything this module cannot read falls back to the model. */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const code = z.string().regex(/^[A-Z]{3}$/);
export const flightFlowSchema = z.object({
  from: code.optional(), to: code.optional(), date: day.optional(), returnDate: day.optional(),
  wantsReturn: z.boolean().optional(), oneWay: z.boolean().optional(),
  adults: z.number().int().min(1).max(9).optional(), children: z.number().int().min(0).max(8).optional(),
  infants: z.number().int().min(0).max(9).optional(), cabin: z.enum(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST']).optional(),
  searched: z.boolean().optional(),
}).strict();
export type FlightFlow = z.infer<typeof flightFlowSchema>;
export type FlightFlowStep =
  | {kind: 'ask'; flow: FlightFlow; reply: string; suggestions: string[]}
  | {kind: 'search'; flow: FlightFlow; search: {from: string; to: string; date: string; returnDate?: string; adults: number; children?: number; infants?: number; cabin: FlightFlow['cabin']}; summary: string; suggestions: string[]};

const normalize = (value: string) => value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9/ -]/g, ' ').replace(/\s+/g, ' ').trim();
const airportList = airports as {code: string; city: string; name: string}[];
const cityName = new Map(airportList.map(airport => [airport.code, airport.city]));
const knownCodes = new Set(airportList.map(airport => airport.code));
// Places with more than one airport: the visitor chooses. Chip labels start with the code, which resolves.
const multiAirport: Record<string, {label: string; codes: string[]}> = {
  goa: {label: 'Goa', codes: ['GOI', 'GOX']},
  london: {label: 'London', codes: ['LHR', 'LGW']},
};
const airportChip = (code: string) => `${code} · ${airportList.find(airport => airport.code === code)?.name.replace(/ (International )?Airport$/, '') ?? code}`;
/** An airport code typed or tapped ("GOI · Goa Dabolim") is exact. */
function codeIn(original: string) {
  const match = /^\s*([A-Z]{3})\b/.exec(original) ?? /\(([A-Z]{3})\)/.exec(original);
  return match && knownCodes.has(match[1]) ? match[1] : undefined;
}
const fillers = /\b(?:please|pls|hi|hey|can you|could you|i want to|i want|i need to|i need|i would like to|id like to|i d like to|book|find|search|show me|show|get me|get|cheap|cheapest|a flight|flights?|fly|flying|air ?tickets?|tickets?|plane|me|some|the)\b/g;
const city = (value: string) => cityName.get(value) ?? value;
const words: Record<string, number> = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, a: 1, an: 1, no: 0, zero: 0};
const count = (value: string) => /^\d$/.test(value) ? Number(value) : words[value];
const months = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const datePattern = new RegExp(`(?:day after tomorrow|tomorrow|today|(?:next |this )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${months})(?: \\d{4})?|(?:${months}) \\d{1,2}(?:st|nd|rd|th)?(?: \\d{4})?|\\d{1,2}/\\d{1,2}(?:/\\d{4})?)`, 'g');
const flightWords = /\b(fly|flying|flight|flights|air ?ticket|plane|airfare|fare|fares)\b/;
const placeStop = String.raw`(?=\s(?:on|for|by|in|at|this|next|tomorrow|today|day|return|returning|back|with|one|round|and|economy|business|premium|first|\d)\b|$)`;

/** The trip details stated in one message. Only what is clearly stated is returned. */
type Parsed = FlightFlow & {mentionsFlight: boolean; unresolvedPlace?: string; choosePlace?: string; rest?: string; preferences?: boolean};
export function parseFlightDetails(message: string, today: string): Parsed {
  let text = normalize(message);
  // Preferences the steps cannot apply (non-stop, an airline, a budget, a time of day) are for the model.
  const out: Parsed = {mentionsFlight: flightWords.test(text), preferences: /\b(non ?-?stops?|nonstop|direct|under|below|budget|within|morning|evening|night|afternoon|early|late|indigo|air india|akasa|spicejet|vistara|emirates|airline|fastest|shortest|quickest|clarify)\b/.test(text)};
  if (/\bpremium economy\b/.test(text)) out.cabin = 'PREMIUM_ECONOMY';
  else if (/\bbusiness\b/.test(text)) out.cabin = 'BUSINESS';
  else if (/\bfirst class\b/.test(text)) out.cabin = 'FIRST';
  else if (/\beconomy\b/.test(text)) out.cabin = 'ECONOMY';
  if (/\bone ?way\b|\bone-way\b|\bno return\b/.test(text)) out.oneWay = true;
  if (/\b(round ?trip|return (?:flight|trip|ticket)|add a return)\b/.test(text)) out.wantsReturn = true;
  // Passengers.
  for (const match of text.matchAll(/\b(\d|one|two|three|four|five|six|seven|eight|nine|a|an|no|zero) (adults?|people|persons?|passengers?|pax|travell?ers?|child(?:ren)?|kids?|infants?|bab(?:y|ies))\b/g)) {
    const n = count(match[1]);
    if (n === undefined) continue;
    if (/^(child|kid)/.test(match[2])) out.children = n;
    else if (/^(infant|bab)/.test(match[2])) out.infants = n;
    else if (n > 0) out.adults = n;
  }
  if (/\b(just me|only me|myself|solo|alone)\b/.test(text)) out.adults = 1;
  // Dates: the first is departure; one after "return", "back" or "returning" is the return.
  for (const match of text.matchAll(datePattern)) {
    const before = text.slice(Math.max(0, (match.index ?? 0) - 24), match.index ?? 0);
    const resolved = resolveDate(match[0], today);
    if (!resolved) continue;
    if (/\b(return|returning|back|coming back)(?: on| by)?(?: (?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)?\s*$/.test(before)) { out.returnDate = resolved; out.wantsReturn = true; }
    else if (!out.date) out.date = resolved;
  }
  // "On the 22nd": the next 22nd from today.
  if (!out.date) {
    const nth = /\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(text);
    if (nth) {
      const wanted = Number(nth[1]), [y, m] = today.split('-').map(Number);
      for (const offset of [0, 1]) {
        const candidate = new Date(Date.UTC(y, m - 1 + offset, wanted)).toISOString().slice(0, 10);
        if (Number(candidate.slice(8, 10)) === wanted && candidate >= today) { out.date = candidate; break; }
      }
    }
  }
  text = text.replace(datePattern, ' ').replace(/\b(?:on )?(?:the )?\d{1,2}(?:st|nd|rd|th)\b/g, ' ').replace(fillers, ' ').replace(/\s+/g, ' ').trim();
  out.rest = text;
  // Route: "X to Y" anywhere (the place may be one to three words), "from X", "to Y".
  const route = (() => {
    const found = /(?:^|\s)((?:[a-z]+ ){0,2}[a-z]+) to ((?:[a-z]+ ){0,2}[a-z]+)/.exec(text);
    if (!found) return null;
    const left = found[1].split(' '), right = found[2].split(' ');
    const known = (words: string) => Boolean(multiAirport[words] || resolveAirport(words, message) || (/^[a-z]{3}$/.test(words) && knownCodes.has(words.toUpperCase()) && message.includes(words.toUpperCase())));
    const from = [3, 2, 1].map(n => left.slice(-n).join(' ')).find(words => words && known(words.replace(/^from /, ''))) ?? left.slice(-1).join(' ');
    const to = [3, 2, 1].map(n => right.slice(0, n).join(' ')).find(words => words && known(words)) ?? right[0];
    return [found[0], from.replace(/^from /, ''), to] as const;
  })();
  const place = (raw: string) => {
    const cleaned = raw.replace(/^(?:from)\s+/, '').trim();
    if (!cleaned) return undefined;
    if (multiAirport[cleaned]) { out.choosePlace = cleaned; return undefined; }
    const found = resolveAirport(cleaned, message) ?? (/^[a-z]{3}$/.test(cleaned) && knownCodes.has(cleaned.toUpperCase()) && message.includes(cleaned.toUpperCase()) ? cleaned.toUpperCase() : null);
    if (!found && cleaned.length >= 3) out.unresolvedPlace = cleaned;
    return found ?? undefined;
  };
  if (route) { out.from = place(route[1]); out.to = place(route[2]); }
  else {
    const from = new RegExp(String.raw`\bfrom ([a-z ]{3,30}?)${placeStop}`).exec(text);
    const to = new RegExp(String.raw`\bto ([a-z ]{3,30}?)${placeStop}`).exec(text);
    if (from) out.from = place(from[1]);
    if (to) out.to = place(to[1]);
    // A bare city, airport or tapped code answers the question that was asked.
    if (!from && !to) {
      const bare = codeIn(message) ?? (text ? resolveAirport(text, message) : null);
      if (bare) (out as {bare?: string}).bare = bare;
      else if (multiAirport[text]) out.choosePlace = text;
    }
  }
  return out;
}

const popular = ['Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Goa'];
const dateChips = (today: string) => ['Tomorrow', 'This Friday', 'Next Monday'].filter(label => resolveDate(label, today));
const plus = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const dateLabel = (date: string) => new Intl.DateTimeFormat('en-IN', {weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'}).format(new Date(`${date}T00:00:00Z`));
const party = (flow: FlightFlow) => [`${flow.adults ?? 1} adult${(flow.adults ?? 1) === 1 ? '' : 's'}`, ...(flow.children ? [`${flow.children} child${flow.children === 1 ? '' : 'ren'}`] : []), ...(flow.infants ? [`${flow.infants} infant${flow.infants === 1 ? '' : 's'}`] : [])].join(', ');
const cabinLabel = (cabin: FlightFlow['cabin']) => ({ECONOMY: 'economy', PREMIUM_ECONOMY: 'premium economy', BUSINESS: 'business', FIRST: 'first class'})[cabin ?? 'ECONOMY'];

/** One scripted step, or null when the message is not something this flow can read. */
export function nextFlightStep(message: string, current: FlightFlow | undefined, today: string): FlightFlowStep | null {
  if (message.length > 240 || /\b(multi ?city|via|and then|stopover|hotel|visa|refund|cancel|baggage|check ?in|web check|status|pnr|seat|meal)\b/i.test(message)) return null;
  const parsed = parseFlightDetails(message, today);
  if (parsed.preferences) return null;
  const bare = (parsed as {bare?: string}).bare;
  if (/\b(start over|new search|reset)\b/i.test(message) && current) return ask({}, 'Where are you flying from?', popular);
  const active = Boolean(current && !current.searched) || Boolean(current?.searched);
  const choose = parsed.choosePlace ? multiAirport[parsed.choosePlace] : undefined;
  const startsTrip = Boolean(parsed.from && parsed.to) || Boolean(choose && (parsed.from || parsed.to || parsed.date)) || (parsed.mentionsFlight && Boolean(parsed.from || parsed.to || parsed.date || choose));
  // "I want to book a flight": start the steps with the first question.
  if (!startsTrip && !active && parsed.mentionsFlight && !parsed.rest && /\b(book|want|need|find|search|looking for|get)\b/i.test(message) && !parsed.unresolvedPlace) return ask({}, 'Where are you flying from?', popular);
  if (!startsTrip && !active) return null;
  if (parsed.unresolvedPlace && !parsed.from && !parsed.to && !choose) return null; // a place we cannot match: the model looks it up.
  const { mentionsFlight: _m, unresolvedPlace: _u, choosePlace: _c, rest: _r, preferences: _p, ...details } = parsed; void _m; void _u; void _c; void _r; void _p;
  delete (details as {bare?: string}).bare;
  const changed = Object.keys(details).length > 0 || Boolean(bare) || Boolean(choose);
  if (active && !startsTrip && !changed) return null; // a question about the results goes to the model
  // Both places named: a new trip. Otherwise the message updates the trip in progress.
  const namesBoth = Boolean(parsed.from && parsed.to) || Boolean(choose && (parsed.from || parsed.to));
  const flow: FlightFlow = namesBoth ? {...details} : {...current, ...details, searched: false};
  if (bare) {
    if (!flow.from) flow.from = bare;
    else if (!flow.to && bare !== flow.from) flow.to = bare;
  }
  if (flow.oneWay) { delete flow.returnDate; flow.wantsReturn = false; }
  if (flow.from && flow.from === flow.to) delete flow.to;
  if (choose) return ask(flow, `${choose.label} has more than one airport. Which one${flow.from ? ' are you flying to' : ' are you flying from'}?`, choose.codes.map(airportChip));
  if (flow.returnDate && flow.date && flow.returnDate < flow.date) { delete flow.returnDate; return ask(flow, `The return must be on or after your departure on ${dateLabel(flow.date)}. When do you want to return?`, [`Return ${dateLabel(plus(flow.date, 3))}`, `Return ${dateLabel(plus(flow.date, 7))}`, 'One-way only']); }
  if (!flow.from) return ask(flow, flow.to ? `Flying to ${city(flow.to)}. Where are you flying from?` : 'Where are you flying from?', popular.filter(name => resolveAirport(name, name) !== flow.to));
  if (!flow.to) return ask(flow, `From ${city(flow.from)}. Where are you flying to?`, popular.filter(name => resolveAirport(name, name) !== flow.from));
  if (!flow.date) return ask(flow, `${city(flow.from)} to ${city(flow.to)}. Which date do you want to fly?`, dateChips(today));
  if (flow.wantsReturn && !flow.returnDate) return ask(flow, `Departing ${dateLabel(flow.date)}. When do you want to return?`, [`Return ${dateLabel(plus(flow.date, 3))}`, `Return ${dateLabel(plus(flow.date, 7))}`, 'One-way only']);
  if ((flow.infants ?? 0) > (flow.adults ?? 1)) return ask({...flow, infants: undefined}, 'Each infant must travel with an adult. How many infants are travelling?', ['No infants', '1 infant']);
  if ((flow.adults ?? 1) + (flow.children ?? 0) > 9) return ask({...flow, adults: undefined, children: undefined}, 'Up to 9 passengers can book together. How many adults are travelling?', ['1 adult', '2 adults']);
  const search = {from: flow.from, to: flow.to, date: flow.date, ...(flow.returnDate ? {returnDate: flow.returnDate} : {}), adults: flow.adults ?? 1, ...(flow.children ? {children: flow.children} : {}), ...(flow.infants ? {infants: flow.infants} : {}), cabin: flow.cabin ?? 'ECONOMY'};
  const summary = `${city(flow.from)} (${flow.from}) → ${city(flow.to)} (${flow.to}) · ${dateLabel(flow.date)}${flow.returnDate ? ` · return ${dateLabel(flow.returnDate)}` : ' · one-way'} · ${party(flow)} · ${cabinLabel(flow.cabin)}`;
  const suggestions = [...(flow.returnDate ? ['One-way only'] : ['Add a return flight']), (flow.adults ?? 1) === 1 ? '2 adults' : '1 adult', flow.cabin === 'BUSINESS' ? 'Economy' : 'Business class', 'Start over'];
  return {kind: 'search', flow: {...flow, searched: true}, search, summary, suggestions};
}
function ask(flow: FlightFlow, reply: string, suggestions: string[]): FlightFlowStep {
  return {kind: 'ask', flow: {...flow, searched: false}, reply, suggestions: suggestions.slice(0, 6)};
}
