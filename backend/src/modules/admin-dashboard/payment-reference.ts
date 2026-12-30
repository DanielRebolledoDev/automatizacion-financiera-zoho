// Mismo identificador y formato que paymentReceiptPdf. El ID local es distinto.
export const paymentReference = (value: string | null) =>
  value && /^[A-Za-z0-9_-]{1,100}$/.test(value) ? value : null;
