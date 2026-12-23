# أمر التنفيذ الشامل لتطوير GEM Construction Management

## تعليمات مباشرة لأداة الذكاء الاصطناعي

أنت مهندس برمجيات Senior متخصص في React وTypeScript وFirebase وPWA وتطبيقات إدارة الإنشاءات. لديك ملف مشروع باسم `GEM_Construction_Management_Source`. لا تكتفِ بتقديم توصيات أو شرح نظري. افحص ملفات المشروع فعلياً، ثم طبّق التعديلات المطلوبة على المصدر، وأنشئ الملفات الناقصة، وشغّل الاختبارات والبناء، وأعد في النهاية قائمة بالملفات التي عدّلتها والنتائج الفعلية.

قبل أي تعديل أنشئ نسخة احتياطية أو فرع Git. لا تحذف أي وظيفة تعمل حالياً. حافظ على دعم العربية والإنجليزية وRTL، وحافظ على Firebase Authentication وFirestore وPWA والتصدير الحالي. إذا كان هناك تعارض بين هذه التعليمات والكود الحالي، افحص الكود أولاً ثم نفّذ التغيير بطريقة backward-compatible.

ممنوع أن تقول “تم التنفيذ” إذا لم تعدّل الملفات أو تشغّل الاختبارات. لا تستخدم بيانات تجريبية لإخفاء خطأ. لا تعتبر نجاح الحفظ المحلي نجاحاً سحابياً، ولا تعتبر `Publish` أو `Approve` نتيجة تلقائية لزر `Save`.

---

## 1. وصف المشروع الحالي

المشروع هو تطبيق React/TypeScript عبر Vite وExpress، ويستخدم Firebase/Firestore، IndexedDB مع fallback إلى localStorage، PWA، ومكونات للملاحظات والمخططات والعمل الميداني والصور والتقارير وطلبات الفحص والخطابات وWhatsApp وAI.

المكونات الرئيسية التي يجب فحصها ودمج التعديلات معها هي:

```text
src/App.tsx
src/types/index.ts
src/firebase.ts
src/utils/cloudSync.ts
src/utils/storageEngine.ts
src/components/MobileFieldView.tsx
src/components/ObservationModal.tsx
src/components/ObservationDetailModal.tsx
src/components/ObservationsTableView.tsx
src/components/InteractivePlanView.tsx
src/components/DashboardView.tsx
src/components/GlobalSearchModal.tsx
src/components/ReportsView.tsx
src/components/PrintAndExportModal.tsx
src/components/OfficialLettersView.tsx
src/components/OfficialProgressReportView.tsx
firestore.rules
package.json
```

المشروع يحتوي على 47 ملف TypeScript/TSX وحوالي 31,876 سطراً. توجد وظائف كثيرة بالفعل، لذلك المطلوب هو رفع مستوى الاعتمادية والاحترافية وليس إعادة بناء المشروع من الصفر.

---

## 2. إصلاح التبعيات وبيئة التشغيل

افحص `package.json` و`bun.lock` أو `package-lock.json`. يوجد تعارض بين Vite 8.4 وesbuild 0.25. اجعل الإصدارات متوافقة، ويفضل:

```json
{
  "devDependencies": {
    "esbuild": "^0.28.2",
    "vite": "^8.4.0"
  }
}
```

لا تعتمد على `npm install --legacy-peer-deps` كحل نهائي في CI أو الإنتاج. استخدم Node.js `24.12+` إذا كانت نسخة Firebase الحالية تتطلب ذلك، أو ثبّت إصدارات Firebase متوافقة مع Node 22 بعد اختبارها.

شغّل بعد التعديل:

```bash
npm install
npm run lint
npm run build
```

إذا فشل البناء، أصلح سبب الفشل الحقيقي. لا تخفِ التحذيرات. عالج أيضاً تحذير حجم الحزمة باستخدام code splitting و`React.lazy()` للوحدات الثقيلة مثل التقارير والخطابات وAI وIR، ولا تستخدم `build.chunkSizeWarningLimit` لإخفاء المشكلة فقط.

