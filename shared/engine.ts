import {
  applyChessMoveToBoard,
  coordToAlgebraic,
  createInitialBoard,
  generateLegalMoves,
  isKingInCheck,
  oppositeColor,
  updateCastlingRights,
} from './chess';
import { compareEvaluatedHands, createDeck, evaluateBestHand, formatCard } from './poker';
import {
  Card,
  ChessMove,
  ClientAction,
  ClientGameState,
  Color,
  ConflictState,
  GameSettings,
  GameState,
  PIECE_WEIGHT,
  PieceType,
  ShowdownSummary,
} from './types';

const PIECE_NAMES_RU: Record<PieceType, string> = {
  p: 'Пешка',
  n: 'Конь',
  b: 'Слон',
  r: 'Ладья',
  q: 'Ферзь',
  k: 'Король',
};

const COLOR_NAMES_RU: Record<Color, string> = {
  w: 'Белые',
  b: 'Черные',
};

export function createInitialGameState(settings: GameSettings): GameState {
  const boardSize = settings.mode === '6x6' ? 6 : 8;
  const state: GameState = {
    settings,
    boardSize,
    board: createInitialBoard(settings.mode),
    turn: 'w',
    castling: {
      wK: settings.mode === '8x8',
      wQ: settings.mode === '8x8',
      bK: settings.mode === '8x8',
      bQ: settings.mode === '8x8',
    },
    enPassantTarget: null,
    halfMovesInHand: 0,
    handNumber: 0,
    players: {
      w: { color: 'w', stack: settings.startingStack, holeCards: [], swapUsedInHand: false },
      b: { color: 'b', stack: settings.startingStack, holeCards: [], swapUsedInHand: false },
    },
    pot: 0,
    communityCards: [],
    deck: [],
    phase: 'chess',
    conflict: null,
    lastShowdown: null,
    showdownAck: { w: false, b: false },
    winner: null,
    winReason: null,
    inCheck: null,
    logs: [],
    nextLogId: 1,
    lastMove: null,
    lastEvent: null,
    nextEventId: 1,
  };

  addLog(state, `Партия началась (${settings.mode}, стек ${settings.startingStack}).`, 'info');
  startNewHand(state);
  return state;
}

function setEvent(
  state: GameState,
  title: string,
  subtitle?: string,
  tone: 'info' | 'conflict' | 'win' = 'info'
) {
  state.lastEvent = { id: state.nextEventId++, title, subtitle, tone };
}

function addLog(
  state: GameState,
  text: string,
  type: 'info' | 'move' | 'conflict' | 'win' = 'info'
) {
  state.logs.push({ id: state.nextLogId++, text, type });
  if (state.logs.length > 60) {
    state.logs.shift();
  }
}

export function startNewHand(state: GameState): void {
  // Check bankruptcy before starting hand
  if (state.players.w.stack <= 0 || state.players.b.stack <= 0) {
    checkBankruptcy(state);
    return;
  }

  state.handNumber += 1;
  state.halfMovesInHand = 0;
  state.conflict = null;
  state.showdownAck = { w: false, b: false };
  state.players.w.swapUsedInHand = false;
  state.players.b.swapUsedInHand = false;

  // Collect ante
  const anteW = Math.min(state.settings.ante, state.players.w.stack);
  const anteB = Math.min(state.settings.ante, state.players.b.stack);
  state.players.w.stack -= anteW;
  state.players.b.stack -= anteB;
  state.pot += anteW + anteB;

  // Shuffle deck & deal 2 hole cards each + 3 flop cards
  state.deck = createDeck();
  state.players.w.holeCards = [state.deck.pop()!, state.deck.pop()!];
  state.players.b.holeCards = [state.deck.pop()!, state.deck.pop()!];
  state.communityCards = [state.deck.pop()!, state.deck.pop()!, state.deck.pop()!];
  state.phase = 'chess';

  addLog(
    state,
    `Раздача #${state.handNumber}: анте ${anteW}/${anteB}, банк ${state.pot}. Флоп: ${state.communityCards.map(formatCard).join(' ')}`,
    'info'
  );
  setEvent(
    state,
    `Раздача #${state.handNumber}`,
    `Анте ${anteW}/${anteB} • Флоп: ${state.communityCards.map(formatCard).join(' ')}`,
    'info'
  );
}

