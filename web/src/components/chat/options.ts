/** Split ```options quick-option blocks out of Agent replies (hide unclosed blocks while streaming) */
export function splitOptions(content: string): { text: string; options: string[] } {
  const done = content.match(/```options[^\n]*\n([\s\S]*?)```/);
  if (done) {
    const options = done[1]
      .split('\n')
      .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 6);
    return { text: content.replace(done[0], '').trim(), options };
  }
  const open = content.indexOf('```options');
  return { text: open >= 0 ? content.slice(0, open).trim() : content, options: [] };
}