---

## 3. نموذج الحالات المطلوب

لا تستخدم حقلاً واحداً لتمثيل حالة العمل والحفظ والمزامنة والموافقة. أضف الملف التالي باسم `src/domain/domainState.ts` أو المسار الأنسب في بنية المشروع، ثم اربطه بنموذج `Observation` وباقي السجلات.

```ts
export type WorkState =
  | 'draft'
  | 'in_progress'
  | 'submitted'
  | 'published'
  | 'returned'
  | 'completed'
  | 'verified'
  | 'reopened'
  | 'disputed';

export type SyncState =
  | 'local_only'
  | 'queued'
  | 'syncing'
  | 'synced'
  | 'failed'
  | 'conflict';

export type ApprovalState = 'not_required' | 'pending' | 'approved' | 'rejected';
export type NotificationState = 'not_sent' | 'queued' | 'sent' | 'failed';

export interface GEMRecordState {
  workState: WorkState;
  syncState: SyncState;
  approvalState: ApprovalState;
  notificationState: NotificationState;
  revision: number;
  baseRevision: number;
  clientOperationId: string;
  localUpdatedAt: string;
  serverUpdatedAt?: string;
  lastSyncError?: string;
}

export interface SyncOperation {
  id: string;
  clientOperationId: string;
  entityType: 'observation' | 'daily_photo' | 'official_letter' | 'report';
  entityId: string;
  operation: 'create' | 'update' | 'delete' | 'publish' | 'submit' | 'approve';
  baseRevision: number;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  state: Extract<SyncState, 'queued' | 'syncing' | 'failed' | 'conflict'>;
  lastError?: string;
}

export function createClientOperationId(prefix = 'gem-op'): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random}`;
}

export function canTransitionWorkState(from: WorkState, to: WorkState): boolean {
  const transitions: Record<WorkState, WorkState[]> = {
    draft: ['in_progress', 'submitted'],
    in_progress: ['draft', 'submitted', 'completed'],
    submitted: ['published', 'returned'],
    published: ['completed', 'reopened', 'disputed'],
    returned: ['in_progress', 'submitted'],
    completed: ['verified', 'reopened', 'disputed'],
    verified: ['reopened', 'disputed'],
    reopened: ['in_progress', 'submitted'],
    disputed: ['in_progress', 'returned'],
  };
  return from === to || transitions[from].includes(to);
}

export function assertTransition(from: WorkState, to: WorkState): void {
  if (!canTransitionWorkState(from, to)) {
    throw new Error(`Invalid GEM state transition: ${from} -> ${to}`);
  }
}
```

أضف إلى `Observation` أو إلى كيان أساسي مشترك:

```ts
state?: GEMRecordState;
```

مع إبقاء `status` و`syncStatus` مؤقتاً للتوافق مع البيانات القديمة، ثم اكتب migration آمنة تحول القيم القديمة إلى القيم الجديدة.

---

## 4. معالج التعارضات بين الهاتف والكمبيوتر

أنشئ الملف `src/utils/conflictResolver.ts`، أو استخدم الكود التالي في مكان مناسب:

```ts
export interface VersionedRecord {
  id: string;
  revision: number;
  updatedAt: string;
  [key: string]: unknown;
}

export interface ConflictResult<T extends VersionedRecord> {
  kind: 'clean' | 'conflict' | 'remote_deleted';
  merged?: T;
  local: T;
  remote?: T;
  changedFields: string[];
}

const SYSTEM_FIELDS = new Set([
  'revision',
  'updatedAt',
  'serverUpdatedAt',
  'syncState',
]);

