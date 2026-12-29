'use client';

import React, { useMemo, useState } from 'react';
import { Check, Feather, Shuffle, Sparkles, X } from 'lucide-react';
import {
  ABILITIES,
  CATEGORY_META,
  type Ability,
  type AbilityCategory,
} from '@/game/abilities';
import type { WingStyle } from '@/game/progression';

interface Props {
  onConfirm: (playerName: string, wingStyle: WingStyle, starterIds: [string, string, string]) => void;
  onCancel: () => void;
}

const WING_OPTIONS: Array<{ id: WingStyle; label: string; swatch: string }> = [
  { id: 'seraph-white', label: '純白の熾天使', swatch: 'from-white to-amber-200' },
  { id: 'dawn-gold', label: '暁光の黄金翼', swatch: 'from-amber-100 to-amber-400' },
  { id: 'azure-sky', label: '蒼穹の天翼', swatch: 'from-sky-100 to-sky-400' },
  { id: 'prism-rose', label: '虹彩の薔薇翼', swatch: 'from-pink-100 to-rose-400' },
];

const CATEGORIES: Array<'all' | AbilityCategory> = [
  'all',
  'radiant',
  'wings',
  'aegis',
  'elemental',
  'divine',
  'seraphic',
];

export default function AbilityPickerModal({ onConfirm, onCancel }: Props) {
  const [playerName, setPlayerName] = useState('セラフィム');
  const [wingStyle, setWingStyle] = useState<WingStyle>('seraph-white');
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'rad-arrow-of-dawn',
    'wng-gale-feathers',
    'aeg-sacred-mend',
  ]);
  const [activeCategory, setActiveCategory] = useState<'all' | AbilityCategory>('all');

  const filteredAbilities = useMemo(
    () =>
      activeCategory === 'all'
        ? ABILITIES
        : ABILITIES.filter((a) => a.category === activeCategory),
    [activeCategory],
  );

  const selectedAbilities = useMemo(
    () =>
      selectedIds
        .map((id) => ABILITIES.find((a) => a.id === id))
        .filter((a): a is Ability => Boolean(a)),
    [selectedIds],
  );

  const toggleAbility = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const pickRecommendedRandom = () => {
    const pool = [...ABILITIES];
    const picked: string[] = [];
    while (picked.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0].id);
    }
    setSelectedIds(picked);
  };

  const canStart = selectedIds.length === 3;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-sky-950/45 p-2 sm:p-4 backdrop-blur-sm">
      <div className="marble-panel flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl text-[#17253a]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-600/20 px-4 py-2.5 sm:px-6 sm:py-3">
          <div>
            <p className="font-display text-xs tracking-[0.2em] text-amber-700 uppercase">
              Angel Awakening — 3 of 30 Abilities
            </p>
            <h2 className="font-serif-jp text-lg font-bold sm:text-2xl">
              天使の創造と初期能力の選択
            </h2>
          </div>
          <button
            id="btn-close-creator"
            type="button"
            onClick={onCancel}
            className="rounded-full border border-slate-300 bg-white/80 p-2 text-slate-600 hover:bg-white"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Name & Wing Customization */}
        <div className="grid grid-cols-1 gap-2.5 border-b border-amber-600/15 bg-white/55 px-4 py-2.5 sm:grid-cols-2 sm:px-6 sm:py-3">
          <div>
            <label
              htmlFor="angel-name-input"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              主人公天使の名前
            </label>
            <input
              id="angel-name-input"
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="セラフィム"
              className="w-full rounded-xl border border-amber-700/25 bg-white/90 px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-300/40"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">翼の輝き</span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {WING_OPTIONS.map((w) => {
                const active = wingStyle === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setWingStyle(w.id)}
                    className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left text-xs font-medium transition ${
                      active
                        ? 'border-amber-500 bg-amber-50 text-amber-950 shadow-sm'
                        : 'border-slate-200 bg-white/75 text-slate-600 hover:bg-white'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full bg-gradient-to-br ${w.swatch} border border-amber-700/30`}
                    />
                    <span className="truncate">{w.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Category filter bar */}
        <div className="flex items-center justify-between gap-2 border-b border-amber-600/15 px-4 py-2.5 sm:px-6">
          <div className="celestial-scroll flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORIES.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#17253a] text-amber-100 shadow-sm'
                      : 'bg-white/75 text-slate-600 hover:bg-white'
                  }`}
                >
                  {cat === 'all' ? '全30種' : `${CATEGORY_META[cat].label} (5)`}
                </button>
              );
            })}
          </div>
          <button
            id="btn-random-abilities"
            type="button"
            onClick={pickRecommendedRandom}
            className="flex shrink-0 items-center gap-1 rounded-full border border-amber-600/30 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ランダム3択</span>
          </button>
        </div>

        {/* 30-Ability Grid */}
        <div className="celestial-scroll flex-1 overflow-y-auto px-4 py-3 sm:px-6">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredAbilities.map((ability) => {
              const pickedIndex = selectedIds.indexOf(ability.id);
              const isSelected = pickedIndex !== -1;
              const catMeta = CATEGORY_META[ability.category];

              return (
                <button
                  key={ability.id}
                  id={`pick-${ability.id}`}
                  type="button"
                  onClick={() => toggleAbility(ability.id)}
                  className={`group relative flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-amber-500 bg-amber-50/95 shadow-md ring-2 ring-amber-400/50'
                      : 'border-slate-200/90 bg-white/80 hover:border-amber-400/60 hover:bg-white'
                  }`}
                >
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${catMeta.badgeBg}`}
                      >
                        {catMeta.label}
                      </span>
                      {isSelected ? (
                        <span className="flex items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Check className="h-3 w-3" />
                          枠{pickedIndex + 1}
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400">
                          威力 {ability.power}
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

                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/70 pt-2 text-[11px] text-slate-500">
                    <span>消費エーテル: {ability.etherCost}</span>
                    <span>CT: {ability.cooldownSec}秒</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer with Selected 3 Slots & Confirm */}
        <div className="flex flex-col gap-3 border-t border-amber-600/20 bg-white/85 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700">
              初期能力 ({selectedIds.length}/3):
            </span>
            {[0, 1, 2].map((slot) => {
              const ab = selectedAbilities[slot];
              return (
                <span
                  key={slot}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    ab
                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                      : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'
                  }`}
                >
                  <Sparkles className="h-3 w-3 text-amber-600" />
                  {ab ? ab.name : `枠${slot + 1} 未選択`}
                </span>
              );
            })}
          </div>

          <button
            id="btn-start-world"
            type="button"
            disabled={!canStart}
            onClick={() => {
              if (canStart) {
                onConfirm(playerName, wingStyle, [
                  selectedIds[0],
                  selectedIds[1],
                  selectedIds[2],
                ]);
              }
            }}
            className="celestial-btn flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold"
          >
            <Feather className="h-4 w-4" />
            この3つの能力で天界へ旅立つ
          </button>
        </div>
      </div>
    </div>
  );
}
