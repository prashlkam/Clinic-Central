import React from 'react';
import { Tag, Tooltip } from 'antd';

const STATUS: Record<string, { color: string; label: string; help: string }> = {
  queued: { color: 'blue', label: 'Queued', help: 'Waiting to be sent' },
  sending: { color: 'blue', label: 'Sending', help: 'Being sent now' },
  accepted: { color: 'green', label: 'Accepted', help: 'WhatsApp accepted the message. Delivery to the phone is not confirmed.' },
  delivered: { color: 'green', label: 'Delivered', help: 'Delivered to the phone' },
  read: { color: 'green', label: 'Read', help: 'Opened by the patient' },
  failed: { color: 'red', label: 'Failed', help: 'Not sent' },
  unknown: { color: 'orange', label: 'Unknown', help: 'It may or may not have been sent' },
  cancelled: { color: 'default', label: 'Cancelled', help: 'Not sent' },
};

export const isPending = (m: any) => m?.status === 'queued' || m?.status === 'sending';
/** Sending again could give the patient a second copy. */
export const mayHaveArrived = (m: any) => ['accepted', 'delivered', 'read', 'unknown'].includes(m?.status);

export const WhatsAppStatusTag: React.FC<{ msg?: any }> = ({ msg }) => {
  if (!msg) return null;
  const s = STATUS[msg.status];
  return (
    <Tooltip title={<>
      <div>{msg.error || s.help}</div>
      <div>{msg.mode === 'test' ? 'Test message to' : 'To'} +{msg.to_number}</div>
      {mayHaveArrived(msg) && !!msg.edited_since && <div>The prescription was edited after this was sent.</div>}
    </>}>
      <Tag color={s.color} style={{ marginInlineEnd: 0 }}>
        {s.label}{msg.mode === 'test' ? ' (test)' : ''}{mayHaveArrived(msg) && msg.edited_since ? ' *' : ''}
      </Tag>
    </Tooltip>
  );
};
