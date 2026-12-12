import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import engine from './game-engine.cjs';

const {
  createDeck,
  shuffle,
  dealIntoFourSections,
  stackSectionsForRound,
  simulateTrickForCard,
  verifyAll52Cards,
  FINAL_REVEAL_POSITION,
} = engine;

function runTests() {
  // 1. Verify deck integrity
  const baseDeck = createDeck();
  assert.equal(baseDeck.length, 52, 'Deck must have 52 cards');
  assert.equal(new Set(baseDeck.map((c) => c.id)).size, 52, 'All 52 cards must be unique');

  // 2. Verify all 52 cards on ordered deck (with deterministic other-section placement)
  const orderedResult = verifyAll52Cards(baseDeck, { randomizeOthers: false });
  assert.equal(orderedResult.passed, true, `Ordered deck failed: ${JSON.stringify(orderedResult.failures)}`);

  // 3. Verify all 52 cards across 100 random shuffles with random non-chosen section orderings
  const trials = 100;
  for (let t = 0; t < trials; t++) {
    const shuffledDeck = shuffle(baseDeck);
    const res = verifyAll52Cards(shuffledDeck, { randomizeOthers: true });
    assert.equal(
      res.passed,
      true,
      `Trial ${t} failed: ${JSON.stringify(res.failures)}`
    );
  }

  // 4. Verify stacking rules on the user's specified bottom-to-top positions:
  // Round 1 -> 2nd from bottom, Round 2 -> 3rd, Round 3 -> 3rd, Round 4 -> 3rd
  // Also trace an actual card (e.g., index 38 -> 10-diamonds in ordered deck? Let's trace card at index 38: 38%4=2 -> Sec 3!)
  let deck = [...baseDeck];
  const targetCard = baseDeck[38]; // Starts in Section 3 (38 % 4 === 2)
  const expectedPositionsFromBottom = [2, 3, 3, 3];
  const snapshots = [];

  for (let round = 0; round < 4; round++) {
    const sections = dealIntoFourSections(deck);
    const chosenSecIdx = sections.findIndex((sec) =>
      sec.some((c) => c.id === targetCard.id)
    );
    assert.notEqual(chosenSecIdx, -1, 'Target card must exist in one of the 4 sections');

    const stacked = stackSectionsForRound(sections, chosenSecIdx, round, {
      randomizeOthers: false,
    });
    assert.equal(
      stacked.chosenPosFromBottom,
      expectedPositionsFromBottom[round],
      `Round ${round + 1} chosen position mismatch`
    );

    const chosenSlot = stacked.bottomToTopSections.findIndex((s) => s.isChosen);
    assert.equal(chosenSlot + 1, expectedPositionsFromBottom[round]);

    // Verify face-up -> face-down ("ulta") invariant:
    // First card dealt to section -> top of flipped section (index 0)
    // Last card dealt to section -> bottom of flipped section (index 12)
    assert.equal(stacked.bottomToTopSections[chosenSlot].cards[0].id, sections[chosenSecIdx][0].id);
    assert.equal(stacked.bottomToTopSections[chosenSlot].cards[12].id, sections[chosenSecIdx][12].id);

    snapshots.push({
      round: round + 1,
      chosenSection: chosenSecIdx + 1,
      stackOrderBottomToTop: stacked.bottomToTopSections.map((s) => s.sectionNumber),
    });
    deck = stacked.newDeck;
  }

  const revealedCard = deck[FINAL_REVEAL_POSITION - 1];
  assert.equal(revealedCard.id, targetCard.id, '18th card must match the thought-of card');

  // Verify exact simulation helper matches
  const sim = simulateTrickForCard(targetCard.id, baseDeck, { randomizeOthers: false });
  assert.equal(sim.finalPosition, 18);
  assert.equal(sim.foundCard.id, targetCard.id);

  // 5. Verify mind-reader/index.html inline script syntax, DOM IDs, and trick constants + root hub links
  const hubHtml = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.ok(hubHtml.includes('./mind-reader/'), 'Hub must link to ./mind-reader/');
  assert.ok(hubHtml.includes('./sheap/'), 'Hub must link to ./sheap/');

  const html = fs.readFileSync(new URL('./mind-reader/index.html', import.meta.url), 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'mind-reader/index.html must contain an inline <script>');
  const inlineScript = scriptMatch[1];
  new vm.Script(inlineScript, { filename: 'mind-reader/index.html' }); // throws on syntax error
  assert.ok(html.includes('<style>'), 'mind-reader/index.html must contain inline <style>');
  assert.ok(
    inlineScript.includes('TARGET_POSITIONS_FROM_BOTTOM = [2, 3, 3, 3]'),
    'mind-reader/index.html must use [2, 3, 3, 3] bottom positions'
  );
  assert.ok(
    inlineScript.includes('FINAL_REVEAL_POSITION = 18'),
    'mind-reader/index.html must reveal 18th card'
  );
  const idMatches = [...inlineScript.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  for (const id of idMatches) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM id="${id}" in mind-reader/index.html`);
  }

  console.log('ALL VERIFICATION CHECKS PASSED!');
  console.log(`Tested 52 ordered cards + ${trials * 52} randomized simulations (total ${52 + trials * 52} runs).`);
  console.log(`Sample card trace for ${targetCard.rank}${targetCard.symbol} (${targetCard.id}):`);
  for (const s of snapshots) {
    console.log(
      `  Round ${s.round}: Found in Sec ${s.chosenSection} | Stack (Bottom -> Top): [${s.stackOrderBottomToTop.join(' -> ')}]`
    );
  }
  console.log(`  18th card revealed: ${revealedCard.rank}${revealedCard.symbol} (${revealedCard.id})`);
}

runTests();
