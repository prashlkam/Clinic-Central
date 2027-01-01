import React, { useEffect, useState } from 'react';
import { Alert, Form, Input, Modal } from 'antd';
import { whatsappApi, errorText } from '../../api/clinic.api';

interface Props {
  /** The number as Meta reports it, or null when closed */
  phone: { number: string; name: string; status: string } | null;
  onClose: () => void;
}

/** One-time registration of the clinic's real number with Meta. */
const RegisterNumberModal: React.FC<Props> = ({ phone, onClose }) => {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (phone) setError(null); }, [phone]);

  const register = async () => {
    let values: any;
    try { values = await form.validateFields(); } catch { return; }
    setBusy(true);
    setError(null);
    try {
      await whatsappApi.registerNumber(values.pin);
      onClose();
      Modal.success({
        title: 'Number registered',
        content: `${phone?.number} is registered with WhatsApp. Keep the PIN somewhere safe: Meta asks for it if the number is registered again.`,
      });
    } catch (err) {
      setError(errorText(err, 'Could not register the number'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Register number with WhatsApp" open={!!phone} destroyOnHidden maskClosable={false} closable={!busy}
      okText="Register" confirmLoading={busy} cancelButtonProps={{ disabled: busy }} onOk={register} onCancel={onClose}>
      <p>Number: <strong>{phone?.number}</strong>{phone?.name ? ` (${phone.name})` : ''}</p>
      {phone?.status === 'CONNECTED' && <Alert type="success" showIcon style={{ marginBottom: 12 }}
        message="This number is already connected. Register it again only if Meta asks you to, for example after its display name changes." />}
      <p>
        Choose a 6-digit PIN and write it down. It becomes the number's two-step verification PIN.
        If the number already has a PIN, enter that one.
      </p>
      {error && <Alert type="error" showIcon style={{ marginBottom: 12 }} message={error} />}
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="pin" label="PIN" rules={[{ required: true, pattern: /^\d{6}$/, message: 'Enter exactly 6 digits' }]}>
          <Input.Password maxLength={6} inputMode="numeric" autoComplete="off" style={{ width: 180 }} />
        </Form.Item>
        <Form.Item name="pinAgain" label="PIN again" dependencies={['pin']} rules={[
          ({ getFieldValue }) => ({
            validator: (_, v) => (v === getFieldValue('pin') ? Promise.resolve() : Promise.reject(new Error('The two PINs are different'))),
          }),
        ]}>
          <Input.Password maxLength={6} inputMode="numeric" autoComplete="off" style={{ width: 180 }} />
        </Form.Item>
      </Form>
      <p style={{ color: '#888', fontSize: 12 }}>The app does not store the PIN. Meta allows 10 attempts in 72 hours.</p>
    </Modal>
  );
};

export default RegisterNumberModal;
