import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Printer, Plus, Trash2, Image as ImageIcon,
  Upload, ArrowRight, ArrowLeft, X, Sparkles,
  FileText, ChevronUp, ChevronDown, Paperclip,
  Check, Wand2, Columns, Type, Bold, Italic, Underline, Maximize2,
  Smartphone, Layers, Eye
} from 'lucide-react';
import { DailyPhoto, Discipline, ProjectMetadata } from '../types';
import { compressImage } from '../utils/imageCompressor';
import { STORAGE_KEYS } from '../utils/helpers';
import { exportProgressReportToDocx } from '../utils/wordExportV6';
import { exportProgressReportXlsx } from '../utils/excelExportV6';
import { printIsolatedElement } from '../utils/universalExporter';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { authorizedFetch } from '../lib/apiClient';

interface ReportPhotoItem {
  id: string;
  url: string;
  caption: string;
  widthPct?: number;
  heightPx?: number;
  align?: 'left' | 'center' | 'right';
  fitMode?: 'contain' | 'cover' | 'fill';
}

interface ReportAttachment {
  id: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  dataUrl?: string;
  textPreview?: string;
}

interface ReportSection {
  id: string;
  pageNumber: number;
  sectionNumber: string;
  title: string;
  bullets: string[];
  photoSubheading: string;
  photoCols?: 1 | 2 | 3;
  photos: ReportPhotoItem[];
  attachments?: ReportAttachment[];
}

interface ReportTypography {
  fontFamily: string;
  fontSizePx: number;
  lineHeight?: number;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  highlightColor?: 'yellow' | 'cyan' | 'green' | 'none';
  showBorders?: boolean;
  listStyle?: 'bullet' | 'numbered';
  textColor: string;
  textAlign: 'right' | 'justify' | 'center';
}

interface OfficialProgressReportViewProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  dailyPhotos: DailyPhoto[];
  onBack?: () => void;
  language?: 'ar' | 'en';
}

const INITIAL_REPORT_SECTIONS: ReportSection[] = [
  {
    id: 'sec-1',
    pageNumber: 2,
    sectionNumber: '1',
    title: 'أعمال رخام الأرضيات .',
    bullets: [
      'تستمر أعمال التكسير والتركيب بالمنطقتين الأولى والثانية دون استكمال أي منهما بالكامل.',
      'لا تزال توجد بلاطات متضررة لم تتم إزالتها، ومناطق تمت إزالة بلاطاتها دون استكمال تركيب البديل.',
      'لم تستكمل أعمال الجراوت والتشطيب والمعالجة بمياه النار إلا في أجزاء محدودة، مع قلة العمالة وانخفاض معدلات الإنجاز.',
      'لم تبدأ أعمال معالجة فواصل الحركة (Movement Joints) أو التشطيبات المحيطة بالجريلات',
      'تم تجهيز منطقة إضافية باتجاه مبنى التذاكر وعمل كردون لها وبدء أعمال التكسير والتركيب.'
    ],
    photoSubheading: 'صور متابعة الرخام',
    photoCols: 2,
    photos: [
      { id: 'p-1', url: '/assets/aistudio/report_photos/photo_1.jpg', caption: 'البدء في أعمال رخام الأرضيات في منطقة جديدة' },
      { id: 'p-2', url: '/assets/aistudio/report_photos/photo_2.jpg', caption: 'استمرار أعمال التكسير والتركيب في المنطقة الأولى والثانية' },
      { id: 'p-3', url: '/assets/aistudio/report_photos/photo_3.jpg', caption: 'أعمال تشطيب الرخام في المنطقة الأولى تسير بمعدل بطيء' },
      { id: 'p-4', url: '/assets/aistudio/report_photos/photo_4.jpg', caption: 'عدد العمالة والفنيين لا يتناسب مع حجم العمل المطلوب' }
    ]
  },
  {
    id: 'sec-2',
    pageNumber: 3,
    sectionNumber: '2',
    title: 'أعمال المظلات المعدنية .',
    bullets: [
      'تم استكمال تركيب الهياكل العلوية لجميع المظلات وتثبيت الأعمدة.',
      'لم تستكمل أعمال الضبط والمعالجة أو التشطيبات النهائية لأي من المظلات.',
      'لا تزال الملاحظات السابقة قائمة، بما يشمل رأسية بعض الأعمدة، واستقامة الشرائح والقطاعات، ومناسيب الوصلات ونقاط الالتقاء، واللحامات والتجاريح.'
    ],
    photoSubheading: 'صور متابعة المظلات',
    photoCols: 2,
    photos: [
      { id: 'p-5', url: '/assets/aistudio/report_photos/photo_5.jpg', caption: 'لم تبدأ أعمال معالجة الصدأ أو تشطيب التجاريح حتى الآن' },
      { id: 'p-6', url: '/assets/aistudio/report_photos/photo_6.jpg', caption: 'عدم انتظام الشرائح العلوية في جميع المظلات دون بدء الإصلاح' },
      { id: 'p-7', url: '/assets/aistudio/report_photos/photo_7.jpg', caption: 'أحد أعمدة المظلات به ميل ويحتاج إلى إعادة ضبط رأسية' },
      { id: 'p-8', url: '/assets/aistudio/report_photos/photo_8.jpg', caption: 'لم يتم تشطيب وصلات اللحامات حتى الآن' }
    ]
  },
  {
    id: 'sec-3',
    pageNumber: 4,
    sectionNumber: '3',
    title: 'الأعمال الكهربائية .',
    bullets: [
      'تم تركيب أعمدة الإنارة، بينما اقتصر تركيب الكشافات على بعض الأعمدة ولم تستكمل الكشافات والسماعات بباقي المواقع.',
      'أفاد المقاول بإجراء الاختبارات على جميع الكابلات، ولم تقدم نتائج معتمدة تثبت ذلك ضمن المعلومات المتاحة.'
    ],
    photoSubheading: 'صور متابعة الكهرباء',
    photoCols: 2,
    photos: [
      { id: 'p-9', url: '/assets/aistudio/report_photos/photo_9.jpg', caption: 'استمرار أعمال الحفر وتغيير الكابلات المتضررة' },
      { id: 'p-10', url: '/assets/aistudio/report_photos/photo_10.jpg', caption: 'لم يتم الانتهاء من التوصيلات داخل بعض الأعمدة' },
      { id: 'p-11', url: '/assets/aistudio/report_photos/photo_11.jpg', caption: 'عمود لم يتم تركيب السماعات والكشافات عليه' },
      { id: 'p-12', url: '/assets/aistudio/report_photos/photo_12.jpg', caption: 'لم يتم الانتهاء من ضبط رأسية الأعمدة وتشطيب القواعد أسفلها' }
    ]
  },
  {
    id: 'sec-4',
    pageNumber: 5,
    sectionNumber: '4',
    title: 'أعمال اللاندسكيب .',
    bullets: [
      'أ- الزراعة: تمت زراعة النخيل بمنطقة Sculpture Garden بالكامل (27 نخلة ومتبقي 2 نخلة)، مع توريد النباتات وبدء الزراعة ببعض الأحواض دون استلام مساحي مسبق.',
      'لوحظ أن بعض الشتلات التي تتم زراعتها حجمها صغير جداً وغير متناسب مع باقي الشتلات ويجب على المقاول استبدالها.',
      'ب- الجيوجريد والزلط: يجري رفع طبقة الزلط في بعض المواقع لإصلاح الجيوجريد المتضرر، وتم توريد خامة سن مخالفة للزلط المعتمد وتم التنبيه بإزالتها.',
      'ج- الفواصل المعدنية: بدأ تركيب التريم، ولوحظ عدم انتظام المناسيب ويجب مراجعة وضبط الاستقامة والمناسيب النهائية (Level & Alignment).'
    ],
    photoSubheading: 'صور متابعة اللاندسكيب',
    photoCols: 2,
    photos: [
      { id: 'p-13', url: '/assets/aistudio/report_photos/photo_13.jpg', caption: 'رصد زراعة شتلات بحجم غير مطابق للمواصفات بأحد الأحواض' },
      { id: 'p-14', url: '/assets/aistudio/report_photos/photo_14.jpg', caption: 'عدم انتظام المحاذاة واستقامة صفوف النخيل وضرورة ضبط الرأسية' },
      { id: 'p-15', url: '/assets/aistudio/report_photos/photo_15.jpg', caption: 'منطقة مفروشة بخامة زلط غير مطابقة للعينة المعتمدة' },
      { id: 'p-16', url: '/assets/aistudio/report_photos/photo_16.jpg', caption: 'مقارنة بين الزلط المستدير المعتمد وخامة السن الموردة المخالفة' }
    ]
  },
  {
    id: 'sec-5',
    pageNumber: 6,
    sectionNumber: '5',
    title: 'الأعمال الميكانيكية وشبكات الري .',
    bullets: [
      'أفاد المقاول باستكمال وتشغيل الشبكة، دون عمل الاختبارات والاستلام الرسمي.',
      'يلزم إجراء اختبارات الضغط (Pressure Tests) والتحقق من سلامة المواسير والوصلات وعدم وجود تسريب أو تلفيات، مع تقديم تقارير الاختبارات وطلبات الاستلام.',
      'أفاد المقاول باستبدال بعض المحابس دون تقديم المستندات الفنية أو طلبات اعتماد المواد الخاصة بها، ويلزم استيفاؤها للمراجعة والاعتماد.'
    ],
    photoSubheading: 'صور متابعة شبكات الري',
    photoCols: 2,
    photos: [
      { id: 'p-17', url: '/assets/aistudio/report_photos/photo_17.jpg', caption: 'ماسورة ري ظاهرة على امتداد المسار وسط طبقة الزلط بالمخالفة للمنسوب' },
      { id: 'p-18', url: '/assets/aistudio/report_photos/photo_18.jpg', caption: 'استبدال بعض المحابس دون تقديم المستندات الفنية أو طلب اعتماد' }
    ]
  }
];

const DEFAULT_TYPOGRAPHY: ReportTypography = {
  fontFamily: "'Cairo', sans-serif",
  fontSizePx: 12,
  lineHeight: 1.65,
  isBold: false,
  isItalic: false,
  isUnderline: false,
  highlightColor: 'none',
  showBorders: true,
  listStyle: 'bullet',
  textColor: '#0f172a',
  textAlign: 'right',
};

