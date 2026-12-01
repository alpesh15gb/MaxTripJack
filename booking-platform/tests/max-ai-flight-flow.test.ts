import test from 'node:test';
import assert from 'node:assert/strict';
import {nextFlightStep, type FlightFlow} from '../src/lib/max-ai-flight-flow';
import {isMaxAiActionHref} from '../src/lib/max-ai-contract';

const today = '2026-12-01';
function chat(messages: string[]) {
  let flow: FlightFlow | undefined;
  return messages.map(message => {
    const step = nextFlightStep(message, flow, today);
    if (step) flow = step.flow;
    return step;
  });
}

test('a complete request searches at once with 1 adult in economy and says so', () => {
  const [step] = chat(['Mumbai to Bengaluru on 10 Dec']);
  assert.equal(step?.kind, 'search');
  if (step?.kind !== 'search') return;
  assert.deepEqual(step.search, {from: 'BOM', to: 'BLR', date: '2026-12-10', adults: 1, cabin: 'ECONOMY'});
  assert.match(step.summary, /Mumbai \(BOM\) → Bengaluru \(BLR\) · Thu, 10 Dec · one-way · 1 adult · economy/);
  assert.deepEqual(step.suggestions, ['Add a return flight', '2 adults', 'Business class', 'Start over']);
});

test('missing details are asked one at a time with one-tap answers', () => {
  const [first, second, third, fourth] = chat(['I want to book a flight ticket', 'Mumbai', 'Delhi', 'Tomorrow']);
  assert.equal(first?.kind, 'ask'); assert.match(first!.kind === 'ask' ? first!.reply : '', /flying from/);
  assert.ok(first?.suggestions.includes('Mumbai'));
  assert.match(second!.kind === 'ask' ? second!.reply : '', /flying to/);
  assert.ok(!second?.suggestions.includes('Mumbai'), 'the origin is not offered as a destination');
  assert.match(third!.kind === 'ask' ? third!.reply : '', /Which date/);
  assert.equal(fourth?.kind, 'search');
  assert.deepEqual(fourth?.kind === 'search' && fourth.search, {from: 'BOM', to: 'DEL', date: '2026-12-02', adults: 1, cabin: 'ECONOMY'});
});

test('a new route replaces the earlier trip instead of reusing its date or passengers', () => {
  const steps = chat(['Mumbai to Bengaluru on 10 Dec for 3 adults', 'Delhi to Chennai on 15 December']);
  assert.deepEqual(steps[1]?.kind === 'search' && steps[1].search, {from: 'DEL', to: 'MAA', date: '2026-12-15', adults: 1, cabin: 'ECONOMY'});
});

test('changes after a search update the same trip and search again', () => {
  const steps = chat(['Hyderabad to Delhi on 10 Dec', '2 adults', 'Add a return flight', 'return on 8 Dec', 'Return Mon, 14 Dec', 'One-way only']);
  assert.equal(steps[1]?.kind === 'search' && steps[1].search.adults, 2);
  assert.match(steps[2]?.kind === 'ask' ? steps[2].reply : '', /When do you want to return/);
  assert.match(steps[3]?.kind === 'ask' ? steps[3].reply : '', /on or after your departure/);
  assert.equal(steps[4]?.kind === 'search' && steps[4].search.returnDate, '2026-12-14');
  assert.equal(steps[5]?.kind === 'search' && steps[5].search.returnDate, undefined);
});

test('a city with two airports asks which one, and the tapped code is exact', () => {
  const steps = chat(['Delhi to Goa on 15 December, 2 adults, one way', 'GOI · Goa Dabolim']);
  assert.match(steps[0]?.kind === 'ask' ? steps[0].reply : '', /more than one airport/);
  assert.deepEqual(steps[0]?.suggestions, ['GOI · Goa Dabolim', 'GOX · Manohar']);
  assert.deepEqual(steps[1]?.kind === 'search' && steps[1].search, {from: 'DEL', to: 'GOI', date: '2026-12-15', adults: 2, cabin: 'ECONOMY'});
});

test('preferences the steps cannot apply, questions and unknown places go to the model', () => {
  for (const message of ['Find a non-stop BOM to DEL flight on 30 November for one adult', 'IndiGo flights Delhi to Mumbai tomorrow',
    'Find flights to somewhere warm on Feb 30, 2027 under 500 rupees', 'Find a flight and clarify the other airport', 'What is a layover?'])
    assert.equal(nextFlightStep(message, undefined, today), null, message);
  const [search] = chat(['Delhi to Mumbai tomorrow']);
  assert.equal(nextFlightStep('what is the baggage on the saver fare', search?.flow, today), null);
});

test('passengers, children and dates in everyday wording', () => {
  const [step] = chat(['I need a flight from Pune to Bengaluru on the 22nd for 2 adults and 1 child']);
  assert.deepEqual(step?.kind === 'search' && step.search, {from: 'PNQ', to: 'BLR', date: '2026-12-22', adults: 2, children: 1, cabin: 'ECONOMY'});
  const [infants] = chat(['Delhi to Mumbai tomorrow with 2 infants']);
  assert.match(infants?.kind === 'ask' ? infants.reply : '', /Each infant must travel with an adult/);
});

test('a picked fare link is only accepted with its own flight search', () => {
  const search = '11111111-1111-4111-8111-111111111111';
  assert.equal(isMaxAiActionHref(`/book?product=FLIGHT&flightSearch=${search}&flightPick=R1-6E~123`), true);
  assert.equal(isMaxAiActionHref('/book?product=FLIGHT&flightPick=R1'), false);
  assert.equal(isMaxAiActionHref(`/book?product=HOTEL&flightSearch=${search}&flightPick=R1`), false);
});
