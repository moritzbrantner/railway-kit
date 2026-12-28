# Railway kit

- `src/` holds the systems: pure functions first (`way`, `line`, `works`, `points`), then the models they build (`track`, `bridge`, `portal`, `engines`, `stock`, `signals`, `station`, `stunt`). `pieces` turns them into files. No system may import from `site/`.
- Every motion is a closed function of time. Do not keep state from frame to frame: scenes are scrubbed, reversed and photographed.
- Metres, +Y up, vehicles face +X. A way's `p` is the middle of the track at the height of the rails' tops. Positive curvature turns right.
- A new system needs a test of what makes it right (a wheelset gets through, link lengths stay, no conflicting route), not only that it builds.
- Materials are named by role in `src/styles.ts`. Never put a colour in a model. All four styles have to look right.
- `bun run check`, then `bunx asset-kit all`. Look at the pictures in `dist/shots`, in all four styles.
- The plan of a station and its rails come from one place, `station.ts`. Change lengths there and nowhere else.
- `scripts/finishes.py` and then `scripts/parts.ts` make the archive of materials. A new archive goes into a new release `sources-v2`. Never change an old one. `KIT_SOURCES=<folder>` reads it from a folder until then.
- After `bunx asset-kit build`, run `bun scripts/files.ts`. It reads the finished files back and compares their levels, nodes and clips.
- Parts of a scene that stand still go through `join`, so that the page stays under 300 draw calls.
