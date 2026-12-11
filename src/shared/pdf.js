import { jsPDF } from 'jspdf';
import { barcodeDataUrl, qrDataUrl } from './codes.js';

const addr = (a = {}) =>
  [a.name, a.company, a.street, `${a.zip || ''} ${a.city || ''}`.trim(), a.country].filter(Boolean);

function block(doc, title, a, x, y, { size = 11, w = 80 } = {}) {
  doc.setFont('helvetica', 'bold').setFontSize(7).setTextColor(110).text(title.toUpperCase(), x, y);
  doc.setFont('helvetica', 'normal').setFontSize(size).setTextColor(0);
  let yy = y + size * 0.42 + 1;
  addr(a).forEach((line, i) => {
    if (i === 0) doc.setFont('helvetica', 'bold');
    const wrapped = doc.splitTextToSize(line, w);
    doc.text(wrapped, x, yy);
    yy += wrapped.length * (size * 0.42 + 0.8);
    doc.setFont('helvetica', 'normal');
  });
  return yy;
}

function logoImg(doc, logo, x, y, maxW, maxH) {
  if (!logo) return;
  try {
    const p = doc.getImageProperties(logo);
    const r = Math.min(maxW / p.width, maxH / p.height);
    doc.addImage(logo, p.fileType, x, y, p.width * r, p.height * r);
  } catch { /* Logo nicht darstellbar: ohne Logo weiter */ }
}

// ---------- Versandetikett (Brief: 100x60 mm quer, Paket: 100x150 mm hoch) ----------
export async function labelPdf(s, logo) {
  const isParcel = s.type === 'paket';
  const W = 100, H = isParcel ? 150 : 60;
  const doc = new jsPDF({ unit: 'mm', format: [W, H], orientation: isParcel ? 'portrait' : 'landscape' });
  const qr = await qrDataUrl(s.number, 400);
  const bar = barcodeDataUrl(s.number);

  doc.setLineWidth(0.4).rect(2, 2, W - 4, H - 4);
  logoImg(doc, logo, W - 30, 4, 24, 10);
  doc.setFont('helvetica', 'bold').setFontSize(9).text(isParcel ? 'PAKET' : 'BRIEF', 6, 8);

  if (isParcel) {
    block(doc, 'Absender', s.sender, 6, 16, { size: 8, w: 85 });
    doc.line(6, 38, W - 6, 38);
    block(doc, 'Empfänger', s.recipient, 6, 44, { size: 13, w: 85 });
    doc.line(6, 84, W - 6, 84);
    doc.setFontSize(8).setFont('helvetica', 'normal')
      .text(`Gewicht: ${s.weightKg} kg   Maße: ${s.dims?.l}×${s.dims?.w}×${s.dims?.h} cm`, 6, 90);
    doc.text(`Versanddatum: ${s.shipDate || '–'}`, 6, 95);
    doc.addImage(qr, 'PNG', W - 36, 98, 30, 30);
    doc.addImage(bar, 'PNG', 6, 106, 54, 14);
    doc.setFont('helvetica', 'bold').setFontSize(11).text(s.number, 6, 126);
  } else {
    block(doc, 'Absender', s.sender, 6, 14, { size: 7, w: 42 });
    block(doc, 'Empfänger', s.recipient, 6, 30, { size: 10, w: 60 });
    doc.addImage(qr, 'PNG', W - 30, 20, 24, 24);
    doc.addImage(bar, 'PNG', 56, 46, 38, 7);
    doc.setFont('helvetica', 'bold').setFontSize(8).text(s.number, 6, 55);
  }
  return doc;
}

