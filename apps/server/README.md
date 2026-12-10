# Ultra Craft server

`pnpm --filter @ultra-craft/server start` runs the shared Fastify API. The local
bridge launcher delegates to the same startup. Local mode uses PGlite and Docker
uses PostgreSQL. Setup guides cover environment variables, ports and secrets.
[Local setup](../../docs/operations/local-development.md) · [Docker deployment](../../docs/operations/docker.md)

Startup installs HTTP policy before listening. The app registers feature
controllers, and service composition wires their dependencies.
[Domain code map](../../docs/architecture/workspace.md#domain-code-map)

## Owner authentication

Provision the owner before starting the hosted server. Local deployments can use the same commands instead of first-run browser setup. Supply the password through standard input from a private source. Stop the running server before resetting the password. Reset revokes every existing session for the owner.

```sh
pnpm --filter @ultra-craft/server owner bootstrap owner@example.com < private-password-file
pnpm --filter @ultra-craft/server owner reset-password < private-password-file
```

## Legacy import

For a legacy import, stop the old bridge and the shared server. Set `ULTRA_CRAFT_MODE`, `ULTRA_CRAFT_DATA_DIR`, and `ULTRA_CRAFT_STATE_KEY` explicitly for the importing deployment. Point the data directory at the legacy artifacts. Use the existing local state key if one was already generated there. The backup must be outside the data directory. Set `NATIVE_PROJECT_FILE` or pass `--source-file` for an external configuration source.

```sh
pnpm --filter @ultra-craft/server import:legacy --backup /private/legacy-backup
```

The importer verifies a private backup before recording state in the database. Native bundles stay in the data directory and configuration source paths retain their existing locations. Keep these paths when restoring the installation. Preserve the directory and the encryption key alongside database backups.
