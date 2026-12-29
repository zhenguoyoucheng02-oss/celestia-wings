'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Sparkles, X } from 'lucide-react';
import {
  ABILITIES,
  CATEGORY_META,
  type Ability,
  type AbilityCategory,
} from '@/game/abilities';
import type { GameProgressState } from '@/game/progression';

interface GrimoireProps {
  state: GameProgressState;
  onEquip: (slotIndex: number, abilityId: string) => void;
  onClose: () => void;
}

export function GrimoireModal({ state, onEquip, onClose }: GrimoireProps) {
  const [filter, setFilter] = useState<'all' | AbilityCategory>('all');
  const unlockedSet = useMemo(() => new Set(state.unlockedIds), [state.unlockedIds]);

  const list = useMemo(
    () => (filter === 'all' ? ABILITIES : ABILITIES.filter((a) => a.category === filter)),
    [filter],
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/50 p-2 sm:p-4 backdrop-blur-sm">
      <div className="marble-panel flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl text-[#17253a]">
        <div className="flex items-center justify-between border-b border-amber-600/20 px-4 py-3 sm:px-6">
          <div>
            <p className="font-display text-xs tracking-[0.2em] text-amber-700 uppercase">
              Celestial Grimoire — {state.unlockedIds.length} / {ABILITIES.length} Unlocked
            </p>
            <h2 className="font-serif-jp text-lg font-bold sm:text-xl">
              天使能力図鑑・装備編成（全30種）
            </h2>
          </div>
          <button
            id="btn-close-grimoire"
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 bg-white/85 p-2 text-slate-600 hover:bg-white"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter bar */}
        <div className="celestial-scroll flex items-center gap-1.5 overflow-x-auto border-b border-amber-600/15 bg-white/50 px-4 py-2.5 sm:px-6">
          {(['all', 'radiant', 'wings', 'aegis', 'elemental', 'divine', 'seraphic'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === cat
                    ? 'bg-[#17253a] text-amber-100'
                    : 'bg-white/80 text-slate-600 hover:bg-white'
                }`}
              >
                {cat === 'all' ? `すべて (${state.unlockedIds.length}/30)` : CATEGORY_META[cat].label}
              </button>
            ),
          )}
        </div>

        {/* List */}
        <div className="celestial-scroll flex-1 overflow-y-auto px-4 py-3 sm:px-6">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((ability) => {
              const isUnlocked = unlockedSet.has(ability.id);
              const equippedSlot = state.equippedSlots.indexOf(ability.id);
              const cat = CATEGORY_META[ability.category];

              return (
                <div
                  key={ability.id}
                  className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                    isUnlocked
                      ? equippedSlot !== -1
                        ? 'border-amber-500 bg-amber-50/95 shadow-sm'
                        : 'border-slate-200 bg-white/90'
                      : 'border-slate-200/70 bg-slate-100/70 opacity-75'
                  }`}
                >
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cat.badgeBg}`}
                      >
                        {cat.label}
                      </span>
                      {isUnlocked ? (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {equippedSlot !== -1 ? `装備中 枠${equippedSlot + 1}` : '解放済'}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                          <Lock className="h-3 w-3" />
                          未解放
                        </span>
                      )}
                    </div>

                    <h3 className="font-serif-jp text-sm font-bold text-slate-900">
                      {ability.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {ability.description}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-slate-200/80 pt-2">
                    {isUnlocked ? (
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] text-slate-500">
                          MP {ability.etherCost} / CT {ability.cooldownSec}s
                        </span>
                        <div className="flex items-center gap-1">
                          {[0, 1, 2].map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => onEquip(slot, ability.id)}
                              className={`rounded-md px-2 py-1 text-[11px] font-bold transition ${
                                equippedSlot === slot
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-slate-200/80 text-slate-700 hover:bg-amber-200'
                              }`}
                            >
                              枠{slot + 1}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] font-medium text-amber-800/85">
                        解放ヒント: {ability.unlockHint}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface AwakeningModalProps {
  candidates: Ability[];
  remainingAwakenings: number;
  sourceLabel: string;
  onChoose: (abilityId: string) => void;
  onLater: () => void;
}

export function AwakeningModal({
  candidates,
  remainingAwakenings,
  sourceLabel,
  onChoose,
  onLater,
}: AwakeningModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/55 p-3 backdrop-blur-sm">
      <div className="marble-panel w-full max-w-3xl overflow-hidden rounded-2xl p-4 sm:p-6">
        <div className="mb-4 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700 shadow-inner">
            <Sparkles className="h-6 w-6" />
          </div>
          <p className="font-display text-xs tracking-[0.22em] text-amber-700 uppercase">
            New Celestial Power Awakened
          </p>
          <h2 className="font-serif-jp mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
            新たな天使能力を1つ覚醒してください
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            契機: {sourceLabel}（残り覚醒回数: {remainingAwakenings}回）
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {candidates.map((ability) => {
            const cat = CATEGORY_META[ability.category];
            return (
              <button
                key={ability.id}
                type="button"
                onClick={() => onChoose(ability.id)}
                className="flex flex-col justify-between rounded-xl border border-amber-400/60 bg-white/95 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md"
              >
                <div>
                  <span
                    className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${cat.badgeBg}`}
                  >
                    {cat.label}
                  </span>
                  <h3 className="font-serif-jp mt-2 text-base font-bold text-slate-900">
                    {ability.name}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {ability.description}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-amber-200/70 pt-2 text-[11px] font-semibold text-amber-900">
                  <span>威力 {ability.power}</span>
                  <span>消費 {ability.etherCost} / CT {ability.cooldownSec}s</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={onLater}
            className="text-xs font-medium text-slate-500 underline hover:text-slate-700"
          >
            あとで選ぶ（HUDの覚醒ボタンからいつでも開けます）
          </button>
        </div>
      </div>
    </div>
  );
}
