import React, { useCallback, useEffect, useState } from 'react';
import { Table, Button, Space, Modal, Form, Input, DatePicker, Select, Popconfirm, Tooltip, Alert, message, Row, Col, Checkbox, notification } from 'antd';
import { PlusOutlined, PrinterOutlined, EditOutlined, DeleteOutlined, CopyOutlined, SaveOutlined, WhatsAppOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { prescriptionsApi, rxTemplatesApi, whatsappApi, errorText } from '../../../api/clinic.api';
import RxItemsEditor, { RxItem } from '../../../components/Crud/RxItemsEditor';
import { fmtDate } from '../../../components/Print/PrintPreview';
import PrescriptionPrint from '../../../components/Print/PrescriptionPrint';
import { WhatsAppStatusTag, isPending, mayHaveArrived } from '../../../components/WhatsApp/whatsappStatus';
import { PatientSummary } from '../../../types/patient.types';

const PrescriptionsTab: React.FC<{ patient: PatientSummary }> = ({ patient }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [items, setItems] = useState<RxItem[]>([]);
  const [printing, setPrinting] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const [waConfig, setWaConfig] = useState<any>(null);
  const [waMessages, setWaMessages] = useState<Record<number, any>>({});
  const [sendAfterSave, setSendAfterSave] = useState(false);
  const [notify, notifyHolder] = notification.useNotification();

  const reload = useCallback(async () => {
    try {
      setRows(await prescriptionsApi.listByPatient(patient.id));
    } catch (err) {
      message.error(errorText(err, 'Could not load prescriptions'));
    }
  }, [patient.id]);

  useEffect(() => { reload(); }, [reload]);

  const reloadWhatsApp = useCallback(async () => {
    try {
      const [config, list] = await Promise.all([whatsappApi.getConfig(), whatsappApi.latestByPatient(patient.id)]);
      setWaConfig(config);
      setWaMessages(Object.fromEntries(list.map((m: any) => [m.prescription_id, m])));
    } catch (err) {
      message.error(errorText(err, 'Could not load the WhatsApp status'));
    }
  }, [patient.id]);

  useEffect(() => { reloadWhatsApp(); }, [reloadWhatsApp]);

  // Follow a message until it has gone out
  const anyPending = Object.values(waMessages).some(isPending);
  useEffect(() => {
    if (!anyPending) return;
    const t = setInterval(reloadWhatsApp, 1500);
    return () => clearInterval(t);
  }, [anyPending, reloadWhatsApp]);

  /** Why this patient's prescriptions cannot be sent, or null when they can. */
  const whyNotSend = !waConfig?.enabled ? 'WhatsApp sending is switched off in Settings'
    : waConfig.missing.length ? `Missing in Settings: ${waConfig.missing.join(', ')}`
    : !patient.whatsapp_opt_in ? 'The patient has not agreed to WhatsApp (Edit patient)'
    : null;

  const sendWhatsApp = async (rxId: number, resend = false) => {
    try {
      const sent = await whatsappApi.sendPrescription(rxId, resend);
      const key = `wa-${sent.id}`;
      const cancel = async () => {
        notify.destroy(key);
        const r = await whatsappApi.cancel(sent.id);
        if (r.cancelled) message.info('WhatsApp message cancelled');
        else message.warning('Too late to cancel: it has already been sent');
        reloadWhatsApp();
      };
      notify.info({
        key,
        duration: sent.undoSeconds,
        showProgress: true,
        pauseOnHover: false,
        message: `Sending on WhatsApp in ${sent.undoSeconds} seconds`,
        description: `${sent.mode === 'test' ? 'Test phone' : `${patient.first_name} ${patient.last_name}`}: +${sent.to}`,
        btn: <Button size="small" onClick={cancel}>Cancel sending</Button>,
      });
    } catch (err) {
      Modal.error({ title: 'Not sent on WhatsApp', content: errorText(err) });
    }
    reloadWhatsApp();
  };

  const askAndSend = (rx: any) => {
    if (!mayHaveArrived(waMessages[rx.id])) { sendWhatsApp(rx.id); return; }
    Modal.confirm({
      title: 'Send this prescription again?',
      content: 'The patient may receive a second copy.',
      okText: 'Send again',
      onOk: () => { sendWhatsApp(rx.id, true); },
    });
  };

  const openForm = (rx: any | null, copy = false) => {
    rxTemplatesApi.list().then(setTemplates).catch(() => setTemplates([]));
    setEditing(copy ? null : rx);
    // Only new prescriptions go out by themselves; an edited one is sent when asked for
    setSendAfterSave((!rx || copy) && !whyNotSend && !!waConfig?.autoSend);
    form.resetFields();
    form.setFieldsValue({
      prescription_date: rx && !copy ? dayjs(rx.prescription_date) : dayjs(),
      diagnosis: rx?.diagnosis, advice: rx?.advice,
      follow_up_date: rx?.follow_up_date && !copy ? dayjs(rx.follow_up_date) : null,
    });
    setItems(rx ? rx.items.map(({ medicine_name, strength, frequency, duration, instructions }: any) =>
      ({ medicine_name, strength, frequency, duration, instructions })) : [{ medicine_name: '' }]);
    setOpen(true);
  };

  const applyTemplate = (id: number) => {
    const t = templates.find(x => x.id === id);
    if (!t) return;
    setItems([...items.filter(i => i.medicine_name.trim()), ...t.items]);
    if (t.diagnosis && !form.getFieldValue('diagnosis')) form.setFieldValue('diagnosis', t.diagnosis);
    if (t.advice && !form.getFieldValue('advice')) form.setFieldValue('advice', t.advice);
  };

  const saveAsTemplate = () => {
    let name = '';
    Modal.confirm({
      title: 'Save as prescription template',
      content: <Input placeholder="Template name, e.g. Post extraction" onChange={e => { name = e.target.value; }} />,
      okText: 'Save template',
      onOk: async () => {
        try {
          await rxTemplatesApi.save({ name, diagnosis: form.getFieldValue('diagnosis'), advice: form.getFieldValue('advice'), items });
          message.success('Template saved');
          setTemplates(await rxTemplatesApi.list());
        } catch (err) {
          message.error(errorText(err, 'Could not save template'));
          throw err;
        }
      },
    });
  };

  const save = async () => {
    let values: any;
    try { values = await form.validateFields(); } catch { return; }
    setSaving(true);
    try {
      const saved = await prescriptionsApi.save({
        id: editing?.id,
        patient_id: patient.id,
        prescription_date: values.prescription_date.format('YYYY-MM-DD'),
        diagnosis: values.diagnosis || null,
        advice: values.advice || null,
        follow_up_date: values.follow_up_date ? values.follow_up_date.format('YYYY-MM-DD') : null,
        items,
      });
      message.success('Prescription saved');
      setOpen(false);
      reload();
      if (sendAfterSave && !whyNotSend) {
        sendWhatsApp(saved.id, mayHaveArrived(waMessages[saved.id]));
      } else {
        if (saved.cancelledMessages > 0) message.warning('The earlier version was still waiting to go out on WhatsApp and was cancelled.', 6);
        reloadWhatsApp();
      }
    } catch (err) {
      message.error(errorText(err, 'Could not save prescription'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {notifyHolder}
      <div style={{ textAlign: 'right', marginBottom: 12 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm(null)}>New prescription</Button>
      </div>
      <Table size="small" rowKey="id" dataSource={rows} pagination={rows.length > 15 ? { pageSize: 15 } : false}
        locale={{ emptyText: 'No prescriptions yet' }}
        columns={[
          { title: 'Date', dataIndex: 'prescription_date', width: 120, render: fmtDate },
          { title: 'Diagnosis', dataIndex: 'diagnosis', ellipsis: true },
          { title: 'Medicines', render: (_: any, r: any) => r.items.map((i: any) => i.medicine_name).join(', '), ellipsis: true },
          { title: 'Follow-up', dataIndex: 'follow_up_date', width: 120, render: fmtDate },
          ...(waConfig?.enabled || Object.keys(waMessages).length ? [{ title: 'WhatsApp', width: 130, render: (_: any, r: any) => <WhatsAppStatusTag msg={waMessages[r.id]} /> }] : []),
          {
            title: '', width: waConfig?.enabled ? 165 : 135, align: 'right' as const,
            render: (_: any, r: any) => (
              <Space size={4} style={{ whiteSpace: 'nowrap' }}>
                <Tooltip title="Print"><Button size="small" icon={<PrinterOutlined />} onClick={() => setPrinting(r)} /></Tooltip>
                {waConfig?.enabled && (
                  <Tooltip title={whyNotSend || (mayHaveArrived(waMessages[r.id]) ? 'Send again on WhatsApp' : 'Send on WhatsApp')}>
                    <Button size="small" icon={<WhatsAppOutlined />} disabled={!!whyNotSend || isPending(waMessages[r.id])} onClick={() => askAndSend(r)} />
                  </Tooltip>
                )}
                <Tooltip title="Repeat (copy to a new prescription)"><Button size="small" icon={<CopyOutlined />} onClick={() => openForm(r, true)} /></Tooltip>
                <Tooltip title="Edit"><Button size="small" icon={<EditOutlined />} onClick={() => openForm(r)} /></Tooltip>
                <Popconfirm title="Delete this prescription?" okText="Delete" okButtonProps={{ danger: true }}
                  onConfirm={() => prescriptionsApi.delete(r.id).then(reload).catch((e: any) => message.error(errorText(e)))}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]} />

      <Modal title={editing ? 'Edit prescription' : 'New prescription'} open={open} width={920} destroyOnHidden maskClosable={false}
        onCancel={() => setOpen(false)} onOk={save} okText="Save" confirmLoading={saving}>
        {patient.allergies && <Alert type="error" showIcon style={{ marginBottom: 12 }} message={`Allergies: ${patient.allergies}`} />}
        {patient.current_medications && <Alert type="info" showIcon style={{ marginBottom: 12 }} message={`Current medication: ${patient.current_medications}`} />}
        <Form form={form} layout="vertical">
          <Row gutter={16}>
            <Col span={6}><Form.Item name="prescription_date" label="Date" rules={[{ required: true }]}><DatePicker format="DD-MM-YYYY" style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={12}><Form.Item name="diagnosis" label="Diagnosis"><Input /></Form.Item></Col>
            <Col span={6}><Form.Item name="follow_up_date" label="Follow-up on"><DatePicker format="DD-MM-YYYY" style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Space style={{ marginBottom: 8 }} wrap>
            <Select style={{ width: 260 }} placeholder="Add medicines from a template" value={null} onChange={applyTemplate}
              options={templates.map(t => ({ value: t.id, label: t.name }))} notFoundContent="No templates saved yet" />
            <Button icon={<SaveOutlined />} onClick={saveAsTemplate} disabled={!items.some(i => i.medicine_name.trim())}>Save as template</Button>
          </Space>
          <RxItemsEditor value={items} onChange={setItems} />
          <Form.Item name="advice" label="Advice" style={{ marginTop: 12 }}><Input.TextArea rows={2} /></Form.Item>
          {waConfig?.enabled && (
            <Checkbox checked={sendAfterSave && !whyNotSend} disabled={!!whyNotSend} onChange={e => setSendAfterSave(e.target.checked)}>
              Send on WhatsApp after saving
              {whyNotSend ? ` (${whyNotSend})` : waConfig.mode === 'test' ? ' (test phone)' : ` to ${patient.phone_primary}`}
            </Checkbox>
          )}
        </Form>
      </Modal>

      <PrescriptionPrint prescription={printing} patient={patient} onClose={() => setPrinting(null)} />
    </div>
  );
};

export default PrescriptionsTab;
