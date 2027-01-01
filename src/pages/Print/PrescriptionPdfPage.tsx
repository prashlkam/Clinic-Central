import React, { useCallback, useEffect, useState } from 'react';
import { prescriptionsApi } from '../../api/clinic.api';
import { patientsApi } from '../../api/patients.api';
import PrescriptionPrint from '../../components/Print/PrescriptionPrint';

const setPdfState = (state: 'ready' | 'error') => { document.documentElement.dataset.pdfState = state; };

/** Shown only in the hidden window of electron/services/prescription-pdf.service.ts. */
const PrescriptionPdfPage: React.FC<{ id: number }> = ({ id }) => {
  const [data, setData] = useState<{ rx: any; patient: any } | null>(null);

  useEffect(() => {
    (async () => {
      const rx = await prescriptionsApi.getById(id);
      const patient = rx && await patientsApi.getById(rx.patient_id);
      if (!patient) throw new Error('Prescription not found');
      setData({ rx, patient });
    })().catch(() => setPdfState('error'));
  }, [id]);

  const onReady = useCallback(() => { document.fonts.ready.then(() => setPdfState('ready')); }, []);

  if (!data) return null;
  return <PrescriptionPrint prescription={data.rx} patient={data.patient} hideDiagnosis onClose={() => undefined} onReady={onReady} />;
};

export default PrescriptionPdfPage;