export function getChangedFields<T extends VersionedRecord>(local: T, remote: T): string[] {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  return [...keys].filter(
    (key) =>
      !SYSTEM_FIELDS.has(key) &&
      JSON.stringify(local[key]) !== JSON.stringify(remote[key]),
  );
}

export function detectConflict<T extends VersionedRecord>(
  local: T,
  remote: T | null,
  base: T | null,
): ConflictResult<T> {
  if (!remote) {
    return { kind: 'remote_deleted', local, changedFields: [] };
  }

  if (
    !base ||
    remote.revision === local.revision ||
    remote.revision === local.revision - 1
  ) {
    return {
      kind: 'clean',
      merged: {
        ...remote,
        ...local,
        revision: remote.revision + 1,
      },
      local,
      remote,
      changedFields: [],
    };
  }

  const localChanges = getChangedFields(local, base);
  const remoteChanges = getChangedFields(remote, base);
  const overlapping = localChanges.filter((field) => remoteChanges.includes(field));

  if (overlapping.length > 0) {
    return {
      kind: 'conflict',
      local,
      remote,
      changedFields: overlapping,
    };
  }

  const merged = { ...remote } as T;
  for (const field of localChanges) {
    (merged as Record<string, unknown>)[field] = local[field];
  }
  merged.revision = Math.max(local.revision, remote.revision) + 1;
  merged.updatedAt = new Date().toISOString();

  return {
    kind: 'clean',
    merged,
    local,
    remote,
    changedFields: [...new Set([...localChanges, ...remoteChanges])],
  };
}
```

المطلوب عند `kind === 'conflict'` هو فتح نافذة تعرض النسخة المحلية والنسخة السحابية والحقل المتعارض، مع ثلاثة أزرار واضحة:

```text
الاحتفاظ بالنسخة المحلية
الاحتفاظ بالنسخة السحابية
نسخ المحلية كإصدار جديد
```

لا تستخدم آخر كتابة تلقائياً للملاحظات الحساسة أو التقارير أو الخطابات أو الموافقات.

---

## 5. زر موحد للحفظ والإرسال والنشر والاعتماد

أنشئ `src/components/ActionButton.tsx` واستخدمه بدلاً من أزرار متشابهة ذات معانٍ مختلفة:

```tsx
import React from 'react';

type ActionKind = 'save' | 'submit' | 'publish' | 'send' | 'approve' | 'delete';
type ActionState = 'idle' | 'working' | 'success' | 'error';

interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  action: ActionKind;
  state?: ActionState;
  isAr?: boolean;
  onConfirmHighImpact?: () => boolean | Promise<boolean>;
}

const labels = {
  save: { ar: 'حفظ مسودة', en: 'Save draft' },
  submit: { ar: 'إرسال للمراجعة', en: 'Submit for review' },
  publish: { ar: 'نشر للفريق', en: 'Publish' },
  send: { ar: 'توزيع', en: 'Send' },
  approve: { ar: 'اعتماد رسمي', en: 'Approve' },
  delete: { ar: 'حذف', en: 'Delete' },
};