// ---------- Packliste ----------
// Hinweis: Allgemeine Packliste mit den geforderten Pflichtangaben. Es wird bewusst
// KEINE VDA-Konformität behauptet; das Layout muss gegen die Original-Vorlage geprüft werden.
export async function packlistPdf(s, logo) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const qr = await qrDataUrl(s.number, 300);
  const bar = barcodeDataUrl(s.number);
  logoImg(doc, logo, 15, 12, 40, 16);
  doc.setFont('helvetica', 'bold').setFontSize(20).text('Packliste', 195, 20, { align: 'right' });
  doc.setFontSize(10).setFont('helvetica', 'normal')
    .text(`Sendungsnummer: ${s.number}`, 195, 27, { align: 'right' })
    .text(`Versanddatum: ${s.shipDate || '–'}`, 195, 32, { align: 'right' });
  doc.setDrawColor(30, 58, 95).setLineWidth(0.6).line(15, 36, 195, 36);

  block(doc, 'Absender', s.sender, 15, 44, { size: 10, w: 80 });
  block(doc, 'Empfänger', s.recipient, 110, 44, { size: 10, w: 80 });

  let y = 82;
  doc.setFont('helvetica', 'bold').setFontSize(9).setFillColor(30, 58, 95).setTextColor(255);
  doc.rect(15, y, 180, 7, 'F');
  doc.text('Pos.', 17, y + 5);
  doc.text('Artikelbezeichnung', 29, y + 5);
  doc.text('Artikel-Nr.', 92, y + 5);
  doc.text('Menge', 122, y + 5);
  doc.text('Beschreibung', 138, y + 5);
  doc.setTextColor(0).setFont('helvetica', 'normal');
  y += 7;
  (s.items || []).forEach((it, i) => {
    const name = doc.splitTextToSize(it.name || '', 60);
    const desc = doc.splitTextToSize(it.description || '', 55);
    const h = Math.max(name.length, desc.length, 1) * 4.5 + 3;
    if (y + h > 260) { doc.addPage(); y = 20; }
    doc.text(String(i + 1), 17, y + 5);
    doc.text(name, 29, y + 5);
    doc.text(it.articleNo || '–', 92, y + 5);
    doc.text(String(it.qty), 122, y + 5);
    doc.text(desc, 138, y + 5);
    doc.setDrawColor(210).setLineWidth(0.2).line(15, y + h, 195, y + h);
    y += h;
  });
  y = Math.max(y + 8, 0);
  if (y > 250) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'bold').setFontSize(10)
    .text(`Gesamtgewicht: ${s.weightKg} kg`, 15, y)
    .text(`Paketmaße (L×B×H): ${s.dims?.l} × ${s.dims?.w} × ${s.dims?.h} cm`, 15, y + 6)
    .text(`Positionen: ${(s.items || []).length}   Gesamtmenge: ${(s.items || []).reduce((a, b) => a + Number(b.qty || 0), 0)}`, 15, y + 12);
  doc.addImage(qr, 'PNG', 165, y - 4, 28, 28);
  doc.addImage(bar, 'PNG', 15, y + 18, 60, 10);
  doc.setFontSize(8).setFont('helvetica', 'normal').setTextColor(120)
    .text(`Erstellt am ${new Date().toLocaleString('de-DE')} – Packliste getrennt vom Versandetikett`, 15, 287);
  return doc;
}

// ---------- Zustellnachweis ----------
export async function proofPdf(s, delivery, signaturePng, logo) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const qr = await qrDataUrl(s.number, 300);
  logoImg(doc, logo, 15, 12, 45, 18);
  doc.setFont('helvetica', 'bold').setFontSize(24).setTextColor(30, 58, 95).text('Zustellnachweis', 195, 24, { align: 'right' });
  doc.setDrawColor(30, 58, 95).setLineWidth(0.6).line(15, 36, 195, 36);

  doc.setTextColor(0).setFontSize(10).setFont('helvetica', 'bold').text('SENDUNGSNUMMER', 15, 46);
  doc.setFontSize(18).text(s.number, 15, 54);
  doc.addImage(qr, 'PNG', 160, 40, 35, 35);

  block(doc, 'Absender', s.sender, 15, 70, { size: 10, w: 80 });
  block(doc, 'Empfänger', s.recipient, 105, 70, { size: 10, w: 50 });

  const rows = [
    ['Name der empfangenden Person', delivery.receiverName],
    ['Datum und Uhrzeit', delivery.atLabel],
    ['Zusteller', delivery.courier],
    ['Status', 'Erfolgreich zugestellt'],
  ];
  let y = 112;
  rows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(110).text(k.toUpperCase(), 15, y);
    doc.setFont('helvetica', 'normal').setFontSize(12).setTextColor(0).text(String(v), 15, y + 6);
    y += 15;
  });
  doc.setDrawColor(150).setLineWidth(0.3).rect(15, y + 4, 180, 55);
  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(110).text('DIGITALE UNTERSCHRIFT', 18, y + 10);
  doc.addImage(signaturePng, 'PNG', 20, y + 12, 100, 42);
  doc.setFontSize(8).setTextColor(120).setFont('helvetica', 'normal')
    .text('Digital erfasste Originalunterschrift des Empfängers', 15, y + 66);
  return doc;
}

export const pdfBlob = (doc) => doc.output('blob');
export const saveBlob = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
