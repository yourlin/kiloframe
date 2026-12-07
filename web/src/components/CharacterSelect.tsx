import { Avatar, Select, Space } from 'antd';
import { UserOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { charImageUrl, mainOf, useCharacters } from '../lib/characters';

/** Pick a character from the character library (for workflow node params) */
export function CharacterSelect({ value, onChange }: { value: string | null; onChange(id: string | null): void }) {
  const { t } = useTranslation();
  const { data = [] } = useCharacters();
  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="title"
      style={{ width: '100%' }}
      placeholder={t('ui.chars.pick')}
      value={value ?? undefined}
      onChange={(v) => onChange(v ?? null)}
      notFoundContent={t('ui.chars.none')}
      options={data.map((c) => {
        const m = mainOf(c);
        return {
          value: c.id,
          title: c.name,
          label: (
            <Space size={6}>
              <Avatar size={20} shape="square" src={m ? charImageUrl(c.id, m.id) : undefined} icon={<UserOutlined />} />
              {c.name}
            </Space>
          ),
        };
      })}
    />
  );
}
