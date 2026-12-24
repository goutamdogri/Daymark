#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$(pg_config --bindir):$PATH"
export PGDATA="$PWD/.pgdata"
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  initdb --auth-local=trust --auth-host=reject --encoding=UTF8 --locale=C >/dev/null
fi
if ! pg_ctl status >/dev/null; then
  pg_ctl -l "$PGDATA/server.log" -o "-c listen_addresses='' -k '$PGDATA'" start
fi
