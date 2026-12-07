import { memo, useContext, useState } from 'react';
import type { NodeProps, Node } from '@xyflow/react';
import { Input } from 'antd';
import { useTranslation } from 'react-i18next';
import { GroupContext } from './groupContext';
import './strings';

export type GroupFrameNode = Node<{ label: string; gid: string; w: number; h: number }, 'groupFrame'>;

/** Group frame (G to group / ⇧G to ungroup): dragging the frame moves all its nodes; double-click the title to rename */
export const GroupFrame = memo(function GroupFrame({ data }: NodeProps<GroupFrameNode>) {
  const { t } = useTranslation();
  const ctx = useContext(GroupContext);
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <div className="cv-group" style={{ width: data.w, height: data.h }}>
      <div className="cv-group-head" title={t('canvas.group.rename')} onDoubleClick={() => setEdit(data.label)}>
        {edit !== null ? (
          <Input
            size="small"
            className="nodrag"
            autoFocus
            value={edit}
            onChange={(e) => setEdit(e.target.value)}
            onBlur={() => {
              ctx?.rename(data.gid, edit.trim() || data.label);
              setEdit(null);
            }}
            onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
          />
        ) : (
          data.label
        )}
      </div>
    </div>
  );
});
