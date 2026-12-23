// Heavy exporter libraries (html-to-image, jspdf, docx) are imported dynamically on demand.

export interface PageExportOptions {
  filename?: string;
  title?: string;
  orientation?: 'portrait' | 'landscape';
  paperSize?: 'a4' | 'a3';
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function filterCaptureNode(node: HTMLElement): boolean {
  if (!node || typeof node.classList === 'undefined') return true;
  if (node.classList.contains('no-print') || node.dataset?.exportIgnore === 'true') {
    return false;
  }
  return true;
}

const TRANSPARENT_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Capture an exact WYSIWYG high-resolution snapshot (colors, Arabic RTL fonts,
 * SVG charts, tables, and embedded images intact) of any DOM view or A4 sheet.
 */
export async function captureElementDataUrl(
  el: HTMLElement,
  format: 'png' | 'jpeg' = 'png',
  pixelRatio = 2
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font readiness failures
    }
  }

  const bg = '#ffffff';
  const width = Math.max(el.scrollWidth, el.clientWidth, 320);
  const height = Math.max(el.scrollHeight, el.clientHeight, 200);

  const opts = {
    cacheBust: false,
    pixelRatio,
    backgroundColor: bg,
    width,
    height,
    skipFonts: true,
    fontEmbedCSS: '',
    includeQueryParams: false,
    imagePlaceholder: TRANSPARENT_PIXEL,
    filter: filterCaptureNode,
    style: {
      margin: '0',
      maxHeight: 'none',
      overflow: 'visible',
    },
  };

  const { toJpeg, toPng } = await import('html-to-image');
  try {
    if (format === 'jpeg') {
      return await toJpeg(el, { ...opts, quality: 0.94 });
    }
    return await toPng(el, opts);
  } catch {
    // Fallback with lower pixel ratio & font embedding strictly cleared
    const fallbackOpts = { ...opts, pixelRatio: 1.5, skipFonts: true, fontEmbedCSS: '' };
    return format === 'jpeg'
      ? toJpeg(el, { ...fallbackOpts, quality: 0.9 })
      : toPng(el, fallbackOpts);
  }
}

export async function exportElementAsImage(
  el: HTMLElement,
  format: 'png' | 'jpeg' = 'png',
  filename = `GEM-Page-${new Date().toISOString().slice(0, 10)}`
): Promise<void> {
  const dataUrl = await captureElementDataUrl(el, format, 2);
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const finalName = filename.endsWith(`.${ext}`) ? filename : `${filename}.${ext}`;
  triggerDataUrlDownload(dataUrl, finalName);
}

/**
 * Export any active page/section or individual A4 sheet to a crisp, ready-to-print
 * multi-page PDF without requiring manual formatting after download.
 */
export async function exportElementAsPdf(
  el: HTMLElement,
  options: PageExportOptions = {}
): Promise<void> {
  const {
    filename = `GEM-Document-${new Date().toISOString().slice(0, 10)}`,
    orientation = el.scrollWidth > el.scrollHeight * 1.15 ? 'landscape' : 'portrait',
    paperSize = 'a4',
  } = options;

  const pngDataUrl = await captureElementDataUrl(el, 'png', 2);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load captured page snapshot'));
    img.src = pngDataUrl;
  });

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: paperSize,
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginMm = 8;
  const usableW = pageWidth - marginMm * 2;
  const usableH = pageHeight - marginMm * 2;

  const imgRatio = img.width / Math.max(1, img.height);
  const renderW = usableW;
  const renderH = renderW / imgRatio;

  if (renderH <= usableH) {
    pdf.addImage(pngDataUrl, 'PNG', marginMm, marginMm, renderW, renderH, undefined, 'FAST');
  } else {
    // Slice cleanly across multiple A4/A3 pages preserving crisp readability
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const slicePixelHeight = Math.floor((usableH / renderH) * img.height);
    let offsetY = 0;
    let pageIdx = 0;

    while (offsetY < img.height && ctx) {
      const h = Math.min(slicePixelHeight, img.height - offsetY);
      canvas.width = img.width;
      canvas.height = h;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, offsetY, img.width, h, 0, 0, img.width, h);
      const sliceUrl = canvas.toDataURL('image/png');
      const sliceRenderH = (h / img.height) * renderH;
      if (pageIdx > 0) pdf.addPage();
      pdf.addImage(sliceUrl, 'PNG', marginMm, marginMm, renderW, sliceRenderH, undefined, 'FAST');
      offsetY += h;
      pageIdx += 1;
    }
  }

  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  pdf.save(safeName);
}

