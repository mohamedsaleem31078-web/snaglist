export type ObservationStatus =
  | 'open'
  | 'in_progress'
  | 'verified'
  | 'reopened'
  | 'closed'
  | 'disputed'
  | 'distributed';

export type ObservationPriority = 'critical' | 'high' | 'medium' | 'low';

export interface Discipline {
  id: string;
  code: string; // e.g. 'ARC', 'CIV', 'MEC', 'ELE', 'LAN', 'STR'
  nameAr: string;
  nameEn: string;
  color: string; // Hex color for pin & badges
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
}

export type AnnotationShapeType =
  | 'pin'
  | 'rect'
  | 'circle'
  | 'polygon'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'cloud'
  | 'text'
  | 'highlight_area'
  | 'water_area';

export interface PinAnnotationShape {
  id?: string;
  kind: AnnotationShapeType;
  points: { x: number; y: number }[]; // percentage coordinates (0 - 100) relative to blueprint image
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  fillOpacity?: number;
  strokeOpacity?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  hasGlow?: boolean;
  text?: string;
  textContent?: string;
  fontSize?: number;
}

export interface Observation {
  id: string;
  serialNumber: string; // e.g. ARC-001, CIV-002
  disciplineId: string;
  title: string; // وصف الملاحظة المختصر / نوع البند
  description: string;
  locationZone: string; // e.g. 'Piazza', 'Ticketing D13'
  drawingReference?: string;
  pin: {
    x: number; // percentage (0 - 100)
    y: number; // percentage (0 - 100)
  };
  annotationShape?: PinAnnotationShape;
  extraShapes?: PinAnnotationShape[];
  pinCustomText?: string;
  contractor?: string;
  status: ObservationStatus;
  priority?: ObservationPriority;
  photos: PhotoAnnotation[];
  createdAt: string;
  dueDate?: string;
  closedAt?: string;
  inspectorName?: string;
  inspectorNotes?: string;
  contractorResponse?: string;
  costImpact?: string;
  rootCause?: string;
  ageDays?: number;
  linkedIrId?: string;
  updatedAt?: string;
  sourceDevice?: 'mobile_field' | 'desktop_pc' | 'web';
  syncStatus?: 'local_only' | 'pending_sync' | 'synced';
}

// Daily Field Photo in the Gallery
export interface DailyPhoto {
  id: string;
  url: string;
  thumbnailUrl?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  zone: string;
  disciplineId?: string;
  caption?: string;
  tags?: string[];
  annotatedUrl?: string;
  // Extended V6 metadata
  material?: string;
  workCategory?: string;
  source?: 'site_camera' | 'whatsapp' | 'consultant' | 'contractor' | 'archive';
  keywords?: string[];
  linkedObservationId?: string;
  linkedIrReference?: string;
  updatedAt?: string;
  syncStatus?: 'local_only' | 'pending_sync' | 'synced';
}

// Visual Photo Report Card
export interface PhotoReportCard {
  id: string;
  photoUrl: string;
  title: string;
  description: string;
  location: string;
  contractor: string;
  status: ObservationStatus;
  priority: ObservationPriority;
  actionRequired: string;
}

// Visual Photo Report Template / Document
export interface PhotoReportDocument {
  id: string;
  titleAr: string;
  titleEn: string;
  reportNumber: string;
  date: string;
  zone: string;
  drawingRef: string;
  inspectorName: string;
  contractorName: string;
  layoutType: '1-large' | '2-side' | '4-grid' | '6-grid';
  headerNote: string;
  cards: PhotoReportCard[];
}

// Official Engineering Letters & Transmittals Types
export type OfficialDocumentType = 'csi' | 'ncr' | 'wir' | 'transmittal' | 'photo_report';

export interface OfficialLetterDocument {
  id: string;
  docType: OfficialDocumentType;
  titleAr: string;
  titleEn: string;
  refNumber: string;
  date: string;
  toContractor: string;
  attention: string;
  fromConsultant: string;
  projectManager: string;
  subject: string;
  discipline: string;
  zone: string;
  drawingRef: string;
  specificationRef: string;
  fidicClause: string;
  urgency: 'routine' | 'urgent' | 'critical_48h';
  description: string;
  rootCause?: string;
  directiveAction: string;
  timeframeDays: number;
  selectedPhotos: {
    id: string;
    url: string;
    caption: string;
  }[];
  preparedBy: string;
  verifiedBy: string;
  approvedBy: string;
}

