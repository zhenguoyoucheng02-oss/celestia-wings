'use client';

import React from 'react';
import { Gamepad2, Keyboard, Smartphone, Sparkles, X } from 'lucide-react';

interface Props {
  onClose: () => void;
}

const ROWS = [
  { action: '移動', ps5: '左スティック', pc: 'WASD / 矢印キー', touch: '左仮想スティック' },
  { action: 'カメラ回転', ps5: '右スティック', pc: '画面を左ドラッグ', touch: '右半分をドラッグ' },
  { action: 'ジャンプ・飛翔', ps5: '×（長押し上昇）', pc: 'Space（長押し上昇）', touch: '「飛翔」長押し' },
  { action: '疾走ダッシュ', ps5: '○ / R2', pc: 'Shift', touch: '「疾走」ボタン' },
  { action: '能力 1 / 2 / 3', ps5: '□ / △ / R1', pc: '1 / 2(Q) / 3(E)', touch: '下部スロットタップ' },
  { action: 'NPC会話・聖壇祈り', ps5: 'L1 / ○', pc: 'F', touch: '「会話/祈る」ボタン' },
  { action: '能力図鑑（装備）', ps5: 'Options', pc: 'Tab / M', touch: '右上「能力図鑑」' },
  { action: '天界マップ・転移', ps5: 'Share / マップボタン', pc: 'ミニマップクリック', touch: '右上マップボタン' },
];

export default function HelpModal({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/55 p-3 backdrop-blur-sm">
      <div className="marble-panel flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl text-[#17253a]">
        <div className="flex items-center justify-between border-b border-amber-600/20 px-4 py-3 sm:px-6">
          <div>
            <p className="font-display text-xs tracking-[0.2em] text-amber-700 uppercase">
              Cross-Platform Guide
            </p>
            <h2 className="font-serif-jp text-lg font-bold sm:text-xl">
              操作ガイド（PS5 DualSense / PC / スマホ対応）
            </h2>
          </div>
          <button
            id="btn-close-help"
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 bg-white/85 p-2 text-slate-600 hover:bg-white"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="celestial-scroll overflow-y-auto p-4 sm:p-6">
          <div className="overflow-x-auto rounded-xl border border-amber-600/20 bg-white/80">
            <table className="w-full min-w-[460px] text-left text-xs sm:text-sm">
              <thead className="border-b border-amber-600/20 bg-amber-50/80 text-slate-700">
                <tr>
                  <th className="px-3 py-2.5 font-bold">アクション</th>
                  <th className="px-3 py-2.5 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <Gamepad2 className="h-3.5 w-3.5 text-amber-700" />
                      PS5 DualSense
                    </span>
                  </th>
                  <th className="px-3 py-2.5 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <Keyboard className="h-3.5 w-3.5 text-amber-700" />
                      PC
                    </span>
                  </th>
                  <th className="px-3 py-2.5 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <Smartphone className="h-3.5 w-3.5 text-amber-700" />
                      スマホ
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {ROWS.map((row) => (
                  <tr key={row.action} className="hover:bg-amber-50/40">
                    <td className="px-3 py-2 font-semibold text-slate-800">{row.action}</td>
                    <td className="px-3 py-2 text-slate-700">{row.ps5}</td>
                    <td className="px-3 py-2 text-slate-700">{row.pc}</td>
                    <td className="px-3 py-2 text-slate-700">{row.touch}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 rounded-xl border border-sky-300/60 bg-sky-50/80 p-3.5 text-xs leading-relaxed text-slate-700">
            <p className="flex items-center gap-1.5 font-bold text-sky-900">
              <Sparkles className="h-4 w-4 text-amber-600" />
              冒険のヒント
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                空中に浮かぶ<strong>黄金のスカイリング</strong>をくぐると、エーテル回復＋高速ブーストが発動します。
              </li>
              <li>
                各浮遊島の<strong>天界の聖壇（3か所）</strong>で祈ると、伝承の解放と<strong>能力覚醒ボーナス</strong>を獲得できます。
              </li>
              <li>
                右上の<strong>ミニマップ（またはマップボタン）</strong>を開くと、好きな浮遊島へ即座に<strong>光輪転移（ファストトラベル）</strong>できます。
              </li>
              <li>
                画面上部の<strong>空の色切替</strong>から「昼の蒼穹」「黄金の暁」「虹彩の黄昏」の3つの世界観を楽しめます。
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