function checkBankruptcy(state: GameState): boolean {
  if (state.players.w.stack <= 0 && state.players.b.stack <= 0) {
    state.phase = 'game_over';
    state.winner = 'draw';
    state.winReason = 'Оба игрока обанкротились одновременно.';
    addLog(state, state.winReason, 'win');
    return true;
  }
  if (state.players.w.stack <= 0) {
    state.phase = 'game_over';
    state.winner = 'b';
    state.winReason = 'Черные победили: стек белых обнулен (банкротство).';
    addLog(state, state.winReason, 'win');
    return true;
  }
  if (state.players.b.stack <= 0) {
    state.phase = 'game_over';
    state.winner = 'w';
    state.winReason = 'Белые победили: стек черных обнулен (банкротство).';
    addLog(state, state.winReason, 'win');
    return true;
  }
  return false;
}

function checkChessEnd(state: GameState): boolean {
  const inCheck = isKingInCheck(state.board, state.turn);
  state.inCheck = inCheck ? state.turn : null;

  const legal = generateLegalMoves(
    state.board,
    state.turn,
    state.castling,
    state.enPassantTarget
  );
  if (legal.length === 0) {
    state.phase = 'game_over';
    if (inCheck) {
      const winner = oppositeColor(state.turn);
      state.winner = winner;
      state.winReason = `Мат! ${COLOR_NAMES_RU[winner]} победили.`;
    } else {
      state.winner = 'draw';
      state.winReason = 'Пат! Ничья.';
    }
    addLog(state, state.winReason, 'win');
    return true;
  }
  return false;
}

function advanceHandProgress(state: GameState): void {
  if (state.phase === 'game_over') return;

  state.halfMovesInHand += 1;

  // After 2 full moves (4 half-moves): reveal Turn
  if (state.halfMovesInHand === 4 && state.communityCards.length === 3) {
    const turnCard = state.deck.pop()!;
    state.communityCards.push(turnCard);
    addLog(state, `Тёрн (4-я карта): ${formatCard(turnCard)}`, 'info');
    setEvent(state, 'Открыт Тёрн', `4-я карта: ${formatCard(turnCard)}`, 'info');
  }

  // After 4 full moves (8 half-moves): reveal River
  if (state.halfMovesInHand === 8 && state.communityCards.length === 4) {
    const riverCard = state.deck.pop()!;
    state.communityCards.push(riverCard);
    addLog(state, `Ривер (5-я карта): ${formatCard(riverCard)}`, 'info');
    setEvent(state, 'Открыт Ривер', `5-я карта: ${formatCard(riverCard)}`, 'info');
  }

  // After 6 full moves (12 half-moves) without showdown: end hand, rollover pot
  if (state.halfMovesInHand >= 12) {
    addLog(
      state,
      `6 полных ходов без вскрытия — раздача завершена, банк (${state.pot}) переносится.`,
      'info'
    );
    startNewHand(state);
  }
}

function sameMove(a: ChessMove, b: ChessMove): boolean {
  return (
    a.from.row === b.from.row &&
    a.from.col === b.from.col &&
    a.to.row === b.to.row &&
    a.to.col === b.to.col &&
    (a.promotion ?? undefined) === (b.promotion ?? undefined)
  );
}

