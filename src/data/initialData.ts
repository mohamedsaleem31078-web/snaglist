import { Discipline, Observation, PlanningActivity, ProjectMetadata, SystemSettings } from '../types';

export const INITIAL_PROJECT: ProjectMetadata = {
  projectNameAr: 'مشروع المتحف المصري الكبير - الجيزة',
  projectNameEn: 'GEM Construction Management',
  projectSubtitle: 'مشروع المتحف المصري الكبير - الجيزة',
  drawingTitle: 'Piazza + Ticketing Piazza LAYOUT - KEY SECTIONS',
  drawingNumber: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
  scale: '1:400 @ A0',
  date: '2026-11-10',
  client: 'وزارة السياحة والآثار - المجلس الأعلى للآثار / الهيئة الهندسية',
  consultant: 'EHAF Consulting Engineers',
  projectManager: 'Hill International',
  contractor: 'BESIX - ORASCOM Joint Venture',
  blueprintUrl: '/assets/aistudio/______e3f46fda.jfif',
  logoUrl: '/assets/aistudio/gem_official_logo.jpg',
};

export const DEFAULT_SUB_DISCIPLINES: Record<string, string[]> = {
  arch: ['رخام وتريستا', 'ستانلس ستيل', 'ألومنيوم وزجاج', 'تكسيات حجرية', 'دهانات', 'فواصل تمدد'],
  civ: ['خرسانة وميول', 'إنترلوك وبردورات', 'أسفلت وطرق', 'عزل مائي', 'مطابق وصرف أمطار'],
  mech: ['شبكات ري', 'صرف ومطابق', 'نوافير ومضخات', 'تكييف وتهوية', 'شبكات حريق'],
  elec: ['إنارة ديكورية', 'كابلات مسارات', 'لوحات توزيع', 'تأريض', 'كشافات غاطسة'],
  land: ['نخيل وأشجار', 'زلط وحصى', 'نجيل ومغطيات تربة', 'جيوجريد', 'أحواض زراعية', 'فواصل تريم'],
  struct: ['منشآت معدنية', 'مظلات وبرجولات', 'لحامات وعزم ربط', 'أساسات وقواعد'],
};

export const INITIAL_SYSTEM_SETTINGS: SystemSettings = {
  appName: 'GEM Construction Management System',
  theme: 'light',
  accentColor: 'amber',
  fontFamily: 'ibm',
  fontSizeScale: 'md',
  language: 'ar',
  autoSaveIntervalMs: 5000,
  enableSoundAlerts: true,
  duplicateCheckEnabled: true,
  strictValidationEnabled: true,
  pinStyle: {
    shape: 'needle_dot',
    size: 'micro',
    labelType: 'serial',
    opacity: 0.95,
    showLabels: true,
    ghostMode: false,
    alwaysShowText: true,
    labelFontSize: 'xs',
  },
  columnVisibility: {
    serial: true,
    discipline: true,
    subDiscipline: true,
    location: true,
    description: true,
    contractor: false,
    photos: true,
    priority: false,
    status: true,
    createdAt: true,
    closedAt: true,
    dueDate: false,
    inspector: false,
    actions: true,
  },
  toolbar: {
    showNewSnag: true,
    showPrint: true,
    showExcel: true,
    showGallery: true,
    showAiAssistant: true,
    showDownload: true,
    showUndo: true,
    buttonOrder: ['new_snag', 'print', 'gallery', 'ai', 'download', 'undo'],
  },
  customLocations: [
    'Piazza',
    'Recreation Garden',
    'Sculpture Garden',
    'Ticketing Piazza D13',
    'Main Esplanade',
    'Fountain WF-P19A',
    'Fountain WF-P19B',
    'Obelisk Stone Finish Area',
    'Gate 1 Main Canopy',
    'Palm Trees Sector T16',
    'Logistics Yard South',
  ],
  customContractors: [
    'BESIX - ORASCOM JV',
    'Orascom Construction (Finishes)',
    'Specialist Stone & Marble Subcontractor',
    'MEP Consortium (Mechanical/Electrical)',
    'Landscape Specialist Contractor',
    'Façade & Cladding Subcontractor',
  ],
  customSubDisciplines: DEFAULT_SUB_DISCIPLINES,
  customLabels: {
    punchListTitle: 'سجل وحصر الملاحظات الهندسية',
    mobileAppName: 'تطبيق الموقع — GEM',
  },
  mobileConfig: {
    defaultModule: 'snaglist',
    autoClassifyVoice: true,
    requireMapPinForSnag: true,
    defaultZoom: 1,
    showDrawToolsOnMobile: true,
    batchManualSyncOnly: false,
    autoSyncOnOnline: true,
  },
  aiToolBridge: {
    enabled: true,
    connectorName: 'GEM AI Agent Bridge',
    bridgeToken: 'gem-ai-bridge-v1',
    permissions: {
      readProjectData: true,
      createObservations: true,
      editObservations: true,
      translateAndPolish: true,
      routePhotos: true,
      triggerSyncAndReports: true,
    },
  },
  cadDefaults: {
    defaultShapeColor: '#dc2626',
    defaultFillColor: '#f59e0b',
    defaultFillOpacity: 0.22,
    defaultStrokeWidth: 2.5,
    showGridOverlay: false,
    showRulerLabels: true,
  },
  printDefaults: {
    paperSize: 'a4',
    orientation: 'portrait',
    marginsMm: { top: 10, right: 10, bottom: 10, left: 10 },
    fontSizePt: 10,
    fitScalePercent: 100,
    fitToPage: true,
    showBorders: true,
    showRowNumbers: true,
    includePageNumbers: true,
  },
};

