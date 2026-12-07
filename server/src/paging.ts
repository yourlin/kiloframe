// Behind the ALB a Lambda response is at most 1 MB. List routes whose rows can be large (task graphs and node states,
// asset metadata, log lines, chat messages, workflow graphs) answer in pages of about PAGE_BYTES of JSON:
// `?offset=` picks the page, `next` in the answer is the offset of the following one (null on the last page).
export const PAGE_BYTES = 768 * 1024;

/** The items from `offset` that fit in `maxBytes` of JSON (at least one), and the offset after them */
export function pageOf<T>(items: T[], offset: unknown, maxBytes = PAGE_BYTES): { items: T[]; next: number | null } {
  const start = Math.min(items.length, Math.max(0, Math.trunc(Number(offset)) || 0));
  let bytes = 0;
  let end = start;
  while (end < items.length) {
    const n = Buffer.byteLength(JSON.stringify(items[end]) ?? '') + 1;
    if (end > start && bytes + n > maxBytes) break;
    bytes += n;
    end++;
  }
  return { items: items.slice(start, end), next: end < items.length ? end : null };
}
