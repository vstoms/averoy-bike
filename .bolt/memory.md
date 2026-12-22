# Project memory

## Product intent & audience

- Static website bundling a Minecraft-style world ("Averoya") with sounds, textures, and an "Alpine Pass" area (~34 MB built output).
- Intended for self-hosting; project has SELF-HOSTING documentation (kept up to date with build changes).

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Not yet inferred beyond bundled game assets (textures, sounds).

## Decisions, constraints & rationale

- Root `package.json` added so deployment's `npm run build` works; its `build` script targets the deployment output directory (`dist/`), with manual builds still documented in SELF-HOSTING docs.
- Deployment environment's shell only supports a tiny shell subset — `sh build-site.sh` failed with "unsupported shell syntax". Rationale: shell scripting is a dead end on that platform.
- Replaced the shell build script with a plain Node build script (Node is always available where npm runs); old shell script removed. Build verified end-to-end (~34 MB output: ride page, Averoya world, textures, sounds, Alpine Pass files).
- Self-hosting documentation updated to reflect the Node build script.

## Open questions & assumptions

- No bundler/framework beyond the Node build script — confirm if a JS framework will be introduced later.
- Exact deployment platform/requirements beyond `dist/` output are unknown.
- Whether the manual/local build default output should stay aligned with `dist/` or remain separate.