# Global Harness² Self-Improving & Visual Craft Rules

This repository follows the user's mandatory global rules across all projects:

## 1. Harness² Workflow & Standards
1. **Complete-Edition Standard**: Treat high-polish, complete-edition craftsmanship as the baseline standard.
2. **Propose 3 workflow improvements** (prompt, memory, and/or procedure) at the start of every development cycle.
3. **Probe and evaluate** candidate approaches on the same task using objective checks (`typecheck`, `test`, `lint`, `build`, requirement coverage, visual QA, regression checks).
4. **Adopt** the single best approach or a composed combination of winning elements.
5. **Persist lessons** in `docs/HARNESS.md` and summarize them in `README.md` so future cycles reuse them automatically.
6. **No model retraining/fine-tuning**: optimize strictly via prompts, memory, and procedures.
7. **Standard deliverables**: GitHub-manageable layout, `.env.example` (with `!.env.example` in `.gitignore`, no hardcoded secrets), `README.md`, responsive UI, and self-contained `.html` preview artifacts for private remote playtesting (never unreachable `localhost` links).
8. **Strict No-Deploy Guardrail**: Never deploy or publish until the user explicitly instructs to deploy/publish.
9. **Cycle Reporting**: Report Before vs After differences, evaluation results, and adoption rationale after every cycle.

## 2. 3D, Character, World & Visual Craft Standard (Highest-Impact-First, Step-by-Step)
- Deliberately craft **光 (light)・影 (shadow)・反射 (reflection)・質感 (materiality)・空気感 (atmosphere)・生命感 (life & motion)** — never settle for vague "make it realistic".
- **Incremental Rule**: Never change everything at once. Improve **one highest-impact element at a time**, presenting **Before vs After** screenshots for each step.
- **Character Realism**: Fine face/eye/skin/hair/feather/cloth textures; smoothly blended locomotion (idle/walk/run/jump/fly/land/turn); spring-physics hair/cape/wings with wind; breathing, blinking, gaze tracking, and per-foot ground IK.
- **Living World & Atmosphere**: Height-layered fog, aerial perspective, volumetric/layered clouds, distant horizon vistas, time-of-day & biome lighting, reflective water + waterfall foam, wind-swaying foliage, flocking birds, and light particles.
- **Camera & Controls**: Spring-damped follow camera, speed-reactive FOV/lag, landing feedback, flight banking, obstacle avoidance, and zero-lag controls.
- Apply the following 12 techniques one by one as needed, comparing **Before vs After** visually in each step:
  1. HDRI
  2. パーティクル (Particles)
  3. プロシージャル生成 (Procedural Generation)
  4. ソフトシャドウ (Soft Shadows)
  5. PBRマテリアル (PBR Materials)
  6. リフレクション (Reflections)
  7. ノーマルマップ (Normal Maps)
  8. サブサーフェス・スキャタリング (Subsurface Scattering / SSS)
  9. ブルーム (Bloom)
  10. ボリューメトリックライト (Volumetric Light)
  11. モーションブラー (Motion Blur)
  12. カラーグレーディング (Color Grading)
- Whenever visual effects risk performance drops, proactively propose and implement **visual-preserving lightweight optimizations** (adaptive DPR, baked procedural textures, instancing/LOD, selective shadow casters, half-res bloom/god-rays, quality presets).
