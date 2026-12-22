# Project memory

## Product intent & audience

- Static website bundling a Minecraft-style world ("Averoya") with sounds, textures, and an "Alpine Pass" area (~34 MB built output).
- Intended for self-hosting; project has SELF-HOSTING documentation.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Not yet inferred beyond bundled game assets (textures, sounds).

## Decisions, constraints & rationale

- Project is a plain static site built via shell scripts; originally had no `package.json`, which broke deployment (npm ENOENT).
- Added root `package.json` whose `build` script runs the existing site-packing script, so the deployment's `npm run build` succeeds.
- Build script extended to support output to `dist/` (deployment target) while still defaulting to `site/` for manual use per SELF-HOSTING docs; backward compatible.
- Verified `npm run build` end-to-end; output ~34 MB including world, sounds, textures, Alpine Pass files.
- User was advised to retry deployment.

## Open questions & assumptions

- No build tooling beyond shell scripts (no bundler/framework) — confirm if a JS framework will be introduced later.
- Exact deployment platform/requirements beyond `dist/` output are unknown.
- Whether `site/` default output should remain canonical or migrate fully to `dist/`.