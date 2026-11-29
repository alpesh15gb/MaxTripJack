import {join} from 'node:path';
import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js/node';
import type {CompanyProfile} from './company-settings-schema';
import type {FlightTicket, TicketSegment} from './flight-ticket';

const ink = '#111111', muted = '#5f6368', faint = '#8a8f98', line = '#dadce0', soft = '#f1f3f4', red = '#e3262f', green = '#1e8e3e', amber = '#b06000', cancelRed = '#c5221f';
const A4 = {w: 595.28, h: 841.89}, left = 40, width = A4.w - 80, bottom = 800, segmentHeight = 68, passengerHeight = 37;

/** One PDF417 symbol per passenger and segment, holding IATA BCBP data. */
async function barcodes(ticket: FlightTicket) {
  // columns/eclevel are PDF417 options that bwip-js accepts but does not type.
  return Promise.all(ticket.passengers.map(row => {
    if (!row.barcode) return Promise.resolve(null);
    const options = {bcid: 'pdf417', text: row.barcode, columns: 6, eclevel: 4, scale: 3, height: 3, paddingwidth: 0, paddingheight: 0};
    return bwipjs.toBuffer(options);
  }));
}

const columns = [
  {label: ['PASSENGER'], x: 10, w: 128},
  {label: ['BARCODE'], x: 142, w: 128},
  {label: ['SECTOR /', 'FLIGHT'], x: 280, w: 72},
  {label: ['PNR'], x: 356, w: 52},
  {label: ['BAGGAGE', 'CHECK-IN |', 'CABIN'], x: 410, w: 58},
  {label: ['STATUS'], x: 462, w: 47, right: true},
];

