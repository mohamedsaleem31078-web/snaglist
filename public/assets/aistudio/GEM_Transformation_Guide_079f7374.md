# 🏗️ دليل التحويل الشامل — GEM Site Manager
## تعليمات لـ Google AI Studio لتحويل التطبيق بالكامل

---

> **الهدف:** تحويل التطبيق الحالي ليصبح مطابقاً تماماً لـ GEM Site Manager
> في **كل تفصيلة** من الشكل والألوان والخطوط والمكونات وطريقة العمل.

---

## 📋 الجزء الأول: إعداد المشروع والمكتبات

### 1. `package.json` — المكتبات المطلوبة بالكامل

```json
{
  "name": "gem-site-manager",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "@vitejs/plugin-react": "^6.1.1",
    "docx": "^9.15.4",
    "exceljs": "^4.4.0",
    "firebase": "^13.4.0",
    "html-to-image": "^1.11.13",
    "jspdf": "^4.2.1",
    "jszip": "^3.10.2",
    "lucide-react": "^0.546.0",
    "motion": "^12.23.24",
    "qrcode": "^1.5.4",
    "react": "^19.0.1",
    "react-dom": "^19.0.1",
    "vite": "^8.3.0"
  },
  "devDependencies": {
    "@types/node": "^22.14.0",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "autoprefixer": "^10.4.21",
    "tailwindcss": "^4.3.3",
    "typescript": "^5.5.0",
    "vite-plugin-pwa": "^2.0.0"
  }
}
```

### 2. `vite.config.ts`

```typescript
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'GEM Site Manager — إدارة ملاحظات الموقع',
        short_name: 'GEM الموقع',
        lang: 'ar',
        dir: 'rtl',
        theme_color: '#202733',
        background_color: '#f4f6f9',
        display: 'standalone',
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve('.') },
  },
  server: { hmr: false },
});
```

### 3. `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "paths": { "@/*": ["./*"] }
  },
  "include": ["src"]
}
```

---

## 🎨 الجزء الثاني: نظام التصميم الكامل

### `src/index.css` — نظام الألوان والمتغيرات (انسخ حرفياً)

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

/* ===== نظام الألوان الأساسي ===== */
:root {
  --background: #f4f6f9;
  --canvas: #f4f6f9;
  --surface: #ffffff;
  --card: #ffffff;
  --foreground: #0f172a;
  --muted: #64748b;
  --border: #e2e8f0;
  --input: #cbd5e1;
  --primary: #2563eb;
  --primary-soft: #eff6ff;
  --ring: #2563eb;

  --sidebar: #ffffff;
  --sidebar-foreground: #0f172a;
  --sidebar-muted: #64748b;
  --sidebar-primary: #2563eb;
  --sidebar-accent: #f1f5f9;
  --sidebar-border: #e2e8f0;

  /* ألوان حالة الملاحظات */
  --st-open: #dc2626;
  --st-progress: #d97706;
  --st-verified: #2563eb;
  --st-closed: #059669;
  --st-disputed: #64748b;
  --st-reopened: #ea580c;

  /* متغيرات GEM الأساسية */
  --gem-accent: #2563eb;
  --gem-accent-hover: #1d4ed8;
  --gem-accent-soft: #eff6ff;
  --gem-canvas: #f4f6f9;
  --gem-surface: #ffffff;
  --gem-surface-subtle: #f8fafc;
  --gem-border: #e2e8f0;
  --gem-sidebar: #ffffff;
  --gem-sidebar-border: #e2e8f0;
  --gem-font-family: 'IBM Plex Sans Arabic', 'Plus Jakarta Sans', system-ui, sans-serif;
  --gem-font-scale: 1;
  --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.03);
  --shadow-pop: 0 16px 36px -12px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06);
}

/* ===== ثيم Indigo (الافتراضي) ===== */
:root[data-accent="indigo"] {
  --gem-accent: #2563eb;
  --gem-accent-hover: #1d4ed8;
  --gem-accent-soft: #eff6ff;
}

/* ===== الوضع الداكن ===== */
html.dark body {
  --gem-canvas: #090d16;
  --gem-surface: #0f1623;
  --gem-surface-subtle: #161f30;
  --gem-border: #1e293b;
  --gem-sidebar: #0b0f17;
  --gem-sidebar-border: #1e293b;
  --background: #090d16;
  --canvas: #090d16;
  --surface: #0f1623;
  --card: #0f1623;
  --foreground: #f1f5f9;
  --muted: #94a3b8;
  --border: #1e293b;
  --input: #334155;
  background-color: #090d16;
  color: #f1f5f9;
}

/* ===== ثيم Slate Navy ===== */
html.theme-slate_navy body {
  --gem-canvas: #f1f5f9;
  --gem-surface: #ffffff;
  --gem-border: #cbd5e1;
  --background: #f1f5f9;
  --foreground: #0f172a;
  background-color: #f1f5f9;
  color: #0f172a;
}

/* ===== القاعدة ===== */
@layer base {
  html {
    font-size: calc(16px * var(--gem-font-scale, 1));
  }
  body {
    font-family: var(--gem-font-family);
    color: var(--foreground);
    background-color: var(--gem-canvas);
    transition: background-color 160ms ease, color 160ms ease;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    -webkit-tap-highlight-color: transparent;
  }
}

/* ===== خطوط الكود ===== */
.font-code, .font-mono {
  font-family: 'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}

/* ===== بطاقات السطح ===== */
.card-surface, .enterprise-surface {
  background-color: var(--gem-surface);
  border: 1px solid var(--gem-border);
  border-radius: 0.5rem;
  box-shadow: var(--shadow-card);
}

/* ===== شبكة المخطط ===== */
.drawing-grid {
  background-color: #f8fafc;
  background-image:
    linear-gradient(to right, rgba(148, 163, 184, 0.14) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(148, 163, 184, 0.14) 1px, transparent 1px);
  background-size: 24px 24px;
}
html.dark .drawing-grid {
  background-color: #090d16;
  background-image:
    linear-gradient(to right, rgba(148, 163, 184, 0.08) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(148, 163, 184, 0.08) 1px, transparent 1px);
}

/* ===== رقاقة الحالة ===== */
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.125rem 0.45rem;
  border-radius: 0.25rem;
  font-size: 0.72rem;
  font-weight: 500;
  line-height: 1.35;
  background-color: color-mix(in srgb, var(--chip, #64748b) 10%, transparent);
  color: var(--chip, #475569);
  border: 1px solid color-mix(in srgb, var(--chip, #64748b) 22%, transparent);
  white-space: nowrap;
}

.gem-accent-bg { background-color: var(--gem-accent); }
.gem-accent-bg:hover { background-color: var(--gem-accent-hover); }
.gem-accent-text { color: var(--gem-accent); }

/* ===== شريط التمرير المخصص ===== */
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }
html.dark ::-webkit-scrollbar-thumb { background: #334155; }
::-webkit-scrollbar-thumb:hover { background: #94a3b8; }

/* ===== مناطق آمنة للموبايل ===== */
.pb-safe { padding-bottom: env(safe-area-inset-bottom, 0px); }

/* ===== قواعد الطباعة ===== */
@media print {
  @page {
    margin: 10mm 8mm 14mm 8mm;
    size: A4 portrait;
  }
  body { background: white !important; color: black !important; }
  header, nav, .no-print, button:not(.print-keep) { display: none !important; }
  .print-only { display: block !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}
.print-only { display: none; }
```

