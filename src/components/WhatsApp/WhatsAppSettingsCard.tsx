import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Modal, Segmented, Space, Switch, Typography, message } from 'antd';
import { SaveOutlined, WhatsAppOutlined } from '@ant-design/icons';
import RegisterNumberModal from './RegisterNumberModal';
import { whatsappApi, errorText } from '../../api/clinic.api';

/** Settings for sending prescriptions automatically through Meta's WhatsApp API. */
const WhatsAppSettingsCard: React.FC = () => {
  const [form] = Form.useForm();
  const [config, setConfig] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState<any>(null);
  const mode = Form.useWatch('mode', form);

  const reload = async () => {
    const c = await whatsappApi.getConfig();
    setConfig(c);
    form.setFieldsValue({ ...c, token: '' });
  };
  useEffect(() => { reload().catch(err => message.error(errorText(err))); }, []);

  const store = async (values: any) => {
    setBusy(true);
    try {
      const r = await whatsappApi.saveConfig(values);
      await reload();
      message.success('WhatsApp settings saved');
      if (!r.tokenPersisted) {
        Modal.warning({
          title: 'The access token is kept until you close the app',
          content: 'This computer has no secure password store (such as KWallet or GNOME Keyring) available, so the token is not saved to disk. Enter it again after each restart.',
        });
      }
    } catch (err) {
      message.error(errorText(err, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    let values: any;
    try { values = await form.validateFields(); } catch { return; }
    if (values.enabled && values.mode === 'live' && !(config?.enabled && config?.mode === 'live')) {
      Modal.confirm({
        title: 'Send to real patients?',
        content: 'New prescriptions will go to the patient\'s own number, and Meta charges for each delivered message.',
        okText: 'Send to patients',
        onOk: () => store(values),
      });
      return;
    }
    store(values);
  };

  const testConnection = async () => {
    setBusy(true);
    try {
      const r = await whatsappApi.testConnection();
      message.success(`Connected to ${r.number}${r.name ? ` (${r.name})` : ''}${r.status ? `. Status at Meta: ${r.status}` : ''}`, 5);
      reload();
    } catch (err) {
      message.error(errorText(err, 'Could not connect'), 8);
    } finally {
      setBusy(false);
    }
  };

  /** Looks the number up first, so the doctor sees exactly which one will be registered. */
  const openRegister = async () => {
    const v = form.getFieldsValue();
    if (config?.mode !== 'live' || v.phoneNumberId?.trim() !== config.phoneNumberId || v.token?.trim()) {
      message.warning('Press Save first, so that the number and token shown here are the ones used.');
      return;
    }
    setBusy(true);
    try {
      setRegistering(await whatsappApi.testConnection());
    } catch (err) {
      message.error(errorText(err, 'Could not connect'), 8);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={<><WhatsAppOutlined /> Send prescriptions on WhatsApp</>} style={{ marginTop: 16 }}>
      {config?.tokenProblem && <Alert type="error" showIcon style={{ marginBottom: 12 }} message={config.tokenProblem} />}
      {config?.enabled && config.missing.length > 0 &&
        <Alert type="warning" showIcon style={{ marginBottom: 12 }} message={`Nothing is sent yet. Still missing: ${config.missing.join(', ')}.`} />}
      {config?.ready && (config.mode === 'test'
        ? <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Test mode: every prescription goes to the test phone, never to a patient." />
        : <Alert type="success" showIcon style={{ marginBottom: 12 }} message="Live: prescriptions go to patients who have agreed." />)}
      <Form form={form} layout="vertical">
        <Space size={32} wrap>
          <Form.Item name="enabled" label="Sending" valuePropName="checked"><Switch checkedChildren="On" unCheckedChildren="Off" /></Form.Item>
          <Form.Item name="autoSend" label="Send new prescriptions when saved" valuePropName="checked"><Switch /></Form.Item>
          <Form.Item name="mode" label="Send to">
            <Segmented options={[{ value: 'test', label: 'Test phone' }, { value: 'live', label: 'Patients' }]} />
          </Form.Item>
        </Space>
        <Form.Item name="phoneNumberId" label="Phone number ID"
          extra="From the Meta app: WhatsApp → API Setup. This is not the phone number itself.">
          <Input />
        </Form.Item>
        <Form.Item name="token" label="Access token"
          extra={config?.hasToken ? 'A token is saved. Leave this empty to keep it.' : 'Kept encrypted on this computer and left out of backups.'}>
          <Input.Password autoComplete="off" placeholder={config?.hasToken ? '••••••••' : ''} />
        </Form.Item>
        {mode === 'live' ? (
          <>
            <Space wrap>
              <Form.Item name="templateName" label="Approved template name"><Input /></Form.Item>
              <Form.Item name="templateLanguage" label="Template language code"><Input placeholder="en" style={{ width: 160 }} /></Form.Item>
            </Space>
            <Form.Item label="Template text to register with Meta (category: utility, header: document)">
              <Typography.Paragraph copyable style={{ marginBottom: 0 }}>{config?.messageText}</Typography.Paragraph>
            </Form.Item>
          </>
        ) : (
          <Form.Item name="testRecipient" label="Test phone"
            extra="Your own WhatsApp number, added as a recipient under API Setup. Before testing, send any WhatsApp message from it to Meta's test number: test prescriptions are accepted for the next 24 hours.">
            <Input style={{ width: 220 }} />
          </Form.Item>
        )}
        <Form.Item name="apiVersion" label="Meta API version"><Input style={{ width: 120 }} /></Form.Item>
        <Space wrap>
          <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>Save</Button>
          <Button disabled={!config?.hasToken || !config?.phoneNumberId || busy} onClick={testConnection}>Check connection</Button>
          {mode === 'live' && <Button disabled={!config?.hasToken || busy} onClick={openRegister}>Register number…</Button>}
          {config?.hasToken && <Button danger disabled={busy} onClick={async () => { await whatsappApi.removeToken(); reload(); }}>Remove token</Button>}
        </Space>
      </Form>
      <RegisterNumberModal phone={registering} onClose={() => setRegistering(null)} />
    </Card>
  );
};

export default WhatsAppSettingsCard;
