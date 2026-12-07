#!/bin/sh
# Every browser the renderers start goes through this wrapper (HyperFrames: HYPERFRAMES_BROWSER_PATH, Remotion:
# browserExecutable, tests: puppeteer executablePath).
#  - Chrome's own sandbox stays ON: flags that weaken isolation are dropped, whoever passes them (some tools add
#    --no-sandbox by default; that is only needed where user namespaces are unavailable, e.g. AWS Lambda).
#  - All network goes to a dead proxy (127.0.0.1:9), so page code cannot reach the internet or the instance metadata
#    endpoint. Chrome bypasses proxies for loopback by default, so the renderer's own local file / bundle server still
#    works (see README: loopback reachability is a known gap, covered by the static scan).
# Pattern adapted from the Slate render Lambda's chrome-wrapper (Apache-2.0).
REAL="${MOTION_REAL_BROWSER:?set MOTION_REAL_BROWSER to the chrome-headless-shell binary}"
for a do
  shift
  case "$a" in
    --no-sandbox|--disable-setuid-sandbox|--disable-web-security|--allow-file-access-from-files|--allow-running-insecure-content) ;;
    --no-proxy-server|--proxy-server=*|--proxy-bypass-list=*|--proxy-pac-url=*|--proxy-auto-detect) ;;
    *) set -- "$@" "$a" ;;
  esac
done
exec "$REAL" "$@" --proxy-server=127.0.0.1:9 --disable-background-networking --disable-component-update --no-pings