export function applyAction(
  state: GameState,
  playerColor: Color,
  action: ClientAction
): { ok: boolean; error?: string } {
  if (state.phase === 'game_over') {
    return { ok: false, error: 'Партия уже завершена.' };
  }

  if (action.type === 'ack_showdown') {
    if (state.phase !== 'showdown_pause') {
      return { ok: false, error: 'Сейчас нет паузы после шоудауна.' };
    }
    state.showdownAck[playerColor] = true;
    if (state.showdownAck.w && state.showdownAck.b) {
      startNewHand(state);
    }
    return { ok: true };
  }

  if (action.type === 'move') {
    if (state.phase !== 'chess') {
      return { ok: false, error: 'Сейчас нельзя делать шахматный ход.' };
    }
    if (playerColor !== state.turn) {
      return { ok: false, error: 'Сейчас ход соперника.' };
    }

    const legalMoves = generateLegalMoves(
      state.board,
      state.turn,
      state.castling,
      state.enPassantTarget
    );
    const matched = legalMoves.find((m) => sameMove(m, action.move));
    if (!matched) {
      return { ok: false, error: 'Недопустимый шахматный ход.' };
    }

    const movingPiece = state.board[matched.from.row][matched.from.col]!;
    const fromAlg = coordToAlgebraic(matched.from, state.boardSize);
    const toAlg = coordToAlgebraic(matched.to, state.boardSize);

    if (!matched.isCapture) {
      // Standard non-capture move
      state.board = applyChessMoveToBoard(state.board, matched);
      state.castling = updateCastlingRights(
        state.castling,
        state.boardSize,
        matched.from,
        matched.to,
        movingPiece,
        null
      );

      // Update enPassantTarget
      if (movingPiece.type === 'p' && Math.abs(matched.to.row - matched.from.row) === 2) {
        state.enPassantTarget = {
          row: (matched.from.row + matched.to.row) / 2,
          col: matched.from.col,
        };
      } else {
        state.enPassantTarget = null;
      }

      addLog(
        state,
        `${COLOR_NAMES_RU[playerColor]}: ${PIECE_NAMES_RU[movingPiece.type]} ${fromAlg} → ${toAlg}`,
        'move'
      );
      state.lastMove = {
        from: matched.from,
        to: matched.to,
        color: playerColor,
        kind: 'move',
      };

      state.turn = oppositeColor(playerColor);
      if (!checkChessEnd(state)) {
        advanceHandProgress(state);
      }
      return { ok: true };
    }

    // Capture move -> Initiate Poker Conflict!
    const defenderColor = oppositeColor(playerColor);
    const defenderPiece = matched.isEnPassant
      ? state.board[matched.from.row][matched.to.col]!
      : state.board[matched.to.row][matched.to.col]!;

    const minBet = PIECE_WEIGHT[defenderPiece.type];
    const attackerSwapEligible =
      (movingPiece.type === 'n' || movingPiece.type === 'b') &&
      !state.players[playerColor].swapUsedInHand;
    const defenderSwapEligible =
      (defenderPiece.type === 'n' || defenderPiece.type === 'b') &&
      !state.players[defenderColor].swapUsedInHand;

    const extraHoleCard: Record<Color, Card | null> = { w: null, b: null };
    if (state.settings.queenBonus) {
      if (movingPiece.type === 'q' && state.deck.length > 0) {
        extraHoleCard[playerColor] = state.deck.pop()!;
      }
      if (defenderPiece.type === 'q' && state.deck.length > 0) {
        extraHoleCard[defenderColor] = state.deck.pop()!;
      }
    }

    const hasAnySwap = attackerSwapEligible || defenderSwapEligible;

    state.conflict = {
      attackerColor: playerColor,
      defenderColor,
      move: matched,
      attackerPiece: movingPiece,
      defenderPiece,
      minBet,
      phase: hasAnySwap ? 'swap' : 'betting',
      swapEligible: {
        w: playerColor === 'w' ? attackerSwapEligible : defenderSwapEligible,
        b: playerColor === 'b' ? attackerSwapEligible : defenderSwapEligible,
      },
      swapDecided: {
        w: playerColor === 'w' ? !attackerSwapEligible : !defenderSwapEligible,
        b: playerColor === 'b' ? !attackerSwapEligible : !defenderSwapEligible,
      },
      extraHoleCard,
      currentTurn: playerColor,
      bets: { w: 0, b: 0 },
      lastRaiseIncrement: minBet,
      attackerHasOpened: false,
    };
    state.phase = 'conflict';

    addLog(
      state,
      `Конфликт! ${COLOR_NAMES_RU[playerColor]} (${PIECE_NAMES_RU[movingPiece.type]} ${fromAlg}) атакуют ${PIECE_NAMES_RU[defenderPiece.type]} (${toAlg}). Мин. ставка: ${minBet}.`,
      'conflict'
    );
    return { ok: true };
  }

  // Conflict actions
  if (state.phase !== 'conflict' || !state.conflict) {
    return { ok: false, error: 'Сейчас нет активного конфликта.' };
  }
  const conflict = state.conflict;

  if (action.type === 'swap_card') {
    if (conflict.phase !== 'swap') {
      return { ok: false, error: 'Этап замены карты уже завершен.' };
    }
    if (!conflict.swapEligible[playerColor] || conflict.swapDecided[playerColor]) {
      return { ok: false, error: 'Вы не можете заменить карту сейчас.' };
    }

    if (action.cardIndex !== null) {
      if (action.cardIndex !== 0 && action.cardIndex !== 1) {
        return { ok: false, error: 'Неверный индекс карты.' };
      }
      if (state.deck.length > 0) {
        state.players[playerColor].holeCards[action.cardIndex] = state.deck.pop()!;
        state.players[playerColor].swapUsedInHand = true;
        addLog(state, `${COLOR_NAMES_RU[playerColor]} заменили 1 карту (бонус коня/слона).`, 'conflict');
      }
    } else {
      addLog(state, `${COLOR_NAMES_RU[playerColor]} оставили свои карты.`, 'conflict');
    }

    conflict.swapDecided[playerColor] = true;
    if (conflict.swapDecided.w && conflict.swapDecided.b) {
      conflict.phase = 'betting';
      conflict.currentTurn = conflict.attackerColor;
    }
    return { ok: true };
  }

  if (conflict.phase !== 'betting') {
    return { ok: false, error: 'Сначала завершите этап замены карты.' };
  }
  if (conflict.currentTurn !== playerColor) {
    return { ok: false, error: 'Сейчас очередь ставки соперника.' };
  }

  const otherColor = oppositeColor(playerColor);
  const player = state.players[playerColor];
  const other = state.players[otherColor];

  if (action.type === 'bet_open') {
    if (conflict.attackerHasOpened || playerColor !== conflict.attackerColor) {
      return { ok: false, error: 'Открывающая ставка уже сделана.' };
    }
    const minAllowed = Math.min(conflict.minBet, player.stack);
    const maxAllowed = player.stack;
    if (!Number.isFinite(action.amount) || action.amount < minAllowed || action.amount > maxAllowed) {
      return {
        ok: false,
        error: `Ставка должна быть от ${minAllowed} до ${maxAllowed}.`,
      };
    }
    const bet = Math.floor(action.amount);
    player.stack -= bet;
    state.pot += bet;
    conflict.bets[playerColor] = bet;
    conflict.attackerHasOpened = true;
    conflict.lastRaiseIncrement = Math.max(conflict.minBet, bet);
    conflict.currentTurn = conflict.defenderColor;

    addLog(
      state,
      `${COLOR_NAMES_RU[playerColor]} ставят ${bet}${player.stack === 0 ? ' (Олл-ин!)' : ''}.`,
      'conflict'
    );
    return { ok: true };
  }

  if (!conflict.attackerHasOpened) {
    return { ok: false, error: 'Атакующий должен сначала сделать обязательную ставку.' };
  }

  if (action.type === 'bet_fold') {
    const potWon = state.pot;
    if (playerColor === conflict.defenderColor) {
      // Defender folds -> Attacker takes square and pot, hand continues!
      state.board = applyChessMoveToBoard(state.board, conflict.move);
      state.castling = updateCastlingRights(
        state.castling,
        state.boardSize,
        conflict.move.from,
        conflict.move.to,
        conflict.attackerPiece,
        conflict.defenderPiece
      );
      state.enPassantTarget = null;
      state.players[conflict.attackerColor].stack += potWon;
      state.pot = 0;

      addLog(
        state,
        `${COLOR_NAMES_RU[playerColor]} сбросили карты (Фолд). ${COLOR_NAMES_RU[conflict.attackerColor]} забирают фигуру и банк ${potWon}.`,
        'conflict'
      );
      state.lastMove = {
        from: conflict.move.from,
        to: conflict.move.to,
        color: conflict.attackerColor,
        kind: 'capture',
      };
      setEvent(
        state,
        'Фолд защитника',
        `${COLOR_NAMES_RU[conflict.attackerColor]} забирают фигуру и банк ${potWon}`,
        'conflict'
      );

      state.conflict = null;
      state.phase = 'chess';
      state.turn = oppositeColor(conflict.attackerColor);
      if (!checkChessEnd(state)) {
        advanceHandProgress(state);
      }
      return { ok: true };
    } else {
      // Attacker folds to defender's raise -> Attacker retreats, defender wins pot
      state.players[conflict.defenderColor].stack += potWon;
      state.pot = 0;

      addLog(
        state,
        `${COLOR_NAMES_RU[playerColor]} отступили (Фолд). ${COLOR_NAMES_RU[conflict.defenderColor]} сохраняют фигуру и забирают банк ${potWon}.`,
        'conflict'
      );
      setEvent(
        state,
        'Атакующий отступил',
        `${COLOR_NAMES_RU[conflict.defenderColor]} сохраняют фигуру и забирают ${potWon}`,
        'conflict'
      );

      state.conflict = null;
      state.phase = 'chess';
      state.turn = oppositeColor(conflict.attackerColor);
      if (!checkChessEnd(state)) {
        advanceHandProgress(state);
      }
      return { ok: true };
    }
  }

  if (action.type === 'bet_call') {
    const toCall = conflict.bets[otherColor] - conflict.bets[playerColor];
    const actualCall = Math.min(Math.max(0, toCall), player.stack);
    player.stack -= actualCall;
    state.pot += actualCall;
    conflict.bets[playerColor] += actualCall;

    addLog(
      state,
      `${COLOR_NAMES_RU[playerColor]} уравнивают (${actualCall})${player.stack === 0 ? ' — Олл-ин!' : ''}. Шоудаун!`,
      'conflict'
    );
    resolveShowdown(state);
    return { ok: true };
  }

  if (action.type === 'bet_raise') {
    if (other.stack <= 0) {
      return { ok: false, error: 'Соперник уже в олл-ине, можно только колл или фолд.' };
    }
    const raiseTo = Math.floor(action.amount);
    const maxRaiseTo = conflict.bets[playerColor] + player.stack;
    const minRaiseTo = Math.min(
      conflict.bets[otherColor] + conflict.lastRaiseIncrement,
      maxRaiseTo
    );

    if (!Number.isFinite(raiseTo) || raiseTo <= conflict.bets[otherColor]) {
      return { ok: false, error: 'Рейз должен быть больше текущей ставки соперника.' };
    }
    if (raiseTo < minRaiseTo && raiseTo < maxRaiseTo) {
      return { ok: false, error: `Минимальный рейз до ${minRaiseTo}.` };
    }
    if (raiseTo > maxRaiseTo) {
      return { ok: false, error: `Недостаточно фишек (макс. ${maxRaiseTo}).` };
    }

    const added = raiseTo - conflict.bets[playerColor];
    player.stack -= added;
    state.pot += added;
    conflict.lastRaiseIncrement = Math.max(
      conflict.lastRaiseIncrement,
      raiseTo - conflict.bets[otherColor]
    );
    conflict.bets[playerColor] = raiseTo;
    conflict.currentTurn = otherColor;

    addLog(
      state,
      `${COLOR_NAMES_RU[playerColor]} повышают до ${raiseTo}${player.stack === 0 ? ' (Олл-ин!)' : ''}.`,
      'conflict'
    );
    return { ok: true };
  }

  return { ok: false, error: 'Неизвестное действие.' };
}