---

## 🗂️ الجزء الثالث: أنواع البيانات الكاملة

### `src/types/index.ts` — انسخ هذا بالكامل

```typescript
export type ObservationStatus =
  | 'open'
  | 'in_progress'
  | 'verified'
  | 'reopened'
  | 'closed'
  | 'disputed'
  | 'distributed';

export type ObservationPriority = 'critical' | 'high' | 'medium' | 'low';

export type AppTabId =
  | 'dashboard'
  | 'plan'
  | 'table'
  | 'gallery'
  | 'mobile_field'
  | 'settings';

export interface Discipline {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  color: string;
  bgLight: string;
  border: string;
  icon: string;
  currentSequence: number;
}

export interface PhotoAnnotation {
  id: string;
  originalUrl: string;
  annotatedUrl?: string;
  markedUpUrl?: string;
  caption?: string;
  uploadedAt: string;
  stage?: 'before' | 'after' | 'reopen';
}

export interface ObservationComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface Observation {
  id: string;
  serialNumber: string;
  disciplineId: string;
  subDiscipline?: string;
  title: string;
  description: string;
  locationZone: string;
  drawingReference?: string;
  pin: { x: number; y: number };
  contractor?: string;
  status: ObservationStatus;
  priority?: ObservationPriority;
  tags?: string[];
  comments?: ObservationComment[];
  photos: PhotoAnnotation[];
  createdAt: string;
  dueDate?: string;
  closedAt?: string;
  inspectorName?: string;
  updatedAt?: string;
  syncStatus?: 'local_only' | 'pending_sync' | 'synced';
  revision?: number;
}

export interface DailyPhoto {
  id: string;
  url: string;
  date: string;
  time: string;
  zone: string;
  disciplineId?: string;
  caption?: string;
  keywords?: string[];
  linkedObservationId?: string;
  linkedSerialNumber?: string;
  updatedAt?: string;
  syncStatus?: 'local_only' | 'pending_sync' | 'synced';
}

export interface ProjectMetadata {
  projectNameAr: string;
  projectNameEn: string;
  drawingNumber: string;
  drawingTitle?: string;
  scale?: string;
  date?: string;
  client?: string;
  consultant?: string;
  contractor?: string;
  blueprintUrl?: string;
  logoUrl?: string;
}

export interface SystemSettings {
  theme: 'light' | 'dark' | 'slate_navy';
  accentColor: 'indigo' | 'emerald' | 'amber' | 'crimson';
  language: 'ar' | 'en';
  fontFamily: 'ibm' | 'cairo' | 'tajawal' | 'almarai';
  fontSizeScale: 'sm' | 'md' | 'lg';
  userName?: string;
  customLocations: string[];
  columnVisibility: Record<string, boolean>;
  pinStyle?: {
    shape: string;
    size: string;
    showLabels: boolean;
  };
}

export interface ToolbarConfig {
  showNewSnag: boolean;
  showPrint: boolean;
  showExcel: boolean;
  showGallery: boolean;
  showAiAssistant: boolean;
  showDownload: boolean;
  showUndo: boolean;
}
```

---

## 🏗️ الجزء الرابع: بيانات المشروع الأولية

### `src/data/initialData.ts`

