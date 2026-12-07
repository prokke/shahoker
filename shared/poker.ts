import { Card, EvaluatedHand, Rank, Suit } from './types';

const SUITS: Suit[] = ['s', 'h', 'd', 'c'];
const RANKS: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return shuffleDeck(deck);
}

export function shuffleDeck(cards: Card[]): Card[] {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function compareEvaluatedHands(a: EvaluatedHand, b: EvaluatedHand): number {
  if (a.category !== b.category) {
    return a.category - b.category;
  }
  const len = Math.max(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i++) {
    const va = a.tiebreakers[i] ?? 0;
    const vb = b.tiebreakers[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function evaluateFiveCards(cards: Card[]): EvaluatedHand {
  if (cards.length !== 5) {
    throw new Error(`Expected 5 cards, got ${cards.length}`);
  }

  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const ranks = sorted.map((c) => c.rank);
  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);

  // Check straight (including wheel A-2-3-4-5)
  let isStraight = false;
  let straightHigh = 0;
  const uniqueRanks = Array.from(new Set(ranks));
  if (uniqueRanks.length === 5) {
    if (uniqueRanks[0] - uniqueRanks[4] === 4) {
      isStraight = true;
      straightHigh = uniqueRanks[0];
    } else if (
      uniqueRanks[0] === 14 &&
      uniqueRanks[1] === 5 &&
      uniqueRanks[2] === 4 &&
      uniqueRanks[3] === 3 &&
      uniqueRanks[4] === 2
    ) {
      isStraight = true;
      straightHigh = 5;
    }
  }

  // Count frequencies
  const counts = new Map<number, number>();
  for (const r of ranks) {
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  // Sort groups by (count desc, rank desc)
  const groups = Array.from(counts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  if (isFlush && isStraight) {
    if (straightHigh === 14) {
      return {
        category: 9,
        categoryNameRu: 'Роял-флеш',
        tiebreakers: [14],
        bestFive: sorted,
      };
    }
    return {
      category: 8,
      categoryNameRu: 'Стрит-флеш',
      tiebreakers: [straightHigh],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 4) {
    return {
      category: 7,
      categoryNameRu: 'Каре',
      tiebreakers: [groups[0][0], groups[1][0]],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    return {
      category: 6,
      categoryNameRu: 'Фулл-хаус',
      tiebreakers: [groups[0][0], groups[1][0]],
      bestFive: sorted,
    };
  }

  if (isFlush) {
    return {
      category: 5,
      categoryNameRu: 'Флеш',
      tiebreakers: ranks,
      bestFive: sorted,
    };
  }

  if (isStraight) {
    return {
      category: 4,
      categoryNameRu: 'Стрит',
      tiebreakers: [straightHigh],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 3) {
    return {
      category: 3,
      categoryNameRu: 'Сет / Тройка',
      tiebreakers: [groups[0][0], groups[1][0], groups[2][0]],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = Math.max(groups[0][0], groups[1][0]);
    const lowPair = Math.min(groups[0][0], groups[1][0]);
    return {
      category: 2,
      categoryNameRu: 'Две пары',
      tiebreakers: [highPair, lowPair, groups[2][0]],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 2) {
    return {
      category: 1,
      categoryNameRu: 'Пара',
      tiebreakers: [groups[0][0], groups[1][0], groups[2][0], groups[3][0]],
      bestFive: sorted,
    };
  }

  return {
    category: 0,
    categoryNameRu: 'Старшая карта',
    tiebreakers: ranks,
    bestFive: sorted,
  };
}

function combinations<T>(arr: T[], k: number): T[][] {
  const result: T[][] = [];
  function helper(start: number, combo: T[]) {
    if (combo.length === k) {
      result.push([...combo]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      combo.push(arr[i]);
      helper(i + 1, combo);
      combo.pop();
    }
  }
  helper(0, []);
  return result;
}

/**
 * Evaluates best 5-card hand.
 * If holeCards has 2 cards: best 5 out of (holeCards + communityCards).
 * If holeCards has 3 cards (Queen bonus: "выбирает лучшие 2"):
 * evaluates each pair of 2 hole cards + communityCards and picks the best 5-card hand.
 */
export function evaluateBestHand(holeCards: Card[], communityCards: Card[]): EvaluatedHand {
  const holePairs = holeCards.length <= 2 ? [holeCards] : combinations(holeCards, 2);
  let best: EvaluatedHand | null = null;

  for (const pair of holePairs) {
    const pool = [...pair, ...communityCards];
    const fiveCombos = combinations(pool, 5);
    for (const five of fiveCombos) {
      const evaluated = evaluateFiveCards(five);
      if (!best || compareEvaluatedHands(evaluated, best) > 0) {
        best = evaluated;
      }
    }
  }

  if (!best) {
    throw new Error('Not enough cards to evaluate a 5-card hand');
  }
  return best;
}

export function formatCard(card: Card): string {
  const rankMap: Record<number, string> = {
    11: 'J',
    12: 'Q',
    13: 'K',
    14: 'A',
  };
  const suitMap: Record<Suit, string> = {
    s: '♠',
    h: '♥',
    d: '♦',
    c: '♣',
  };
  return `${rankMap[card.rank] ?? card.rank}${suitMap[card.suit]}`;
}