// Planning Time Schedule Activity
export interface PlanningActivity {
  id: string;
  code: string;
  type?: 'Task' | 'Summary';
  nameAr: string;
  nameEn: string;
  disciplineId: string;
  unit?: string;
  quantity?: string | number;
  durationDays?: number;
  plannedStartDate: string;
  plannedEndDate: string;
  actualProgress: number; // 0 - 100
  plannedProgress?: number; // 0 - 100
  weightPercentage?: number; // Weight in schedule
  varianceDays?: number; // Slip / lag days
  status: 'on_track' | 'delayed' | 'completed' | 'not_started' | 'in_progress';
  contractor: string;
  zone: string;
}

export interface ProjectMetadata {
  projectNameAr: string;
  projectNameEn: string;
  projectSubtitle: string;
  drawingTitle: string;
  drawingNumber: string;
  scale: string;
  date: string;
  client: string;
  consultant: string;
  projectManager: string;
  contractor: string;
  blueprintUrl: string;
  logoUrl?: string;
  zoneOrArea?: string;
}

// Map Pin Visual Configurations
export type PinShapeType =
  | 'teardrop'
  | 'needle_dot'
  | 'flag'
  | 'target_hex'
  | 'bullseye'
  | 'diamond'
  | 'badge_shield'
  | 'crosshair'
  | 'hazard_triangle'
  | 'star_beacon'
  | 'tool_icon'
  | 'octagon_stop'
  | 'wrench_mep'
  | 'camera_pin'
  | 'square_badge';

export type PinLabelType =
  | 'serial'
  | 'code'
  | 'work_type'
  | 'zone'
  | 'custom_text'
  | 'icon_only'
  | 'dot_only';

export interface PinStyleConfig {
  mode?: 'precision_needle' | 'compact_dot' | 'badge' | 'hover_only';
  shape: PinShapeType;
  size: 'micro' | 'small' | 'normal' | 'large';
  labelType: PinLabelType;
  opacity: number; // 0.2 to 1.0
  showLabels: boolean;
  ghostMode: boolean; // hide pins temporarily to see blueprint
  alwaysShowText?: boolean;
  labelFontSize?: 'xs' | 'sm' | 'md';
  customColorOverride?: string;
}

// Column Visibility Toggles
export interface ColumnVisibility {
  serial: boolean;
  discipline: boolean;
  location: boolean;
  description: boolean;
  contractor: boolean;
  photos: boolean;
  priority: boolean;
  status: boolean;
  createdAt?: boolean;
  closedAt?: boolean;
  dueDate: boolean;
  inspector: boolean;
  actions: boolean;
}

// Toolbar Customization Configuration
export interface ToolbarConfig {
  showNewSnag: boolean;
  showPrint: boolean;
  showExcel: boolean;
  showGallery: boolean;
  showAiAssistant: boolean;
  showDownload: boolean;
  showUndo: boolean;
  buttonOrder: string[];
}

export type PhotoGridCount = 1 | 2 | 4 | 6 | 8 | 10;

export interface PrintMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PrintSettings {
  reportType:
    | 'punch_list'
    | 'single_notice'
    | 'summary_report'
    | 'plan_sheet'
    | 'contractor_report'
    | 'aged_report'
    | 'photo_report';
  paperSize: 'a4' | 'a3' | 'letter';
  orientation: 'portrait' | 'landscape';
  language: 'ar' | 'en';
  includePhotos: boolean;
  photoMode?: 'first' | 'all';
  photoGridCount?: PhotoGridCount;
  includeComments: boolean;
  includeSignatures: boolean;
  includeDrawingRef: boolean;
  includeQrCode: boolean;
  includeLogos: boolean;
  includeMetadata: boolean;
  includeSummaryStats: boolean;
  includePageNumbers?: boolean;
  marginsMm?: PrintMargins;
  fontSizePt?: number;
  fitScalePercent?: number;
  showBorders?: boolean;
  fieldOrder?: string[];
  selectedDisciplineId: string | 'all';
  selectedStatus: ObservationStatus | 'all';
  dateFrom?: string;
  dateTo?: string;
  columnVisibility: ColumnVisibility;
}

// =========================================================================
// V6: INSPECTION REQUEST (IR) MANAGEMENT SYSTEM (Master + Revisions)
// =========================================================================