export async function flightTicketPdf(ticket: FlightTicket, company: CompanyProfile, notes: string[]): Promise<Buffer> {
  const codes = await barcodes(ticket);
  const doc = new PDFDocument({size: 'A4', margin: 0, bufferPages: true, info: {Title: `${company.name} e-ticket ${ticket.reference}`, Author: company.name}});
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('data', c => chunks.push(Buffer.from(c))); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
  let y = 0;
  const font = (bold: boolean, size: number, color = ink) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
  const watermark = () => {
    if (ticket.state !== 'CANCELLED') return;
    doc.save().rotate(-32, {origin: [A4.w / 2, A4.h / 2]}).fillOpacity(.06).font('Helvetica-Bold').fontSize(96).fillColor(cancelRed)
      .text('CANCELLED', -200, A4.h / 2 - 48, {width: A4.w + 400, align: 'center', lineBreak: false}).restore();
  };
  watermark();
  const newPage = () => { doc.addPage({size: 'A4', margin: 0}); watermark(); y = 40; };
  const ensure = (height: number) => { if (y + height > bottom) newPage(); };

  // Header: logo, contact block and a heavy rule.
  if (company.logoDataUrl) doc.image(Buffer.from(company.logoDataUrl.split(',')[1], 'base64'), left, 30, {fit: [200, 46]});
  else doc.image(join(process.cwd(), 'public', 'brand', 'maxtravel-logo.jpg'), left, 30, {fit: [200, 46]});
  [['Ph: ', company.phone], ['Email: ', company.email]].forEach(([label, value], i) => {
    const valueWidth = font(false, 8.5).widthOfString(value), labelWidth = font(true, 8.5).widthOfString(label);
    const x = left + width - valueWidth - labelWidth;
    font(true, 8.5).text(label, x, 34 + i * 13, {lineBreak: false});
    font(false, 8.5, '#333').text(value, x + labelWidth, 34 + i * 13, {lineBreak: false});
  });
  font(false, 8.5, '#333').text(company.address.display, left + 230, 60, {width: width - 230, align: 'right'});
  doc.rect(left, 88, width, 2.2).fill(ink);

  // Title and status badge.
  y = 102;
  font(true, 19).text('E-TICKET', left, y, {lineBreak: false});
  const titleWidth = doc.widthOfString('E-TICKET');
  doc.circle(left + titleWidth + 9, y + 9, 2).fill(red);
  font(false, 13, muted).text(ticket.tripType, left + titleWidth + 18, y + 4, {lineBreak: false});
  const badge = ticket.state === 'CANCELLED' ? 'CANCELLED' : ticket.state === 'PARTLY_CANCELLED' ? 'PARTLY CANCELLED' : ticket.ticketed ? 'TICKETED' : 'CONFIRMED';
  const badgeColor = ticket.state === 'CANCELLED' ? cancelRed : ticket.state === 'PARTLY_CANCELLED' || !ticket.ticketed ? amber : green;
  const badgeFill = ticket.state === 'CANCELLED' ? '#fce8e6' : badgeColor === green ? '#e6f4ea' : '#fef7e0';
  const badgeWidth = font(true, 8.5).widthOfString(badge) + 30, badgeX = left + width - badgeWidth;
  doc.roundedRect(badgeX, y + 1, badgeWidth, 18, 9).fill(badgeFill);
  if (ticket.state === 'ACTIVE') doc.save().lineWidth(1.4).strokeColor(badgeColor).moveTo(badgeX + 10, y + 10).lineTo(badgeX + 13, y + 13).lineTo(badgeX + 18, y + 7).stroke().restore();
  else doc.save().lineWidth(1.4).strokeColor(badgeColor).moveTo(badgeX + 10, y + 6.5).lineTo(badgeX + 17, y + 13.5).moveTo(badgeX + 17, y + 6.5).lineTo(badgeX + 10, y + 13.5).stroke().restore();
  font(true, 8.5, badgeColor).text(badge, badgeX + 22, y + 6, {lineBreak: false});

  // Status strip for anything other than a normal live ticket.
  y = 128;
  const alert = ticket.state === 'CANCELLED' ? {text: 'This booking is cancelled. It is not valid for travel and cannot be used to check in or board.', fill: '#fce8e6', color: cancelRed}
    : ticket.state === 'PARTLY_CANCELLED' ? {text: 'Part of this booking is cancelled. Only passengers and flights marked Ticketed or Confirmed are valid for travel.', fill: '#fef7e0', color: '#7a4a00'}
    : ticket.pendingCancellation ? {text: 'A cancellation request is in progress. Until it is confirmed, the flights below remain booked.', fill: '#fef7e0', color: '#7a4a00'} : null;
  if (alert) {
    doc.roundedRect(left, y, width, 22, 5).fill(alert.fill);
    font(true, 8.8, alert.color).text(alert.text, left + 12, y + 7, {width: width - 24, lineBreak: false, ellipsis: true});
    y += 30;
  }
  // Reference strip.
  const cells: [string, string, number][] = [['AIRLINE PNR', ticket.pnr, 13], ['REFERENCE ID', ticket.reference, 10.5], ['BOOKED ON', ticket.bookedOn, 10], ['AIRLINE', ticket.airline, 10.5]];
  doc.roundedRect(left, y, width, 50, 5).lineWidth(.8).strokeColor(line).stroke();
  cells.forEach(([label, value, size], i) => {
    const x = left + i * width / 4;
    if (i) doc.moveTo(x, y).lineTo(x, y + 50).strokeColor(line).stroke();
    font(false, 7, faint).text(label, x + 12, y + 10, {characterSpacing: 1.1, lineBreak: false});
    font(true, size).text(value, x + 12, y + 24, {width: width / 4 - 16, height: 18, ellipsis: true, lineBreak: false});
  });
  y += 58;
  if (ticket.state === 'CANCELLED') cancellationBlock();

  // Black section bar; " > " in the title becomes a drawn arrow (Helvetica has no arrow glyph).
  function banner(title: string, note: string, fill = ink) {
    doc.save().roundedRect(left, y, width, 22, 5).clip().rect(left, y, width, 22).fill(fill).restore();
    let x = left + 14;
    const parts = title.split(' > ');
    parts.forEach((part, i) => {
      font(true, 8.5, '#fff').text(part, x, y + 7, {characterSpacing: 1, lineBreak: false});
      x += doc.widthOfString(part) + part.length + 4;
      if (i < parts.length - 1) {
        doc.save().lineWidth(1.2).strokeColor('#fff').moveTo(x, y + 11).lineTo(x + 8, y + 11).moveTo(x + 5, y + 8).lineTo(x + 8, y + 11).lineTo(x + 5, y + 14).stroke().restore();
        x += 14;
      }
    });
    if (note) font(false, 7.5, '#c8cacd').text(note, left + width - 270, y + 7.5, {width: 256, align: 'right', oblique: true, lineBreak: false});
    y += 22;
  }
  const plane = (cx: number, cy: number) => {
    doc.save().translate(cx, cy).scale(.5)
      .path('M12 0 C12 -1.3 10.6 -1.8 9 -1.8 L3.5 -1.8 L-2.5 -11 L-5.5 -11 L-1.5 -1.8 L-7.5 -1.8 L-10 -5.5 L-12.5 -5.5 L-11 0 L-12.5 5.5 L-10 5.5 L-7.5 1.8 L-1.5 1.8 L-5.5 11 L-2.5 11 L3.5 1.8 L9 1.8 C10.6 1.8 12 1.3 12 0 Z')
      .fill(red).restore();
  };
  const segmentRow = (segment: TicketSegment) => {
    const top = y + 7;
    font(true, 13).text(segment.flight, left + 14, top + 12, {width: 150, lineBreak: false});
    font(false, 9, muted).text(segment.airline, left + 14, top + 29, {width: 150, lineBreak: false});
    font(false, 9, muted).text([segment.cabin, segment.refundable].filter(Boolean).join(' · '), left + 14, top + 41, {width: 150, lineBreak: false});
    const depX = left + 175, arrRight = left + width - 14, colWidth = 210;
    font(true, 20).text(segment.from.code, depX, top, {lineBreak: false});
    font(true, 12).text(segment.from.time, depX, top + 21, {lineBreak: false});
    font(false, 9.5, '#333').text(segment.from.date, depX, top + 35, {lineBreak: false});
    font(false, 7.5, muted).text(segment.from.place, depX, top + 47, {width: colWidth, height: 10, ellipsis: true, lineBreak: false});
    font(true, 20).text(segment.to.code, arrRight - colWidth, top, {width: colWidth, align: 'right', lineBreak: false});
    font(true, 12).text(segment.to.time, arrRight - colWidth, top + 21, {width: colWidth, align: 'right', lineBreak: false});
    font(false, 9.5, '#333').text(segment.to.date, arrRight - colWidth, top + 35, {width: colWidth, align: 'right', lineBreak: false});
    font(false, 7.5, muted).text(segment.to.place, arrRight - colWidth, top + 47, {width: colWidth, height: 10, ellipsis: true, align: 'right', lineBreak: false});
    const mid = left + width / 2 + 40;
    if (segment.duration) font(false, 8, muted).text(segment.duration, mid - 50, top + 6, {width: 100, align: 'center', lineBreak: false});
    doc.save().dash(2.5, {space: 2.5}).lineWidth(.7).strokeColor('#9aa0a6').moveTo(mid - 42, top + 19).lineTo(mid + 42, top + 19).stroke().undash().restore();
    plane(mid, top + 29);
    font(false, 8, muted).text(segment.stops, mid - 50, top + 38, {width: 100, align: 'center', lineBreak: false});
    y += segmentHeight;
  };

  for (const journey of ticket.journeys) {
    ensure(Math.min(22 + journey.segments.length * segmentHeight + journey.layovers.length * 22 + 6, 260));
    let cardTop = y;
    if (journey.cancelled) banner(`${journey.label} · ${journey.title} · CANCELLED`, 'Not valid for travel', '#80868b');
    else banner(`${journey.label} · ${journey.title}`, '*Please verify flight timings & terminal info with the airline');
    journey.segments.forEach((segment, i) => {
      if (y + segmentHeight + 2 > bottom) { doc.roundedRect(left, cardTop, width, y - cardTop + 4, 5).lineWidth(.8).strokeColor(line).stroke(); newPage(); cardTop = y; }
      segmentRow(segment);
      const layover = journey.layovers[i];
      if (layover) {
        doc.rect(left + 14, y, width - 28, 18).fill('#fdf3d6');
        const textWidth = font(false, 8.5, '#5f4b00').widthOfString(layover), x = left + width / 2 - textWidth / 2;
        doc.save().lineWidth(.8).strokeColor('#5f4b00').circle(x - 9, y + 9, 3.6).stroke().moveTo(x - 9, y + 9).lineTo(x - 9, y + 6.6).moveTo(x - 9, y + 9).lineTo(x - 7.2, y + 9).stroke().restore();
        font(false, 8.5, '#5f4b00').text(layover, x, y + 5, {lineBreak: false});
        y += 22;
      }
    });
    doc.roundedRect(left, cardTop, width, y - cardTop + 4, 5).lineWidth(.8).strokeColor(line).stroke();
    y += 10;
  }

  // Passenger table: one row and one barcode per passenger per segment.
  const tableHeader = () => {
    banner('PASSENGER DETAILS', ticket.seatsNote);
    doc.rect(left, y, width, 31).fill(soft);
    for (const column of columns) {
      const lines = column.label.length;
      font(true, 6.8, muted).text(column.label.join('\n'), left + column.x, y + (lines === 3 ? 3 : lines === 2 ? 8 : 12), {width: column.w, characterSpacing: .7, lineGap: .5, align: column.right ? 'right' : 'left'});
    }
    y += 31;
  };
  ensure(110);
  let tableTop = y;
  tableHeader();
  ticket.passengers.forEach((row, i) => {
    if (y + passengerHeight > bottom) {
      doc.roundedRect(left, tableTop, width, y - tableTop, 5).lineWidth(.8).strokeColor(line).stroke();
      newPage(); tableTop = y; tableHeader();
    } else if (i) doc.moveTo(left, y).lineTo(left + width, y).lineWidth(.6).strokeColor(line).stroke();
    const [name, code, sector, pnr, bag, status] = columns;
    const twoLines = font(true, 9).heightOfString(row.name, {width: name.w}) > 12;
    font(true, 9).text(row.name, left + name.x, y + (twoLines ? 9 : 15), {width: name.w, height: 24, ellipsis: true});
    const image = codes[i];
    if (image) doc.image(image, left + code.x, y + 7, {fit: [code.w, 23]});
    else font(false, 8.5, faint).text('Not valid for travel', left + code.x, y + 15, {width: code.w, oblique: true, lineBreak: false});
    font(false, 9, '#333').text(row.sector, left + sector.x, y + 7, {width: sector.w, lineBreak: false});
    font(false, 9, '#333').text(row.flight, left + sector.x, y + 19, {width: sector.w, lineBreak: false});
    font(false, 9, '#333').text(row.pnr, left + pnr.x, y + 15, {width: pnr.w, lineBreak: false});
    font(false, 8.5, '#333').text(row.baggage, left + bag.x, y + 15, {width: bag.w + 4, lineBreak: false});
    font(true, 9, row.cancelled ? cancelRed : row.status === 'Ticketed' ? green : amber).text(row.status, left + status.x, y + 15, {width: status.w, align: 'right', lineBreak: false});
    y += passengerHeight;
  });
  doc.roundedRect(left, tableTop, width, y - tableTop, 5).lineWidth(.8).strokeColor(line).stroke();
  y += 12;

  // Cancellation and refund summary: first for a cancelled ticket, after the passengers otherwise.
  function cancellationBlock() {
    if (!ticket.cancellation) return;
    const {summary, cancelled} = ticket.cancellation;
    font(false, 9);
    const listHeights = cancelled.map(item => doc.heightOfString(item, {width: width - 44, lineGap: 1.5}) + 3);
    const rowsNeeded = Math.ceil(summary.length / 3);
    const height = 22 + rowsNeeded * 40 + 22 + listHeights.reduce((a, b) => a + b, 0) + 8;
    ensure(height);
    const top = y;
    banner('CANCELLATION & REFUND', 'Amounts in Indian rupees', cancelRed);
    summary.forEach((item, i) => {
      const x = left + (i % 3) * (width / 3) + 14, cellY = y + 8 + Math.floor(i / 3) * 40;
      font(false, 7, faint).text(item.label, x, cellY, {characterSpacing: 1, lineBreak: false});
      font(true, 10).text(item.value, x, cellY + 13, {width: width / 3 - 22, height: 14, ellipsis: true, lineBreak: false});
    });
    y += rowsNeeded * 40 + 6;
    font(true, 8.5, muted).text('CANCELLED', left + 14, y, {characterSpacing: 1, lineBreak: false});
    y += 14;
    cancelled.forEach((item, i) => {
      font(false, 9, '#333').text(item, left + 14, y, {width: width - 44, lineGap: 1.5});
      y += listHeights[i];
    });
    y += 6;
    doc.roundedRect(left, top, width, y - top, 5).lineWidth(.8).strokeColor(line).stroke();
    y += 12;
  }
  if (ticket.state !== 'CANCELLED') cancellationBlock();

  // Important information.
  font(false, 9.2);
  const noteHeights = notes.map(note => doc.heightOfString(note, {width: width - 44, lineGap: 2}) + 2);
  const boxHeight = 30 + noteHeights.reduce((a, b) => a + b, 0) + 6;
  ensure(boxHeight);
  doc.roundedRect(left, y, width, boxHeight, 5).lineWidth(.8).strokeColor(line).stroke();
  font(true, 10.5).text('IMPORTANT INFORMATION', left + 16, y + 12, {characterSpacing: .4});
  let noteY = y + 30;
  notes.forEach((note, i) => {
    font(false, 9.2, '#333').text(`${i + 1}.`, left + 16, noteY, {lineBreak: false});
    font(false, 9.2, '#333').text(note, left + 30, noteY, {width: width - 44, lineGap: 2});
    noteY += noteHeights[i];
  });
  y += boxHeight + 10;

  // The closing line may use the space just above the footer.
  if (y + 24 > 812) newPage();
  font(false, 9, '#333').text(ticket.state === 'CANCELLED' ? `Thank you for choosing ${company.name}. We hope to help you plan your next trip.` : `Thank you for booking with ${company.name}. Wishing you a pleasant journey!`, left, y, {width, align: 'center'});
  font(false, 9, '#333').text(`For assistance: ${company.phone} · ${company.email}`, left, y + 13, {width, align: 'center'});

  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    font(false, 7.5, faint).text(`${company.legalName || company.name} · ${company.address.display} · Page ${i + 1} of ${pages.count}`, left, 824, {width, align: 'center', lineBreak: false});
  }
  doc.end();
  return done;
}
