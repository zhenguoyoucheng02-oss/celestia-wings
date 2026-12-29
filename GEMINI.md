# Global Harness² Self-Improving Development Rules

This repository follows the user's mandatory global Harness² workflow rules:

1. **Propose 3 workflow improvements** (prompt, memory, and/or procedure) at the start of every development cycle.
2. **Probe and evaluate** candidate approaches on the same task using objective checks (`typecheck`, `test`, `lint`, `build`, requirement coverage, regression checks).
3. **Adopt** the single best approach or a composed combination of winning elements.
4. **Persist lessons** in `docs/HARNESS.md` and summarize them in `README.md` so future cycles reuse them automatically.
5. **No model retraining/fine-tuning**: optimize strictly via prompts, memory, and procedures.
6. **Standard deliverables**: GitHub-manageable layout, `.env.example` (no hardcoded secrets), `README.md`, and mobile/desktop/PS5-DualSense responsive UI.
7. **Strict No-Deploy Guardrail**: Never deploy or publish until the user explicitly instructs to deploy/publish.
8. **Cycle Reporting**: Report Before vs After differences, evaluation results, and adoption rationale after every cycle.
