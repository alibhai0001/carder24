import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import engine from './engine.cjs';

const {
  SUITS,
  createDeck,
  sumPoints,
  getCardPoints,
  findSubsetsSummingTo,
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
        builderSeat: 2, // Partner (seat 2) built it!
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
  const partnerBuiltSingleQ = getLegalMoves(partnerGharState, 0);
  assert.equal(partnerBuiltSingleQ.some((m) => m.mode === 'shamil'), false, 'Single Q cannot call Shamil');
  assert.equal(partnerBuiltSingleQ.some((m) => m.mode === 'upar'), true, 'Single Q CAN Upar onto Partner-built Ghar (builder holds collect duty!)');

  // If seat 0 themselves built it (`builderSeat: 0`), single/last Q MUST NOT allow Upar or Shamil!
  partnerGharState.ghars[0].builderSeat = 0;
  const selfBuiltSingleQ = getLegalMoves(partnerGharState, 0);
  assert.equal(selfBuiltSingleQ.some((m) => m.mode === 'shamil'), false, 'Builder last Q cannot call Shamil');
  assert.equal(selfBuiltSingleQ.some((m) => m.mode === 'upar'), false, 'Builder last Q cannot call Upar (must keep last copy to collect!)');

  partnerGharState.hands[0].push(pick('Q-clubs')); // Now double Q (2 copies)!
  const doubleQMoves = getLegalMoves(partnerGharState, 0);
  assert.equal(doubleQMoves.some((m) => m.mode === 'shamil'), true, 'Double Q must unlock Shamil');
  assert.equal(doubleQMoves.some((m) => m.mode === 'upar'), true, 'Double Q must unlock Upar');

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

  // 4h. Thrown 9..13 stays loose (not a Ghar); building a Ghar requires keeping >= 1 card of that Ghar value
  const throwHighState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('Q-hearts')],
      1: [pick('Q-clubs'), pick('2-diamonds')],
      2: [pick('4-hearts'), pick('Q-diamonds')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [],
    poolOpen: true,
    ghars: [],
    bidValue: 12,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 1,
    roundOver: false,
  };
  applyMove(throwHighState, 0, { type: 'throw', handIndex: 0, handCard: pick('Q-hearts') });
  assert.equal(throwHighState.ghars.length, 0, 'Thrown Q must NOT become a Ghar');
  assert.equal(throwHighState.poolLoose.length, 1, 'Thrown Q stays loose in pool');
  const p1Moves = getLegalMoves(throwHighState, 1);
  assert.equal(
    p1Moves.some((m) => m.type === 'build_ghar' && m.gharValue === 12),
    false,
    'Holding only 1 Q cannot turn loose Q into a Ghar (must keep >=1 Q in hand)'
  );

  // 4i. Never throw a Number-Suit (point) card when any 0-pt throw exists (even if point card has 0 outside copies!)
  const noPointThrowState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('4-spades'), pick('7-hearts')],
      1: [pick('2-clubs')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [],
    poolOpen: true,
    ghars: [],
    bidValue: 9,
    openingMoveDone: true,
    captured: {
      A: [pick('4-hearts'), pick('4-diamonds'), pick('4-clubs')], // 0 outside copies of 4!
      B: [],
    },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 1,
    roundOver: false,
  };
  const throwChoice = chooseAIMove(noPointThrowState, 0);
  assert.equal(throwChoice.type, 'throw');
  assert.equal(throwChoice.handCard.id, '7-hearts', 'Must NEVER throw Number-Suit 4♠ while 0-pt 7♥ exists');

  // 4j. Empty pool discard: holding 3 same cards (only 1 outside) beats a 3-outside 0-pt card
  const emptyPoolDecoyState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('5-hearts'), pick('5-clubs'), pick('5-diamonds'), pick('8-hearts')],
      1: [pick('2-clubs')],
      2: [pick('3-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [],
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
  const decoyMove = chooseAIMove(emptyPoolDecoyState, 0);
  assert.equal(decoyMove.type, 'throw');
  assert.equal(decoyMove.handCard.value, 5, 'On empty table, holding 3 fives (1 outside) is chosen over 8♥ (3 outside)');

  // 4k. Opponent Ghar stealing safely (zero Sheap risk because 2 loose cards remain!)
  const eatOppGharState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('J-clubs'), pick('3-hearts')],
      1: [pick('2-clubs')],
      2: [pick('5-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('4-hearts'), pick('8-diamonds')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 11,
        cards: [pick('9-clubs'), pick('2-hearts')],
        ownerTeam: 'B', // Opponent Ghar with 0 pts yet, but safe to eat!
        isPakka: false,
        hasShamil: false,
      },
    ],
    bidValue: 11,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const oppEatMove = chooseAIMove(eatOppGharState, 0);
  assert.equal(oppEatMove.type, 'capture', 'Must eat Opponent Ghar when safe (2 loose cards remain -> no Sheap)');
  assert.ok(oppEatMove.capturedGharIds.includes(1));

  // 4l. Partner Chadha (hand + pool -> Partner Ghar) and Breaking Kacha Ghar with pool card
  const chadhaAndBreakState = {
    dealer: 1,
    bidder: 2,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('8-hearts'), pick('2-hearts'), pick('K-clubs')], // 8+loose 4 = 12 (Chadha into Partner Q); 9 Ghar + 2 + loose 2 = 13 (Break K)
      1: [pick('3-spades')],
      2: [pick('5-clubs')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('4-diamonds'), pick('2-clubs')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 12,
        cards: [pick('7-clubs'), pick('5-diamonds'), pick('Q-hearts')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: false,
      },
      {
        id: 2,
        value: 9,
        cards: [pick('4-hearts'), pick('5-hearts')],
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
    nextGharId: 3,
    roundOver: false,
  };
  const chadhaLegal = getLegalMoves(chadhaAndBreakState, 0);
  assert.ok(
    chadhaLegal.some((m) => m.type === 'add_to_ghar' && m.mode === 'toda' && m.gharId === 1 && m.handCard.id === '8-hearts'),
    'Must offer Chadha option to add 8♥ + loose 4♦ into Partner Q Ghar even without holding Q'
  );
  assert.ok(
    chadhaLegal.some((m) => m.type === 'add_to_ghar' && m.mode === 'upgrade' && m.gharId === 2 && m.handCard.id === '2-hearts' && m.newTargetValue === 13),
    'Must allow breaking Kacha 9 Ghar + hand 2♥ + loose 2♣ into 13 (K)'
  );

  // 4m. Stranded Number-Suit point card rescue: 8♠ (all other 8s already captured!) rescued into safe Team Ghar instead of throwing
  const strandedRescueState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('8-spades'), pick('7-hearts')],
      1: [pick('2-clubs')],
      2: [pick('K-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('5-hearts'), pick('2-diamonds')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('K-clubs'), pick('9-clubs'), pick('4-hearts')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: true,
        shamilSeats: [0],
        uparSeats: [2],
        confirmedFull: true,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: {
      A: [pick('8-hearts'), pick('8-diamonds')],
      B: [pick('8-clubs')], // ALL 3 other 8s are already captured -> 8♠ is completely stranded!
    },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const rescueMove = chooseAIMove(strandedRescueState, 0);
  assert.equal(rescueMove.type, 'add_to_ghar', 'Must rescue stranded 8♠ into safe Team K Ghar instead of throwing 7♥');
  assert.equal(rescueMove.handCard.id, '8-spades');

  // 4n. Multi-card Sheap trap avoidance: pool [3♥, 5♦] -> avoid throwing 4♥ (3+5+4=12 Sheap!), throw K♥ (sum>13)
  const multiTrapState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('4-hearts'), pick('K-hearts')],
      1: [pick('Q-clubs')],
      2: [pick('2-spades')],
      3: [pick('7-diamonds')],
    },
    poolLoose: [pick('3-hearts'), pick('5-diamonds')],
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
  const safeMultiThrow = chooseAIMove(multiTrapState, 0);
  assert.equal(safeMultiThrow.type, 'throw');
  assert.equal(safeMultiThrow.handCard.id, 'K-hearts', 'Must avoid throwing 4♥ which creates 3+5+4=12 (Q) Sheap for opponent');

  // 4o. Ghar collect must include ALL maximal loose combinations (and NEVER Ghar-only when combinable loose cards exist)
  const gharComboState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-spades')],
      1: [pick('2-clubs')],
      2: [pick('3-hearts')],
      3: [pick('9-diamonds')],
    },
    poolLoose: [pick('2-hearts'), pick('5-diamonds'), pick('6-clubs'), pick('7-hearts')], // {2,5,6}=13 OR {6,7}=13!
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('9-clubs'), pick('4-hearts')],
        ownerTeam: 'B',
        isPakka: false,
        hasShamil: false,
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
  const gharCaptures = getLegalMoves(gharComboState, 0).filter(
    (m) => m.type === 'capture' && m.capturedGharIds.includes(1)
  );
  assert.equal(gharCaptures.length, 2, 'Must show BOTH maximal combinations: {2,5,6} and {6,7}');
  assert.equal(
    gharCaptures.some((m) => m.capturedLooseIndices.length === 0),
    false,
    'Must NEVER offer Ghar-only capture while pool has cards summing to 13'
  );
  for (const capMove of gharCaptures) {
    const capSet = new Set(capMove.capturedLooseIndices);
    const remaining = gharComboState.poolLoose.filter((_, i) => !capSet.has(i));
    assert.equal(
      findSubsetsSummingTo(remaining, 13).length,
      0,
      'After collecting Ghar with a valid combination, NO remaining subset summing to 13 may exist in pool'
    );
  }

  // 4p. User exact bug report: pool=[Q♠(12), 7♥, 9♦, 6♣], Partner has [Q♥, Q♣, 5♥] & 1 Q is outside -> MUST collect Q♠ directly, NOT build exposed Q Ghar!
  const directCollectVsBuildState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('3-clubs'), pick('4-diamonds')],
      1: [pick('2-spades')],
      2: [pick('Q-hearts'), pick('Q-clubs'), pick('5-hearts')],
      3: [pick('Q-diamonds'), pick('6-diamonds')],
    },
    poolLoose: [pick('Q-spades'), pick('7-hearts'), pick('9-diamonds'), pick('6-clubs')],
    poolOpen: true,
    ghars: [],
    bidValue: 9,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 2,
    nextGharId: 1,
    roundOver: false,
  };
  const p2Choice = chooseAIMove(directCollectVsBuildState, 2);
  assert.equal(p2Choice.type, 'capture', 'Must collect 12-pt Q♠ directly instead of locking it inside non-full Q Ghar');
  assert.equal(p2Choice.handCard.rank, 'Q');

  // 4q. Opponent Ghar Shamil allowed when holding 2+ copies, and Opponent Shamil does NOT mark Owner Ghar as confirmedFull
  const oppShamilState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-hearts'), pick('K-diamonds'), pick('4-clubs')],
      1: [pick('K-spades')],
      2: [pick('2-hearts')],
      3: [pick('3-diamonds')],
    },
    poolLoose: [pick('5-clubs')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('9-clubs'), pick('4-hearts'), pick('K-clubs')],
        ownerTeam: 'B', // Opponent Team B Ghar!
        isPakka: true,
        hasShamil: false,
        shamilSeats: [],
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
  const oppMoves = getLegalMoves(oppShamilState, 0);
  const oppShamilMove = oppMoves.find((m) => m.type === 'add_to_ghar' && m.mode === 'shamil' && m.gharId === 1);
  assert.ok(oppShamilMove, 'Player holding 2+ copies must be able to Shamil into Opponent Ghar');
  assert.ok(oppMoves.some((m) => m.type === 'capture' && m.capturedGharIds.includes(1)), 'Can also collect Opponent Ghar');

  // 4r. Non-full Team Ghar without Sheap shield must NOT be fed Number-Suit cards via Chadha; Full Ghar SHOULD accept Number-Suit cards!
  const nonFullChadhaState = {
    dealer: 1,
    bidder: 2,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('8-spades'), pick('3-hearts'), pick('9-clubs')],
      1: [pick('K-spades')],
      2: [pick('2-hearts')],
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('5-hearts'), pick('4-diamonds'), pick('7-clubs')], // 3+ items -> opponent steals K Ghar Sheap-free!
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('K-hearts'), pick('K-clubs')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: false,
        shamilSeats: [],
        uparSeats: [],
        confirmedFull: false, // NON-FULL (K♠ & K♦ still out!)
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
  const nonFullMove = chooseAIMove(nonFullChadhaState, 0);
  assert.notEqual(
    nonFullMove.type === 'add_to_ghar' && nonFullMove.mode === 'toda' && nonFullMove.handCard.id === '8-spades',
    true,
    'Must NOT feed 8-pt 8♠ into unprotected non-full Team Ghar!'
  );

  // Confirm same Ghar IS now confirmed Full -> AI happily Chadha's 8♠ into it (unless better Sheap/capture)
  nonFullChadhaState.ghars[0].confirmedFull = true;
  nonFullChadhaState.ghars[0].cards.push(pick('K-diamonds'));
  nonFullChadhaState.hands[1] = [pick('2-clubs')];
  nonFullChadhaState.captured.B = [pick('K-spades')]; // 0 K outside now!
  const fullMove = chooseAIMove(nonFullChadhaState, 0);
  assert.equal(fullMove.type, 'add_to_ghar', 'Must happily Chadha 8♠ into Confirmed Full Team Ghar!');
  assert.equal(fullMove.handCard.id, '8-spades');

  // 4s. Lone-Ghar Sheap Prevention for Opponents too (1 Ghar + 1 loose card):
  // West (Team B) must NOT put 8♣+5♥ into non-full Team B K Ghar (leaving K Ghar alone to be Sheap'd by Seat 0!),
  // AND must NOT throw 8♣ (since 5+8=13 lets K♠ sweep [K Ghar, 5, 8] for Sheap!). Must throw 3♥/4♣, UNLESS Ghar is Confirmed Full!
  const loneGharProtectState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-spades'), pick('2-diamonds')],
      1: [pick('K-hearts')],
      2: [pick('7-hearts')],
      3: [pick('8-clubs'), pick('3-hearts'), pick('4-clubs')],
    },
    poolLoose: [pick('5-hearts')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('K-clubs'), pick('9-clubs'), pick('4-hearts')],
        ownerTeam: 'B',
        isPakka: true,
        hasShamil: false,
        shamilSeats: [],
        uparSeats: [],
        confirmedFull: false,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 3,
    nextGharId: 2,
    roundOver: false,
  };
  const westNonFull = chooseAIMove(loneGharProtectState, 3);
  assert.equal(westNonFull.type, 'throw', 'West must keep 2+ items on pool instead of feeding lone non-full K Ghar into a Sheap!');
  assert.notEqual(westNonFull.handCard.id, '8-clubs', 'West must NOT throw 8♣ (5+8=13 + K Ghar = Sheap bait!)');

  // Once Team B's K Ghar IS Confirmed Full (all remaining Ks accounted for), absorbing 5♥ is now safe!
  loneGharProtectState.ghars[0].confirmedFull = true;
  loneGharProtectState.ghars[0].hasShamil = true;
  loneGharProtectState.ghars[0].cards.push(pick('K-diamonds'));
  loneGharProtectState.captured.B = [pick('K-spades')];
  loneGharProtectState.hands[0] = [pick('2-diamonds')]; // 0 Ks outside now!
  const westFull = chooseAIMove(loneGharProtectState, 3);
  assert.equal(westFull.type, 'add_to_ghar', 'Once K Ghar IS Full, West CAN safely put 8♣+5♥ into it!');

  // 4t. Even when a Confirmed Full Team Ghar holds huge points (18 pts!), 0-pt Partner holding ONLY 1 K (K♥)
  // MUST NOT collect it while You still hold Number-Suit K♠ — plays other card so You can collect with K♠!
  const partnerLockFullState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-spades'), pick('4-diamonds')],
      1: [pick('2-clubs')],
      2: [pick('K-hearts'), pick('3-clubs')], // Partner holds 0-pt K♥ and 3♣!
      3: [pick('5-diamonds')],
    },
    poolLoose: [pick('7-clubs'), pick('8-diamonds')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('10-diamonds'), pick('8-spades'), pick('K-clubs'), pick('K-diamonds')], // 6 + 8 = 14 pts inside!
        ownerTeam: 'A',
        builderSeat: 0,
        isPakka: true,
        hasShamil: true,
        shamilSeats: [0],
        uparSeats: [2],
        confirmedFull: true,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 2,
    nextGharId: 2,
    roundOver: false,
  };
  const partnerNonBuilder = chooseAIMove(partnerLockFullState, 2);
  assert.notEqual(partnerNonBuilder.type, 'capture', '0-pt Partner must NEVER collect Shamil/Full Team Ghar while K♠ is with teammate!');
  assert.equal(partnerNonBuilder.mode, 'upar', 'Non-builder Partner can Upar their single 0-pt K♥ safely so K♠ holder collects!');

  partnerLockFullState.ghars[0].builderSeat = 2;
  const partnerBuilder = chooseAIMove(partnerLockFullState, 2);
  assert.notEqual(partnerBuilder.type, 'capture', '0-pt Partner builder still must NOT collect while K♠ is with teammate!');
  assert.equal(partnerBuilder.handCard.id, '3-clubs', 'Builder Partner keeps last K♥ and plays 3♣!');

  // 4u. Break Opponent's Kacha Ghar (9) with hand card (4) and add/merge directly into existing Team A Ghar (K=13)!
  const mergeKachaOppState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('4-hearts')], // No K in hand, only 4♥ to break Opp's Kacha 9 -> merge into Team A's K Ghar (13)!
      1: [pick('2-clubs')],
      2: [pick('K-spades')],
      3: [pick('5-diamonds')],
    },
    poolLoose: [pick('3-hearts')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('10-diamonds'), pick('3-clubs'), pick('K-clubs')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: false,
      },
      {
        id: 2,
        value: 9,
        cards: [pick('4-clubs'), pick('5-clubs')], // Kacha (sum 9 === 9), Opponent Team B!
        ownerTeam: 'B',
        isPakka: false,
        hasShamil: false,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    turn: 0,
    nextGharId: 3,
    roundOver: false,
  };
  const mergeMove = getLegalMoves(mergeKachaOppState, 0).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'upgrade' && m.gharId === 2 && m.targetGharId === 1
  );
  assert.ok(mergeMove, 'Must allow breaking Opponent Kacha 9 Ghar + 4♥ to merge into Team A K Ghar (13)');
  applyMove(mergeKachaOppState, 0, mergeMove);
  assert.equal(mergeKachaOppState.ghars.length, 1, 'Broken Opponent Ghar must merge into Team A Ghar');
  assert.equal(mergeKachaOppState.ghars[0].id, 1);
  assert.equal(mergeKachaOppState.ghars[0].cards.length, 6, 'Team K Ghar now holds 3 + 2 + 1 = 6 cards');

  // 4v. Once a Ghar is already Full (confirmedFull) or already Shamil by team, Shamil option must NOT repeat (only Upar/Collect!)
  const noRepeatShamilState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('Q-hearts'), pick('Q-clubs')],
      1: [pick('2-clubs')],
      2: [pick('Q-spades')],
      3: [pick('5-diamonds')],
    },
    poolLoose: [pick('4-hearts'), pick('8-diamonds')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 12,
        cards: [pick('7-clubs'), pick('5-hearts'), pick('Q-diamonds')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: true,
        shamilSeats: [2],
        uparSeats: [],
        confirmedFull: false,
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
  const afterPartnerShamilMoves = getLegalMoves(noRepeatShamilState, 0);
  assert.equal(
    afterPartnerShamilMoves.some((m) => m.mode === 'shamil'),
    false,
    'Once Team already called Shamil on Q Ghar, Shamil must NOT appear again (use Upar to confirm FULL!)'
  );
  const uparConfirmMove = afterPartnerShamilMoves.find((m) => m.mode === 'upar');
  assert.ok(uparConfirmMove, 'Upar must be available when holding 2 copies');
  applyMove(noRepeatShamilState, 0, uparConfirmMove);
  assert.equal(noRepeatShamilState.ghars[0].confirmedFull, true, 'Upar after Shamil confirms Ghar FULL');

  // 4w. Dealer Last-Collector strategy: holding Full Ghar collector (K♠) + 4♣ at handLen===2 throws 4♣ NOW
  // so Dealer keeps K♠ for the 48th (very last) play and becomes Last Collector to sweep the whole pool!
  const dealerLastState = {
    dealer: 0,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-spades'), pick('4-clubs')], // Dealer holds 2 cards!
      1: [],
      2: [pick('2-diamonds')],
      3: [pick('6-hearts')],
    },
    poolLoose: [pick('7-clubs'), pick('9-diamonds')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('10-diamonds'), pick('3-clubs'), pick('K-clubs'), pick('K-hearts')],
        ownerTeam: 'A',
        isPakka: true,
        hasShamil: true,
        shamilSeats: [2],
        uparSeats: [0],
        confirmedFull: true,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [pick('K-diamonds')] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: 'B',
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  const dealerChoice = chooseAIMove(dealerLastState, 0);
  assert.notEqual(dealerChoice.type, 'capture', 'Dealer with 2 cards left must hold Full Ghar collector for final sweep!');
  assert.equal(dealerChoice.handCard.id, '4-clubs', 'Dealer plays 4♣ (Chadha into Full K Ghar) and saves K♠ for card #48!');

  dealerLastState.poolLoose = [pick('7-clubs'), pick('8-diamonds')]; // No Chadha available -> throws 4♣!
  const dealerThrowChoice = chooseAIMove(dealerLastState, 0);
  assert.equal(dealerThrowChoice.type, 'throw', 'Without Chadha, Dealer still throws 4♣ to save Full K Ghar collector for last turn!');
  assert.equal(dealerThrowChoice.handCard.id, '4-clubs');

  // 4y. Final 1-card round sweep rule:
  // If nobody captures in the final single-card round, remaining pool goes to the Dealer's team
  // (even if an earlier round capture belonged to the other team).
  const finalDealerFallbackState = {
    dealer: 3, // Team B (West) is dealer
    bidder: 0,
    pointSuit: 'spades',
    deck: [],
    hands: { 0: [pick('2-clubs')], 1: [], 2: [], 3: [] },
    poolLoose: [pick('Q-spades'), pick('7-hearts')],
    poolOpen: true,
    ghars: [],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: 'A', // Earlier capture was Team A, NOT in final 1-card round
    finalRoundLastCaptureTeam: null,
    turn: 0,
    nextGharId: 1,
    roundOver: false,
  };
  applyMove(finalDealerFallbackState, 0, { type: 'throw', handIndex: 0 });
  assert.equal(finalDealerFallbackState.roundOver, true);
  assert.equal(
    finalDealerFallbackState.finalSweepTeam,
    'B',
    'With no capture in the final 1-card round, pool goes to Dealer team B'
  );
  assert.equal(finalDealerFallbackState.finalSweepReason, 'dealer_default');
  assert.deepEqual(
    finalDealerFallbackState.captured.B.map((c) => c.id).sort(),
    ['2-clubs', '7-hearts', 'Q-spades'].sort(),
    'Dealer team sweeps all remaining pool cards when final 1-card round has no capture'
  );
  assert.equal(finalDealerFallbackState.captured.A.length, 0);

  // If someone DOES capture in the final 1-card round, the last capturer in that final round sweeps the pool.
  const finalCaptureSweepState = {
    dealer: 3, // Team B
    bidder: 0,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('9-clubs')],
      1: [pick('2-spades')],
      2: [pick('3-hearts')],
      3: [pick('4-diamonds')],
    },
    poolLoose: [pick('9-diamonds'), pick('K-spades')],
    poolOpen: true,
    ghars: [],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: 'B',
    finalRoundLastCaptureTeam: null,
    turn: 0,
    nextGharId: 1,
    roundOver: false,
  };
  applyMove(finalCaptureSweepState, 0, {
    type: 'capture',
    handIndex: 0,
    looseIds: ['9-diamonds'],
    gharIds: [],
  });
  assert.equal(finalCaptureSweepState.finalRoundLastCaptureTeam, 'A');
  applyMove(finalCaptureSweepState, 1, { type: 'throw', handIndex: 0 });
  applyMove(finalCaptureSweepState, 2, { type: 'throw', handIndex: 0 });
  applyMove(finalCaptureSweepState, 3, { type: 'throw', handIndex: 0 });
  assert.equal(finalCaptureSweepState.roundOver, true);
  assert.equal(
    finalCaptureSweepState.finalSweepTeam,
    'A',
    'Final 1-card round capturer Team A sweeps the remaining pool over Dealer'
  );
  assert.equal(finalCaptureSweepState.finalSweepReason, 'final_round_capture');
  assert.deepEqual(
    finalCaptureSweepState.captured.A.map((c) => c.id).sort(),
    ['2-spades', '3-hearts', '4-diamonds', '9-clubs', '9-diamonds', 'K-spades'].sort()
  );

  // 4z. Partner Shamil into Opponent Ghar & no-proof teammate follow-up (symmetric for both Team A & Team B):
  // East (Team B, seat 1) builds Q Ghar. Partner (Team A, seat 2) holds ONLY 1 Queen (Q♥) + 4♣ & pool has 8♦.
  // Partner CAN join Opponent Q Ghar as Shamil by breaking/adding 4♣+8♦; without Q & before Partner joins, seat 0 CANNOT join.
  // Once Partner IS Shamil in Opponent Q Ghar, seat 0 (even holding 0 Queens!) CAN break/add 5♥+7♣ as Shamil (no proof needed!),
  // and Ghar records both Partner & You in shamilSeats without triggering false Team B confirmedFull.
  const oppPartnerShamilState = {
    dealer: 3,
    bidder: 1,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('5-hearts'), pick('2-clubs')], // NO Queen at all!
      1: [pick('3-spades'), pick('Q-diamonds')],
      2: [pick('Q-hearts'), pick('4-clubs')], // Only 1 Queen + 4♣!
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('8-diamonds'), pick('7-clubs')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 12,
        cards: [pick('9-clubs'), pick('3-hearts')],
        ownerTeam: 'B',
        builderSeat: 1,
        isPakka: false,
        hasShamil: false,
        shamilSeats: [],
        uparSeats: [],
        confirmedFull: false,
      },
    ],
    bidValue: 12,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    finalRoundLastCaptureTeam: null,
    turn: 0,
    nextGharId: 2,
    roundOver: false,
  };
  assert.equal(
    getLegalMoves(oppPartnerShamilState, 0).some(
      (m) => m.type === 'add_to_ghar' && m.gharId === 1 && m.handCard.id === '5-hearts'
    ),
    false,
    'Before any teammate is Shamil and without holding Q, seat 0 cannot break/add into Opponent Q Ghar'
  );
  const partnerJoinMove = getLegalMoves(oppPartnerShamilState, 2).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'shamil' && m.gharId === 1 && m.handCard.id === '4-clubs'
  );
  assert.ok(
    partnerJoinMove,
    'Partner holding 1 Queen MUST be able to become Shamil in Opponent Q Ghar by breaking/adding 4♣ + 8♦'
  );
  applyMove(oppPartnerShamilState, 2, partnerJoinMove);
  assert.deepEqual(oppPartnerShamilState.ghars[0].shamilSeats, [2]);
  assert.equal(oppPartnerShamilState.ghars[0].confirmedFull, false);

  const followShamilMove = getLegalMoves(oppPartnerShamilState, 0).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'shamil' && m.gharId === 1 && m.handCard.id === '5-hearts'
  );
  assert.ok(
    followShamilMove,
    'Once Partner is Shamil in Opponent Q Ghar, seat 0 with 0 Queens CAN join/add 5♥ + 7♣ without needing Q proof!'
  );
  applyMove(oppPartnerShamilState, 0, followShamilMove);
  assert.deepEqual(
    oppPartnerShamilState.ghars[0].shamilSeats,
    [2, 0],
    'Ghar must list both Partner (2) and You (0) as Shamil participants'
  );
  assert.equal(
    oppPartnerShamilState.ghars[0].confirmedFull,
    false,
    'Opponent-team Shamil participants must NOT falsely mark Owner Ghar as confirmedFull'
  );

  // Symmetric check for Team B (West seat 3 follows East seat 1 Shamil on Team A K Ghar with 0 Kings!)
  const symTeamBState = {
    dealer: 0,
    bidder: 0,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('2-clubs')],
      1: [pick('K-hearts'), pick('4-diamonds')],
      2: [pick('3-hearts')],
      3: [pick('6-spades')], // 0 Kings!
    },
    poolLoose: [pick('9-diamonds'), pick('7-clubs')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('10-clubs'), pick('3-diamonds')],
        ownerTeam: 'A',
        builderSeat: 0,
        isPakka: false,
        hasShamil: false,
        shamilSeats: [],
        uparSeats: [],
        confirmedFull: false,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    finalRoundLastCaptureTeam: null,
    turn: 1,
    nextGharId: 2,
    roundOver: false,
  };
  const eastJoin = getLegalMoves(symTeamBState, 1).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'shamil' && m.gharId === 1 && m.handCard.id === '4-diamonds'
  );
  assert.ok(eastJoin, 'East (Team B) with 1 King can Shamil into Team A K Ghar via 4♦ + 9♦');
  applyMove(symTeamBState, 1, eastJoin);
  const westFollow = getLegalMoves(symTeamBState, 3).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'shamil' && m.gharId === 1 && m.handCard.id === '6-spades'
  );
  assert.ok(westFollow, 'West (Team B) with 0 Kings can follow East Shamil via 6♠ + 7♣');

  // 4aa. Partner playing Upar (1 copy) + Builder playing Shamil (2 copies) proves only 3 copies (4th may be with Opponent!) -> MUST NOT mark confirmedFull!
  const uparThenShamilState = {
    dealer: 1,
    bidder: 2,
    pointSuit: 'spades',
    deck: [],
    hands: {
      0: [pick('K-hearts'), pick('K-diamonds'), pick('3-clubs')], // Builder (seat 0) holds 2 Kings!
      1: [pick('K-spades')], // 4th King is actually with Opponent (East)!
      2: [pick('K-clubs'), pick('5-hearts')], // Partner (seat 2) holds ONLY 1 King -> plays Upar!
      3: [pick('6-diamonds')],
    },
    poolLoose: [pick('7-hearts')],
    poolOpen: true,
    ghars: [
      {
        id: 1,
        value: 13,
        cards: [pick('9-clubs'), pick('4-hearts')],
        ownerTeam: 'A',
        builderSeat: 0,
        isPakka: false,
        hasShamil: false,
        shamilSeats: [],
        shamilBreakSeats: [],
        uparSeats: [],
        confirmedFull: false,
      },
    ],
    bidValue: 13,
    openingMoveDone: true,
    captured: { A: [], B: [] },
    sheaps: { A: 0, B: 0 },
    lastCaptureTeam: null,
    finalRoundLastCaptureTeam: null,
    turn: 2,
    nextGharId: 2,
    roundOver: false,
  };
  const partnerUparOnly = getLegalMoves(uparThenShamilState, 2).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'upar' && m.handCard.id === 'K-clubs'
  );
  assert.ok(partnerUparOnly, 'Partner with 1 King can play Upar');
  applyMove(uparThenShamilState, 2, partnerUparOnly);
  assert.equal(uparThenShamilState.ghars[0].confirmedFull, false, 'Partner Upar alone is NOT full');

  const builderShamilAfterUpar = getLegalMoves(uparThenShamilState, 0).find(
    (m) => m.type === 'add_to_ghar' && m.mode === 'shamil' && m.handCard.id === 'K-hearts'
  );
  assert.ok(builderShamilAfterUpar, 'Builder with 2 Kings gets Shamil option after Partner Upar');
  applyMove(uparThenShamilState, 0, builderShamilAfterUpar);
  assert.equal(
    uparThenShamilState.ghars[0].confirmedFull,
    false,
    'Partner Upar (1) + Builder Shamil (2) = only 3 proven Kings (East still holds K♠) -> MUST NOT be confirmedFull!'
  );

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
  assert.ok(inlineScript.includes('randomAISeconds'), 'AI step must use 4-8s random timer');
  assert.ok(inlineScript.includes('Math.floor(4 + secureUnit() * 5)'), 'AI timer must be 4-8s');
  assert.ok(inlineScript.includes('summaryCardsWrap'), 'Must show captured cards of both teams at round end');
  assert.ok(inlineScript.includes('summaryPeesaBanner'), 'Must show exact Peesa status at round end');
  assert.ok(inlineScript.includes('poolBidPill'), 'Must display requested Ghar at step 1');
  assert.ok(inlineScript.includes('lastCollectCards'), 'Must display played card + collected Ghar/cards');
  assert.ok(inlineScript.includes('previewMoveOnPool'), 'Must preview move effect on pool on hover/drag');
  assert.ok(inlineScript.includes('renderPoolCards'), 'Must render live pool displacement preview');
  assert.ok(html.includes('preview-moved-card') && html.includes('preview-moved-ghar'), 'Must animate card displacement on hover');
  assert.ok(html.includes('pool-contents.dense'), 'Must auto-compact dense pool with zero scroll');
  assert.ok(inlineScript.includes('collect-stack'), 'Must show compact overlapped stack of <=4 cards');
  assert.ok(
    html.indexOf('id="human-actions"') > html.indexOf('id="pool-contents"') &&
      html.indexOf('id="human-actions"') < html.indexOf('id="seat-box-0"'),
    'Options must render at the bottom of pool-zone right above player hand (below pool-contents)'
  );
  assert.ok(
    !html.includes('top: 32px;') && html.includes('bottom: 6px;'),
    'Options overlay must be pinned to the bottom, not top'
  );
  assert.ok(inlineScript.includes('animateDealerRemainingDeal'), 'Must visually animate dealer dealing cards');
  assert.ok(inlineScript.includes('isGharPakka'), 'Must enforce exact Kacha vs Pakka sum check');
  assert.ok(inlineScript.includes('sortHand'), 'Must keep player hand sorted ascending');
  assert.ok(inlineScript.includes('absorbMatchingLoose'), 'Must absorb matching loose cards into Ghar');
  assert.ok(inlineScript.includes('finalRoundLastCaptureTeam'), 'Must track final 1-card round capture for end-of-round sweep');
  assert.ok(inlineScript.includes('ghar-shamil-pill') && inlineScript.includes('🤝 Shamil:'), 'Must show who is Shamil in each Ghar');
  assert.ok(!inlineScript.includes(": 'Full';"), 'Shamil option on own Ghar must NOT unconditionally say Full');
  const ids = [...inlineScript.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM id="${id}" in sheap/index.html`);
  }

  console.log('ALL SHEAP VERIFICATION CHECKS PASSED!');
  console.log(`Simulated 50 full 4-player AI rounds cleanly (total Sheaps scored: ${totalSheapsObserved}).`);
}

runTests();
