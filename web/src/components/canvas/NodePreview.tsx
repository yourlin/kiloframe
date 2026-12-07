import { useContext, useState } from 'react';
import { Progress, Tooltip } from 'antd';
import { EyeOutlined, UserOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { MediaRef, NodeRunState } from '@kiloframe/shared';
import { fileUrl, thumbUrl } from '../../lib/api';
import { charImageUrl, mainOf, useCharacters } from '../../lib/characters';
import { HoverVideo } from '../HoverVideo';
import { AudioWave } from '../MediaPreview';
import { CanvasContext } from './context';
import { nodeMedia, outputText } from './media';
import './strings';
import '../../styles/canvas.css';

/** Character node: shows the character's main image and name */
function CharacterThumb({ id }: { id: string }) {
  const { data: chars = [] } = useCharacters();
  const c = chars.find((x) => x.id === id);
  const img = c && mainOf(c);
  if (!c) return null;
  return (
    <div className="cv-preview-char">
      {img ? <img src={charImageUrl(c.id, img.id)} alt={c.name} draggable={false} /> : <UserOutlined />}
      <span>{c.name}</span>
    </div>
  );
}

function MainMedia({ m }: { m: MediaRef }) {
  if (m.kind === 'image')
    return (
      <img
        className="cv-preview-img"
        src={thumbUrl({ id: m.assetId })}
        alt={m.name}
        draggable={false}
        style={m.width && m.height ? { aspectRatio: `${m.width} / ${m.height}` } : undefined}
      />
    );
  if (m.kind === 'video') return <HoverVideo className="cv-preview-video" asset={{ id: m.assetId, name: m.name, meta: undefined }} />;
  return (
    <div className="cv-preview-audio nodrag">
      <AudioWave src={fileUrl({ id: m.assetId })} height={32} />
    </div>
  );
}

/**
 * Result preview inside a node card (U1): image / video (plays on hover) / audio waveform / text summary; a thumbnail strip for multiple results; a progress ring while running.
 * Double-click or "Enlarge" opens a large viewer (mark regions on images, grab frames from videos).
 */
export function NodePreview({
  nodeId,
  type,
  params,
  run,
  color,
}: {
  nodeId: string;
  type: string;
  params: Record<string, unknown>;
  run?: NodeRunState;
  color: string;
}) {
  const { t } = useTranslation();
  const api = useContext(CanvasContext);
  const [idx, setIdx] = useState(0);
  const media = nodeMedia(type, params, run);
  const text = media.length ? undefined : outputText(run?.outputs);
  const charId = type === 'input.character' && !media.length && typeof params.characterId === 'string' ? params.characterId : null;
  const running = run?.status === 'running' || run?.status === 'pending';
  const showRing = run?.status === 'running';
  if (!media.length && !text && !charId && !showRing) return null;
  const i = Math.min(idx, Math.max(0, media.length - 1));
  const cur = media[i];
  const ring = showRing ? (
    <div className="cv-preview-ring">
      <Progress type="circle" size={46} percent={Math.round((run?.progress ?? 0) * 100)} strokeColor={color} />
      {run?.message && <span className="cv-preview-msg">{run.message}</span>}
    </div>
  ) : null;
  return (
    <div className={`cv-preview${running ? ' is-running' : ''}`} onDoubleClick={() => (cur || text) && api?.openViewer(nodeId, i)}>
      {cur ? (
        <div className="cv-preview-main">
          <MainMedia m={cur} />
          {ring}
          {media.length > 1 && <span className="cv-preview-count mono">{`${i + 1}/${media.length}`}</span>}
        </div>
      ) : text ? (
        <div className="cv-preview-text nowheel">{text.length > 400 ? `${text.slice(0, 400)}…` : text}</div>
      ) : charId ? (
        <CharacterThumb id={charId} />
      ) : (
        <div className="cv-preview-main cv-preview-empty">{ring}</div>
      )}
      {(cur || text) && api && (
        <Tooltip title={t('canvas.viewer.open')}>
          <button
            type="button"
            className="cv-preview-open nodrag"
            onClick={(e) => {
              e.stopPropagation();
              api.openViewer(nodeId, i);
            }}
            aria-label={t('canvas.viewer.open')}
          >
            <EyeOutlined />
          </button>
        </Tooltip>
      )}
      {media.length > 1 && (
        <div className="cv-preview-strip nodrag nowheel">
          {media.map((m, k) => (
            <button
              type="button"
              key={m.assetId}
              className={k === i ? 'is-active' : undefined}
              onClick={(e) => {
                e.stopPropagation();
                setIdx(k);
              }}
            >
              {m.kind === 'audio' ? <span className="mono">♪</span> : <img src={thumbUrl({ id: m.assetId })} alt="" draggable={false} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