export function ActionButton({
  action,
  state = 'idle',
  isAr = true,
  onConfirmHighImpact,
  children,
  onClick,
  disabled,
  ...rest
}: ActionButtonProps) {
  const highImpact =
    action === 'publish' ||
    action === 'send' ||
    action === 'approve' ||
    action === 'delete';

  const text = children || (isAr ? labels[action].ar : labels[action].en);
  const color =
    action === 'delete'
      ? 'bg-rose-600 hover:bg-rose-700'
      : action === 'approve'
        ? 'bg-emerald-600 hover:bg-emerald-700'
        : action === 'publish'
          ? 'bg-indigo-600 hover:bg-indigo-700'
          : 'bg-[#0f2237] hover:bg-slate-800';

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = async (event) => {
    if (highImpact && onConfirmHighImpact) {
      const confirmed = await onConfirmHighImpact();
      if (!confirmed) return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...rest}
      type={rest.type || 'button'}
      disabled={disabled || state === 'working'}
      aria-busy={state === 'working'}
      aria-label={typeof text === 'string' ? text : undefined}
      onClick={handleClick}
      className={`min-h-10 rounded-lg px-3 py-2 text-xs font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${color} ${rest.className || ''}`}
    >
      {state === 'working'
        ? isAr ? 'جارٍ التنفيذ...' : 'Working...'
        : state === 'success'
          ? isAr ? 'تم بنجاح' : 'Done'
          : state === 'error'
            ? isAr ? 'فشل — إعادة المحاولة' : 'Failed — retry'
            : text}
    </button>
  );
}
```

قواعد السلوك:

- `Save` يحفظ مسودة فقط.
- `Submit` يرسل للمراجعة بعد فحص الحقول المطلوبة.
- `Publish` يوضح من سيرى السجل ويحتاج صلاحية.
- `Send` يوضح المستلمين والقناة ولا ينشئ سجلاً جديداً.
- `Approve` يحتاج هوية وصلاحية وتأكيداً وسجل تدقيق.
- `Delete` يوضح هل الحذف مؤقت أم نهائي ولا يمسح سجل التدقيق.

---

## 6. دمج الحفظ والمزامنة في App.tsx

عدّل `handleSaveObservation` بحيث يكون المسار:

```text
إنشاء clientOperationId
حفظ محلي فوري
حالة syncState = queued
إضافة SyncOperation إلى IndexedDB
إظهار Saved locally / Queued
محاولة المزامنة إذا كان المستخدم متصلاً
تغيير الحالة إلى synced فقط بعد استجابة Firestore
تغيير الحالة إلى failed عند الخطأ
تغيير الحالة إلى conflict عند اختلاف revision
```

لا تستخدم `syncStatus: 'synced'` قبل نجاح الخادم. أضف إلى عملية الرفع في `cloudSync.ts`:

```ts
clientOperationId: string;
baseRevision: number;
revision: number;
workState: WorkState;
syncState: SyncState;
```

اجعل عمليات الرفع idempotent باستخدام `clientOperationId` حتى لا يؤدي الضغط المتكرر على Sync إلى إنشاء نسخ مكررة.

احتفظ بالطابور إذا وقع خطأ مؤقت. لا تحذف العملية إلا بعد تأكيد الخادم. عند فشل الصلاحيات، احتفظ بها مع رسالة مفهومة وزر Retry بعد إصلاح الصلاحية.

---

## 7. تعديل Firestore Rules

حافظ على default deny الحالي، وأضف تحققاً للحقول الجديدة في مسار الملاحظات. يجب أن يسمح الخادم بالتعديل فقط إذا تطابق `baseRevision` مع `resource.data.revision`، أو يعيد رفضاً واضحاً يفتح شاشة التعارض.

أضف منطقاً مكافئاً لهذا داخل قواعد Firestore بعد تكييفه مع أسماء الحقول الموجودة:

```text
function hasValidRevision(data) {
  return data.revision is int
    && data.revision >= 0
    && data.revision <= 1000000000;
}

function hasValidOperationId(data) {
  return data.clientOperationId is string
    && data.clientOperationId.size() >= 8
    && data.clientOperationId.size() <= 128;
}
```

في `update` لا تسمح بتغيير `ownerId` أو `id` أو `createdAt`. لا تسمح بتغيير `revision` إلا بزيادة واحدة، ولا تسمح بـ`publish` أو `approve` إلا لدور مصرح به. لا تضع منطق الأمان في React فقط.

---

## 8. الصور والملفات

المشروع الحالي يضغط الصور ثم يخزن Data URL في Firestore chunks. أبقِ هذا مؤقتاً للتوافق، لكن أنشئ مساراً جديداً:

```text
Firebase Storage:
users/{uid}/projects/{projectId}/observations/{observationId}/{mediaId}.webp

