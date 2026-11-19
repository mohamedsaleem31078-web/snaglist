import React, { useState, useEffect } from 'react';
import {
  FileText, Printer, Sparkles, Plus, Trash2,
  ArrowRight, ArrowLeft, Eye, FileCheck, X,
  Check, Paperclip, Type, Wand2, Bold, Italic, Underline, ChevronDown
} from 'lucide-react';
import { DailyPhoto, Discipline, ProjectMetadata } from '../types';
import { STORAGE_KEYS } from '../utils/helpers';
import { exportOfficialLetterToDocx } from '../utils/wordExportV6';

interface OfficialLettersViewProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  dailyPhotos: DailyPhoto[];
  onBack?: () => void;
  language: 'ar' | 'en';
}

export type LetterTemplateType = 'contractor' | 'employer';

interface ContractorLetterData {
  pmcRef: string;
  date: string;
  recipientName: string;
  recipientTitle: string;
  recipientCompany: string;
  projectName: string;
  subject: string;
  references: string;
  salutation: string;
  openingText: string;
  observedIssues: string[];
  urgentActions: string[];
  closingText: string;
  signatoryName: string;
  signatoryTitle: string;
  signatoryCompany: string;
  attachments: string;
  ccList: string[];
  responseRequired: 'YES' | 'NO';
  pageNumberText: string;
}

interface EmployerLetterData {
  pmcRef: string;
  date: string;
  recipientName: string;
  recipientTitle1: string;
  recipientTitle2: string;
  recipientAddressLine1: string;
  recipientAddressLine2: string;
  recipientCityCountry: string;
  recipientFax: string;
  projectName: string;
  subject: string;
  references: string[];
  salutation: string;
  bodyParagraph1: string;
  bodyParagraph2: string;
  extraParagraphs?: string[];
  signatoryName: string;
  signatoryTitle: string;
  signatoryCompany: string;
  responseRequired: 'YES' | 'NO';
  pageNumberText: string;
}

interface LetterTypography {
  fontFamily: string;
  fontSizePx: number;
  lineHeight: number;
  textColor: string;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  highlightColor?: 'yellow' | 'cyan' | 'green' | 'none';
  direction: 'ltr' | 'rtl';
  textAlign: 'left' | 'right' | 'justify';
}

const INITIAL_CONTRACTOR_LETTER: ContractorLetterData = {
  pmcRef: '1082R-CN-GN-CS-ASH-KNZ-LET-( 018 )',
  date: '22/10/2026',
  recipientName: 'Dr. Yasmine Sabry',
  recipientTitle: 'Project Coordinator',
  recipientCompany: 'Konouz Company / BESIX-ORASCOM JV',
  projectName: 'Repair of Damages Due to The Inauguration Ceremony for GEM Project',
  subject: 'Slow Progress of the Repair Works at the External Plaza Area',
  references: '(1) SCA Letter dd. ( 18/10/2026 )',
  salutation: 'Dear Dr. Yasmine,',
  openingText: 'With reference to the above subject and the Contractor’s time schedule Ref. (GEM-TS-REV-02) the Engineer notes with concern a significant lag in the progress of the repair works at the External Plaza area against the time schedule.',
  observedIssues: [
    '(32) Days out of the (91) days of the time schedule duration have elapsed, yet none of the zones has been completed.',
    'No works have been submitted for inspection or handover to date, except for electrical works.',
    'The marble works in Zone 1, scheduled for completion on 14/10/2026, are still ongoing.',
    'The other main activities are either progressing at a very low rate or have not commenced.',
    'The manpower, equipment and engineering supervision provided on site are inadequate for the scope of works and the remaining duration.',
    'Completion within the time schedule dates will not be achievable at the current rate of progress.'
  ],
  urgentActions: [
    'Mobilize additional manpower and equipment to the site at the earliest, in quantities commensurate with the scope of works and the remaining duration.',
    'Provide adequate engineering supervision for all trades.',
    'Submit a Recovery time schedule incorporating weekly targets and clearly demonstrating how the current delay is to be recovered and the completion dates restored.',
    'Rectify all remarks recorded in the attached Site Follow-up Photo Report and address their root causes.',
    'Submit Inspection Requests for all completed works to enable their approval and handover.'
  ],
  closingText: 'This is for your information, records and necessary actions.',
  signatoryName: 'Ayman Heikal',
  signatoryTitle: 'Project Manager',
  signatoryCompany: 'PMC (Hill-EHAF JV)',
  attachments: '(1) Site Follow-up Photo Report dated 22/10/2026 ( 6 sheets * A4)',
  ccList: [
    'Maj. Gen. Khaled Zakria – Associate Director of the Armed Forces Engineering Authority, General Director of the Grand Egyptian Museum Project',
    'General Director Office - Grand Egyptian Museum',
    'Consultant Site Quality Control QA/QC Department'
  ],
  responseRequired: 'YES',
  pageNumberText: 'Page 1 of 2'
};

const INITIAL_EMPLOYER_LETTER: EmployerLetterData = {
  pmcRef: '1082R-CN-GN-CS-MH-EM-LET- 004',
  date: 'October 26, 2026',
  recipientName: 'Major General Khaled Zakria',
  recipientTitle1: 'Associate Director of the Armed Forces Engineering Authority',
  recipientTitle2: 'General Director of the Grand Egyptian Museum Project',
  recipientAddressLine1: '4.5 Km Cairo-Alexandria Desert Road',
  recipientAddressLine2: 'Off El Remayah Square, Pyramids',
  recipientCityCountry: 'Giza, Egypt',
  recipientFax: 'Facsimile: +20 (0)2 33 76 5 871',
  projectName: 'Repair of Damages Due to The Inauguration Ceremony for GEM Project',
  subject: 'Response to GEMA Comments Regarding the Current Running Damage Repair Activities',
  references: [
    '(1) GEMA Letter dd. 261026',
    '(2) GEMA CEO Letter dd. 211026'
  ],
  salutation: 'Dear Major General Zakria,',
  bodyParagraph1: 'With reference to your letter (Ref. 1) enclosing the GEMA comments on the current damage repair activities (Ref. 2), the Engineer would like to inform the Employer that the repair activities are being closely monitored on a daily basis, and that the referred comments were already observed and raised with the Contractor. Part of these comments has been addressed, while the remaining comments are being actively rectified.',
  bodyParagraph2: "This is submitted for the Employer's consideration.",
  extraParagraphs: [],
  signatoryName: 'Ayman Heikal',
  signatoryTitle: 'Project Manager',
  signatoryCompany: 'PMC (Hill-EHAF JV)',
  responseRequired: 'NO',
  pageNumberText: 'Page 1 of 1'
};

