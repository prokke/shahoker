import { BoardMode, ChessMove, Color, Coord, Piece, PieceType } from './types';

export function createInitialBoard(mode: BoardMode): (Piece | null)[][] {
  if (mode === '6x6') {
    const backRank: PieceType[] = ['r', 'n', 'q', 'k', 'n', 'r'];
    const board: (Piece | null)[][] = Array.from({ length: 6 }, () =>
      Array<Piece | null>(6).fill(null)
    );
    for (let c = 0; c < 6; c++) {
      board[0][c] = { color: 'b', type: backRank[c] };
      board[1][c] = { color: 'b', type: 'p' };
      board[4][c] = { color: 'w', type: 'p' };
      board[5][c] = { color: 'w', type: backRank[c] };
    }
    return board;
  }

  const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: (Piece | null)[][] = Array.from({ length: 8 }, () =>
    Array<Piece | null>(8).fill(null)
  );
  for (let c = 0; c < 8; c++) {
    board[0][c] = { color: 'b', type: backRank[c] };
    board[1][c] = { color: 'b', type: 'p' };
    board[6][c] = { color: 'w', type: 'p' };
    board[7][c] = { color: 'w', type: backRank[c] };
  }
  return board;
}

export function cloneBoard(board: (Piece | null)[][]): (Piece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function inBounds(row: number, col: number, size: number): boolean {
  return row >= 0 && row < size && col >= 0 && col < size;
}

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function coordToAlgebraic(coord: Coord, boardSize: number): string {
  const file = String.fromCharCode('a'.charCodeAt(0) + coord.col);
  const rank = boardSize - coord.row;
  return `${file}${rank}`;
}

export function findKing(board: (Piece | null)[][], color: Color): Coord | null {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(
  board: (Piece | null)[][],
  target: Coord,
  byColor: Color
): boolean {
  const size = board.length;

  // Pawn attacks
  const pawnDir = byColor === 'w' ? -1 : 1;
  // A pawn of `byColor` at (target.row - pawnDir, target.col +- 1) attacks `target`
  const pr = target.row - pawnDir;
  for (const dc of [-1, 1]) {
    const pc = target.col + dc;
    if (inBounds(pr, pc, size)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = target.row + dr;
    const nc = target.col + dc;
    if (inBounds(nr, nc, size)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = target.row + dr;
      const kc = target.col + dc;
      if (inBounds(kr, kc, size)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal rays (Rook, Queen)
  const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of orthoDirs) {
    let r = target.row + dr;
    let c = target.col + dc;
    while (inBounds(r, c, size)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
          return true;
        }
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Diagonal rays (Bishop, Queen)
  const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diagDirs) {
    let r = target.row + dr;
    let c = target.col + dc;
    while (inBounds(r, c, size)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
          return true;
        }
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isKingInCheck(board: (Piece | null)[][], color: Color): boolean {
  const kingPos = findKing(board, color);
  if (!kingPos) return false;
  return isSquareAttacked(board, kingPos, oppositeColor(color));
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export function applyChessMoveToBoard(
  board: (Piece | null)[][],
  move: ChessMove
): (Piece | null)[][] {
  const next = cloneBoard(board);
  const piece = next[move.from.row][move.from.col];
  if (!piece) return next;

  next[move.from.row][move.from.col] = null;

  if (move.isEnPassant) {
    // Captured pawn is on from.row, to.col
    next[move.from.row][move.to.col] = null;
  }

  if (move.isCastle) {
    const row = move.from.row;
    if (move.isCastle === 'k') {
      const rook = next[row][7];
      next[row][7] = null;
      next[row][5] = rook;
    } else {
      const rook = next[row][0];
      next[row][0] = null;
      next[row][3] = rook;
    }
  }

  next[move.to.row][move.to.col] = move.promotion
    ? { color: piece.color, type: move.promotion }
    : { ...piece };

  return next;
}

export function generateLegalMoves(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassantTarget: Coord | null
): ChessMove[] {
  const size = board.length;
  const moves: ChessMove[] = [];
  const enemy = oppositeColor(turn);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn) continue;

      const from: Coord = { row: r, col: c };

      if (piece.type === 'p') {
        const dir = turn === 'w' ? -1 : 1;
        const startRow = turn === 'w' ? size - 2 : 1;
        const promoRow = turn === 'w' ? 0 : size - 1;
        const promoTypes: PieceType[] =
          size === 6 ? ['q', 'r', 'n'] : ['q', 'r', 'b', 'n'];

        // Forward 1
        const r1 = r + dir;
        if (inBounds(r1, c, size) && !board[r1][c]) {
          if (r1 === promoRow) {
            for (const promo of promoTypes) {
              moves.push({ from, to: { row: r1, col: c }, promotion: promo, isCapture: false });
            }
          } else {
            moves.push({ from, to: { row: r1, col: c }, isCapture: false });
            // Forward 2 from starting rank
            const r2 = r + dir * 2;
            if (r === startRow && inBounds(r2, c, size) && !board[r2][c]) {
              moves.push({ from, to: { row: r2, col: c }, isCapture: false });
            }
          }
        }

        // Captures (including en passant)
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(r1, nc, size)) continue;
          const target = board[r1][nc];
          if (target && target.color === enemy) {
            if (r1 === promoRow) {
              for (const promo of promoTypes) {
                moves.push({
                  from,
                  to: { row: r1, col: nc },
                  promotion: promo,
                  isCapture: true,
                });
              }
            } else {
              moves.push({ from, to: { row: r1, col: nc }, isCapture: true });
            }
          } else if (
            enPassantTarget &&
            enPassantTarget.row === r1 &&
            enPassantTarget.col === nc
          ) {
            moves.push({
              from,
              to: { row: r1, col: nc },
              isCapture: true,
              isEnPassant: true,
            });
          }
        }
      } else if (piece.type === 'n') {
        const offsets = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc, size)) continue;
          const target = board[nr][nc];
          if (!target) {
            moves.push({ from, to: { row: nr, col: nc }, isCapture: false });
          } else if (target.color === enemy) {
            moves.push({ from, to: { row: nr, col: nc }, isCapture: true });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs: [number, number][] = [];
        if (piece.type === 'b' || piece.type === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (piece.type === 'r' || piece.type === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc, size)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from, to: { row: nr, col: nc }, isCapture: false });
            } else {
              if (target.color === enemy) {
                moves.push({ from, to: { row: nr, col: nc }, isCapture: true });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc, size)) continue;
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from, to: { row: nr, col: nc }, isCapture: false });
            } else if (target.color === enemy) {
              moves.push({ from, to: { row: nr, col: nc }, isCapture: true });
            }
          }
        }

        // Castling (only on 8x8)
        if (size === 8 && !isKingInCheck(board, turn)) {
          const homeRow = turn === 'w' ? 7 : 0;
          if (r === homeRow && c === 4) {
            const canK = turn === 'w' ? castling.wK : castling.bK;
            const canQ = turn === 'w' ? castling.wQ : castling.bQ;

            if (
              canK &&
              !board[homeRow][5] &&
              !board[homeRow][6] &&
              board[homeRow][7]?.color === turn &&
              board[homeRow][7]?.type === 'r' &&
              !isSquareAttacked(board, { row: homeRow, col: 5 }, enemy) &&
              !isSquareAttacked(board, { row: homeRow, col: 6 }, enemy)
            ) {
              moves.push({
                from,
                to: { row: homeRow, col: 6 },
                isCapture: false,
                isCastle: 'k',
              });
            }

            if (
              canQ &&
              !board[homeRow][3] &&
              !board[homeRow][2] &&
              !board[homeRow][1] &&
              board[homeRow][0]?.color === turn &&
              board[homeRow][0]?.type === 'r' &&
              !isSquareAttacked(board, { row: homeRow, col: 3 }, enemy) &&
              !isSquareAttacked(board, { row: homeRow, col: 2 }, enemy)
            ) {
              moves.push({
                from,
                to: { row: homeRow, col: 2 },
                isCapture: false,
                isCastle: 'q',
              });
            }
          }
        }
      }
    }
  }

  // Filter out moves that leave own king in check
  return moves.filter((m) => {
    const nextBoard = applyChessMoveToBoard(board, m);
    return !isKingInCheck(nextBoard, turn);
  });
}

export function updateCastlingRights(
  castling: CastlingRights,
  boardSize: number,
  from: Coord,
  to: Coord,
  movingPiece: Piece,
  capturedPiece: Piece | null
): CastlingRights {
  if (boardSize !== 8) return castling;
  const next = { ...castling };

  if (movingPiece.type === 'k') {
    if (movingPiece.color === 'w') {
      next.wK = false;
      next.wQ = false;
    } else {
      next.bK = false;
      next.bQ = false;
    }
  }

  if (movingPiece.type === 'r') {
    if (movingPiece.color === 'w') {
      if (from.row === 7 && from.col === 7) next.wK = false;
      if (from.row === 7 && from.col === 0) next.wQ = false;
    } else {
      if (from.row === 0 && from.col === 7) next.bK = false;
      if (from.row === 0 && from.col === 0) next.bQ = false;
    }
  }

  if (capturedPiece?.type === 'r') {
    if (to.row === 7 && to.col === 7) next.wK = false;
    if (to.row === 7 && to.col === 0) next.wQ = false;
    if (to.row === 0 && to.col === 7) next.bK = false;
    if (to.row === 0 && to.col === 0) next.bQ = false;
  }

  return next;
}