export type IRResultCode = 'A' | 'B' | 'C' | 'D' | 'Pending';

export type IRStatus =
  | 'pending'
  | 'approved'
  | 'approved_with_comments'
  | 'revise_resubmit'
  | 'rejected';

export interface IRResultDefinition {
  code: Exclude<IRResultCode, 'Pending'>;
  labelAr: string;
  labelEn: string;
  color: string;
  mappedStatus: IRStatus;
}

export interface IRIssuedSnapshot {
  issuedAt: string;
  issuedBy: string;
  templateId: string;
  templateName: string;
  headerLeftLogo: string;
  headerRightLogo: string;
  titleAr: string;
  titleEn: string;
  irReference: string;
  revisionNumber: number;
  disciplineLabel: string;
  workTitle: string;
  locationZone: string;
  drawingRef: string;
  receivedDate: string;
  reviewedDate?: string;
  resultCode: IRResultCode;
  resultLabelAr: string;
  resultLabelEn: string;
  statusLabelAr: string;
  statusLabelEn: string;
  notes: string;
  reviewerComments: string;
  linkedObservationSerials: string[];
  linkedPhotoCount: number;
  frozenHtml: string;
}

export interface IRAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
}

export type IRDisciplineCell =
  | 'Arch'
  | 'Elec'
  | 'L.C'
  | 'Plum.'
  | 'HVAC'
  | 'Mech'
  | 'Fire Fighting';

export type IRActionCodeLong = 'A' | 'B' | 'C' | 'D' | 'E';

export interface IRPhotoPageItem {
  id: string;
  url: string;
  caption: string;
}

export interface IRPhotoAppendixPage {
  id: string;
  pageTitle?: string;
  items: IRPhotoPageItem[];
}

export interface OfficialIRFormData {
  headerBannerTitle?: string; // e.g. 'Opening Ceremony Damages Repair'
  formTitle?: string; // e.g. 'Inspection Request Form (IR)'
  projectNo?: string; // e.g. 'PLZ.01'
  irNo?: string; // e.g. 'GEM-PLZ-ARCH-SHED-GIS-IR-015'
  revisionNo?: string; // e.g. '1'
  fromParty?: string; // e.g. 'SAVITA CONSTRUCTION'
  dateStr?: string; // e.g. '16/11/2026'
  toParty?: string; // e.g. 'PMC'
  attachedSummary?: string; // e.g. '1 X A4 + 1 X A3'
  ccParty?: string; // e.g. 'SCA'
  disciplineCell: IRDisciplineCell;
  subject: string;
  description: string;
  clientComments?: string;
  clientName?: string;
  clientSignature?: string;
  clientDate?: string;
  pmcComments?: string;
  pmcName?: string;
  pmcSignature?: string;
  pmcDate?: string;
  isPmcChecked?: boolean;
  isDtChecked?: boolean;
  actionCode?: IRActionCodeLong;
  dateReceived?: string;
  dateReturned?: string;
}

export interface CIRCommentSheetData {
  cirNumber: string; // e.g. 'GEM-PLZ-ARCH-MS-GIS-IR-(0011)-A'
  location: string; // e.g. 'Piazza'
  date: string; // e.g. '16/11/2026'
  actionCode: IRActionCodeLong;
  subjectAr: string; // e.g. 'أعمال تركيب أرضيات رخام تريستا لمنطقة الساحة الخارجية'
  commentsHeadingAr?: string; // e.g. 'الملاحظات التالية :'
  comments: string[]; // Numbered Arabic remarks 1..N
  signatureName?: string;
  signatureDate?: string;
  notesFooter?: string;
}

export interface IRRevision {
  id: string;
  masterIrId: string;
  revisionNumber: number; // 0, 1, 2...
  submittedDate: string;
  receivedDate: string;
  reviewedDate?: string;
  inspectorName: string;
  contractorRep: string;
  resultCode: IRResultCode;
  status: IRStatus;
  notes: string;
  reviewerComments: string;
  linkedObservationIds: string[];
  linkedPhotoIds: string[];
  attachments: IRAttachment[];
  officialForm?: OfficialIRFormData;
  cirSheet?: CIRCommentSheetData;
  photoAppendixPages?: IRPhotoAppendixPage[];
  issuedSnapshot?: IRIssuedSnapshot;
  createdAt: string;
  updatedAt: string;
}

