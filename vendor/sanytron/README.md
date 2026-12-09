# Sanytron research inputs

Official release assets and marketplace packs retained for Ultra Craft research.
These are third-party binaries, not Ultra Craft builds. Original bytes and names
are preserved; ownership and licensing remain with their respective authors.

## GitHub releases

All 13 assets published across these three releases are retained. On 2026-12-09,
every file matched its GitHub release asset size and SHA-256 digest. The Downloads
copies were organized into the same release folders. An extra identical Sense Cube
firmware download remains in Downloads only; unrelated files were not imported.

| Folder | Release date | Contents |
| --- | --- | --- |
| [v1.0.0](https://github.com/Qinkunex/UltraWorkspace/releases/tag/v1.0.0) | 2026-08-12 | Windows installer and portable ZIP, LineOS 1.0.8, CoreBridge 1.0.3, Vivo Cube V2 firmware |
| [v1.0.1.0](https://github.com/Qinkunex/UltraWorkspace/releases/tag/v1.0.1.0) | 2026-10-21 | Windows ZIP, macOS DMG, LineOS 1.0.9, CoreBridge 1.0.4, Sense Cube V2 firmware |
| [v1.0.2.1](https://github.com/Qinkunex/UltraWorkspace/releases/tag/v1.0.2.1) | 2026-12-08 | Windows ZIP, LineOS 1.0.10, CoreBridge 1.0.5 |

[manifest.json](manifest.json) records byte sizes, hashes, release tags, asset IDs
and download URLs. Asset filenames sometimes differ from release-note prose.
The v1.0.1.0 guides directory is retained documentation, not a release attachment.

## Marketplace packs

`plugin-packs/` contains the downloaded Zoom, OBS, Excel, Word, Photoshop,
AI Website, Emoji and Windows template packs. The extracted Zoom and OBS
`config.json` files are also retained. See [marketplace research](../../docs/research/marketplace.md)
for provenance and capability checks. The Website pack and standalone marketplace
APP APKs are not included here.

These files use ordinary Git storage, consistent with the existing archive.
The application does not serve `vendor/` over HTTP. Private projects, credentials,
device backups and session captures belong under ignored `artifacts/`.