function resolveShowdown(state: GameState): void {
  const conflict = state.conflict!;
  const att = conflict.attackerColor;
  const def = conflict.defenderColor;

  const attCards = [
    ...state.players[att].holeCards,
    ...(conflict.extraHoleCard[att] ? [conflict.extraHoleCard[att]!] : []),
  ];
  const defCards = [
    ...state.players[def].holeCards,
    ...(conflict.extraHoleCard[def] ? [conflict.extraHoleCard[def]!] : []),
  ];

  const attHand = evaluateBestHand(attCards, state.communityCards);
  const defHand = evaluateBestHand(defCards, state.communityCards);
  const cmp = compareEvaluatedHands(attHand, defHand);

  let outcome: ShowdownSummary['outcome'];
  let reason: string;

  if (cmp > 0) {
    outcome = 'attacker_win';
    reason = `${COLOR_NAMES_RU[att]} победили с комбинацией «${attHand.categoryNameRu}» против «${defHand.categoryNameRu}».`;
  } else if (cmp < 0) {
    outcome = 'defender_win';
    reason = `${COLOR_NAMES_RU[def]} (Контратака!) победили с комбинацией «${defHand.categoryNameRu}» против «${attHand.categoryNameRu}».`;
  } else {
    const wAtt = PIECE_WEIGHT[conflict.attackerPiece.type];
    const wDef = PIECE_WEIGHT[conflict.defenderPiece.type];
    if (wAtt > wDef) {
      outcome = 'attacker_win';
      reason = `Ничья по комбинации («${attHand.categoryNameRu}»). Побеждает более дорогая фигура атакующего (${PIECE_NAMES_RU[conflict.attackerPiece.type]}).`;
    } else if (wDef > wAtt) {
      outcome = 'defender_win';
      reason = `Ничья по комбинации («${defHand.categoryNameRu}»). Побеждает более дорогая фигура защищающегося (${PIECE_NAMES_RU[conflict.defenderPiece.type]}).`;
    } else {
      outcome = 'tie_split';
      reason = `Полная ничья («${attHand.categoryNameRu}» и равные фигуры). Атакующая фигура возвращается, банк делится.`;
    }
  }

  const potWon = state.pot;
  state.pot = 0;

  if (outcome === 'attacker_win') {
    state.board = applyChessMoveToBoard(state.board, conflict.move);
    state.castling = updateCastlingRights(
      state.castling,
      state.boardSize,
      conflict.move.from,
      conflict.move.to,
      conflict.attackerPiece,
      conflict.defenderPiece
    );
    state.enPassantTarget = null;
    state.players[att].stack += potWon;
    state.turn = def;
    state.lastMove = { from: conflict.move.from, to: conflict.move.to, color: att, kind: 'capture' };
  } else if (outcome === 'defender_win') {
    // Counterattack: remove attacking piece, defender stays!
    state.board[conflict.move.from.row][conflict.move.from.col] = null;
    state.enPassantTarget = null;
    state.players[def].stack += potWon;
    state.lastMove = { from: conflict.move.from, to: conflict.move.to, color: def, kind: 'counterattack' };
    // Safeguard: if removing attacker's pinned piece leaves attacker in check, attacker must resolve check
    if (isKingInCheck(state.board, att)) {
      state.turn = att;
    } else {
      state.turn = def;
    }
  } else {
    // Tie split
    const half = Math.floor(potWon / 2);
    const rem = potWon % 2;
    state.players[att].stack += half + rem;
    state.players[def].stack += half;
    state.turn = def;
    state.lastMove = { from: conflict.move.from, to: conflict.move.to, color: att, kind: 'tie' };
  }

  state.lastShowdown = {
    attackerColor: att,
    defenderColor: def,
    attackerPiece: conflict.attackerPiece,
    defenderPiece: conflict.defenderPiece,
    move: conflict.move,
    potWon,
    outcome,
    reason,
    attackerCards: attCards,
    defenderCards: defCards,
    communityCards: [...state.communityCards],
    attackerHand: attHand,
    defenderHand: defHand,
  };

  addLog(state, `Шоудаун: ${reason} Банк: ${potWon}.`, 'conflict');

  state.conflict = null;

  // Check bankruptcy first, then checkmate/stalemate
  if (checkBankruptcy(state)) return;
  if (checkChessEnd(state)) return;

  state.phase = 'showdown_pause';
  state.showdownAck = { w: false, b: false };
}

