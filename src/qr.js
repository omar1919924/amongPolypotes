// QR codes as SVG text. Used for the on-phone badge (D2) and the printable badge sheet (D3).

import QRCode from 'qrcode';

export function makeQrSvg(text) {
  return QRCode.toString(text, {
    type: 'svg',
    errorCorrectionLevel: 'M', // still scans if the badge is a bit damaged
    margin: 2, // white border scanners need
  });
}
