'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture,
  BookOpen,
  Compass,
  Eye,
  EyeOff,
  Feather,
  Gamepad2,
  HelpCircle,
  Home,
  Keyboard,
  Map as MapIcon,
  MessageCircle,
  Smartphone,
  Sparkles,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import CelestiaWorldCanvas, {
  type CombatHitEvent,
  type PendingCastCommand,
  type PendingWarpCommand,
  type TouchInputRef,
  type WorldTelemetry,
} from './CelestiaWorldCanvas';
import AbilityPickerModal from './AbilityPickerModal';
import { AwakeningModal, GrimoireModal } from './GrimoireModal';
import TouchControlsOverlay from './TouchControlsOverlay';
import WorldMinimap from './WorldMinimap';
import SkyMapModal from './SkyMapModal';
import HelpModal from './HelpModal';
import { ABILITIES, CATEGORY_META, getAbilityById } from '@/game/abilities';
import { getControlHints } from '@/game/inputMap';
import {
  advanceStoryChapter,
  castAbility,
  createInitialState,
  deserializeState,
  equipAbility,
  getUnlockCandidates,
  recordEnemyDefeat,
  regenerateResources,
  serializeState,
  unlockAbility,
  type GameProgressState,
  type WingStyle,
} from '@/game/progression';
import { STORY_CHAPTERS, type AngelNpcDef, type EnemyTemplate } from '@/game/worldData';
import {
  SKY_MOODS,
  getFastTravelTarget,
  getNextSkyMood,
  harmonizeShrine,
  type SkyMoodId,
  type SkyShrineDef,
} from '@/game/worldSystems';
import { celestialAudio } from '@/game/soundFx';
import {
  QUALITY_PROFILES,
  detectTouchOrTabletDevice,
  type GraphicsQuality,
} from '@/game/visualPipeline';

const SAVE_STORAGE_KEY = 'celestia_wings_save_v1';

const INITIAL_TELEMETRY: WorldTelemetry = {
  playerX: 0,
  playerY: 0,
  playerZ: 22,
  playerYaw: Math.PI,
  isFlying: false,
  currentIslandName: '白銀の王都セレスティア',
  nearbyNpc: null,
  nearbyShrine: null,
  targetEnemy: null,
  activeBuffLabel: null,
  enemiesAlive: [],
  controlScheme: 'pc',
  gamepadName: null,
  fps: 60,
};

interface DialogueState {
  npc: AngelNpcDef;
  lines: string[];
  lineIndex: number;
  completesChapter?: number;
}

