import React from 'react';
import { Card } from '@shared/types';

interface PlayingCardProps {
  card?: Card | null;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  highlight?: boolean;
  onClick?: () => void;
  actionLabel?: string;
  dealDelayMs?: number;
}

const RANK_LABELS: Record<number, string> = {
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const SUIT_SYMBOLS: Record<Card['suit'], string> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  highlight = false,
  onClick,
  actionLabel,
  dealDelayMs,
}) => {
  const dealStyle =
    dealDelayMs !== undefined ? { animationDelay: `${dealDelayMs}ms` } : undefined;
  const dealClass = dealDelayMs !== undefined ? 'animate-card-deal' : '';
  const sizeClasses = {
    sm: 'w-10 h-14 text-xs rounded-md',
    md: 'w-12 h-[4.25rem] sm:w-14 sm:h-20 text-sm sm:text-base rounded-lg',
    lg: 'w-16 h-24 text-lg rounded-xl',
  }[size];

  if (faceDown || !card) {
    return (
      <div
        style={dealStyle}
        className={`${sizeClasses} ${dealClass} relative flex items-center justify-center border border-emerald-500/30 bg-gradient-to-br from-emerald-900 to-slate-900 shadow-md select-none`}
      >
        <div className="w-3/4 h-3/4 rounded border border-emerald-400/20 bg-[radial-gradient(circle_at_center,_rgba(16,185,129,0.18)_1px,_transparent_1px)] bg-[length:6px_6px]" />
      </div>
    );
  }

  const isRed = card.suit === 'h' || card.suit === 'd';
  const rankStr = RANK_LABELS[card.rank] ?? String(card.rank);
  const suitStr = SUIT_SYMBOLS[card.suit];

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      style={dealStyle}
      className={`${sizeClasses} ${dealClass} relative flex flex-col justify-between p-1 sm:p-1.5 bg-white shadow-md select-none transition-transform ${
        highlight ? 'ring-2 ring-amber-400 -translate-y-0.5' : 'border border-slate-300'
      } ${onClick ? 'cursor-pointer hover:-translate-y-1 active:scale-95' : ''}`}
    >
      <div
        className={`font-bold leading-none flex flex-col items-center self-start ${
          isRed ? 'text-rose-600' : 'text-slate-900'
        }`}
      >
        <span>{rankStr}</span>
        <span className="text-[0.8em]">{suitStr}</span>
      </div>

      <div
        className={`self-center text-lg sm:text-xl leading-none ${
          isRed ? 'text-rose-600' : 'text-slate-900'
        }`}
      >
        {suitStr}
      </div>

      <div
        className={`font-bold leading-none flex flex-col items-center self-end rotate-180 ${
          isRed ? 'text-rose-600' : 'text-slate-900'
        }`}
      >
        <span>{rankStr}</span>
      </div>

      {actionLabel && (
        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 shadow">
          {actionLabel}
        </span>
      )}
    </Tag>
  );
};