export function sanitizeStateForPlayer(
  state: GameState,
  viewerColor: Color | 'spectator'
): ClientGameState {
  const showAll = state.phase === 'game_over';

  const makePlayerView = (c: Color) => {
    const p = state.players[c];
    const visible = showAll || viewerColor === c;
    return {
      color: p.color,
      stack: p.stack,
      swapUsedInHand: p.swapUsedInHand,
      holeCards: visible ? p.holeCards : null,
      cardCount: p.holeCards.length,
    };
  };

  const conflictView: ClientGameState['conflict'] = state.conflict
    ? {
        ...state.conflict,
        extraHoleCard: {
          w:
            showAll || viewerColor === 'w'
              ? state.conflict.extraHoleCard.w
              : null,
          b:
            showAll || viewerColor === 'b'
              ? state.conflict.extraHoleCard.b
              : null,
        },
      }
    : null;

  const legalMoves =
    state.phase === 'chess' && viewerColor === state.turn
      ? generateLegalMoves(state.board, state.turn, state.castling, state.enPassantTarget)
      : [];

  return {
    settings: state.settings,
    boardSize: state.boardSize,
    board: state.board,
    turn: state.turn,
    castling: state.castling,
    enPassantTarget: state.enPassantTarget,
    halfMovesInHand: state.halfMovesInHand,
    handNumber: state.handNumber,
    players: {
      w: makePlayerView('w'),
      b: makePlayerView('b'),
    },
    pot: state.pot,
    communityCards: state.communityCards,
    phase: state.phase,
    conflict: conflictView,
    lastShowdown: state.lastShowdown,
    showdownAck: state.showdownAck,
    winner: state.winner,
    winReason: state.winReason,
    inCheck: state.inCheck,
    logs: state.logs,
    nextLogId: state.nextLogId,
    lastMove: state.lastMove,
    lastEvent: state.lastEvent,
    nextEventId: state.nextEventId,
    myColor: viewerColor,
    legalMoves,
  };
}