```typescript
import type { Discipline, Observation, ProjectMetadata, SystemSettings } from '../types';

export const INITIAL_PROJECT: ProjectMetadata = {
  projectNameAr: 'مشروع المتحف المصري الكبير - الجيزة',
  projectNameEn: 'GEM Construction Management',
  drawingNumber: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
  drawingTitle: 'Piazza + Ticketing Piazza LAYOUT - KEY SECTIONS',
  scale: '1:400 @ A0',
  date: '2026-11-10',
  client: 'وزارة السياحة والآثار - المجلس الأعلى للآثار',
  consultant: 'EHAF Consulting Engineers',
  contractor: 'BESIX - ORASCOM Joint Venture',
  blueprintUrl: '',
  logoUrl: '',
};

export const INITIAL_DISCIPLINES: Discipline[] = [
  {
    id: 'arch',
    code: 'ARC',
    nameAr: 'معماري',
    nameEn: 'Architecture',
    color: '#8b5cf6',
    bgLight: '#f5f3ff',
    border: '#ddd6fe',
    icon: '🏛️',
    currentSequence: 7,
  },
  {
    id: 'civ',
    code: 'CIV',
    nameAr: 'مدني',
    nameEn: 'Civil',
    color: '#f59e0b',
    bgLight: '#fffbeb',
    border: '#fde68a',
    icon: '🏗️',
    currentSequence: 5,
  },
  {
    id: 'mech',
    code: 'MEC',
    nameAr: 'ميكانيكا',
    nameEn: 'Mechanical',
    color: '#06b6d4',
    bgLight: '#ecfeff',
    border: '#a5f3fc',
    icon: '⚙️',
    currentSequence: 4,
  },
  {
    id: 'elec',
    code: 'ELE',
    nameAr: 'كهرباء',
    nameEn: 'Electrical',
    color: '#eab308',
    bgLight: '#fefce8',
    border: '#fef08a',
    icon: '⚡',
    currentSequence: 5,
  },
  {
    id: 'land',
    code: 'LAN',
    nameAr: 'تنسيق مواقع',
    nameEn: 'Landscape',
    color: '#16a34a',
    bgLight: '#f0fdf4',
    border: '#bbf7d0',
    icon: '🌿',
    currentSequence: 5,
  },
  {
    id: 'struct',
    code: 'STR',
    nameAr: 'إنشائي',
    nameEn: 'Structural',
    color: '#dc2626',
    bgLight: '#fef2f2',
    border: '#fecaca',
    icon: '🔩',
    currentSequence: 1,
  },
];

export const INITIAL_SYSTEM_SETTINGS: SystemSettings = {
  theme: 'light',
  accentColor: 'indigo',
  language: 'ar',
  fontFamily: 'ibm',
  fontSizeScale: 'md',
  customLocations: [
    'Piazza',
    'Recreation Garden',
    'Sculpture Garden',
    'Ticketing Piazza D13',
    'Main Esplanade',
    'Fountain WF-P19A',
    'Obelisk Stone Finish Area',
    'Gate 1 Main Canopy',
    'Palm Trees Sector T16',
    'Logistics Yard South',
  ],
  columnVisibility: {
    serial: true,
    discipline: true,
    subDiscipline: true,
    location: true,
    description: true,
    photos: true,
    status: true,
    createdAt: true,
    closedAt: true,
    actions: true,
  },
};

export const INITIAL_OBSERVATIONS: Observation[] = [
  {
    id: 'obs-001',
    serialNumber: 'ARC-001',
    disciplineId: 'arch',
    subDiscipline: 'رخام وتريستا',
    title: 'Triesta marble tile lippage exceeds 2mm',
    description: 'فجوة بين بلاطات الرخام تتجاوز المعيار الهندسي المقبول 2مم في منطقة الميدان الرئيسي',
    locationZone: 'Piazza',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 55.4, y: 42.3 },
    contractor: 'Orascom Construction (Finishes)',
    status: 'open',
    priority: 'high',
    photos: [],
    createdAt: '2026-11-08',
    dueDate: '2026-11-14',
    inspectorName: 'م. أحمد السيد (EHAF)',
    ageDays: 2,
  },
  {
    id: 'obs-002',
    serialNumber: 'ARC-002',
    disciplineId: 'arch',
    subDiscipline: 'ستانلس ستيل',
    title: 'Stainless steel handrail weld mark visible',
    description: 'ظهور آثار اللحام على درابزون الستانلس ستيل في منطقة المدرج الخارجي',
    locationZone: 'Main Esplanade',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 38.1, y: 65.2 },
    contractor: 'Façade & Cladding Subcontractor',
    status: 'in_progress',
    priority: 'medium',
    photos: [],
    createdAt: '2026-11-07',
    dueDate: '2026-11-15',
    inspectorName: 'م. أحمد السيد (EHAF)',
  },
  {
    id: 'obs-003',
    serialNumber: 'ARC-003',
    disciplineId: 'arch',
    title: 'Expansion joint sealant color mismatch',
    description: 'عدم تطابق لون الماستيك في فاصل التمدد مع لون الرخام المحيط',
    locationZone: 'Ticketing Piazza D13',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 71.5, y: 55.0 },
    contractor: 'Specialist Stone & Marble Subcontractor',
    status: 'verified',
    priority: 'low',
    photos: [],
    createdAt: '2026-11-05',
    dueDate: '2026-11-12',
    inspectorName: 'م. أحمد السيد (EHAF)',
  },
  {
    id: 'obs-004',
    serialNumber: 'ARC-004',
    disciplineId: 'arch',
    title: 'Aluminium cladding panel misaligned',
    description: 'خروج لوح الألومنيوم عن محوره الرأسي بمقدار 3مم أعلى مدخل التذاكر',
    locationZone: 'Gate 1 Main Canopy',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 29.0, y: 28.5 },
    contractor: 'Façade & Cladding Subcontractor',
    status: 'closed',
    priority: 'medium',
    photos: [],
    createdAt: '2026-10-28',
    dueDate: '2026-11-04',
    closedAt: '2026-11-03',
    inspectorName: 'م. أحمد السيد (EHAF)',
  },
  {
    id: 'obs-005',
    serialNumber: 'CIV-001',
    disciplineId: 'civ',
    title: 'Concrete kerb surface honeycombing',
    description: 'وجود أماكن مفككة وفجوات في سطح حجر البردورة الخرسانية على امتداد 4م',
    locationZone: 'Piazza',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 48.2, y: 71.4 },
    contractor: 'BESIX - ORASCOM JV',
    status: 'open',
    priority: 'high',
    photos: [],
    createdAt: '2026-11-09',
    dueDate: '2026-11-13',
    inspectorName: 'م. محمد علي (EHAF)',
  },
  {
    id: 'obs-006',
    serialNumber: 'CIV-002',
    disciplineId: 'civ',
    title: 'Interlock paving level variance 5mm',
    description: 'تفاوت في مستوى سطح الإنترلوك يصل إلى 5مم في منطقة ممر الأوبليسك',
    locationZone: 'Obelisk Stone Finish Area',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 24.0, y: 38.0 },
    contractor: 'BESIX - ORASCOM JV',
    status: 'in_progress',
    priority: 'medium',
    photos: [],
    createdAt: '2026-11-06',
    dueDate: '2026-11-14',
    inspectorName: 'م. محمد علي (EHAF)',
  },
  {
    id: 'obs-007',
    serialNumber: 'MEC-001',
    disciplineId: 'mech',
    title: 'Fountain pump P19A pressure drop below spec',
    description: 'ضغط مضخة النافورة P19A أقل من المعدل التصميمي المحدد في جدول المضخات',
    locationZone: 'Fountain WF-P19A',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 60.0, y: 44.0 },
    contractor: 'MEP Consortium (Mechanical/Electrical)',
    status: 'open',
    priority: 'critical',
    photos: [],
    createdAt: '2026-11-08',
    dueDate: '2026-11-11',
    inspectorName: 'م. هشام فهمي (EHAF)',
  },
  {
    id: 'obs-008',
    serialNumber: 'ELE-001',
    disciplineId: 'elec',
    title: 'Decorative lighting cable conduit exposed',
    description: 'ظهور مسار أنبوبة الكابلات بشكل مكشوف أسفل الجدار الزجاجي للأتريوم',
    locationZone: 'Piazza',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 67.2, y: 35.0 },
    contractor: 'MEP Consortium (Mechanical/Electrical)',
    status: 'open',
    priority: 'critical',
    photos: [],
    createdAt: '2026-11-05',
    dueDate: '2026-11-08',
    inspectorName: 'م. هشام فهمي (EHAF)',
  },
  {
    id: 'obs-009',
    serialNumber: 'LAN-001',
    disciplineId: 'land',
    subDiscipline: 'نخيل وأشجار',
    title: 'Date palm T16 guy wire tension slack',
    description: 'ارتخاء أسلاك الشد المجلفنة لتدعيم أشجار النخيل في قطاع T16',
    locationZone: 'Palm Trees Sector T16',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 62.8, y: 65.4 },
    contractor: 'Landscape Specialist Contractor',
    status: 'open',
    priority: 'medium',
    photos: [],
    createdAt: '2026-11-06',
    dueDate: '2026-11-13',
    inspectorName: 'د. محمود حسن (EHAF)',
  },
  {
    id: 'obs-010',
    serialNumber: 'STR-001',
    disciplineId: 'struct',
    title: 'Canopy steel bracket bolt torque verification',
    description: 'مطلوب تقديم محضر فحص عزم ربط المسامير عالي المقاومة للمظلة الفولاذية',
    locationZone: 'Gate 1 Main Canopy',
    drawingReference: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    pin: { x: 32.4, y: 31.8 },
    contractor: 'BESIX - ORASCOM JV',
    status: 'reopened',
    priority: 'critical',
    photos: [],
    createdAt: '2026-11-01',
    dueDate: '2026-11-07',
    inspectorName: 'م. طارق كمال (EHAF)',
  },
];
```

