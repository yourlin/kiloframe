import { Tag, Tooltip } from 'antd';
import { FileTextOutlined, PaperClipOutlined } from '@ant-design/icons';
import { useMemo } from 'react';
import { useAssets } from '../../lib/hooks';
import { fileUrl, thumbUrl } from '../../lib/api';

/** One material the user attached to a message, as written into the message by attachmentsAsk (compose/materials.ts) */
export interface MessageAttachment {
  name: string;
  /** Library asset id; absent for a text attachment (its text is in the message itself) */
  assetId?: string;
  desc?: string;
}

// attachmentsAsk appends "\n\n【资料】\n- 图片「name」（asset_id: id）：desc ... - hints" and then each text attachment as
// "\n\n--- 文字资料「name」（desc） ---\n<text>". Both heads (zh / en) are recognised: a chat may mix languages.
const HEAD = /\n\n【(?:资料|Materials)】\n/;
const MEDIA_LINE = /^- [^「\n]*「([^」\n]*)」（asset_id: ([^）\s]+)）(?:：(.*))?$/;
const TEXT_HEAD = /^--- [^「\n]*「([^」\n]*)」(?:（([^）\n]*)）)? ---$/;

/** The text the user typed and the materials attached to it; a message without materials comes back unchanged */
export function splitAttachments(content: string): { body: string; items: MessageAttachment[] } {
  const m = HEAD.exec(content);
  if (!m) return { body: content, items: [] };
  const items: MessageAttachment[] = [];
  for (const line of content.slice(m.index + m[0].length).split('\n')) {
    const media = MEDIA_LINE.exec(line);
    if (media) items.push({ name: media[1], assetId: media[2], desc: media[3]?.trim() || undefined });
    const text = TEXT_HEAD.exec(line);
    if (text) items.push({ name: text[1], desc: text[2]?.trim() || undefined });
  }
  return { body: content.slice(0, m.index), items };
}

/** The attached materials of a user message: thumbnails of images and videos, a chip for the rest; click opens the file */
export function MessageAttachments({ items }: { items: MessageAttachment[] }) {
  const { data: assets } = useAssets();
  const byId = useMemo(() => new Map((assets ?? []).map((a) => [a.id, a])), [assets]);
  if (!items.length) return null;
  return (
    <div className="kf-msg-attach">
      {items.map((it, i) => {
        const a = it.assetId ? byId.get(it.assetId) : undefined;
        const tip = it.desc ? `${it.name}：${it.desc}` : it.name;
        if (a && (a.kind === 'image' || a.kind === 'video'))
          return (
            <Tooltip key={i} title={tip}>
              <a className="kf-msg-attach-thumb" href={fileUrl(a)} target="_blank" rel="noreferrer">
                <img src={thumbUrl(a)} alt={it.name} loading="lazy" />
                {a.kind === 'video' && <span className="kf-msg-attach-play">▶</span>}
              </a>
            </Tooltip>
          );
        return (
          <Tooltip key={i} title={tip}>
            <Tag icon={it.assetId ? <PaperClipOutlined /> : <FileTextOutlined />} className="kf-msg-attach-chip">
              {a ? (
                <a href={fileUrl(a)} target="_blank" rel="noreferrer">
                  {it.name}
                </a>
              ) : (
                it.name
              )}
            </Tag>
          </Tooltip>
        );
      })}
    </div>
  );
}
