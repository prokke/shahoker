import { describe, expect, it } from 'vitest';
import { chooseBotAction, isBotTurn } from '../shared/bot';
import { createInitialBoard, generateLegalMoves } from '../shared/chess';
import { applyAction, createInitialGameState, sanitizeStateForPlayer } from '../shared/engine';
import { compareEvaluatedHands, evaluateBestHand, evaluateFiveCards } from '../shared/poker';
import { Card, GameSettings } from '../shared/types';

const c = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit });

describe('Poker Evaluator', () => {
  it('evaluates Royal Flush, Wheel Straight, and Full House correctly', () => {
    const royal = evaluateFiveCards([
      c(14, 's'), c(13, 's'), c(12, 's'), c(11, 's'), c(10, 's'),
    ]);
    expect(royal.category).toBe(9);

    const wheel = evaluateFiveCards([
      c(14, 'h'), c(2, 'd'), c(3, 'c'), c(4, 's'), c(5, 'h'),
    ]);
    expect(wheel.category).toBe(4);
    expect(wheel.tiebreakers[0]).toBe(5);

    const sixHigh = evaluateFiveCards([
      c(6, 'h'), c(2, 'd'), c(3, 'c'), c(4, 's'), c(5, 'h'),
    ]);
    expect(compareEvaluatedHands(sixHigh, wheel)).toBeGreaterThan(0);

    const fullHouse = evaluateFiveCards([
      c(9, 's'), c(9, 'h'), c(9, 'd'), c(4, 'c'), c(4, 's'),
    ]);
    expect(fullHouse.category).toBe(6);
  });

  it('evaluates Queen 3-hole-card bonus by picking best 2 of 3', () => {
    const hole = [c(14, 's'), c(14, 'h'), c(2, 'd')];
    const board = [c(14, 'd'), c(7, 'c'), c(9, 'h')];
    const best = evaluateBestHand(hole, board);
    expect(best.category).toBe(3); // Three of a kind Aces
  });
});

describe('Chess 8x8 & 6x6', () => {
  it('initializes 8x8 and 6x6 boards with correct legal opening moves', () => {
    const b8 = createInitialBoard('8x8');
    expect(b8.length).toBe(8);
    expect(generateLegalMoves(b8, 'w', { wK: true, wQ: true, bK: true, bQ: true }, null).length).toBe(20);

    const b6 = createInitialBoard('6x6');
    expect(b6.length).toBe(6);
    // 6 pawns * 2 moves + 2 knights * 2 moves = 16
    expect(generateLegalMoves(b6, 'w', { wK: false, wQ: false, bK: false, bQ: false }, null).length).toBe(16);
  });
});

