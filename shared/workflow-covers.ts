/** Bundled artwork is served locally; user uploads use authenticated image URLs. */
export const WORKFLOW_COVERS = [
  { id: 'cinema', name: { zh: '电影叙事', en: 'Cinema' }, url: '/workflow-covers/cinema.jpg' },
  { id: 'music', name: { zh: '声音与旋律', en: 'Music' }, url: '/workflow-covers/music.jpg' },
  { id: 'portrait', name: { zh: '人物与表达', en: 'Portrait' }, url: '/workflow-covers/portrait.jpg' },
  { id: 'product', name: { zh: '品牌与产品', en: 'Product' }, url: '/workflow-covers/product.jpg' },
  { id: 'design', name: { zh: '视觉设计', en: 'Visual design' }, url: '/workflow-covers/design.jpg' },
] as const;

export function defaultWorkflowCover(item: { category?: string; modules?: string[] }): string {
  const key =
    item.category === 'talk'
      ? 'portrait'
      : item.category === 'ad'
        ? 'product'
        : item.category === 'image'
          ? 'design'
          : item.category === 'audio' || item.category === 'mv'
            ? 'music'
            : item.modules?.includes('video')
              ? 'cinema'
              : item.modules?.includes('music')
                ? 'music'
                : 'design';
  return WORKFLOW_COVERS.find((cover) => cover.id === key)!.url;
}
