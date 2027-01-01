import React, { useEffect } from 'react';
import { Button, notification } from 'antd';
import { useNavigate } from 'react-router-dom';
import { whatsappApi } from '../../api/clinic.api';

/** Tells the doctor about a prescription that did not go out, whichever screen is open. */
const WhatsAppProblemWatcher: React.FC = () => {
  const navigate = useNavigate();
  const [api, holder] = notification.useNotification();

  useEffect(() => {
    const check = async () => {
      const problems = await whatsappApi.takeProblems().catch(() => []);
      for (const p of problems) {
        const key = `whatsapp-${p.id}`;
        const waiting = p.status === 'queued';
        api[waiting ? 'warning' : 'error']({
          key,
          duration: 0,
          message: `${p.first_name} ${p.last_name}: prescription ${waiting ? 'not sent yet' : p.status === 'unknown' ? 'may not have been sent' : 'not sent'} on WhatsApp`,
          description: waiting ? `${p.error} The app keeps trying for 24 hours.` : p.error,
          btn: <Button size="small" onClick={() => { api.destroy(key); navigate(`/patients/${p.patient_id}`); }}>Open patient</Button>,
        });
      }
    };
    check();
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, []);

  return holder;
};

export default WhatsAppProblemWatcher;
