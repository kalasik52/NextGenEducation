#!/bin/sh
# Поднимает сайт после паузы. Если он уже отвечает, ничего не перезапускает.
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/; then
  exit 0
fi
cd /workspace || exit 1
nohup node /workspace/scripts/static-server.mjs >> /tmp/ng-static.log 2>&1 &
exit 0
