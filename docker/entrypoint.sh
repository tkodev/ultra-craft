#!/bin/sh
set -eu
umask 077

if [ "${ULTRA_CRAFT_MODE:-docker}" != docker ]; then
  printf '%s\n' 'This image requires Docker deployment mode.' >&2
  exit 1
fi
export ULTRA_CRAFT_MODE=docker
export ULTRA_CRAFT_BRIDGE_PORT=3141

node --input-type=module -e '
  const origin = URL.parse(process.env.ULTRA_CRAFT_PUBLIC_ORIGIN ?? "");
  const proxySecret = process.env.ULTRA_CRAFT_PROXY_SECRET ?? "";
  if (!origin || origin.protocol !== "https:" || origin.origin !== process.env.ULTRA_CRAFT_PUBLIC_ORIGIN) {
    console.error("ULTRA_CRAFT_PUBLIC_ORIGIN must be a fixed HTTPS origin.");
    process.exit(1);
  }
  if (!/^[A-Za-z0-9+/=_-]{32,256}$/.test(proxySecret)) {
    console.error("ULTRA_CRAFT_PROXY_SECRET must contain 32 to 256 secret characters.");
    process.exit(1);
  }
'

role=$1
shift

case "$role" in
  web)
    if [ "$#" -ne 0 ]; then
      printf '%s\n' 'The web container takes no command arguments.' >&2
      exit 1
    fi
    cd /app/apps/web
    exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3140
    ;;
  server)
    export ULTRA_CRAFT_DATA_DIR=/app/data
    if [ -z "${DATABASE_URL:-}" ] && [ -n "${ULTRA_CRAFT_DB_PASSWORD:-}" ]; then
      DATABASE_URL=$(node --input-type=module -e '
        const url = new URL("postgresql://ultracraft@postgres:5432/ultracraft");
        url.password = encodeURIComponent(process.env.ULTRA_CRAFT_DB_PASSWORD);
        process.stdout.write(url.href);
      ')
      export DATABASE_URL
      unset ULTRA_CRAFT_DB_PASSWORD
    fi
    cd /app/apps/server
    if [ "$#" -eq 0 ]; then
      exec node --import tsx src/start.ts
    fi
    case "$1" in
      owner)
        shift
        exec node --import tsx src/owner.ts "$@"
        ;;
      import-legacy)
        shift
        exec node --import tsx src/import-legacy.ts "$@"
        ;;
      *)
        printf '%s\n' 'Use owner or import-legacy for an operator command.' >&2
        exit 1
        ;;
    esac
    ;;
  *) exit 1 ;;
esac
