import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Coins,
  Copy,
  HelpCircle,
  LogOut,
  RotateCcw,
  Swords,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BoardMode, ChessMove, ClientAction, ClientGameState, Color, GameEventBanner } from '@shared/types';
import { ChessBoard } from './components/ChessBoard';
import { ConflictModal } from './components/ConflictModal';
import { PlayingCard } from './components/PlayingCard';
import { RulesModal } from './components/RulesModal';
import { ShowdownModal } from './components/ShowdownModal';

interface SeatsInfo {
  w: { name: string; connected: boolean } | null;
  b: { name: string; connected: boolean } | null;
}

export function App() {
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Lobby state
  const [playerName, setPlayerName] = useState(
    () => localStorage.getItem('shahoker_name') || ''
  );
  const [mode, setMode] = useState<BoardMode>('6x6');
  const [queenBonus, setQueenBonus] = useState(true);
  const [preferredColor, setPreferredColor] = useState<'random' | 'w' | 'b'>('random');
  const [joinCode, setJoinCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase();
  });

  // Room state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isBotRoom, setIsBotRoom] = useState(false);
  const [game, setGame] = useState<ClientGameState | null>(null);
  const [seats, setSeats] = useState<SeatsInfo>({ w: null, b: null });
  const [rematchVotes, setRematchVotes] = useState<Color[]>([]);

  // UI state
  const [rulesOpen, setRulesOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeEvent, setActiveEvent] = useState<GameEventBanner | null>(null);
  const lastSeenEventIdRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3500);
  }, []);

  const connectWs = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      // Try auto-reconnect if we have stored room & token
      const savedRoom = sessionStorage.getItem('shahoker_room');
      const savedToken = sessionStorage.getItem('shahoker_token');
      if (savedRoom && savedToken) {
        ws.send(
          JSON.stringify({
            type: 'join_room',
            roomId: savedRoom,
            token: savedToken,
            name: localStorage.getItem('shahoker_name') || 'Игрок',
          })
        );
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'joined') {
          setRoomId(msg.roomId);
          sessionStorage.setItem('shahoker_room', msg.roomId);
          if (msg.token) {
            sessionStorage.setItem('shahoker_token', msg.token);
          }
          const url = new URL(window.location.href);
          url.searchParams.set('room', msg.roomId);
          window.history.replaceState({}, '', url.toString());
        } else if (msg.type === 'state') {
          setRoomId(msg.roomId);
          setIsBotRoom(Boolean(msg.isBotRoom));
          setSeats(msg.seats);
          setRematchVotes(msg.rematchVotes || []);
          setGame(msg.state);
          const ev = msg.state?.lastEvent as GameEventBanner | null | undefined;
          if (ev && ev.id !== lastSeenEventIdRef.current) {
            lastSeenEventIdRef.current = ev.id;
            setActiveEvent(ev);
          }
        } else if (msg.type === 'error') {
          showToast(msg.message);
        }
      } catch {
        // ignore
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      setTimeout(connectWs, 1500);
    };
  }, [showToast]);

  useEffect(() => {
    connectWs();
    return () => {
      wsRef.current?.close();
    };
  }, [connectWs]);

  useEffect(() => {
    if (!activeEvent) return;
    const t = setTimeout(() => setActiveEvent(null), 2600);
    return () => clearTimeout(t);
  }, [activeEvent]);

  const sendMsg = (payload: unknown) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      showToast('Нет соединения с сервером...');
      return;
    }
    wsRef.current.send(JSON.stringify(payload));
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim() || 'Игрок 1';
    localStorage.setItem('shahoker_name', cleanName);
    sendMsg({
      type: 'create_room',
      name: cleanName,
      mode,
      queenBonus,
      color: preferredColor,
    });
  };

  const handleCreateBotRoom = () => {
    const cleanName = playerName.trim() || 'Игрок';
    localStorage.setItem('shahoker_name', cleanName);
    sendMsg({
      type: 'create_bot_room',
      name: cleanName,
      mode,
      queenBonus,
      color: preferredColor,
    });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      showToast('Введите код комнаты');
      return;
    }
    const cleanName = playerName.trim() || 'Игрок 2';
    localStorage.setItem('shahoker_name', cleanName);
    sendMsg({
      type: 'join_room',
      roomId: code,
      name: cleanName,
    });
  };

  const handleLeaveRoom = () => {
    sessionStorage.removeItem('shahoker_room');
    sessionStorage.removeItem('shahoker_token');
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    setRoomId(null);
    setGame(null);
    wsRef.current?.close();
  };

  const handleCopyInvite = async () => {
    if (!roomId) return;
    const url = `${window.location.origin}/?room=${roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast('Ссылка-приглашение скопирована!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(`Код комнаты: ${roomId}`);
    }
  };

  const sendAction = (action: ClientAction) => {
    sendMsg({ type: 'action', action });
  };

  // LOBBY VIEW
  if (!roomId || !game) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_#064e3b_0%,_#020617_65%)]">
        <div className="w-full max-w-md space-y-5">
          {/* Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-semibold text-emerald-300">
              {wsConnected ? (
                <>
                  <Wifi className="w-3.5 h-3.5" /> Онлайн-сервер готов
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-rose-400" /> Подключение...
                </>
              )}
            </div>
            <h1 className="text-4xl font-black tracking-tight text-white">
              ШАХ<span className="text-emerald-400">ОКЕР</span>
            </h1>
            <p className="text-sm text-slate-300">
              Шахматная стратегия × Покерный блеф
            </p>
          </div>

          {/* Name input */}
          <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 sm:p-5 shadow-2xl space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Ваше имя
              </label>
              <input
                type="text"
                maxLength={20}
                placeholder="Например, Гроссмейстер"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Join Room */}
            <form onSubmit={handleJoinRoom} className="space-y-2 pt-2 border-t border-slate-800">
              <label className="block text-xs font-semibold text-slate-400">
                Войти по коду комнаты
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="КОД (напр. A7K2M9)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm font-mono uppercase tracking-widest text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition"
                >
                  Войти
                </button>
              </div>
            </form>

            {/* Create Room */}
            <form onSubmit={handleCreateRoom} className="space-y-3 pt-3 border-t border-slate-800">
              <div className="text-xs font-semibold text-slate-400">
                Или создать новую партию
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('6x6')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    mode === '6x6'
                      ? 'bg-emerald-500/20 border-emerald-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-bold text-sm">6×6 Быстрая</div>
                  <div className="text-[11px] opacity-80">Без слонов • 10–15 мин</div>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('8x8')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    mode === '8x8'
                      ? 'bg-emerald-500/20 border-emerald-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-bold text-sm">8×8 Классика</div>
                  <div className="text-[11px] opacity-80">Полная доска</div>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'random', label: 'Случайно' },
                  { id: 'w', label: 'Белые' },
                  { id: 'b', label: 'Черные' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreferredColor(opt.id as any)}
                    className={`py-2 rounded-lg text-xs font-semibold border transition ${
                      preferredColor === opt.id
                        ? 'bg-slate-800 border-emerald-500 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 cursor-pointer">
                <span className="text-xs text-slate-300">
                  Бонус Ферзя (3-я карта в конфликте)
                </span>
                <input
                  type="checkbox"
                  checked={queenBonus}
                  onChange={(e) => setQueenBonus(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm sm:text-base shadow-lg transition active:scale-[0.99]"
                >
                  Создать комнату
                </button>
                <button
                  type="button"
                  onClick={handleCreateBotRoom}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm sm:text-base shadow-lg transition active:scale-[0.99] inline-flex items-center justify-center gap-2"
                >
                  <Bot className="w-4 h-4" /> Играть с ботом
                </button>
              </div>
            </form>
          </div>

          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="w-full flex items-center justify-center gap-2 text-xs text-slate-400 hover:text-emerald-300 py-2"
          >
            <HelpCircle className="w-4 h-4" /> Читать правила игры
          </button>
        </div>

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
        {toast && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-800 border border-slate-600 px-4 py-2.5 text-sm font-medium text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    );
  }

  // GAME VIEW
  const perspective: Color = game.myColor === 'b' ? 'b' : 'w';
  const topColor: Color = perspective === 'w' ? 'b' : 'w';
  const bottomColor: Color = perspective;

  const topSeat = seats[topColor];
  const bottomSeat = seats[bottomColor];
  const waitingForOpponent = !seats.w || !seats.b;

  const fullMovesDone = Math.floor(game.halfMovesInHand / 2);
  const nextCardText =
    game.communityCards.length === 3
      ? `Тёрн через ${Math.max(1, 2 - fullMovesDone)} ход(а)`
      : game.communityCards.length === 4
      ? `Ривер через ${Math.max(1, 4 - fullMovesDone)} ход(а)`
      : `Новая раздача через ${Math.max(1, 6 - fullMovesDone)} ход(а)`;

  const canMoveOnBoard =
    !waitingForOpponent &&
    game.phase === 'chess' &&
    game.myColor === game.turn;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-xs px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-black text-base sm:text-lg tracking-tight text-white">
            ШАХ<span className="text-emerald-400">ОКЕР</span>
          </span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300">
            {game.settings.mode}
          </span>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 px-2 py-1 text-xs font-mono font-bold text-emerald-300 transition"
            title="Скопировать ссылку-приглашение"
          >
            {roomId}
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title="Правила"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="p-2 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-300 hover:text-rose-200"
            title="Выйти из комнаты"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Waiting Banner */}
      {waitingForOpponent && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 py-2.5 flex flex-wrap items-center justify-center gap-3 text-center">
          <span className="text-xs sm:text-sm text-amber-200 flex items-center gap-1.5">
            <Users className="w-4 h-4" /> Ожидаем подключения второго игрока...
          </span>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3 py-1.5 transition"
          >
            <Copy className="w-3.5 h-3.5" /> Пригласить по ссылке
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-2 sm:p-4 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-3 sm:gap-5 items-start">
        {/* Left: Board + Player Bars */}
        <div className="space-y-2 sm:space-y-3">
          {/* Top Player Bar (Opponent) */}
          <div
            className={`flex items-center justify-between rounded-xl px-3 py-2 border ${
              game.turn === topColor && game.phase === 'chess'
                ? 'bg-slate-800/90 border-emerald-500/70'
                : 'bg-slate-900/80 border-slate-800'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  topSeat?.connected ? 'bg-emerald-400' : 'bg-slate-600'
                }`}
              />
              <div className="truncate">
                <div className="text-sm font-bold text-white truncate">
                  {topSeat?.name || 'Ожидание...'} ({topColor === 'w' ? 'Белые' : 'Черные'})
                </div>
                <div className="text-xs text-amber-300 font-semibold flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" /> {game.players[topColor].stack}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isBotRoom && game.turn === topColor && game.phase === 'chess' && (
                <span className="text-[11px] font-semibold text-indigo-300 animate-pulse">
                  Думает...
                </span>
              )}
              <div className="flex gap-1">
                {game.players[topColor].holeCards
                  ? game.players[topColor].holeCards!.map((c, i) => (
                      <PlayingCard
                        key={`${game.handNumber}-top-${i}`}
                        card={c}
                        size="sm"
                        dealDelayMs={i * 90}
                      />
                    ))
                  : Array.from({ length: game.players[topColor].cardCount }).map((_, i) => (
                      <PlayingCard
                        key={`${game.handNumber}-top-back-${i}`}
                        faceDown
                        size="sm"
                        dealDelayMs={i * 90}
                      />
                    ))}
              </div>
            </div>
          </div>

          {/* Chess Board */}
          <ChessBoard
            board={game.board}
            boardSize={game.boardSize}
            perspective={perspective}
            legalMoves={game.legalMoves}
            canInteract={canMoveOnBoard}
            inCheck={game.inCheck}
            lastMove={game.lastMove}
            conflictMove={game.conflict?.move ?? null}
            onMove={(m: ChessMove) => sendAction({ type: 'move', move: m })}
          />

          {/* Bottom Player Bar (Me) */}
          <div
            className={`flex items-center justify-between rounded-xl px-3 py-2 border ${
              game.turn === bottomColor && game.phase === 'chess'
                ? 'bg-slate-800/90 border-emerald-500/70'
                : 'bg-slate-900/80 border-slate-800'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  bottomSeat?.connected ? 'bg-emerald-400' : 'bg-slate-600'
                }`}
              />
              <div className="truncate">
                <div className="text-sm font-bold text-white truncate">
                  {bottomSeat?.name || 'Вы'} ({bottomColor === 'w' ? 'Белые' : 'Черные'})
                </div>
                <div className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" /> {game.players[bottomColor].stack}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {game.phase === 'chess' && (
                <span
                  className={`text-[11px] sm:text-xs font-bold px-2 sm:px-2.5 py-1 rounded-full ${
                    game.turn === game.myColor
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {game.turn === game.myColor ? 'Ваш ход' : 'Ход соперника'}
                </span>
              )}
              <div className="flex gap-1.5">
                {game.players[bottomColor].holeCards
                  ? game.players[bottomColor].holeCards!.map((c, i) => (
                      <PlayingCard
                        key={`${game.handNumber}-bot-${i}`}
                        card={c}
                        size="sm"
                        dealDelayMs={150 + i * 90}
                      />
                    ))
                  : Array.from({ length: game.players[bottomColor].cardCount }).map((_, i) => (
                      <PlayingCard
                        key={`${game.handNumber}-bot-back-${i}`}
                        faceDown
                        size="sm"
                        dealDelayMs={150 + i * 90}
                      />
                    ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Poker Table & Logs */}
        <aside className="space-y-3">
          {/* Game Over Card */}
          {game.phase === 'game_over' && (
            <div className="rounded-2xl bg-gradient-to-br from-emerald-900/70 to-slate-900 border border-emerald-500 p-4 text-center space-y-3 shadow-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Партия завершена
              </div>
              <div className="text-lg font-extrabold text-white">{game.winReason}</div>
              {(game.myColor === 'w' || game.myColor === 'b') && (
                <button
                  type="button"
                  disabled={rematchVotes.includes(game.myColor)}
                  onClick={() => sendMsg({ type: 'rematch' })}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-sm transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  {isBotRoom
                    ? 'Сыграть ещё раз'
                    : rematchVotes.includes(game.myColor)
                    ? `Ожидаем соперника (${rematchVotes.length}/2)`
                    : `Реванш (${rematchVotes.length}/2)`}
                </button>
              )}
            </div>
          )}

          {/* Poker Table */}
          <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400">Раздача #{game.handNumber}</div>
                <div className="text-[11px] text-emerald-300/90 font-medium">
                  {nextCardText}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Общий банк</div>
                <div className="text-2xl font-black text-emerald-400 flex items-center justify-end gap-1">
                  <Coins className="w-5 h-5" /> {game.pot}
                </div>
              </div>
            </div>

            {/* Community Cards */}
            <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/50 p-3">
              <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                {[0, 1, 2, 3, 4].map((idx) => {
                  const card = game.communityCards[idx];
                  return card ? (
                    <PlayingCard
                      key={`${game.handNumber}-comm-${idx}`}
                      card={card}
                      size="md"
                      dealDelayMs={idx < 3 ? idx * 100 : 80}
                    />
                  ) : (
                    <div
                      key={idx}
                      className="w-12 h-[4.25rem] sm:w-14 sm:h-20 rounded-lg border border-dashed border-emerald-700/50 bg-emerald-950/30 flex items-center justify-center text-[10px] text-emerald-600 font-semibold"
                    >
                      {idx === 3 ? 'Тёрн' : 'Ривер'}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Turn status pill */}
            <div className="flex items-center justify-between text-xs bg-slate-950/70 rounded-xl px-3 py-2 border border-slate-800">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 text-amber-400" />
                Статус:
              </span>
              <span className="font-bold text-white">
                {game.phase === 'game_over'
                  ? 'Финал'
                  : game.phase === 'conflict'
                  ? 'Покерный конфликт!'
                  : game.inCheck
                  ? `ШАХ (${game.inCheck === 'w' ? 'Белым' : 'Черным'})!`
                  : game.turn === game.myColor
                  ? 'Ваш ход (шахматы)'
                  : `Ход ${game.turn === 'w' ? 'белых' : 'черных'}`}
              </span>
            </div>
          </div>

          {/* Action Log */}
          <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3 sm:p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Журнал партии
            </div>
            <div className="max-h-52 lg:max-h-72 overflow-y-auto space-y-1.5 pr-1 text-xs">
              {[...game.logs].reverse().map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-lg px-2.5 py-1.5 leading-snug ${
                    entry.type === 'win'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30 font-semibold'
                      : entry.type === 'conflict'
                      ? 'bg-amber-500/15 text-amber-200 border border-amber-500/25'
                      : entry.type === 'move'
                      ? 'bg-slate-800/70 text-slate-200'
                      : 'bg-slate-950/60 text-slate-400'
                  }`}
                >
                  {entry.text}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </main>

      <ConflictModal game={game} onAction={sendAction} />
      <ShowdownModal game={game} onAck={() => sendAction({ type: 'ack_showdown' })} />
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {activeEvent && game.phase !== 'conflict' && game.phase !== 'showdown_pause' && (
        <div
          key={activeEvent.id}
          className={`animate-banner-pop fixed top-14 left-1/2 z-30 pointer-events-none rounded-2xl px-4 py-2.5 shadow-2xl border text-center backdrop-blur-md ${
            activeEvent.tone === 'conflict'
              ? 'bg-amber-950/90 border-amber-400/60 text-amber-100'
              : activeEvent.tone === 'win'
              ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-100'
              : 'bg-slate-900/90 border-emerald-500/40 text-white'
          }`}
        >
          <div className="text-sm font-extrabold tracking-tight">{activeEvent.title}</div>
          {activeEvent.subtitle && (
            <div className="text-[11px] text-slate-300 mt-0.5">{activeEvent.subtitle}</div>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-800 border border-slate-600 px-4 py-2.5 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
