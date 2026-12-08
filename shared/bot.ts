import {
  applyChessMoveToBoard,
  generateLegalMoves,
  isKingInCheck,
  isSquareAttacked,
  oppositeColor,
} from './chess';
import { evaluateBestHand } from './poker';
import { ChessMove, ClientAction, Color, GameState, PIECE_WEIGHT, PieceType } from './types';

const CHESS_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

/**
 * Returns a normalized 0..1 poker strength estimate for the bot's hand.
 */
function estimateHandStrength(state: GameState, botColor: Color): number {
  const hole = [...state.players[botColor].holeCards];
  if (state.conflict?.extraHoleCard[botColor]) {
    hole.push(state.conflict.extraHoleCard[botColor]!);
  }
  if (hole.length < 2 || state.communityCards.length < 3) return 0.35;

  const evaluated = evaluateBestHand(hole, state.communityCards);
  // Category: 0 High Card, 1 Pair, 2 Two Pair, 3 Trips, 4 Straight, 5 Flush, 6+ Monster
  switch (evaluated.category) {
    case 0: {
      const high = evaluated.tiebreakers[0] ?? 7;
      return 0.15 + Math.max(0, high - 7) * 0.025; // 0.15 .. 0.325
    }
    case 1: {
      const pairRank = evaluated.tiebreakers[0] ?? 7;
      return 0.45 + (pairRank / 14) * 0.2; // 0.48 .. 0.65
    }
    case 2:
      return 0.76;
    case 3:
      return 0.86;
    case 4:
    case 5:
      return 0.92;
    default:
      return 0.98;
  }
}

export function isBotTurn(state: GameState, botColor: Color): boolean {
  if (state.phase === 'game_over') return false;
  if (state.phase === 'showdown_pause') {
    return !state.showdownAck[botColor];
  }
  if (state.phase === 'chess') {
    return state.turn === botColor;
  }
  if (state.phase === 'conflict' && state.conflict) {
    if (state.conflict.phase === 'swap') {
      return state.conflict.swapEligible[botColor] && !state.conflict.swapDecided[botColor];
    }
    return state.conflict.currentTurn === botColor;
  }
  return false;
}

export function chooseBotAction(state: GameState, botColor: Color): ClientAction | null {
  if (state.phase === 'showdown_pause' && !state.showdownAck[botColor]) {
    return { type: 'ack_showdown' };
  }

  if (state.phase === 'chess' && state.turn === botColor) {
    const move = chooseBotChessMove(state, botColor);
    return move ? { type: 'move', move } : null;
  }

  if (state.phase === 'conflict' && state.conflict) {
    const c = state.conflict;

    // 1. Swap phase (Knight / Bishop bonus)
    if (c.phase === 'swap' && c.swapEligible[botColor] && !c.swapDecided[botColor]) {
      const strength = estimateHandStrength(state, botColor);
      if (strength >= 0.48) {
        return { type: 'swap_card', cardIndex: null };
      }
      const cards = state.players[botColor].holeCards;
      const lowerIdx = cards[0].rank <= cards[1].rank ? 0 : 1;
      return { type: 'swap_card', cardIndex: lowerIdx };
    }

    // 2. Betting phase
    if (c.phase === 'betting' && c.currentTurn === botColor) {
      return chooseBotBetAction(state, botColor);
    }
  }

  return null;
}

