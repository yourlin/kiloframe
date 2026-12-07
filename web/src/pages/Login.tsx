import { useState } from 'react';
import { Button, Form, Input, Typography } from 'antd';
import { ArrowRightOutlined, LockOutlined, UserOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useAuthConfig } from '../lib/hooks';
import { setLanguage } from '../lib/i18n';
import { Brand } from '../components/Brand';
import { ThemeSwitcher } from '../components/ThemeSwitcher';

export function Login() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { data: authConfig, isLoading: configLoading } = useAuthConfig();
  // Cloud: a failed Cognito sign-in comes back as /?auth_error=<code>
  const [authError] = useState(() => new URLSearchParams(window.location.search).get('auth_error'));
  async function onFinish(v: { username: string; password: string }) {
    setLoading(true);
    setErr(null);
    try {
      const r = await api('/api/auth/login', { body: v });
      qc.setQueryData(['me'], r.user);
      window.history.replaceState(null, '', '/');
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 429 ? t('ui.auth.throttled') : t('ui.auth.invalid'));
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="login-page">
      <section className="login-story">
        <img className="login-art" src="/brand/botanical-still-life.png" alt="" />
        <Brand />
        <div className="login-story-copy rise">
          <div className="eyebrow">{t('ui.design.loginEyebrow')}</div>
          <h1>{t('ui.design.loginTitle')}</h1>
          <p>{t('ui.design.loginSub')}</p>
          <div className="login-media-labels">
            <span>{t('ui.nav.image')}</span>
            <span>{t('ui.nav.video')}</span>
            <span>{t('ui.nav.music')}</span>
          </div>
        </div>
        <div className="login-story-footer">{t('ui.design.loginBrandLine')}</div>
      </section>
      <section className="login-form-panel">
        <div className="login-form rise rise-1">
          <div className="login-preferences">
            <ThemeSwitcher />
            <Button type="text" onClick={() => setLanguage(i18n.language === 'en' ? 'zh' : 'en')}>
              {i18n.language === 'en' ? '中文' : 'EN'}
            </Button>
          </div>
          <div className="login-heading">
            <h2>{t('ui.auth.welcome')}</h2>
          </div>
          <Typography.Text type="secondary">{t('ui.design.loginNote')}</Typography.Text>
          {authConfig?.kind === 'cognito' ? (
            <>
              {authError && (
                <Typography.Paragraph type="danger" role="alert">
                  {t(`ui.auth.cognitoErrors.${authError}`, { defaultValue: t('ui.auth.cognitoFailed') })}
                </Typography.Paragraph>
              )}
              <Button type="primary" size="large" block href={authConfig.loginUrl} icon={<ArrowRightOutlined />}>
                {t('ui.auth.login')}
              </Button>
            </>
          ) : configLoading ? null : (
            <Form layout="vertical" size="large" onFinish={onFinish} requiredMark={false}>
              <Form.Item name="username" label={t('ui.auth.username')} rules={[{ required: true }]} initialValue="admin">
                <Input prefix={<UserOutlined />} autoComplete="username" />
              </Form.Item>
              <Form.Item name="password" label={t('ui.auth.password')} rules={[{ required: true }]}>
                <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
              </Form.Item>
              {err && (
                <Typography.Paragraph type="danger" role="alert">
                  {err}
                </Typography.Paragraph>
              )}
              <Button type="primary" htmlType="submit" block loading={loading} icon={<ArrowRightOutlined />}>
                {t('ui.auth.login')}
              </Button>
            </Form>
          )}
          <p className="login-footer">{t('ui.design.loginFooter')}</p>
        </div>
      </section>
    </div>
  );
}