---

## 🧩 الجزء الخامس: المكونات الأساسية

### `src/utils/helpers.ts` — الدوال المساعدة الأساسية

```typescript
import type { Discipline, Observation, ObservationStatus } from '../types';

export const STORAGE_KEYS = {
  PROJECT: 'gem_project_v6',
  DISCIPLINES: 'gem_disciplines_v6',
  OBSERVATIONS: 'gem_observations_v6',
  DAILY_PHOTOS: 'gem_daily_photos_v6',
  SETTINGS: 'gem_system_settings_v6',
};

export function generateNextSerial(code: string, observations: Observation[]): string {
  const prefix = code.toUpperCase();
  const existing = observations
    .map((o) => o.serialNumber)
    .filter((s) => s.startsWith(prefix + '-'))
    .map((s) => parseInt(s.split('-')[1] || '0', 10))
    .filter((n) => !isNaN(n));
  const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
  return `${prefix}-${String(next).padStart(3, '0')}`;
}

export function createUuid(): string {
  return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function getStatusLabel(status: ObservationStatus, lang: 'ar' | 'en'): string {
  const labels: Record<ObservationStatus, { ar: string; en: string }> = {
    open: { ar: 'مفتوح', en: 'Open' },
    in_progress: { ar: 'قيد التنفيذ', en: 'In Progress' },
    verified: { ar: 'تم التحقق', en: 'Verified' },
    closed: { ar: 'مغلق', en: 'Closed' },
    reopened: { ar: 'أعيد فتحه', en: 'Reopened' },
    disputed: { ar: 'متنازع عليه', en: 'Disputed' },
    distributed: { ar: 'موزّع', en: 'Distributed' },
  };
  return labels[status]?.[lang] ?? status;
}

export function getStatusColor(status: ObservationStatus): string {
  const colors: Record<ObservationStatus, string> = {
    open: '#dc2626',
    in_progress: '#d97706',
    verified: '#2563eb',
    closed: '#059669',
    reopened: '#ea580c',
    disputed: '#64748b',
    distributed: '#7c3aed',
  };
  return colors[status] ?? '#64748b';
}

export function getStatusBg(status: ObservationStatus): string {
  const bgs: Record<ObservationStatus, string> = {
    open: '#fef2f2',
    in_progress: '#fffbeb',
    verified: '#eff6ff',
    closed: '#f0fdf4',
    reopened: '#fff7ed',
    disputed: '#f8fafc',
    distributed: '#f5f3ff',
  };
  return bgs[status] ?? '#f8fafc';
}

export function getDisciplineById(disciplines: Discipline[], id: string): Discipline | undefined {
  return disciplines.find((d) => d.id === id);
}

export function saveToLocalStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota exceeded
  }
}

export function loadFromLocalStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
```