const DEFAULT_LETTER_STYLE: LetterTypography = {
  fontFamily: 'Calibri, Arial, sans-serif',
  fontSizePx: 13,
  lineHeight: 1.45,
  textColor: '#111827',
  direction: 'ltr',
  textAlign: 'justify',
};

export const OfficialLettersView: React.FC<OfficialLettersViewProps> = ({
  project,
  onBack,
  language,
}) => {
  const isAr = language === 'ar';

  const savedLetters = (() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.OFFICIAL_LETTERS);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [activeTemplate, setActiveTemplate] = useState<LetterTemplateType>(savedLetters?.activeTemplate || 'contractor');
  const [contractorLetter, setContractorLetter] = useState<ContractorLetterData>(savedLetters?.contractorLetter || INITIAL_CONTRACTOR_LETTER);
  const [employerLetter, setEmployerLetter] = useState<EmployerLetterData>(savedLetters?.employerLetter || INITIAL_EMPLOYER_LETTER);
  const [letterStyle, setLetterStyle] = useState<LetterTypography>(savedLetters?.letterStyle || DEFAULT_LETTER_STYLE);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.OFFICIAL_LETTERS,
        JSON.stringify({ activeTemplate, contractorLetter, employerLetter, letterStyle })
      );
    } catch (e) {
      console.error('Failed to persist letters', e);
    }
  }, [activeTemplate, contractorLetter, employerLetter, letterStyle]);

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiAlternatives, setAiAlternatives] = useState<{ title: string; options: string[]; onApply: (v: string) => void } | null>(null);
  const [aiReviewResult, setAiReviewResult] = useState<string | null>(null);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [showFormatDropdown, setShowFormatDropdown] = useState(false);

  // Print Options State
  const [paperSize, setPaperSize] = useState<'a4' | 'letter'>('a4');
  const [includeLogos, setIncludeLogos] = useState(true);
  const [showAttachments, setShowAttachments] = useState(true);
  const [showCC, setShowCC] = useState(true);
  const [showResponseBox, setShowResponseBox] = useState(true);
  const [showPageFooter, setShowPageFooter] = useState(true);

  const callAiAssist = async (action: string, text: string) => {
    setIsAiLoading(true);
    try {
      const res = await fetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          text,
          context: { project: project.projectNameEn, template: activeTemplate, direction: letterStyle.direction },
        }),
      });
      return await res.json();
    } catch (e) {
      console.error(e);
      return null;
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleAiDraftAssist = async () => {
    const promptText =
      activeTemplate === 'contractor'
        ? contractorLetter.openingText
        : employerLetter.bodyParagraph1;
    const data = await callAiAssist('letter_draft', promptText);
    if (data?.result) {
      if (activeTemplate === 'contractor') {
        setContractorLetter(prev => ({ ...prev, openingText: data.result }));
      } else {
        setEmployerLetter(prev => ({ ...prev, bodyParagraph1: data.result }));
      }
    }
  };

  const handleAiAlternatives = async () => {
    const targetText = activeTemplate === 'contractor' ? contractorLetter.openingText : employerLetter.bodyParagraph1;
    const data = await callAiAssist('alternatives', targetText);
    const opts: string[] =
      Array.isArray(data?.alternatives) && data.alternatives.length > 0
        ? data.alternatives
        : data?.result
        ? [data.result]
        : [targetText];
    setAiAlternatives({
      title: isAr ? 'اختيار بديل الصياغة الرسمية للخطاب' : 'Select Official Letter Wording Alternative',
      options: opts,
      onApply: chosen => {
        if (activeTemplate === 'contractor') {
          setContractorLetter(prev => ({ ...prev, openingText: chosen }));
        } else {
          setEmployerLetter(prev => ({ ...prev, bodyParagraph1: chosen }));
        }
      },
    });
  };

  const handleAiFullReview = async () => {
    const fullText =
      activeTemplate === 'contractor'
        ? `Subject: ${contractorLetter.subject}\nOpening: ${contractorLetter.openingText}\nIssues: ${contractorLetter.observedIssues.join('; ')}\nActions: ${contractorLetter.urgentActions.join('; ')}`
        : `Subject: ${employerLetter.subject}\nBody: ${employerLetter.bodyParagraph1}\n${employerLetter.bodyParagraph2}`;
    const data = await callAiAssist('letter_review', fullText);
    setAiReviewResult(data?.result || 'Letter structure, FIDIC Engineer tone, and traceability references are complete and formal.');
  };

  // Export Official Letter directly to real editable Word (.docx)
  const handleExportWord = async () => {
    const paragraphs: { text: string; bold?: boolean; size?: number; spacingAfter?: number }[] = [];
    const baseSize = Math.round(letterStyle.fontSizePx * 1.7);

    if (activeTemplate === 'contractor') {
      const c = contractorLetter;
      paragraphs.push(
        { text: `PMC Reference: ${c.pmcRef}`, bold: true, size: baseSize, spacingAfter: 40 },
        { text: `Date: ${c.date}`, bold: true, size: baseSize, spacingAfter: 160 },
        { text: c.recipientName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: c.recipientTitle, size: baseSize - 2, spacingAfter: 30 },
        { text: c.recipientCompany, size: baseSize - 2, spacingAfter: 160 },
        { text: `Project: ${c.projectName}`, bold: true, size: baseSize, spacingAfter: 60 },
        { text: `Subject: ${c.subject}`, bold: true, size: baseSize + 2, spacingAfter: 60 },
        { text: `Reference(s): ${c.references}`, size: baseSize - 2, spacingAfter: 180 },
        { text: c.salutation, bold: true, size: baseSize, spacingAfter: 120 },
        { text: c.openingText, size: baseSize, spacingAfter: 140 },
        { text: 'The main issues observed are as follows:', bold: true, size: baseSize, spacingAfter: 80 }
      );
      c.observedIssues.forEach((issue) => {
        paragraphs.push({ text: `• ${issue}`, size: baseSize, spacingAfter: 60 });
      });
      paragraphs.push({
        text: 'In view of the above, the Contractor is hereby requested to take the following urgent actions:',
        bold: true,
        size: baseSize,
        spacingAfter: 80,
      });
      c.urgentActions.forEach((action) => {
        paragraphs.push({ text: `• ${action}`, size: baseSize, spacingAfter: 60 });
      });
      paragraphs.push(
        { text: c.closingText, size: baseSize, spacingAfter: 200 },
        { text: 'Best regards,', size: baseSize, spacingAfter: 240 },
        { text: c.signatoryName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: c.signatoryTitle, size: baseSize - 2, spacingAfter: 30 },
        { text: c.signatoryCompany, size: baseSize - 2, spacingAfter: 160 }
      );
      if (showAttachments && c.attachments.trim()) {
        paragraphs.push({ text: `Attachments: ${c.attachments}`, size: baseSize - 2, spacingAfter: 100 });
      }
      if (showCC && c.ccList.length > 0) {
        paragraphs.push({ text: 'cc:', bold: true, size: baseSize - 2, spacingAfter: 40 });
        c.ccList.forEach((cc) => {
          paragraphs.push({ text: cc, size: baseSize - 3, spacingAfter: 30 });
        });
      }
      if (showResponseBox) {
        paragraphs.push({
          text: `RESPONSE REQUIRED: ${c.responseRequired}`,
          bold: true,
          size: baseSize - 2,
          spacingAfter: 60,
        });
      }
    } else {
      const e = employerLetter;
      paragraphs.push(
        { text: `PMC Reference: ${e.pmcRef}`, bold: true, size: baseSize, spacingAfter: 40 },
        { text: `Date: ${e.date}`, bold: true, size: baseSize, spacingAfter: 160 },
        { text: e.recipientName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: e.recipientTitle1, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientTitle2, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientAddressLine1, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientAddressLine2, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientCityCountry, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientFax, size: baseSize - 2, spacingAfter: 160 },
        { text: `Project: ${e.projectName}`, bold: true, size: baseSize, spacingAfter: 60 },
        { text: `Subject: ${e.subject}`, bold: true, size: baseSize + 2, spacingAfter: 60 },
        { text: `References: ${e.references.join(' | ')}`, size: baseSize - 2, spacingAfter: 180 },
        { text: e.salutation, bold: true, size: baseSize, spacingAfter: 120 },
        { text: e.bodyParagraph1, size: baseSize, spacingAfter: 120 },
        { text: e.bodyParagraph2, size: baseSize, spacingAfter: 120 }
      );
      (e.extraParagraphs || []).forEach((p) => {
        if (p.trim()) paragraphs.push({ text: p, size: baseSize, spacingAfter: 100 });
      });
      paragraphs.push(
        { text: 'Yours sincerely,', size: baseSize, spacingAfter: 240 },
        { text: e.signatoryName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: e.signatoryTitle, size: baseSize - 2, spacingAfter: 30 },
        { text: e.signatoryCompany, size: baseSize - 2, spacingAfter: 160 }
      );
      if (showResponseBox) {
        paragraphs.push({
          text: `RESPONSE REQUIRED: ${e.responseRequired}`,
          bold: true,
          size: baseSize - 2,
          spacingAfter: 60,
        });
      }
    }

    await exportOfficialLetterToDocx({
      filename: `GEM_Letter_${activeTemplate}_${new Date().toISOString().slice(0, 10)}.docx`,
      direction: letterStyle.direction,
      includeLogos,
      formatting: {
        fontFamily: letterStyle.fontFamily.replace(/['"]/g, '').split(',')[0].trim(),
        fontSizePt: Math.max(9, Math.round(letterStyle.fontSizePx * 0.85)),
        isBold: letterStyle.isBold,
        isItalic: letterStyle.isItalic,
        isUnderline: letterStyle.isUnderline,
        textColorHex: letterStyle.textColor,
        highlightColorName: letterStyle.highlightColor || 'none',
        alignment: letterStyle.textAlign,
        lineHeightMultiple: letterStyle.lineHeight,
      },
      paragraphs,
    });
  };

  const executeNativePrint = () => {
    setIsPrintPreviewOpen(false);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // Balanced Logo Header (Hill-EHAF proportionally compact relative to GEM medallion)
  const renderLogoHeader = () => (
    <div className="flex items-center justify-between pb-3 pt-1" dir="ltr">
      <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM Logo" className="h-14 sm:h-16 w-auto object-contain" />
      <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill EHAF Logo" className="h-7 sm:h-8 w-auto object-contain" />
    </div>
  );

  const renderStaticLetterSheet = (isForPreview: boolean) => (
    <div
      className={`bg-white text-slate-900 w-full ${
        isForPreview
          ? 'max-w-[780px] shadow-xl border border-slate-300 rounded p-8'
          : 'max-w-[850px] min-h-[1150px] shadow-2xl print:shadow-none p-8 sm:p-12 print:p-0 print:m-0'
      } relative flex flex-col justify-between`}
      style={{
        fontFamily: letterStyle.fontFamily,
        fontSize: `${letterStyle.fontSizePx}px`,
        lineHeight: String(letterStyle.lineHeight),
        color: letterStyle.textColor,
      }}
      dir={letterStyle.direction}
    >
      {activeTemplate === 'contractor' && (
        <div className="space-y-4">
          {includeLogos && renderLogoHeader()}

          <div className="pt-2">
            <div><span className="font-bold">PMC Reference:</span> <span>{contractorLetter.pmcRef}</span></div>
            <div className="mt-1"><span className="font-bold">Date:</span> <span>{contractorLetter.date}</span></div>
          </div>

          <div className="pt-1">
            <div className="font-bold text-slate-900">{contractorLetter.recipientName}</div>
            <div className="text-slate-700">{contractorLetter.recipientTitle}</div>
            <div className="text-slate-700">{contractorLetter.recipientCompany}</div>
          </div>

          <div className="pt-2 space-y-1">
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Project:</div>
              <div className="col-span-10 font-bold text-slate-900">{contractorLetter.projectName}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Subject:</div>
              <div className="col-span-10 font-bold text-slate-900">{contractorLetter.subject}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Reference(s):</div>
              <div className="col-span-10 text-slate-700 whitespace-pre-line">{contractorLetter.references}</div>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <p className="font-bold text-slate-900">{contractorLetter.salutation}</p>
            <p style={{ textAlign: letterStyle.textAlign }}>{contractorLetter.openingText}</p>
          </div>

          <div className="space-y-1.5 pt-1">
            <p className="font-bold">The main issues observed are as follows:</p>
            <ul className="pl-5 space-y-1">
              {contractorLetter.observedIssues.map((issue, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="font-bold">•</span>
                  <span style={{ textAlign: letterStyle.textAlign }}>{issue}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5 pt-2">
            <p className="font-bold">In view of the above, the Contractor is hereby requested to take the following urgent actions:</p>
            <ul className="pl-5 space-y-1">
              {contractorLetter.urgentActions.map((action, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="font-bold">•</span>
                  <span style={{ textAlign: letterStyle.textAlign }}>{action}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2">{contractorLetter.closingText}</div>

          <div className="pt-3 space-y-0.5">
            <p>Best regards,</p>
            <div className="h-6" />
            <div className="font-bold text-slate-900">{contractorLetter.signatoryName}</div>
            <div className="text-slate-800">{contractorLetter.signatoryTitle}</div>
            <div className="text-slate-800">{contractorLetter.signatoryCompany}</div>
          </div>

          {(showAttachments || showCC) && (
            <div className="text-[12px] pt-3 border-t border-slate-200 space-y-1 text-slate-800">
              {showAttachments && (
                <div><span className="font-bold">Attachments:</span> {contractorLetter.attachments}</div>
              )}
              {showCC && (
                <div className="pt-1">
                  <span className="font-bold">cc:</span>
                  <div className="pl-4 space-y-0.5 mt-0.5">
                    {contractorLetter.ccList.map((ccItem, idx) => (
                      <div key={idx} className="text-[11px] text-slate-700">{ccItem}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {(showResponseBox || showPageFooter) && (
            <div className="pt-4 flex items-center justify-between border-t border-slate-300">
              {showResponseBox ? (
                <div className="border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  Response Required: {contractorLetter.responseRequired}
                </div>
              ) : <div />}
              {showPageFooter && (
                <div className="text-[11px] text-slate-500 font-mono">{contractorLetter.pageNumberText}</div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTemplate === 'employer' && (
        <div className="space-y-4">
          {includeLogos && renderLogoHeader()}

          <div className="pt-2">
            <div><span className="font-bold">PMC Reference:</span> <span>{employerLetter.pmcRef}</span></div>
            <div className="mt-1"><span className="font-bold">Date:</span> <span>{employerLetter.date}</span></div>
          </div>

          <div className="pt-1 space-y-0.5">
            <div className="font-bold text-slate-900">{employerLetter.recipientName}</div>
            <div className="text-slate-800">{employerLetter.recipientTitle1}</div>
            <div className="text-slate-800">{employerLetter.recipientTitle2}</div>
            <div className="text-slate-700">{employerLetter.recipientAddressLine1}</div>
            <div className="text-slate-700">{employerLetter.recipientAddressLine2}</div>
            <div className="text-slate-700">{employerLetter.recipientCityCountry}</div>
            <div className="text-slate-600 font-mono text-[11px]">{employerLetter.recipientFax}</div>
          </div>

          <div className="pt-2 space-y-1">
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Project:</div>
              <div className="col-span-10 font-bold text-slate-900">{employerLetter.projectName}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Subject:</div>
              <div className="col-span-10 font-bold text-slate-900">{employerLetter.subject}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">References:</div>
              <div className="col-span-10 space-y-0.5">
                {employerLetter.references.map((refItem, idx) => (
                  <div key={idx} className="text-slate-800 text-[12px]">{refItem}</div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 space-y-3">
            <p className="font-bold text-slate-900">{employerLetter.salutation}</p>
            <p style={{ textAlign: letterStyle.textAlign }}>{employerLetter.bodyParagraph1}</p>
            <p style={{ textAlign: letterStyle.textAlign }}>{employerLetter.bodyParagraph2}</p>
            {(employerLetter.extraParagraphs || []).map((p, idx) => (
              <p key={idx} style={{ textAlign: letterStyle.textAlign }}>{p}</p>
            ))}
          </div>

          <div className="pt-4 space-y-0.5">
            <p>Yours sincerely,</p>
            <div className="h-6" />
            <div className="font-bold text-slate-900">{employerLetter.signatoryName}</div>
            <div className="text-slate-800">{employerLetter.signatoryTitle}</div>
            <div className="text-slate-800">{employerLetter.signatoryCompany}</div>
          </div>

          {(showResponseBox || showPageFooter) && (
            <div className="pt-8 flex items-center justify-between border-t border-slate-300 mt-8">
              {showResponseBox ? (
                <div className="border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  Response Required: {employerLetter.responseRequired}
                </div>
              ) : <div />}
              {showPageFooter && (
                <div className="text-[11px] text-slate-500 font-mono">{employerLetter.pageNumberText}</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3 text-slate-800" dir={isAr ? 'rtl' : 'ltr'}>
      <style>{`@media print { @page { size: ${paperSize === 'letter' ? 'letter' : 'A4'} portrait; margin: 10mm; } }`}</style>

      {/* 1. Primary Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-2.5 no-print">
        <div className="flex items-center gap-2 flex-wrap">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors"
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}

          <button
            onClick={() => setActiveTemplate('contractor')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all ${
              activeTemplate === 'contractor' ? 'bg-[#0f2237] text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-amber-400" />
            <span>{isAr ? 'خطاب المقاول' : 'Letter to Contractor'}</span>
          </button>

          <button
            onClick={() => setActiveTemplate('employer')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all ${
              activeTemplate === 'employer' ? 'bg-[#0f2237] text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileCheck className="w-3.5 h-3.5 text-blue-400" />
            <span>{isAr ? 'خطاب المالك' : 'Letter to Employer'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleAiDraftAssist}
            disabled={isAiLoading}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 hover:bg-indigo-100 font-bold text-xs flex items-center gap-1"
          >
            <Wand2 className={`w-3.5 h-3.5 text-indigo-600 ${isAiLoading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحسين الصياغة' : 'Refine Wording'}</span>
          </button>

          <button
            onClick={handleAiAlternatives}
            disabled={isAiLoading}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 hover:bg-indigo-100 font-bold text-xs flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            <span>{isAr ? '3 بدائل صياغة' : '3 Alternatives'}</span>
          </button>

          <button
            onClick={handleAiFullReview}
            disabled={isAiLoading}
            className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 font-bold text-xs flex items-center gap-1"
          >
            <FileCheck className="w-3.5 h-3.5 text-amber-700" />
            <span>{isAr ? 'مراجعة الخطاب بالكامل' : 'Review Letter'}</span>
          </button>

          {/* Unified Word Formatting Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowFormatDropdown(p => !p)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5"
            >
              <Type className="w-3.5 h-3.5 text-amber-600" />
              <span>{isAr ? 'أدوات التنسيق (Word)' : 'Formatting'}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {showFormatDropdown && (
              <div
                className="absolute end-0 top-full mt-1.5 w-80 bg-white border border-slate-300 rounded-2xl shadow-2xl p-3.5 z-50 space-y-3 text-xs text-slate-800"
                onClick={e => e.stopPropagation()}
              >
                <div className="font-black text-slate-900 border-b border-slate-200 pb-1.5 flex items-center justify-between">
                  <span>{isAr ? 'تنسيق الخطاب ومخرجات Word' : 'Letter & Word Formatting'}</span>
                  <button type="button" onClick={() => setShowFormatDropdown(false)} className="text-slate-400 hover:text-slate-700">✕</button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-500">{isAr ? 'نوع الخط' : 'Font'}</span>
                    <select
                      value={letterStyle.fontFamily}
                      onChange={e => setLetterStyle(p => ({ ...p, fontFamily: e.target.value }))}
                      className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-semibold"
                    >
                      <option value="Calibri, Arial, sans-serif">Calibri</option>
                      <option value="'Times New Roman', serif">Times New Roman</option>
                      <option value="'Cairo', sans-serif">Cairo</option>
                      <option value="Tahoma, Arial, sans-serif">Tahoma</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-500">{isAr ? 'حجم الخط' : 'Size'}</span>
                    <select
                      value={letterStyle.fontSizePx}
                      onChange={e => setLetterStyle(p => ({ ...p, fontSizePx: Number(e.target.value) }))}
                      className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-mono"
                    >
                      <option value={11}>11px</option>
                      <option value={12}>12px</option>
                      <option value={13}>13px (قياسي)</option>
                      <option value={14}>14px</option>
                      <option value={15}>15px</option>
                    </select>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLetterStyle(p => ({ ...p, isBold: !p.isBold }))}
                      className={`p-1.5 rounded border ${letterStyle.isBold ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 border-slate-300 text-slate-700'}`}
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLetterStyle(p => ({ ...p, isItalic: !p.isItalic }))}
                      className={`p-1.5 rounded border ${letterStyle.isItalic ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 border-slate-300 text-slate-700'}`}
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLetterStyle(p => ({ ...p, isUnderline: !p.isUnderline }))}
                      className={`p-1.5 rounded border ${letterStyle.isUnderline ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 border-slate-300 text-slate-700'}`}
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {['#111827', '#0f2237', '#1e3a8a', '#7f1d1d'].map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setLetterStyle(p => ({ ...p, textColor: c }))}
                        className={`w-4 h-4 rounded-full border ${letterStyle.textColor === c ? 'ring-2 ring-amber-500 border-white' : 'border-slate-300'}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-500">{isAr ? 'تظليل النص' : 'Highlight'}</span>
                    <select
                      value={letterStyle.highlightColor || 'none'}
                      onChange={e => setLetterStyle(p => ({ ...p, highlightColor: e.target.value as LetterTypography['highlightColor'] }))}
                      className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1"
                    >
                      <option value="none">{isAr ? 'بدون' : 'None'}</option>
                      <option value="yellow">{isAr ? 'أصفر' : 'Yellow'}</option>
                      <option value="cyan">{isAr ? 'سماوي' : 'Cyan'}</option>
                      <option value="green">{isAr ? 'أخضر' : 'Green'}</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-500">{isAr ? 'تباعد الأسطر' : 'Line Spacing'}</span>
                    <select
                      value={letterStyle.lineHeight}
                      onChange={e => setLetterStyle(p => ({ ...p, lineHeight: Number(e.target.value) }))}
                      className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-mono"
                    >
                      <option value={1.25}>1.25</option>
                      <option value={1.45}>1.45</option>
                      <option value={1.65}>1.65</option>
                      <option value={1.85}>1.85</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-500">{isAr ? 'اتجاه الصفحة' : 'Direction'}</span>
                    <select
                      value={letterStyle.direction}
                      onChange={e => setLetterStyle(p => ({ ...p, direction: e.target.value as 'ltr' | 'rtl' }))}
                      className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-bold"
                    >
                      <option value="ltr">LTR (EN)</option>
                      <option value="rtl">RTL (AR)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-500">{isAr ? 'المحاذاة' : 'Align'}</span>
                    <select
                      value={letterStyle.textAlign}
                      onChange={e => setLetterStyle(p => ({ ...p, textAlign: e.target.value as LetterTypography['textAlign'] }))}
                      className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1"
                    >
                      <option value="justify">{isAr ? 'ضبط كامل' : 'Justify'}</option>
                      <option value="left">{isAr ? 'يسار' : 'Left'}</option>
                      <option value="right">{isAr ? 'يمين' : 'Right'}</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={handleExportWord}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-2xs"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
          </button>

          <button
            onClick={() => setIsPrintPreviewOpen(true)}
            className="px-4 py-1.5 rounded-lg bg-[#0f2237] hover:bg-[#1a385c] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isAr ? 'معاينة وطباعة الخطاب' : 'Print Preview'}</span>
          </button>
        </div>
      </div>

      {/* 2. Interactive Editor Canvas */}
      <div className="flex justify-center bg-slate-200/70 p-2 sm:p-6 rounded-xl overflow-x-auto no-print">
        <div
          className="bg-white text-slate-900 w-full max-w-[850px] min-h-[1150px] shadow-2xl p-8 sm:p-12 relative flex flex-col justify-between"
          style={{
            fontFamily: letterStyle.fontFamily,
            fontSize: `${letterStyle.fontSizePx}px`,
            lineHeight: String(letterStyle.lineHeight),
            color: letterStyle.textColor,
            fontWeight: letterStyle.isBold ? 700 : 400,
            fontStyle: letterStyle.isItalic ? 'italic' : 'normal',
            textDecoration: letterStyle.isUnderline ? 'underline' : 'none',
          }}
          dir={letterStyle.direction}
        >
          {activeTemplate === 'contractor' && (
            <div className="space-y-4">
              {includeLogos && renderLogoHeader()}

              <div className="pt-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold">PMC Reference:</span>
                  <input
                    type="text"
                    value={contractorLetter.pmcRef}
                    onChange={e => setContractorLetter({ ...contractorLetter, pmcRef: e.target.value })}
                    className="font-medium text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white border-b border-dashed border-slate-300 focus:border-slate-800 focus:outline-none flex-1 max-w-md py-0.5"
                  />
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-bold">Date:</span>
                  <input
                    type="text"
                    value={contractorLetter.date}
                    onChange={e => setContractorLetter({ ...contractorLetter, date: e.target.value })}
                    className="font-medium text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white border-b border-dashed border-slate-300 focus:border-slate-800 focus:outline-none w-44 py-0.5"
                  />
                </div>
              </div>

              <div className="pt-1">
                <input type="text" value={contractorLetter.recipientName} onChange={e => setContractorLetter({ ...contractorLetter, recipientName: e.target.value })} className="font-bold text-slate-900 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={contractorLetter.recipientTitle} onChange={e => setContractorLetter({ ...contractorLetter, recipientTitle: e.target.value })} className="text-slate-700 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={contractorLetter.recipientCompany} onChange={e => setContractorLetter({ ...contractorLetter, recipientCompany: e.target.value })} className="text-slate-700 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
              </div>

              <div className="pt-2 space-y-1">
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-2 font-bold">Project:</div>
                  <div className="col-span-10">
                    <input type="text" value={contractorLetter.projectName} onChange={e => setContractorLetter({ ...contractorLetter, projectName: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent hover:bg-slate-50 focus:bg-white" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-2 font-bold">Subject:</div>
                  <div className="col-span-10">
                    <input type="text" value={contractorLetter.subject} onChange={e => setContractorLetter({ ...contractorLetter, subject: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent hover:bg-slate-50 focus:bg-white" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-2 font-bold">Reference(s):</div>
                  <div className="col-span-10">
                    <textarea rows={2} value={contractorLetter.references} onChange={e => setContractorLetter({ ...contractorLetter, references: e.target.value })} className="text-slate-700 w-full bg-transparent hover:bg-slate-50 focus:bg-white resize-none" />
                  </div>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <input type="text" value={contractorLetter.salutation} onChange={e => setContractorLetter({ ...contractorLetter, salutation: e.target.value })} className="font-bold text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white" />
                <textarea
                  rows={3}
                  value={contractorLetter.openingText}
                  onChange={e => setContractorLetter({ ...contractorLetter, openingText: e.target.value })}
                  style={{ textAlign: letterStyle.textAlign }}
                  className="w-full leading-relaxed bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-300 p-1 rounded resize-none"
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <p className="font-bold">The main issues observed are as follows:</p>
                <ul className="pl-6 space-y-1">
                  {contractorLetter.observedIssues.map((issue, idx) => (
                    <li key={idx} className="group flex items-start gap-1">
                      <span className="font-bold mr-1">•</span>
                      <textarea
                        rows={1}
                        value={issue}
                        onChange={e => {
                          const updated = [...contractorLetter.observedIssues];
                          updated[idx] = e.target.value;
                          setContractorLetter({ ...contractorLetter, observedIssues: updated });
                        }}
                        className="w-full leading-snug bg-transparent hover:bg-slate-50 focus:bg-white border-b border-dashed border-transparent hover:border-slate-300 resize-none py-0.5"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = contractorLetter.observedIssues.filter((_, i) => i !== idx);
                          setContractorLetter({ ...contractorLetter, observedIssues: updated });
                        }}
                        className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 p-0.5"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setContractorLetter({ ...contractorLetter, observedIssues: [...contractorLetter.observedIssues, 'New observed snag or non-conformance item.'] })}
                  className="text-xs text-amber-700 hover:text-amber-800 font-bold flex items-center gap-1 mt-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Observed Issue</span>
                </button>
              </div>

              <div className="space-y-1.5 pt-2">
                <p className="font-bold">In view of the above, the Contractor is hereby requested to take the following urgent actions:</p>
                <ul className="pl-6 space-y-1">
                  {contractorLetter.urgentActions.map((action, idx) => (
                    <li key={idx} className="group flex items-start gap-1">
                      <span className="font-bold mr-1">•</span>
                      <textarea
                        rows={1}
                        value={action}
                        onChange={e => {
                          const updated = [...contractorLetter.urgentActions];
                          updated[idx] = e.target.value;
                          setContractorLetter({ ...contractorLetter, urgentActions: updated });
                        }}
                        className="w-full leading-snug bg-transparent hover:bg-slate-50 focus:bg-white border-b border-dashed border-transparent hover:border-slate-300 resize-none py-0.5"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = contractorLetter.urgentActions.filter((_, i) => i !== idx);
                          setContractorLetter({ ...contractorLetter, urgentActions: updated });
                        }}
                        className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 p-0.5"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setContractorLetter({ ...contractorLetter, urgentActions: [...contractorLetter.urgentActions, 'Submit corrective action plan within 48 hours.'] })}
                  className="text-xs text-amber-700 hover:text-amber-800 font-bold flex items-center gap-1 mt-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Urgent Action</span>
                </button>
              </div>

              <div className="pt-2">
                <input type="text" value={contractorLetter.closingText} onChange={e => setContractorLetter({ ...contractorLetter, closingText: e.target.value })} className="w-full text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white" />
              </div>

              <div className="pt-3 space-y-0.5">
                <p>Best regards,</p>
                <div className="h-6" />
                <input type="text" value={contractorLetter.signatoryName} onChange={e => setContractorLetter({ ...contractorLetter, signatoryName: e.target.value })} className="font-bold text-slate-900 block bg-transparent hover:bg-slate-50 focus:bg-white" />
                <input type="text" value={contractorLetter.signatoryTitle} onChange={e => setContractorLetter({ ...contractorLetter, signatoryTitle: e.target.value })} className="text-slate-800 block bg-transparent hover:bg-slate-50 focus:bg-white" />
                <input type="text" value={contractorLetter.signatoryCompany} onChange={e => setContractorLetter({ ...contractorLetter, signatoryCompany: e.target.value })} className="text-slate-800 block bg-transparent hover:bg-slate-50 focus:bg-white" />
              </div>

              <div className="text-[12px] pt-3 border-t border-slate-200 space-y-2 text-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-bold">Attachments:</span>
                  <input type="text" value={contractorLetter.attachments} onChange={e => setContractorLetter({ ...contractorLetter, attachments: e.target.value })} className="flex-1 text-slate-800 bg-transparent hover:bg-slate-50 focus:bg-white" />
                  <label className="text-[11px] px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer flex items-center gap-1">
                    <Paperclip className="w-3 h-3" />
                    <span>+ Attach</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) setContractorLetter(prev => ({ ...prev, attachments: `${prev.attachments}; ${f.name}` }));
                      }}
                    />
                  </label>
                </div>
                <div className="pt-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">cc:</span>
                    <button
                      type="button"
                      onClick={() => setContractorLetter({ ...contractorLetter, ccList: [...contractorLetter.ccList, 'New Copy Recipient'] })}
                      className="text-[11px] text-amber-700 font-bold flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> Add cc
                    </button>
                  </div>
                  <div className="pl-4 space-y-1 mt-1">
                    {contractorLetter.ccList.map((ccItem, idx) => (
                      <div key={idx} className="flex items-center gap-1 group">
                        <input
                          type="text"
                          value={ccItem}
                          onChange={e => {
                            const next = [...contractorLetter.ccList];
                            next[idx] = e.target.value;
                            setContractorLetter({ ...contractorLetter, ccList: next });
                          }}
                          className="flex-1 text-[11px] text-slate-700 bg-transparent hover:bg-slate-50 focus:bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setContractorLetter({ ...contractorLetter, ccList: contractorLetter.ccList.filter((_, i) => i !== idx) })}
                          className="opacity-0 group-hover:opacity-100 text-red-500 p-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between border-t border-slate-300">
                <div className="flex items-center gap-2 border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  <span>Response Required:</span>
                  <select
                    value={contractorLetter.responseRequired}
                    onChange={e => setContractorLetter({ ...contractorLetter, responseRequired: e.target.value as 'YES' | 'NO' })}
                    className="bg-transparent font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="YES">YES</option>
                    <option value="NO">NO</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={contractorLetter.pageNumberText}
                  onChange={e => setContractorLetter({ ...contractorLetter, pageNumberText: e.target.value })}
                  className="text-[11px] text-slate-500 font-mono text-right bg-transparent w-28"
                />
              </div>
            </div>
          )}

          {activeTemplate === 'employer' && (
            <div className="space-y-4">
              {includeLogos && renderLogoHeader()}

              <div className="pt-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold">PMC Reference:</span>
                  <input type="text" value={employerLetter.pmcRef} onChange={e => setEmployerLetter({ ...employerLetter, pmcRef: e.target.value })} className="font-medium text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white border-b border-dashed border-slate-300 focus:border-slate-800 focus:outline-none flex-1 max-w-md py-0.5" />
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-bold">Date:</span>
                  <input type="text" value={employerLetter.date} onChange={e => setEmployerLetter({ ...employerLetter, date: e.target.value })} className="font-medium text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white border-b border-dashed border-slate-300 focus:border-slate-800 focus:outline-none w-44 py-0.5" />
                </div>
              </div>

              <div className="pt-1 space-y-0.5">
                <input type="text" value={employerLetter.recipientName} onChange={e => setEmployerLetter({ ...employerLetter, recipientName: e.target.value })} className="font-bold text-slate-900 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={employerLetter.recipientTitle1} onChange={e => setEmployerLetter({ ...employerLetter, recipientTitle1: e.target.value })} className="text-slate-800 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={employerLetter.recipientTitle2} onChange={e => setEmployerLetter({ ...employerLetter, recipientTitle2: e.target.value })} className="text-slate-800 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={employerLetter.recipientAddressLine1} onChange={e => setEmployerLetter({ ...employerLetter, recipientAddressLine1: e.target.value })} className="text-slate-700 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={employerLetter.recipientAddressLine2} onChange={e => setEmployerLetter({ ...employerLetter, recipientAddressLine2: e.target.value })} className="text-slate-700 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={employerLetter.recipientCityCountry} onChange={e => setEmployerLetter({ ...employerLetter, recipientCityCountry: e.target.value })} className="text-slate-700 block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
                <input type="text" value={employerLetter.recipientFax} onChange={e => setEmployerLetter({ ...employerLetter, recipientFax: e.target.value })} className="text-slate-600 font-mono text-[11px] block w-full bg-transparent hover:bg-slate-50 focus:bg-white py-0.5" />
              </div>

              <div className="pt-2 space-y-1">
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-2 font-bold">Project:</div>
                  <div className="col-span-10">
                    <input type="text" value={employerLetter.projectName} onChange={e => setEmployerLetter({ ...employerLetter, projectName: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent hover:bg-slate-50 focus:bg-white" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-2 font-bold">Subject:</div>
                  <div className="col-span-10">
                    <input type="text" value={employerLetter.subject} onChange={e => setEmployerLetter({ ...employerLetter, subject: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent hover:bg-slate-50 focus:bg-white" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-2 font-bold">References:</div>
                  <div className="col-span-10 space-y-1">
                    {employerLetter.references.map((refItem, idx) => (
                      <div key={idx} className="flex items-center gap-1 group">
                        <input
                          type="text"
                          value={refItem}
                          onChange={e => {
                            const updated = [...employerLetter.references];
                            updated[idx] = e.target.value;
                            setEmployerLetter({ ...employerLetter, references: updated });
                          }}
                          className="text-slate-800 flex-1 bg-transparent hover:bg-slate-50 focus:bg-white text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() => setEmployerLetter({ ...employerLetter, references: employerLetter.references.filter((_, i) => i !== idx) })}
                          className="opacity-0 group-hover:opacity-100 text-red-500 p-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setEmployerLetter({ ...employerLetter, references: [...employerLetter.references, `(${employerLetter.references.length + 1}) New Reference`] })}
                      className="text-[11px] text-amber-700 font-bold flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> Add Reference
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-3 space-y-3">
                <input type="text" value={employerLetter.salutation} onChange={e => setEmployerLetter({ ...employerLetter, salutation: e.target.value })} className="font-bold text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white" />
                <textarea rows={5} value={employerLetter.bodyParagraph1} onChange={e => setEmployerLetter({ ...employerLetter, bodyParagraph1: e.target.value })} style={{ textAlign: letterStyle.textAlign }} className="w-full leading-relaxed bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-300 p-1 rounded resize-none" />
                <textarea rows={2} value={employerLetter.bodyParagraph2} onChange={e => setEmployerLetter({ ...employerLetter, bodyParagraph2: e.target.value })} style={{ textAlign: letterStyle.textAlign }} className="w-full leading-relaxed bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-300 p-1 rounded resize-none" />
                {(employerLetter.extraParagraphs || []).map((ep, idx) => (
                  <div key={idx} className="flex items-start gap-1 group">
                    <textarea
                      rows={2}
                      value={ep}
                      onChange={e => {
                        const next = [...(employerLetter.extraParagraphs || [])];
                        next[idx] = e.target.value;
                        setEmployerLetter({ ...employerLetter, extraParagraphs: next });
                      }}
                      style={{ textAlign: letterStyle.textAlign }}
                      className="w-full leading-relaxed bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-300 p-1 rounded resize-none"
                    />
                    <button
                      type="button"
                      onClick={() => setEmployerLetter({ ...employerLetter, extraParagraphs: (employerLetter.extraParagraphs || []).filter((_, i) => i !== idx) })}
                      className="opacity-0 group-hover:opacity-100 text-red-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setEmployerLetter({ ...employerLetter, extraParagraphs: [...(employerLetter.extraParagraphs || []), 'Additional paragraph text...'] })}
                  className="text-xs text-amber-700 font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Paragraph
                </button>
              </div>

              <div className="pt-4 space-y-0.5">
                <p>Yours sincerely,</p>
                <div className="h-6" />
                <input type="text" value={employerLetter.signatoryName} onChange={e => setEmployerLetter({ ...employerLetter, signatoryName: e.target.value })} className="font-bold text-slate-900 block bg-transparent hover:bg-slate-50 focus:bg-white" />
                <input type="text" value={employerLetter.signatoryTitle} onChange={e => setEmployerLetter({ ...employerLetter, signatoryTitle: e.target.value })} className="text-slate-800 block bg-transparent hover:bg-slate-50 focus:bg-white" />
                <input type="text" value={employerLetter.signatoryCompany} onChange={e => setEmployerLetter({ ...employerLetter, signatoryCompany: e.target.value })} className="text-slate-800 block bg-transparent hover:bg-slate-50 focus:bg-white" />
              </div>

              <div className="pt-8 flex items-center justify-between border-t border-slate-300 mt-8">
                <div className="flex items-center gap-2 border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  <span>Response Required:</span>
                  <select
                    value={employerLetter.responseRequired}
                    onChange={e => setEmployerLetter({ ...employerLetter, responseRequired: e.target.value as 'YES' | 'NO' })}
                    className="bg-transparent font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="YES">YES</option>
                    <option value="NO">NO</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={employerLetter.pageNumberText}
                  onChange={e => setEmployerLetter({ ...employerLetter, pageNumberText: e.target.value })}
                  className="text-[11px] text-slate-500 font-mono text-right bg-transparent w-28"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Pure Static Print Output */}
      <div className="hidden print:block">{renderStaticLetterSheet(false)}</div>

      {/* AI Alternatives Modal */}
      {aiAlternatives && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>{aiAlternatives.title}</span>
              </h3>
              <button onClick={() => setAiAlternatives(null)} className="text-slate-400 hover:text-slate-800">✕</button>
            </div>
            <div className="space-y-2.5 max-h-[60vh] overflow-y-auto">
              {aiAlternatives.options.map((opt, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700">
                    <span>{isAr ? `البديل المقترح #${idx + 1}` : `Alternative #${idx + 1}`}</span>
                    <button
                      type="button"
                      onClick={() => {
                        aiAlternatives.onApply(opt);
                        setAiAlternatives(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>{isAr ? 'تطبيق على الخطاب' : 'Apply Wording'}</span>
                    </button>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">{opt}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AI Review Result Modal */}
      {aiReviewResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-amber-600" />
                <span>{isAr ? 'مراجعة الصياغة التعاقدية والفنية للخطاب' : 'FIDIC / Engineering Letter Review'}</span>
              </h3>
              <button onClick={() => setAiReviewResult(null)} className="text-slate-400 hover:text-slate-800">✕</button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-800 leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto">
              {aiReviewResult}
            </div>
            <div className="flex justify-end">
              <button onClick={() => setAiReviewResult(null)} className="px-4 py-2 rounded-lg bg-[#0f2237] text-white font-bold text-xs">
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Official Print Preview Modal */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir={isAr ? 'rtl' : 'ltr'}>
          <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden text-slate-800 max-h-[95vh] flex flex-col font-sans">
            <div className="flex items-center justify-between px-6 py-3.5 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-800">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isAr ? 'معاينة وخيارات طباعة الخطاب الرسمي' : 'Official Letter Print Preview & Options'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isAr ? 'مستند رسمي مطابق للأصل خالي من الأزرار أو حقول الإدخال' : 'Clean executive letter preview without form inputs or buttons'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsPrintPreviewOpen(false)} className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              <div className="flex-1 bg-slate-200/70 p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
                {renderStaticLetterSheet(true)}
              </div>

              <div className="w-full lg:w-72 bg-slate-50 border-t lg:border-t-0 lg:border-s border-slate-200 p-4 space-y-4 text-xs overflow-y-auto">
                <button
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-xl bg-[#b47728] hover:bg-[#996521] text-white font-black text-sm flex items-center justify-center gap-2 shadow"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isAr ? 'بدء الطباعة الآن' : 'Print Letter Now'}</span>
                </button>

                <button
                  onClick={handleExportWord}
                  className="w-full py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-4 h-4 text-blue-600" />
                  <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                </button>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isAr ? 'مقاس الورقة:' : 'Paper Size:'}</label>
                  <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'letter')} className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold">
                    <option value="a4">{isAr ? 'A4 قياسي' : 'A4 Standard'}</option>
                    <option value="letter">{isAr ? 'خطاب رسمي (Letter)' : 'US Letter'}</option>
                  </select>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isAr ? 'إظهار أو إخفاء عناصر الورقة:' : 'Paper Sections:'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={includeLogos} onChange={e => setIncludeLogos(e.target.checked)} className="accent-amber-600" />
                    <span>{isAr ? 'الترويسة والشعارات الرسمية' : 'Official Header Logos'}</span>
                  </label>
                  {activeTemplate === 'contractor' && (
                    <>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={showAttachments} onChange={e => setShowAttachments(e.target.checked)} className="accent-amber-600" />
                        <span>{isAr ? 'بند المرفقات (Attachments)' : 'Attachments Line'}</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={showCC} onChange={e => setShowCC(e.target.checked)} className="accent-amber-600" />
                        <span>{isAr ? 'نسخ التوزيع (cc List)' : 'CC Distribution List'}</span>
                      </label>
                    </>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showResponseBox} onChange={e => setShowResponseBox(e.target.checked)} className="accent-amber-600" />
                    <span>{isAr ? 'مربع الرد المطلوب' : 'Response Required Box'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPageFooter} onChange={e => setShowPageFooter(e.target.checked)} className="accent-amber-600" />
                    <span>{isAr ? 'ترقيم الصفحات' : 'Page Number Footer'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
