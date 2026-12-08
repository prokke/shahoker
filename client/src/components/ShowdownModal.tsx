import React from 'react';
import { ClientGameState } from '@shared/types';
import { PlayingCard } from './PlayingCard';

interface ShowdownModalProps {
  game: ClientGameState;
  onAck: () => void;
}

export const ShowdownModal: React.FC<ShowdownModalProps> = ({ game, onAck }) => {
  if (game.phase !== 'showdown_pause' || !game.lastShowdown) return null;

  const s = game.lastShowdown;
  const myColor = game.myColor;
  const isPlayer = myColor === 'w' || myColor === 'b';
  const iAcked = isPlayer ? game.showdownAck[myColor] : false;
  const readyCount = (game.showdownAck.w ? 1 : 0) + (game.showdownAck.b ? 1 : 0);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3">
      <div className="animate-modal-in w-full max-w-lg rounded-2xl bg-slate-900 border border-emerald-500/40 shadow-2xl p-4 sm:p-6 space-y-4">
        <div className="text-center space-y-1">
          <span className="inline-block rounded-full bg-emerald-500/20 text-emerald-300 px-3 py-0.5 text-xs font-bold uppercase">
            Шоудаун • Банк {s.potWon}
          </span>
          <h3 className="text-lg font-bold text-white">{s.reason}</h3>
        </div>

        {/* Community */}
        <div className="flex gap-1.5 justify-center bg-emerald-950/50 border border-emerald-800/40 rounded-xl p-2.5">
          {s.communityCards.map((c, i) => (
            <PlayingCard key={i} card={c} size="sm" />
          ))}
        </div>

        {/* Both hands */}
        <div className="grid grid-cols-2 gap-3">
          <div
            className={`rounded-xl p-3 border text-center space-y-2 ${
              s.outcome === 'attacker_win'
                ? 'bg-emerald-950/40 border-emerald-500'
                : 'bg-slate-800/60 border-slate-700'
            }`}
          >
            <div className="text-xs font-bold text-slate-300">
              Атакующий ({s.attackerColor === 'w' ? 'Белые' : 'Черные'})
            </div>
            <div className="flex gap-1.5 justify-center">
              {s.attackerCards.map((c, i) => (
                <PlayingCard key={i} card={c} size="sm" />
              ))}
            </div>
            <div className="text-xs font-semibold text-amber-300">
              {s.attackerHand?.categoryNameRu}
            </div>
          </div>

          <div
            className={`rounded-xl p-3 border text-center space-y-2 ${
              s.outcome === 'defender_win'
                ? 'bg-emerald-950/40 border-emerald-500'
                : 'bg-slate-800/60 border-slate-700'
            }`}
          >
            <div className="text-xs font-bold text-slate-300">
              Защитник ({s.defenderColor === 'w' ? 'Белые' : 'Черные'})
            </div>
            <div className="flex gap-1.5 justify-center">
              {s.defenderCards.map((c, i) => (
                <PlayingCard key={i} card={c} size="sm" />
              ))}
            </div>
            <div className="text-xs font-semibold text-amber-300">
              {s.defenderHand?.categoryNameRu}
            </div>
          </div>
        </div>

        {isPlayer && (
          <button
            type="button"
            disabled={iAcked}
            onClick={onAck}
            className={`w-full py-3 rounded-xl font-bold text-sm sm:text-base transition ${
              iAcked
                ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg'
            }`}
          >
            {iAcked
              ? `Ожидаем соперника (${readyCount}/2)...`
              : `Следующая раздача (${readyCount}/2 готовы)`}
          </button>
        )}
      </div>
    </div>
  );
};
