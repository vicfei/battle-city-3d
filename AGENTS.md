# battle-city-3d — window onboarding (project layer)

> Global coordination protocol lives in the (private) fleet protocol repo — `COORDINATION.md` is the single source of truth. This file only maps this project; it must not copy global rules.

- Node name: `singapore`
- Session log: `~/sessionlog/sessions/YYYY-MM/YYYY-MM-DD-<node>.md`
- Task log: `~/worklog/log/YYYY-MM/YYYY-MM-DD-<node>.md`
- `.context` snapshots → `brainvault/battle-city-3d/` (run `~/brainvault/sync.sh` at batch end)
- Deployment target: the owner's private server (details stay out of this repo; see local agent memory)

## Project discipline

- **This is a public repo.** Never commit node-private information: real IPs, credentials, internal host paths, or contents of the private fleet repos. Operational notes belong in local agent memory, not here.
- **English-first**: code, commits, issues and PRs are in English; Chinese lives only in `README.zh-CN.md` and `docs/zh-CN/`.
- **Issue-driven development**: one branch per issue (`feat/…`, `fix/…`), PR back to `main` referencing the issue (`Closes #N`). Self-review then merge (per fleet DISCIPLINES §5); `npm test` must be green before merge once tests exist.
- Game-design decisions of record live in `docs/DESIGN.md` (en) / `docs/zh-CN/DESIGN.md` (zh) — keep both in sync when the design changes.
