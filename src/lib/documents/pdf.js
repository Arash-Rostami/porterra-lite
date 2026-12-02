export async function buildSheetPdf(node) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  await Promise.all([...node.querySelectorAll('img')].map((img) => img.decode().catch(() => null)));
  const canvas = await html2canvas(node, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    onclone: (doc) => doc.documentElement.classList.add('doc-sheet-capture'),
  });
  const data = canvas.toDataURL('image/jpeg', 0.8);
  const pdf = new jsPDF('p', 'pt', 'a4');
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imgHeight = (canvas.height * pageWidth) / canvas.width;
  const ratio = imgHeight / pageHeight;
  if (ratio > 1 && ratio <= 1.45) {
    const w = pageWidth / ratio;
    pdf.addImage(data, 'JPEG', (pageWidth - w) / 2, 0, w, pageHeight);
  } else {
    let left = imgHeight;
    pdf.addImage(data, 'JPEG', 0, 0, pageWidth, imgHeight);
    left -= pageHeight;
    while (left > 0) {
      pdf.addPage();
      pdf.addImage(data, 'JPEG', 0, left - imgHeight, pageWidth, imgHeight);
      left -= pageHeight;
    }
  }
  canvas.width = 0;
  canvas.height = 0;
  return { blob: pdf.output('blob'), save: (filename) => pdf.save(filename) };
}