---

## 🖼️ الجزء السادس: المكونات الرئيسية — انسخ كل واحد في ملفه

### `src/components/WorkspaceSidebar.tsx`
*(انسخ المكوّن من الكود المصدري مباشرةً — الملف: `src/components/WorkspaceSidebar.tsx`)*

**أهم مواصفات القائمة الجانبية:**
- عرض موسّع: `w-[244px]`
- عرض مطوي (Rail): `w-[64px]`
- لون الخلفية: `bg-white dark:bg-[#0B0F17]`
- حد: `border-e border-slate-200 dark:border-slate-800`
- الأيتام النشطة: `bg-blue-50 dark:bg-blue-950/45 text-blue-700 dark:text-blue-300 border border-blue-200/80`
- الأيتام الغير نشطة: `text-slate-600 dark:text-slate-400 hover:bg-slate-100/80`
- رأس القائمة: `h-14 border-b` مع لوجو المشروع
- تذييل القائمة: زر الإعدادات + رقم المخطط

**عناصر القائمة بالترتيب:**
1. لوحة التحكم — `LayoutDashboard`
2. المخطط التفاعلي — `Map`
3. السناج ليست — `CheckSquare` (مع عداد المفتوحة)
4. معرض الصور — `Camera` (مع عداد الصور)
5. **فاصل بعنوان "العمل الميداني"**
6. تطبيق الموبايل الميداني — `Smartphone`
7. **تذييل:** الإعدادات — `Settings`

---

### `src/components/Header.tsx`
*(انسخ من الكود المصدري)*

**مواصفات الهيدر:**
- `sticky top-0 z-30`
- `bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-sm`
- `border-b border-slate-200 dark:border-slate-800`
- ارتفاع: `h-14`
- يسار: Breadcrumb (القسم / الصفحة الحالية)
- يمين بالترتيب:
  - 🔍 زر البحث الشامل + اختصار `⌘K`
  - ☁️ زر مزامنة السحابة (Split Button)
  - ➕ زر "ملاحظة جديدة" (أزرق)
  - 🔧 أزرار الأدوات (Print, Excel, AI, Download, Undo/Redo)
  - 🌐 تبديل اللغة AR/EN
  - 👤 قائمة المستخدم (مع أفاتار بالأحرف الأولى)

---

## 🎛️ الجزء السابع: `src/components/DashboardView.tsx`

**البنية البصرية للـ Dashboard:**

```
┌─────────────────────────────────────────────────────┐
│  WorkspaceSubBar (شريط الفلاتر والبحث)             │
├─────────────────────────────────────────────────────┤
│  بطاقات KPI (4 بطاقات في صف)                       │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │
│  │ إجمالي  │ │مفتوح+   │ │قيد التنفذ│ │مغلق   │ │
│  │  21     │ │  7 (33%)│ │ 3 (14%) │ │10(48%)│ │
│  └──────────┘ └──────────┘ └──────────┘ └────────┘ │
├─────────────────────────────────────────────────────┤
│  ┌─────────────────────┐  ┌───────────────────────┐ │
│  │  مخطط دائري (Donut)│  │  مصفوفة التخصصات    │ │
│  │  توزيع الحالات     │  │  (جدول مع شريط %)   │ │
│  └─────────────────────┘  └───────────────────────┘ │
├─────────────────────────────────────────────────────┤
│  ┌─────────────────────┐  ┌───────────────────────┐ │
│  │  مخطط الاتجاه      │  │  أحدث الملاحظات      │ │
│  │  (Trend Line Chart) │  │  (بطاقات مع أزرار)  │ │
│  └─────────────────────┘  └───────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

**الأرقام في بطاقات KPI:**
- خط كبير جداً: `text-3xl font-bold`
- وصف صغير: `text-xs text-slate-500`
- نسبة مئوية: `text-sm font-semibold`
- الحد السفلي ملون حسب النوع

**الألوان:**
- مفتوح: أحمر `#dc2626`
- قيد التنفيذ: برتقالي `#d97706`
- تم التحقق: أزرق `#2563eb`
- مغلق: أخضر `#059669`
- أعيد فتحه: برتقالي داكن `#ea580c`
- متنازع عليه: رمادي `#64748b`

**مخطط Donut SVG (بدون مكتبة خارجية):**
```typescript
// ارسم دائرة SVG يدوية بالمعادلة:
// circumference = 2 * Math.PI * r   حيث r = 54
// offset = circumference - (percentage / 100) * circumference
// strokeDasharray={circumference} strokeDashoffset={offset}
```

---

## 📊 الجزء الثامن: `src/components/ObservationsTableView.tsx`

**بنية الجدول:**

