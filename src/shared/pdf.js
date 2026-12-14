import { jsPDF } from 'jspdf';
import { barcodeDataUrl, qrDataUrl } from './codes.js';
import { breakMs, dmy, dur, hm, shiftStats, toMs, workMs } from './shiftmath.js';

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

// ---------- VDA-Etikett (Aufbau nach dem gezeigten Muster, A5 quer) ----------
// Packstück-ID: "UN" + Lieferantennummer + 9-stellige laufende Nummer (JJ + 7 Stellen aus der Sendungsnummer)
export function vdaPackId(s) {
  const [, year = '0000', n = '0'] = String(s.number || '').split('-');
  const serial = year.slice(2) + n.padStart(7, '0');
  const supplier = String(s.vda?.supplierNo || '').replace(/\s+/g, '');
  return { display: `UN ${supplier} ${serial}`, barcode: `1JUN${supplier}${serial}` };
}

function fit(doc, text, maxW, pt, minPt = 5) {
  doc.setFontSize(pt);
  while (pt > minPt && doc.getTextWidth(text) > maxW) {
    pt -= 0.5;
    doc.setFontSize(pt);
  }
}

export async function vdaLabelPdf(s) {
  const v = s.vda || {};
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' });
  // Koordinaten stammen aus dem Muster (Pixel) und werden auf 200 x 138 mm skaliert
  const K = 200 / 1467;
  const X = (px) => 5 + (px - 195) * K;
  const Y = (py) => 5 + (py - 372) * K;
  const W = (px) => px * K;
  const U = (t) => String(t ?? '').toUpperCase();

  const small = (t, x, y) => doc.setFont('helvetica', 'normal').setFontSize(6).setTextColor(0).text(t, X(x), Y(y));
  const big = (t, x, y, maxPx, pt, { align = 'left', bold = true } = {}) => {
    const txt = U(t);
    if (!txt) return;
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setTextColor(0);
    fit(doc, txt, W(maxPx), pt);
    doc.text(txt, X(x), Y(y), { align });
  };
  const line = (x1, y1, x2, y2) => doc.line(X(x1), Y(y1), X(x2), Y(y2));

  // Rahmen und Trennlinien
  doc.setDrawColor(0).setLineWidth(0.3);
  doc.rect(X(195), Y(372), W(1467), W(1012));
  [625, 750, 878, 1131].forEach((y) => line(195, y, 1662, y));
  line(546, 372, 546, 750);
  line(1188, 625, 1188, 750);
  line(1214, 878, 1214, 1131);
  line(1159, 1131, 1159, 1384);

  // Zeile 1: Versender
  small('VERSENDER', 204, 388);
  const sender = [v.senderName || s.sender?.name, s.sender?.company, s.sender?.street, `${s.sender?.zip || ''} ${s.sender?.city || ''}`.trim()];
  sender.filter(Boolean).slice(0, 4).forEach((t, i) => big(t, 204, 418 + i * 29, 325, 10));
  doc.setFont('helvetica', 'bold').setFontSize(8).text('ID:', X(204), Y(545));
  big(v.senderId, 541, 556, 300, 20, { align: 'right' });
  doc.setFont('helvetica', 'bold').setFontSize(8).text('URSPRUNGSLAND:', X(204), Y(608));
  big(v.originCountry, 446, 615, 90, 18);

  // Zeile 1: Empfänger, Kennzeichen, 2D-Code
  small('EMPFÄNGER', 554, 388);
  const r = s.recipient || {};
  const recv = [r.name, r.company, r.street, `${r.zip || ''} ${r.city || ''}`.trim(), r.country && r.country !== 'Deutschland' ? r.country : ''];
  recv.filter(Boolean).slice(0, 4).forEach((t, i) => big(t, 554, 424 + i * 36, 740, 14));
  small('WERK / ABLADESTELLE / LAGERORT', 554, 553);
  big(v.plant, 554, 612, 750, 30);
  if (v.mark) big(v.mark, 1322, 508, 90, 46);

  const pid = vdaPackId(s);
  const qrData = [
    `PACKSTUECK=${pid.barcode}`, `SACHNR=${v.partNo}`, `MENGE=${v.qty}`, `NETTO=${v.netKg}`, `BRUTTO=${v.grossKg}`,
    `LIEFERSCHEIN=${v.deliveryNote}`, `LIEFERANT=${v.supplierNo}`, `SENDUNG=${s.number}`,
  ].join(';');
  doc.addImage(await qrDataUrl(qrData, 500), 'PNG', X(1427), Y(394), W(191), W(191));

  // Zeile 2
  small('LIEFERSCHEINNUMMER', 204, 640);
  big(v.deliveryNote, 541, 681, 330, 15, { align: 'right' });
  small('LIEFERANTENNUMMER', 204, 706);
  big(v.supplierNo, 541, 741, 330, 15, { align: 'right' });
  small('KUNDENSPEZIFISCHES ROUTING', 554, 640);
  String(v.routing || '').split('\n').slice(0, 2).forEach((t, i) => big(t, 554, 688 + i * 50, 625, 20));
  small('ETA', 1194, 638);
  big(String(v.eta || '').replace('T', '/'), 1256, 656, 400, 15);
  small('MENGE', 1194, 682);
  small('(ST)', 1288, 682);
  big(v.qty, 1194, 745, 215, 30);
  small('NETTO KG', 1428, 682);
  big(String(v.netKg ?? '').replace('.', ','), 1544, 738, 140, 16, { align: 'right' });
  small('BRUTTO  KG', 1560, 682);
  big(String(v.grossKg ?? '').replace('.', ','), 1648, 738, 95, 16, { align: 'right' });

  // Zeile 3: Sachnummer
  small('SACHNUMMER', 204, 766);
  big(v.partName, 554, 780, 1090, 11);
  big(v.partNo, 478, 862, 1170, 40);

  // Zeile 4: Packstück-ID, Barcode
  small('PACKSTÜCK-ID', 204, 893);
  small('(1J)', 362, 893);
  big(pid.display, 380, 950, 820, 32);
  doc.addImage(barcodeDataUrl(pid.barcode), 'PNG', X(346), Y(968), W(707), W(144));
  small('PACKMITTELTYP', 1223, 893);
  big(v.packType, 1223, 940, 195, 22);
  small('VERSANDDATUM', 1428, 893);
  big(s.shipDate ? `S ${s.shipDate}` : '', 1440, 940, 210, 18);
  small('CHARGENNUMMER', 1223, 968);
  big(v.batch, 1223, 1017, 420, 19);
  if (v.innerPacks !== '' && v.innerPacks != null) {
    doc.setFont('helvetica', 'normal').setFontSize(6).text('ANZAHL INNERE PACKMITTEL', X(1652), Y(1046), { align: 'right' });
    big(v.innerPacks, 1652, 1097, 200, 24, { align: 'right' });
  }

  // Zeile 5: lieferantenspezifische Daten (mit Sendungsnummer als QR) und Kundendaten
  small('LIEFERANTENSPEZIFISCHE DATEN', 204, 1147);
  doc.addImage(await qrDataUrl(s.number, 300), 'PNG', X(232), Y(1180), W(110), W(110));
  doc.setFont('helvetica', 'bold').setFontSize(7).text(U(s.number), X(232), Y(1310));
  doc.setFont('helvetica', 'bold').setFontSize(11);
  doc.splitTextToSize(U(v.supplierData), W(690)).slice(0, 6).forEach((t, i) => doc.text(t, X(445), Y(1172 + i * 38)));
  [v.c1, v.c2, v.c3, v.c4, v.c5].forEach((t, i) => big(t, 1165, 1175 + i * 46, 485, 16));
  return doc;
}

