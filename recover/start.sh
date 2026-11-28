#!/bin/zsh
# Start the isolated mbadmin-dsbot stack. Does not touch 64357/64400.
set -e
BIN=/tmp/mbdsh-design/dsh-0.2.2-rc.1/node_modules/@deepseek-ai/dsh/lib/bin.js
NODE=/opt/homebrew/bin/node
if ! lsof -nP -iTCP:64358 -sTCP:LISTEN >/dev/null; then
  nohup $NODE $BIN mbadmin-dsbot --port 64358 --host 127.0.0.1 --no-open >> /tmp/mbdsh-design/dsbot/web.log 2>&1 &
  echo $! > /tmp/mbdsh-design/dsbot/web.pid
  disown
fi
cd /tmp/mbdsh/packages/memorybear-boss-ui
BOSS_UI_KERNEL=dsbot BOSS_UI_PORT=64401 BOSS_UI_HOST=127.0.0.1 \
  DSH_WEB_ORIGIN=http://127.0.0.1:64358 DSH_WEB_LOG=/tmp/mbdsh-design/dsbot/web.log \
  nohup node src/server.mjs >> /tmp/mbdsh-design/dsbot/boss.log 2>&1 &
echo $! > /tmp/mbdsh-design/dsbot/boss.pid
disown
