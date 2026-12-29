'use client';

import React, { useRef, useState } from 'react';
import { Feather, MessageCircle, Wind } from 'lucide-react';
import type { TouchInputRef } from './CelestiaWorldCanvas';

interface Props {
  touchInputRef: React.MutableRefObject<TouchInputRef>;
  hasNearbyNpc: boolean;
}

export default function TouchControlsOverlay({ touchInputRef, hasNearbyNpc }: Props) {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const maxRadius = 40;

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoy(e.clientX, e.clientY);
  };

  const updateJoy = (clientX: number, clientY: number) => {
    let dx = clientX - joyOrigin.current.x;
    let dy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    touchInputRef.current.moveX = dx / maxRadius;
    touchInputRef.current.moveY = -dy / maxRadius;
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    touchInputRef.current.moveX = 0;
    touchInputRef.current.moveY = 0;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {/* Left Virtual Analog Joystick */}
      <div
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        className="pointer-events-auto fixed bottom-24 left-3.5 flex h-24 w-24 touch-none items-center justify-center rounded-full border-2 border-amber-200/75 bg-sky-950/55 shadow-lg md:bottom-6 md:left-5 md:h-28 md:w-28"
        aria-label="移動スティック"
      >
        <div
          style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
          className="h-11 w-11 rounded-full border border-white/80 bg-gradient-to-br from-amber-200 to-amber-400 shadow-lg md:h-12 md:w-12"
        />
      </div>

      {/* Right Flight / Dash / Talk Action Orbs */}
      <div className="pointer-events-auto fixed right-3.5 bottom-24 flex touch-none flex-col items-end gap-2 md:right-5 md:bottom-6">
        {hasNearbyNpc && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchInputRef.current.interactQueued = true;
            }}
            className="celestial-btn flex h-12 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
          >
            <MessageCircle className="h-4 w-4" />
            会話
          </button>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchInputRef.current.dashQueued = true;
            }}
            className="flex h-14 w-14 flex-col items-center justify-center rounded-full border border-sky-200/80 bg-sky-900/75 text-[10px] font-bold text-white shadow-lg active:scale-95"
          >
            <Wind className="h-5 w-5 text-sky-300" />
            疾走
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchInputRef.current.jumpHeld = true;
            }}
            onPointerUp={() => {
              touchInputRef.current.jumpHeld = false;
            }}
            onPointerCancel={() => {
              touchInputRef.current.jumpHeld = false;
            }}
            onPointerLeave={() => {
              touchInputRef.current.jumpHeld = false;
            }}
            className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-amber-200 bg-gradient-to-br from-amber-400 to-amber-600 text-[11px] font-bold text-slate-950 shadow-xl active:scale-95"
          >
            <Feather className="h-5 w-5" />
            飛翔
          </button>
        </div>
      </div>
    </div>
  );
}