```
┌─────────────────────────────────────────────────────────┐
│  WorkspaceSubBar + فلاتر التخصص والحالة + بحث          │
├──────┬──────────┬────────────┬──────┬──────┬────────────┤
│  #   │ السيريال │  التخصص   │ المنطقة│الحالة│  إجراءات │
├──────┼──────────┼────────────┼──────┼──────┼────────────┤
│  1   │ ARC-001  │ ● معماري  │Piazza│🔴فتوح│ 📝 ✏️ 🗑️ │
│  2   │ CIV-001  │ ● مدني    │Piazza│🟡تنفيذ│ 📝 ✏️ 🗑️ │
└──────┴──────────┴────────────┴──────┴──────┴────────────┘
```

**مواصفات الجدول:**
- `table-fixed w-full text-sm`
- رأس الجدول: `bg-slate-50/80 dark:bg-slate-900/60`
- صفوف متناوبة: `hover:bg-slate-50/60 dark:hover:bg-slate-800/40`
- رقاقة التخصص: نقطة ملونة + اسم
- رقاقة الحالة: `status-chip` مع لون ديناميكي
- الإجراءات: أيقونات صغيرة `w-7 h-7` تظهر عند hover

---

## 🗺️ الجزء التاسع: `src/components/InteractivePlanView.tsx`

**بنية مشاهد المخطط:**

```
┌─────────────────────────────────────────────────────┐
│  شريط أدوات المخطط (SVG Tools Toolbar)              │
│  [PIN] [RECT] [CIRCLE] [ARROW] | [ZOOM+] [ZOOM-]   │
├─────────────────────────────────────────────────────┤
│                                                     │
│           صورة المخطط (blueprint)                   │
│    ● ARC-001  ◉ CIV-001   ⊕ ELE-001               │
│         (نقاط الملاحظات القابلة للنقر)              │
│                                                     │
├─────────────────────────────────────────────────────┤
│  لوحة الفلاتر (يمين أو شمال حسب اللغة)             │
│  فلتر التخصص / الحالة / المنطقة                    │
└─────────────────────────────────────────────────────┘
```

**مواصفات الـ Pins:**
- دائرة صغيرة بلون التخصص `w-4 h-4`
- عند Hover: بالون صغير بالرقم التسلسلي
- عند النقر: يفتح `ObservationDetailModal`
- تُضاف عند النقر على المخطط: تفتح `ObservationModal`

---

## 📱 الجزء العاشر: `src/components/MobileFieldView.tsx`

**الواجهة الميدانية (شاشة كاملة داكنة):**

```
┌──────────────────────────┐
│  🏗️ GEM Site Snagging   │
│  Piazza — GPS: Active    │
├──────────────────────────┤
│                          │
│    [📷 التقاط صورة]      │
│                          │
│    [🎙️ تسجيل صوتي]       │
│                          │
│    [✍️ إدخال يدوي]        │
│                          │
├──────────────────────────┤
│  آخر التقاط:             │
│  ARC-001 | Piazza        │
│  منذ 3 دقائق             │
├──────────────────────────┤
│ ☁️ 3 معلق  🔄 مزامنة    │
└──────────────────────────┘
```

---

## 🖼️ الجزء الحادي عشر: `src/components/ObservationModal.tsx`

**نموذج إضافة/تعديل ملاحظة:**

```
┌────────────────────────────────────────────┐
│  إضافة ملاحظة جديدة          [X إغلاق]    │
├────────────────────────────────────────────┤
│  التخصص: [ARC ▼]  السيريال: ARC-022      │
│  العنوان: [__________________________]    │
│  الوصف:   [__________________________ ]   │
│           [__________________________]    │
│  المنطقة: [Piazza ▼]                     │
│  الحالة:  [مفتوح ▼]  الأولوية: [عالي ▼] │
│  المقاول: [BESIX - ORASCOM JV ▼]         │
├────────────────────────────────────────────┤
│  الصور: [+ إضافة صورة]                   │
│  ┌────┐ ┌────┐                            │
│  │ 📷 │ │ 📷 │                            │
│  └────┘ └────┘                            │
├────────────────────────────────────────────┤
│           [إلغاء]  [💾 حفظ الملاحظة]      │
└────────────────────────────────────────────┘
```

---

## ⚙️ الجزء الثاني عشر: `src/components/SettingsView.tsx`

**أقسام الإعدادات (Tabs على اليسار):**
1. **المشروع** — اسم المشروع AR/EN، رقم المخطط، اللوجو، المقاول
2. **المظهر** — الثيم (فاتح/داكن/كحلي)، لون التمييز، الخط، حجم الخط
3. **التخصصات** — جدول التخصصات مع إضافة/حذف
4. **المواقع** — قائمة المواقع المخصصة
5. **الطباعة** — إعدادات الطباعة والتصدير الافتراضية
6. **المزامنة** — إعدادات Firebase وحساب Google
7. **النسخ الاحتياطي** — تصدير/استيراد JSON

---

## 🗃️ الجزء الثالث عشر: `src/components/DailyPhotoGallery.tsx`

**معرض الصور اليومية:**

```
┌─────────────────────────────────────────────────────┐
│  فلتر التاريخ | التخصص | المنطقة  [+ إضافة صورة]  │
├─────────────────────────────────────────────────────┤
│  2026-11-10 — Piazza                               │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐           │
│  │  صورة 1  │ │  صورة 2  │ │  صورة 3  │           │
│  │  ARC-001 │ │ Piazza   │ │  09:30   │           │
│  └──────────┘ └──────────┘ └──────────┘           │
└─────────────────────────────────────────────────────┘
```

---

## 🔄 الجزء الرابع عشر: `src/App.tsx` — الهيكل الرئيسي