export default function CelestiaGame() {
  const [screen, setScreen] = useState<'title' | 'creator' | 'play'>('title');
  const [savedState, setSavedState] = useState<GameProgressState | null>(null);
  const [gameState, setGameState] = useState<GameProgressState | null>(null);
  const [telemetry, setTelemetry] = useState<WorldTelemetry>(INITIAL_TELEMETRY);
  const [skyMood, setSkyMood] = useState<SkyMoodId>('noon');
  const [quality, setQuality] = useState<GraphicsQuality>(() => {
    const envQ = process.env.NEXT_PUBLIC_DEFAULT_GRAPHICS;
    if (envQ === 'high' || envQ === 'medium' || envQ === 'low') return envQ;
    return 'high';
  });
  const [pendingCast, setPendingCast] = useState<PendingCastCommand | null>(null);
  const [pendingWarp, setPendingWarp] = useState<PendingWarpCommand | null>(null);
  const [hitBanner, setHitBanner] = useState<CombatHitEvent | null>(null);
  const [grimoireOpen, setGrimoireOpen] = useState(false);
  const [skyMapOpen, setSkyMapOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [awakeningOpen, setAwakeningOpen] = useState(false);
  const [awakeningSource, setAwakeningSource] = useState<{
    type: 'story' | 'enemy';
    label: string;
  }>({ type: 'story', label: '物語の進行' });
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [proHud, setProHud] = useState(false);
  const [questExpanded, setQuestExpanded] = useState(false);
  const [dofEnabled, setDofEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('celestia_dof_enabled') !== 'false';
  });
  const [nowTick, setNowTick] = useState(0);

  const castNonceRef = useRef(0);
  const warpNonceRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchInputRef = useRef<TouchInputRef>({
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    jumpHeld: false,
    dashQueued: false,
    interactQueued: false,
    abilityQueued: [false, false, false],
  });

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  // Load saved game & detect touch device on mount (async microtask avoids cascading render lint)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (detectTouchOrTabletDevice()) {
        setShowTouchPad(true);
        const envQ = process.env.NEXT_PUBLIC_DEFAULT_GRAPHICS;
        if (envQ !== 'high' && envQ !== 'medium' && envQ !== 'low') {
          setQuality('medium');
        }
      }
      try {
        const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
        if (raw) {
          const parsed = deserializeState(raw);
          if (parsed) setSavedState(parsed);
        }
      } catch {
        // Ignore storage access errors cleanly
      }
    });
    return () => {
      cancelled = true;
      celestialAudio.stopBgm();
    };
  }, []);

  // Auto-save whenever gameState updates
  useEffect(() => {
    if (!gameState || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(SAVE_STORAGE_KEY, serializeState(gameState));
    } catch {
      // Ignore storage quota errors
    }
  }, [gameState]);

  const resumableSave = gameState ?? savedState;
  const anyModalOpen = grimoireOpen || skyMapOpen || helpOpen || awakeningOpen || Boolean(dialogue);

  // Toggle Pro HUD / Immersion Mode with KeyH
  useEffect(() => {
    if (screen !== 'play') return;
    const onKey = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyH') {
        setProHud((prev) => {
          const next = !prev;
          showToast(next ? 'Pro HUD（没入モード）オン — [H]で復元' : '標準HUDへ戻しました');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, anyModalOpen, showToast]);

  // Passive HP / Ether regeneration & cooldown UI tick
  useEffect(() => {
    if (screen !== 'play') return;
    const interval = setInterval(() => {
      setNowTick(Date.now());
      if (!anyModalOpen) {
        setGameState((prev) => (prev ? regenerateResources(prev, 0.25) : prev));
      }
    }, 250);
    return () => clearInterval(interval);
  }, [screen, anyModalOpen]);

  const handleConfirmCreator = (
    playerName: string,
    wingStyle: WingStyle,
    starterIds: [string, string, string],
  ) => {
    const initial = createInitialState(playerName, starterIds, wingStyle);
    setGameState(initial);
    setScreen('play');
    celestialAudio.startBgm();
    celestialAudio.playAwakening();
    showToast(`天使「${initial.playerName}」が白銀の王都へ降り立ちました！`);
  };

  const handleContinueSave = () => {
    if (!resumableSave) return;
    setGameState(resumableSave);
    setScreen('play');
    celestialAudio.startBgm();
    showToast(`「${resumableSave.playerName}」の冒険を再開しました`);
  };

  const handleCastSlot = useCallback(
    (slotIndex: number) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const result = castAbility(prev, slotIndex, Date.now());
        if (!result.ok) {
          if (result.reason === 'INSUFFICIENT_ETHER') {
            showToast('エーテルが不足しています（時間経過またはスカイリング通過で回復）');
          }
          return prev;
        }
        castNonceRef.current += 1;
        setPendingCast({ nonce: castNonceRef.current, effect: result.effect });
        return result.state;
      });
    },
    [showToast],
  );

  const handleInteractNpc = useCallback(
    (npc: AngelNpcDef) => {
      if (!gameState) return;
      const isQuestActive = npc.chapterTrigger === gameState.storyChapter;
      const isQuestDone =
        npc.chapterTrigger !== undefined && gameState.storyChapter > npc.chapterTrigger;

      const lines = isQuestActive
        ? npc.dialogues.questActive ?? npc.dialogues.default
        : isQuestDone
          ? npc.dialogues.questComplete ?? npc.dialogues.default
          : npc.dialogues.default;

      const completesChapter =
        isQuestActive && (npc.chapterTrigger === 1 || npc.chapterTrigger === 3 || npc.chapterTrigger === 4)
          ? npc.chapterTrigger
          : undefined;

      setDialogue({ npc, lines, lineIndex: 0, completesChapter });
    },
    [gameState],
  );

  const handleInteractShrine = useCallback(
    (shrine: SkyShrineDef) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = harmonizeShrine(prev.harmonizedShrines, shrine.id);
        if (!res.ok || !res.shrine) return prev;

        if (!res.newlyHarmonized) {
          showToast(`【${res.shrine.name}】${res.shrine.lore}`);
          return prev;
        }

        celestialAudio.playShrine();
        const lockedRemaining = ABILITIES.length - prev.unlockedIds.length;
        const nextPending = Math.min(lockedRemaining, prev.pendingAwakenings + 1);
        const earned = nextPending > prev.pendingAwakenings;
        if (earned) {
          setAwakeningSource({ type: 'story', label: `${res.shrine.name}の共鳴` });
          setAwakeningOpen(true);
        }
        showToast(`聖壇「${res.shrine.name}」と共鳴！${res.shrine.lore}`);

        return {
          ...prev,
          hp: prev.maxHp,
          ether: prev.maxEther,
          essence: prev.essence + res.shrine.essenceReward,
          harmonizedShrines: res.nextDiscoveredIds,
          pendingAwakenings: nextPending,
        };
      });
    },
    [showToast],
  );

  const handleSkyRingBoost = useCallback(
    (etherGain: number) => {
      setGameState((prev) =>
        prev ? { ...prev, ether: Math.min(prev.maxEther, prev.ether + etherGain) } : prev,
      );
      showToast(`黄金のスカイリング通過！迅風ブースト＆エーテル +${etherGain}`);
    },
    [showToast],
  );

  const handleCombatHit = useCallback((event: CombatHitEvent) => {
    setHitBanner(event);
    if (hitTimerRef.current) clearTimeout(hitTimerRef.current);
    hitTimerRef.current = setTimeout(() => setHitBanner(null), 900);
  }, []);

  const handleFastTravel = (islandId: string) => {
    const target = getFastTravelTarget(islandId);
    if (!target) return;
    warpNonceRef.current += 1;
    setPendingWarp({ nonce: warpNonceRef.current, target });
    setSkyMapOpen(false);
    showToast(`光輪転移で「${target.name}」へ到着しました`);
  };

  const handleAdvanceDialogue = () => {
    if (!dialogue) return;
    if (dialogue.lineIndex + 1 < dialogue.lines.length) {
      setDialogue({ ...dialogue, lineIndex: dialogue.lineIndex + 1 });
      return;
    }

    const chapterToComplete = dialogue.completesChapter;
    const npcName = dialogue.npc.name;
    setDialogue(null);

    if (chapterToComplete && gameState) {
      const result = advanceStoryChapter(gameState, chapterToComplete, 1);
      setGameState(result.state);
      if (result.awakenedEarned > 0) {
        celestialAudio.playAwakening();
        setAwakeningSource({
          type: 'story',
          label: `第${chapterToComplete}章クリア（${npcName}の祝福）`,
        });
        setAwakeningOpen(true);
      } else {
        showToast(`第${chapterToComplete}章をクリアしました！`);
      }
    }
  };

  const handleEnemyDefeated = useCallback(
    (enemy: EnemyTemplate) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const result = recordEnemyDefeat(prev, enemy.essenceReward, Boolean(enemy.isBoss));
        if (result.awakenedEarned > 0) {
          setAwakeningSource({
            type: 'enemy',
            label: enemy.isBoss
              ? `ボス「${enemy.name}」浄化報酬`
              : `「${enemy.name}」浄化による覚醒`,
          });
          setAwakeningOpen(true);
        }
        if (result.chapterAdvanced) {
          showToast(
            enemy.isBoss
              ? '最終章クリア！堕天の大天使ノクティスを浄化しました！'
              : `「${enemy.name}」を浄化！ストーリーが次章へ進行しました！`,
          );
        } else {
          showToast(`「${enemy.name}」を浄化（聖光エーテル +${enemy.essenceReward}）`);
        }
        return result.state;
      });
    },
    [showToast],
  );

  const handlePlayerDamaged = useCallback(
    (amount: number) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const nextHp = prev.hp - amount;
        if (nextHp <= 0) {
          showToast('翼の光が弱まりました…王都の加護でHP・エーテルが全回復しました！');
          return { ...prev, hp: prev.maxHp, ether: prev.maxEther };
        }
        return { ...prev, hp: nextHp };
      });
    },
    [showToast],
  );

  const handleChooseAwakening = (abilityId: string) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = unlockAbility(prev, abilityId, awakeningSource.type);
      const ab = getAbilityById(abilityId);
      showToast(`新能力「${ab?.name ?? abilityId}」を覚醒しました！（能力図鑑から装備可能）`);
      if (next.pendingAwakenings <= 0 || next.unlockedIds.length >= ABILITIES.length) {
        setAwakeningOpen(false);
      }
      return next;
    });
    celestialAudio.playAwakening();
  };

  const handleEquip = (slotIndex: number, abilityId: string) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = equipAbility(prev, slotIndex, abilityId);
      const ab = getAbilityById(abilityId);
      showToast(`枠${slotIndex + 1}に「${ab?.name ?? abilityId}」を装備しました`);
      return next;
    });
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    celestialAudio.setMuted(next);
  };

  const cycleSkyMood = () => {
    const next = getNextSkyMood(skyMood);
    setSkyMood(next);
    showToast(`空の情景を「${SKY_MOODS[next].label}」へ切り替えました`);
  };

  const cycleQuality = () => {
    const order: GraphicsQuality[] = ['high', 'medium', 'low'];
    const next = order[(order.indexOf(quality) + 1) % order.length];
    setQuality(next);
    showToast(`描画品質を「${QUALITY_PROFILES[next].label}」へ切り替えました`);
  };

  const currentChapter = useMemo(() => {
    if (!gameState) return STORY_CHAPTERS[0];
    return STORY_CHAPTERS.find((c) => c.chapter === gameState.storyChapter) ?? null;
  }, [gameState]);

  const awakeningCandidates = useMemo(() => {
    if (!gameState) return [];
    return getUnlockCandidates(
      gameState,
      3,
      gameState.unlockedIds.length * 3 + gameState.enemiesDefeated,
    );
  }, [gameState]);

  const hints = useMemo(() => getControlHints(telemetry.controlScheme), [telemetry.controlScheme]);
  const debugHudEnabled = process.env.NEXT_PUBLIC_ENABLE_DEBUG_HUD === 'true';
  const appTitle = process.env.NEXT_PUBLIC_APP_NAME || 'CELESTIA WINGS';

  return (
    <main className="relative h-dvh w-screen overflow-hidden">
      {/* Live 3D Celestial Open World */}
      <CelestiaWorldCanvas
        mode={screen === 'play' ? 'play' : 'showcase'}
        wingStyle={gameState?.wingStyle ?? 'seraph-white'}
        skyMood={skyMood}
        quality={quality}
        dofEnabled={dofEnabled}
        storyChapter={gameState?.storyChapter ?? 1}
        harmonizedShrines={gameState?.harmonizedShrines ?? []}
        paused={anyModalOpen}
        touchInputRef={touchInputRef}
        pendingCast={pendingCast}
        pendingWarp={pendingWarp}
        onRequestCastSlot={handleCastSlot}
        onInteractNpc={handleInteractNpc}
        onInteractShrine={handleInteractShrine}
        onSkyRingBoost={handleSkyRingBoost}
        onEnemyDefeated={handleEnemyDefeated}
        onCombatHit={handleCombatHit}
        onPlayerDamaged={handlePlayerDamaged}
        onToggleGrimoire={() => setGrimoireOpen((v) => !v)}
        onToggleSkyMap={() => setSkyMapOpen((v) => !v)}
        onTelemetry={setTelemetry}
      />

      {/* TITLE SCREEN */}
      {screen === 'title' && (
        <div className="relative z-20 flex h-full w-full flex-col items-center justify-between px-4 py-8 sm:py-12">
          <div className="flex items-center gap-2">
            <div className="marble-panel-dark rounded-full px-4 py-1.5 text-center text-xs font-semibold tracking-[0.22em] text-amber-200 uppercase">
              Celestial Open-World Action RPG
            </div>
            <button
              id="btn-title-skymood"
              type="button"
              onClick={cycleSkyMood}
              className="marble-panel-dark flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-amber-100 hover:border-amber-300"
              title="空の時刻切替"
            >
              <Sun className="h-3.5 w-3.5 text-amber-300" />
              <span>{SKY_MOODS[skyMood].label}</span>
            </button>
          </div>

          <div className="marble-panel animate-float-slow w-full max-w-xl rounded-3xl px-6 py-7 text-center sm:px-10 sm:py-9">
            <p className="font-display text-xs font-semibold tracking-[0.3em] text-amber-700 uppercase">
              白亜と雲海の天使界オープンワールド
            </p>
            <h1 className="font-display mt-2 text-3xl font-bold tracking-[0.08em] text-[#17253a] sm:text-5xl">
              {appTitle}
            </h1>
            <p className="font-serif-jp mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              雲海の上に浮かぶ白亜の大聖堂、蒼滝の石橋、虹の聖域を翼で翔けろ。
              <br className="hidden sm:inline" />
              30種の天使能力から初期3つを選び、物語と浄化の戦いで全能力へ覚醒せよ。
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <button
                id="btn-new-journey"
                type="button"
                onClick={() => setScreen('creator')}
                className="celestial-btn flex items-center justify-center gap-2 rounded-2xl px-7 py-3.5 text-sm font-bold sm:text-base"
              >
                <Feather className="h-5 w-5" />
                新しく旅立つ（30種から3能力選択）
              </button>

              {resumableSave && (
                <button
                  id="btn-continue-journey"
                  type="button"
                  onClick={handleContinueSave}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-amber-700/35 bg-white/90 px-6 py-3.5 text-sm font-bold text-slate-800 shadow-sm transition hover:bg-white"
                >
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  続きから（{resumableSave.playerName}・{resumableSave.unlockedIds.length}/30）
                </button>
              )}
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2 border-t border-amber-600/20 pt-4 text-[11px] font-medium text-slate-600 sm:text-xs">
              <div className="flex flex-col items-center gap-1">
                <Gamepad2 className="h-4 w-4 text-amber-700" />
                <span>PS5 DualSense対応</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <Keyboard className="h-4 w-4 text-amber-700" />
                <span>PC キーボード/マウス</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <Smartphone className="h-4 w-4 text-amber-700" />
                <span>スマホ・タブレット</span>
              </div>
            </div>
          </div>

          <p className="rounded-full bg-sky-950/55 px-4 py-1.5 text-[11px] text-sky-100 backdrop-blur-md">
            PS5コントローラーを接続すると自動的に × ○ △ □ L1 R1 操作へ切り替わります
          </p>
        </div>
      )}

      {/* CHARACTER & 3-OF-30 ABILITY CREATOR */}
      {screen === 'creator' && (
        <AbilityPickerModal
          onConfirm={handleConfirmCreator}
          onCancel={() => setScreen('title')}
        />
      )}

      {/* ACTIVE GAMEPLAY HUD */}
      {screen === 'play' && gameState && (
        <>
          {/* Top Bar */}
          <div className="safe-hud-top pointer-events-none fixed top-0 right-0 left-0 z-30 flex items-start justify-between gap-2 p-2.5 sm:p-3.5">
            {/* Top-Left: Compact Zelda Status Pill & Collapsible Quest Whisper */}
            <div className="pointer-events-auto flex w-44 flex-col gap-1.5 sm:w-52">
              <div className="marble-panel-dark rounded-2xl px-2.5 py-2 text-white">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1">
                    <Feather className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="font-serif-jp truncate whitespace-nowrap text-xs font-bold">
                      {gameState.playerName}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                      Lv.{gameState.level}
                    </span>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold text-sky-200">
                    {gameState.unlockedIds.length}/30
                  </span>
                </div>

                {/* Slim Glowing HP Bar */}
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="w-4 text-[9px] font-bold text-emerald-300">HP</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/75">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-200"
                      style={{ width: `${Math.min(100, (gameState.hp / gameState.maxHp) * 100)}%` }}
                    />
                  </div>
                  <span className="w-7 text-right font-mono text-[9px] text-emerald-200">
                    {Math.ceil(gameState.hp)}
                  </span>
                </div>

                {/* Slim Glowing Ether Bar */}
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="w-4 text-[9px] font-bold text-sky-300">MP</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/75">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-200 transition-all duration-200"
                      style={{
                        width: `${Math.min(100, (gameState.ether / gameState.maxEther) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="w-7 text-right font-mono text-[9px] text-sky-200">
                    {Math.floor(gameState.ether)}
                  </span>
                </div>

                {telemetry.activeBuffLabel && (
                  <p className="mt-1 truncate text-[9px] font-semibold text-amber-200">
                    {telemetry.activeBuffLabel}
                  </p>
                )}

                {gameState.unlockedIds.length >= ABILITIES.length && (
                  <p className="mt-1 flex items-center gap-1 text-[9px] font-bold text-amber-300">
                    <Trophy className="h-3 w-3" />
                    全30天使能力達成！
                  </p>
                )}
              </div>

              {/* Collapsible 1-Line Quest Whisper (hidden in Pro HUD) */}
              {!proHud && (
                <button
                  type="button"
                  onClick={() => setQuestExpanded((v) => !v)}
                  className="marble-panel max-w-[13.5rem] rounded-xl px-2.5 py-1.5 text-left text-[11px] text-slate-800 transition hover:bg-white sm:max-w-[16rem]"
                  title="クリックで目的の詳細を表示/折りたたみ"
                >
                  <div className="flex items-center gap-1 text-[10px] font-bold text-amber-800">
                    <Compass className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {currentChapter ? currentChapter.title : '自由探索・全30能力覚醒'}
                    </span>
                  </div>
                  {questExpanded && (
                    <p className="mt-1 text-[10px] leading-snug text-slate-700">
                      {currentChapter
                        ? currentChapter.objective
                        : `聖壇や敵浄化で残り ${
                            ABILITIES.length - gameState.unlockedIds.length
                          } 種の能力を解放しましょう！`}
                    </p>
                  )}
                </button>
              )}

              {/* Pending Awakening Button */}
              {gameState.pendingAwakenings > 0 && awakeningCandidates.length > 0 && (
                <button
                  id="btn-open-awakening"
                  type="button"
                  onClick={() => setAwakeningOpen(true)}
                  className="celestial-btn flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  能力覚醒（{gameState.pendingAwakenings}）
                </button>
              )}
            </div>

            {/* Top-Center: Location & Enemy / Boss Bar */}
            <div className="hidden flex-col items-center gap-2 xl:flex">
              <div className="marble-panel-dark rounded-full px-4 py-1.5 text-xs font-semibold text-amber-100 whitespace-nowrap">
                {telemetry.currentIslandName} {telemetry.isFlying ? '・飛翔中' : ''}
              </div>

              {telemetry.targetEnemy && (
                <div className="marble-panel-dark w-80 rounded-2xl px-4 py-2 text-center text-white">
                  <p className="text-[10px] font-bold tracking-wider text-rose-300 uppercase">
                    {telemetry.targetEnemy.bossPhaseLabel ?? telemetry.targetEnemy.title}
                  </p>
                  <p className="font-serif-jp text-sm font-bold">{telemetry.targetEnemy.name}</p>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-950/80">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-150"
                      style={{
                        width: `${Math.max(
                          0,
                          (telemetry.targetEnemy.hp / telemetry.targetEnemy.maxHp) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Top-Right: Minimap & Utility Controls */}
            <div
              className={`pointer-events-auto flex flex-col items-end gap-2 transition-opacity duration-300 ${
                proHud
                  ? 'opacity-55 hover:opacity-100'
                  : telemetry.isFlying
                    ? 'opacity-75 hover:opacity-100'
                    : 'opacity-100'
              }`}
            >
              <div className="flex flex-wrap justify-end gap-1.5">
                <button
                  id="btn-toggle-hud"
                  type="button"
                  onClick={() => setProHud((v) => !v)}
                  className={`rounded-xl border p-2 transition ${
                    proHud
                      ? 'border-amber-400 bg-amber-100 text-amber-950'
                      : 'marble-panel text-slate-700 hover:bg-white'
                  }`}
                  title="Pro HUD（没入モード）切替 [H]"
                  aria-label="HUD表示切替"
                >
                  {proHud ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>

                <button
                  id="btn-open-grimoire"
                  type="button"
                  onClick={() => setGrimoireOpen(true)}
                  className="marble-panel flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 hover:bg-white"
                  title="能力図鑑・装備"
                >
                  <BookOpen className="h-4 w-4 text-amber-700" />
                  <span className="hidden sm:inline">能力図鑑</span>
                  <span>
                    {gameState.unlockedIds.length}/{ABILITIES.length}
                  </span>
                </button>

                <button
                  id="btn-open-skymap"
                  type="button"
                  onClick={() => setSkyMapOpen(true)}
                  className="marble-panel rounded-xl p-2 text-slate-700 hover:bg-white"
                  title="天界マップ・光輪転移"
                  aria-label="天界マップ"
                >
                  <MapIcon className="h-4 w-4 text-sky-700" />
                </button>

                <button
                  id="btn-cycle-skymood"
                  type="button"
                  onClick={cycleSkyMood}
                  className="marble-panel rounded-xl p-2 text-slate-700 hover:bg-white"
                  title={`空の情景切替（現在: ${SKY_MOODS[skyMood].label}）`}
                  aria-label="空の情景切替"
                >
                  <Sun className="h-4 w-4 text-amber-600" />
                </button>

                <button
                  id="btn-cycle-quality"
                  type="button"
                  onClick={cycleQuality}
                  className="marble-panel rounded-xl px-2 py-2 text-[11px] font-bold text-amber-900 hover:bg-white"
                  title="描画品質切替（高画質／標準／軽量）"
                >
                  {QUALITY_PROFILES[quality].label}
                </button>

                <button
                  id="btn-toggle-dof"
                  type="button"
                  onClick={() => {
                    setDofEnabled((prev) => {
                      const next = !prev;
                      if (typeof window !== 'undefined') {
                        window.localStorage.setItem('celestia_dof_enabled', String(next));
                      }
                      showToast(next ? '被写界深度（DoF）: オン' : '被写界深度（DoF）: オフ');
                      return next;
                    });
                  }}
                  className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                    dofEnabled
                      ? 'border-sky-400/80 bg-sky-50/90 text-sky-900'
                      : 'marble-panel text-slate-500 hover:bg-white'
                  }`}
                  title={`被写界深度（DoF）切替（現在: ${dofEnabled ? 'オン' : 'オフ'}）`}
                  aria-label="被写界深度切替"
                >
                  <span className="flex items-center gap-1">
                    <Aperture className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">DoF</span>
                  </span>
                </button>

                <button
                  id="btn-toggle-touch"
                  type="button"
                  onClick={() => setShowTouchPad((v) => !v)}
                  className={`rounded-xl border p-2 transition ${
                    showTouchPad
                      ? 'border-amber-400 bg-amber-100 text-amber-950'
                      : 'marble-panel text-slate-700 hover:bg-white'
                  }`}
                  title="スマホ用タッチ操作の表示切替"
                  aria-label="タッチ操作切替"
                >
                  <Smartphone className="h-4 w-4" />
                </button>

                <button
                  id="btn-toggle-audio"
                  type="button"
                  onClick={toggleMute}
                  className="marble-panel rounded-xl p-2 text-slate-700 hover:bg-white"
                  title="BGM・効果音オン/オフ"
                  aria-label="音声切替"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>

                <button
                  id="btn-open-help"
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  className="marble-panel rounded-xl p-2 text-slate-700 hover:bg-white"
                  title="操作ガイド"
                  aria-label="操作ガイド"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>

                <button
                  id="btn-return-title"
                  type="button"
                  onClick={() => {
                    celestialAudio.stopBgm();
                    setScreen('title');
                  }}
                  className="marble-panel rounded-xl p-2 text-slate-700 hover:bg-white"
                  title="タイトルへ戻る"
                  aria-label="タイトルへ戻る"
                >
                  <Home className="h-4 w-4" />
                </button>
              </div>

              {!proHud && (
                <button
                  type="button"
                  onClick={() => setSkyMapOpen(true)}
                  className="hidden cursor-pointer rounded-full transition hover:scale-105 sm:block"
                  title="クリックして天界マップ（光輪転移）を開く"
                >
                  <WorldMinimap telemetry={telemetry} storyChapter={gameState.storyChapter} />
                </button>
              )}

              {telemetry.gamepadName && (
                <div className="marble-panel-dark flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold text-amber-200">
                  <Gamepad2 className="h-3.5 w-3.5" />
                  <span>PS5 / Gamepad 接続中</span>
                </div>
              )}

              {debugHudEnabled && (
                <div className="rounded-lg bg-slate-950/75 px-2 py-1 font-mono text-[10px] text-emerald-300">
                  {telemetry.fps} FPS | X:{telemetry.playerX.toFixed(1)} Y:
                  {telemetry.playerY.toFixed(1)} Z:{telemetry.playerZ.toFixed(1)}
                </div>
              )}
            </div>
          </div>

          {/* Floating Combat Hit Feedback */}
          {hitBanner && (
            <div className="pointer-events-none fixed top-1/3 left-1/2 z-30 -translate-x-1/2 text-center">
              <div className="rounded-full bg-amber-500/90 px-4 py-1 text-base font-extrabold text-white shadow-lg">
                -{hitBanner.amount} 聖光ダメージ！
              </div>
            </div>
          )}

          {/* Mobile & Tablet Enemy Bar */}
          {telemetry.targetEnemy && (
            <div className="pointer-events-none fixed top-36 left-1/2 z-20 w-60 -translate-x-1/2 xl:hidden">
              <div className="marble-panel-dark rounded-xl px-3 py-1.5 text-center text-white">
                <p className="font-serif-jp text-xs font-bold">{telemetry.targetEnemy.name}</p>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-950/80">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400"
                    style={{
                      width: `${Math.max(
                        0,
                        (telemetry.targetEnemy.hp / telemetry.targetEnemy.maxHp) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* NPC or Shrine Interact Prompt */}
          {(telemetry.nearbyNpc || telemetry.nearbyShrine) && !anyModalOpen && (
            <div className="fixed bottom-36 left-1/2 z-30 -translate-x-1/2 md:bottom-28">
              {telemetry.nearbyNpc ? (
                <button
                  id="btn-talk-npc"
                  type="button"
                  onClick={() => {
                    if (telemetry.nearbyNpc) handleInteractNpc(telemetry.nearbyNpc);
                  }}
                  className="celestial-btn flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold sm:text-sm"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>
                    [{hints.interact}] {telemetry.nearbyNpc.name}と話す
                  </span>
                </button>
              ) : telemetry.nearbyShrine ? (
                <button
                  id="btn-pray-shrine"
                  type="button"
                  onClick={() => {
                    if (telemetry.nearbyShrine) handleInteractShrine(telemetry.nearbyShrine);
                  }}
                  className="celestial-btn flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold sm:text-sm"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    [{hints.interact}] {telemetry.nearbyShrine.name}に祈る
                  </span>
                </button>
              ) : null}
            </div>
          )}

          {/* Toast Notification */}
          {toast && (
            <div className="pointer-events-none fixed top-24 left-1/2 z-40 w-[92vw] max-w-lg -translate-x-1/2 px-2">
              <div className="marble-panel rounded-2xl px-4 py-2 text-center text-xs font-bold text-slate-900 shadow-lg sm:text-sm">
                {toast}
              </div>
            </div>
          )}

          {/* Smartphone / Tablet Touch Controls */}
          {showTouchPad && !anyModalOpen && (
            <TouchControlsOverlay
              touchInputRef={touchInputRef}
              hasNearbyNpc={Boolean(telemetry.nearbyNpc || telemetry.nearbyShrine)}
            />
          )}

          {/* Contextual Circular Zelda Wing / Climb Vigor Ring (appears ONLY while active/depleting!) */}
          {!anyModalOpen &&
            ((telemetry.vigor ?? 1) < 0.985 ||
              telemetry.locomotionMode === 'climb' ||
              telemetry.locomotionMode === 'slide') && (() => {
              const v = Math.max(0, Math.min(1, telemetry.vigor ?? 1));
              const radius = 17;
              const circ = 2 * Math.PI * radius;
              const dashOffset = circ * (1 - v);
              const low = v < 0.28;
              return (
                <div
                  className="pointer-events-none fixed top-[42%] left-[58%] z-20 flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/35"
                  aria-label="翼・登攀バイガー"
                >
                  <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44">
                    <circle
                      cx="22"
                      cy="22"
                      r={radius}
                      fill="none"
                      stroke="rgba(15,23,42,0.55)"
                      strokeWidth="4.5"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r={radius}
                      fill="none"
                      stroke={low ? '#fb7185' : '#34d399'}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                  <Feather
                    className={`absolute h-3.5 w-3.5 ${low ? 'text-rose-300' : 'text-emerald-200'}`}
                  />
                </div>
              );
            })()}

          {/* Bottom Ability Hotbar (3 Equipped Slots) & Control Bar */}
          <div
            className={`safe-hud-bottom pointer-events-none fixed right-0 bottom-0 left-0 z-30 flex flex-col items-center gap-1.5 p-2.5 sm:p-4 transition-opacity duration-300 ${
              proHud ? 'opacity-65 hover:opacity-100' : 'opacity-100'
            }`}
          >
            <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5">
              {gameState.equippedSlots.map((abilityId, slotIdx) => {
                const ability = getAbilityById(abilityId);
                if (!ability) return null;
                const cdEnd = gameState.cooldownEndsAt[abilityId] ?? 0;
                const remainingSec = Math.max(0, (cdEnd - nowTick) / 1000);
                const onCooldown = remainingSec > 0.05;
                const noEther = gameState.ether < ability.etherCost;
                const keyLabel =
                  slotIdx === 0
                    ? hints.ability1
                    : slotIdx === 1
                      ? hints.ability2
                      : hints.ability3;
                const cat = CATEGORY_META[ability.category];

                return (
                  <button
                    key={abilityId}
                    id={`btn-cast-slot-${slotIdx}`}
                    type="button"
                    onClick={() => handleCastSlot(slotIdx)}
                    className={`marble-panel-dark relative flex w-[6.4rem] flex-col items-start overflow-hidden rounded-2xl px-2.5 py-2 text-left text-white transition active:scale-95 sm:w-28 sm:px-3 md:w-32 lg:w-40 ${
                      onCooldown || noEther ? 'opacity-65' : 'hover:border-amber-300'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="whitespace-nowrap rounded-md bg-amber-400/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        {keyLabel}
                      </span>
                      <span className="whitespace-nowrap text-[10px] font-semibold text-sky-200">
                        MP {ability.etherCost}
                      </span>
                    </div>
                    <p className="font-serif-jp mt-1 w-full truncate text-xs font-bold sm:text-sm">
                      {ability.name}
                    </p>
                    <span
                      className="mt-0.5 text-[10px] font-medium"
                      style={{ color: ability.color }}
                    >
                      {cat.label}
                    </span>

                    {onCooldown && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-sm font-bold text-amber-200">
                        {remainingSec.toFixed(1)}s
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {!showTouchPad && !proHud && (
              <div className="hidden rounded-full bg-sky-950/75 px-3.5 py-1 text-[10px] text-sky-100 lg:block">
                移動: {hints.move} ・ 飛翔: {hints.fly} ・ 滑走: C ・ 疾走: {hints.dash} ・ HUD: H ・ 図鑑: {hints.grimoire}
              </div>
            )}
          </div>

          {/* Story Dialogue Panel */}
          {dialogue && (
            <div className="fixed inset-x-0 bottom-5 z-50 mx-auto w-[94vw] max-w-2xl">
              <div className="marble-panel rounded-2xl p-4 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold text-amber-700">{dialogue.npc.title}</p>
                    <h3 className="font-serif-jp text-base font-bold text-slate-900 sm:text-lg">
                      {dialogue.npc.name}
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {dialogue.lineIndex + 1} / {dialogue.lines.length}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-800 sm:text-base">
                  {dialogue.lines[dialogue.lineIndex]}
                </p>
                <div className="mt-4 flex justify-end">
                  <button
                    id="btn-dialogue-next"
                    type="button"
                    onClick={handleAdvanceDialogue}
                    className="celestial-btn rounded-xl px-5 py-2 text-xs font-bold sm:text-sm"
                  >
                    {dialogue.lineIndex + 1 < dialogue.lines.length ? '次へ' : '閉じる'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modals */}
          {grimoireOpen && (
            <GrimoireModal
              state={gameState}
              onEquip={handleEquip}
              onClose={() => setGrimoireOpen(false)}
            />
          )}

          {skyMapOpen && (
            <SkyMapModal
              currentIslandName={telemetry.currentIslandName}
              storyChapter={gameState.storyChapter}
              harmonizedShrines={gameState.harmonizedShrines}
              onFastTravel={handleFastTravel}
              onClose={() => setSkyMapOpen(false)}
            />
          )}

          {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

          {awakeningOpen && awakeningCandidates.length > 0 && (
            <AwakeningModal
              candidates={awakeningCandidates}
              remainingAwakenings={gameState.pendingAwakenings}
              sourceLabel={awakeningSource.label}
              onChoose={handleChooseAwakening}
              onLater={() => setAwakeningOpen(false)}
            />
          )}
        </>
      )}
    </main>
  );
}
