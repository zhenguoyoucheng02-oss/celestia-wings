'use client';

import React from 'react';
import { ANGEL_NPCS, WORLD_ISLANDS } from '@/game/worldData';
import type { WorldTelemetry } from './CelestiaWorldCanvas';

interface Props {
  telemetry: WorldTelemetry;
  storyChapter: number;
}

export default function WorldMinimap({ telemetry, storyChapter }: Props) {
  const size = 104;
  const center = size / 2;
  const scale = 0.44;

  const toMap = (x: number, z: number) => ({
    mx: center + x * scale,
    my: center + z * scale,
  });

  const playerPt = toMap(telemetry.playerX, telemetry.playerZ);

  return (
    <div
      className="marble-panel-dark relative overflow-hidden rounded-full p-1"
      style={{ width: size, height: size }}
      aria-label="天界ミニマップ"
    >
      <svg width={size - 8} height={size - 8} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={center} cy={center} r={center - 2} fill="rgba(26, 65, 118, 0.55)" />

        {/* Floating islands */}
        {WORLD_ISLANDS.map((isl) => {
          const p = toMap(isl.center.x, isl.center.z);
          return (
            <circle
              key={isl.id}
              cx={p.mx}
              cy={p.my}
              r={Math.max(3, isl.radius * scale)}
              fill={isl.theme === 'abyssal' ? '#7c3aed' : '#86efac'}
              fillOpacity={0.7}
              stroke="#fef3c7"
              strokeWidth={0.8}
            />
          );
        })}

        {/* Angel NPCs */}
        {ANGEL_NPCS.map((npc) => {
          const p = toMap(npc.position.x, npc.position.z);
          const isObjective = npc.chapterTrigger === storyChapter;
          return (
            <circle
              key={npc.id}
              cx={p.mx}
              cy={p.my}
              r={isObjective ? 3.5 : 2.1}
              fill={isObjective ? '#fde047' : '#e0f2fe'}
              stroke="#1e3a8a"
              strokeWidth={0.7}
            />
          );
        })}

        {/* Enemies */}
        {telemetry.enemiesAlive.map((enemy) => {
          const p = toMap(enemy.x, enemy.z);
          return (
            <circle
              key={enemy.id}
              cx={p.mx}
              cy={p.my}
              r={enemy.isBoss ? 3.4 : 1.9}
              fill={enemy.isBoss ? '#fb7185' : '#f87171'}
            />
          );
        })}

        {/* Player arrow */}
        <g
          transform={`translate(${playerPt.mx}, ${playerPt.my}) rotate(${
            (-telemetry.playerYaw * 180) / Math.PI
          })`}
        >
          <polygon points="0,-5 3.4,4 -3.4,4" fill="#ffffff" stroke="#d97706" strokeWidth={1} />
        </g>
      </svg>
    </div>
  );
}
