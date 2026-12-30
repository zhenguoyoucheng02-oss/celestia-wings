# CELESTIA WINGS — Workspace Always-On Standard (Harness v5.0 / 6-Pillar Zelda-Grade Craft)

These rules mirror the global `harness2-global-workflow` skill and apply automatically to every cycle in this repository and all future projects.

## 1. Core Guardrails
- **Complete-Edition Standard**: Deliver playable mechanics, polished UX, spatial audio, responsive desktop/iPad/mobile layouts, and zero dead placeholders.
- **No Unapproved Production Deploy**: Never push to `main` (Production) or publish live unless explicitly instructed by the user. Daily playtesting uses branch `test` (Vercel Test preview URL).
- **Remote Private Preview**: For private preview before deploy, rebuild the 100% self-contained single-file HTML artifact via `node scripts/build-standalone.mjs`.
- **Zero Model Retraining**: Improve strictly through prompts, memory, architecture, and workflow optimization (Harness²).
- **Standard Deliverables**: Clean GitHub structure, `.env.example`, `README.md`, `docs/HARNESS.md`, `docs/FREE_ASSETS.md`, responsive UI, and PS5/PC/iPad/Mobile input support.

## 2. 6-Pillar Zelda-Grade Craft Standard
Before any major overhaul, analyze the current screen and rank gaps vs. Zelda-grade craft from largest to smallest. Execute one pillar at a time with **Before vs After** screenshots, free CC0 asset candidates, lightweight optimizations, and an honest **Improved vs. Remaining Issues** report.

1. **World & Organic Non-Primitive Craft**: Vertex-sculpted cliff strata & horizon mesas, 1-draw-call `InstancedMesh` wind/touch-reactive 3D grass & wildflowers, multi-bough layered trees, mossy boulders, stone ruin arches, wind-fluttering cloth banners, reflective spring basins feeding waterfalls, clouds, fog, distant vistas, soaring doves, and dynamic time/biome light colors.
2. **Multi-Joint Character Anatomy, Expressions & Locomotion**: Sculpted 3D facial anatomy, cached situational expressions (`serene`/`focused`/`joyful`), blinking, gaze tracking, breathing, 2-segment limbs (`leftShin`/`rightShin` knees, `leftForearm`/`rightForearm` elbows), 2-segment folding avian wings (`leftOuterWing`/`rightOuterWing`), layered pauldrons & tunic trim, per-foot ground IK, and smooth transitions across `idle`, `walk`, `run`, `jump`, `climb`, `slide`, `fly`, `land`, and `turn`.
3. **Systemic World Reactivity ("Chemistry Engine")**: `grass`, `trees`, `water`, `fire`, `wind`, and `light` mutually interact (grass parting & gust waves, sacred braziers igniting via fire/light → fanned by wind into thermal updrafts → quenched by water into vision-obscuring steam, spring pool ripples/splashes, tree canopy shake & wind-blown leaf/petal bursts, harmonic light resonance crystals).
4. **Situational Enemy & NPC AI**: NPC routines (`stroll`, `idle_ponder`, `greet_player` with wave, `sky_watch`, `combat_ward`) and readable tactical enemy states (`patrol` → `alert` `!` → `pursue`/`strafe` → `windup` telegraph → `lunge` → `recover`/`stagger` + burn/chill/dazzle elemental statuses).
5. **Predictive Camera & World-First Unobtrusive UI**: Spring-damped velocity look-ahead camera, combat lock-on framing blend, speed-reactive FOV, zero input lag, contextual circular Wing/Climb Vigor Ring beside character only while active, and compact/auto-fading/toggleable Pro HUD (`KeyH`) with zero WebGL compositing stutter.
6. **Dynamic Spatial & Surface-Aware Soundscape**: Zero-GC Web Audio bus (`setTargetAtTime` at ~15Hz) with surface-aware footsteps (`marble`/`grass`/`water`), speed/altitude-modulated wind rush, distance-attenuated waterfall/spring stream audio, layered feathered wing whoosh, climb/slide/fire/updraft/steam/tree-rustle foley, and biome/time-of-day reactive ambient layers.

## 3. 12 Visual Techniques (Selective, One by One with Before/After)
HDRI, Particles, Procedural Generation, Soft Shadows, PBR Materials, Reflections, Normal Maps, Subsurface Scattering (SSS), Bloom, Volumetric Light, Motion Blur, Color Grading.

## 4. Performance & Engineering Guardrails
- Zero per-frame heap allocations (`new THREE.Vector3`, `.clone()`, `new Set`) inside `animate()`.
- Zero `backdrop-filter: blur()` on in-game HUD over WebGL.
- Zero `MeshPhysicalMaterial({ transmission })`.
- Mark every articulated sub-joint or animated mesh `node.userData.keepDynamic = true` **before** calling `optimizeStaticGroup(...)`.
- Always run `npm run typecheck && npm run test && npm run lint && npm run build` after each stage.
