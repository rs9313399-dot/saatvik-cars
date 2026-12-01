export function isValidLeadPhone(value: string): boolean {
  const phone = value.replace(/\s+/g, '').trim();
  const digits = phone.replace(/\D/g, '');
  return /^\+?[0-9()\-]{7,20}$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

export function normalizeLeadPhoneForDuplicate(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function getWhatsAppPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (phone.trim().startsWith('+') && digits.length >= 8 && digits.length <= 15) return digits;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}

export function isValidLeadDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