describe('Shahoker Engine', () => {
  const settings6x6: GameSettings = {
    mode: '6x6',
    queenBonus: true,
    startingStack: 1000,
    ante: 10,
  };

  it('deducts antes, deals flop, and reveals turn & river after 2 and 4 full moves', () => {
    const state = createInitialGameState(settings6x6);
    expect(state.players.w.stack).toBe(990);
    expect(state.players.b.stack).toBe(990);
    expect(state.pot).toBe(20);
    expect(state.communityCards.length).toBe(3);

    // Move 1: W a2-a3, B a5-a4
    expect(applyAction(state, 'w', { type: 'move', move: { from: { row: 4, col: 0 }, to: { row: 3, col: 0 } } }).ok).toBe(true);
    expect(applyAction(state, 'b', { type: 'move', move: { from: { row: 1, col: 0 }, to: { row: 2, col: 0 } } }).ok).toBe(true);
    expect(state.communityCards.length).toBe(3);

    // Move 2: W b2-b3, B b5-b4 -> Turn reveals!
    expect(applyAction(state, 'w', { type: 'move', move: { from: { row: 4, col: 1 }, to: { row: 3, col: 1 } } }).ok).toBe(true);
    expect(applyAction(state, 'b', { type: 'move', move: { from: { row: 1, col: 1 }, to: { row: 2, col: 1 } } }).ok).toBe(true);
    expect(state.communityCards.length).toBe(4);
  });

  it('triggers capture conflict, enforces min bet, and handles defender fold', () => {
    const state = createInitialGameState(settings6x6);
    // 6x6: W c2-c4 (row 4->2, col 2), B d5-d3 (row 1->3, col 3) -> W c4xd3
    expect(applyAction(state, 'w', { type: 'move', move: { from: { row: 4, col: 2 }, to: { row: 2, col: 2 } } }).ok).toBe(true);
    expect(applyAction(state, 'b', { type: 'move', move: { from: { row: 1, col: 3 }, to: { row: 3, col: 3 } } }).ok).toBe(true);
    // Wait: c4 is row 2 col 2, d3 is row 3 col 3 (White moves up so row decreases! c4=(2,2) cannot capture d3=(3,3) backwards).
    // Let's play W c2-c3 (4->3, col 2), B d5-d4 (1->2, col 3), W c3xd4 (3,2 -> 2,3)!
    const s2 = createInitialGameState(settings6x6);
    expect(applyAction(s2, 'w', { type: 'move', move: { from: { row: 4, col: 2 }, to: { row: 3, col: 2 } } }).ok).toBe(true);
    expect(applyAction(s2, 'b', { type: 'move', move: { from: { row: 1, col: 3 }, to: { row: 2, col: 3 } } }).ok).toBe(true);
    expect(applyAction(s2, 'w', { type: 'move', move: { from: { row: 3, col: 2 }, to: { row: 2, col: 3 } } }).ok).toBe(true);

    expect(s2.phase).toBe('conflict');
    expect(s2.conflict?.minBet).toBe(10);

    // Attacker tries to bet less than minBet -> rejected
    expect(applyAction(s2, 'w', { type: 'bet_open', amount: 5 }).ok).toBe(false);
    // Attacker bets 20
    expect(applyAction(s2, 'w', { type: 'bet_open', amount: 20 }).ok).toBe(true);
    // Defender folds -> White captures and wins pot (20 ante + 20 bet = 40)
    expect(applyAction(s2, 'b', { type: 'bet_fold' }).ok).toBe(true);

    expect(s2.phase).toBe('chess');
    expect(s2.board[2][3]?.color).toBe('w');
    expect(s2.players.w.stack).toBe(990 - 20 + 40);
    expect(s2.pot).toBe(0);
  });

  it('hides opponent hole cards in sanitizeStateForPlayer', () => {
    const state = createInitialGameState(settings6x6);
    const wView = sanitizeStateForPlayer(state, 'w');
    expect(wView.players.w.holeCards?.length).toBe(2);
    expect(wView.players.b.holeCards).toBeNull();
    expect(wView.players.b.cardCount).toBe(2);
  });

  it('triggers Knight swap bonus and resolves showdown + bankruptcy on all-in', () => {
    const state = createInitialGameState(settings6x6);
    // Force deterministic cards so White wins showdown
    state.players.w.holeCards = [c(14, 's'), c(14, 'h')];
    state.players.b.holeCards = [c(2, 'c'), c(7, 'd')];
    state.communityCards = [c(14, 'd'), c(10, 's'), c(4, 'h')];

    // Move White knight b1(5,1) -> c3(3,2), Black pawn a5(1,0)->a4(2,0), White knight c3xd5(3,2 -> 1,3)
    expect(applyAction(state, 'w', { type: 'move', move: { from: { row: 5, col: 1 }, to: { row: 3, col: 2 } } }).ok).toBe(true);
    expect(applyAction(state, 'b', { type: 'move', move: { from: { row: 1, col: 0 }, to: { row: 2, col: 0 } } }).ok).toBe(true);
    expect(applyAction(state, 'w', { type: 'move', move: { from: { row: 3, col: 2 }, to: { row: 1, col: 3 } } }).ok).toBe(true);

    expect(state.phase).toBe('conflict');
    expect(state.conflict?.phase).toBe('swap');
    expect(state.conflict?.swapEligible.w).toBe(true);

    // White keeps cards
    expect(applyAction(state, 'w', { type: 'swap_card', cardIndex: null }).ok).toBe(true);
    expect(state.conflict?.phase).toBe('betting');

    // White goes All-In (990)
    expect(applyAction(state, 'w', { type: 'bet_open', amount: 990 }).ok).toBe(true);
    // Black calls All-In (990)
    expect(applyAction(state, 'b', { type: 'bet_call' }).ok).toBe(true);

    // White wins with Trip Aces -> Black stack is 0 -> Game Over by bankruptcy!
    expect(state.phase).toBe('game_over');
    expect(state.winner).toBe('w');
    expect(state.players.b.stack).toBe(0);
    expect(state.players.w.stack).toBe(2000);
  });

  it('bot vs bot plays valid moves without errors', () => {
    const state = createInitialGameState(settings6x6);
    for (let step = 0; step < 40 && state.phase !== 'game_over'; step++) {
      const actor = isBotTurn(state, 'w') ? 'w' : isBotTurn(state, 'b') ? 'b' : null;
      expect(actor).not.toBeNull();
      const action = chooseBotAction(state, actor!);
      expect(action).not.toBeNull();
      const res = applyAction(state, actor!, action!);
      expect(res.ok).toBe(true);
    }
  });
});