/**
 * Print ONLY the active DOM element/page cleanly using an isolated print portal
 * without window.open popups or header/sidebar chrome.
 */
export async function printIsolatedElement(
  el: HTMLElement,
  options: PageExportOptions = {}
): Promise<void> {
  const { orientation = 'portrait', paperSize = 'a4' } = options;
  const snapUrl = await captureElementDataUrl(el, 'png', 2);

  let portal = document.getElementById('gem-isolated-print-root');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'gem-isolated-print-root';
    document.body.appendChild(portal);
  }

  let styleTag = document.getElementById('gem-isolated-print-style') as HTMLStyleElement | null;
  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'gem-isolated-print-style';
    document.head.appendChild(styleTag);
  }

  styleTag.textContent = `
    @media print {
      @page {
        size: ${paperSize.toUpperCase()} ${orientation};
        margin: 8mm;
      }
      body.gem-isolated-print-active > #root {
        display: none !important;
      }
      body.gem-isolated-print-active > #gem-isolated-print-root {
        display: block !important;
        width: 100% !important;
        background: #ffffff !important;
      }
      #gem-isolated-print-root img {
        width: 100% !important;
        height: auto !important;
        display: block !important;
      }
    }
    @media screen {
      #gem-isolated-print-root {
        display: none;
      }
    }
  `;

  portal.innerHTML = '';
  const img = document.createElement('img');
  img.src = snapUrl;
  img.alt = options.title || 'Print Page';
  portal.appendChild(img);

  await new Promise<void>((resolve) => {
    if (img.complete) resolve();
    else {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    }
  });

  document.body.classList.add('gem-isolated-print-active');
  const cleanup = () => {
    document.body.classList.remove('gem-isolated-print-active');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1200);
}

/**
 * Fallback exact visual + metadata Word (.docx) exporter for any screen or A4 page
 * so users always receive a ready-to-print matching Word document.
 */
export async function exportElementSnapshotToDocx(
  el: HTMLElement,
  options: PageExportOptions = {}
): Promise<void> {
  const {
    filename = `GEM-Document-${new Date().toISOString().slice(0, 10)}.docx`,
    title = 'Grand Egyptian Museum — Site Report Page',
    orientation = el.scrollWidth > el.scrollHeight * 1.15 ? 'landscape' : 'portrait',
  } = options;

  const dataUrl = await captureElementDataUrl(el, 'png', 2);
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  const img = new Image();
  await new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = dataUrl;
  });

  const maxW = orientation === 'landscape' ? 920 : 620;
  const ratio = img.width > 0 && img.height > 0 ? img.width / img.height : 1.4;
  const targetW = maxW;
  const targetH = Math.min(orientation === 'landscape' ? 600 : 860, Math.round(targetW / ratio));

  const {
    AlignmentType,
    Document,
    HeadingLevel,
    ImageRun,
    Packer,
    PageOrientation,
    Paragraph,
    TextRun,
  } = await import('docx');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: 480, bottom: 480, left: 480, right: 480 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: title,
                bold: true,
                size: 24,
                font: 'Cairo',
                color: '0F2237',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 120 },
            children: [
              new ImageRun({
                data: bytes,
                transformation: { width: targetW, height: targetH },
                type: 'png',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, filename.endsWith('.docx') ? filename : `${filename}.docx`);
}
