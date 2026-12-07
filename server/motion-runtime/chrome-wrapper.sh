#!/bin/sh
# Every browser the renderers start goes through this wrapper (HyperFrames: HYPERFRAMES_BROWSER_PATH, Remotion:
# browserExecutable, tests: puppeteer executablePath).
#  - Chrome's own sandbox stays ON: flags that weaken isolation are dropped, whoever passes them.
#  - All network, loopback included (<-loopback>), goes to the guard proxy of the launching process (guard.mjs),
#    which only forwards to the renderer's own local server. Without the guard it goes to a dead proxy (127.0.0.1:9).
# Pattern adapted from the Slate render Lambda's chrome-wrapper (Apache-2.0).
REAL="${MOTION_REAL_BROWSER:?set MOTION_REAL_BROWSER to the chrome-headless-shell binary}"
PROXY="${MOTION_PROXY:-127.0.0.1:9}"
for a do
  shift
  case "$a" in
    --no-sandbox|--disable-setuid-sandbox|--disable-web-security|--allow-file-access-from-files|--allow-running-insecure-content) ;;
    --no-proxy-server|--proxy-server=*|--proxy-bypass-list=*|--proxy-pac-url=*|--proxy-auto-detect) ;;
    *) set -- "$@" "$a" ;;
  esac
done
exec "$REAL" "$@" "--proxy-server=http://$PROXY" "--proxy-bypass-list=<-loopback>" --disable-background-networking --disable-component-update --no-pings
