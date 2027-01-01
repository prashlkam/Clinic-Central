/**
 * Turns a phone number as typed in the patient record into the digits-only international
 * form WhatsApp needs. Numbers without a country code get the clinic's default one.
 * Returns null when the number cannot be used.
 * (Shared by the main process and the UI, so it must not import anything.)
 */
export function toWhatsAppNumber(phone?: string | null, defaultCountryCode = '91'): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else {
    digits = digits.replace(/^0+/, '');
    if (digits.length <= 10) digits = defaultCountryCode.replace(/\D/g, '') + digits;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/**
 * Stricter check used before sending without a person looking at the number first:
 * an Indian number must be a complete mobile number, so a mistyped one is refused.
 */
export function toAutoSendNumber(phone?: string | null, defaultCountryCode = '91'): string | null {
  const number = toWhatsAppNumber(phone, defaultCountryCode);
  if (!number || (number.startsWith('91') && !/^91[6-9]\d{9}$/.test(number))) return null;
  return number;
}
