import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

export const qrDataUrl = (text, size = 300) =>
  QRCode.toDataURL(text, { margin: 1, width: size, errorCorrectionLevel: 'M' });

export function barcodeDataUrl(text) {
  const canvas = document.createElement('canvas');
  JsBarcode(canvas, text, { format: 'CODE128', displayValue: false, margin: 0, height: 80, width: 3 });
  return canvas.toDataURL('image/png');
}
