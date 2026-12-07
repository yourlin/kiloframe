import type { ReactNode } from 'react';
import { Flex } from 'antd';
import { PictureOutlined, VideoCameraOutlined, CustomerServiceOutlined } from '@ant-design/icons';

export function PageHead({
  eyebrow,
  section,
  title,
  sub,
  extra,
  seal,
}: {
  eyebrow?: ReactNode;
  section?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  extra?: ReactNode;
  seal?: 'image' | 'video' | 'music';
  sealText?: string;
}) {
  const icons = { image: <PictureOutlined />, video: <VideoCameraOutlined />, music: <CustomerServiceOutlined /> };
  return (
    <header className="page-head rise">
      <Flex justify="space-between" align="center" gap={20} wrap>
        <div className="page-head-copy">
          {section && <div className="page-section-label">{section}</div>}
          <Flex align="center" gap={12}>
            {seal && <span className={`seal ${seal}`}>{icons[seal]}</span>}
            <h1>{title}</h1>
          </Flex>
          {sub && <div className="sub">{sub}</div>}
          {eyebrow && <span className="page-context">{eyebrow}</span>}
        </div>
        {extra && <div className="page-head-actions">{extra}</div>}
      </Flex>
    </header>
  );
}
