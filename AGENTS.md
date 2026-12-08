# Agent checks

After completing every task, and before reporting success or committing:

1. Run `pnpm run format`.
2. Run `pnpm run format:check`.
3. Run `pnpm run typecheck`.
4. Run `pnpm run build`.
5. Run relevant interaction/browser checks for UI or workflow changes.
6. Run `git diff --check`.

Never commit or claim success with errors or warnings. Preserve user changes and do not push unless explicitly requested.
