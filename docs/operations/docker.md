# Docker deployment

Compose runs Next.js, the authenticated bridge, and PostgreSQL 17. Next.js is
the only published service. It binds to `127.0.0.1:3140` on the Docker host
by default. The bridge and database use private Compose networks.

Place an HTTPS reverse proxy on the Docker host in front of that loopback
port. Forward the original HTTP `Host` and `Origin`, and set
`X-Forwarded-Proto: https`. The origin must exactly match
`ULTRA_CRAFT_PUBLIC_ORIGIN`, including any non-default port. Allow a 20 MiB
request body and up to five minutes for an explicitly requested device write.

## Configure and start

Create a private Compose environment file outside the checkout. Set its mode
to `0600`. Use distinct secrets and keep the original state key for backups.

| Variable | Value |
| --- | --- |
| `ULTRA_CRAFT_PUBLIC_ORIGIN` | Exact public HTTPS origin, such as `https://ultra-craft.example.com` |
| `ULTRA_CRAFT_AUTH_SECRET` | Random secret generated with `openssl rand -hex 32` |
| `ULTRA_CRAFT_PROXY_SECRET` | A different random secret generated with `openssl rand -hex 32` |
| `ULTRA_CRAFT_STATE_KEY` | Encryption key generated with `openssl rand -base64 32` |
| `ULTRA_CRAFT_DB_PASSWORD` | Random PostgreSQL password |
| `ULTRA_CRAFT_WEB_PORT` | Optional loopback port on the Docker host. Defaults to `3140`. |
| `NATIVE_PROJECT_FILE` | Optional existing `.umpf` in the state volume, using an absolute container path under `/app/data`. |

Bootstrap the owner before starting Next.js and the bridge. Use a strong
password for the owner account.

```bash
deployment_env=/absolute/path/to/ultra-craft.env
docker compose --env-file "$deployment_env" build
docker compose --env-file "$deployment_env" up -d --wait postgres

printf 'Owner password: '
IFS= read -r -s owner_password
printf '\n'
printf '%s\n' "$owner_password" |
  docker compose --env-file "$deployment_env" run --rm -T --no-deps server owner bootstrap owner@example.com
unset owner_password

docker compose --env-file "$deployment_env" up -d --wait
```

Sign in at the public HTTPS origin. Public registration is disabled. Keep the
published port on loopback. The image rejects a local-mode override. The bridge
uses a separate proxy secret and keeps the authentication secret, database
password, and state key in the server container.

For password recovery, stop `web` and `server`, then pipe the replacement
password to the same operator command with `owner reset-password` in place of
`owner bootstrap owner@example.com`. Restart both services. The reset revokes
all existing sessions.

## Persistent volumes

- `postgres` stores the owner account, sessions, configuration metadata,
  preferences, encrypted credentials, and operation state.
- `state`, mounted at `/app/data`, stores private native project bundles,
  recovery snapshots, and assets.

An existing workspace needs the explicit backed-up import procedure before
startup. Mount its native files at the same paths the Docker server will use.
Pass a separate private backup mount to `server import-legacy --backup /backups`
and pass external configuration sources with `--source-file`. See
the [database backup and import guide](../../packages/database/README.md).

## Backup and restore

Stop `web`, `server`, and external writers for a consistent database and
native-volume backup. Run these commands from the repository root with the
same `deployment_env` set. Keep backups outside the checkout.

```sh
umask 077
backup_dir=/absolute/path/to/private-backups
mkdir -p "$backup_dir"
docker compose --env-file "$deployment_env" stop web server
docker compose --env-file "$deployment_env" exec -T postgres \
  pg_dump -U ultracraft -d ultracraft --format=custom > "$backup_dir/ultra-craft.dump"
docker compose --env-file "$deployment_env" run --rm -T --no-deps --entrypoint tar server \
  -C /app/data -cf - . > "$backup_dir/ultra-craft-state.tar"
```

Keep both files together with their checksums. Keep deployment secrets in a
separate protected backup. Restart services after the backup.

To restore, use a fresh Compose deployment with empty volumes and the original
deployment secrets. Keep the web and server stopped while restoring.

```sh
docker compose --env-file "$deployment_env" up -d --wait postgres
docker compose --env-file "$deployment_env" exec -T postgres \
  pg_restore -U ultracraft --dbname=ultracraft --no-owner --no-privileges --exit-on-error < "$backup_dir/ultra-craft.dump"
docker compose --env-file "$deployment_env" run --rm -T --no-deps --entrypoint tar server \
  -C /app/data -xf - < "$backup_dir/ultra-craft-state.tar"
docker compose --env-file "$deployment_env" up -d --wait
```

Check sign-in, the active configuration, and pending recovery before sending
device commands. Docker does not provide Mac Accessibility, local app launch,
or a desktop ADB connection. Use a reachable CoreBAR IPv4 address when LAN
discovery is unavailable.