// ---------- Schichtbericht ----------
export async function shiftReportPdf(sh, logo) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const st = shiftStats(sh);
  logoImg(doc, logo, 15, 12, 40, 16);
  doc.setFont('helvetica', 'bold').setFontSize(22).setTextColor(30, 58, 95).text('Schichtbericht', 195, 22, { align: 'right' });
  doc.setDrawColor(30, 58, 95).setLineWidth(0.6).line(15, 36, 195, 36);
  doc.setTextColor(0);

  const rows = [
    ['Zusteller', sh.name], ['Datum', dmy(sh.startedAt)],
    ['Beginn / Ende', `${hm(sh.startedAt)} / ${sh.endedAt ? hm(sh.endedAt) : 'läuft'}`],
    ['Arbeitszeit (netto)', dur(workMs(sh))], ['Pausen gesamt', dur(breakMs(sh))],
    ['Unterwegs mit', sh.mode === 'fahrzeug' ? `Fahrzeug ${sh.vehicle}` : 'Zu Fuß'],
  ];
  if (sh.mode === 'fahrzeug') rows.push(['Kilometer', sh.kmEnd != null ? `${sh.kmStart} bis ${sh.kmEnd} (${sh.kmEnd - sh.kmStart} km)` : `Start ${sh.kmStart}`]);
  rows.push(['Zugestellt / fehlgeschlagen', `${st.delivered} / ${st.failed}${st.quote != null ? ` (Quote ${st.quote} %)` : ''}`]);
  rows.push(['Vorfallmeldungen', String(st.incidents)]);
  if (sh.note) rows.push(['Notiz', sh.note]);
  let y = 46;
  rows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(110).text(k.toUpperCase(), 15, y);
    const lines = doc.splitTextToSize(String(v), 125);
    doc.setFont('helvetica', 'normal').setFontSize(10.5).setTextColor(0).text(lines, 70, y);
    y += Math.max(7, lines.length * 5 + 2);
  });

  if ((sh.breaks || []).length) {
    y += 4;
    doc.setFont('helvetica', 'bold').setFontSize(11).text('Pausen', 15, y); y += 6;
    doc.setFont('helvetica', 'normal').setFontSize(10);
    sh.breaks.forEach((b, i) => {
      doc.text(`${i + 1}. ${hm(b.start)} bis ${b.end ? hm(b.end) : 'offen'}  (${dur((b.end ? toMs(b.end) : Date.now()) - toMs(b.start))})`, 20, y);
      y += 5.5;
    });
  }

  y += 6;
  const ev = [...(sh.events || [])].sort((a, b) => toMs(a.at) - toMs(b.at));
  const head = () => {
    doc.setFont('helvetica', 'bold').setFontSize(9).setFillColor(30, 58, 95).setTextColor(255);
    doc.rect(15, y, 180, 7, 'F');
    doc.text('Zeit', 17, y + 5); doc.text('Ereignis', 35, y + 5); doc.text('Sendung', 80, y + 5); doc.text('Details', 125, y + 5);
    doc.setTextColor(0).setFont('helvetica', 'normal'); y += 7;
  };
  doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(0).text('Ereignisse', 15, y); y += 5;
  if (!ev.length) {
    doc.setFont('helvetica', 'normal').setFontSize(10).text('Keine Ereignisse in dieser Schicht.', 15, y + 5);
  } else {
    head();
    const label = { zugestellt: 'Zugestellt', fehlgeschlagen: 'Fehlgeschlagen', vorfall: 'Vorfall' };
    ev.forEach((e) => {
      if (y > 275) { doc.addPage(); y = 20; head(); }
      doc.setFontSize(9.5);
      doc.text(hm(e.at), 17, y + 5);
      doc.text(label[e.type] || e.type, 35, y + 5);
      doc.text(e.number || '–', 80, y + 5);
      doc.text(doc.splitTextToSize(e.receiver || '', 68)[0] || '', 125, y + 5);
      doc.setDrawColor(210).setLineWidth(0.2).line(15, y + 7, 195, y + 7);
      y += 7;
    });
  }
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(120)
    .text(`Erstellt am ${new Date().toLocaleString('de-DE')}`, 15, 289);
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
