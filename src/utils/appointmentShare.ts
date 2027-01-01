import dayjs from 'dayjs';

export { toWhatsAppNumber } from '../../electron/utils/phone';

/** Settings keys used for WhatsApp messages (stored in the generic settings table). */
export const WHATSAPP_SETTING_DEFAULTS = {
  whatsapp_country_code: '91',
  whatsapp_confirmation_template:
    'Hello {patient}, your appointment at {clinic} is booked for {date} at {time}. Please reply to this message if you need to reschedule. Thank you!',
  whatsapp_reminder_template:
    'Hello {patient}, this is a reminder of your appointment at {clinic} on {date} at {time}. Please reply to this message if you need to reschedule. See you soon!',
};

export type WhatsAppMessageType = 'confirmation' | 'reminder';

export interface ShareableAppointment {
  patient_name?: string;
  patient_email?: string | null;
  patient_phone?: string | null;
  treatment_name?: string | null;
  appointment_date: string;
  duration_minutes: number;
  notes?: string | null;
}

/** Fills {patient}, {clinic}, {date}, {time}, {treatment}, {doctor} and {phone} in a template. */
export function fillTemplate(
  template: string,
  appt: ShareableAppointment,
  ctx: { clinicName?: string; clinicPhone?: string; doctorName?: string },
): string {
  const when = dayjs(appt.appointment_date);
  const values: Record<string, string> = {
    patient: appt.patient_name || '',
    clinic: ctx.clinicName || 'the clinic',
    date: when.format('dddd, D MMMM YYYY'),
    time: when.format('h:mm A'),
    treatment: appt.treatment_name || '',
    doctor: ctx.doctorName || '',
    phone: ctx.clinicPhone || '',
  };
  return template
    .replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key] : match))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Click-to-chat link: opens WhatsApp (app or web) with the message typed in, ready to send. */
export function buildWhatsAppUrl(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
