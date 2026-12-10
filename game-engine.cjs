(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CardEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SUITS = [
    { id: 'spades', symbol: '♠', name: 'Spades', color: 'black' },
    { id: 'hearts', symbol: '♥', name: 'Hearts', color: 'red' },
    { id: 'diamonds', symbol: '♦', name: 'Diamonds', color: 'red' },
    { id: 'clubs', symbol: '♣', name: 'Clubs', color: 'black' },
  ];

  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  // Chosen section's 1-indexed position from BOTTOM per round (Round 1..4)
  const TARGET_POSITIONS_FROM_BOTTOM = [2, 3, 3, 3];
  const FINAL_REVEAL_POSITION = 18;

  function createDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({
          id: `${rank}-${suit.id}`,
          rank,
          suit: suit.id,
          symbol: suit.symbol,
          color: suit.color,
        });
      }
    }
    return deck;
  }

  function shuffle(items, rng = Math.random) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function dealIntoFourSections(deck) {
    if (deck.length !== 52) {
      throw new Error(`Expected 52 cards, got ${deck.length}`);
    }
    const sections = [[], [], [], []];
    for (let i = 0; i < deck.length; i++) {
      sections[i % 4].push(deck[i]);
    }
    return sections;
  }

  function flipSectionFaceDown(dealtSection) {
    // First dealt card (bottom of face-up pile) becomes TOP (index 0) when flipped face-down;
    // last dealt card (top of face-up pile) becomes BOTTOM (index 12).
    return [...dealtSection];
  }

  function stackSectionsForRound(sections, chosenSectionIndex, roundIndex, options = {}) {
    const { randomizeOthers = true, rng = Math.random } = options;
    if (sections.length !== 4) throw new Error(`Expected 4 sections, got ${sections.length}`);
    if (chosenSectionIndex < 0 || chosenSectionIndex > 3) {
      throw new Error(`Invalid chosenSectionIndex: ${chosenSectionIndex}`);
    }
    if (roundIndex < 0 || roundIndex >= TARGET_POSITIONS_FROM_BOTTOM.length) {
      throw new Error(`Invalid roundIndex: ${roundIndex}`);
    }

    const chosenPosFromBottom = TARGET_POSITIONS_FROM_BOTTOM[roundIndex];
    const chosenSlotFromBottom = chosenPosFromBottom - 1;

    let otherIndices = [0, 1, 2, 3].filter((idx) => idx !== chosenSectionIndex);
    if (randomizeOthers) {
      otherIndices = shuffle(otherIndices, rng);
    }

    const bottomToTopSections = new Array(4);
    bottomToTopSections[chosenSlotFromBottom] = {
      sectionNumber: chosenSectionIndex + 1,
      isChosen: true,
      cards: flipSectionFaceDown(sections[chosenSectionIndex]),
    };

    let otherPtr = 0;
    for (let slot = 0; slot < 4; slot++) {
      if (!bottomToTopSections[slot]) {
        const secIdx = otherIndices[otherPtr++];
        bottomToTopSections[slot] = {
          sectionNumber: secIdx + 1,
          isChosen: false,
          cards: flipSectionFaceDown(sections[secIdx]),
        };
      }
    }

    const newDeck = [];
    for (let slot = 3; slot >= 0; slot--) {
      newDeck.push(...bottomToTopSections[slot].cards);
    }

    return { newDeck, bottomToTopSections, chosenPosFromBottom };
  }

  function simulateTrickForCard(targetCardId, initialDeck, options = {}) {
    let deck = [...initialDeck];
    const roundChoices = [];

    for (let round = 0; round < 4; round++) {
      const sections = dealIntoFourSections(deck);
      const chosenIdx = sections.findIndex((sec) =>
        sec.some((card) => card.id === targetCardId)
      );
      if (chosenIdx === -1) {
        throw new Error(`Card ${targetCardId} not found in round ${round + 1}`);
      }
      roundChoices.push(chosenIdx + 1);
      const stacked = stackSectionsForRound(sections, chosenIdx, round, options);
      deck = stacked.newDeck;
    }

    const finalIndex = deck.findIndex((card) => card.id === targetCardId);
    return {
      finalPosition: finalIndex + 1,
      foundCard: deck[FINAL_REVEAL_POSITION - 1],
      roundChoices,
    };
  }

  function verifyAll52Cards(deck = createDeck(), options = {}) {
    const failures = [];
    for (const card of deck) {
      const res = simulateTrickForCard(card.id, deck, options);
      if (res.finalPosition !== FINAL_REVEAL_POSITION || res.foundCard.id !== card.id) {
        failures.push({
          cardId: card.id,
          finalPosition: res.finalPosition,
          foundCardId: res.foundCard?.id,
        });
      }
    }
    return {
      passed: failures.length === 0,
      total: deck.length,
      failures,
    };
  }

  return {
    SUITS,
    RANKS,
    TARGET_POSITIONS_FROM_BOTTOM,
    FINAL_REVEAL_POSITION,
    createDeck,
    shuffle,
    dealIntoFourSections,
    flipSectionFaceDown,
    stackSectionsForRound,
    simulateTrickForCard,
    verifyAll52Cards,
  };
});