```typescript
// الهيكل الكامل لـ App.tsx
// 1. تحميل البيانات من localStorage عند الاقلاع
// 2. حفظ البيانات في localStorage عند كل تغيير (useEffect)
// 3. إدارة التنقل بين التبويبات (activeTab state)
// 4. تطبيق الثيم والخط ديناميكياً على <html>
// 5. تاريخ Undo/Redo (historyStack, historyIndex)
// 6. إدارة المودالات (observation modal, detail modal, print modal)

export default function App() {
  // --- State Management ---
  const [project, setProject] = useState(loadFromLocalStorage(STORAGE_KEYS.PROJECT, INITIAL_PROJECT));
  const [disciplines, setDisciplines] = useState(loadFromLocalStorage(STORAGE_KEYS.DISCIPLINES, INITIAL_DISCIPLINES));
  const [observations, setObservations] = useState(loadFromLocalStorage(STORAGE_KEYS.OBSERVATIONS, INITIAL_OBSERVATIONS));
  const [dailyPhotos, setDailyPhotos] = useState(loadFromLocalStorage(STORAGE_KEYS.DAILY_PHOTOS, []));
  const [systemSettings, setSystemSettings] = useState(loadFromLocalStorage(STORAGE_KEYS.SETTINGS, INITIAL_SYSTEM_SETTINGS));
  const [activeTab, setActiveTab] = useState<AppTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // --- Modal States ---
  const [isObservationModalOpen, setIsObservationModalOpen] = useState(false);
  const [editingObservation, setEditingObservation] = useState<Observation | null>(null);
  const [selectedDetailObservation, setSelectedDetailObservation] = useState<Observation | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // --- تطبيق الثيم ---
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-slate_navy', 'theme-light');
    if (systemSettings.theme === 'dark') root.classList.add('dark');
    else if (systemSettings.theme === 'slate_navy') root.classList.add('theme-slate_navy');
    root.setAttribute('data-accent', systemSettings.accentColor || 'indigo');

    const fontMap = {
      ibm: "'IBM Plex Sans Arabic', 'Plus Jakarta Sans', system-ui, sans-serif",
      cairo: "'Cairo', system-ui, sans-serif",
      tajawal: "'Tajawal', system-ui, sans-serif",
      almarai: "'Almarai', system-ui, sans-serif",
    };
    root.style.setProperty('--gem-font-family', fontMap[systemSettings.fontFamily || 'ibm']);

    const scaleMap = { sm: '0.92', md: '1', lg: '1.1' };
    root.style.setProperty('--gem-font-scale', scaleMap[systemSettings.fontSizeScale || 'md'] || '1');
  }, [systemSettings.theme, systemSettings.accentColor, systemSettings.fontFamily, systemSettings.fontSizeScale]);

  // --- حفظ تلقائي ---
  useEffect(() => {
    saveToLocalStorage(STORAGE_KEYS.PROJECT, project);
    saveToLocalStorage(STORAGE_KEYS.DISCIPLINES, disciplines);
    saveToLocalStorage(STORAGE_KEYS.OBSERVATIONS, observations);
    saveToLocalStorage(STORAGE_KEYS.DAILY_PHOTOS, dailyPhotos);
    saveToLocalStorage(STORAGE_KEYS.SETTINGS, systemSettings);
  }, [project, disciplines, observations, dailyPhotos, systemSettings]);

  const isAr = systemSettings.language === 'ar';

  return (
    <div
      className={`min-h-screen flex flex-col font-sans selection:bg-blue-600 selection:text-white`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-1 min-h-screen w-full">
        {/* القائمة الجانبية */}
        <WorkspaceSidebar
          project={project}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          language={systemSettings.language}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(c => !c)}
          mobileDrawerOpen={mobileSidebarOpen}
          onCloseMobileDrawer={() => setMobileSidebarOpen(false)}
          counts={{ openSnags: observations.filter(o => o.status !== 'closed').length }}
        />

        <div className="flex-1 flex flex-col min-w-0">
          {/* الهيدر */}
          <Header
            project={project}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onOpenNewObservation={() => { setEditingObservation(null); setIsObservationModalOpen(true); }}
            language={systemSettings.language}
            onToggleLanguage={() => setSystemSettings(p => ({ ...p, language: p.language === 'ar' ? 'en' : 'ar' }))}
            onToggleMobileDrawer={() => setMobileSidebarOpen(o => !o)}
            onToggleSidebarCollapse={() => setSidebarCollapsed(c => !c)}
          />

          {/* المحتوى الرئيسي */}
          <main className="flex-1 flex flex-col min-w-0 w-full pb-16 lg:pb-0">
            {activeTab === 'dashboard' && <DashboardView ... />}
            {activeTab === 'plan' && <InteractivePlanView ... />}
            {activeTab === 'table' && <ObservationsTableView ... />}
            {activeTab === 'gallery' && <DailyPhotoGallery ... />}
            {activeTab === 'mobile_field' && <MobileFieldView ... />}
            {activeTab === 'settings' && <SettingsView ... />}
          </main>

          {/* شريط التنقل السفلي للموبايل */}
          <nav className="fixed inset-x-0 bottom-0 z-30 h-14 grid grid-cols-5 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-sm lg:hidden">
            {/* 5 أزرار: Dashboard, Plan, Table, Gallery, Mobile */}
          </nav>
        </div>
      </div>

      {/* المودالات */}
      {isObservationModalOpen && <ObservationModal ... />}
      {selectedDetailObservation && <ObservationDetailModal ... />}
      {isPrintModalOpen && <PrintAndExportModal ... />}
    </div>
  );
}
```

---

## 🎯 الجزء الخامس عشر: أنماط التصميم المتكررة

### رقاقة الحالة `StatusChip`

