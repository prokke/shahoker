import React, { useEffect, useState } from 'react';
import { ClientAction, ClientGameState, Color, PieceType } from '@shared/types';
import { PlayingCard } from './PlayingCard';

interface ConflictModalProps {
  game: ClientGameState;
  onAction: (action: ClientAction) => void;
}

const PIECE_NAMES: Record<PieceType, string> = {
  p: 'Пешка',
  n: 'Конь',
  b: 'Слон',
  r: 'Ладья',
  q: 'Ферзь',
  k: 'Король',
};

export const ConflictModal: React.FC<ConflictModalProps> = ({ game, onAction }) => {
  const conflict = game.conflict;
  if (!conflict) return null;

  const myColor = game.myColor;
  const isPlayer = myColor === 'w' || myColor === 'b';
  const otherColor: Color = myColor === 'w' ? 'b' : 'w';

  const myPlayer = isPlayer ? game.players[myColor] : null;
  const otherPlayer = isPlayer ? game.players[otherColor] : null;

  const myBet = isPlayer ? conflict.bets[myColor] : 0;
  const otherBet = isPlayer ? conflict.bets[otherColor] : 0;
  const toCall = Math.max(0, otherBet - myBet);

  const minOpen = myPlayer ? Math.min(conflict.minBet, myPlayer.stack) : conflict.minBet;
  const maxOpen = myPlayer ? myPlayer.stack : 0;

  const maxRaiseTo = myPlayer ? myBet + myPlayer.stack : 0;
  const minRaiseTo = Math.min(otherBet + conflict.lastRaiseIncrement, maxRaiseTo);

  const [betAmount, setBetAmount] = useState<number>(minOpen);
  const [raiseAmount, setRaiseAmount] = useState<number>(minRaiseTo);

  useEffect(() => {
    setBetAmount(minOpen);
    setRaiseAmount(minRaiseTo);
  }, [minOpen, minRaiseTo, conflict.currentTurn, conflict.attackerHasOpened]);

  const isMyTurn = isPlayer && conflict.currentTurn === myColor;
  const canSwap =
    isPlayer &&
    conflict.phase === 'swap' &&
    conflict.swapEligible[myColor] &&
    !conflict.swapDecided[myColor];

  const myHoleCards = isPlayer ? game.players[myColor].holeCards ?? [] : [];
  const myExtraCard = isPlayer ? conflict.extraHoleCard[myColor] : null;

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-2 sm:p-4">
      <div className="animate-modal-in w-full max-w-lg rounded-2xl bg-slate-900 border border-amber-500/40 shadow-2xl p-4 sm:p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <span className="inline-block rounded-full bg-amber-500/20 text-amber-300 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide mb-1">
              Покерный конфликт
            </span>
            <h3 className="text-base sm:text-lg font-bold text-white">
              {PIECE_NAMES[conflict.attackerPiece.type]} атакует{' '}
              {PIECE_NAMES[conflict.defenderPiece.type]}
            </h3>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Банк</div>
            <div className="text-xl font-extrabold text-emerald-400">{game.pot}</div>
          </div>
        </div>

        {/* Community cards */}
        <div>
          <div className="text-xs text-slate-400 mb-1.5">Общие карты стола</div>
          <div className="flex gap-1.5 sm:gap-2 justify-center bg-emerald-950/50 border border-emerald-800/40 rounded-xl p-2.5">
            {game.communityCards.map((c, idx) => (
              <PlayingCard key={idx} card={c} size="sm" />
            ))}
          </div>
        </div>

        {/* My cards */}
        {isPlayer && (
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
              <span>Ваши карты {myExtraCard ? '(+1 карта за Ферзя!)' : ''}</span>
              <span>Стек: <strong className="text-white">{myPlayer?.stack}</strong></span>
            </div>
            <div className="flex gap-2 justify-center py-1">
              {myHoleCards.map((c, idx) => (
                <PlayingCard
                  key={idx}
                  card={c}
                  size="md"
                  highlight={canSwap}
                  actionLabel={canSwap ? 'Заменить' : undefined}
                  onClick={canSwap ? () => onAction({ type: 'swap_card', cardIndex: idx }) : undefined}
                />
              ))}
              {myExtraCard && (
                <PlayingCard card={myExtraCard} size="md" highlight />
              )}
            </div>
          </div>
        )}

        {/* Swap Phase */}
        {conflict.phase === 'swap' && (
          <div className="rounded-xl bg-slate-800/80 p-3 text-center space-y-2.5">
            {canSwap ? (
              <>
                <p className="text-sm text-amber-300 font-medium">
                  Бонус Коня/Слона: нажмите на карту, чтобы заменить её, или оставьте руку.
                </p>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'swap_card', cardIndex: null })}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold text-sm transition"
                >
                  Оставить свои карты
                </button>
              </>
            ) : (
              <p className="text-sm text-slate-300 animate-pulse">
                Соперник решает, менять ли карту (бонус Коня/Слона)...
              </p>
            )}
          </div>
        )}

        {/* Betting Phase */}
        {conflict.phase === 'betting' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-center text-xs bg-slate-800/60 rounded-xl p-2.5">
              <div>
                <div className="text-slate-400">Ваша ставка</div>
                <div className="text-base font-bold text-white">{myBet}</div>
              </div>
              <div>
                <div className="text-slate-400">Ставка соперника</div>
                <div className="text-base font-bold text-amber-300">{otherBet}</div>
              </div>
            </div>

            {!isMyTurn ? (
              <div className="rounded-xl bg-slate-800/80 p-3 text-center text-sm text-slate-300 animate-pulse">
                Ожидаем ход соперника в торгах...
              </div>
            ) : !conflict.attackerHasOpened ? (
              /* Attacker Opening Bet */
              <div className="space-y-3 bg-slate-800/50 rounded-xl p-3">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Обязательная ставка (мин. {minOpen})</span>
                  <span className="font-bold text-emerald-400">{betAmount} фишек</span>
                </div>

                {maxOpen > minOpen && (
                  <>
                    <input
                      type="range"
                      min={minOpen}
                      max={maxOpen}
                      step={5}
                      value={betAmount}
                      onChange={(e) => setBetAmount(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBetAmount(minOpen)}
                        className="py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold"
                      >
                        Мин ({minOpen})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBetAmount(Math.min(maxOpen, Math.max(minOpen, Math.floor(game.pot / 2))))
                        }
                        className="py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold"
                      >
                        ½ Банка
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBetAmount(Math.min(maxOpen, Math.max(minOpen, game.pot)))
                        }
                        className="py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold"
                      >
                        Банк
                      </button>
                      <button
                        type="button"
                        onClick={() => setBetAmount(maxOpen)}
                        className="py-1.5 rounded-lg bg-rose-700/80 hover:bg-rose-600 text-xs font-semibold"
                      >
                        Олл-ин
                      </button>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onAction({ type: 'bet_open', amount: betAmount })}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm sm:text-base shadow-lg transition active:scale-[0.99]"
                >
                  {betAmount >= maxOpen ? `Олл-ин (${maxOpen})` : `Поставить ${betAmount}`}
                </button>
              </div>
            ) : (
              /* Call / Fold / Raise */
              <div className="space-y-3 bg-slate-800/50 rounded-xl p-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'bet_fold' })}
                    className="py-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-bold text-sm transition"
                  >
                    Фолд ({myColor === conflict.defenderColor ? 'Отдать фигуру' : 'Отступить'})
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'bet_call' })}
                    className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition"
                  >
                    {myPlayer && toCall >= myPlayer.stack
                      ? `Олл-ин Колл (${myPlayer.stack})`
                      : `Колл (${toCall})`}
                  </button>
                </div>

                {otherPlayer && otherPlayer.stack > 0 && myPlayer && myPlayer.stack > toCall && (
                  <div className="space-y-2 pt-2 border-t border-slate-700/70">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>Рейз до</span>
                      <span className="font-bold text-amber-300">{raiseAmount} фишек</span>
                    </div>
                    <input
                      type="range"
                      min={minRaiseTo}
                      max={maxRaiseTo}
                      step={5}
                      value={raiseAmount}
                      onChange={(e) => setRaiseAmount(Number(e.target.value))}
                      className="w-full accent-amber-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRaiseAmount(maxRaiseTo)}
                        className="px-3 py-2 rounded-lg bg-rose-700/80 hover:bg-rose-600 text-xs font-bold"
                      >
                        Олл-ин ({maxRaiseTo})
                      </button>
                      <button
                        type="button"
                        onClick={() => onAction({ type: 'bet_raise', amount: raiseAmount })}
                        className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition"
                      >
                        Рейз до {raiseAmount}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
