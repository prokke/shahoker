import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3">
      <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 text-sm text-slate-200 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-lg font-bold text-white">Правила «Шахокера»</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 leading-relaxed">
          <p>
            <strong className="text-emerald-400">Цель игры:</strong> поставить{' '}
            <strong>мат</strong> королю соперника или <strong>обнулить его стек</strong>{' '}
            (банкротство). Стартовый стек — 1000 фишек.
          </p>

          <div>
            <h3 className="font-bold text-white mb-1">Раздачи и карты</h3>
            <ul className="list-disc list-inside space-y-1 text-slate-300">
              <li>В начале раздачи оба вносят анте <strong>10 фишек</strong>, получают по 2 закрытые карты, на стол ложатся <strong>3 общие карты (флоп)</strong>.</li>
              <li>После каждых 2 полных ходов открывается новая карта: <strong>тёрн</strong> (4-я), затем <strong>ривер</strong> (5-я).</li>
              <li>Раздача заканчивается после первого <strong>шоудауна</strong> или через <strong>6 полных ходов</strong> без взятий.</li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-white mb-1">Взятие фигур (Покерный конфликт)</h3>
            <ul className="list-disc list-inside space-y-1 text-slate-300">
              <li>Атакующий делает обязательную ставку ≥ веса <em>атакуемой</em> фигуры.</li>
              <li><strong>Фолд защитника:</strong> отдает фигуру без вскрытия, атакующий забирает банк.</li>
              <li><strong>Колл / Рейз → Шоудаун:</strong> побеждает лучшая 5-карточная комбинация. При победе защитника (<em>Контратака</em>) снимается атакующая фигура!</li>
              <li>При ничьей по комбинации побеждает более дорогая фигура; если равны — атакующий возвращается назад, банк делится.</li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-white mb-1.5">Вес и бонусы фигур</h3>
            <div className="overflow-hidden rounded-xl border border-slate-700">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800 text-slate-300">
                  <tr>
                    <th className="p-2">Фигура</th>
                    <th className="p-2">Мин. ставка</th>
                    <th className="p-2">Бонус в конфликте</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  <tr>
                    <td className="p-2 font-medium">Пешка</td>
                    <td className="p-2">10</td>
                    <td className="p-2 text-slate-400">Нет</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-medium">Конь / Слон</td>
                    <td className="p-2">30</td>
                    <td className="p-2">Заменить 1 карту перед торгами (1 раз за раздачу)</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-medium">Ладья</td>
                    <td className="p-2">50</td>
                    <td className="p-2">Старше Коня/Слона при ничьей</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-medium">Ферзь</td>
                    <td className="p-2">90</td>
                    <td className="p-2">3-я закрытая карта на конфликт (выбирает лучшие 2)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
