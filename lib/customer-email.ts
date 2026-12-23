// One mailbox only. No display names, address lists or empty domain labels.
export function validCustomerEmail(value: string) {
  if (!value || value.length > 254 || /[\s\x00-\x1f\x7f<>(),;:"\\]/.test(value)) return false;
  const [local, domain, extra] = value.split('@');
  if (!local || local.length > 64 || !domain || extra !== undefined ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every(label =>
    label.length > 0 && label.length <= 63 && !label.startsWith('-') &&
    !label.endsWith('-') && /^[A-Za-z0-9-]+$/.test(label));
}