```tsx
function StatusChip({ status, lang }: { status: ObservationStatus; lang: 'ar' | 'en' }) {
  const color = getStatusColor(status);
  return (
    <span
      className="status-chip"
      style={{ '--chip': color } as React.CSSProperties}
    >
      <span
        className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
        style={{ backgroundColor: color }}
      />
      {getStatusLabel(status, lang)}
    </span>
  );
}
```

### رقاقة التخصص `DisciplineChip`

```tsx
function DisciplineChip({ discipline }: { discipline: Discipline }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium"
      style={{
        backgroundColor: discipline.bgLight,
        color: discipline.color,
        border: `1px solid ${discipline.border}`,
      }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: discipline.color }} />
      {discipline.nameAr}
    </span>
  );
}
```

### بطاقة KPI `KpiCard`

```tsx
function KpiCard({
  label, value, rate, color, onClick
}: {
  label: string; value: number; rate?: number; color: string; onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="card-surface p-4 text-start hover:shadow-md transition-shadow w-full border-b-2"
      style={{ borderBottomColor: color }}
    >
      <div className="text-3xl font-bold" style={{ color }}>{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
      {rate !== undefined && (
        <div className="text-sm font-semibold mt-1" style={{ color }}>{rate}%</div>
      )}
    </button>
  );
}
```

### الـ Modal الأساسي

```tsx
function BaseModal({ isOpen, onClose, title, children, size = 'lg' }: {
  isOpen: boolean; onClose: () => void; title: string;
  children: React.ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
}) {
  if (!isOpen) return null;

  const sizeClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-2xl',
    xl: 'max-w-5xl',
    full: 'max-w-[95vw]'
  }[size];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${sizeClass} bg-white dark:bg-[#0F1623] rounded-xl shadow-[0_32px_64px_-16px_rgba(0,0,0,0.4)] border border-slate-200 dark:border-slate-800 max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}
```

---

## 🌐 الجزء السادس عشر: الخطوط والـ HTML الأساسي

### `index.html`

```html
<!DOCTYPE html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#262d3b" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <title>GEM Site Manager — إدارة ملاحظات وفحص الموقع</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Cairo:wght@400;600;700&family=Tajawal:wght@400;500;700&family=Almarai:wght@300;400;700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

---

## 📌 الجزء السابع عشر: قائمة المراجعة النهائية

بعد الانتهاء من الكودينج، تحقق من كل نقطة:

### التصميم والألوان ✅
- [ ] لون الخلفية الرئيسية: `#f4f6f9`
- [ ] لون الكارت/السطح: `#ffffff`
- [ ] لون الحد: `#e2e8f0`
- [ ] اللون الأساسي الأزرق: `#2563eb`
- [ ] الوضع الداكن: `#090d16` خلفية، `#0f1623` سطح
- [ ] الخط: IBM Plex Sans Arabic

### الهيكل والتنقل ✅
- [ ] القائمة الجانبية موجودة ومطوية/موسعة
- [ ] الهيدر ثابت في الأعلى
- [ ] التنقل بين 6 تبويبات يعمل
- [ ] شريط التنقل السفلي يظهر على الموبايل فقط
- [ ] اتجاه RTL عند اللغة العربية

### الوظائف ✅
- [ ] إضافة ملاحظة جديدة (Modal)
- [ ] تعديل الملاحظة
- [ ] حذف الملاحظة
- [ ] تغيير حالة الملاحظة
- [ ] فلترة الملاحظات في الجدول
- [ ] عرض بيانات Dashboard KPI
- [ ] حفظ تلقائي في localStorage
- [ ] تبديل الثيم فاتح/داكن
- [ ] تبديل اللغة AR/EN

### الأداء ✅
- [ ] تحميل سلس بدون وميض
- [ ] انيميشن ناعمة عند فتح المودالات
- [ ] الصفحة responsive على كل الشاشات

---

## ⚠️ ملاحظات مهمة لـ Google AI Studio

1. **اللغة العربية RTL:** كل مكوّن يجب أن يستجيب لاتجاه `dir="rtl"` - استخدم `start/end` بدلاً من `left/right` في Tailwind
2. **الحفظ المحلي:** استخدم `localStorage` كقاعدة بيانات محلية بدون Firebase (إلا لو المشروع محتاجه)
3. **الألوان الديناميكية:** استخدم CSS variables بدلاً من ألوان Tailwind مباشرة للثيمات
4. **أيقونات Lucide فقط:** لا تستخدم أيقونات من مكتبات أخرى
5. **TailwindCSS v4:** النسخة المستخدمة هي v4 مع `@tailwindcss/vite` وليس PostCSS

---

## 🚀 ترتيب بناء الملفات المقترح

```
الخطوة 1: index.html + src/index.css + src/main.tsx
الخطوة 2: src/types/index.ts
الخطوة 3: src/data/initialData.ts + src/utils/helpers.ts
الخطوة 4: src/components/WorkspaceSidebar.tsx
الخطوة 5: src/components/Header.tsx
الخطوة 6: src/App.tsx (الهيكل الأساسي فقط)
الخطوة 7: src/components/DashboardView.tsx
الخطوة 8: src/components/ObservationsTableView.tsx
الخطوة 9: src/components/ObservationModal.tsx
الخطوة 10: src/components/ObservationDetailModal.tsx
الخطوة 11: src/components/InteractivePlanView.tsx
الخطوة 12: src/components/DailyPhotoGallery.tsx
الخطوة 13: src/components/MobileFieldView.tsx
الخطوة 14: src/components/SettingsView.tsx
الخطوة 15: src/components/PrintAndExportModal.tsx
```

---

*هذا الدليل يحتوي على كل المواصفات الكاملة لبناء نسخة مطابقة 100% من GEM Site Manager.*
*أعطِ هذا الملف لـ Google AI Studio واطلب منه البناء خطوة بخطوة.*
