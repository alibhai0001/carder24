(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SheapEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SUITS = [
    { id: 'spades', symbol: '♠', name: 'Hukum', color: 'black' },
    { id: 'hearts', symbol: '♥', name: 'Paan', color: 'red' },
    { id: 'diamonds', symbol: '♦', name: 'Eet', color: 'red' },
    { id: 'clubs', symbol: '♣', name: 'Chidi', color: 'black' },
  ];

  const RANKS = [
    { rank: 'A', value: 1 },
    { rank: '2', value: 2 },
    { rank: '3', value: 3 },
    { rank: '4', value: 4 },
    { rank: '5', value: 5 },
    { rank: '6', value: 6 },
    { rank: '7', value: 7 },
    { rank: '8', value: 8 },
    { rank: '9', value: 9 },
    { rank: '10', value: 10 },
    { rank: 'J', value: 11 },
    { rank: 'Q', value: 12 },
    { rank: 'K', value: 13 },
  ];

  function teamOf(seat) {
    return seat % 2 === 0 ? 'A' : 'B';
  }

  function partnerOf(seat) {
    return (seat + 2) % 4;
  }

  function nextSeat(seat) {
    // Anti-clockwise: 0 (South) -> 1 (East) -> 2 (North) -> 3 (West) -> 0
    return (seat + 1) % 4;
  }

  function createDeck() {
    const deck = [];
    for (const s of SUITS) {
      for (const r of RANKS) {
        deck.push({
          id: `${r.rank}-${s.id}`,
          rank: r.rank,
          value: r.value,
          suit: s.id,
          symbol: s.symbol,
          color: s.color,
        });
      }
    }
    return deck;
  }

  function shuffle(items, rng = Math.random) {
    const copy = [...items];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
    }
    return copy;
  }

  /**
   * Returns the point value of a card given the chosen point suit ('spades'|'hearts'|'diamonds'|'clubs').
   * Total across all 52 cards is always 100:
   * - Chosen suit: 1..13 (sum = 91)
   * - Other 3 Aces: 1 each (sum = 3)
   * - 10 of Diamonds (Eet ka 10) = 6, OR if Diamonds is chosen, 10 of Spades (Hukum ka 10) = 6.
   */
  function getCardPoints(card, pointSuit) {
    if (card.suit === pointSuit) return card.value;
    if (card.rank === 'A') return 1;
    if (pointSuit === 'diamonds') {
      if (card.suit === 'spades' && card.rank === '10') return 6;
    } else {
      if (card.suit === 'diamonds' && card.rank === '10') return 6;
    }
    return 0;
  }

  function isSpecialTen(card, pointSuit) {
    if (pointSuit === 'diamonds') {
      return card.suit === 'spades' && card.rank === '10';
    }
    return card.suit === 'diamonds' && card.rank === '10';
  }

  function sumPoints(cards, pointSuit) {
    let total = 0;
    for (const c of cards) total += getCardPoints(c, pointSuit);
    return total;
  }

  /**
   * Finds all subsets of `cards` (by array index) whose `value` sums to `target`.
   */
  function findSubsetsSummingTo(cards, target) {
    const results = [];
    function dfs(idx, sum, picked) {
      if (sum === target && picked.length > 0) {
        results.push([...picked]);
        return;
      }
      if (sum >= target || idx >= cards.length) return;
      // Include
      picked.push(idx);
      dfs(idx + 1, sum + cards[idx].value, picked);
      picked.pop();
      // Exclude
      dfs(idx + 1, sum, picked);
    }
    dfs(0, 0, []);
    return results;
  }

  /**
   * Given loose pool cards and target value `T`, finds ALL maximal disjoint collections of
   * subsets summing to `T` (so NO subset summing to `T` remains in the leftover loose pool),
   * sorted by highest point value then card count.
   */
  function findMaximalDisjointCapturePartitions(loosePool, target, pointSuit) {
    const subsets = findSubsetsSummingTo(loosePool, target);
    if (subsets.length === 0) return [];

    // Deduplicate bitmasks for speed
    const maskMap = new Map();
    for (const sub of subsets) {
      let mask = 0;
      let pts = 0;
      for (const idx of sub) {
        mask |= 1 << idx;
        pts += getCardPoints(loosePool[idx], pointSuit);
      }
      if (!maskMap.has(mask)) {
        maskMap.set(mask, { mask, indices: sub, count: sub.length, pts });
      }
    }
    const items = [...maskMap.values()];

    const maximalByMask = new Map();

    function search(i, usedMask, accIndices, accCount, accPts) {
      // Check if ANY item can still be added without overlap
      let canExtend = false;
      for (let k = 0; k < items.length; k++) {
        if ((usedMask & items[k].mask) === 0) {
          canExtend = true;
          break;
        }
      }
      if (!canExtend) {
        if (usedMask !== 0 && !maximalByMask.has(usedMask)) {
          maximalByMask.set(usedMask, {
            indices: [...accIndices].sort((a, b) => a - b),
            score: accPts * 100 + accCount,
          });
        }
        return;
      }

      for (let k = i; k < items.length; k++) {
        if (maximalByMask.size >= 32) return;
        if ((usedMask & items[k].mask) === 0) {
          search(
            k + 1,
            usedMask | items[k].mask,
            accIndices.concat(items[k].indices),
            accCount + items[k].count,
            accPts + items[k].pts
          );
        }
      }
    }

    search(0, 0, [], 0, 0);
    return [...maximalByMask.values()]
      .sort((a, b) => b.score - a.score)
      .map((x) => x.indices);
  }

  /**
   * Returns the single highest-scoring maximal disjoint capture partition for `target`.
   */
  function findBestDisjointCapturePartition(loosePool, target, pointSuit) {
    const all = findMaximalDisjointCapturePartitions(loosePool, target, pointSuit);
    return all.length > 0 ? all[0] : [];
  }

  const SUIT_ORDER = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };

  function sortHand(cards) {
    return [...cards].sort((a, b) => a.value - b.value || SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]);
  }

  function isGharPakka(g) {
    return g.cards.reduce((sum, c) => sum + c.value, 0) > g.value;
  }

  function absorbMatchingLoose(loose, baseIndices, target, pointSuit) {
    const baseSet = new Set(baseIndices);
    const remaining = loose
      .map((c, idx) => ({ c, idx }))
      .filter((x) => !baseSet.has(x.idx));
    const extraLocal = findBestDisjointCapturePartition(
      remaining.map((x) => x.c),
      target,
      pointSuit
    );
    const extraIndices = extraLocal.map((li) => remaining[li].idx);
    return [...baseIndices, ...extraIndices].sort((a, b) => a - b);
  }

  /**
   * Simulates the initial Jack (J) draw starting anti-clockwise from seat 0.
   * Returns the seat index of the first player to receive a Jack, plus the draw log.
   */
  function drawForFirstDealer(rng = Math.random) {
    const deck = shuffle(createDeck(), rng);
    const draws = [];
    for (let i = 0; i < deck.length; i++) {
      const seat = i % 4;
      const card = deck[i];
      draws.push({ seat, card });
      if (card.rank === 'J') {
        return { dealer: seat, draws };
      }
    }
    return { dealer: 0, draws };
  }

  /**
   * Deals the opening 4 cards to bidder (right of dealer) and 4 to the pool.
   * Ensures the bidder receives at least one card >= 9 so they can call a Ghar.
   */
  function prepareRoundDeal(dealer, pointSuit, rng = Math.random) {
    let deck;
    let bidderHand;
    let pool;
    let bidder = nextSeat(dealer);
    let attempts = 0;

    do {
      deck = shuffle(createDeck(), rng);
      bidderHand = [];
      pool = [];
      for (let i = 0; i < 4; i++) {
        bidderHand.push(deck[i * 2]);
        pool.push(deck[i * 2 + 1]);
      }
      attempts++;
    } while (!bidderHand.some((c) => c.value >= 9) && attempts < 50);

    return {
      dealer,
      bidder,
      pointSuit,
      deck: deck.slice(8), // 44 cards remaining
      hands: {
        0: bidder === 0 ? sortHand(bidderHand) : [],
        1: bidder === 1 ? sortHand(bidderHand) : [],
        2: bidder === 2 ? sortHand(bidderHand) : [],
        3: bidder === 3 ? sortHand(bidderHand) : [],
      },
      poolLoose: pool, // Closed until bidder announces Ghar call
      poolOpen: false,
      ghars: [], // Max 2 active Ghars: { id, value, cards, ownerTeam, isPakka, hasShamil }
      bidValue: null,
      openingMoveDone: false,
      captured: { A: [], B: [] },
      sheaps: { A: 0, B: 0 },
      lastCaptureTeam: null,
      finalRoundLastCaptureTeam: null,
      turn: bidder,
      nextGharId: 1,
      roundOver: false,
    };
  }

  /**
   * Deals the remaining 44 cards after the bidder's opening move:
   * Each of the other 3 players receives 12 cards total; the bidder receives 8 more (12 total dealt).
   */
  function dealRemainingCards(roundState) {
    let ptr = 0;
    const order = [
      nextSeat(roundState.bidder),
      nextSeat(nextSeat(roundState.bidder)),
      roundState.dealer,
      roundState.bidder,
    ];
    // Cycles of 4 cards each (4-4-4-4, 4-4-4-4, then 4-4-4 to non-bidders)
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const seat of order) {
        if (cycle === 2 && seat === roundState.bidder) continue;
        for (let k = 0; k < 4; k++) {
          roundState.hands[seat].push(roundState.deck[ptr++]);
        }
      }
    }
    roundState.deck = roundState.deck.slice(ptr);
    for (let s = 0; s < 4; s++) {
      roundState.hands[s] = sortHand(roundState.hands[s]);
    }
    roundState.openingMoveDone = true;
  }

  /**
   * Generates all legal moves for `seat` on the current `roundState`.
   * During opening bid (`!roundState.openingMoveDone`), moves are restricted to `bidValue`.
   */
  function getLegalMoves(roundState, seat) {
    const hand = roundState.hands[seat];
    const loose = roundState.poolLoose;
    const ghars = roundState.ghars;
    const team = teamOf(seat);
    const pointSuit = roundState.pointSuit;
    const isOpening = !roundState.openingMoveDone;
    const bidVal = roundState.bidValue;

    const moves = [];

    const countByValue = {};
    for (const c of hand) {
      countByValue[c.value] = (countByValue[c.value] || 0) + 1;
    }

    for (let hi = 0; hi < hand.length; hi++) {
      const hc = hand[hi];

      if (isOpening) {
        // Opening turn: bidder must try to make or collect bidVal, else throw bidVal card
        if (hc.value === bidVal) {
          const looseParts = findMaximalDisjointCapturePartitions(loose, bidVal, pointSuit);
          for (const looseCap of looseParts) {
            const isSheap =
              looseCap.length === loose.length && ghars.length === 0 && !isLastTurn(roundState);
            moves.push({
              type: 'capture',
              handIndex: hi,
              handCard: hc,
              capturedLooseIndices: looseCap,
              capturedGharIds: [],
              isSheap,
            });
            // If player holds 2+ of bidVal AND loose cards sum to bidVal, can also Upar/Build Ghar
            if (countByValue[bidVal] >= 2) {
              moves.push({
                type: 'build_ghar',
                handIndex: hi,
                handCard: hc,
                gharValue: bidVal,
                usedLooseIndices: looseCap,
                isUpar: true,
              });
            }
          }
          if (looseParts.length === 0) {
            moves.push({
              type: 'throw',
              handIndex: hi,
              handCard: hc,
            });
          }
        } else {
          // Non-bidVal card used to build a Ghar of value `bidVal`
          const needed = bidVal - hc.value;
          if (needed > 0 && countByValue[bidVal] >= 1) {
            const subsets = findSubsetsSummingTo(loose, needed);
            const seenMasks = new Set();
            for (const sub of subsets) {
              const mask = sub.reduce((m, idx) => m | (1 << idx), 0);
              if (seenMasks.has(mask)) continue;
              seenMasks.add(mask);
              moves.push({
                type: 'build_ghar',
                handIndex: hi,
                handCard: hc,
                gharValue: bidVal,
                usedLooseIndices: absorbMatchingLoose(loose, sub, bidVal, pointSuit),
                isUpar: false,
              });
            }
          }
        }
        continue;
      }

      // NORMAL TURNS
      // 1. Capture matching loose cards and/or matching Ghars
      // Show ALL maximal loose combinations; never allow Ghar-only capture if loose cards can form hc.value!
      const looseParts = findMaximalDisjointCapturePartitions(loose, hc.value, pointSuit);
      const matchingGhars = ghars.filter((g) => g.value === hc.value);

      if (looseParts.length > 0 || matchingGhars.length > 0) {
        const gIds = matchingGhars.map((g) => g.id);
        if (looseParts.length > 0) {
          for (const looseCap of looseParts) {
            const clearsTable =
              looseCap.length === loose.length && gIds.length === ghars.length;
            moves.push({
              type: 'capture',
              handIndex: hi,
              handCard: hc,
              capturedLooseIndices: looseCap,
              capturedGharIds: gIds,
              isSheap: clearsTable && !isLastTurn(roundState),
            });
            // If Partner's Ghar (or Shamil-joined Ghar) is present alongside combinable loose cards, allow collecting loose only
            if (
              matchingGhars.some(
                (g) =>
                  g.ownerTeam === team ||
                  (g.shamilSeats && g.shamilSeats.some((s) => teamOf(s) === team))
              )
            ) {
              moves.push({
                type: 'capture',
                handIndex: hi,
                handCard: hc,
                capturedLooseIndices: looseCap,
                capturedGharIds: [],
                isSheap: false,
              });
            }
          }
        } else {
          const clearsTable = loose.length === 0 && gIds.length === ghars.length;
          moves.push({
            type: 'capture',
            handIndex: hi,
            handCard: hc,
            capturedLooseIndices: [],
            capturedGharIds: gIds,
            isSheap: clearsTable && !isLastTurn(roundState),
          });
        }
      }

      // 2. Build a new Ghar (9..13) if < 2 active Ghars and player holds another card of target value
      if (ghars.length < 2) {
        for (let target = 9; target <= 13; target++) {
          const copiesOfTarget = countByValue[target] || 0;
          if (hc.value === target) {
            if (copiesOfTarget >= 2 && looseParts.length > 0 && !ghars.some((g) => g.value === target)) {
              for (const looseCap of looseParts) {
                moves.push({
                  type: 'build_ghar',
                  handIndex: hi,
                  handCard: hc,
                  gharValue: target,
                  usedLooseIndices: looseCap,
                  isUpar: true,
                });
              }
            }
          } else if (copiesOfTarget >= 1 && !ghars.some((g) => g.value === target)) {
            const needed = target - hc.value;
            if (needed > 0) {
              const subsets = findSubsetsSummingTo(loose, needed);
              const seenMasks = new Set();
              for (const sub of subsets) {
                const mask = sub.reduce((m, idx) => m | (1 << idx), 0);
                if (seenMasks.has(mask)) continue;
                seenMasks.add(mask);
                moves.push({
                  type: 'build_ghar',
                  handIndex: hi,
                  handCard: hc,
                  gharValue: target,
                  usedLooseIndices: absorbMatchingLoose(loose, sub, target, pointSuit),
                  isUpar: false,
                });
              }
            }
          }
        }
      }

      // 3. Add to an existing Ghar (Upar, Shamil, Toda, or Upgrade Kacha Ghar)
      for (const g of ghars) {
        const shamilList = g.shamilSeats || [];
        const alreadyShamilBySeat = shamilList.includes(seat);
        const alreadyShamilByTeam = shamilList.some((s) => teamOf(s) === team);
        const gharIsConfirmedFull = Boolean(g.confirmedFull && g.ownerTeam === team);
        const rankCopiesInGhar = g.cards.filter((c) => c.value === g.value).length;
        const canCallShamilWithRank =
          countByValue[g.value] >= 2 && !alreadyShamilByTeam && !gharIsConfirmedFull && rankCopiesInGhar < 3;
        // Must keep >= 1 copy to collect if you built it, OR on an Opponent Ghar if neither teammate is Shamil (or you're the Shamil caller).
        // Teammate of the builder or teammate of a Shamil caller can Upar even with 1 copy.
        const mustKeepOneToCollect =
          g.ownerTeam === team
            ? g.builderSeat === seat
            : !alreadyShamilByTeam || alreadyShamilBySeat;
        const canUpar =
          hc.value === g.value &&
          (mustKeepOneToCollect ? countByValue[g.value] >= 2 : countByValue[g.value] >= 1);

        if (canUpar) {
          moves.push({
            type: 'add_to_ghar',
            handIndex: hi,
            handCard: hc,
            gharId: g.id,
            usedLooseIndices: absorbMatchingLoose(loose, [], g.value, pointSuit),
            mode: 'upar',
            newTargetValue: g.value,
          });
          if (canCallShamilWithRank) {
            moves.push({
              type: 'add_to_ghar',
              handIndex: hi,
              handCard: hc,
              gharId: g.id,
              usedLooseIndices: absorbMatchingLoose(loose, [], g.value, pointSuit),
              mode: 'shamil',
              newTargetValue: g.value,
            });
          }
        }

        // Add hc + loose subset summing to g.value (e.g., pool 4 + hand 8 into Q=12 Ghar!):
        // - Own/Partner Ghar: Chadha (toda) always allowed; Shamil signal allowed when holding 2+ copies.
        // - Opponent Ghar:
        //   * First join from team: requires >= 1 copy of g.value in hand (keeps it in hand after breaking/adding!).
        //   * Partner ALREADY Shamil in this Ghar: NO proof card needed (even 0 copies of g.value can break/add!).
        const canJoinOrAddOppBreak =
          g.ownerTeam !== team &&
          (alreadyShamilByTeam || (countByValue[g.value] >= 1 && rankCopiesInGhar < 4));
        if (hc.value < g.value && (g.ownerTeam === team || canJoinOrAddOppBreak)) {
          const needed = g.value - hc.value;
          const subsets = findSubsetsSummingTo(loose, needed);
          const seenMasks = new Set();
          for (const sub of subsets) {
            const mask = sub.reduce((m, idx) => m | (1 << idx), 0);
            if (seenMasks.has(mask)) continue;
            seenMasks.add(mask);
            const fullLoose = absorbMatchingLoose(loose, sub, g.value, pointSuit);
            if (g.ownerTeam === team) {
              moves.push({
                type: 'add_to_ghar',
                handIndex: hi,
                handCard: hc,
                gharId: g.id,
                usedLooseIndices: fullLoose,
                mode: 'toda',
                newTargetValue: g.value,
              });
              if (canCallShamilWithRank) {
                moves.push({
                  type: 'add_to_ghar',
                  handIndex: hi,
                  handCard: hc,
                  gharId: g.id,
                  usedLooseIndices: fullLoose,
                  mode: 'shamil',
                  newTargetValue: g.value,
                });
              }
            } else {
              // Opponent Ghar: add as Shamil until this seat is recorded in shamilSeats, then allow Chadha (toda)
              moves.push({
                type: 'add_to_ghar',
                handIndex: hi,
                handCard: hc,
                gharId: g.id,
                usedLooseIndices: fullLoose,
                mode: alreadyShamilBySeat ? 'toda' : 'shamil',
                newTargetValue: g.value,
              });
            }
          }
        }

        // Upgrade Kacha (unlocked: card sum === ghar.value) Ghar to higher target V (9..13),
        // OR break Opponent/Kacha Ghar and merge it directly into an existing Team/Shamil Ghar of value V!
        if (!isGharPakka(g)) {
          const baseCombined = g.value + hc.value;
          if (baseCombined <= 13) {
            for (let target = Math.max(9, baseCombined); target <= 13; target++) {
              if (target <= g.value) continue;
              const existingTargetGhar = ghars.find((other) => other.id !== g.id && other.value === target);
              const teamInTarget =
                existingTargetGhar &&
                (existingTargetGhar.ownerTeam === team ||
                  (existingTargetGhar.shamilSeats && existingTargetGhar.shamilSeats.some((s) => teamOf(s) === team)));
              if (existingTargetGhar && !teamInTarget) continue;
              if (!existingTargetGhar && (countByValue[target] || 0) < 1) continue;
              const targetGharId = existingTargetGhar ? existingTargetGhar.id : null;
              const neededLoose = target - baseCombined;
              if (neededLoose === 0) {
                moves.push({
                  type: 'add_to_ghar',
                  handIndex: hi,
                  handCard: hc,
                  gharId: g.id,
                  targetGharId,
                  usedLooseIndices: absorbMatchingLoose(loose, [], target, pointSuit),
                  mode: 'upgrade',
                  newTargetValue: target,
                });
              } else {
                const subsets = findSubsetsSummingTo(loose, neededLoose);
                const seenMasks = new Set();
                for (const sub of subsets) {
                  const mask = sub.reduce((m, idx) => m | (1 << idx), 0);
                  if (seenMasks.has(mask)) continue;
                  seenMasks.add(mask);
                  moves.push({
                    type: 'add_to_ghar',
                    handIndex: hi,
                    handCard: hc,
                    gharId: g.id,
                    targetGharId,
                    usedLooseIndices: absorbMatchingLoose(loose, sub, target, pointSuit),
                    mode: 'upgrade',
                    newTargetValue: target,
                  });
                }
              }
            }
          }
        }
      }

      // 4. Throw (Discard) — forbidden if hc can capture loose cards or matches any active Ghar!
      if (looseParts.length === 0 && matchingGhars.length === 0) {
        moves.push({
          type: 'throw',
          handIndex: hi,
          handCard: hc,
        });
      }
    }

    // Fallback safety: if opening bid somehow had no matching move, allow throwing bid card (or any card)
    if (moves.length === 0 && hand.length > 0) {
      moves.push({ type: 'throw', handIndex: 0, handCard: hand[0] });
    }

    return moves;
  }

  function isLastTurn(roundState) {
    if (!roundState.openingMoveDone) return false;
    const totalLeft =
      roundState.hands[0].length +
      roundState.hands[1].length +
      roundState.hands[2].length +
      roundState.hands[3].length;
    return totalLeft === 1;
  }

  /**
   * Executes a move on `roundState` (mutating in-place and returning a structured event log).
   */
  function applyMove(roundState, seat, move) {
    const inFinalSingleRound =
      Boolean(roundState.openingMoveDone) &&
      [0, 1, 2, 3].every((s) => roundState.hands[s].length <= 1);
    const hand = roundState.hands[seat];
    const team = teamOf(seat);
    const [playedCard] = hand.splice(move.handIndex, 1);

    let event = { seat, team, type: move.type, card: playedCard, isSheap: false };

    if (move.type === 'capture') {
      const capturedCards = [playedCard];
      const capSet = new Set(move.capturedLooseIndices);
      const remainingLoose = [];
      roundState.poolLoose.forEach((c, idx) => {
        if (capSet.has(idx)) capturedCards.push(c);
        else remainingLoose.push(c);
      });
      roundState.poolLoose = remainingLoose;

      const gharSet = new Set(move.capturedGharIds);
      const remainingGhars = [];
      for (const g of roundState.ghars) {
        if (gharSet.has(g.id)) {
          capturedCards.push(...g.cards);
        } else {
          remainingGhars.push(g);
        }
      }
      roundState.ghars = remainingGhars;

      roundState.captured[team].push(...capturedCards);
      roundState.lastCaptureTeam = team;
      if (inFinalSingleRound) {
        roundState.finalRoundLastCaptureTeam = team;
      }

      if (move.isSheap && roundState.poolLoose.length === 0 && roundState.ghars.length === 0) {
        roundState.sheaps[team] += 1;
        event.isSheap = true;
      }
      event.capturedCount = capturedCards.length;
    } else if (move.type === 'build_ghar') {
      const gharCards = [playedCard];
      const usedSet = new Set(move.usedLooseIndices);
      const remainingLoose = [];
      roundState.poolLoose.forEach((c, idx) => {
        if (usedSet.has(idx)) gharCards.push(c);
        else remainingLoose.push(c);
      });
      roundState.poolLoose = remainingLoose;

      const newGhar = {
        id: roundState.nextGharId++,
        value: move.gharValue,
        cards: gharCards,
        ownerTeam: team,
        builderSeat: seat,
        isPakka: false,
        hasShamil: false,
        shamilSeats: [],
        shamilBreakSeats: [],
        uparSeats: [],
        confirmedFull: false,
      };
      newGhar.isPakka = isGharPakka(newGhar);
      roundState.ghars.push(newGhar);
      event.gharValue = move.gharValue;
      event.isUpar = newGhar.isPakka;
    } else if (move.type === 'add_to_ghar') {
      const ghar = roundState.ghars.find((g) => g.id === move.gharId);
      const usedSet = new Set(move.usedLooseIndices);
      const addedCards = [playedCard];
      const remainingLoose = [];
      roundState.poolLoose.forEach((c, idx) => {
        if (usedSet.has(idx)) addedCards.push(c);
        else remainingLoose.push(c);
      });
      roundState.poolLoose = remainingLoose;

      if (move.mode === 'upgrade' && move.targetGharId) {
        const targetGhar = roundState.ghars.find((x) => x.id === move.targetGharId);
        event.mergedFromValue = ghar.value;
        targetGhar.cards.push(...ghar.cards, ...addedCards);
        targetGhar.isPakka = isGharPakka(targetGhar);
        roundState.ghars = roundState.ghars.filter((x) => x.id !== ghar.id);
        event.mode = move.mode;
        event.gharValue = targetGhar.value;
      } else {
        ghar.cards.push(...addedCards);
        ghar.shamilSeats = ghar.shamilSeats || [];
        ghar.shamilBreakSeats = ghar.shamilBreakSeats || [];
        ghar.uparSeats = ghar.uparSeats || [];
        if (move.mode === 'shamil') {
          ghar.hasShamil = true;
          if (!ghar.shamilSeats.includes(seat)) ghar.shamilSeats.push(seat);
          if (playedCard.value < ghar.value && team === ghar.ownerTeam) {
            if (!ghar.shamilBreakSeats.includes(seat)) ghar.shamilBreakSeats.push(seat);
          } else {
            ghar.shamilBreakSeats = ghar.shamilBreakSeats.filter((s) => s !== seat);
          }
        }
        if (move.mode === 'upar') {
          if (!ghar.uparSeats.includes(seat)) ghar.uparSeats.push(seat);
          ghar.shamilBreakSeats = ghar.shamilBreakSeats.filter((s) => s !== seat);
        }
        if (move.mode === 'upgrade') {
          ghar.value = move.newTargetValue;
          ghar.ownerTeam = team;
          ghar.builderSeat = seat;
          ghar.hasShamil = false;
          ghar.shamilSeats = [];
          ghar.shamilBreakSeats = [];
          ghar.uparSeats = [];
          ghar.confirmedFull = false;
        }
        // Confirmed Full ONLY when rank cards proven in ownerTeam (inside Ghar + guaranteed in owner hands) >= 4!
        const ownerShamil = ghar.shamilSeats.filter((s) => teamOf(s) === ghar.ownerTeam);
        const ownerUpar = ghar.uparSeats.filter((s) => teamOf(s) === ghar.ownerTeam);
        const rankInGhar = ghar.cards.filter((c) => c.value === ghar.value).length;
        const ownerSeats = ghar.ownerTeam === 'A' ? [0, 2] : [1, 3];
        const minInOwnerHands = ownerSeats.reduce((sum, s) => {
          if (ghar.shamilBreakSeats.includes(s)) return sum + 2;
          if (ownerShamil.includes(s)) return sum + 1;
          if (s === ghar.builderSeat) return sum + 1;
          if (
            typeof ghar.builderSeat !== 'number' &&
            ownerUpar.includes(s) &&
            ownerShamil.some((os) => os !== s)
          ) {
            return sum + 1;
          }
          return sum;
        }, 0);
        if (ghar.hasShamil && ownerShamil.length > 0 && rankInGhar + minInOwnerHands >= 4) {
          ghar.confirmedFull = true;
        }
        ghar.isPakka = isGharPakka(ghar);
        event.mode = move.mode;
        event.gharValue = ghar.value;
        event.confirmedFull = ghar.confirmedFull;
      }
    } else if (move.type === 'throw') {
      roundState.poolLoose.push(playedCard);
    }

    // If this was the bidder's opening move, deal the remaining 44 cards
    if (!roundState.openingMoveDone) {
      dealRemainingCards(roundState);
    }

    // Advance turn anti-clockwise
    roundState.turn = nextSeat(seat);

    // Check if round finished (all hands empty)
    const remainingCards =
      roundState.hands[0].length +
      roundState.hands[1].length +
      roundState.hands[2].length +
      roundState.hands[3].length;

    if (remainingCards === 0) {
      // Final-round capture gets leftover pool; if nobody collected in the final 1-card round, ALL goes to Dealer!
      const sweepTeam = roundState.finalRoundLastCaptureTeam || teamOf(roundState.dealer);
      roundState.finalSweepTeam = sweepTeam;
      roundState.finalSweepReason = roundState.finalRoundLastCaptureTeam
        ? 'final_round_capture'
        : 'dealer_default';
      if (roundState.poolLoose.length > 0) {
        roundState.captured[sweepTeam].push(...roundState.poolLoose);
        roundState.poolLoose = [];
      }
      for (const g of roundState.ghars) {
        roundState.captured[sweepTeam].push(...g.cards);
      }
      roundState.ghars = [];
      roundState.roundOver = true;
    }

    return event;
  }

  /**
   * Computes round results including Sooki (< 20 pts without 6-pt 10) and net Sheap cancellation.
   * Positive `roundLeadDelta` favors Team A; negative favors Team B.
   */
  function scoreRound(roundState) {
    const ps = roundState.pointSuit;
    const ptsA = sumPoints(roundState.captured.A, ps);
    const ptsB = sumPoints(roundState.captured.B, ps);
    const hasSpecialTenA = roundState.captured.A.some((c) => isSpecialTen(c, ps));
    const hasSpecialTenB = roundState.captured.B.some((c) => isSpecialTen(c, ps));

    const sookiA = ptsA < 20 && !hasSpecialTenA;
    const sookiB = ptsB < 20 && !hasSpecialTenB;

    const netSheapsA = Math.max(0, roundState.sheaps.A - roundState.sheaps.B);
    const netSheapsB = Math.max(0, roundState.sheaps.B - roundState.sheaps.A);

    const scoreA = ptsA * 2 + netSheapsA * 50;
    const scoreB = ptsB * 2 + netSheapsB * 50;

    // Leader gains (scoreLeader - 100)
    const roundDeltaA = scoreA > scoreB ? scoreA - 100 : -(scoreB - 100);

    return {
      ptsA,
      ptsB,
      sheapsA: roundState.sheaps.A,
      sheapsB: roundState.sheaps.B,
      netSheapsA,
      netSheapsB,
      scoreA,
      scoreB,
      hasSpecialTenA,
      hasSpecialTenB,
      sookiA,
      sookiB,
      sookiSavedA: ptsA < 20 && hasSpecialTenA,
      sookiSavedB: ptsB < 20 && hasSpecialTenB,
      roundDeltaA,
    };
  }

  /**
   * Strategic AI: picks the Ghar bid (9..13) for the opening 4 cards.
   * Prefers 0-point ranks or duplicates over exposed point cards.
   */
  function chooseAIBid(hand, pointSuit) {
    const candidates = hand.filter((c) => c.value >= 9);
    const counts = {};
    for (const c of hand) counts[c.value] = (counts[c.value] || 0) + 1;

    let bestCard = candidates[0];
    let bestScore = -Infinity;
    for (const c of candidates) {
      const pts = getCardPoints(c, pointSuit);
      const dupes = counts[c.value] || 1;
      // Strongly prefer 0-point cards and duplicate ranks; penalize exposing high point cards
      const score = dupes * 30 - pts * 4 + c.value * 0.2;
      if (score > bestScore) {
        bestScore = score;
        bestCard = c;
      }
    }
    return bestCard.value;
  }

  /**
   * Strategic AI: evaluates all legal moves considering Sheap risk, point conservation,
   * partner Ghar Shamil/Upar signaling, and avoiding leaving 1 loose card on the table.
   */
  function chooseAIMove(roundState, seat) {
    const moves = getLegalMoves(roundState, seat);
    if (moves.length <= 1) return moves[0];

    const team = teamOf(seat);
    const oppTeam = team === 'A' ? 'B' : 'A';
    const isDealer = seat === roundState.dealer;
    const isDealerTeam = team === teamOf(roundState.dealer);
    const ps = roundState.pointSuit;
    const hand = roundState.hands[seat];
    const loose = roundState.poolLoose;
    const ghars = roundState.ghars;
    const handLen = hand.length;
    const myTeamPts = sumPoints(roundState.captured[team], ps);
    const oppTeamPts = sumPoints(roundState.captured[oppTeam], ps);
    const hasMyTen = roundState.captured[team].some((c) => isSpecialTen(c, ps));
    const sookiRisk = !hasMyTen && myTeamPts < 22 && (handLen <= 5 || oppTeamPts >= 55);
    const hasZeroPtThrow = moves.some((x) => x.type === 'throw' && getCardPoints(x.handCard, ps) === 0);

    const countByValue = {};
    for (const c of hand) countByValue[c.value] = (countByValue[c.value] || 0) + 1;

    // Count how many copies of each rank are already visibly accounted for (hand + pool + ghars + captured)
    const knownCountByValue = { ...countByValue };
    const seenPointValues = new Set();
    for (const c of hand) if (c.suit === ps) seenPointValues.add(c.value);
    for (const c of loose) {
      knownCountByValue[c.value] = (knownCountByValue[c.value] || 0) + 1;
      if (c.suit === ps) seenPointValues.add(c.value);
    }
    for (const g of ghars) {
      for (const c of g.cards) {
        knownCountByValue[c.value] = (knownCountByValue[c.value] || 0) + 1;
        if (c.suit === ps) seenPointValues.add(c.value);
      }
    }
    for (const c of roundState.captured.A) {
      knownCountByValue[c.value] = (knownCountByValue[c.value] || 0) + 1;
      if (c.suit === ps) seenPointValues.add(c.value);
    }
    for (const c of roundState.captured.B) {
      knownCountByValue[c.value] = (knownCountByValue[c.value] || 0) + 1;
      if (c.suit === ps) seenPointValues.add(c.value);
    }

    // Helper: is the Number-Suit card of rank `val` still out in someone else's hand (e.g. Partner)?
    const isPointCardStillOut = (val) => !seenPointValues.has(val);
    const hasPointCardInHand = (val) => hand.some((c) => c.value === val && c.suit === ps);
    const unseenCopiesOf = (val) => Math.max(0, 4 - (knownCountByValue[val] || 0));

    let bestMove = moves[0];
    let bestScore = -Infinity;

    for (const m of moves) {
      let score = 0;
      const hc = m.handCard;
      const hcPts = getCardPoints(hc, ps);
      const isStrandedPoint =
        hcPts > 0 &&
        unseenCopiesOf(hc.value) === 0 &&
        !loose.some((lc) => lc.value === hc.value) &&
        !ghars.some((g) => g.value === hc.value);

      if (m.type === 'capture') {
        let capPts = hcPts;
        for (const li of m.capturedLooseIndices) capPts += getCardPoints(loose[li], ps);
        for (const gid of m.capturedGharIds) {
          const g = ghars.find((x) => x.id === gid);
          if (g) capPts += sumPoints(g.cards, ps);
        }

        if (m.isSheap) {
          score += 380 + capPts * 5;
        } else {
          score += capPts * 9 + m.capturedLooseIndices.length * 2;
        }

        if (sookiRisk && capPts >= 4) {
          score += 120 + capPts * 4;
        }

        const capLooseSet = new Set(m.capturedLooseIndices);
        const remLoose = loose.filter((_, idx) => !capLooseSet.has(idx));
        const capGharSet = new Set(m.capturedGharIds);
        const remGhars = ghars.filter((g) => !capGharSet.has(g.id));
        const remCount = remLoose.length + remGhars.length;

        // CRITICAL SHEAP RISK: leaving 1 single target alone (1 loose card OR 1 Ghar alone!)
        let leavesSheapTarget = false;
        if (remCount === 1 && !isLastTurn(roundState)) {
          const soleVal = remLoose.length === 1 ? remLoose[0].value : remGhars[0].value;
          const outside = unseenCopiesOf(soleVal);
          if (outside > 0) {
            leavesSheapTarget = true;
            const emergency = (sookiRisk && capPts >= 6) || handLen <= 2;
            score -= emergency ? outside * 35 : 340 + outside * 110;
          }
        }

        // Point-securing bonus: prefer capturing using Number-Suit cards rather than risking throwing them later
        if (hcPts > 0 && (!leavesSheapTarget || m.isSheap || sookiRisk)) {
          score += hcPts * 4 + (isSpecialTen(hc, ps) ? 40 : 0);
        }

        // Ghar collection discipline & Opponent Ghar stealing:
        // - Steal opponent's Ghar aggressively whenever safe (no 1-target Sheap risk) OR when it scores a Sheap / fights Sooki!
        // - For own Ghar: if non-full and exposed with points (`gp >= 6` or holding Number-Suit card), collect cleanly when safe!
        // - Wait before collecting a 0-pt / low-pt Ghar ONLY when holding 0-pt card and Partner has Number-Suit card (play Upar instead!).
        for (const gid of m.capturedGharIds) {
          const g = ghars.find((x) => x.id === gid);
          if (!g) continue;
          const gp = sumPoints(g.cards, ps);
          const outsideGhar = unseenCopiesOf(g.value);
          const isGharKnownFull = (g.confirmedFull && g.ownerTeam === team) || outsideGhar === 0;
          if (g.ownerTeam === team) {
            const partnerLikelyHoldsPoint =
              hcPts === 0 &&
              isPointCardStillOut(g.value) &&
              handLen > 1 &&
              (g.confirmedFull || (g.shamilSeats && g.shamilSeats.some((s) => teamOf(s) === team)));

            if (partnerLikelyHoldsPoint) {
              // STRICT: Team confirmed Shamil/Full & Partner holds the Number-Suit card (e.g. K♠)!
              // 0-pt holder MUST NOT collect (would strand Partner's Number-Suit card!). Play Upar/other card instead!
              score -= m.isSheap && handLen <= 2 ? 120 : 520 + gp * 10;
            } else if (isGharKnownFull && !m.isSheap && handLen >= 2 && (isDealerTeam || !(sookiRisk && gp >= 6))) {
              // Hold Full/Final Ghar until the very end (handLen === 1) — especially Dealer Team to be LAST COLLECTOR!
              score -= isDealer ? 520 + gp * 10 : isDealerTeam ? 380 + gp * 9 : 220 + gp * 8;
            } else if (hc.suit === ps && !leavesSheapTarget && !isGharKnownFull && handLen <= 6) {
              score += 95 + gp * 3; // We ARE the Number-Suit card holder & non-full safe -> collect cleanly!
            } else if (!isGharKnownFull && !leavesSheapTarget && gp >= 6 && !(hcPts === 0 && isPointCardStillOut(g.value))) {
              score += 85 + gp * 3; // Safe moment! Grab exposed Number-Suit Ghar before opponent steals it!
            } else if (hcPts === 0 && isPointCardStillOut(g.value) && handLen > 1 && !m.isSheap) {
              score -= 260 + gp * 6; // Leave collection for Partner holding Number-Suit card!
            } else if (!m.isSheap && handLen > 2 && !(sookiRisk && gp >= 6)) {
              score -= 95;
            }
          } else {
            // Opponent's Ghar! Eat it whenever safe or for Sheap/Sooki!
            if (m.isSheap || !leavesSheapTarget) {
              score += 75 + gp * 4;
            } else if (sookiRisk && gp + hcPts >= 5) {
              score += 65 + gp * 3;
            } else if (gp <= 2 && handLen > 2) {
              score -= 40;
            }
          }
        }
      } else if (m.type === 'build_ghar') {
        let poolPts = 0;
        for (const li of m.usedLooseIndices) poolPts += getCardPoints(loose[li], ps);
        const usedSet = new Set(m.usedLooseIndices);
        const remLoose = loose.filter((_, idx) => !usedSet.has(idx));
        const outsideTarget = unseenCopiesOf(m.gharValue);

        if (outsideTarget === 0) {
          // 100% Full Ghar (opponents hold 0 copies) -> safe to lock pool points inside!
          score += 65 + poolPts * 6 + hcPts * 5 + m.usedLooseIndices.length * 4;
        } else {
          // NON-FULL Ghar! Never risk pool point cards (like Q♠=12) inside an exposed Ghar when direct capture exists!
          score += 46 + m.usedLooseIndices.length * 4 - poolPts * 7;
          if (outsideTarget === 1 && poolPts < 4 && (countByValue[m.gharValue] >= 2 || handLen <= 5)) {
            score += 28 + hcPts * 2;
          } else if (hcPts > 0 && countByValue[m.gharValue] < 3) {
            score -= hcPts * 4;
          }
        }
        if (isStrandedPoint) {
          score += 75 + hcPts * 5; // Rescue dead point card by turning it into a Ghar!
        }
        if (isDealerTeam && handLen <= 6 && outsideTarget <= 1) {
          score += outsideTarget === 0 ? 35 : 20; // Dealer Team builds safe Last-Collector endgame anchor!
        }
        if (m.isUpar) score += outsideTarget === 0 || poolPts < 4 ? 26 : -20;
        if (remLoose.length === 0 && ghars.length === 0 && !isLastTurn(roundState)) {
          if (outsideTarget > 0) {
            const emergencyPool = sookiRisk && poolPts >= 10;
            if (!emergencyPool) score -= 350 + outsideTarget * 110;
          }
        } else if (ghars.length === 1 && remLoose.length === 0) {
          score += 25; // Making a 2nd Ghar keeps 2 targets on table -> blocks opponent 1-card Sheap!
        }
      } else if (m.type === 'add_to_ghar') {
        let loosePts = 0;
        for (const li of m.usedLooseIndices) loosePts += getCardPoints(loose[li], ps);
        const g = ghars.find((x) => x.id === m.gharId);
        const outsideGhar = g ? unseenCopiesOf(g.value) : 2;
        const gIsFullSafe = Boolean(g && g.ownerTeam === team && (g.confirmedFull || outsideGhar === 0));
        const usedLooseSet = new Set(m.usedLooseIndices);
        const remLooseCount = loose.length - usedLooseSet.size;
        const gharsCountAfter = m.targetGharId ? ghars.length - 1 : ghars.length;
        const targetG = m.targetGharId ? ghars.find((x) => x.id === m.targetGharId) : null;
        const targetValAfter = m.mode === 'upgrade' ? m.newTargetValue : g.value;
        const outsideAfter = unseenCopiesOf(targetValAfter);
        const gAfterIsFullSafe =
          outsideAfter === 0 ||
          (targetG
            ? Boolean(targetG.ownerTeam === team && targetG.confirmedFull)
            : m.mode !== 'upgrade' && Boolean(g && g.ownerTeam === team && g.confirmedFull));
        const otherCountAfter = (ghars.length - 1) + remLooseCount;
        const hasPartnerSheapShield =
          Boolean(g && g.ownerTeam === team) &&
          otherCountAfter === 1 &&
          ghars.some((o) => o.id !== g.id && o.ownerTeam === team);

        // CRITICAL SHEAP RISK: if adding/breaking/merging consumes remaining loose cards or merges down to 1 NON-FULL Ghar ALONE,
        // next opponent holding its rank will immediately sweep it for +50 SHEAP!
        // (Allowed ONLY when the resulting Ghar is Full/Confirmed-Full, or on the last turn!)
        const exposesLoneGharSheap =
          gharsCountAfter === 1 &&
          remLooseCount === 0 &&
          !isLastTurn(roundState) &&
          !gAfterIsFullSafe &&
          outsideAfter > 0;

        if (m.mode === 'shamil') {
          if (g && g.ownerTeam === team) {
            score += 105 + (hcPts === 0 ? 35 : -25) + (outsideGhar === 0 ? loosePts * 6 : -loosePts * 4);
          } else {
            if (outsideGhar === 0) {
              score += 75 + (hcPts + loosePts) * 6;
            } else {
              score += 52 + (hcPts === 0 ? 22 : -hcPts * 12) - loosePts * 4;
              if (isStrandedPoint) score += 75 + hcPts * 5;
            }
          }
        } else if (m.mode === 'upar') {
          if (hc.suit === ps) {
            score -= 110; // Keep your Number-Suit card to collect, use 0-pt card for Upar!
          } else {
            score += 88 + (hcPts === 0 ? 25 : 0);
            if (g && g.ownerTeam === team && g.shamilSeats && g.shamilSeats.some((s) => teamOf(s) === team) && !g.confirmedFull) {
              score += 55; // Signal back after Partner's Shamil -> BOTH know Ghar is Full!
            }
            if (g && g.ownerTeam === team && isPointCardStillOut(g.value)) {
              score += 42; // Upar with 0-pt card so Partner with Number-Suit card can collect!
            }
          }
        } else if (m.mode === 'toda') {
          // Chadha on Partner's Ghar:
          // - Full Ghar (`confirmedFull` or `outsideGhar === 0`): stuff Number-Suit cards happily!
          // - Non-Full Ghar: avoid Number-Suit cards UNLESS Partner's other Ghar Sheap-shields it!
          if (gIsFullSafe) {
            score += 75 + (hcPts + loosePts) * 7;
          } else if (hasPartnerSheapShield) {
            score += 55 + loosePts * 5 + hcPts * 2;
          } else {
            score += 30 - hcPts * 12 - loosePts * 5;
          }
          if (isStrandedPoint && (gIsFullSafe || hasPartnerSheapShield || handLen <= 2)) {
            score += 75 + hcPts * 5;
          }
        } else if (m.mode === 'upgrade') {
          const brokenPts = g ? sumPoints(g.cards, ps) : 0;
          if (m.targetGharId && targetG) {
            const targetIsFull = targetG.confirmedFull || outsideAfter === 0;
            score += 78 + (g && g.ownerTeam !== team ? 35 + brokenPts * 4 : 0) + (targetIsFull ? (hcPts + loosePts) * 6 : -hcPts * 6 - loosePts * 3);
          } else {
            score += 72 + loosePts * 4 + (g && g.ownerTeam !== team ? 25 : 0) - hcPts * 2;
          }
          if (isStrandedPoint && (!m.targetGharId || gAfterIsFullSafe || handLen <= 2)) score += 65 + hcPts * 4;
        }

        if (exposesLoneGharSheap) {
          score -= 360 + outsideAfter * 110;
        }
      } else if (m.type === 'throw') {
        const outsideCopies = unseenCopiesOf(hc.value);
        // STRICT RULE: Never throw a Number-Suit (point) card if a 0-pt throw or safe play exists!
        if (hcPts > 0 && hasZeroPtThrow) {
          score -= 520 + hcPts * 35;
          if (isSpecialTen(hc, ps)) score -= 280;
          if (hc.value >= 11) score -= 80;
        } else {
          score -= 40 + hcPts * 28;
          if (isSpecialTen(hc, ps)) score -= 120;

          // Discarding a 0-point duplicate when holding multiple copies is a safe decoy
          if (hcPts === 0 && countByValue[hc.value] >= 2) {
            score += 24;
          }
          if (loose.length === 0 && ghars.length === 0) {
            // Empty table: strongly prefer 0-outside (100% safe) or 1-outside (e.g. holding 3 of a kind!)
            if (outsideCopies === 0) score += 110;
            else if (outsideCopies === 1) score += 45;
            else score -= outsideCopies * 42;
            if (outsideCopies >= 2 && hc.value >= 10) score -= hc.value * 2;
          } else {
            // Multi-card Sheap possibility check: throwing hc onto loose pool must NOT sum to <=13 with 0 Ghars!
            if (ghars.length === 0 && loose.length >= 1) {
              const newSum = loose.reduce((s, c) => s + c.value, 0) + hc.value;
              if (newSum <= 13) {
                const outsideSum = unseenCopiesOf(newSum);
                if (outsideSum > 0) {
                  score -= 140 + outsideSum * 55;
                }
              } else if (loose.length === 1 && hcPts === 0) {
                score += 85;
              }
            } else if (ghars.length === 1 && loose.length === 0) {
              // Throwing onto 1 lone Ghar breaks opponent's 1-card Sheap setup
              if (hcPts === 0) score += 30 + (outsideCopies === 0 ? 40 : 0);
            } else if (ghars.length === 1 && loose.length === 1) {
              // If loose[0] + thrown == ghars[0].value, opponent holding ghars[0].value sweeps ALL for +50 Sheap!
              const gOnly = ghars[0];
              if (loose[0].value + hc.value === gOnly.value) {
                const outG = unseenCopiesOf(gOnly.value);
                if (outG > 0) score -= 260 + outG * 70;
              }
            }
            score -= outsideCopies * 4;

            // Avoid setting up easy 9..13 Ghar pairs for immediate next opponent when 2+ copies outside
            if (ghars.length < 2) {
              for (const lc of loose) {
                const pSum = lc.value + hc.value;
                if (pSum >= 9 && pSum <= 13 && unseenCopiesOf(pSum) >= 2) {
                  score -= 18;
                  break;
                }
              }
            }

            // Help Partner collect/build an unseen high Number-Suit card (e.g., Q=12) safely when 2+ loose cards exist
            if (hcPts === 0 && loose.length >= 2 && !hasPointCardInHand(hc.value)) {
              for (const lc of loose) {
                const target = lc.value + hc.value;
                if (target >= 11 && target <= 13 && isPointCardStillOut(target)) {
                  if (ghars.length < 2 || ghars.some((g) => g.value === target && g.ownerTeam === team && !g.confirmedFull)) {
                    score += 20;
                    break;
                  }
                }
              }
            }
          }
        }
        // Avoid throwing a card that matches any existing Ghar value
        if (ghars.some((g) => g.value === hc.value)) {
          score -= 40;
        }
        // Avoid throwing a card that helps next player easily build/complete an existing Ghar
        for (const g of ghars) {
          const diff = g.value - hc.value;
          if (diff > 0 && loose.some((lc) => lc.value === diff)) {
            score -= 18;
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
      }
    }

    return bestMove;
  }

  return {
    SUITS,
    RANKS,
    teamOf,
    partnerOf,
    nextSeat,
    createDeck,
    shuffle,
    sortHand,
    isGharPakka,
    getCardPoints,
    isSpecialTen,
    sumPoints,
    findSubsetsSummingTo,
    findMaximalDisjointCapturePartitions,
    findBestDisjointCapturePartition,
    drawForFirstDealer,
    prepareRoundDeal,
    dealRemainingCards,
    getLegalMoves,
    applyMove,
    scoreRound,
    chooseAIBid,
    chooseAIMove,
  };
});
