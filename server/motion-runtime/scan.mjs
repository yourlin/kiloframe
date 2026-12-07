// Static scan of a scene project before it is rendered: network APIs, external URLs, dynamic imports, navigation,
// iframes, and non-deterministic time / randomness (a frame must be a pure function of time).
// Rules adapted from the Slate render Lambda (scan.mjs / remocheck.py, Apache-2.0).
import fs from 'node:fs';
import path from 'node:path';

const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.svg', '.json']);
export const RULES = [
  [
    'network-api',
    /\bfetch\b|XMLHttpRequest|\bWebSocket\b|\bEventSource\b|sendBeacon|RTCPeerConnection|WebTransport|importScripts|navigator\s*\.\s*serviceWorker/,
  ],
  ['external-url', /\b(?:https?|wss?|ftp|file):|["'`(=]\s*\/\/[A-Za-z0-9]/],
  ['dynamic-import', /\bimport\s*\(\s*(?!["'`]\.{1,2}\/)/],
  ['navigation', /window\s*\.\s*open\b|\blocation\s*\.\s*(?:href|assign|replace)\b|document\s*\.\s*location\b/],
  ['iframe', /<\s*(?:iframe|frame|object|embed)\b/i],
  ['eval', /\beval\s*\(|\bnew\s+Function\s*\(/],
  [
    'nondeterministic',
    /Math\s*\.\s*random\s*\(|Date\s*\.\s*now\s*\(|new\s+Date\s*\(\s*\)|performance\s*\.\s*now\s*\(|\bsetTimeout\s*\(|\bsetInterval\s*\(|requestAnimationFrame\s*\(/,
  ],
];
// SVG namespace URLs and the local GSAP copy are fine
const ALLOW = /www\.w3\.org\/|gsap(\.min)?\.js/;
// Build / tooling config executes in Node, never accept it from a scene project (the renderer provides its own)
export const FORBIDDEN_FILES =
  /^(remotion\.config\.[cm]?[jt]s|webpack\.config\.[cm]?[jt]s|package\.json|\.npmrc|postcss\.config\.[cm]?[jt]s|babel\.config\.[cm]?[jt]s)$/;

// skip: directory names skipped anywhere; skipPaths: project-relative directories skipped (trusted, renderer-provided
// code such as the style kits in src/kit)
export function scan(root, { limit = 20, skip = ['node_modules', 'out', '.cache'], skipPaths = [] } = {}) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (out.length >= limit) return;
      const p = path.join(d, e.name);
      const rel = path.relative(root, p);
      if (e.isSymbolicLink()) {
        out.push({ file: rel, line: 0, rule: 'symlink' }); // could point outside the project
        continue;
      }
      if (e.isDirectory()) {
        if (!skip.includes(e.name) && !skipPaths.includes(rel.split(path.sep).join('/'))) walk(p);
        continue;
      }
      if (FORBIDDEN_FILES.test(e.name)) out.push({ file: rel, line: 0, rule: 'forbidden-file' });
      if (!TEXT_EXT.has(path.extname(e.name).toLowerCase()) || /gsap(\.min)?\.js$/.test(e.name)) continue;
      fs.readFileSync(p, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const [rule, rx] of RULES)
            if (rx.test(line) && !(rule === 'external-url' && ALLOW.test(line))) out.push({ file: rel, line: i + 1, rule });
        });
    }
  };
  walk(root);
  return out.slice(0, limit);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const findings = scan(path.resolve(process.argv[2] ?? '.'));
  for (const f of findings) console.log(`${f.file}:${f.line} ${f.rule}`);
  process.exit(findings.length ? 1 : 0);
}
