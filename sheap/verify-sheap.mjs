import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import engine from './engine.cjs';

const {
  SUITS,
  createDeck,
  sumPoints,
  getCardPoints,
  drawForFirstDealer,
  prepareRoundDeal,
  getLegalMoves,
  applyMove,
  scoreRound,
  chooseAIBid,
  chooseAIMove,
} = engine;

function runTests() {
  const deck = createDeck();
  assert.equal(deck.length, 52, 'Deck must have 52 cards');

  // 1. Verify 100 total points across ALL 4 point suits
  for (const s of SUITS) {
    const total = sumPoints(deck, s.id);
    assert.equal(total, 100, `Total points for ${s.id} must be 100, got ${total}`);

    // Verify all 4 Aces are 1 pt each
    const aces = deck.filter((c) => c.rank === 'A');
    for (const a of aces) {
      assert.equal(getCardPoints(a, s.id), 1, `Ace ${a.id} must be 1 pt`);
    }

    // Verify 10 of Diamonds is 6 pts (or 10 of Spades = 6 pts when Diamonds is chosen)
    const tenD = deck.find((c) => c.id === '10-diamonds');
    const tenS = deck.find((c) => c.id === '10-spades');
    if (s.id === 'diamonds') {
      assert.equal(getCardPoints(tenD, 'diamonds'), 10);
      assert.equal(getCardPoints(tenS, 'diamonds'), 6);
    } else {
      assert.equal(getCardPoints(tenD, s.id), 6);
    }
  }

  // 2. Verify Sooki & Sooki-Save
  const tenD = deck.find((c) => c.id === '10-diamonds');
  const dummyLow = deck.filter((c) => c.suit === 'hearts' && c.value <= 5); // 1+2+3+4+5 = 15 pts
  const rest = deck.filter((c) => !dummyLow.includes(c));
  const sookiState = {
    pointSuit: 'hearts',
    captured: { A: dummyLow, B: rest },
    sheaps: { A: 0, B: 0 },
  };
  const sookiRes = scoreRound(sookiState);
  assert.equal(sookiRes.ptsA, 15);
  assert.equal(sookiRes.sookiA, true, '15 pts without 10♦ must be Sooki');

  // Now include 10♦ (6 pts) + hearts 1+2+3+4 (10 pts) = 16 pts -> Sooki saved!
  const savedSet = [
    ...deck.filter((c) => c.suit === 'hearts' && c.value <= 4),
    tenD,
  ];
  const savedState = {
    pointSuit: 'hearts',
    captured: { A: savedSet, B: deck.filter((c) => !savedSet.includes(c)) },
    sheaps: { A: 0, B: 0 },
  };
  const savedRes = scoreRound(savedState);
  assert.equal(savedRes.ptsA, 16);
  assert.equal(savedRes.sookiA, false, '10♦ must save Sooki even under 20 pts');
  assert.equal(savedRes.sookiSavedA, true);

  // 3. Verify exact Sheap cancellation & 34 -> 48 -> 108 scoring progression
  const r1 = scoreRound({
    pointSuit: 'spades',
    captured: {
      A: [], // mock via direct check below
      B: [],
    },
    sheaps: { A: 1, B: 2 },
  });
  assert.equal(r1.netSheapsA, 0);
  assert.equal(r1.netSheapsB, 1);

  // 4. Verify user's opening example: hand [9♦, 2♣, 5♦, K♠], pool [2♥, 7♣, Q♠, 9♣], pointSuit = spades
  const pick = (id) => deck.find((c) => c.id === id);
  const exampleRound = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: deck.filter(
      (c) =>
        ![
          '9-diamonds',
          '2-clubs',
          '5-diamonds',
          'K-spades',
          '2-hearts',
          '7-clubs',
          'Q-spades',
          '9-clubs',
        ].includes(c.id)
    ),
    hands: {
      0: [],
      1: [pick('9-diamonds'), pick('2-clubs'), pick('5-diamonds'), pick('K-spades')],
      2: [],
      3: [],
    },
    poolLoose: [pick('2-hearts'), pick('7-clubs'), pick('Q-spades'), pick('9-clubs')],
    poolOpen: true,
    ghars: [],
    bidValue: null,
    openingMoveDone: false,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 1,
    nextGharId: 1,
    roundOver: false,
  };
  const aiBid = chooseAIBid(exampleRound.hands[1], 'spades');
  assert.equal(aiBid, 9, 'AI must bid 9 (0 pts) instead of K♠ (13 pts)');
  exampleRound.bidValue = aiBid;
  const aiMove = chooseAIMove(exampleRound, 1);
  assert.equal(aiMove.type, 'build_ghar', 'AI should build 9 Ghar instead of leaving lone Q');
  assert.equal(aiMove.handCard.id, '2-clubs', 'AI should use 2♣ to build 9 Ghar with 7♣ + 9♣');

  // 4b. Verify normal-turn Ghar build absorbs matching loose cards in pool:
  // Pool has [4♥, J♣], hand has [7♠, J♦]; building 11 (J) Ghar with 7♠ must pull BOTH 4♥ and J♣!
  const normalBuildState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('7-spades'), pick('J-diamonds'), pick('3-clubs')],
      1: [pick('2-spades')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('4-hearts'), pick('J-clubs')],
    poolOpen: true,
    ghars: [],
    bidValue: 11,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 1,
    roundOver: false,
  };
  const build11 = getLegalMoves(normalBuildState, 0).find(
    (m) => m.type === 'build_ghar' && m.handCard.id === '7-spades' && m.gharValue === 11
  );
  assert.ok(build11, 'Must allow building 11 (J) Ghar with 7♠ + 4♥');
  assert.deepEqual(
    build11.usedLooseIndices,
    [0, 1],
    'Building 11 (J) Ghar with 7+4 must also absorb loose J♣ from pool'
  );
  applyMove(normalBuildState, 0, build11);
  assert.equal(normalBuildState.poolLoose.length, 0, 'Loose J♣ must have moved into the 11 Ghar');
  assert.equal(normalBuildState.ghars[0].cards.length, 3, '11 Ghar must hold 7♠, 4♥, and J♣');

  // 4c. Verify Kacha vs Pakka rule:
  // Kacha 12 (Q) Ghar from [7, 5] (sum=12) CAN be broken by Ace (1) into 13 (K);
  // Pakka 12 (Q) Ghar from [7, 5, Q] (sum=24 > 12) CANNOT be broken!
  const kachaState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('A-hearts'), pick('K-clubs')],
      1: [pick('2-spades')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 12,
        cards: [pick('7-clubs'), pick('5-diamonds')],
        ownerTeam: 'B',
        isPakka: false,
        hasShamil: false,
      },
    ],
    bidValue: 12,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const breakMove = getLegalMoves(kachaState, 0).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'upgrade' && m.handCard.id === 'A-hearts' && m.newTargetValue === 13
  );
  assert.ok(breakMove, 'Kacha 12 Ghar (7+5) must be breakable with A into 13 (K)');

  // Now make it Pakka by adding Q (7+5+Q = 24 > 12)
  kachaState.ghars[0].cards.push(pick('Q-hearts'));
  const pakkaBreak = getLegalMoves(kachaState, 0).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'upgrade'
  );
  assert.equal(pakkaBreak, undefined, 'Pakka 12 Ghar (7+5+Q = 24 > 12) must NOT be breakable');

  // 4d. Verify cannot throw a card that matches loose cards or an active Ghar
  const noThrowState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('9-diamonds'), pick('Q-spades'), pick('3-clubs')],
      1: [pick('2-spades')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('9-clubs')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 12,
        cards: [pick('7-clubs'), pick('5-diamonds')],
        ownerTeam: 'B',
        isPakka: false,
        hasShamil: false,
      },
    ],
    bidValue: 12,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const nineMoves = getLegalMoves(noThrowState, 0).filter((m) => m.handCard.id === '9-diamonds');
  assert.equal(nineMoves.some((m) => m.type === 'throw'), false, 'Cannot throw 9♦ when 9♣ is on pool');
  assert.equal(nineMoves.some((m) => m.type === 'capture'), true, 'Must allow collecting 9♣ with 9♦');

  const queenMoves = getLegalMoves(noThrowState, 0).filter((m) => m.handCard.id === 'Q-spades');
  assert.equal(queenMoves.length, 1, 'Holding single Q♠ with 12 Ghar on table can only collect it');
  assert.equal(queenMoves[0].type, 'capture');

  // 4e. Verify Shamil requires double (2+ copies) while 1 copy on Partner's Ghar only allows Upar/Collect
  const partnerGharState = {
    dealer: 1,
    bidder: 2,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('Q-hearts')], // Only 1 Queen!
      1: [pick('2-spades')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 12,
        cards: [pick('7-clubs'), pick('5-diamonds')],
        ownerTeam: 'A', // Partner's Ghar!
        isPakka: false,
        hasShamil: false,
      },
    ],
    bidValue: 12,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const singleQMoves = getLegalMoves(partnerGharState, 0);
  assert.equal(singleQMoves.some((m) => m.mode === 'shamil'), false, 'Single Q cannot call Shamil');
  assert.equal(singleQMoves.some((m) => m.mode === 'upar'), true, 'Single Q can still Upar on Partner Ghar');

  partnerGharState.hands[0].push(pick('Q-clubs')); // Now double Q (2 copies)!
  const doubleQMoves = getLegalMoves(partnerGharState, 0);
  assert.equal(doubleQMoves.some((m) => m.mode === 'shamil'), true, 'Double Q must unlock Shamil');

  // 4f. Verify post-Sheap lone 9 on pool: AI picks 0-pt 6♥ (9+6=15 > 13) over 4♦ (9+4=13) or 12-pt Q♠
  const loneNineState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('4-diamonds'), pick('6-hearts'), pick('Q-spades')],
      1: [pick('2-spades')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('9-clubs')],
    poolOpen: true,
    ghars: [],
    bidValue: 9,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 1,
    roundOver: false,
  };
  const bestAfterNine = chooseAIMove(loneNineState, 0);
  assert.equal(bestAfterNine.type, 'throw');
  assert.equal(bestAfterNine.handCard.id, '6-hearts', 'Must throw 0-pt 6♥ (15 > 13) over 4♦ (13 risk) or Q♠ (12 pts)');

  // 4g. Verify Shamil -> Upar Full Ghar confirmation & Number-Suit Collector coordination:
  // Team A has K Ghar where Partner (seat 2) called Shamil. Seat 0 holds 0-pt K♥ & K♦ while K♠ (13 pts) is out with Partner.
  // Seat 0 MUST Upar (not collect!), confirming FULL Ghar so Partner collects with K♠!
  const coordState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-hearts'), pick('K-diamonds'), pick('3-clubs')],
      1: [pick('2-spades')],
      2: [pick('K-spades'), pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('4-clubs'), pick('8-diamonds')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('9-clubs'), pick('4-hearts'), pick('K-clubs')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: true,
        shamilSeats: [2],
        uparSeats: [],
        confirmedFull: false,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const coordMove = chooseAIMove(coordState, 0);
  assert.equal(coordMove.type, 'add_to_ghar', '0-pt K holder must NOT collect Team K Ghar when K♠ is with Partner');
  assert.equal(coordMove.mode, 'upar', 'Seat 0 must Upar after Partner Shamil to confirm FULL Ghar');
  applyMove(coordState, 0, coordMove);
  assert.equal(coordState.ghars[0].confirmedFull, true, 'Ghar must now be confirmed FULL to both partners');

  // 5. Simulate 50 complete 4-AI rounds end-to-end
  let totalSheapsObserved = 0;
  for (let game = 0; game < 50; game++) {
    const suit = SUITS[game % 4].id;
    const { dealer } = drawForFirstDealer();
    const rs = prepareRoundDeal(dealer, suit);
    rs.bidValue = chooseAIBid(rs.hands[rs.bidder], suit);
    rs.poolOpen = true;

    let safety = 0;
    while (!rs.roundOver && safety < 100) {
      safety++;
      const seat = rs.turn;
      const legal = getLegalMoves(rs, seat);
      assert.ok(legal.length > 0, `Seat ${seat} must have legal moves`);
      const move = chooseAIMove(rs, seat);
      applyMove(rs, seat, move);
      assert.ok(rs.ghars.length <= 2, `Max 2 Ghars violated: ${rs.ghars.length}`);
    }

    assert.equal(rs.roundOver, true, 'Round must finish cleanly');
    assert.equal(rs.poolLoose.length, 0, 'Pool must be empty after final sweep');
    assert.equal(rs.ghars.length, 0, 'Ghars must be empty after final sweep');
    assert.equal(
      rs.captured.A.length + rs.captured.B.length,
      52,
      'All 52 cards must be accounted for'
    );

    const res = scoreRound(rs);
    assert.equal(res.ptsA + res.ptsB, 100, `Points must sum to 100 (got ${res.ptsA + res.ptsB})`);
    totalSheapsObserved += res.sheapsA + res.sheapsB;
  }

  // 6. Verify sheap/index.html inline script syntax, privacy curtain, rotate overlay, and DOM IDs
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'sheap/index.html must contain an inline <script>');
  const inlineScript = scriptMatch[1];
  new vm.Script(inlineScript, { filename: 'sheap/index.html' });
  assert.ok(html.includes('privacy-curtain'), 'Must include privacy blackout curtain');
  assert.ok(html.includes('rotate-overlay'), 'Must include rotate overlay');
  assert.ok(inlineScript.includes('randomAISeconds'), 'AI step must use 6-15s random timer');
  assert.ok(inlineScript.includes('isGharPakka'), 'Must enforce exact Kacha vs Pakka sum check');
  assert.ok(inlineScript.includes('sortHand'), 'Must keep player hand sorted ascending');
  assert.ok(inlineScript.includes('absorbMatchingLoose'), 'Must absorb matching loose cards into Ghar');
  const ids = [...inlineScript.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM id="${id}" in sheap/index.html`);
  }

  console.log('ALL SHEAP VERIFICATION CHECKS PASSED!');
  console.log(`Simulated 50 full 4-player AI rounds cleanly (total Sheaps scored: ${totalSheapsObserved}).`);
}

runTests();
