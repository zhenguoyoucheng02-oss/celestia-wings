'use client';

import React from 'react';
import { CheckCircle2, Compass, Navigation, Sparkles, X } from 'lucide-react';
import { WORLD_ISLANDS } from '@/game/worldData';
import { SKY_SHRINES } from '@/game/worldSystems';

interface Props {
  currentIslandName: string;
  storyChapter: number;
  harmonizedShrines: readonly string[];
  onFastTravel: (islandId: string) => void;
  onClose: () => void;
}

const MAJOR_ISLANDS = WORLD_ISLANDS.filter((i) => i.theme !== 'islet');

export default function SkyMapModal({
  currentIslandName,
  storyChapter,
  harmonizedShrines,
  onFastTravel,
  onClose,
}: Props) {
  const harmonizedSet = new Set(harmonizedShrines);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/55 p-3 backdrop-blur-sm">
      <div className="marble-panel flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl text-[#17253a]">
        <div className="flex items-center justify-between border-b border-amber-600/20 px-4 py-3 sm:px-6">
          <div>
            <p className="font-display text-xs tracking-[0.2em] text-amber-700 uppercase">
              Celestial Sky Chart — Fast Travel
            </p>
            <h2 className="font-serif-jp text-lg font-bold sm:text-xl">
              天界マップ・光輪転移（ファストトラベル）
            </h2>
          </div>
          <button
            id="btn-close-skymap"
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 bg-white/85 p-2 text-slate-600 hover:bg-white"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="celestial-scroll overflow-y-auto p-4 sm:p-6">
          <p className="mb-3 text-xs text-slate-600">
            現在地: <strong className="text-slate-900">{currentIslandName}</strong> ／ 聖壇共鳴:{' '}
            <strong className="text-amber-800">
              {harmonizedShrines.length} / {SKY_SHRINES.length}
            </strong>
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {MAJOR_ISLANDS.map((island) => {
              const shrine = SKY_SHRINES.find((s) => s.islandId === island.id);
              const shrineDone = shrine ? harmonizedSet.has(shrine.id) : false;
              const isCurrent = island.name === currentIslandName;
              const isStoryTarget =
                (storyChapter === 1 && island.id === 'citadel') ||
                (storyChapter === 2 && island.id === 'waterfall') ||
                (storyChapter === 3 && island.id === 'rainbow') ||
                (storyChapter === 4 && island.id === 'crystal') ||
                (storyChapter === 5 && island.id === 'abyssal');

              return (
                <div
                  key={island.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                    isStoryTarget
                      ? 'border-amber-500 bg-amber-50/90 shadow-sm'
                      : 'border-slate-200 bg-white/85'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
                        {island.subtitle}
                      </span>
                      {isStoryTarget && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Compass className="h-3 w-3" />
                          物語目的地
                        </span>
                      )}
                      {!isStoryTarget && isCurrent && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                          現在地
                        </span>
                      )}
                    </div>

                    <h3 className="font-serif-jp mt-1 text-base font-bold text-slate-900">
                      {island.name}
                    </h3>

                    {shrine && (
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-600">
                        {shrineDone ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            <span>聖壇「{shrine.name}」共鳴済</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                            <span>未共鳴の聖壇「{shrine.name}」あり</span>
                          </>
                        )}
                      </p>
                    )}

                    {island.id === 'abyssal' && (
                      <p className="mt-1.5 text-xs font-medium text-rose-700">
                        ボス「堕天の大天使・ノクティス」鎮座
                      </p>
                    )}
                  </div>

                  <button
                    id={`btn-warp-${island.id}`}
                    type="button"
                    onClick={() => onFastTravel(island.id)}
                    className="celestial-btn mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    光輪転移で向かう
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