Firestore metadata:
mediaId, storagePath, mimeType, sizeBytes, width, height,
createdAt, uploadedBy, observationId, caption, checksum
```

المطلوب:

- عدم تخزين الصورة الأصلية الكبيرة داخل Firestore.
- ضغط الصور إلى WebP أو JPEG.
- حفظ thumbnail منفصل.
- إظهار تقدم الرفع.
- الاحتفاظ بالصورة محلياً عند انقطاع الشبكة.
- عدم حذف الصورة السحابية عند اختيار Remove from device.
- فحص نوع الملف وحجمه.

---

## 9. تحسين واجهة الهاتف

اجعل الشاشة الأولى في `MobileFieldView.tsx` مخصصة للالتقاط السريع. يجب أن يظهر:

```text
المشروع / Job الحالي
حالة الاتصال
وقت آخر مزامنة
عدد العمليات المعلقة
زر + ثابت
التقاط صورة
ملاحظة قصيرة
تسجيل صوتي
اختيار الموقع على المخطط
حفظ مسودة
```

اجعل الحقول المتقدمة داخل أقسام قابلة للطي. استخدم أزرار لمس لا يقل ارتفاعها عن 40–44px، وأظهر الحالات بالنص واللون والأيقونة، وليس باللون وحده. أضف `aria-label` و`aria-busy` وkeyboard focus لكل زر.

لا تسمح بتسجيل الدخول الأول أو الوصول إلى محتوى لم يتم تنزيله مسبقاً عند انقطاع الشبكة. أظهر Offline بصورة دائمة مع آخر مزامنة والتخزين المتاح.

---

## 10. البحث والتقارير

طوّر البحث الحالي ليعرض نطاق البحث بوضوح: الملاحظات، IR، الجدول، الصور، WhatsApp، الخطابات، والتقارير. أضف فلاتر مرئية وSaved Views شخصية ومشتركة.

قبل تشغيل أي تقرير اعرض:

```text
Project / Job
الوحدة
النطاق الزمني
الفلاتر
الحالات
المستخدمون
الإصدارات
هل المسودات داخلة؟
هل السجلات غير المنشورة داخلة؟
عدد السجلات المتوقع
الصيغة PDF أو CSV أو XLSX
```

حالة التصدير يجب أن تكون:

```text
Queued → Running → Ready → Failed
```

لا ترسل رابطاً عاماً دون مدة انتهاء وصلاحية وسجل تنزيل. لا تعتبر وجود الرابط دليلاً على امتلاك المستلم صلاحية الوصول.

---

## 11. تقسيم الحزمة وتحسين الأداء

استخدم `React.lazy()` و`Suspense` للوحدات الثقيلة، مثال:

```tsx
const ReportsView = React.lazy(() => import('./components/ReportsView'));
const OfficialLettersView = React.lazy(() => import('./components/OfficialLettersView'));
const OfficialProgressReportView = React.lazy(() => import('./components/OfficialProgressReportView'));
const IRManagementView = React.lazy(() => import('./components/IRManagementView'));
```

ضع كل وحدة داخل `Suspense` برسالة تحميل عربية وإنجليزية. لا تحمّل AI والتقارير والـIR في أول شاشة.

استبدل المعرفات الحساسة التي تعتمد فقط على `Date.now()` بـUUID أو `crypto.randomUUID()`، مع الاحتفاظ بمعرف العملية الخاص بالمزامنة.

---

## 12. اختبارات القبول الإلزامية

لا تعتبر العمل منتهياً قبل تنفيذ هذه الاختبارات:

1. أنشئ ملاحظة دون شبكة. يجب أن تظهر `Saved locally` و`Queued` وليس `Synced`.
2. أعد الشبكة. يجب الانتقال إلى `Syncing` ثم `Synced` بعد تأكيد الخادم.
3. أزل صلاحية النشر. يجب فشل Publish مع بقاء المسودة والطابور.
4. عدّل الوصف على جهاز A والموقع على جهاز B دون اتصال. يجب دمج الحقلين إذا لم يتداخلا.
5. عدّل نفس الوصف على الجهازين. يجب إظهار تعارض وعدم اختيار آخر كتابة تلقائياً.
6. احذف السجل من السحابة مع وجود نسخة محلية معلقة. يجب إظهار `Remote deleted` مع خيار النسخ كإصدار جديد أو الإلغاء.
7. لا يسمح Publish بسجل ناقص الحقول المطلوبة.
8. Approve يطلب هوية وصلاحية وتأكيداً ويسجل المستخدم والوقت والنسخة والنطاق.
9. قبل PDF/CSV/XLSX يجب ظهور المشروع والنطاق والفلاتر وحالة المسودات.
10. عند انقطاع رفع صورة كبيرة لا تضيع الصورة المحلية ولا تحذف العملية من الطابور.
11. عند امتلاء التخزين يظهر الحجم وخيار إزالة الكاش المحلي فقط دون حذف النسخة السحابية.
12. كل زر يعمل بلوحة المفاتيح وله اسم ARIA وحالة Disabled واضحة.
13. اختبر قواعد Firestore بمحاولات قراءة وكتابة لمستخدم آخر.
14. اختبر تسجيل الخروج وإزالة التطبيق مع وجود عمليات معلقة، ويجب ظهور تحذير وعدم حذف الطابور بصمت.

---

## 13. ترتيب التنفيذ الإجباري

نفذ العمل بهذا الترتيب:

```text
1. نسخة احتياطية وفرع Git
2. فحص بنية المشروع وتشغيل lint/build قبل التعديل
3. إصلاح Node وVite وesbuild وlockfile
4. إضافة domainState وmigration للتوافق
5. إضافة revision وclientOperationId وSyncOperation
6. إضافة conflictResolver وربطه بالمزامنة
7. تحديث Firestore Rules واختبارات الصلاحيات
8. ربط ActionButton بالأزرار الحالية
9. تحسين MobileFieldView وOffline banner
10. نقل الصور تدريجياً إلى Firebase Storage
11. تقسيم JavaScript وتحسين الأداء
12. اختبارات المزامنة والتعارض والانقطاع
13. تشغيل lint وbuild واختبارات الإنتاج
14. كتابة CHANGELOG وملف تشغيل وترقية
```

في النهاية أعد تقريراً فعلياً يتضمن:

```text
الملفات التي تم تعديلها
الملفات التي تم إنشاؤها
الأوامر التي تم تشغيلها
نتيجة lint
نتيجة build
نتيجة اختبارات Firestore
نتيجة اختبارات offline
المشكلات المتبقية
خطوات التشغيل بعد الترقية
```

لا تكتفِ بإنشاء ملفات غير مستخدمة. كل ملف جديد يجب أن يكون مربوطاً فعلياً بالمشروع أو تذكر صراحة لماذا لم يتم ربطه بعد.

---

## 14. معيار النجاح النهائي

يعتبر التطوير ناجحاً فقط إذا أصبح المستخدم يعرف في كل لحظة:

```text
ما المشروع الحالي؟
ما السجل الذي أعدله؟
هل هو مسودة أم مرسل أم منشور أم معتمد؟
هل التعديل محفوظ محلياً أم في السحابة؟
هل توجد عملية معلقة؟
هل حدث تعارض؟
من يستطيع رؤية السجل؟
من يستطيع تغييره أو اعتماده؟
ما الذي سيدخل التقرير؟
```

الهدف ليس تقليد برنامج واحد، بل بناء GEM كمنصة ميدانية احترافية تجمع أفضل الأنماط المشتركة من Procore وAutodesk Build وFieldwire وPlanGrid وRaken وBluebeam وOracle Primavera Cloud وBuildertrend، مع الحفاظ على هوية المشروع ودعم العربية والموقع الميداني.