export const INITIAL_DISCIPLINES: Discipline[] = [
  {
    id: 'arch',
    code: 'ARC',
    nameAr: 'معماري',
    nameEn: 'Architectural',
    color: '#ea580c', // Orange
    bgLight: '#ffedd5',
    border: '#f97316',
    icon: 'Building2',
    currentSequence: 15,
  },
  {
    id: 'civ',
    code: 'CIV',
    nameAr: 'مدني',
    nameEn: 'Civil',
    color: '#854d0e', // Brown/Amber-800
    bgLight: '#fef3c7',
    border: '#a16207',
    icon: 'HardHat',
    currentSequence: 9,
  },
  {
    id: 'mech',
    code: 'MEC',
    nameAr: 'ميكانيكا',
    nameEn: 'Mechanical',
    color: '#0284c7', // Sky Blue
    bgLight: '#e0f2fe',
    border: '#0ea5e9',
    icon: 'Wrench',
    currentSequence: 7,
  },
  {
    id: 'elec',
    code: 'ELE',
    nameAr: 'كهرباء',
    nameEn: 'Electrical',
    color: '#eab308', // Yellow
    bgLight: '#fef9c3',
    border: '#facc15',
    icon: 'Zap',
    currentSequence: 8,
  },
  {
    id: 'land',
    code: 'LAN',
    nameAr: 'زراعة',
    nameEn: 'Landscape',
    color: '#16a34a', // Green
    bgLight: '#dcfce7',
    border: '#22c55e',
    icon: 'Trees',
    currentSequence: 6,
  },
  {
    id: 'struct',
    code: 'STR',
    nameAr: 'إنشائي',
    nameEn: 'Structural',
    color: '#7c3aed', // Purple
    bgLight: '#ede9fe',
    border: '#8b5cf6',
    icon: 'Layers',
    currentSequence: 5,
  },
];

export const createSampleInspectionImage = (title: string, tag: string, color: string): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
    <defs>
      <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" stroke-width="0.8"/>
      </pattern>
    </defs>
    <rect width="600" height="400" fill="#f8fafc"/>
    <rect width="600" height="400" fill="url(#grid)"/>
    <rect x="25" y="25" width="550" height="350" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <circle cx="300" cy="165" r="55" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="6 4"/>
    <path d="M 300 80 L 300 250 M 215 165 L 385 165" stroke="${color}" stroke-width="2" stroke-opacity="0.4"/>
    <rect x="45" y="45" width="150" height="30" rx="6" fill="${color}"/>
    <text x="120" y="66" font-family="Arial, sans-serif" font-weight="bold" font-size="13" fill="#ffffff" text-anchor="middle">${tag}</text>
    <text x="300" y="265" font-family="'Cairo', Arial, sans-serif" font-weight="bold" font-size="16" fill="#0f172a" text-anchor="middle">${title}</text>
    <text x="300" y="295" font-family="'Cairo', Arial, sans-serif" font-size="12" fill="#64748b" text-anchor="middle">توثيق الموقع الميداني - المتحف المصري الكبير</text>
    <rect x="175" y="315" width="250" height="25" rx="5" fill="#f1f5f9" stroke="#cbd5e1"/>
    <text x="300" y="332" font-family="monospace" font-size="11" fill="#0284c7" text-anchor="middle">OFFICIAL STAMP: GEM-SITE-INSPECTED</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const REAL_SITE_PHOTO_POOL: string[] = [
  ...Array.from({ length: 22 }, (_, i) => `/assets/aistudio/report_photos/photo_${i + 1}.jpg`),
  '/assets/aistudio/extracted_img_0.jpg',
  '/assets/aistudio/extracted_img_1.jpg',
  '/assets/aistudio/WhatsApp_Image_2026-11-19_at_8.59.35_AM_4f49f9a8.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-11-19_at_8.59.35_AM__1__8c72267f.jpeg',
];

const pickSitePhotoUrl = (idx: number) => REAL_SITE_PHOTO_POOL[idx % REAL_SITE_PHOTO_POOL.length];

interface SeedObsSpec {
  serial: string;
  disc: string;
  sub: string;
  title: string;
  desc: string;
  zone: string;
  pin: { x: number; y: number };
  status: Observation['status'];
  priority: Observation['priority'];
  contractor: string;
  inspector: string;
  note: string;
  reply: string;
  day: number;
  photoCount: 2 | 3 | 4;
  shapeKind?: NonNullable<Observation['annotationShape']>['kind'];
}

