import type { ReactNode } from 'react';
import { Button } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';

export function PageToolbar({ children, aside, label }: { children: ReactNode; aside?: ReactNode; label?: string }) {
  return (
    <div className="page-toolbar" role="group" aria-label={label}>
      <div className="page-toolbar-controls">{children}</div>
      {aside && <div className="page-toolbar-aside">{aside}</div>}
    </div>
  );
}
export function CollectionEmpty({
  icon,
  title,
  description,
  action,
  onAction,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="collection-empty">
      <span className="collection-empty-icon">{icon}</span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action && onAction && (
        <Button type="primary" onClick={onAction}>
          {action}
          <ArrowRightOutlined />
        </Button>
      )}
    </div>
  );
}
export function SectionHeading({ title, subtitle, extra }: { title: string; subtitle?: string; extra?: ReactNode }) {
  return (
    <div className="editorial-section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {extra}
    </div>
  );
}
