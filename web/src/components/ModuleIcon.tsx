import { ApartmentOutlined, CustomerServiceOutlined, PictureOutlined, VideoCameraOutlined } from '@ant-design/icons';
import type { ModuleKind } from '@kiloframe/shared';

export function ModuleIcon({ module }: { module: ModuleKind }) {
  return module === 'image' ? <PictureOutlined /> : module === 'video' ? <VideoCameraOutlined /> : <CustomerServiceOutlined />;
}
export function TemplateIcon({ modules }: { modules: ModuleKind[] }) {
  return modules.length === 1 ? <ModuleIcon module={modules[0]} /> : <ApartmentOutlined />;
}
