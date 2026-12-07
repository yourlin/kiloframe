import { useState } from 'react';
import { Alert, App as AntApp, Button, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag } from 'antd';
import { DeleteOutlined, KeyOutlined, PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, type User } from '../../lib/api';
import { useCognitoAccounts, useMe } from '../../lib/hooks';
import { useErrorText } from './errors';

export function SettingsUsers() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const errText = useErrorText();
  const { data: me } = useMe();
  // Cloud: accounts, passwords and roles (the admin group) are managed in Cognito; disabling and deleting stay here
  const cognitoAccounts = useCognitoAccounts();
  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ users: User[] }>('/api/users').then((r) => r.users),
  });
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<User | null>(null);
  const [addForm] = Form.useForm();
  const [pwForm] = Form.useForm();
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });
  const patch = (id: string, body: object) =>
    api(`/api/users/${id}`, { method: 'PATCH', body })
      .then(refresh)
      .catch((e) => message.error(errText(e)));

  return (
    <>
      {cognitoAccounts ? (
        <Alert type="info" showIcon style={{ marginBottom: 14 }} message={t('ui.mg.managedInCognito')} />
      ) : (
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            addForm.resetFields();
            setAdding(true);
          }}
          style={{ marginBottom: 14 }}
        >
          {t('ui.settings.addUser')}
        </Button>
      )}
      <Table
        rowKey="id"
        loading={isLoading}
        dataSource={users}
        pagination={false}
        columns={[
          {
            title: t('ui.auth.username'),
            dataIndex: 'username',
            render: (v: string, r: User) => (
              <Space>
                {v}
                {r.id === me?.id && <Tag>me</Tag>}
                {r.mustChangePassword && <Tag color="warning">{t('ui.auth.changePassword')}</Tag>}
              </Space>
            ),
          },
          { title: t('ui.auth.displayName'), dataIndex: 'displayName' },
          {
            title: t('ui.settings.role'),
            dataIndex: 'role',
            width: 150,
            render: (v: string, r: User) =>
              cognitoAccounts ? (
                <Tag>{t(`ui.settings.${v}`)}</Tag>
              ) : (
                <Select
                  size="small"
                  value={v}
                  style={{ width: 120 }}
                  onChange={(role) => patch(r.id, { role })}
                  options={[
                    { value: 'admin', label: t('ui.settings.admin') },
                    { value: 'user', label: t('ui.settings.user') },
                  ]}
                />
              ),
          },
          {
            title: t('ui.mg.enabled'),
            dataIndex: 'disabled',
            width: 90,
            render: (d: boolean, r: User) => (
              <Switch size="small" checked={!d} disabled={r.id === me?.id} onChange={(on) => patch(r.id, { disabled: !on })} />
            ),
          },
          {
            title: t('ui.mg.createdAt'),
            dataIndex: 'createdAt',
            width: 130,
            render: (v: number) => <span className="mono">{dayjs(v).format('YYYY-MM-DD')}</span>,
          },
          {
            title: '',
            width: 100,
            render: (_: unknown, r: User) => (
              <Space size={0}>
                {!cognitoAccounts && (
                  <Button
                    type="text"
                    size="small"
                    icon={<KeyOutlined />}
                    aria-label={t('ui.settings.resetPassword')}
                    onClick={() => {
                      pwForm.resetFields();
                      setResetting(r);
                    }}
                  />
                )}
                <Popconfirm
                  title={`${t('ui.common.delete')} ${r.username}?`}
                  disabled={r.id === me?.id}
                  onConfirm={() =>
                    api(`/api/users/${r.id}`, { method: 'DELETE' })
                      .then(refresh)
                      .catch((e) => message.error(errText(e)))
                  }
                >
                  <Button type="text" size="small" danger disabled={r.id === me?.id} icon={<DeleteOutlined />} aria-label="delete" />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={adding}
        title={t('ui.settings.addUser')}
        onCancel={() => setAdding(false)}
        okText={t('ui.common.create')}
        onOk={async () => {
          const v = await addForm.validateFields();
          try {
            await api('/api/users', { body: v });
            message.success(t('ui.mg.userCreated'));
            setAdding(false);
            refresh();
          } catch (e) {
            message.error(errText(e));
          }
        }}
      >
        <Form form={addForm} layout="vertical" requiredMark={false} initialValues={{ role: 'user' }}>
          <Form.Item
            name="username"
            label={t('ui.auth.username')}
            rules={[{ required: true, pattern: /^[a-zA-Z0-9_.-]{3,32}$/, message: t('mg.errors.invalid_username') }]}
          >
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item name="displayName" label={t('ui.auth.displayName')}>
            <Input />
          </Form.Item>
          <Form.Item
            name="password"
            label={t('ui.auth.password')}
            extra={t('ui.mg.newPw')}
            rules={[{ required: true, min: 8, message: t('ui.auth.tooShort') }]}
          >
            <Input.Password autoComplete={'new-password'} />
          </Form.Item>
          <Form.Item name="role" label={t('ui.settings.role')}>
            <Select
              options={[
                { value: 'user', label: t('ui.settings.user') },
                { value: 'admin', label: t('ui.settings.admin') },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        open={!!resetting}
        title={`${t('ui.settings.resetPassword')} · ${resetting?.username ?? ''}`}
        onCancel={() => setResetting(null)}
        onOk={async () => {
          const v = await pwForm.validateFields();
          await patch(resetting!.id, { password: v.password });
          setResetting(null);
          message.success(t('ui.common.saved'));
        }}
      >
        <Form form={pwForm} layout="vertical">
          <Form.Item name="password" label={t('ui.mg.newPw')} rules={[{ required: true, min: 8, message: t('ui.auth.tooShort') }]}>
            <Input.Password autoComplete={'new-password'} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