function chooseBotChessMove(state: GameState, botColor: Color): ChessMove | null {
  const legal = generateLegalMoves(
    state.board,
    botColor,
    state.castling,
    state.enPassantTarget
  );
  if (legal.length === 0) return null;

  const enemy = oppositeColor(botColor);
  const strength = estimateHandStrength(state, botColor);
  const size = state.boardSize;
  const center = (size - 1) / 2;

  let bestScore = -Infinity;
  let bestMoves: ChessMove[] = [];

  for (const m of legal) {
    let score = (Math.random() - 0.5) * 12; // slight variety

    const movingPiece = state.board[m.from.row][m.from.col]!;
    const nextBoard = applyChessMoveToBoard(state.board, m);

    // Check / Checkmate check
    const givesCheck = isKingInCheck(nextBoard, enemy);
    if (givesCheck) {
      const enemyLegal = generateLegalMoves(nextBoard, enemy, state.castling, null);
      if (enemyLegal.length === 0 && !m.isCapture) {
        return m; // Instant guaranteed checkmate!
      }
      score += 45;
    }

    // Center control bonus
    const distFromCenter = Math.abs(m.to.row - center) + Math.abs(m.to.col - center);
    score += (size - distFromCenter) * 6;

    // Promotion bonus
    if (m.promotion === 'q') score += 450;

    if (m.isCapture) {
      const targetPiece = m.isEnPassant
        ? state.board[m.from.row][m.to.col]!
        : state.board[m.to.row][m.to.col]!;

      const targetVal = CHESS_VALUES[targetPiece.type];
      const minBet = PIECE_WEIGHT[targetPiece.type];
      const canAfford = state.players[botColor].stack >= minBet;

      if (!canAfford && strength < 0.5) {
        score -= 300;
      } else {
        // Factor poker hand strength into capture eagerness
        const pokerEdge = strength - 0.42; // positive if Pair+
        score += targetVal * (0.35 + pokerEdge);
        if (strength < 0.32 && Math.random() > 0.15) {
          score -= 120; // Usually avoid initiating capture with trash cards
        }
      }
    } else {
      // Quiet move safety: avoid moving valuable piece onto attacked square
      const attacked = isSquareAttacked(nextBoard, m.to, enemy);
      if (attacked) {
        score -= CHESS_VALUES[movingPiece.type] * 0.35;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [m];
    } else if (Math.abs(score - bestScore) < 1e-6) {
      bestMoves.push(m);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function chooseBotBetAction(state: GameState, botColor: Color): ClientAction {
  const c = state.conflict!;
  const bot = state.players[botColor];
  const otherColor = oppositeColor(botColor);
  const other = state.players[otherColor];
  const strength = estimateHandStrength(state, botColor);

  const myBet = c.bets[botColor];
  const otherBet = c.bets[otherColor];
  const toCall = Math.max(0, otherBet - myBet);

  // Opening bet (bot is attacker)
  if (!c.attackerHasOpened) {
    const minOpen = Math.min(c.minBet, bot.stack);
    if (bot.stack <= minOpen) {
      return { type: 'bet_open', amount: minOpen };
    }

    // Strong hand or occasional bluff -> bet more
    if (strength >= 0.72) {
      const desired = Math.min(bot.stack, Math.max(minOpen, Math.round((state.pot * 0.75) / 5) * 5));
      return { type: 'bet_open', amount: desired };
    }
    if (strength < 0.3 && Math.random() < 0.15) {
      const bluff = Math.min(bot.stack, Math.max(minOpen, minOpen + 40));
      return { type: 'bet_open', amount: bluff };
    }
    return { type: 'bet_open', amount: minOpen };
  }

  // Responding to a bet / raise
  if (toCall === 0) {
    return { type: 'bet_call' };
  }

  const stackRatio = toCall / Math.max(1, bot.stack);
  const defendingValuable =
    c.defenderColor === botColor && PIECE_WEIGHT[c.defenderPiece.type] >= 50;

  // Monster / Strong hand
  if (strength >= 0.74) {
    if (other.stack > 0 && bot.stack > toCall + c.lastRaiseIncrement && Math.random() < 0.4) {
      const maxRaiseTo = myBet + bot.stack;
      const minRaiseTo = Math.min(otherBet + c.lastRaiseIncrement, maxRaiseTo);
      const raiseTo = Math.min(
        maxRaiseTo,
        Math.max(minRaiseTo, otherBet + Math.round((state.pot * 0.5) / 5) * 5)
      );
      return { type: 'bet_raise', amount: raiseTo };
    }
    return { type: 'bet_call' };
  }

  // Medium hand (One Pair)
  if (strength >= 0.45) {
    if (stackRatio <= 0.55 || defendingValuable || toCall <= 40) {
      return { type: 'bet_call' };
    }
    return { type: 'bet_fold' };
  }

  // Weak hand: small call or occasional bluff-raise, otherwise fold
  if (toCall <= 20 && state.pot >= 40) {
    return { type: 'bet_call' };
  }
  if (defendingValuable && toCall <= 50 && Math.random() < 0.35) {
    return { type: 'bet_call' };
  }
  return { type: 'bet_fold' };
}