export interface IRMaster {
  id: string;
  irReference: string; // e.g., IR-025
  disciplineId: string;
  workTitle: string; // e.g., Marble / Brickwork / MEP
  description: string;
  locationZone: string; // e.g., Piazza
  drawingRef: string;
  boqItem?: string;
  currentRevisionNumber: number;
  latestResultCode: IRResultCode;
  latestStatus: IRStatus;
  receivedDate: string;
  templateId?: string;
  officialForm?: OfficialIRFormData;
  cirSheet?: CIRCommentSheetData;
  photoAppendixPages?: IRPhotoAppendixPage[];
  revisions: IRRevision[];
  createdAt: string;
  updatedAt: string;
}

export interface IRTemplateField {
  id: string;
  key: string;
  labelAr: string;
  labelEn: string;
  visible: boolean;
  order: number;
  widthPercent: 50 | 100;
}

export interface IRTemplate {
  id: string;
  name: string;
  isDefault: boolean;
  headerLeftLogo: string;
  headerRightLogo: string;
  headerTitleAr: string;
  headerTitleEn: string;
  paperSize: 'a4' | 'a3';
  orientation: 'portrait' | 'landscape';
  showBorders: boolean;
  fontSizePt: number;
  customBackgroundUrl?: string;
  fields: IRTemplateField[];
  footerNoteAr: string;
  footerNoteEn: string;
  updatedAt: string;
}

// =========================================================================
// V6: WHATSAPP INTAKE & PENDING REVIEW QUEUE
// =========================================================================

export interface WhatsAppAttachment {
  id: string;
  kind: 'image' | 'audio' | 'document';
  name: string;
  mimeType: string;
  dataUrl: string;
  transcript?: string;
}

export interface WhatsAppPendingItem {
  id: string;
  senderName: string;
  senderPhone?: string;
  groupName?: string;
  receivedAt: string;
  sourceMethod: 'chat_zip' | 'manual_drop' | 'webhook';
  rawText: string;
  transcript?: string;
  attachments: WhatsAppAttachment[];
  aiSuggestedDisciplineId?: string;
  aiSuggestedLocation?: string;
  aiSuggestedTitle?: string;
  aiSuggestedSummary?: string;
  aiSuggestedTarget?: 'observation' | 'photo_report' | 'ir_link' | 'gallery';
  status: 'pending' | 'approved_obs' | 'approved_report' | 'approved_ir' | 'approved_gallery' | 'rejected';
  convertedRecordId?: string;
  convertedAt?: string;
}

// =========================================================================
// V6: RECYCLE BIN, AUDIT TRAIL & UNIFIED HISTORY
// =========================================================================

export type RecycleBinEntityType =
  | 'observation'
  | 'planning_activity'
  | 'daily_photo'
  | 'ir_master'
  | 'whatsapp_item'
  | 'report_card'
  | 'letter';

export interface RecycleBinEntry {
  id: string;
  entityType: RecycleBinEntityType;
  entityId: string;
  title: string;
  summary: string;
  deletedAt: string;
  deletedBy: string;
  payload: any;
}

export type AuditModule =
  | 'observations'
  | 'plan'
  | 'planning'
  | 'photo_report'
  | 'gallery'
  | 'letters'
  | 'ir'
  | 'whatsapp'
  | 'settings'
  | 'recycle_bin'
  | 'backup';

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'restore'
  | 'status_change'
  | 'export'
  | 'import'
  | 'approve'
  | 'issue_snapshot';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  module: AuditModule;
  action: AuditAction;
  targetId?: string;
  targetLabel: string;
  details?: string;
  user: string;
}

export interface SystemSettings {
  appName: string;
  theme: 'light';
  language: 'ar' | 'en';
  userName?: string;
  autoSaveIntervalMs: number;
  enableSoundAlerts: boolean;
  pinStyle: PinStyleConfig;
  columnVisibility: ColumnVisibility;
  toolbar: ToolbarConfig;
  customLocations: string[];
  customContractors: string[];
  irResultMeanings?: IRResultDefinition[];
}

export type AppTabId =
  | 'dashboard'
  | 'mobile_field'
  | 'plan'
  | 'table'
  | 'planning'
  | 'photo_studio'
  | 'gallery'
  | 'letters'
  | 'ir'
  | 'whatsapp'
  | 'reports'
  | 'settings';
