import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  Discipline,
  IRActionCodeLong,
  IRDisciplineCell,
  IRMaster,
  IRPhotoAppendixPage,
  IRResultDefinition,
  Observation,
  ProjectMetadata,
} from '../types';
import { getStatusLabel, resolveImageAsDataUrl, selectObservationPhotosForPrint } from './helpers';
import { filterObservations, partitionObservations, type ObservationGroupBy } from './observationFilters';
import { isObservationOverdue } from './slaTracker';

function triggerDocxDownload(blob: Blob, filename: string) {
  const safeName = filename.endsWith('.docx') ? filename : `${filename}.docx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function dataUrlToUint8Array(src: string, maxDim = 800): Promise<{ bytes: Uint8Array; type: 'jpg' | 'png' } | null> {
  try {
    const resolved = await resolveImageAsDataUrl(src, maxDim);
    if (!resolved || !resolved.includes(',')) return null;
    const header = resolved.split(',')[0].toLowerCase();
    const b64 = resolved.split(',')[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return {
      bytes,
      type: header.includes('png') ? 'png' : 'jpg',
    };
  } catch {
    return null;
  }
}

async function buildOfficialHeaderTable(
  includeLogos = true,
  logoUrl?: string,
  titleText = 'Grand Egyptian Museum — Site Management'
): Promise<Table | null> {
  if (!includeLogos) return null;
  const gem = await dataUrlToUint8Array(logoUrl || '/assets/aistudio/gem_official_logo.jpg', 320);

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 40, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: gem
                  ? [
                      new ImageRun({
                        data: gem.bytes,
                        transformation: { width: 120, height: 52 },
                        type: gem.type,
                      }),
                    ]
                  : [new TextRun({ text: 'GEM', bold: true })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 60, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: titleText, bold: true, size: 20, color: '0F2237', font: 'Cairo' }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

export interface WordReportSectionInput {
  id: string;
  title: string;
  bullets: string[];
  photoSubheading: string;
  photoCols?: 1 | 2 | 3;
  photos: { id: string; url: string; caption: string }[];
}

export interface WordFormattingOptions {
  fontFamily?: string;
  fontSizePt?: number;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  textColorHex?: string;
  highlightColorName?: 'yellow' | 'cyan' | 'green' | 'magenta' | 'none';
  alignment?: 'right' | 'left' | 'center' | 'justify';
  lineHeightMultiple?: number;
  showBorders?: boolean;
  listStyle?: 'bullet' | 'numbered' | 'none';
}

function mapDocxAlignment(align?: string, defaultRtl = true) {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'left') return AlignmentType.LEFT;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.BOTH;
  return defaultRtl ? AlignmentType.RIGHT : AlignmentType.LEFT;
}

export async function exportProgressReportToDocx(params: {
  reportTitle: string;
  reportSubtitle: string;
  reportDate: string;
  coverPhotoUrl: string;
  overviewText: string;
  sections: WordReportSectionInput[];
  includeCover?: boolean;
  includeOverview?: boolean;
  includeRunningHeader?: boolean;
  formatting?: WordFormattingOptions;
}): Promise<void> {
  const {
    reportTitle,
    reportSubtitle,
    reportDate,
    coverPhotoUrl,
    overviewText,
    sections,
    includeCover = true,
    includeOverview = true,
    includeRunningHeader = true,
    formatting,
  } = params;

  const bodyFont = formatting?.fontFamily || 'Cairo';
  const bodySizeHalfPt = (formatting?.fontSizePt || 11) * 2;
  const bodyColor = (formatting?.textColorHex || '#1e293b').replace('#', '');
  const bodyHighlight = formatting?.highlightColorName && formatting.highlightColorName !== 'none' ? formatting.highlightColorName : undefined;
  const bodyAlign = mapDocxAlignment(formatting?.alignment, true);
  const lineTwips = Math.round((formatting?.lineHeightMultiple || 1.5) * 240);
  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const docChildren: (Paragraph | Table)[] = [];

  if (includeCover) {
    const hdr = await buildOfficialHeaderTable(true);
    if (hdr) docChildren.push(hdr);
    docChildren.push(
      new Paragraph({
        spacing: { before: 500, after: 140 },
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        children: [
          new TextRun({
            text: reportTitle,
            bold: true,
            size: 44,
            color: 'A03020',
            font: 'Cairo',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 300 },
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        children: [
          new TextRun({
            text: reportSubtitle,
            bold: true,
            size: 26,
            color: '475569',
            font: 'Cairo',
          }),
        ],
      })
    );

    const coverBytes = await dataUrlToUint8Array(coverPhotoUrl, 900);
    if (coverBytes) {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 300 },
          children: [
            new ImageRun({
              data: coverBytes.bytes,
              transformation: { width: 440, height: 280 },
              type: coverBytes.type,
            }),
          ],
        })
      );
    }

    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 300 },
        children: [
          new TextRun({
            text: reportDate,
            bold: true,
            size: 26,
            color: '0F172A',
          }),
        ],
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    if (includeRunningHeader) {
      const hdr = await buildOfficialHeaderTable(true);
      if (hdr) docChildren.push(hdr);
    }

    if (i === 0 && includeOverview && overviewText.trim()) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 160, after: 80 },
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({ text: 'موقف التنفيذ', bold: true, underline: {}, size: 26, font: 'Cairo' }),
          ],
        }),
        new Paragraph({
          spacing: { after: 180 },
          bidirectional: true,
          alignment: AlignmentType.BOTH,
        children: [
            new TextRun({
              text: overviewText,
              size: bodySizeHalfPt,
              font: bodyFont,
              color: bodyColor,
              bold: formatting?.isBold,
              italics: formatting?.isItalic,
              underline: formatting?.isUnderline ? {} : undefined,
              highlight: bodyHighlight,
            }),
          ],
        })
      );
    }

    docChildren.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 180, after: 100, line: lineTwips },
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        children: [new TextRun({ text: sec.title, bold: true, size: bodySizeHalfPt + 4, color: '0F2237', font: bodyFont })],
      })
    );

    sec.bullets.forEach((b, bIdx) => {
      const prefix =
        formatting?.listStyle === 'numbered'
          ? `${bIdx + 1}. `
          : formatting?.listStyle === 'none'
          ? ''
          : '• ';
      docChildren.push(
        new Paragraph({
          spacing: { after: 70, line: lineTwips },
          bidirectional: true,
          alignment: bodyAlign,
          children: [
            new TextRun({
              text: `${prefix}${b}`,
              size: bodySizeHalfPt,
              font: bodyFont,
              color: bodyColor,
              bold: formatting?.isBold,
              italics: formatting?.isItalic,
              underline: formatting?.isUnderline ? {} : undefined,
              highlight: bodyHighlight,
            }),
          ],
        })
      );
    });

    if (sec.photos.length > 0) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 160, after: 100 },
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({ text: sec.photoSubheading, bold: true, size: bodySizeHalfPt, color: '0F2237', font: bodyFont }),
          ],
        })
      );

      const cols = sec.photoCols || 2;
      const rows: TableRow[] = [];
      for (let p = 0; p < sec.photos.length; p += cols) {
        const chunk = sec.photos.slice(p, p + cols);
        const cells: TableCell[] = [];
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const ph = chunk[cIdx];
          if (!ph) {
            cells.push(new TableCell({ children: [new Paragraph('')] }));
            continue;
          }
          const img = await dataUrlToUint8Array(ph.url, 720);
          const w = cols === 1 ? 450 : cols === 3 ? 175 : 260;
          const h = cols === 1 ? 280 : cols === 3 ? 130 : 185;
          cells.push(
            new TableCell({
              width: { size: Math.floor(100 / cols), type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 60, after: 60 },
                  children: img
                    ? [
                        new ImageRun({
                          data: img.bytes,
                          transformation: { width: w, height: h },
                          type: img.type,
                        }),
                      ]
                    : [new TextRun({ text: '' })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  bidirectional: true,
                  spacing: { after: 80 },
                  children: [new TextRun({ text: ph.caption || '', bold: true, size: 18, font: bodyFont })],
                }),
              ],
            })
          );
        }
        rows.push(new TableRow({ children: cells }));
      }
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: formatting?.showBorders === false ? noBorders : undefined,
          rows,
        })
      );
    }

    if (i < sections.length - 1) {
      docChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: docChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDocxDownload(blob, `GEM_Progress_Report_${reportDate}.docx`);
}

export async function exportObservationsToDocx(
  observations: Observation[],
  disciplines: Discipline[],
  project?: ProjectMetadata,
  language: 'ar' | 'en' = 'ar',
  options?: { photoMode?: 'first' | 'all'; groupBy?: ObservationGroupBy; onlyOverdue?: boolean }
): Promise<void> {
  const isAr = language === 'ar';
  const photoMode: 'first' | 'all' = options?.photoMode || 'first';
  const groupBy: ObservationGroupBy = options?.groupBy || 'none';
  const onlyOverdue = Boolean(options?.onlyOverdue);
  const filteredObs = onlyOverdue
    ? filterObservations(observations, { onlyOverdue: true })
    : observations;
  const partitions = partitionObservations(filteredObs, groupBy, disciplines, language);
  const discMap = new Map(disciplines.map((d) => [d.id, d]));
  const hdr = await buildOfficialHeaderTable(
    true,
    project?.logoUrl,
    isAr ? project?.projectNameAr || 'المتحف المصري الكبير' : project?.projectNameEn || 'Grand Egyptian Museum'
  );

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        isAr ? 'م' : '#',
        isAr ? 'ID' : 'Serial',
        isAr ? 'البند' : 'Discipline',
        isAr ? 'نوع البند' : 'Sub-Discipline',
        isAr ? 'الموقع' : 'Zone',
        isAr ? 'الوصف' : 'Description',
        isAr ? 'الصور' : 'Photos',
        isAr ? 'الحالة' : 'Status',
        isAr ? 'تاريخ الرصد / الإغلاق' : 'Dates',
      ].map(
        (h) =>
          new TableCell({
            shading: { fill: '0F2237' },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                bidirectional: isAr,
                children: [new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 18, font: 'Cairo' })],
              }),
            ],
          })
      ),
    }),
  ];

  let runningIdx = 0;
  for (const group of partitions) {
    if (groupBy !== 'none' && group.items.length > 0) {
      tableRows.push(
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 9,
              shading: { fill: 'E2E8F0' },
              children: [
                new Paragraph({
                  alignment: isAr ? AlignmentType.RIGHT : AlignmentType.LEFT,
                  bidirectional: isAr,
                  children: [
                    new TextRun({
                      text: `${group.label} (${group.items.length})`,
                      bold: true,
                      size: 19,
                      color: '0F2237',
                      font: 'Cairo',
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }

    for (const obs of group.items) {
      runningIdx += 1;
      const disc = discMap.get(obs.disciplineId);
      const st = getStatusLabel(obs.status);
      const overdue = isObservationOverdue(obs);
      const orderedPhotos = selectObservationPhotosForPrint(obs.photos, photoMode);
      const selectedPhotos = orderedPhotos.map((ph) => ({
        photo: ph,
        stageLabelAr: ph.stage === 'after' ? 'بعد التلافي:' : ph.stage === 'reopen' ? 'إعادة فتح:' : 'قبل التلافي:',
        stageLabelEn: ph.stage === 'after' ? 'After:' : ph.stage === 'reopen' ? 'Re-open:' : 'Before:',
        colorHex: ph.stage === 'after' ? '047857' : ph.stage === 'reopen' ? 'C2410C' : 'B45309',
      }));

      const photoParagraphs: Paragraph[] = [];
      if (selectedPhotos.length > 0) {
        for (let sIdx = 0; sIdx < selectedPhotos.length; sIdx++) {
          const entry = selectedPhotos[sIdx];
          const imgBytes = await dataUrlToUint8Array(entry.photo.markedUpUrl || entry.photo.annotatedUrl || entry.photo.originalUrl, 340);
          if (!imgBytes) continue;
          if (selectedPhotos.length > 1 || entry.photo.stage === 'after' || entry.photo.stage === 'reopen') {
            photoParagraphs.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                bidirectional: isAr,
                spacing: { before: sIdx > 0 ? 60 : 0 },
                children: [
                  new TextRun({ text: isAr ? entry.stageLabelAr : entry.stageLabelEn, bold: true, size: 14, color: entry.colorHex, font: 'Cairo' }),
                ],
              })
            );
          }
          photoParagraphs.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new ImageRun({
                  data: imgBytes.bytes,
                  transformation: selectedPhotos.length > 1 ? { width: 94, height: 62 } : { width: 110, height: 76 },
                  type: imgBytes.type,
                }),
              ],
            })
          );
        }
      }
      if (photoParagraphs.length === 0) {
        photoParagraphs.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '-' })] }));
      }

      const assigneeLine = obs.assignedTo || obs.contractor
        ? `\n${isAr ? 'المسؤول:' : 'Assignee:'} ${obs.assignedTo || obs.contractor}`
        : '';
      const dueLine = obs.dueDate
        ? `\n${isAr ? 'الاستحقاق:' : 'Due:'} ${obs.dueDate}${overdue ? (isAr ? ' (متأخرة)' : ' (OVERDUE)') : ''}`
        : overdue
        ? `\n${isAr ? 'متأخرة عن المهلة' : 'OVERDUE'}`
        : '';

      tableRows.push(
        new TableRow({
          children: [
            new TableCell({
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(runningIdx), bold: true, size: 17 })] })],
            }),
            new TableCell({
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: obs.serialNumber, bold: true, size: 17 })] })],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  bidirectional: isAr,
                  children: [new TextRun({ text: disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId, size: 17, font: 'Cairo' })],
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  bidirectional: isAr,
                  children: [new TextRun({ text: obs.subDiscipline || '-', size: 17, font: 'Cairo' })],
                }),
              ],
            }),
            new TableCell({
              children: [new Paragraph({ alignment: isAr ? AlignmentType.RIGHT : AlignmentType.LEFT, bidirectional: isAr, children: [new TextRun({ text: obs.locationZone || '', size: 17, font: 'Cairo' })] })],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  alignment: isAr ? AlignmentType.RIGHT : AlignmentType.LEFT,
                  bidirectional: isAr,
                  children: [new TextRun({ text: `${obs.title}${obs.description ? `\n${obs.description}` : ''}${assigneeLine}`, size: 17, font: 'Cairo' })],
                }),
              ],
            }),
            new TableCell({
              children: photoParagraphs,
            }),
            new TableCell({
              children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: isAr, children: [new TextRun({ text: `${isAr ? st.textAr : st.textEn}${overdue ? (isAr ? '\n⚠ متأخرة' : '\n⚠ Overdue') : ''}`, bold: true, size: 17, color: overdue ? 'B91C1C' : '0F172A', font: 'Cairo' })] })],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: `${obs.createdAt || '-'}${obs.closedAt ? `\n${obs.closedAt}` : ''}${dueLine}`, size: 16 })],
                }),
              ],
            }),
          ],
        })
      );
    }
  }

  const children: (Paragraph | Table)[] = [];
  if (hdr) children.push(hdr);
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: isAr,
      spacing: { before: 160, after: 160 },
      children: [
        new TextRun({
          text: isAr ? 'سجل حصر الملاحظات والاستلامات الميدانية' : 'Official Site Observation Punch List',
          bold: true,
          size: 30,
          color: '0F2237',
          font: 'Cairo',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `${isAr ? project?.projectNameAr || 'المتحف المصري الكبير' : project?.projectNameEn || 'Grand Egyptian Museum'} | ${project?.drawingNumber || ''}`,
          size: 19,
          color: '475569',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: tableRows,
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 640, bottom: 640, left: 640, right: 640 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDocxDownload(blob, `GEM-Punch-List-${new Date().toISOString().slice(0, 10)}.docx`);
}

export async function exportAnnotatedPlanToDocx(
  planDataUrl: string,
  observations: Observation[],
  disciplines: Discipline[],
  project?: ProjectMetadata,
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));
  const hdr = await buildOfficialHeaderTable(
    true,
    project?.logoUrl,
    isAr ? project?.projectNameAr || 'المتحف المصري الكبير' : project?.projectNameEn || 'Grand Egyptian Museum'
  );
  const planImg = await dataUrlToUint8Array(planDataUrl, 1600);

  const children: (Paragraph | Table)[] = [];
  if (hdr) children.push(hdr);

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: isAr,
      spacing: { before: 140, after: 100 },
      children: [
        new TextRun({
          text: isAr ? 'المخطط الهندسي الموقّع عليه الملاحظات (Annotated Master Plan)' : 'Annotated Master Site Plan',
          bold: true,
          size: 28,
          color: '0F2237',
          font: 'Cairo',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `${project?.drawingNumber || ''} · ${observations.length} ${isAr ? 'ملاحظات موقعة' : 'Pinned Observations'}`,
          size: 19,
          color: '475569',
        }),
      ],
    })
  );

  if (planImg) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 180 },
        children: [
          new ImageRun({
            data: planImg.bytes,
            transformation: { width: 700, height: 420 },
            type: planImg.type,
          }),
        ],
      })
    );
  }

  const indexRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        isAr ? 'م' : '#',
        isAr ? 'ID' : 'ID',
        isAr ? 'البند' : 'Discipline',
        isAr ? 'نوع البند' : 'Sub-Discipline',
        isAr ? 'الموقع' : 'Zone',
        isAr ? 'الوصف' : 'Description',
        isAr ? 'الحالة' : 'Status',
      ].map(
        (h) =>
          new TableCell({
            shading: { fill: '0F2237' },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                bidirectional: isAr,
                children: [new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 17, font: 'Cairo' })],
              }),
            ],
          })
      ),
    }),
    ...observations.map((obs, idx) => {
      const d = discMap.get(obs.disciplineId);
      const st = getStatusLabel(obs.status);
      return new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(idx + 1), bold: true, size: 17 })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: obs.serialNumber, bold: true, size: 17 })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: isAr, children: [new TextRun({ text: d ? (isAr ? d.nameAr : d.nameEn) : obs.disciplineId, size: 17, font: 'Cairo' })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: isAr, children: [new TextRun({ text: obs.subDiscipline || '-', size: 17, font: 'Cairo' })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: isAr, children: [new TextRun({ text: obs.locationZone, size: 17, font: 'Cairo' })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: isAr ? AlignmentType.RIGHT : AlignmentType.LEFT, bidirectional: isAr, children: [new TextRun({ text: obs.title, size: 17, font: 'Cairo' })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: isAr, children: [new TextRun({ text: isAr ? st.textAr : st.textEn, bold: true, size: 17, font: 'Cairo' })] })] }),
        ],
      });
    }),
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: indexRows,
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 560, bottom: 560, left: 560, right: 560 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDocxDownload(blob, `GEM-Annotated-Plan-${new Date().toISOString().slice(0, 10)}.docx`);
}

export async function exportOfficialLetterToDocx(params: {
  filename: string;
  direction: 'ltr' | 'rtl';
  includeLogos: boolean;
  formatting?: WordFormattingOptions;
  paragraphs: { text: string; bold?: boolean; size?: number; spacingAfter?: number }[];
}): Promise<void> {
  const hdr = await buildOfficialHeaderTable(params.includeLogos);
  const children: (Paragraph | Table)[] = [];
  if (hdr) children.push(hdr);

  const fmt = params.formatting;
  const lineTwips = Math.round((fmt?.lineHeightMultiple || 1.45) * 240);
  const baseFont = fmt?.fontFamily || (params.direction === 'rtl' ? 'Cairo' : 'Calibri');
  const baseColor = (fmt?.textColorHex || '#0F172A').replace('#', '');
  const baseAlign = fmt?.alignment ? mapDocxAlignment(fmt.alignment, params.direction === 'rtl') : (params.direction === 'rtl' ? AlignmentType.RIGHT : AlignmentType.LEFT);
  const baseHighlight = fmt?.highlightColorName && fmt.highlightColorName !== 'none' ? fmt.highlightColorName : undefined;

  params.paragraphs.forEach((p) => {
    children.push(
      new Paragraph({
        bidirectional: params.direction === 'rtl',
        alignment: baseAlign,
        spacing: { after: p.spacingAfter ?? 120, line: lineTwips },
        children: [
          new TextRun({
            text: p.text,
            bold: p.bold ?? fmt?.isBold,
            italics: fmt?.isItalic,
            underline: fmt?.isUnderline ? {} : undefined,
            color: baseColor,
            highlight: baseHighlight,
            size: p.size ?? (fmt?.fontSizePt ? fmt.fontSizePt * 2 : 22),
            font: baseFont,
          }),
        ],
      })
    );
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 760, bottom: 760, left: 760, right: 760 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDocxDownload(blob, params.filename);
}

const DISCIPLINE_BAR_ITEMS: IRDisciplineCell[] = ['Arch', 'Elec', 'L.C', 'Plum.', 'HVAC', 'Mech', 'Fire Fighting'];

const ACTION_CODE_BAR_ITEMS: { code: IRActionCodeLong; label: string }[] = [
  { code: 'A', label: 'A- Proceed' },
  { code: 'B', label: 'B- Proceed With Comments' },
  { code: 'C', label: 'C- Do Not Proceed, Revise & Resubmit' },
  { code: 'D', label: 'D- Rejected' },
  { code: 'E', label: 'E- Information Only' },
];

export async function exportIRFormToDocx(
  ir: IRMaster,
  _disciplines: Discipline[],
  _resultMeanings: IRResultDefinition[],
  _language: 'ar' | 'en' = 'ar',
  options?: { includeCIR?: boolean; includePhotoAppendix?: boolean }
): Promise<void> {
  const includeCIR = options?.includeCIR ?? Boolean(ir.cirSheet && (ir.cirSheet.comments.length > 0 || ir.cirSheet.subjectAr));
  const includePhotos = options?.includePhotoAppendix ?? Boolean(ir.photoAppendixPages && ir.photoAppendixPages.length > 0);
  const latest = ir.revisions[ir.revisions.length - 1];
  const form = ir.officialForm || {
    headerBannerTitle: 'Opening Ceremony Damages Repair',
    formTitle: 'Inspection Request Form (IR)',
    projectNo: 'PLZ.01',
    irNo: ir.irReference,
    revisionNo: String(ir.currentRevisionNumber),
    fromParty: latest?.contractorRep || 'SAVITA CONSTRUCTION',
    dateStr: ir.receivedDate,
    toParty: 'PMC',
    attachedSummary: '1 X A4 + 1 X A3',
    ccParty: 'SCA',
    disciplineCell: 'Arch' as IRDisciplineCell,
    subject: ir.workTitle,
    description: latest?.notes || ir.description || '',
    pmcComments: latest?.reviewerComments || '',
    pmcName: latest?.inspectorName || '',
    pmcDate: latest?.reviewedDate || ir.receivedDate,
    isPmcChecked: true,
    isDtChecked: false,
    actionCode: (['A', 'B', 'C', 'D'].includes(ir.latestResultCode) ? ir.latestResultCode : undefined) as IRActionCodeLong | undefined,
    dateReceived: ir.receivedDate,
    dateReturned: latest?.reviewedDate || '',
  };

  const [gem, hill] = await Promise.all([
    dataUrlToUint8Array('/assets/aistudio/gem_official_logo.jpg', 280),
    dataUrlToUint8Array('/assets/aistudio/hill_ehaf_official_logo.jpg', 280),
  ]);

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
  };

  const children: (Paragraph | Table)[] = [];

  // =========================================================================
  // PAGE 1: EXACT OFFICIAL INSPECTION REQUEST FORM (IR)
  // =========================================================================
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        ...cellBorder,
        insideHorizontal: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
        insideVertical: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
      },
      rows: [
        // Logos Row: LEFT = GEM, CENTER = GIS only, RIGHT = Hill International / EHAF
        new TableRow({
          children: [
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { before: 40, after: 40 },
                  children: gem
                    ? [new ImageRun({ data: gem.bytes, transformation: { width: 105, height: 44 }, type: gem.type })]
                    : [new TextRun({ text: 'GRAND EGYPTIAN MUSEUM', bold: true, size: 18 })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 100, after: 60 },
                  children: [
                    new TextRun({ text: 'GIS', bold: true, size: 28, color: '0F2237', font: 'Calibri' }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { before: 40, after: 40 },
                  children: hill
                    ? [new ImageRun({ data: hill.bytes, transformation: { width: 145, height: 32 }, type: hill.type })]
                    : [new TextRun({ text: 'Hill International / EHAF', bold: true, size: 18 })],
                }),
              ],
            }),
          ],
        }),
        // Banner rows
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 3,
              shading: { fill: 'F1F5F9' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 50, after: 50 },
                  children: [new TextRun({ text: form.headerBannerTitle || 'Opening Ceremony Damages Repair', bold: true, size: 22, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 3,
              shading: { fill: 'E2E8F0' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 40, after: 40 },
                  children: [new TextRun({ text: form.formTitle || 'Inspection Request Form (IR)', bold: true, size: 20, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 3,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 30, after: 30 },
                  children: [new TextRun({ text: `Project No: ${form.projectNo || 'PLZ.01'}`, bold: true, size: 19, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { after: 60 } }),
    // Metadata 4-column table
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        [
          { k1: 'IR No:', v1: form.irNo || ir.irReference, k2: 'Revision No:', v2: form.revisionNo || String(ir.currentRevisionNumber) },
          { k1: 'From:', v1: form.fromParty || 'SAVITA CONSTRUCTION', k2: 'Date:', v2: form.dateStr || ir.receivedDate },
          { k1: 'To:', v1: form.toParty || 'PMC', k2: 'Attached:', v2: form.attachedSummary || '1 X A4 + 1 X A3' },
          { k1: 'C.C:', v1: form.ccParty || 'SCA', k2: '', v2: '' },
        ].map(
          (row) =>
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 14, type: WidthType.PERCENTAGE },
                  shading: { fill: 'F1F5F9' },
                  children: [new Paragraph({ children: [new TextRun({ text: row.k1, bold: true, size: 18, font: 'Calibri' })] })],
                }),
                new TableCell({
                  width: { size: 46, type: WidthType.PERCENTAGE },
                  children: [new Paragraph({ children: [new TextRun({ text: row.v1, bold: true, size: 18, font: 'Calibri' })] })],
                }),
                new TableCell({
                  width: { size: 16, type: WidthType.PERCENTAGE },
                  shading: { fill: 'F1F5F9' },
                  children: [new Paragraph({ children: [new TextRun({ text: row.k2, bold: true, size: 18, font: 'Calibri' })] })],
                }),
                new TableCell({
                  width: { size: 24, type: WidthType.PERCENTAGE },
                  children: [new Paragraph({ children: [new TextRun({ text: row.v2, size: 18, font: 'Calibri' })] })],
                }),
              ],
            })
        ),
      ].flat(),
    }),
    new Paragraph({ spacing: { after: 60 } }),
    // MIR Submission Description + 7-Column Discipline Bar
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 8,
              shading: { fill: 'CBD5E1' },
              children: [
                new Paragraph({
                  spacing: { before: 40, after: 40 },
                  children: [new TextRun({ text: 'MIR Submission Description', bold: true, size: 19, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              rowSpan: 2,
              width: { size: 16, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 80 },
                  children: [new TextRun({ text: 'Discipline:', bold: true, size: 18, font: 'Calibri' })],
                }),
              ],
            }),
            ...DISCIPLINE_BAR_ITEMS.map(
              (d) =>
                new TableCell({
                  width: { size: 12, type: WidthType.PERCENTAGE },
                  shading: { fill: 'F8FAFC' },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: d, bold: true, size: 17, font: 'Calibri' })],
                    }),
                  ],
                })
            ),
          ],
        }),
        new TableRow({
          children: DISCIPLINE_BAR_ITEMS.map((d) => {
            const isSelected = form.disciplineCell === d;
            return new TableCell({
              width: { size: 12, type: WidthType.PERCENTAGE },
              shading: { fill: isSelected ? '3B6E3C' : 'FFFFFF' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: isSelected ? '✓' : ' ',
                      bold: true,
                      color: isSelected ? 'FFFFFF' : '000000',
                      size: 18,
                    }),
                  ],
                }),
              ],
            });
          }),
        }),
        new TableRow({
          children: [
            new TableCell({
              shading: { fill: 'E2E8F0' },
              children: [new Paragraph({ children: [new TextRun({ text: 'Subject:', bold: true, size: 18, font: 'Calibri' })] })],
            }),
            new TableCell({
              columnSpan: 7,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: form.subject || ir.workTitle, bold: true, size: 19, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 8,
              shading: { fill: 'F1F5F9' },
              children: [new Paragraph({ children: [new TextRun({ text: 'Description', bold: true, size: 18, font: 'Calibri' })] })],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 8,
              children: (form.description || ir.description || '-').split('\n').map(
                (line) =>
                  new Paragraph({
                    spacing: { before: 40, after: 40 },
                    children: [new TextRun({ text: line, size: 18, font: 'Calibri' })],
                  })
              ),
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { after: 60 } }),
    // Client's Comments + PMC's Comments + Action Code + Dates
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 5,
              shading: { fill: 'CBD5E1' },
              children: [new Paragraph({ children: [new TextRun({ text: "Client's Comments (Optional)", bold: true, size: 18, font: 'Calibri' })] })],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 5,
              children: [
                new Paragraph({
                  spacing: { before: 120, after: 180 },
                  children: [new TextRun({ text: form.clientComments || ' ', size: 18, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              children: [new Paragraph({ children: [new TextRun({ text: `Name: ${form.clientName || ''}`, bold: true, size: 17, font: 'Calibri' })] })],
            }),
            new TableCell({
              columnSpan: 2,
              children: [new Paragraph({ children: [new TextRun({ text: `Signature: ${form.clientSignature || ''}`, bold: true, size: 17, font: 'Calibri' })] })],
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: `Date: ${form.clientDate || ''}`, bold: true, size: 17, font: 'Calibri' })] })],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 5,
              shading: { fill: 'CBD5E1' },
              children: [new Paragraph({ children: [new TextRun({ text: "PMC's Comments", bold: true, size: 18, font: 'Calibri' })] })],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 5,
              children: [
                new Paragraph({
                  spacing: { before: 100, after: 160 },
                  children: [new TextRun({ text: form.pmcComments || ' ', size: 18, font: 'Cairo' })],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              children: [
                new Paragraph({ children: [new TextRun({ text: `Name: ${form.pmcName || ''}`, bold: true, size: 17, font: 'Calibri' })] }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: `${form.isPmcChecked ? '☑' : '☐'}  PMC`, bold: true, size: 17, font: 'Calibri' })],
                }),
              ],
            }),
            new TableCell({
              columnSpan: 2,
              children: [
                new Paragraph({ children: [new TextRun({ text: `Signature: ${form.pmcSignature || ''}`, bold: true, size: 17, font: 'Calibri' })] }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: `${form.isDtChecked ? '☑' : '☐'}  DT`, bold: true, size: 17, font: 'Calibri' })],
                }),
              ],
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: `Date: ${form.pmcDate || ''}`, bold: true, size: 17, font: 'Calibri' })] })],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 5,
              shading: { fill: 'E2E8F0' },
              children: [new Paragraph({ children: [new TextRun({ text: 'Action Code', bold: true, size: 17, font: 'Calibri' })] })],
            }),
          ],
        }),
        new TableRow({
          children: ACTION_CODE_BAR_ITEMS.map((ac) => {
            const checked = form.actionCode === ac.code;
            return new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              shading: { fill: checked ? 'ECFDF5' : 'FFFFFF' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: ac.label, bold: true, size: 15, font: 'Calibri' })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: checked ? '☑' : '☐', bold: true, size: 20, color: checked ? '059669' : '1E293B' })],
                }),
              ],
            });
          }),
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              children: [
                new Paragraph({
                  children: [new TextRun({ text: `Date Received: ${form.dateReceived || ir.receivedDate || ''}`, bold: true, size: 17, font: 'Calibri' })],
                }),
              ],
            }),
            new TableCell({
              columnSpan: 3,
              children: [
                new Paragraph({
                  children: [new TextRun({ text: `Date Returned: ${form.dateReturned || ''}`, bold: true, size: 17, font: 'Calibri' })],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  // =========================================================================
  // PAGE 2: CONSULTANT CIR COMMENTS SHEET (Attached Form 2 Layout)
  // =========================================================================
  if (includeCIR && ir.cirSheet) {
    const cir = ir.cirSheet;
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.SINGLE, size: 6, color: '94A3B8' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    children: gem ? [new ImageRun({ data: gem.bytes, transformation: { width: 100, height: 42 }, type: gem.type })] : [new TextRun({ text: 'GEM', bold: true })],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: hill ? [new ImageRun({ data: hill.bytes, transformation: { width: 150, height: 34 }, type: hill.type })] : [new TextRun({ text: 'Hill International / EHAF', bold: true })],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { before: 120, after: 40 }, children: [new TextRun({ text: `CIR Number: ${cir.cirNumber}`, bold: true, size: 22, font: 'Calibri' })] }),
      new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: `Location: ${cir.location}`, bold: true, size: 21, font: 'Calibri' })] }),
      new Paragraph({ spacing: { after: 140 }, children: [new TextRun({ text: `Date: ${cir.date}`, bold: true, size: 21, font: 'Calibri' })] }),
      new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: 'Description:', bold: true, underline: {}, size: 22, font: 'Calibri' })] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [new TextRun({ text: `Action Code: " ${cir.actionCode} "`, bold: true, size: 24, font: 'Calibri' })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { after: 180 },
        children: [new TextRun({ text: cir.subjectAr, bold: true, underline: {}, size: 24, font: 'Cairo' })],
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        spacing: { after: 120 },
        children: [new TextRun({ text: cir.commentsHeadingAr || 'الملاحظات التالية :', bold: true, underline: {}, size: 22, font: 'Cairo' })],
      }),
      ...cir.comments.map(
        (cmt, idx) =>
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            bidirectional: true,
            spacing: { after: 110, line: 340 },
            children: [
              new TextRun({ text: `${idx + 1}.  `, bold: true, size: 21, font: 'Cairo' }),
              new TextRun({ text: cmt, size: 21, font: 'Cairo' }),
            ],
          })
      ),
      new Paragraph({ spacing: { before: 320 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    children: [new TextRun({ text: cir.signatureDate ? `Date: ${cir.signatureDate}` : '', size: 20, font: 'Calibri' })],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    bidirectional: true,
                    children: [new TextRun({ text: cir.signatureName || '', bold: true, size: 21, font: 'Cairo' })],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  // =========================================================================
  // PAGES 3+: 4-PHOTOS-PER-A4 APPENDIX PAGES
  // =========================================================================
  const photoPages: IRPhotoAppendixPage[] = ir.photoAppendixPages || [];
  if (includePhotos && photoPages.length > 0) {
    for (let pIdx = 0; pIdx < photoPages.length; pIdx++) {
      const page = photoPages[pIdx];
      children.push(new Paragraph({ children: [new PageBreak()] }));
      const hdr = await buildOfficialHeaderTable(true);
      if (hdr) children.push(hdr);
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          bidirectional: true,
          spacing: { before: 120, after: 120 },
          children: [
            new TextRun({
              text: page.pageTitle || `${ir.irReference} — Photographic Inspection Appendix (${pIdx + 1}/${photoPages.length})`,
              bold: true,
              size: 24,
              color: '0F2237',
              font: 'Cairo',
            }),
          ],
        })
      );

      const perPage = page.photosPerPage || (page.layoutCols ? page.layoutCols * 2 : 4);
      const cols = perPage === 1 ? 1 : perPage === 2 || perPage === 4 ? 2 : perPage === 3 || perPage === 6 ? 3 : 4;
      const slots = page.items.slice(0, perPage);
      const imgW = cols === 1 ? 460 : cols === 2 ? 255 : cols === 3 ? 175 : 132;
      const imgH = cols === 1 ? 300 : cols === 2 ? 190 : cols === 3 ? 135 : 105;
      const rows: TableRow[] = [];
      for (let r = 0; r < slots.length; r += cols) {
        const chunk = slots.slice(r, r + cols);
        const rowCells: TableCell[] = [];
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const item = chunk[cIdx];
          if (!item) {
            rowCells.push(new TableCell({ width: { size: Math.floor(100 / cols), type: WidthType.PERCENTAGE }, children: [new Paragraph('')] }));
            continue;
          }
          const img = await dataUrlToUint8Array(item.url, 800);
          const customW = item.widthPct ? Math.round((imgW * item.widthPct) / 100) : imgW;
          const customH = item.heightPx ? Math.round(item.heightPx * 0.72) : imgH;
          const pAlign =
            item.align === 'left' ? AlignmentType.LEFT : item.align === 'right' ? AlignmentType.RIGHT : AlignmentType.CENTER;
          rowCells.push(
            new TableCell({
              width: { size: Math.floor(100 / cols), type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: pAlign,
                  spacing: { before: 80, after: 60 },
                  children: img
                    ? [new ImageRun({ data: img.bytes, transformation: { width: Math.max(80, customW), height: Math.max(60, customH) }, type: img.type })]
                    : [new TextRun({ text: '[Photo]', size: 18 })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  bidirectional: true,
                  spacing: { after: 90 },
                  children: [new TextRun({ text: item.caption || '', bold: true, size: 18, font: 'Cairo' })],
                }),
              ],
            })
          );
        }
        rows.push(new TableRow({ children: rowCells }));
      }
      if (rows.length > 0) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 560, bottom: 560, left: 600, right: 600 } },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDocxDownload(blob, `${form.irNo || ir.irReference}_Rev${form.revisionNo || ir.currentRevisionNumber}_Official.docx`);
}
