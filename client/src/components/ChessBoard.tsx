import React, { useEffect, useMemo, useState } from 'react';
import { ChessMove, Color, Coord, LastMoveInfo, PIECE_WEIGHT, Piece, PieceType } from '@shared/types';

interface ChessBoardProps {
  board: (Piece | null)[][];
  boardSize: number;
  perspective: Color;
  legalMoves: ChessMove[];
  canInteract: boolean;
  inCheck: Color | null;
  lastMove?: LastMoveInfo | null;
  conflictMove?: ChessMove | null;
  onMove: (move: ChessMove) => void;
}

const PIECE_SYMBOLS: Record<Color, Record<PieceType, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const PieceGraphic: React.FC<{ piece: Piece; animate?: boolean }> = ({
  piece,
  animate = false,
}) => {
  const isWhite = piece.color === 'w';
  return (
    <span
      className={`select-none leading-none text-[clamp(1.6rem,6.5vw,2.9rem)] sm:text-[clamp(2rem,4vw,3rem)] transition-transform ${
        animate ? 'animate-piece-pop' : ''
      } ${
        isWhite
          ? 'text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)]'
          : 'text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)]'
      }`}
      style={{
        WebkitTextStroke: isWhite ? '1px #1e293b' : '0.5px #0f172a',
      }}
    >
      {PIECE_SYMBOLS[piece.color][piece.type]}
    </span>
  );
};

export const ChessBoard: React.FC<ChessBoardProps> = ({
  board,
  boardSize,
  perspective,
  legalMoves,
  canInteract,
  inCheck,
  lastMove,
  conflictMove,
  onMove,
}) => {
  const [selected, setSelected] = useState<Coord | null>(null);
  const [pendingPromoMoves, setPendingPromoMoves] = useState<ChessMove[] | null>(null);

  useEffect(() => {
    setSelected(null);
    setPendingPromoMoves(null);
  }, [board, canInteract]);

  const rows = useMemo(() => {
    const arr = Array.from({ length: boardSize }, (_, i) => i);
    return perspective === 'w' ? arr : [...arr].reverse();
  }, [boardSize, perspective]);

  const cols = useMemo(() => {
    const arr = Array.from({ length: boardSize }, (_, i) => i);
    return perspective === 'w' ? arr : [...arr].reverse();
  }, [boardSize, perspective]);

  const legalForSelected = useMemo(() => {
    if (!selected) return [];
    return legalMoves.filter(
      (m) => m.from.row === selected.row && m.from.col === selected.col
    );
  }, [legalMoves, selected]);

  const handleSquareClick = (row: number, col: number) => {
    if (!canInteract) return;

    if (selected) {
      const matching = legalForSelected.filter(
        (m) => m.to.row === row && m.to.col === col
      );
      if (matching.length > 0) {
        if (matching.length > 1 && matching[0].promotion) {
          setPendingPromoMoves(matching);
        } else {
          setSelected(null);
          onMove(matching[0]);
        }
        return;
      }
    }

    const piece = board[row][col];
    if (piece && piece.color === perspective) {
      const hasMoves = legalMoves.some(
        (m) => m.from.row === row && m.from.col === col
      );
      if (hasMoves) {
        setSelected({ row, col });
        return;
      }
    }

    setSelected(null);
  };

  return (
    <div className="relative w-full max-w-[520px] aspect-square mx-auto select-none">
      <div
        className="grid w-full h-full rounded-xl overflow-hidden border-2 border-slate-700 shadow-2xl"
        style={{
          gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
        }}
      >
        {rows.map((r) =>
          cols.map((c) => {
            const isLight = (r + c) % 2 === 0;
            const piece = board[r][c];
            const isSelected = selected?.row === r && selected?.col === c;
            const targetMoves = legalForSelected.filter(
              (m) => m.to.row === r && m.to.col === c
            );
            const isTarget = targetMoves.length > 0;
            const isCapture = targetMoves.some((m) => m.isCapture);
            const isKingChecked =
              inCheck && piece?.type === 'k' && piece.color === inCheck;
            const isLastFrom =
              lastMove && lastMove.from.row === r && lastMove.from.col === c;
            const isLastTo =
              lastMove && lastMove.to.row === r && lastMove.to.col === c;
            const isConflictFrom =
              conflictMove && conflictMove.from.row === r && conflictMove.from.col === c;
            const isConflictTo =
              conflictMove && conflictMove.to.row === r && conflictMove.to.col === c;

            const showRank = c === (perspective === 'w' ? 0 : boardSize - 1);
            const showFile = r === (perspective === 'w' ? boardSize - 1 : 0);

            const squareBg = isKingChecked
              ? 'bg-rose-600/90'
              : isConflictFrom || isConflictTo
              ? 'bg-amber-500/75 animate-pulse'
              : isSelected
              ? 'bg-amber-400/85'
              : isLastFrom || isLastTo
              ? lastMove?.kind === 'counterattack'
                ? 'bg-rose-400/65'
                : isLight
                ? 'bg-[#e7d47c]'
                : 'bg-[#8ea14e]'
              : isLight
              ? 'bg-[#e8dcc4]'
              : 'bg-[#5c7a67]';

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleSquareClick(r, c)}
                className={`relative flex items-center justify-center transition-colors focus:outline-none ${squareBg}`}
              >
                {showRank && (
                  <span
                    className={`absolute top-0.5 left-1 text-[9px] sm:text-[10px] font-bold pointer-events-none ${
                      isLight ? 'text-[#5c7a67]' : 'text-[#e8dcc4]'
                    }`}
                  >
                    {boardSize - r}
                  </span>
                )}
                {showFile && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[9px] sm:text-[10px] font-bold pointer-events-none ${
                      isLight ? 'text-[#5c7a67]' : 'text-[#e8dcc4]'
                    }`}
                  >
                    {String.fromCharCode(97 + c)}
                  </span>
                )}

                {piece && (
                  <PieceGraphic
                    piece={piece}
                    animate={Boolean(isLastTo && lastMove?.kind !== 'counterattack')}
                  />
                )}

                {/* Legal move indicator */}
                {isTarget && !isCapture && (
                  <span className="absolute w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-slate-950/35 pointer-events-none" />
                )}

                {/* Capture indicator with min bet badge */}
                {isTarget && isCapture && (
                  <>
                    <span className="absolute inset-1 rounded-full border-[3px] border-rose-500/85 pointer-events-none" />
                    {piece && (
                      <span className="absolute top-0.5 right-0.5 rounded bg-rose-600 px-1 text-[9px] font-bold text-white shadow pointer-events-none">
                        {PIECE_WEIGHT[piece.type]}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Promotion Picker Modal */}
      {pendingPromoMoves && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs rounded-xl">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 shadow-2xl text-center">
            <p className="text-sm font-semibold text-slate-200 mb-3">
              Выберите фигуру для превращения
            </p>
            <div className="flex gap-2 justify-center">
              {pendingPromoMoves.map((m) => (
                <button
                  key={m.promotion}
                  type="button"
                  onClick={() => {
                    setPendingPromoMoves(null);
                    setSelected(null);
                    onMove(m);
                  }}
                  className="w-14 h-14 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-emerald-700 border border-slate-600 transition-colors"
                >
                  <PieceGraphic piece={{ color: perspective, type: m.promotion! }} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromoMoves(null)}
              className="mt-3 text-xs text-slate-400 hover:text-slate-200"
            >
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
