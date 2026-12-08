export type BoardMode = '8x8' | '6x6';
export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Piece {
  color: Color;
  type: PieceType;
}

export interface Coord {
  row: number;
  col: number;
}

export interface ChessMove {
  from: Coord;
  to: Coord;
  promotion?: PieceType;
  isCapture?: boolean;
  isEnPassant?: boolean;
  isCastle?: 'k' | 'q';
}

export type Suit = 's' | 'h' | 'd' | 'c';
// 2..10, 11=J, 12=Q, 13=K, 14=A
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  suit: Suit;
  rank: Rank;
}

export interface EvaluatedHand {
  category: number; // 0..9
  categoryNameRu: string;
  tiebreakers: number[]; // descending values for exact comparison
  bestFive: Card[];
}

export interface GameSettings {
  mode: BoardMode;
  queenBonus: boolean; // 3rd hole card for Queen in conflict
  startingStack: number; // default 1000
  ante: number; // default 10
}

export const PIECE_WEIGHT: Record<PieceType, number> = {
  p: 10,
  n: 30,
  b: 30,
  r: 50,
  q: 90,
  k: 100, // King cannot be attacked, used only for tie-breaker if King attacks
};

export interface ConflictState {
  attackerColor: Color;
  defenderColor: Color;
  move: ChessMove;
  attackerPiece: Piece;
  defenderPiece: Piece;
  minBet: number;

  // Bonus phase: Knight/Bishop card swap before betting
  phase: 'swap' | 'betting';
  swapEligible: Record<Color, boolean>;
  swapDecided: Record<Color, boolean>;

  // Queen bonus: 3rd hole card for the conflict
  extraHoleCard: Record<Color, Card | null>;

  // Betting state
  currentTurn: Color; // whose turn to bet/act
  bets: Record<Color, number>; // chips put in during this conflict
  lastRaiseIncrement: number;
  attackerHasOpened: boolean;
}

export interface ShowdownSummary {
  attackerColor: Color;
  defenderColor: Color;
  attackerPiece: Piece;
  defenderPiece: Piece;
  move: ChessMove;
  potWon: number;
  outcome: 'attacker_fold' | 'defender_fold' | 'attacker_win' | 'defender_win' | 'tie_split';
  reason: string;
  attackerCards: Card[];
  defenderCards: Card[];
  communityCards: Card[];
  attackerHand?: EvaluatedHand;
  defenderHand?: EvaluatedHand;
}

export type GamePhase =
  | 'chess'            // Normal chess turn
  | 'conflict'         // Capture conflict (swap or betting)
  | 'showdown_pause'   // Showdown finished, displaying cards before next hand
  | 'game_over';       // Checkmate, stalemate, draw, or bankruptcy

export interface GameLogEntry {
  id: number;
  text: string;
  type: 'info' | 'move' | 'conflict' | 'win';
}

export interface PlayerState {
  color: Color;
  stack: number;
  holeCards: Card[];
  swapUsedInHand: boolean;
}

export interface LastMoveInfo {
  from: Coord;
  to: Coord;
  color: Color;
  kind: 'move' | 'capture' | 'counterattack' | 'tie';
}

export interface GameEventBanner {
  id: number;
  title: string;
  subtitle?: string;
  tone: 'info' | 'conflict' | 'win';
}

export interface GameState {
  settings: GameSettings;
  boardSize: number; // 8 or 6
  board: (Piece | null)[][];
  turn: Color;
  castling: {
    wK: boolean;
    wQ: boolean;
    bK: boolean;
    bQ: boolean;
  };
  enPassantTarget: Coord | null;
  halfMovesInHand: number; // 0..12 (6 full moves = 12 half moves)
  handNumber: number;

  players: Record<Color, PlayerState>;
  pot: number;
  communityCards: Card[]; // 3 on flop, 4 on turn, 5 on river
  deck: Card[];

  phase: GamePhase;
  conflict: ConflictState | null;
  lastShowdown: ShowdownSummary | null;
  showdownAck: Record<Color, boolean>;

  winner: Color | 'draw' | null;
  winReason: string | null;
  inCheck: Color | null;

  logs: GameLogEntry[];
  nextLogId: number;
  lastMove: LastMoveInfo | null;
  lastEvent: GameEventBanner | null;
  nextEventId: number;
}

// Sanitized state sent to a specific player (hides opponent hole cards & deck)
export interface ClientGameState extends Omit<GameState, 'deck' | 'players' | 'conflict'> {
  myColor: Color | 'spectator';
  players: {
    w: Omit<PlayerState, 'holeCards'> & { holeCards: Card[] | null; cardCount: number };
    b: Omit<PlayerState, 'holeCards'> & { holeCards: Card[] | null; cardCount: number };
  };
  conflict: (Omit<ConflictState, 'extraHoleCard'> & {
    extraHoleCard: Record<Color, Card | null>;
  }) | null;
  legalMoves: ChessMove[];
}

export type ClientAction =
  | { type: 'move'; move: ChessMove }
  | { type: 'swap_card'; cardIndex: number | null } // null = keep cards
  | { type: 'bet_open'; amount: number }
  | { type: 'bet_fold' }
  | { type: 'bet_call' }
  | { type: 'bet_raise'; amount: number } // total bet for this conflict or raise-to amount
  | { type: 'ack_showdown' };