const SEED_SPECS: SeedObsSpec[] = [
  { serial: 'ARC-001', disc: 'arch', sub: 'رخام وتريستا', title: 'Marble tile chipped corner at Gate 3', desc: 'كسر وتآكل في زاوية بلاطة الرخام التريستا بمدخل ساحة البلازا 3 — يلزم الاستبدال الكامل.', zone: 'Piazza', pin: { x: 55.4, y: 52.1 }, status: 'open', priority: 'high', contractor: 'Specialist Stone & Marble Subcontractor', inspector: 'م. سامح إبراهيم (EHAF)', note: 'مرفوض الترميم السطحي، يلزم تغيير البلاطة.', reply: 'تم توريد بلاطة جلالة مطابقة للتركيب.', day: 1, photoCount: 4, shapeKind: 'cloud' },
  { serial: 'ARC-002', disc: 'arch', sub: 'رخام وتريستا', title: 'Inconsistent marble joint width (2mm–7mm)', desc: 'تفاوت واضح في اتساع عراميس فواصل الرخام على خط الرؤية الرئيسي.', zone: 'Piazza', pin: { x: 48.2, y: 44.5 }, status: 'in_progress', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. أحمد الشريف (EHAF)', note: 'إعادة ضبط واستخدام كلبسات توحيد المقاس.', reply: 'جاري الفك وإعادة التربيع حالياً.', day: 2, photoCount: 3, shapeKind: 'dimension' },
  { serial: 'ARC-003', disc: 'arch', sub: 'رخام وتريستا', title: 'Lippage >3mm between adjacent marble slabs', desc: 'فروق مناسيب وبروزات بين البلاطات المتجاورة تعيق حركة الزوار.', zone: 'Piazza', pin: { x: 38.0, y: 60.3 }, status: 'verified', priority: 'high', contractor: 'Specialist Stone & Marble Subcontractor', inspector: 'م. طارق كمال (EHAF)', note: 'تم الفحص بالقدة 3م والمطابقة مقبولة.', reply: 'تم الجلي والتلميع بالكامل.', day: 3, photoCount: 3, shapeKind: 'check_mark' },
  { serial: 'ARC-004', disc: 'arch', sub: 'رخام وتريستا', title: 'Rust & moisture staining on limestone', desc: 'بقع صدأ ورطوبة متجددة أسفل البلاطات نتيجة تسرب دفين في العزل.', zone: 'Piazza', pin: { x: 62.1, y: 39.4 }, status: 'reopened', priority: 'critical', contractor: 'Orascom Construction (Finishes)', inspector: 'م. سامح إبراهيم (EHAF)', note: 'أُعيد فتح الملاحظة لعودة البقع بعد التنظيف.', reply: 'سيتم الكشف على العزل المائي التحتي.', day: 4, photoCount: 4, shapeKind: 'hazard_zone' },
  { serial: 'ARC-005', disc: 'arch', sub: 'تكسيات حجرية', title: 'Granite skirting sealant gap around piers', desc: 'نقص في حقن السيليكون الإنشائي بوزرات الجرانيت المحيطة بالأعمدة.', zone: 'Piazza', pin: { x: 30.5, y: 55.0 }, status: 'closed', priority: 'low', contractor: 'Specialist Stone & Marble Subcontractor', inspector: 'م. أحمد الشريف (EHAF)', note: 'تم الاعتماد النهائي بمادة SikaHyflex.', reply: 'مكتمل ومسلّم للاستشاري.', day: 5, photoCount: 2, shapeKind: 'stamp_badge' },
  { serial: 'ARC-006', disc: 'arch', sub: 'رخام وتريستا', title: 'Anti-slip grooving missing on accessible ramps', desc: 'عدم تنفيذ حزوز مانع الانزلاق على منحدرات ذوي الهمم ببوابة التذاكر.', zone: 'Ticketing Piazza D13', pin: { x: 72.3, y: 48.0 }, status: 'disputed', priority: 'high', contractor: 'BESIX - ORASCOM JV', inspector: 'م. طارق كمال (EHAF)', note: 'شرط إلزامي وفق كود الإتاحة القياسي.', reply: 'مقدم ضمن استفسار فني للبت النهائي.', day: 6, photoCount: 3, shapeKind: 'cross_mark' },
  { serial: 'ARC-007', disc: 'arch', sub: 'فواصل تمدد', title: 'Expansion joint stainless cover plate loose', desc: 'ارتخاء مسامير التثبيت لغطاء فاصل التمدد المعدني بين الساحة ومبنى التذاكر.', zone: 'Ticketing Piazza D13', pin: { x: 70.0, y: 56.5 }, status: 'open', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. سامح إبراهيم (EHAF)', note: 'تثبيت خوابير إستانلس 316 جديدة.', reply: 'تحت التجهيز الميداني.', day: 7, photoCount: 3, shapeKind: 'centerline' },
  { serial: 'ARC-008', disc: 'arch', sub: 'ألومنيوم وزجاج', title: 'Curtain wall mullion cap misaligned at Gate 1', desc: 'عدم استقامة غطاء القائم الرأسي للواجهة الزجاجية عند البوابة 1.', zone: 'Gate 1 Main Canopy', pin: { x: 26.4, y: 28.5 }, status: 'open', priority: 'high', contractor: 'Façade & Cladding Subcontractor', inspector: 'م. نادر فؤاد (EHAF)', note: 'فك وإعادة تربيط الغطاء بميزان ليزر.', reply: 'تم إسناد المهمة لطاقم الواجهات.', day: 8, photoCount: 2, shapeKind: 'rect' },
  { serial: 'ARC-009', disc: 'arch', sub: 'ستانلس ستيل', title: 'Handrail weld discoloration at Sculpture ramp', desc: 'آثار احتراق لحام وعدم تلميع في الدرابزين الإستانلس بالحديقة المنحوتة.', zone: 'Sculpture Garden', pin: { x: 18.7, y: 63.2 }, status: 'in_progress', priority: 'medium', contractor: 'Orascom Construction (Finishes)', inspector: 'م. سامح إبراهيم (EHAF)', note: 'استخدام معجون التخليل والتلميع المرآوي.', reply: 'جاري الصنفرة والتلميع الموقعي.', day: 9, photoCount: 3, shapeKind: 'polyline' },
  { serial: 'ARC-010', disc: 'arch', sub: 'دهانات', title: 'Blistering epoxy coating on service vestibule', desc: 'تطبيل وتقشير بطبقة دهان الإيبوكسي بمدخل الخدمات الشرقي.', zone: 'Logistics Yard South', pin: { x: 64.5, y: 80.2 }, status: 'open', priority: 'medium', contractor: 'Orascom Construction (Finishes)', inspector: 'م. أحمد الشريف (EHAF)', note: 'كشط كامل وفحص الرطوبة قبل الدهان.', reply: 'تحت المعاينة الفنية.', day: 10, photoCount: 2, shapeKind: 'ellipse' },
  { serial: 'ARC-011', disc: 'arch', sub: 'تكسيات حجرية', title: 'Basalt cladding efflorescence at Recreation wall', desc: 'ظهور تزهير أملاح أبيض على تكسيات حجر البازلت بالحائط الساند.', zone: 'Recreation Garden', pin: { x: 21.0, y: 47.8 }, status: 'verified', priority: 'low', contractor: 'Specialist Stone & Marble Subcontractor', inspector: 'م. طارق كمال (EHAF)', note: 'تم الغسيل الحامضي والعزل بالسيليكون.', reply: 'منتهي وجاهز للإغلاق.', day: 11, photoCount: 3, shapeKind: 'diamond' },
  { serial: 'ARC-012', disc: 'arch', sub: 'ألومنيوم وزجاج', title: 'Silicone weather-seal void on skylight transom', desc: 'فراغ بطول 40 سم في سيليكون العزل الجوي للشخشيخة الزجاجية.', zone: 'Ticketing Piazza D13', pin: { x: 76.2, y: 43.0 }, status: 'closed', priority: 'high', contractor: 'Façade & Cladding Subcontractor', inspector: 'م. نادر فؤاد (EHAF)', note: 'تم اختبار رش المياه بعد الحقن بنجاح.', reply: 'مغلق بموافقة استشاري الواجهات.', day: 12, photoCount: 2, shapeKind: 'check_mark' },
  { serial: 'ARC-013', disc: 'arch', sub: 'ستانلس ستيل', title: 'Bollard base flange bolt missing at Piazza west', desc: 'نقص مسمار تثبيت في قاعدة الحاجز المعدني بالجهة الغربية للبلازا.', zone: 'Main Esplanade', pin: { x: 34.8, y: 69.5 }, status: 'open', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. سامح إبراهيم (EHAF)', note: 'استكمال جميع المسامير والوردات الإستانلس.', reply: 'سيتم التثبيت اليوم.', day: 13, photoCount: 4, shapeKind: 'star' },
  { serial: 'ARC-014', disc: 'arch', sub: 'فواصل تمدد', title: 'Floor movement joint silicone torn by trolley', desc: 'تمزق شريط فاصل الحركة المرن نتيجة مرور عربات التشوين.', zone: 'Main Esplanade', pin: { x: 52.7, y: 68.0 }, status: 'reopened', priority: 'high', contractor: 'Orascom Construction (Finishes)', inspector: 'م. أحمد الشريف (EHAF)', note: 'أُعيد فتح الملاحظة مع حماية الفاصل بالخشب.', reply: 'تم حجز فريق الحقن المتخصص.', day: 14, photoCount: 3, shapeKind: 'callout' },
  { serial: 'ARC-015', disc: 'arch', sub: 'تكسيات حجرية', title: 'Obelisk plaza stone bevel edge spalling', desc: 'تفتت خفيف بشطف الحافة الحجرية حول حوض المسلة المعلقة.', zone: 'Obelisk Stone Finish Area', pin: { x: 29.4, y: 24.6 }, status: 'in_progress', priority: 'high', contractor: 'Specialist Stone & Marble Subcontractor', inspector: 'م. طارق كمال (EHAF)', note: 'مراجعة استبدال القطع الركنية المكسورة.', reply: 'جاري تجهيز القطع من الورشة.', day: 15, photoCount: 4, shapeKind: 'cloud' },

  { serial: 'CIV-001', disc: 'civ', sub: 'إنترلوك وبردورات', title: 'Settlement in paver sub-base near MH-14', desc: 'هبوط موضعي بطبقة الأساس أسفل الإنترلوك بجوار مطبق الصرف 14.', zone: 'Main Esplanade', pin: { x: 44.8, y: 72.1 }, status: 'open', priority: 'critical', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'إعادة الدمك واختبار الكثافة الحقلية.', reply: 'تحت الفحص الجيوتقني.', day: 16, photoCount: 4, shapeKind: 'hazard_zone' },
  { serial: 'CIV-002', disc: 'civ', sub: 'إنترلوك وبردورات', title: 'Curbstone hairline cracking at bus terminal', desc: 'شروخ شعرية في عدد 6 بردورات خرسانية مسبقة الصب عند موقف الحافلات.', zone: 'Main Esplanade', pin: { x: 50.5, y: 78.4 }, status: 'open', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'فك واستبدال البردورات التالفة.', reply: 'مجدول للتنفيذ خلال 72 ساعة.', day: 17, photoCount: 3, shapeKind: 'rect' },
  { serial: 'CIV-003', disc: 'civ', sub: 'مطابق وصرف أمطار', title: 'Storm drain grating level 15mm proud', desc: 'ارتفاع جريلية صرف الأمطار 15 مم عن منسوب التشطيب المجاور.', zone: 'Piazza', pin: { x: 41.2, y: 54.0 }, status: 'in_progress', priority: 'high', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'تخفيض الإطار الحديدي ومطابقة الميول.', reply: 'جاري تعديل الشاسيه والمونة.', day: 18, photoCount: 3, shapeKind: 'dimension' },
  { serial: 'CIV-004', disc: 'civ', sub: 'خرسانة وميول', title: 'Concrete ponding along south service apron', desc: 'تجمع مياه أمطار لعدم انضباط ميول الصرف بنسبة 1.5%.', zone: 'Logistics Yard South', pin: { x: 54.0, y: 86.2 }, status: 'open', priority: 'high', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'رفع مناسيب بالسحبة الميكانيكية أو التكسير.', reply: 'تم عمل ميزانية شبكية للمنطقة.', day: 19, photoCount: 2, shapeKind: 'water_area' },
  { serial: 'CIV-005', disc: 'civ', sub: 'عزل مائي', title: 'Bituminous membrane overlap short at planter', desc: 'نقص طول ركوب لفائف العزل البيتوميني عند زاوية الحوض الغربي.', zone: 'Recreation Garden', pin: { x: 24.5, y: 52.0 }, status: 'verified', priority: 'critical', contractor: 'BESIX - ORASCOM JV', inspector: 'م. وليد علام (EHAF)', note: 'تم الفحص والغمر لمدة 48 ساعة دون تسريب.', reply: 'تم الإصلاح وتقديم محضر اختبار.', day: 20, photoCount: 3, shapeKind: 'check_mark' },
  { serial: 'CIV-006', disc: 'civ', sub: 'أسفلت وطرق', title: 'Asphalt binder segregation near coach bay', desc: 'انفصال حبيبي بسطح الأسفلت في حارة انتظار الحافلات السياحية.', zone: 'Logistics Yard South', pin: { x: 47.0, y: 88.5 }, status: 'closed', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'تم الكشط وإعادة الرصف بالمواصفات.', reply: 'معتمد ومغلق.', day: 21, photoCount: 2, shapeKind: 'stamp_badge' },
  { serial: 'CIV-007', disc: 'civ', sub: 'مطابق وصرف أمطار', title: 'Manhole cover rocking under light traffic', desc: 'اهتزاز غطاء المطبق الديكوري MH-09 لعدم وجود جوان الكاوتشوك.', zone: 'Ticketing Piazza D13', pin: { x: 68.4, y: 60.2 }, status: 'in_progress', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'توريد وتركيب جوان EPDM مانع للضوضاء.', reply: 'الجوانات وصلت للمخزن.', day: 22, photoCount: 3, shapeKind: 'circle' },
  { serial: 'CIV-008', disc: 'civ', sub: 'خرسانة وميول', title: 'Honeycombing in concrete planter retaining wall', desc: 'تعشيش خرساني بسيط في واجهة الحائط الساند لحوض الزراعة الشرقي.', zone: 'Sculpture Garden', pin: { x: 16.5, y: 58.0 }, status: 'verified', priority: 'high', contractor: 'BESIX - ORASCOM JV', inspector: 'م. وليد علام (EHAF)', note: 'تم الحقن بمونة غير منكمشة SikaGrout.', reply: 'تمت المعالجة والاعتماد.', day: 23, photoCount: 3, shapeKind: 'ellipse' },
  { serial: 'CIV-009', disc: 'civ', sub: 'إنترلوك وبردورات', title: 'Edge restraint concrete haunching missing', desc: 'نقص الخرسانة الساندة لظهر البردورات عند مخرج الطوارئ.', zone: 'Gate 1 Main Canopy', pin: { x: 36.2, y: 27.0 }, status: 'reopened', priority: 'high', contractor: 'BESIX - ORASCOM JV', inspector: 'م. كريم بدر (EHAF)', note: 'يلزم استكمال الخرسانة بالقطاع الكامل.', reply: 'تم حجز خلاطة صب للقطاع.', day: 24, photoCount: 2, shapeKind: 'cross_mark' },

  { serial: 'MEC-001', disc: 'mech', sub: 'نوافير ومضخات', title: 'Fountain WF-P19A manifold flange dripping', desc: 'تنقيط مياه خفيف عند شفة مجمع ضخ النافورة التفاعلية WF-P19A.', zone: 'Fountain WF-P19A', pin: { x: 23.5, y: 32.6 }, status: 'in_progress', priority: 'high', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. إبراهيم عادل (EHAF)', note: 'تغيير الجوان وتربيط المسامير بعزم متساوٍ.', reply: 'تم تفريغ الخط وجاري تغيير الجوان.', day: 25, photoCount: 4, shapeKind: 'water_area' },
  { serial: 'MEC-002', disc: 'mech', sub: 'نوافير ومضخات', title: 'Fountain WF-P19B nozzle jet alignment off', desc: 'انحراف زاوية رش عدد 3 فوهات في النافورة B عن المخطط التفاعلي.', zone: 'Fountain WF-P19B', pin: { x: 78.2, y: 34.4 }, status: 'open', priority: 'medium', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. إبراهيم عادل (EHAF)', note: 'إعادة المعايرة بالمقياس الزاوي الليزري.', reply: 'تحت الضبط من فني النوافير.', day: 26, photoCount: 3, shapeKind: 'arrow' },
  { serial: 'MEC-003', disc: 'mech', sub: 'شبكات ري', title: 'Irrigation solenoid valve box flooded V-11', desc: 'امتلاء غرفة محابس الري الكهربائي بالمياه نتيجة تسريب بالكوع البلاستيك.', zone: 'Palm Trees Sector T16', pin: { x: 59.5, y: 63.0 }, status: 'open', priority: 'high', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. حسام شوقي (EHAF)', note: 'إصلاح اللحام وعمل فرشة زلط لتصريف الغرفة.', reply: 'سيتم الإصلاح اليوم.', day: 27, photoCount: 3, shapeKind: 'cloud' },
  { serial: 'MEC-004', disc: 'mech', sub: 'صرف ومطابق', title: 'Sump pump float switch tangled in pit S2', desc: 'تشابك عوامة مضخة الغاطس في بيارة التجميع بالمدخل الجنوبي.', zone: 'Logistics Yard South', pin: { x: 61.0, y: 82.8 }, status: 'verified', priority: 'high', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. إبراهيم عادل (EHAF)', note: 'تم تعديل المسار وتجربة التشغيل التلقائي.', reply: 'تعمل بكفاءة حالياً.', day: 28, photoCount: 2, shapeKind: 'check_mark' },
  { serial: 'MEC-005', disc: 'mech', sub: 'تكييف وتهوية', title: 'Ticket hall AHU-02 louver damper stuck', desc: 'توقف محرك خوانق الهواء النقي باللوفر الخارجي لمبنى التذاكر.', zone: 'Ticketing Piazza D13', pin: { x: 75.5, y: 50.8 }, status: 'closed', priority: 'medium', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. حسام شوقي (EHAF)', note: 'تم تغيير المشغل الكهربائي وضبط BMS.', reply: 'مختبر ومغلق.', day: 29, photoCount: 2, shapeKind: 'stamp_badge' },
  { serial: 'MEC-006', disc: 'mech', sub: 'شبكات حريق', title: 'Fire hydrant FH-04 isolation valve stiff', desc: 'صعوبة فتح محبس عزل حنفية الحريق الخارجية رقم 4 بالبلازا.', zone: 'Main Esplanade', pin: { x: 40.5, y: 65.2 }, status: 'open', priority: 'critical', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. إبراهيم عادل (EHAF)', note: 'صيانة وتزييت وصلاحية التشغيل الفوري.', reply: 'جاري المراجعة مع فريق السلامة.', day: 30, photoCount: 3, shapeKind: 'hazard_zone' },
  { serial: 'MEC-007', disc: 'mech', sub: 'شبكات ري', title: 'Pressure gauge missing on drip zone header', desc: 'عدم تركيب عداد قياس الضغط على مجمع خطوط الري بالتنقيط قطاع 5.', zone: 'Recreation Garden', pin: { x: 26.8, y: 42.4 }, status: 'in_progress', priority: 'low', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. حسام شوقي (EHAF)', note: 'تركيب عداد 0-6 بار غلسرين.', reply: 'تحت التركيب.', day: 31, photoCount: 2, shapeKind: 'callout' },

  { serial: 'ELE-001', disc: 'elec', sub: 'كابلات مسارات', title: 'Bollard lighting cable conduit exposed', desc: 'ماسورة كابل الإنارة الديكورية بارزة فوق التربة بدون غطاء خرساني.', zone: 'Piazza', pin: { x: 67.2, y: 35.0 }, status: 'open', priority: 'critical', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. هشام فهمي (EHAF)', note: 'تعميق المسار لعمق 60 سم مع شريط تحذير.', reply: 'تم تحديد المسار للحفر اليدوي.', day: 32, photoCount: 4, shapeKind: 'polyline' },
  { serial: 'ELE-002', disc: 'elec', sub: 'كشافات غاطسة', title: 'In-ground uplight fixture lens condensation', desc: 'تكون بخار ماء داخل عدسة الكشاف الغاطس أسفل المسلة المعلقة.', zone: 'Obelisk Stone Finish Area', pin: { x: 31.0, y: 22.0 }, status: 'open', priority: 'medium', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. هشام فهمي (EHAF)', note: 'استبدال الجلاند والحشية IP68.', reply: 'مطلوب كشاف بديل من المورد.', day: 33, photoCount: 3, shapeKind: 'circle' },
  { serial: 'ELE-003', disc: 'elec', sub: 'لوحات توزيع', title: 'Distribution panel L-04 circuit directory missing', desc: 'عدم تثبيت مخطط وجدول تعريف القواطع باللوحة الكهربائية L-04.', zone: 'Ticketing Piazza D13', pin: { x: 74.0, y: 52.0 }, status: 'in_progress', priority: 'low', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. هشام فهمي (EHAF)', note: 'طباعة وتغليف الجدول المعتمد As-Built.', reply: 'جاري الطباعة في المكتب الفني.', day: 34, photoCount: 2, shapeKind: 'rect' },
  { serial: 'ELE-004', disc: 'elec', sub: 'إنارة ديكورية', title: 'LED ribbon warm-white color mismatch (3000K/4000K)', desc: 'اختلاف درجة حرارة اللون بشريط الليد المخفي بين قطاعي A و B.', zone: 'Piazza', pin: { x: 42.0, y: 49.0 }, status: 'verified', priority: 'medium', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. هشام فهمي (EHAF)', note: 'تم الاستبدال بلفة موحدة 3000K.', reply: 'تم التغيير والاختبار الليلي.', day: 35, photoCount: 3, shapeKind: 'check_mark' },
  { serial: 'ELE-005', disc: 'elec', sub: 'تأريض', title: 'Earthing rod pit cover damaged by forklift', desc: 'كسر غطاء غرفة التأريض الأرضي E-07 بساحة الخدمات الجنوبية.', zone: 'Logistics Yard South', pin: { x: 58.0, y: 85.0 }, status: 'closed', priority: 'high', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. هشام فهمي (EHAF)', note: 'استبدال الغطاء بطراز Heavy Duty D400.', reply: 'مغلق.', day: 36, photoCount: 2, shapeKind: 'stamp_badge' },
  { serial: 'ELE-006', disc: 'elec', sub: 'كشافات غاطسة', title: 'Underwater RGB spotlight DMX flicker WF-P19A', desc: 'وميض غير مستقر في كشافات الإضاءة التحت مائية DMX.', zone: 'Fountain WF-P19A', pin: { x: 25.4, y: 35.8 }, status: 'reopened', priority: 'high', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. محمد علاء (EHAF)', note: 'فحص مقاومة الإنهاء وتزامن وحدة التحكم.', reply: 'فني التحكم يراجع كابلات الإشارة.', day: 37, photoCount: 3, shapeKind: 'double_arrow' },
  { serial: 'ELE-007', disc: 'elec', sub: 'إنارة ديكورية', title: 'Canopy uplight glare shield angle incorrect', desc: 'انحراف حاجب الوهج لكشاف إضاءة المظلة مما يسبب إبهاراً.', zone: 'Gate 1 Main Canopy', pin: { x: 30.2, y: 29.8 }, status: 'open', priority: 'medium', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. محمد علاء (EHAF)', note: 'ضبط زاوية التوجيه على 25 درجة.', reply: 'تحت التنفيذ.', day: 38, photoCount: 2, shapeKind: 'triangle' },
  { serial: 'ELE-008', disc: 'elec', sub: 'تأريض', title: 'Bonding jumper missing on stainless pergola', desc: 'نقص وصلة التأريض الميكانيكية للبرجولة المعدنية الغربية.', zone: 'Sculpture Garden', pin: { x: 15.2, y: 49.4 }, status: 'disputed', priority: 'critical', contractor: 'MEP Consortium (Mechanical/Electrical)', inspector: 'م. هشام فهمي (EHAF)', note: 'حتمية التأريض وفق كود الصواعق.', reply: 'جاري مراجعة الحدود التعاقدية بين المقاولين.', day: 39, photoCount: 3, shapeKind: 'hazard_zone' },

  { serial: 'LAN-001', disc: 'land', sub: 'نخيل وأشجار', title: 'Date palm T16 guy wire tension slack', desc: 'ارتخاء أسلاك الشد المجلفنة لتدعيم النخيل في قطاع T16.', zone: 'Palm Trees Sector T16', pin: { x: 62.8, y: 65.4 }, status: 'open', priority: 'medium', contractor: 'Landscape Specialist Contractor', inspector: 'د. محمود حسن (EHAF)', note: 'إعادة شد الأسلاك وفحص استقامة الجذوع.', reply: 'فريق التدعيم متجه للقطاع.', day: 40, photoCount: 3, shapeKind: 'dimension' },
  { serial: 'LAN-002', disc: 'land', sub: 'أحواض زراعية', title: 'Drip irrigation line punctured near planter 12', desc: 'ثقب بخط التنقيط وتجمع مياه بجوار الحوض الرخامي رقم 12.', zone: 'Piazza', pin: { x: 51.0, y: 58.0 }, status: 'open', priority: 'high', contractor: 'Landscape Specialist Contractor', inspector: 'د. محمود حسن (EHAF)', note: 'استبدال القطاع المثقوب وتنظيف البلاط.', reply: 'تم قفل المحبس لحين التغيير.', day: 41, photoCount: 4, shapeKind: 'cloud' },
  { serial: 'LAN-003', disc: 'land', sub: 'نجيل ومغطيات تربة', title: 'Wilted petunia shrubs require replacement (15 pcs)', desc: 'جفاف عدد 15 شجيرة بيتونيا بالجهة الشمالية لحديقة البلازا.', zone: 'Piazza', pin: { x: 45.0, y: 38.0 }, status: 'in_progress', priority: 'low', contractor: 'Landscape Specialist Contractor', inspector: 'د. محمود حسن (EHAF)', note: 'الاستبدال من المشتل المعتمد ومراجعة برنامج الري.', reply: 'تم توريد الشتلات البديلة.', day: 42, photoCount: 2, shapeKind: 'ellipse' },
  { serial: 'LAN-004', disc: 'land', sub: 'نجيل ومغطيات تربة', title: 'Grass sodding uneven seam alignment', desc: 'فواصل مرئية بين لفائف النجيل الطبيعي تحتاج لدك وتسوية.', zone: 'Palm Trees Sector T16', pin: { x: 66.0, y: 69.0 }, status: 'verified', priority: 'low', contractor: 'Landscape Specialist Contractor', inspector: 'د. محمود حسن (EHAF)', note: 'تمت إضافة رمل زراعي والدك بالرولة.', reply: 'متجانس ومطابق.', day: 43, photoCount: 3, shapeKind: 'check_mark' },
  { serial: 'LAN-005', disc: 'land', sub: 'نخيل وأشجار', title: 'Tree root barrier installed to approved spec', desc: 'فحص واعتماد حواجز الجذور لحماية مسارات الكهرباء والري.', zone: 'Piazza', pin: { x: 35.0, y: 46.0 }, status: 'closed', priority: 'low', contractor: 'Landscape Specialist Contractor', inspector: 'د. محمود حسن (EHAF)', note: 'تم الاعتماد والإغلاق.', reply: 'مغلق.', day: 44, photoCount: 2, shapeKind: 'stamp_badge' },
  { serial: 'LAN-006', disc: 'land', sub: 'زلط وحصى', title: 'Decorative white gravel depth under-spec (30mm)', desc: 'انخفاض سمك طبقة الزلط الديكوري إلى 30 مم بدلاً من 60 مم المعتمدة.', zone: 'Recreation Garden', pin: { x: 20.4, y: 38.5 }, status: 'open', priority: 'medium', contractor: 'Landscape Specialist Contractor', inspector: 'د. محمود حسن (EHAF)', note: 'استكمال الردم مع فرد الجيوتكستايل.', reply: 'جاري توريد كمية إضافية.', day: 45, photoCount: 3, shapeKind: 'area_measure' },

  { serial: 'STR-001', disc: 'struct', sub: 'لحامات وعزم ربط', title: 'Canopy steel bracket bolt torque verification', desc: 'تقديم محضر فحص عزم ربط المسامير عالية المقاومة بمظلة البوابة 1.', zone: 'Gate 1 Main Canopy', pin: { x: 32.4, y: 31.8 }, status: 'reopened', priority: 'critical', contractor: 'BESIX - ORASCOM JV', inspector: 'م. طارق كمال (EHAF)', note: 'إعادة الاختبار بنسبة 100% بحضور الاستشاري.', reply: 'جاري معايرة مفتاح العزم المعتمد.', day: 46, photoCount: 4, shapeKind: 'star' },
  { serial: 'STR-002', disc: 'struct', sub: 'منشآت معدنية', title: 'Intumescent fireproofing coat scratch on truss', desc: 'خدش وتقشر في طلاء الحماية من الحريق على الجمالون المعدني الرئيسي.', zone: 'Gate 1 Main Canopy', pin: { x: 34.0, y: 35.2 }, status: 'open', priority: 'high', contractor: 'BESIX - ORASCOM JV', inspector: 'م. شريف عادل (EHAF)', note: 'قياس السمك DFT بعد الترميم.', reply: 'مقاول الدهانات المتخصصة بالموقع.', day: 47, photoCount: 3, shapeKind: 'diamond' },
  { serial: 'STR-003', disc: 'struct', sub: 'مظلات وبرجولات', title: 'Shade tensile cable turnbuckle lock-nut missing', desc: 'نقص صامولة الأمان في شداد الكابل الفولاذي لمظلة التذاكر.', zone: 'Ticketing Piazza D13', pin: { x: 71.2, y: 41.6 }, status: 'in_progress', priority: 'critical', contractor: 'Façade & Cladding Subcontractor', inspector: 'م. طارق كمال (EHAF)', note: 'تثبيت فوري لصامولة القفل ضد الفك الاهتزازي.', reply: 'تحت التركيب.', day: 48, photoCount: 3, shapeKind: 'centerline' },
  { serial: 'STR-004', disc: 'struct', sub: 'أساسات وقواعد', title: 'Sculpture plinth anchor grout bleed marks', desc: 'فراغات سطحية في جراوت قاعدة التمثال الرئيسية بقطاع المنحوتات.', zone: 'Sculpture Garden', pin: { x: 22.8, y: 66.5 }, status: 'verified', priority: 'medium', contractor: 'BESIX - ORASCOM JV', inspector: 'م. شريف عادل (EHAF)', note: 'تم التنظيف وإعادة الحقن بالمادة المعتمدة.', reply: 'جاهز للإغلاق.', day: 49, photoCount: 2, shapeKind: 'check_mark' },
  { serial: 'STR-005', disc: 'struct', sub: 'لحامات وعزم ربط', title: 'Galvanizing touch-up missing on pergola base', desc: 'عدم تنفيذ دهان الزنك البارد على لحامات قاعدة البرجولة.', zone: 'Fountain WF-P19B', pin: { x: 80.5, y: 38.2 }, status: 'closed', priority: 'low', contractor: 'BESIX - ORASCOM JV', inspector: 'م. شريف عادل (EHAF)', note: 'تم الفحص والاعتماد النهائي.', reply: 'مغلق.', day: 50, photoCount: 3, shapeKind: 'stamp_badge' },
];

const buildSeedAnnotationShape = (
  spec: SeedObsSpec,
  idx: number
): Observation['annotationShape'] => {
  const kind = spec.shapeKind || 'cloud';
  const { x, y } = spec.pin;
  const dx = 3.2;
  const dy = 2.4;
  const strokeColor =
    spec.disc === 'arch' ? '#ea580c'
    : spec.disc === 'civ' ? '#854d0e'
    : spec.disc === 'mech' ? '#0284c7'
    : spec.disc === 'elec' ? '#ca8a04'
    : spec.disc === 'land' ? '#16a34a'
    : '#7c3aed';

  let points: { x: number; y: number }[];
  if (kind === 'polyline' || kind === 'polygon' || kind === 'area_measure') {
    points = [
      { x: Math.max(2, x - dx), y: Math.max(2, y - dy) },
      { x: Math.min(98, x + dx), y: Math.max(2, y - dy * 0.6) },
      { x: Math.min(98, x + dx * 0.7), y: Math.min(98, y + dy) },
      { x: Math.max(2, x - dx * 0.8), y: Math.min(98, y + dy * 0.8) },
    ];
  } else {
    points = [
      { x: Math.max(2, x - dx * 0.85), y: Math.max(2, y - dy * 0.85) },
      { x: Math.min(98, x + dx * 0.85), y: Math.min(98, y + dy * 0.85) },
    ];
  }

  return {
    id: `shape-seed-${idx + 1}`,
    kind,
    points,
    strokeColor,
    fillColor: strokeColor,
    fillOpacity: 0.16,
    strokeWidth: 2.5,
    lineStyle: kind === 'centerline' ? 'dash_dot' : kind === 'hazard_zone' ? 'dashed' : 'solid',
    textContent:
      kind === 'stamp_badge'
        ? 'APPROVED'
        : kind === 'callout'
        ? spec.serial
        : kind === 'dimension'
        ? '3.20 m'
        : undefined,
  };
};

export const INITIAL_OBSERVATIONS: Observation[] = SEED_SPECS.map((spec, idx) => {
  const obsNum = idx + 1;
  const id = `obs-${String(obsNum).padStart(3, '0')}`;
  const createdDate = `2026-10-${String(((idx % 20) + 10)).padStart(2, '0')}`;
  const dueDate = `2026-11-${String(((idx % 22) + 5)).padStart(2, '0')}`;
  const closedAt = spec.status === 'closed' ? `2026-11-${String(((idx % 12) + 8)).padStart(2, '0')}` : undefined;

  const photos: Observation['photos'] = Array.from({ length: spec.photoCount }, (_, pIdx) => {
    const stage: 'before' | 'after' | 'reopen' =
      pIdx === 0
        ? 'before'
        : pIdx === 1
        ? spec.status === 'closed' || spec.status === 'verified'
          ? 'after'
          : 'before'
        : pIdx === 2 && spec.status === 'reopened'
        ? 'reopen'
        : spec.status === 'closed' || spec.status === 'verified' || spec.status === 'in_progress'
        ? 'after'
        : 'before';

    const stageLabel =
      stage === 'after' ? 'بعد التلافي والترميم' : stage === 'reopen' ? 'إعادة فتح الملاحظة' : 'صورة الرصد المبدئي';

    return {
      id: `p-${String(obsNum).padStart(3, '0')}-${pIdx + 1}`,
      originalUrl: pickSitePhotoUrl(idx * 3 + pIdx),
      caption: `${spec.serial} · ${stageLabel} (${pIdx + 1}/${spec.photoCount}) — ${spec.zone}`,
      uploadedAt: `${createdDate} ${String(9 + pIdx).padStart(2, '0')}:15`,
      stage,
    };
  });

  return {
    id,
    serialNumber: spec.serial,
    disciplineId: spec.disc,
    subDiscipline: spec.sub,
    targetModule: 'snaglist',
    title: spec.title,
    description: spec.desc,
    locationZone: spec.zone,
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: spec.pin,
    annotationShape: buildSeedAnnotationShape(spec, idx),
    contractor: spec.contractor,
    status: spec.status,
    priority: spec.priority,
    photos,
    createdAt: createdDate,
    dueDate,
    closedAt,
    inspectorName: spec.inspector,
    inspectorNotes: spec.note,
    contractorResponse: spec.reply,
    ageDays: Math.max(1, 52 - spec.day),
  };
});

import { CONTRACTOR_SCHEDULE_ACTIVITIES } from './contractorScheduleData';

export const INITIAL_PLANNING_ACTIVITIES: PlanningActivity[] = CONTRACTOR_SCHEDULE_ACTIVITIES;