export const OfficialProgressReportView: React.FC<OfficialProgressReportViewProps> = ({
  dailyPhotos,
  onBack,
  language = 'ar',
}) => {
  const isAr = language === 'ar';

  const savedInitial = (() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROGRESS_REPORT);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [reportTitle, setReportTitle] = useState<string>(savedInitial?.reportTitle || 'متابعة تنفيذ الأعمال');
  const [reportSubtitle, setReportSubtitle] = useState<string>(savedInitial?.reportSubtitle || 'منطقة الساحة الخارجية – أعمال معالجة أضرار حفل الافتتاح');
  const [reportDate, setReportDate] = useState<string>(savedInitial?.reportDate || '02-11-2026');
  const [coverPhotoUrl, setCoverPhotoUrl] = useState<string>(savedInitial?.coverPhotoUrl || '/assets/aistudio/report_photos/photo_1.jpg');
  const [overviewText, setOverviewText] = useState<string>(
    savedInitial?.overviewText ||
      'حتى تاريخ 02/11/2026، تستمر أعمال معالجة أضرار حفل الافتتاح بمنطقة الساحة الخارجية، وقد تحقق تقدم في تركيب الهياكل المعدنية للمظلات وأعمدة الإنارة وزراعة النخيل، إلى جانب أعمال الرخام واللاندسكيب. إلا أن عدداً من البنود لا يزال غير مكتمل، مع استمرار الملاحظات الفنية السابق إخطار المقاول بها، وانخفاض معدلات التنفيذ ببعض الأعمال وعدم اكتمال الاختبارات والتشطيبات والاستلامات المطلوبة.'
  );
  const [sections, setSections] = useState<ReportSection[]>(savedInitial?.sections || INITIAL_REPORT_SECTIONS);
  const [typography, setTypography] = useState<ReportTypography>(savedInitial?.typography || DEFAULT_TYPOGRAPHY);

  // Strictly isolate Photographic Report: ONLY ingest photos explicitly sent or targeted to 'photo_report', routed per discipline section
  useEffect(() => {
    const targetedForReport = dailyPhotos.filter(
      (dp) => dp.targetModule === 'photo_report' || dp.keywords?.includes('target:photo_report')
    );
    if (targetedForReport.length === 0) return;

    const IMPORTED_KEY = 'gem_report_imported_sync_ids_v1';
    let importedIds = new Set<string>();
    try {
      const raw = localStorage.getItem(IMPORTED_KEY);
      if (raw) importedIds = new Set(JSON.parse(raw));
    } catch {
      importedIds = new Set();
    }

    const fresh = targetedForReport.filter((dp) => !importedIds.has(dp.id));
    if (fresh.length === 0) return;

    fresh.forEach((dp) => importedIds.add(dp.id));
    try {
      localStorage.setItem(IMPORTED_KEY, JSON.stringify(Array.from(importedIds).slice(-600)));
    } catch {
      // ignore storage quota
    }

    const inferTargetSectionId = (dp: DailyPhoto): { secId: string; title: string; subheading: string } => {
      const txt = `${dp.caption || ''} ${dp.workCategory || ''} ${dp.material || ''}`.toLowerCase();
      const d = dp.disciplineId || (
        /كهرب|كشاف|كابل|إنارة|سماعة|elec|light/.test(txt) ? 'elec' :
        /مظل|معدن|لحام|صدأ|ستيل|خرسان|struct|steel/.test(txt) ? 'struct' :
        /لاندسكيب|زراع|نخيل|زلط|نجيل|حوض|land|palm|recreation|sculpture/.test(txt) ? 'land' :
        /ميكانيك|ري|محبس|ماسورة|صرف|mech|mep|irrig|pipe/.test(txt) ? 'mep' :
        'arch'
      );
      if (d === 'arch') return { secId: 'sec-1', title: 'أعمال رخام الأرضيات والتشطيبات المعمارية .', subheading: 'صور متابعة الأعمال المعمارية والرخام' };
      if (d === 'struct') return { secId: 'sec-2', title: 'أعمال المظلات المعدنية والإنشائية .', subheading: 'صور متابعة الأعمال الإنشائية والمظلات' };
      if (d === 'elec') return { secId: 'sec-3', title: 'الأعمال الكهربائية والإنارة .', subheading: 'صور متابعة الأعمال الكهربائية' };
      if (d === 'land') return { secId: 'sec-4', title: 'أعمال اللاندسكيب والزراعات .', subheading: 'صور متابعة اللاندسكيب' };
      if (d === 'mep' || d === 'mech') return { secId: 'sec-5', title: 'الأعمال الميكانيكية وشبكات الري .', subheading: 'صور متابعة الأعمال الميكانيكية' };
      return { secId: `sec-trade-${d}`, title: `أعمال البند (${d}) .`, subheading: 'صور متابعة التنفيذ الميداني' };
    };

    setSections((prev) => {
      let nextSections = [...prev];
      fresh.forEach((dp) => {
        const target = inferTargetSectionId(dp);
        const photoItem: ReportPhotoItem = {
          id: `rp-${dp.id}`,
          url: dp.url,
          caption: dp.caption || dp.zone || 'متابعة تنفيذ الأعمال',
        };
        const bulletLine = dp.caption ? `[${dp.zone || 'الموقع'} — ${dp.date}]: ${dp.caption}` : '';
        const existingIdx = nextSections.findIndex((s) => s.id === target.secId);
        if (existingIdx >= 0) {
          const sec = nextSections[existingIdx];
          const hasUrl = sec.photos.some((p) => p.url === photoItem.url);
          const hasBullet = bulletLine && sec.bullets.includes(bulletLine);
          nextSections[existingIdx] = {
            ...sec,
            bullets: bulletLine && !hasBullet ? [...sec.bullets, bulletLine] : sec.bullets,
            photos: !hasUrl ? [...sec.photos, photoItem] : sec.photos,
          };
        } else {
          const nextNum = nextSections.length + 1;
          nextSections.push({
            id: target.secId,
            pageNumber: nextNum + 1,
            sectionNumber: String(nextNum),
            title: target.title,
            bullets: bulletLine ? [bulletLine] : ['تمت إضافة صور متابعة التنفيذ الميداني لهذا البند.'],
            photoSubheading: target.subheading,
            photoCols: 2,
            photos: [photoItem],
            attachments: [],
          });
        }
      });
      return nextSections;
    });
  }, [dailyPhotos]);

  // Persist report edits automatically
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.PROGRESS_REPORT,
        JSON.stringify({ reportTitle, reportSubtitle, reportDate, coverPhotoUrl, overviewText, sections, typography })
      );
    } catch (e) {
      console.error('Failed to auto-save progress report', e);
    }
  }, [reportTitle, reportSubtitle, reportDate, coverPhotoUrl, overviewText, sections, typography]);

  // Modals & Pickers
  const [pickerTarget, setPickerTarget] = useState<{ sectionId: string; photoId?: string; isAddNew?: boolean } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    sectionId: string;
    sectionIdx: number;
    photoIdx: number;
    photo: ReportPhotoItem;
  } | null>(null);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [paperSize, setPaperSize] = useState<'a4' | 'a3'>('a4');
  const [includeCover, setIncludeCover] = useState(true);
  const [includeOverview, setIncludeOverview] = useState(true);
  const [includeRunningHeader, setIncludeRunningHeader] = useState(true);
  const [excludedSectionIds, setExcludedSectionIds] = useState<string[]>([]);

  // AI Assistance State
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [aiAlternativesModal, setAiAlternativesModal] = useState<{
    title: string;
    options: string[];
    onApply: (chosen: string) => void;
  } | null>(null);
  const [aiReportReviewText, setAiReportReviewText] = useState<string | null>(null);
  const [showToolsDropdown, setShowToolsDropdown] = useState(false);
  const [showFormatSubpanel, setShowFormatSubpanel] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [inboxTargetSectionMap, setInboxTargetSectionMap] = useState<Record<string, string>>({});
  const [busyInboxPhotoId, setBusyInboxPhotoId] = useState<string | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  useClickOutside(toolsMenuRef, showToolsDropdown, () => setShowToolsDropdown(false), 'progress-tools');

  const mobileInboxPhotos = useMemo(() => {
    return dailyPhotos.filter(
      (dp) => dp.targetModule === 'photo_report' || dp.keywords?.includes('target:photo_report')
    );
  }, [dailyPhotos]);

  const inferSectionIdForPhoto = (dp: DailyPhoto): string => {
    const explicit = inboxTargetSectionMap[dp.id];
    if (explicit && sections.some((s) => s.id === explicit)) return explicit;
    const txt = `${dp.caption || ''} ${dp.workCategory || ''} ${dp.material || ''}`.toLowerCase();
    const d =
      dp.disciplineId ||
      (/كهرب|كشاف|كابل|إنارة|سماعة|elec|light/.test(txt)
        ? 'elec'
        : /مظل|معدن|لحام|صدأ|ستيل|خرسان|struct|steel/.test(txt)
        ? 'struct'
        : /لاندسكيب|زراع|نخيل|زلط|نجيل|حوض|land|palm|recreation|sculpture/.test(txt)
        ? 'land'
        : /ميكانيك|ري|محبس|ماسورة|صرف|mech|mep|irrig|pipe/.test(txt)
        ? 'mep'
        : 'arch');
    const mapId =
      d === 'arch'
        ? 'sec-1'
        : d === 'struct'
        ? 'sec-2'
        : d === 'elec'
        ? 'sec-3'
        : d === 'land'
        ? 'sec-4'
        : d === 'mep' || d === 'mech'
        ? 'sec-5'
        : `sec-trade-${d}`;
    return sections.some((s) => s.id === mapId) ? mapId : sections[0]?.id || 'sec-1';
  };

  const handleInsertInboxPhoto = async (dp: DailyPhoto, useAiPolish: boolean) => {
    const targetId = inferSectionIdForPhoto(dp);
    const targetSection = sections.find((s) => s.id === targetId) || sections[0];
    if (!targetSection) return;

    let finalCaption = dp.caption || dp.zone || 'متابعة تنفيذ الأعمال الميدانية';
    if (useAiPolish) {
      setBusyInboxPhotoId(dp.id);
      try {
        const res = await callAiEndpoint('polish', finalCaption, {
          sectionTitle: targetSection.title,
          zone: dp.zone,
          language: 'ar',
        });
        if (res?.result) {
          finalCaption = String(res.result)
            .split(/\r?\n/)
            .map((l) => l.replace(/^[•\-*\d.)\s]+/, '').trim())
            .filter(Boolean)
            .join(' — ');
        }
      } finally {
        setBusyInboxPhotoId(null);
      }
    }

    const bulletLine = `[${dp.zone || 'الموقع'} — ${dp.date}]: ${finalCaption}`;
    setSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== targetSection.id) return sec;
        const alreadyPhoto = sec.photos.some((p) => p.url === dp.url);
        const alreadyBullet = sec.bullets.includes(bulletLine);
        return {
          ...sec,
          bullets: alreadyBullet ? sec.bullets : [...sec.bullets, bulletLine],
          photos: alreadyPhoto
            ? sec.photos
            : [...sec.photos, { id: `rp-inbox-${dp.id}-${Date.now()}`, url: dp.url, caption: finalCaption }],
        };
      })
    );
    setReportNotice(
      isAr
        ? `تم ${useAiPolish ? 'تنقيح الصياغة بالذكاء الاصطناعي و' : ''}إدراج الصورة في قسم "${targetSection.title}"`
        : `${useAiPolish ? 'AI-polished & ' : ''}inserted photo into "${targetSection.title}"`
    );
    setTimeout(() => setReportNotice(null), 4000);
  };

  // Interactive Photo Resize State (Corner drag handle without dark overlay)
  const startPhotoResize = (
    e: React.MouseEvent,
    sectionIdx: number,
    photo: ReportPhotoItem,
    containerEl: HTMLElement | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startH = photo.heightPx || 180;
    const startW = photo.widthPct || 100;
    const boxWidth = containerEl?.getBoundingClientRect().width || 320;

    const onMove = (mv: MouseEvent) => {
      const dy = mv.clientY - startY;
      const dx = Math.abs(mv.clientX - startX) * (mv.clientX < startX ? 1 : -1);
      const nextH = Math.max(95, Math.min(520, Math.round(startH + dy)));
      const nextW = Math.max(25, Math.min(100, Math.round(startW + (dx / boxWidth) * 100)));
      updatePhotoProps(sectionIdx, photo.id, { heightPx: nextH, widthPct: nextW });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleSectionExclusion = (id: string) => {
    setExcludedSectionIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const updatePhotoProps = (sectionIdx: number, photoId: string, patch: Partial<ReportPhotoItem>) => {
    setSections(prev =>
      prev.map((sec, idx) =>
        idx === sectionIdx
          ? { ...sec, photos: sec.photos.map(p => (p.id === photoId ? { ...p, ...patch } : p)) }
          : sec
      )
    );
  };

  const handleDuplicatePhoto = (sectionIdx: number, photo: ReportPhotoItem) => {
    setSections(prev =>
      prev.map((sec, idx) =>
        idx === sectionIdx
          ? { ...sec, photos: [...sec.photos, { ...photo, id: `p-${Date.now()}` }] }
          : sec
      )
    );
  };

  const handleMovePhoto = (sectionIdx: number, photoIdx: number, delta: -1 | 1) => {
    setSections(prev =>
      prev.map((sec, idx) => {
        if (idx !== sectionIdx) return sec;
        const target = photoIdx + delta;
        if (target < 0 || target >= sec.photos.length) return sec;
        const arr = [...sec.photos];
        const [item] = arr.splice(photoIdx, 1);
        arr.splice(target, 0, item);
        return { ...sec, photos: arr };
      })
    );
  };

  // Add New Blank Page / Section
  const handleAddSectionPage = () => {
    const nextNum = sections.length + 1;
    const newSec: ReportSection = {
      id: `sec-${Date.now()}`,
      pageNumber: nextNum + 1,
      sectionNumber: String(nextNum),
      title: `بند أعمال جديد رقم (${nextNum}) .`,
      bullets: ['تمت معاينة الأعمال بالموقع ورصد الموقف التنفيذي الحالي للبند.'],
      photoSubheading: 'صور متابعة البند',
      photoCols: 2,
      photos: [
        { id: `p-${Date.now()}-1`, url: '/assets/aistudio/report_photos/photo_1.jpg', caption: 'صورة توثيقية للأعمال' },
      ],
      attachments: [],
    };
    setSections(prev => [...prev, newSec]);
  };

  const handleMoveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    setSections(prev => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleDeleteSection = (secId: string) => {
    if (sections.length <= 1) {
      setReportNotice(isAr ? 'يجب أن يحتوي التقرير على صفحة واحدة على الأقل' : 'Report must keep at least one section');
      return;
    }
    setReportNotice(null);
    setSections(prev => prev.filter(s => s.id !== secId));
  };

  // Photo actions inside a section
  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>, sectionId: string, photoId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 1600, 1600, 0.85);
      setSections(prev =>
        prev.map(sec => {
          if (sec.id !== sectionId) return sec;
          if (photoId) {
            return { ...sec, photos: sec.photos.map(p => (p.id === photoId ? { ...p, url: compressed } : p)) };
          }
          return {
            ...sec,
            photos: [...sec.photos, { id: `p-${Date.now()}`, url: compressed, caption: file.name.replace(/\.[^/.]+$/, '') }],
          };
        })
      );
    } catch (err) {
      console.error(err);
    }
    e.target.value = '';
  };

  const handleSelectFromGallery = (galleryPhoto: DailyPhoto) => {
    if (!pickerTarget) return;
    const { sectionId, photoId, isAddNew } = pickerTarget;
    setSections(prev =>
      prev.map(sec => {
        if (sec.id !== sectionId) return sec;
        if (isAddNew || !photoId) {
          return {
            ...sec,
            photos: [
              ...sec.photos,
              {
                id: `p-${Date.now()}`,
                url: galleryPhoto.url,
                caption: galleryPhoto.caption || galleryPhoto.zone || 'توثيق ميداني',
              },
            ],
          };
        }
        return {
          ...sec,
          photos: sec.photos.map(p =>
            p.id === photoId
              ? { ...p, url: galleryPhoto.url, caption: galleryPhoto.caption || p.caption }
              : p
          ),
        };
      })
    );
    setPickerTarget(null);
  };

  const handleDeletePhotoFromSection = (sectionId: string, photoId: string) => {
    setSections(prev =>
      prev.map(sec => (sec.id === sectionId ? { ...sec, photos: sec.photos.filter(p => p.id !== photoId) } : sec))
    );
  };

  // Import External Document / File onto a Section Page
  const handleAttachFileToSection = (e: React.ChangeEvent<HTMLInputElement>, sectionId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    const sizeLabel = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;

    const isTextLike =
      file.type.startsWith('text/') || /\.(txt|csv|md|json)$/i.test(file.name);

    const reader = new FileReader();
    reader.onload = ev => {
      const content = ev.target?.result as string;
      const att: ReportAttachment = {
        id: `att-${Date.now()}`,
        name: file.name,
        sizeLabel,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: !isTextLike ? content : undefined,
        textPreview: isTextLike ? content.slice(0, 1200) : undefined,
      };
      setSections(prev =>
        prev.map(sec =>
          sec.id === sectionId ? { ...sec, attachments: [...(sec.attachments || []), att] } : sec
        )
      );
    };
    if (isTextLike) reader.readAsText(file);
    else reader.readAsDataURL(file);
    e.target.value = '';
  };

  // AI Assistant Handlers
  const callAiEndpoint = async (action: string, text: string, context: Record<string, unknown> = {}) => {
    setIsAiBusy(true);
    try {
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, text, context }),
      });
      return await res.json();
    } catch (err) {
      console.error(err);
      return null;
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleRequestAlternatives = async (
    labelTitle: string,
    currentText: string,
    onApply: (chosen: string) => void
  ) => {
    const data = await callAiEndpoint('alternatives', currentText, { language: 'ar', documentType: 'progress_report' });
    const opts: string[] = Array.isArray(data?.alternatives) && data.alternatives.length > 0
      ? data.alternatives
      : data?.result
      ? [data.result]
      : [currentText];
    setAiAlternativesModal({ title: labelTitle, options: opts, onApply });
  };

  const handleAiPolishSection = async (secIdx: number) => {
    const sec = sections[secIdx];
    const joined = sec.bullets.join('\n');
    const data = await callAiEndpoint('polish', joined, { sectionTitle: sec.title, language: 'ar' });
    if (data?.result) {
      const lines = String(data.result)
        .split(/\r?\n/)
        .map(l => l.replace(/^[•\-*\d.)\s]+/, '').trim())
        .filter(Boolean);
      if (lines.length > 0) {
        setSections(prev => prev.map((s, idx) => (idx === secIdx ? { ...s, bullets: lines } : s)));
      }
    }
  };

  const handleAiFullReportReview = async () => {
    const digest = [
      `العنوان: ${reportTitle} - ${reportSubtitle}`,
      `الملخص العام: ${overviewText}`,
      ...sections.map(s => `بند ${s.title}:\n- ${s.bullets.join('\n- ')}`),
    ].join('\n\n');
    const data = await callAiEndpoint('report_review', digest, { project: 'GEM', date: reportDate });
    setAiReportReviewText(data?.result || 'التقرير منظم ويغطي البنود الميدانية الأساسية مع توصية بتحديد التواريخ المستهدفة للإغلاق.');
  };

  const handleAiGenerateOverview = async () => {
    const digest = [
      `تاريخ التقرير: ${reportDate}`,
      `المشروع: ${reportTitle} - ${reportSubtitle}`,
      ...sections.map(s => `قسم ${s.title} (${s.photos.length} صور):\n- ${s.bullets.join('\n- ')}`),
    ].join('\n\n');
    const data = await callAiEndpoint('progress_summary', digest, {
      reportDate,
      totalPhotos: sections.reduce((sum, s) => sum + s.photos.length, 0),
      sectionCount: sections.length,
    });
    if (data?.result) {
      setOverviewText(String(data.result).trim());
      setReportNotice(isAr ? 'تم توليد وتحديث ملخص الموقف التنفيذي بنجاح' : 'Executive progress summary generated');
      setTimeout(() => setReportNotice(null), 4000);
    }
  };

  const handleAiIngestAndPolishAll = async () => {
    setIsAiBusy(true);
    try {
      // 1. Pull pending mobile photo_report captures into matching discipline sections
      let workingSections = [...sections];
      let ingestedCount = 0;
      for (const dp of mobileInboxPhotos) {
        const targetId = inferSectionIdForPhoto(dp);
        const idx = workingSections.findIndex((s) => s.id === targetId);
        const secIdx = idx >= 0 ? idx : 0;
        const sec = workingSections[secIdx];
        if (!sec) continue;
        const alreadyPhoto = sec.photos.some((p) => p.url === dp.url);
        if (!alreadyPhoto) {
          const cap = dp.caption || dp.zone || 'متابعة تنفيذ الأعمال الميدانية';
          const bulletLine = `[${dp.zone || 'الموقع'} — ${dp.date}]: ${cap}`;
          workingSections[secIdx] = {
            ...sec,
            bullets: sec.bullets.includes(bulletLine) ? sec.bullets : [...sec.bullets, bulletLine],
            photos: [...sec.photos, { id: `rp-mob-${dp.id}-${Date.now()}`, url: dp.url, caption: cap }],
          };
          ingestedCount++;
        }
      }

      // 2. Polish all sections, bullets & photo captions via AI
      const payload = workingSections.map((s) => ({
        id: s.id,
        title: s.title,
        bullets: s.bullets,
        photoCaptions: s.photos.map((p) => p.caption),
      }));
      const [polishRes, summaryRes] = await Promise.all([
        authorizedFetch('/api/gemini/assist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'full_report_polish',
            text: JSON.stringify(payload),
            context: { reportDate, reportTitle },
          }),
        }).then((r) => r.json()).catch(() => null),
        authorizedFetch('/api/gemini/assist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'progress_summary',
            text: workingSections.map((s) => `${s.title}:\n- ${s.bullets.join('\n- ')}`).join('\n\n'),
            context: { reportDate, sectionCount: workingSections.length },
          }),
        }).then((r) => r.json()).catch(() => null),
      ]);

      if (polishRes?.result) {
        try {
          const cleaned = String(polishRes.result).replace(/```json|```/gi, '').trim();
          const parsed = JSON.parse(cleaned);
          if (Array.isArray(parsed)) {
            workingSections = workingSections.map((sec) => {
              const found = parsed.find((x: any) => x.id === sec.id);
              if (!found) return sec;
              return {
                ...sec,
                title: typeof found.title === 'string' && found.title.trim() ? found.title.trim() : sec.title,
                bullets: Array.isArray(found.bullets) && found.bullets.length > 0 ? found.bullets.map(String) : sec.bullets,
                photos: Array.isArray(found.photoCaptions)
                  ? sec.photos.map((p, i) => ({
                      ...p,
                      caption: found.photoCaptions[i] ? String(found.photoCaptions[i]) : p.caption,
                    }))
                  : sec.photos,
              };
            });
          }
        } catch {
          // Keep ingested workingSections if AI returned plain prose
        }
      }
      setSections(workingSections);
      if (summaryRes?.result) {
        setOverviewText(String(summaryRes.result).trim());
      }
      setReportNotice(
        isAr
          ? `تم ${ingestedCount > 0 ? `استيراد (${ingestedCount}) صور ميدانية و` : ''}ترتيب وصياغة ومراجعة كل التقرير ليصبح جاهزاً للاعتماد والطباعة`
          : `Report ${ingestedCount > 0 ? `ingested ${ingestedCount} field captures, ` : ''}organized & AI-polished for review`
      );
      setTimeout(() => setReportNotice(null), 6000);
    } finally {
      setIsAiBusy(false);
    }
  };

  // Export Entire Photographic Report to Real Modern Word (.docx) with full typography formatting
  const handleExportWord = async () => {
    const visible = sections.filter(s => !excludedSectionIds.includes(s.id));
    await exportProgressReportToDocx({
      reportTitle,
      reportSubtitle,
      reportDate,
      coverPhotoUrl,
      overviewText,
      sections: visible,
      includeCover,
      includeOverview,
      includeRunningHeader,
      formatting: {
        fontFamily: typography.fontFamily.replace(/['"]/g, '').split(',')[0].trim(),
        fontSizePt: Math.max(9, Math.round(typography.fontSizePx * 0.85)),
        isBold: typography.isBold,
        isItalic: typography.isItalic,
        isUnderline: typography.isUnderline,
        textColorHex: typography.textColor,
        highlightColorName: typography.highlightColor || 'none',
        alignment: typography.textAlign,
        lineHeightMultiple: typography.lineHeight || 1.65,
        showBorders: typography.showBorders ?? true,
        listStyle: typography.listStyle || 'bullet',
      },
    });
  };

  const executeNativePrint = async () => {
    setIsPrintPreviewOpen(false);
    const el = document.getElementById('progress-report-sheets-bundle');
    if (el) {
      await printIsolatedElement(el, { orientation: 'portrait', paperSize, title: reportTitle });
      return;
    }
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const visibleSections = sections.filter(s => !excludedSectionIds.includes(s.id));

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-900 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
      <style>{`@media print { @page { size: ${paperSize.toUpperCase()} portrait; margin: 8mm; } }`}</style>

      <WorkspaceSubBar
        title={isAr ? 'استوديو تقرير متابعة تنفيذ الأعمال المصور' : 'Photographic Progress Report Studio'}
        meta={isAr ? `${visibleSections.length + (includeCover ? 1 : 0)} صفحة جاهزة` : `${visibleSections.length + (includeCover ? 1 : 0)} pages`}
        onBack={onBack}
        language={language}
        endControls={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isAiBusy}
              onClick={handleAiIngestAndPolishAll}
              className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
              title={isAr ? 'استيراد صور الموبايل وتصنيف وترتيب وصياغة كل التقرير تلقائياً' : 'Ingest mobile captures & AI polish entire report'}
            >
              <Sparkles className={`w-3.5 h-3.5 ${isAiBusy ? 'animate-spin' : ''}`} />
              <span>{isAiBusy ? (isAr ? 'جاري الترتيب والصياغة...' : 'Organizing...') : (isAr ? 'ترتيب وصياغة التقرير (AI)' : 'AI Organize & Polish')}</span>
            </button>

            {/* Consolidated Tools, AI, Formatting & Export Menu */}
            <div className="relative" ref={toolsMenuRef}>
              <button
                type="button"
                onClick={() => setShowToolsDropdown(p => { if (!p) broadcastCloseOtherDropdowns('progress-tools'); return !p; })}
                className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{isAr ? 'أدوات وتصدير' : 'Tools & Export'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {showToolsDropdown && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-80 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-1.5 z-50 space-y-1 text-xs text-slate-800 dark:text-slate-100 max-h-[80vh] overflow-y-auto"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => { setShowToolsDropdown(false); setIsPrintPreviewOpen(true); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                  >
                    <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'معاينة وطباعة التقرير الكامل (A4)' : 'Full Preview & Print (A4)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowToolsDropdown(false); handleExportWord(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'تصدير Word منسق (.docx)' : 'Export Word (.docx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowToolsDropdown(false);
                      exportProgressReportXlsx({ reportTitle, reportSubtitle, reportDate, sections: visibleSections, language });
                    }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    <Columns className="w-4 h-4" />
                    <span>{isAr ? 'تصدير ملخص Excel (.xlsx)' : 'Export Excel (.xlsx)'}</span>
                  </button>

                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />

                  <button
                    type="button"
                    disabled={isAiBusy}
                    onClick={() => { setShowToolsDropdown(false); handleAiGenerateOverview(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    <Wand2 className={`w-4 h-4 ${isAiBusy ? 'animate-spin' : ''}`} />
                    <span>{isAr ? 'ملخص تنفيذي AI تلقائي' : 'AI Auto Summary'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAiBusy}
                    onClick={() => { setShowToolsDropdown(false); handleAiFullReportReview(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400"
                  >
                    <Sparkles className={`w-4 h-4 ${isAiBusy ? 'animate-spin' : ''}`} />
                    <span>{isAiBusy ? (isAr ? 'جاري التحليل...' : 'Analyzing...') : (isAr ? 'مراجعة التقرير بالذكاء الاصطناعي' : 'AI Full Review')}</span>
                  </button>

                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />

                  <button
                    type="button"
                    onClick={() => setShowFormatSubpanel(v => !v)}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between font-medium"
                  >
                    <span className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-slate-500" />
                      <span>{isAr ? 'تنسيق الخطوط ومخرجات Word' : 'Word & Typography Format'}</span>
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFormatSubpanel ? 'rotate-180' : ''}`} />
                  </button>

                  {showFormatSubpanel && (
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'نوع الخط' : 'Font'}</span>
                          <select
                            value={typography.fontFamily}
                            onChange={e => setTypography(prev => ({ ...prev, fontFamily: e.target.value }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100"
                          >
                            <option value="'Cairo', sans-serif">Cairo</option>
                            <option value="'Tajawal', sans-serif">Tajawal</option>
                            <option value="Calibri, Arial, sans-serif">Calibri</option>
                            <option value="'Times New Roman', serif">Times New Roman</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'حجم الخط' : 'Size'}</span>
                          <select
                            value={typography.fontSizePx}
                            onChange={e => setTypography(prev => ({ ...prev, fontSizePx: Number(e.target.value) }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-code text-slate-900 dark:text-slate-100"
                          >
                            <option value={11}>11px</option>
                            <option value={12}>12px (قياسي)</option>
                            <option value={13}>13px</option>
                            <option value={14}>14px</option>
                            <option value={16}>16px</option>
                          </select>
                        </label>
                      </div>

                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setTypography(prev => ({ ...prev, isBold: !prev.isBold }))}
                            className={`p-1.5 rounded border ${typography.isBold ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
                          >
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTypography(prev => ({ ...prev, isItalic: !prev.isItalic }))}
                            className={`p-1.5 rounded border ${typography.isItalic ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
                          >
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTypography(prev => ({ ...prev, isUnderline: !prev.isUnderline }))}
                            className={`p-1.5 rounded border ${typography.isUnderline ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
                          >
                            <Underline className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          {['#0f172a', '#1e3a8a', '#7f1d1d', '#064e3b'].map(col => (
                            <button
                              key={col}
                              type="button"
                              onClick={() => setTypography(prev => ({ ...prev, textColor: col }))}
                              className={`w-4 h-4 rounded-full border ${typography.textColor === col ? 'ring-2 ring-blue-500 border-white' : 'border-slate-300 dark:border-slate-700'}`}
                              style={{ backgroundColor: col }}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'تظليل' : 'Highlight'}</span>
                          <select
                            value={typography.highlightColor || 'none'}
                            onChange={e => setTypography(prev => ({ ...prev, highlightColor: e.target.value as ReportTypography['highlightColor'] }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="none">{isAr ? 'بدون' : 'None'}</option>
                            <option value="yellow">{isAr ? 'أصفر' : 'Yellow'}</option>
                            <option value="cyan">{isAr ? 'سماوي' : 'Cyan'}</option>
                            <option value="green">{isAr ? 'أخضر' : 'Green'}</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'تباعد' : 'Spacing'}</span>
                          <select
                            value={typography.lineHeight || 1.65}
                            onChange={e => setTypography(prev => ({ ...prev, lineHeight: Number(e.target.value) }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-code text-slate-900 dark:text-slate-100"
                          >
                            <option value={1.35}>1.35x</option>
                            <option value={1.65}>1.65x</option>
                            <option value={1.95}>1.95x</option>
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'المحاذاة' : 'Align'}</span>
                          <select
                            value={typography.textAlign}
                            onChange={e => setTypography(prev => ({ ...prev, textAlign: e.target.value as ReportTypography['textAlign'] }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="right">{isAr ? 'لليمين' : 'Right'}</option>
                            <option value="justify">{isAr ? 'ضبط كامل' : 'Justify'}</option>
                            <option value="center">{isAr ? 'توسيط' : 'Center'}</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'القوائم' : 'List'}</span>
                          <select
                            value={typography.listStyle || 'bullet'}
                            onChange={e => setTypography(prev => ({ ...prev, listStyle: e.target.value as 'bullet' | 'numbered' }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="bullet">{isAr ? 'نقاط' : 'Bullets'}</option>
                            <option value="numbered">{isAr ? 'أرقام' : 'Numbered'}</option>
                          </select>
                        </label>
                      </div>

                      <label className="flex items-center gap-2 pt-1 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={typography.showBorders ?? true}
                          onChange={e => setTypography(prev => ({ ...prev, showBorders: e.target.checked }))}
                          className="accent-blue-600"
                        />
                        <span>{isAr ? 'إطارات جداول الصور في Word' : 'Photo Borders in Word'}</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={handleAddSectionPage}
              className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة بند / صفحة' : 'Add Page'}</span>
            </button>
          </div>
        }
      />

      {reportNotice && (
        <div className="bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 px-4 py-2 text-xs font-medium flex items-center justify-between no-print">
          <span>{reportNotice}</span>
          <button type="button" onClick={() => setReportNotice(null)} className="text-blue-700 dark:text-blue-300 hover:opacity-75 p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Edge-to-Edge Enterprise Studio Split Layout */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden print:block print:overflow-visible">
        {/* Left Studio Rail: Outline + Mobile photo_report Inbox */}
        <aside className="w-full lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] overflow-y-auto p-3.5 space-y-4 no-print">
          {/* Document Section Outline */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2 font-semibold text-xs text-slate-900 dark:text-white">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{isAr ? 'فهرس أقسام التقرير' : 'Report Outline'}</span>
              </div>
              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-code font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                {visibleSections.length + (includeCover ? 1 : 0)} {isAr ? 'صفحة' : 'pg'}
              </span>
            </div>

            <div className="space-y-1 max-h-56 overflow-y-auto">
              {includeCover && (
                <button
                  type="button"
                  onClick={() => document.getElementById('report-sheet-cover')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="w-full text-start px-2.5 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-[11px] font-semibold text-blue-900 dark:text-blue-200 flex items-center justify-between"
                >
                  <span className="truncate">1. {isAr ? 'صفحة الغلاف الرئيسية' : 'Cover Sheet'}</span>
                  <span className="font-code text-[10px] text-blue-600 dark:text-blue-400">A4</span>
                </button>
              )}
              {sections.map((sec, idx) => {
                const isExcluded = excludedSectionIds.includes(sec.id);
                return (
                  <div
                    key={sec.id}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-[11px] transition-colors ${
                      isExcluded
                        ? 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-55'
                        : 'bg-slate-50/70 dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!isExcluded}
                      onChange={() => toggleSectionExclusion(sec.id)}
                      className="accent-blue-600 shrink-0"
                      title={isAr ? 'تضمين في الطباعة والتصدير' : 'Include in output'}
                    />
                    <button
                      type="button"
                      onClick={() => document.getElementById(`report-sheet-${sec.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="flex-1 text-start font-medium text-slate-800 dark:text-slate-100 truncate hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {idx + 1}. {sec.title}
                    </button>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-code tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      <ImageIcon className="w-3 h-3" />
                      <span>{sec.photos.length}</span>
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Quick Page Switches */}
            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-600 dark:text-slate-300">{isAr ? 'مقاس الورق:' : 'Paper Size:'}</span>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as 'a4' | 'a3')}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-0.5 font-code font-medium text-[11px] text-slate-900 dark:text-slate-100"
                >
                  <option value="a4">A4 Portrait</option>
                  <option value="a3">A3 Portrait</option>
                </select>
              </div>
              <label className="flex items-center justify-between cursor-pointer text-slate-700 dark:text-slate-300">
                <span>{isAr ? 'تضمين صفحة الغلاف' : 'Include Cover Page'}</span>
                <input type="checkbox" checked={includeCover} onChange={(e) => setIncludeCover(e.target.checked)} className="accent-blue-600" />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-slate-700 dark:text-slate-300">
                <span>{isAr ? 'ملخص الموقف التنفيذي' : 'Include Overview'}</span>
                <input type="checkbox" checked={includeOverview} onChange={(e) => setIncludeOverview(e.target.checked)} className="accent-blue-600" />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-slate-700 dark:text-slate-300">
                <span>{isAr ? 'الشعارات العلوية للورق' : 'Running Logos Header'}</span>
                <input type="checkbox" checked={includeRunningHeader} onChange={(e) => setIncludeRunningHeader(e.target.checked)} className="accent-blue-600" />
              </label>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-xs text-slate-900 dark:text-white">
                <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{isAr ? 'صندوق صور الموبايل للتقرير' : 'Mobile Report Inbox'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-code font-semibold tabular-nums">
                  {mobileInboxPhotos.length}
                </span>
                {mobileInboxPhotos.length > 0 && (
                  <button
                    type="button"
                    disabled={isAiBusy}
                    onClick={handleAiIngestAndPolishAll}
                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{isAr ? 'استيراد وترتيب الكل AI' : 'Import All'}</span>
                  </button>
                )}
              </div>
            </div>

            {mobileInboxPhotos.length === 0 ? (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3 text-center">
                {isAr
                  ? 'أي صورة تُلتقط من الموبايل بخيار "التقرير المصور" تظهر هنا جاهزة للتنقيح بالذكاء الاصطناعي والإدراج فوراً.'
                  : 'Mobile captures targeted to Photo Report appear here ready for 1-click AI polish & insert.'}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pe-0.5">
                {mobileInboxPhotos.slice(0, 15).map((dp) => {
                  const chosenSec = inferSectionIdForPhoto(dp);
                  const isItemBusy = busyInboxPhotoId === dp.id;
                  return (
                    <div
                      key={dp.id}
                      className="border border-slate-200 dark:border-slate-800 rounded-md p-2 bg-slate-50 dark:bg-slate-900 space-y-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        {dp.url?.trim() ? (
                          <img
                            src={dp.url}
                            alt={dp.caption || dp.zone}
                            className="w-14 h-12 rounded object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-12 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {dp.zone || 'Piazza'} · <span className="font-code text-[10px] text-slate-500">{dp.date}</span>
                          </div>
                          <div className="text-[10px] text-slate-600 dark:text-slate-300 line-clamp-2">
                            {dp.caption || (isAr ? 'لقطة ميدانية من الموقع' : 'Field capture')}
                          </div>
                        </div>
                      </div>

                      <select
                        value={chosenSec}
                        onChange={(e) => setInboxTargetSectionMap((prev) => ({ ...prev, [dp.id]: e.target.value }))}
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-[10px] font-medium text-slate-900 dark:text-slate-100"
                      >
                        {sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.sectionNumber}. {s.title}
                          </option>
                        ))}
                      </select>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isItemBusy || isAiBusy}
                          onClick={() => handleInsertInboxPhoto(dp, true)}
                          className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-[10px] flex items-center justify-center gap-1"
                        >
                          <Sparkles className={`w-3 h-3 ${isItemBusy ? 'animate-spin' : ''}`} />
                          <span>{isAr ? 'تنقيح AI وإدراج' : 'AI & Insert'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInsertInboxPhoto(dp, false)}
                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[10px] flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{isAr ? 'إدراج مباشر' : 'Insert'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Right Main Drafting Studio: Crisp White A4 Sheets on Neutral Studio Backdrop */}
        <div
          id="progress-report-sheets-bundle"
          className="flex-1 overflow-y-auto flex flex-col items-center gap-8 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 print:bg-white print:p-0 print:gap-0 print:overflow-visible"
        >
        {/* PAGE 1: COVER PAGE */}
        {includeCover && (
          <div
            id="report-sheet-cover"
            className="bg-white text-slate-900 w-full max-w-[850px] min-h-[1150px] shadow-md print:shadow-none p-10 sm:p-14 font-sans relative flex flex-col justify-between border border-slate-300 rounded-sm print:border-none print:m-0 print:break-after-page"
            style={{ fontFamily: typography.fontFamily }}
          >
            {/* Subtle Sheet Print Control */}
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-dashed border-slate-200 no-print text-[11px]" data-export-ignore="true">
              <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 font-semibold text-blue-800">
                {isAr ? 'صفحة الغلاف #1' : 'Cover Sheet #1'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('report-sheet-cover');
                  if (el) printIsolatedElement(el, { title: 'GEM_Report_Cover' });
                }}
                className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium flex items-center gap-1"
              >
                <Printer className="w-3 h-3 text-blue-600" />
                <span>{isAr ? 'طباعة الغلاف' : 'Print Cover'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between pb-6" dir="ltr">
              <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM Logo" className="h-16 sm:h-20 w-auto object-contain" />
              <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill EHAF Logo" className="h-10 sm:h-12 w-auto object-contain" />
            </div>

            <div className="text-center my-6 space-y-3">
              <input
                type="text"
                value={reportTitle}
                onChange={e => setReportTitle(e.target.value)}
                className="text-2xl sm:text-3xl font-extrabold text-[#a03020] text-center w-full bg-transparent hover:bg-slate-50 focus:bg-white focus:outline-none print:hidden"
              />
              <h1 className="hidden print:block text-3xl font-extrabold text-[#a03020] text-center">{reportTitle}</h1>

              <input
                type="text"
                value={reportSubtitle}
                onChange={e => setReportSubtitle(e.target.value)}
                className="text-base sm:text-lg font-bold text-[#64748b] text-center w-full bg-transparent hover:bg-slate-50 focus:bg-white focus:outline-none print:hidden"
              />
              <p className="hidden print:block text-lg font-bold text-[#64748b] text-center">{reportSubtitle}</p>
            </div>

            <div className="flex justify-center my-6">
              <div className="relative border-4 border-[#b91c1c] rounded-xs overflow-hidden max-w-[550px] w-full shadow-md group">
                <img src={coverPhotoUrl?.trim() || '/assets/aistudio/report_photos/photo_1.jpg'} alt="" className="w-full h-80 object-cover" />
                <label className="absolute bottom-2 left-2 bg-black/70 hover:bg-black/90 text-white text-xs px-2.5 py-1 rounded cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity no-print">
                  <span>تغيير صورة الغلاف</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (f) setCoverPhotoUrl(await compressImage(f, 1600, 1600, 0.85));
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="text-center pt-8 pb-4">
              <input
                type="text"
                value={reportDate}
                onChange={e => setReportDate(e.target.value)}
                className="text-base font-extrabold text-slate-800 text-center bg-transparent hover:bg-slate-50 focus:bg-white focus:outline-none w-44 font-mono print:hidden"
              />
              <p className="hidden print:block text-base font-extrabold text-slate-800 text-center font-mono">{reportDate}</p>
            </div>
          </div>
        )}

        {/* CONTENT SECTION PAGES */}
        {visibleSections.map((section, secIdx) => {
          const originalIdx = sections.findIndex(s => s.id === section.id);
          const photoCols = section.photoCols || 2;
          const gridClass =
            photoCols === 1 ? 'grid-cols-1' : photoCols === 3 ? 'grid-cols-3' : 'grid-cols-2';

          return (
            <div
              key={section.id}
              id={`report-sheet-${section.id}`}
              className="bg-white text-slate-900 w-full max-w-[850px] min-h-[1150px] shadow-2xl print:shadow-none p-10 sm:p-14 relative flex flex-col justify-between border border-slate-300 print:border-none print:m-0 print:break-after-page"
              style={{
                fontFamily: typography.fontFamily,
                fontSize: `${typography.fontSizePx}px`,
                color: typography.textColor,
              }}
            >
              <div>
                {/* Per-Section Editor Controls (Hidden on print & capture) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3 border-b border-dashed border-slate-200 no-print text-[11px]" data-export-ignore="true">
                  <div className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-slate-700">
                      صفحة #{includeCover ? secIdx + 2 : secIdx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleMoveSection(originalIdx, -1)}
                      disabled={originalIdx === 0}
                      className="p-1 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-40"
                      title="تحريك لأعلى"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveSection(originalIdx, 1)}
                      disabled={originalIdx === sections.length - 1}
                      className="p-1 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-40"
                      title="تحريك لأسفل"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSection(section.id)}
                      className="p-1 rounded bg-red-50 hover:bg-red-100 text-red-600"
                      title="حذف هذه الصفحة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                      <Columns className="w-3 h-3 text-slate-500" />
                      <select
                        value={photoCols}
                        onChange={e => {
                          const cols = Number(e.target.value) as 1 | 2 | 3;
                          setSections(prev => prev.map((s, i) => (i === originalIdx ? { ...s, photoCols: cols } : s)));
                        }}
                        className="bg-transparent font-bold text-slate-700 focus:outline-none"
                      >
                        <option value={1}>صورة واحدة/صف</option>
                        <option value={2}>صورتان/صف</option>
                        <option value={3}>3 صور/صف</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAiPolishSection(originalIdx)}
                      disabled={isAiBusy}
                      className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold flex items-center gap-1"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>تحسين الصياغة</span>
                    </button>

                    <label className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center gap-1 cursor-pointer">
                      <Paperclip className="w-3 h-3" />
                      <span>إرفاق ملف</span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,image/*"
                        onChange={e => handleAttachFileToSection(e, section.id)}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById(`report-sheet-${section.id}`);
                        if (el) printIsolatedElement(el, { title: `GEM_Report_Sec_${section.sectionNumber}` });
                      }}
                      className="px-2 py-1 rounded bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3 text-blue-600" />
                      <span>{isAr ? 'طباعة الورقة' : 'Print'}</span>
                    </button>
                  </div>
                </div>

                {/* Running Top Header (Strictly Logos Only — no text between logos) */}
                {includeRunningHeader && (
                  <div className="flex items-center justify-between border-b border-slate-300 pb-2 mb-4" dir="ltr">
                    <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM Logo" className="h-10 w-auto object-contain" />
                    <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill EHAF Logo" className="h-7 w-auto object-contain" />
                  </div>
                )}

                {/* Overview Block on First Content Page */}
                {secIdx === 0 && includeOverview && (
                  <div className="mb-4 space-y-2 border-b border-slate-200 pb-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-900 underline">موقف التنفيذ</h3>
                      <button
                        type="button"
                        onClick={() =>
                          handleRequestAlternatives('اقتراحات صياغة ملخص الموقف التنفيذي', overviewText, val => setOverviewText(val))
                        }
                        className="text-[11px] text-indigo-700 hover:underline font-bold flex items-center gap-1 no-print"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>3 بدائل صياغة</span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={overviewText}
                      onChange={e => setOverviewText(e.target.value)}
                      style={{ textAlign: typography.textAlign }}
                      className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none p-0 resize-none print:hidden"
                    />
                    <p className="hidden print:block leading-relaxed" style={{ textAlign: typography.textAlign }}>
                      {overviewText}
                    </p>
                    <h4 className="text-xs font-bold text-slate-900 pt-1">موقف الأعمال الجاري تنفيذها</h4>
                  </div>
                )}

                {/* Section Title */}
                <div className="mb-2">
                  <input
                    type="text"
                    value={section.title}
                    onChange={e => {
                      const updated = [...sections];
                      updated[originalIdx].title = e.target.value;
                      setSections(updated);
                    }}
                    className="text-sm font-extrabold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 print:hidden"
                  />
                  <h3 className="hidden print:block text-sm font-extrabold text-slate-900">{section.title}</h3>
                </div>

                {/* Fluid Box-Free Lines */}
                <div className="space-y-1 mb-4">
                  <span className="font-bold block text-[11px] text-slate-700">موقف التنفيذ:</span>
                  <ul className="space-y-0.5">
                    {section.bullets.map((bullet, bIdx) => (
                      <li key={bIdx} className="flex items-start gap-1.5 group">
                        <span className="font-extrabold text-slate-900 select-none pt-0.5">
                          {typography.listStyle === 'numbered' ? `${bIdx + 1}.` : '•'}
                        </span>
                        <textarea
                          rows={1}
                          value={bullet}
                          onChange={e => {
                            const updated = [...sections];
                            updated[originalIdx].bullets[bIdx] = e.target.value;
                            setSections(updated);
                          }}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              const updated = [...sections];
                              updated[originalIdx].bullets.splice(bIdx + 1, 0, '');
                              setSections(updated);
                            }
                          }}
                          style={{
                            textAlign: typography.textAlign,
                            lineHeight: typography.lineHeight || 1.65,
                            fontWeight: typography.isBold ? 700 : 400,
                            fontStyle: typography.isItalic ? 'italic' : 'normal',
                            textDecoration: typography.isUnderline ? 'underline' : 'none',
                            backgroundColor:
                              typography.highlightColor && typography.highlightColor !== 'none'
                                ? typography.highlightColor === 'yellow'
                                  ? '#fef08a'
                                  : typography.highlightColor === 'cyan'
                                  ? '#cffafe'
                                  : '#dcfce7'
                                : 'transparent',
                          }}
                          className="w-full leading-normal bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none py-0.5 print:hidden"
                        />
                        <span
                          className="hidden print:inline leading-normal"
                          style={{
                            textAlign: typography.textAlign,
                            lineHeight: typography.lineHeight || 1.65,
                            fontWeight: typography.isBold ? 700 : 400,
                            fontStyle: typography.isItalic ? 'italic' : 'normal',
                            textDecoration: typography.isUnderline ? 'underline' : 'none',
                          }}
                        >
                          {bullet}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleRequestAlternatives('بدائل صياغة البند', bullet, chosen => {
                              const updated = [...sections];
                              updated[originalIdx].bullets[bIdx] = chosen;
                              setSections(updated);
                            })
                          }
                          className="opacity-0 group-hover:opacity-100 text-indigo-600 hover:text-indigo-800 p-0.5 no-print"
                          title="بدائل صياغة ذكية"
                        >
                          <Sparkles className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...sections];
                            updated[originalIdx].bullets = updated[originalIdx].bullets.filter((_, i) => i !== bIdx);
                            setSections(updated);
                          }}
                          className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 p-0.5 no-print"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = [...sections];
                      updated[originalIdx].bullets.push('ملاحظة تنفيذية جديدة للموقع.');
                      setSections(updated);
                    }}
                    className="text-[11px] text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-1 no-print pt-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>إضافة بند ملاحظة</span>
                  </button>
                </div>

                {/* Photo Section Subheading + Add Photo Actions */}
                <div className="border-t border-slate-300 pt-2 mb-3 flex items-center justify-between gap-2">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={section.photoSubheading}
                      onChange={e => {
                        const updated = [...sections];
                        updated[originalIdx].photoSubheading = e.target.value;
                        setSections(updated);
                      }}
                      className="text-xs font-extrabold text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white w-full print:hidden"
                    />
                    <h4 className="hidden print:block text-xs font-extrabold text-slate-900">{section.photoSubheading}</h4>
                  </div>
                  <div className="flex items-center gap-1.5 no-print text-[11px]">
                    <label className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-semibold cursor-pointer flex items-center gap-1">
                      <Plus className="w-3 h-3" />
                      <span>إضافة صورة من الجهاز</span>
                      <input type="file" accept="image/*" onChange={e => handleUploadPhoto(e, section.id)} className="hidden" />
                    </label>
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ sectionId: section.id, isAddNew: true })}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-semibold flex items-center gap-1"
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>إضافة من المعرض</span>
                    </button>
                  </div>
                </div>

                {/* Frameless Unboxed Photo Grid with Swap, Size Presets, Drag Resize & Unboxed Captions */}
                <div className={`grid ${gridClass} gap-5`} onClick={() => setContextMenu(null)}>
                  {section.photos.map((photo, pIdx) => {
                    const widthPct = photo.widthPct || 100;
                    const heightPx = photo.heightPx || 195;
                    const alignClass =
                      photo.align === 'left'
                        ? 'justify-start'
                        : photo.align === 'right'
                        ? 'justify-end'
                        : 'justify-center';

                    return (
                      <div
                        key={photo.id}
                        onContextMenu={e => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            sectionId: section.id,
                            sectionIdx: originalIdx,
                            photoIdx: pIdx,
                            photo,
                          });
                        }}
                        className="flex flex-col justify-between bg-transparent border-0 shadow-none"
                        title={isAr ? 'اضغط كليك يمين أو مرّر على الصورة للتحكم بالحجم والترتيب والاستبدال' : 'Hover or right-click for size, swap & replace'}
                      >
                        <div
                          className={`relative group bg-transparent p-0 overflow-visible flex items-center border-0 ${alignClass}`}
                          style={{ height: `${heightPx}px` }}
                        >
                          {photo.url?.trim() ? (
                            <img
                              src={photo.url}
                              alt={photo.caption}
                              style={{
                                width: `${widthPct}%`,
                                height: photo.fitMode === 'fill' || photo.fitMode === 'cover' ? '100%' : undefined,
                              }}
                              className={`max-h-full select-none ${
                                photo.fitMode === 'cover'
                                  ? 'object-cover'
                                  : photo.fitMode === 'fill'
                                  ? 'object-fill'
                                  : 'object-contain'
                              }`}
                            />
                          ) : (
                            <span className="text-xs text-slate-400 mx-auto">-</span>
                          )}
                          {/* Floating Micro Control Bar on Hover */}
                          <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none no-print">
                            <div className="flex items-center gap-0.5 pointer-events-auto bg-white/95 border border-slate-300 rounded-md px-1.5 py-0.5 shadow-md">
                              <button
                                type="button"
                                onClick={() => handleMovePhoto(originalIdx, pIdx, -1)}
                                disabled={pIdx === 0}
                                className="p-0.5 text-slate-700 hover:text-blue-600 disabled:opacity-30"
                                title={isAr ? 'تبديل لليمين/السابق' : 'Swap Previous'}
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMovePhoto(originalIdx, pIdx, 1)}
                                disabled={pIdx === section.photos.length - 1}
                                className="p-0.5 text-slate-700 hover:text-blue-600 disabled:opacity-30"
                                title={isAr ? 'تبديل لليسار/التالي' : 'Swap Next'}
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                              <span className="h-3 w-px bg-slate-200 mx-0.5" />
                              {[50, 75, 100].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => updatePhotoProps(originalIdx, photo.id, { widthPct: pct })}
                                  className={`px-1 rounded text-[9px] font-code font-semibold ${
                                    widthPct === pct ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                                  }`}
                                  title={isAr ? `عرض ${pct}%` : `Width ${pct}%`}
                                >
                                  {pct}%
                                </button>
                              ))}
                              <span className="h-3 w-px bg-slate-200 mx-0.5" />
                              <label className="p-0.5 text-blue-700 hover:text-blue-900 cursor-pointer" title={isAr ? 'استبدال من الجهاز' : 'Replace'}>
                                <Upload className="w-3 h-3" />
                                <input type="file" accept="image/*" onChange={e => handleUploadPhoto(e, section.id, photo.id)} className="hidden" />
                              </label>
                              <button
                                type="button"
                                onClick={() => setPickerTarget({ sectionId: section.id, photoId: photo.id })}
                                className="p-0.5 text-blue-600 hover:text-blue-800"
                                title={isAr ? 'اختيار من المعرض' : 'From Gallery'}
                              >
                                <ImageIcon className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePhotoFromSection(section.id, photo.id)}
                                className="p-0.5 text-red-600 hover:text-red-800"
                                title={isAr ? 'حذف' : 'Delete'}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {/* Live Corner Drag-Resize Handle */}
                          <div
                            onMouseDown={e => startPhotoResize(e, originalIdx, photo, e.currentTarget.parentElement)}
                            className="absolute bottom-1 left-1 w-5 h-5 rounded bg-blue-600/90 hover:bg-blue-700 text-white flex items-center justify-center cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity shadow no-print"
                            title={isAr ? 'اسحب لتكبير أو تصغير الصورة' : 'Drag to resize photo'}
                          >
                            <Maximize2 className="w-3 h-3" />
                          </div>
                        </div>

                        <div className="pt-1.5 bg-transparent border-0 flex items-center gap-1">
                          <textarea
                            rows={2}
                            value={photo.caption}
                            onChange={e => {
                              const updated = [...sections];
                              updated[originalIdx].photos[pIdx].caption = e.target.value;
                              setSections(updated);
                            }}
                            className="w-full text-[11px] text-center font-bold text-slate-900 bg-transparent focus:bg-blue-50/20 border-0 focus:outline-none resize-none leading-tight print:hidden"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleRequestAlternatives('صياغة تعليق الصورة', photo.caption, chosen => {
                                const updated = [...sections];
                                updated[originalIdx].photos[pIdx].caption = chosen;
                                setSections(updated);
                              })
                            }
                            className="text-blue-600 hover:text-blue-800 p-1 shrink-0 no-print opacity-60 hover:opacity-100"
                            title="تحسين وصف الصورة"
                          >
                            <Sparkles className="w-3 h-3" />
                          </button>
                          <p className="hidden print:block text-[11px] text-center font-bold text-slate-900 leading-tight w-full">
                            {photo.caption}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Imported Document Attachments Block */}
                {section.attachments && section.attachments.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-200 space-y-2">
                    <h5 className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                      <Paperclip className="w-3 h-3 text-blue-600" />
                      <span>مرفقات ومستندات مضافة للصفحة:</span>
                    </h5>
                    <div className="space-y-1.5">
                      {section.attachments.map(att => (
                        <div key={att.id} className="p-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">{att.name} ({att.sizeLabel})</span>
                            <div className="flex items-center gap-1.5 no-print">
                              {att.textPreview && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const lines = att.textPreview!.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 8);
                                    setSections(prev =>
                                      prev.map((s, idx) => (idx === originalIdx ? { ...s, bullets: [...s.bullets, ...lines] } : s))
                                    );
                                  }}
                                  className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px]"
                                >
                                  إدراج المحتوى بالصفحة
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setSections(prev =>
                                    prev.map((s, idx) =>
                                      idx === originalIdx
                                        ? { ...s, attachments: (s.attachments || []).filter(a => a.id !== att.id) }
                                        : s
                                    )
                                  )
                                }
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {att.mimeType.startsWith('image/') && att.dataUrl?.trim() && (
                            <img src={att.dataUrl} alt={att.name} className="max-h-48 object-contain rounded border border-slate-200 bg-white mt-1" />
                          )}
                          {att.textPreview && (
                            <pre className="text-[10px] text-slate-600 whitespace-pre-wrap bg-white p-2 rounded border border-slate-200 max-h-28 overflow-y-auto">
                              {att.textPreview}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Page Number Footer */}
              <div className="text-center text-xs font-bold text-slate-800 pt-4 border-t border-slate-200 mt-6">
                {includeCover ? secIdx + 2 : secIdx + 1} / {visibleSections.length + (includeCover ? 1 : 0)}
              </div>
            </div>
          );
        })}
        </div>
      </div>

      {/* Photo Picker Modal */}
      {pickerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] rounded-lg border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[85vh] p-5 shadow-2xl flex flex-col justify-between text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-sm">اختيار صورة من معرض الصور الميداني اليومي</h3>
              <button onClick={() => setPickerTarget(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 overflow-y-auto p-2 my-3 max-h-[55vh]">
              {dailyPhotos.map(dp => (
                <div
                  key={dp.id}
                  onClick={() => handleSelectFromGallery(dp)}
                  className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden hover:border-blue-500 hover:shadow-md cursor-pointer transition-all flex flex-col justify-between"
                >
                  {dp.url?.trim() ? <img src={dp.url} alt={dp.caption} className="h-28 w-full object-contain bg-white" /> : <div className="h-28 w-full bg-slate-100" />}
                  <div className="p-2 text-[10px] text-slate-800 dark:text-slate-100 font-medium truncate bg-slate-50 dark:bg-slate-900">{dp.caption || dp.zone}</div>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button onClick={() => setPickerTarget(null)} className="px-4 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs">
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Alternatives Picker Modal */}
      {aiAlternativesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] rounded-lg border border-slate-200 dark:border-slate-800 w-full max-w-xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{aiAlternativesModal.title}</span>
              </h3>
              <button onClick={() => setAiAlternativesModal(null)} className="text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-[60vh] overflow-y-auto">
              {aiAlternativesModal.options.map((opt, idx) => (
                <div key={idx} className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-blue-400 transition-all space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                    <span>خيار الصياغة #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => {
                        aiAlternativesModal.onApply(opt);
                        setAiAlternativesModal(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>اعتماد هذا النص</span>
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed">{opt}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AI Full Report Review Modal */}
      {aiReportReviewText && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] rounded-lg border border-slate-200 dark:border-slate-800 w-full max-w-2xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>مراجعة وتقييم جودة التقرير الهندسي</span>
              </h3>
              <button onClick={() => setAiReportReviewText(null)} className="text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 text-xs leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto">
              {aiReportReviewText}
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setAiReportReviewText(null)}
                className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Preview Modal */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir="rtl">
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-6xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[95vh] flex flex-col font-sans">
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isAr ? 'معاينة وخيارات طباعة التقرير المصور الرسمي' : 'Photographic Report Print Preview'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAr ? 'معاينة كاملة للصفحات خالية من الأزرار وجاهزة للطباعة أو الحفظ PDF' : 'Full clean multi-page printout preview'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsPrintPreviewOpen(false)} className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              <div className="flex-1 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 overflow-y-auto flex flex-col items-center gap-6">
                {includeCover && (
                  <div className="bg-white text-slate-900 shadow-lg border border-slate-300 rounded p-8 w-full max-w-[740px] min-h-[880px] flex flex-col justify-between select-none" style={{ fontFamily: typography.fontFamily }}>
                    <div className="flex items-center justify-between pb-4" dir="ltr">
                      <img src="/assets/aistudio/gem_official_logo.jpg" alt="" className="h-14 w-auto object-contain" />
                      <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="" className="h-9 w-auto object-contain" />
                    </div>
                    <div className="text-center space-y-2">
                      <h1 className="text-2xl font-extrabold text-[#a03020]">{reportTitle}</h1>
                      <p className="text-base font-bold text-slate-600">{reportSubtitle}</p>
                    </div>
                    <div className="flex justify-center my-4">
                      <div className="border-4 border-[#b91c1c] rounded-xs overflow-hidden max-w-[460px] w-full">
                        <img src={coverPhotoUrl?.trim() || '/assets/aistudio/report_photos/photo_1.jpg'} alt="" className="w-full h-64 object-cover" />
                      </div>
                    </div>
                    <div className="text-center font-extrabold text-sm text-slate-800 font-mono">{reportDate}</div>
                  </div>
                )}

                {visibleSections.map((section, idx) => {
                  const pCols = section.photoCols || 2;
                  const gCls = pCols === 1 ? 'grid-cols-1' : pCols === 3 ? 'grid-cols-3' : 'grid-cols-2';
                  return (
                    <div
                      key={section.id}
                      className="bg-white text-slate-900 shadow-lg border border-slate-300 rounded p-8 w-full max-w-[740px] min-h-[880px] flex flex-col justify-between select-none"
                      style={{ fontFamily: typography.fontFamily, color: typography.textColor }}
                    >
                      <div>
                        {includeRunningHeader && (
                          <div className="flex items-center justify-between border-b border-slate-300 pb-2 mb-3" dir="ltr">
                            <img src="/assets/aistudio/gem_official_logo.jpg" alt="" className="h-9 w-auto object-contain" />
                            <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="" className="h-7 w-auto object-contain" />
                          </div>
                        )}
                        {idx === 0 && includeOverview && (
                          <div className="mb-3 space-y-1.5 border-b border-slate-200 pb-2">
                            <h3 className="text-xs font-extrabold underline">موقف التنفيذ</h3>
                            <p className="text-[11px] leading-relaxed" style={{ textAlign: typography.textAlign }}>{overviewText}</p>
                            <h4 className="text-[11px] font-bold pt-0.5">موقف الأعمال الجاري تنفيذها</h4>
                          </div>
                        )}
                        <h3 className="text-xs font-extrabold text-slate-900 mb-1.5">{section.title}</h3>
                        <ul className="space-y-1 text-[11px] mb-3">
                          {section.bullets.map((b, bIdx) => (
                            <li key={bIdx} className="flex items-start gap-1.5">
                              <span className="font-bold">•</span>
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="border-t border-slate-300 pt-2 mb-2 text-[11px] font-extrabold">{section.photoSubheading}</div>
                        <div className={`grid ${gCls} gap-4`}>
                          {section.photos.map(ph => (
                            <div key={ph.id} className="bg-transparent border-0">
                              <div
                                className={`bg-transparent flex items-center p-0 ${
                                  ph.align === 'left' ? 'justify-start' : ph.align === 'right' ? 'justify-end' : 'justify-center'
                                }`}
                                style={{ height: `${ph.heightPx || 165}px` }}
                              >
                                {ph.url?.trim() ? (
                                  <img
                                    src={ph.url}
                                    alt=""
                                    style={{
                                      width: `${ph.widthPct || 100}%`,
                                      height: ph.fitMode === 'fill' || ph.fitMode === 'cover' ? '100%' : undefined,
                                    }}
                                    className={`max-h-full ${
                                      ph.fitMode === 'cover'
                                        ? 'object-cover'
                                        : ph.fitMode === 'fill'
                                        ? 'object-fill'
                                        : 'object-contain'
                                    }`}
                                  />
                                ) : null}
                              </div>
                              <div className="pt-1.5 bg-transparent border-0 text-[10px] font-bold text-center text-slate-900">
                                {ph.caption}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="text-center text-[11px] font-bold text-slate-700 pt-3 border-t border-slate-200 mt-4">
                        {includeCover ? idx + 2 : idx + 1} / {visibleSections.length + (includeCover ? 1 : 0)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Options Sidebar */}
              <div className="w-full lg:w-72 bg-white dark:bg-[#0B0F17] border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs overflow-y-auto text-slate-800 dark:text-slate-100">
                <button
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isAr ? 'طباعة التقرير الآن' : 'Print Report Now'}</span>
                </button>

                <button
                  onClick={handleExportWord}
                  className="w-full py-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-xs flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                </button>

                <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-white block">{isAr ? 'مقاس الورقة:' : 'Paper Size:'}</label>
                  <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'a3')} className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                    <option value="a4">A4 (قياسي)</option>
                    <option value="a3">A3</option>
                  </select>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-white block">{isAr ? 'إظهار / إخفاء الصفحات:' : 'Include Pages:'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={includeCover} onChange={e => setIncludeCover(e.target.checked)} className="accent-blue-600" />
                    <span>صفحة الغلاف الرئيسية</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={includeRunningHeader} onChange={e => setIncludeRunningHeader(e.target.checked)} className="accent-blue-600" />
                    <span>الشعارات العلوية بالصفحات</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={includeOverview} onChange={e => setIncludeOverview(e.target.checked)} className="accent-blue-600" />
                    <span>ملخص موقف التنفيذ العام</span>
                  </label>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-white block">{isAr ? 'أقسام البنود المطبوعة:' : 'Report Sections:'}</label>
                  {sections.map(sec => (
                    <label key={sec.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!excludedSectionIds.includes(sec.id)}
                        onChange={() => toggleSectionExclusion(sec.id)}
                        className="accent-blue-600"
                      />
                      <span className="truncate">{sec.title}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Right-Click Context Menu on Report Photos */}
      {contextMenu && (
        <div
          className="fixed inset-0 z-50 no-print"
          onClick={() => setContextMenu(null)}
          onContextMenu={e => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            style={{
              top: Math.min(contextMenu.y, window.innerHeight - 280),
              left: Math.min(contextMenu.x, window.innerWidth - 220),
            }}
            onClick={e => e.stopPropagation()}
            className="fixed w-52 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1.5 text-xs space-y-1 text-slate-800 dark:text-slate-100"
          >
            <div className="px-2 py-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              {isAr ? 'خيارات الصورة الاحترافية' : 'Photo Context Menu'}
            </div>
            <button
              type="button"
              onClick={() => {
                setPickerTarget({ sectionId: contextMenu.sectionId, photoId: contextMenu.photo.id });
                setContextMenu(null);
              }}
              className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              {isAr ? 'استبدال من المعرض' : 'Replace from Gallery'}
            </button>
            <div className="px-2 py-1 flex items-center justify-between gap-1 border-t border-slate-200 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{isAr ? 'العرض:' : 'Width:'}</span>
              {[60, 80, 100].map(w => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    updatePhotoProps(contextMenu.sectionIdx, contextMenu.photo.id, { widthPct: w });
                    setContextMenu(null);
                  }}
                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900 font-code text-[10px] font-semibold"
                >
                  {w}%
                </button>
              ))}
            </div>
            <div className="px-2 py-1 flex items-center justify-between gap-1">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{isAr ? 'الاحتواء:' : 'Fit:'}</span>
              {([
                { id: 'contain', ar: 'احتواء', en: 'Fit' },
                { id: 'cover', ar: 'ملء', en: 'Fill' },
                { id: 'fill', ar: 'مط', en: 'Stretch' },
              ] as const).map(fm => (
                <button
                  key={fm.id}
                  type="button"
                  onClick={() => {
                    updatePhotoProps(contextMenu.sectionIdx, contextMenu.photo.id, { fitMode: fm.id });
                    setContextMenu(null);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                    (contextMenu.photo.fitMode || 'contain') === fm.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {isAr ? fm.ar : fm.en}
                </button>
              ))}
            </div>
            <div className="px-2 py-1 flex items-center justify-between gap-1">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{isAr ? 'المحاذاة:' : 'Align:'}</span>
              {(['right', 'center', 'left'] as const).map(al => (
                <button
                  key={al}
                  type="button"
                  onClick={() => {
                    updatePhotoProps(contextMenu.sectionIdx, contextMenu.photo.id, { align: al });
                    setContextMenu(null);
                  }}
                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900 text-[10px] font-semibold"
                >
                  {al === 'right' ? 'يمين' : al === 'center' ? 'وسط' : 'يسار'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                handleMovePhoto(contextMenu.sectionIdx, contextMenu.photoIdx, -1);
                setContextMenu(null);
              }}
              className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium border-t border-slate-200 dark:border-slate-800"
            >
              {isAr ? 'تحريك للخلف / قبل' : 'Move Back'}
            </button>
            <button
              type="button"
              onClick={() => {
                handleMovePhoto(contextMenu.sectionIdx, contextMenu.photoIdx, 1);
                setContextMenu(null);
              }}
              className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              {isAr ? 'تحريك للأمام / بعد' : 'Move Forward'}
            </button>
            <button
              type="button"
              onClick={() => {
                handleDuplicatePhoto(contextMenu.sectionIdx, contextMenu.photo);
                setContextMenu(null);
              }}
              className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              {isAr ? 'تكرار الصورة' : 'Duplicate Photo'}
            </button>
            <button
              type="button"
              onClick={() => {
                handleDeletePhotoFromSection(contextMenu.sectionId, contextMenu.photo.id);
                setContextMenu(null);
              }}
              className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-semibold border-t border-slate-200 dark:border-slate-800"
            >
              {isAr ? 'حذف الصورة' : 'Delete Photo'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
