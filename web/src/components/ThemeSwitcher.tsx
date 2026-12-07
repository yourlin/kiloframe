import { Button, Dropdown } from 'antd';
import { MoonOutlined, SunOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useAppearance } from '../lib/AppearanceProvider';

export function ThemeSwitcher() {
  const { t } = useTranslation();
  const { appearance, setAppearance } = useAppearance();
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        selectable: true,
        selectedKeys: [appearance],
        items: [
          { key: 'paper', label: t('ui.design.paperTheme'), icon: <SunOutlined /> },
          { key: 'cinematic', label: t('ui.design.cinematicTheme'), icon: <MoonOutlined /> },
        ],
        onClick: ({ key }) => {
          if (key === 'paper' || key === 'cinematic') setAppearance(key);
        },
      }}
    >
      <Button
        type="text"
        className="theme-switcher"
        icon={appearance === 'paper' ? <SunOutlined /> : <MoonOutlined />}
        aria-label={t('ui.design.switchTheme')}
        title={t('ui.design.switchTheme')}
      />
    </Dropdown>
  );
}
