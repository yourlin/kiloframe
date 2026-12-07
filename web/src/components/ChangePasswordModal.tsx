import { App as AntApp, Form, Input, Modal, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';

const ERR: Record<string, string> = {
  wrong_current_password: 'auth.wrongCurrent',
  password_too_short: 'auth.tooShort',
  password_is_default: 'auth.isDefault',
};

/** Change password; with forced=true it forces changing the default password on first login (not closable). */
export function ChangePasswordModal({ open, forced = false, onClose }: { open: boolean; forced?: boolean; onClose?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const [form] = Form.useForm();
  async function submit() {
    const v = await form.validateFields();
    try {
      await api('/api/auth/change-password', { body: { currentPassword: v.current, newPassword: v.next } });
      message.success(t('ui.auth.changed'));
      form.resetFields();
      await qc.invalidateQueries({ queryKey: ['me'] });
      onClose?.();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      message.error(t(ERR[code] ?? 'auth.wrongCurrent'));
    }
  }
  return (
    <Modal
      open={open}
      title={
        <span className="display" style={{ fontSize: 26 }}>
          {t('ui.auth.changePassword')}
        </span>
      }
      onOk={submit}
      okText={t('ui.common.save')}
      onCancel={forced ? undefined : onClose}
      closable={!forced}
      mask={{ closable: !forced }}
      cancelButtonProps={forced ? { style: { display: 'none' } } : undefined}
    >
      {forced && <Typography.Paragraph type="warning">{t('ui.auth.mustChange')}</Typography.Paragraph>}
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item name="current" label={t('ui.auth.current')} rules={[{ required: true }]}>
          <Input.Password autoComplete={'current-password'} />
        </Form.Item>
        <Form.Item
          name="next"
          label={t('ui.auth.newPassword')}
          rules={[
            { required: true },
            { min: 8, message: t('ui.auth.tooShort') },
            { validator: (_, v) => (v === 'password' ? Promise.reject(new Error(t('ui.auth.isDefault'))) : Promise.resolve()) },
          ]}
        >
          <Input.Password autoComplete={'new-password'} />
        </Form.Item>
        <Form.Item
          name="confirm"
          label={t('ui.auth.confirmPassword')}
          dependencies={['next']}
          rules={[
            { required: true },
            ({ getFieldValue }) => ({
              validator: (_, v) => (v === getFieldValue('next') ? Promise.resolve() : Promise.reject(new Error(t('ui.auth.mismatch')))),
            }),
          ]}
        >
          <Input.Password autoComplete={'new-password'} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
