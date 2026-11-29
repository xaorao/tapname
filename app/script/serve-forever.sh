#!/bin/sh
# Keeps the public site up on this machine. Started by launchd at login and restarted by it if it ever exits.
# Every half minute it checks three things: the app answers locally, the tunnel answers, and the public address
# answers. After two failed checks in a row it starts everything again (app, tunnel, public address).
set -u
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:$HOME/.foundry/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
LOG=/tmp/tapname-serve.log
PUBLIC="https://tapname.vercel.app"
say() { echo "$(date '+%F %T') $*" >> "$LOG"; }

start() {
  say "starting"
  # Build only when there is no build yet; a restart of the machine reuses the last one.
  if [ -d .next-public ]; then SKIP_BUILD=1 ./script/public.sh >> "$LOG" 2>&1; else ./script/public.sh >> "$LOG" 2>&1; fi
  say "start finished with $?"
}

ok() {
  curl -s -o /dev/null -m 15 -w '%{http_code}' "$1" | grep -q '^200$'
}

# wait for the network after a restart
until curl -s -o /dev/null -m 5 https://api.vercel.com; do sleep 5; done
start
fails=0
while true; do
  sleep 30
  tunnel=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /tmp/tapname-tunnel.log 2>/dev/null | head -1)
  if ok http://localhost:3300/ && [ -n "$tunnel" ] && ok "$tunnel/api/account/me" && ok "$PUBLIC/api/account/me"; then
    fails=0
  else
    fails=$((fails + 1))
    say "check failed ($fails)"
    if [ "$fails" -ge 2 ]; then start; fails=0; fi
  fi
done
