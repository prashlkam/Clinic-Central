import React from 'react';
import dayjs from 'dayjs';
import PrintPreview, { fmtDate } from './PrintPreview';

export const patientAge = (dob?: string | null) =>
  dob ? `${dayjs().diff(dayjs(dob), 'year')} yrs` : '';

interface Props {
  prescription: any | null;
  patient: any;
  onClose: () => void;
  /** Left out of the copy that goes over WhatsApp */
  hideDiagnosis?: boolean;
  onReady?: () => void;
}

/** A prescription on the clinic letterhead: used for printing and for the WhatsApp PDF. */
const PrescriptionPrint: React.FC<Props> = ({ prescription, patient, onClose, hideDiagnosis, onReady }) => (
  <PrintPreview open={!!prescription} title="Prescription" onClose={onClose} onReady={onReady}
    meta={prescription ? [
      ['Patient', `${patient.first_name} ${patient.last_name}`],
      ['Date', fmtDate(prescription.prescription_date)],
      ['Age / Gender', [patientAge(patient.date_of_birth), patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : patient.gender ? 'Other' : ''].filter(Boolean).join(' / ')],
      ['Phone', patient.phone_primary],
      ['Allergies', patient.allergies],
      ['Diagnosis', hideDiagnosis ? null : prescription.diagnosis],
    ] : []}
    footer={prescription?.follow_up_date ? <div><strong>Next visit:</strong> {fmtDate(prescription.follow_up_date)}</div> : undefined}>
    {prescription && (
      <>
        <div style={{ fontSize: 26, fontWeight: 700, fontFamily: 'serif' }}>℞</div>
        <table className="print-table">
          <thead><tr><th style={{ width: 28 }}>#</th><th>Medicine</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead>
          <tbody>
            {prescription.items.map((i: any, idx: number) => (
              <tr key={idx}>
                <td>{idx + 1}</td>
                <td><strong>{i.medicine_name}</strong>{i.strength ? ` ${i.strength}` : ''}</td>
                <td>{i.frequency}</td><td>{i.duration}</td><td>{i.instructions}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {prescription.advice && (<><div className="print-section-title">Advice</div><div style={{ whiteSpace: 'pre-wrap' }}>{prescription.advice}</div></>)}
      </>
    )}
  </PrintPreview>
);

export default PrescriptionPrint;
