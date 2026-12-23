# تعليمات تنفيذ التطوير الشامل وتدعيم الاستقرار والأمان — مشروع GEM Construction Management

نفّذ جميع التحسينات التالية على الكود المصدري لمشروع `GEM_Construction_Management_Source` دفعة واحدة وبشكل متكامل. التزم بالخطوات بالترتيب، وحافظ على التوافق الكامل مع البنية الحالية، وتأكد في النهاية من نجاح `npx tsc --noEmit` وتشغيل اختبارات القبول `tests/gem.acceptance.test.ts` بدون أي أخطاء.

---

## المرحلة 0: الفحص المبدئي قبل التعديل (Baseline)
1. شغّل `npx tsc --noEmit` واختبارات `tests/gem.acceptance.test.ts` لتسجيل الحالة الابتدائية للمشروع.
2. أنشئ مجلداً أو فرعاً احتياطياً قبل تطبيق التغييرات.

---

## المرحلة 1: أمان الخادم (`server.ts`) واستقرار طابور واتساب
1. **فرض المصادقة على المسارات الحساسة:**
   - أنشئ وسيط تحقق (`verifyFirebaseOrBridgeAuth`) يتحقق من Firebase ID Token عبر `adminAuth.verifyIdToken` (دون اشتراط تفعيل قاعدة بيانات SQL) أو من ترويسة `x-gem-bridge-token` المطابقة لمتغير البيئة `GEM_AI_BRIDGE_TOKEN`.
   - طبّق هذا الوسيط على جميع المسارات الحساسة:
     - `POST /api/gemini/assist`
     - `POST /api/gemini/transcribe`
     - `POST /api/gemini/translate-batch`
     - `POST /api/ai-bridge/execute`
     - `GET /api/whatsapp/inbox`
     - `POST /api/whatsapp/inbox/ack`
     - `GET /api/whatsapp/local-downloads`
     - `GET /api/whatsapp/local-download-file`
   - أبقِ `GET /api/whatsapp/webhook` مخصصاً للتحقق عبر `hub.verify_token` فقط، وتحقق من توقيع `X-Hub-Signature-256` في `POST /api/whatsapp/webhook` عند ضبط `WHATSAPP_APP_SECRET`.

2. **تحديد معدل الطلبات (Rate Limiting) وحدود حجم البيانات:**
   - أضف حد معدل طلبات (`rate limiter`) لكل مستخدم أو عنوان IP على مسارات `/api/gemini/*` و`/api/ai-bridge/execute` (مثلاً بحد أقصى 30 طلباً في الدقيقة) لمنع استنزاف رصيد الـ API.
   - قصر الحد الكبير لحجم البيانات (`45mb`) على مسارات المزامنة ورفع الوسائط فقط، واستخدم حداً أصغر (مثل `2mb`) لباقي مسارات النصوص.

3. **تحويل طابور وارد واتساب (`whatsappWebhookInbox`) إلى تخزين دائم مع تأكيد استلام (`ACK`):**
   - استبدل المصفوفة المؤقتة في الذاكرة (`whatsappWebhookInbox`) بمخزن دائم:
     - يُحفظ في جدول قاعدة البيانات عند تفعيل SQL (`syncRepo.ts` / `schema.ts`).
     - ويُحفظ كبديل احتياطي دائم في ملف JSON محلي آمن (مثل `data/whatsapp_inbox_queue.json` عبر كتابة ذرية `write-temp-then-rename`) عند عدم تفعيل SQL، بحيث لا تضيع أي رسالة عند إعادة تشغيل الخادم.
   - يجب أن يحتوي كل سجل وارد على: `id`, `receivedAt`, `consumedAt` (`null` مبدئياً), و`payload`.
   - في `GET /api/whatsapp/inbox`: أرجع العناصر التي `consumedAt === null` فقط **دون حذفها فوراً**.
   - أضف مسار `POST /api/whatsapp/inbox/ack` يستقبل `{ ids: string[] }` ويحدّث `consumedAt` للعناصر المؤكد استلامها فقط، مع تنظيف العناصر المستهلكة الأقدم من 7 أيام دورياً.

4. **تأمين مسارات تحميل الملفات وتوضيح وضع الـ Fallback:**
   - في `/api/whatsapp/local-download-file` و`/api/download/*`: تحقق بصرامة من أن المسار النهائي المحسوب عبر `path.resolve` يبدأ بمسار المجلد المسموح (`baseDir + path.sep`) لمنع هجمات تجاوز المسار (`Path Traversal`).
   - لا تُعد مسارات النظام الداخلية أو تتبع الأخطاء (`stack trace`) في استجابات HTTP.
   - عند رجوع أي مسار ذكاء اصطناعي إلى منطق بديل (`fallback`)، أرفق في الاستجابة الحقل الصريح: `mode: 'deterministic_fallback'` وسجل ملخصاً منظماً للخطأ.

---

## المرحلة 2: منع فقدان البيانات وتقوية العمل الشاق (`storageEngine.ts`, `backupManager.ts`, `App.tsx`, `IRManagementView.tsx`)
1. **حفظ محلي أولاً (`Local-First`) وحفظ تلقائي للمسودات:**
   - تأكد أن كل إنشاء أو تعديل لملاحظة (`Observation`) أو صورة أو طلب فحص (`IR`) أو خطاب يُكتب فوراً في `IndexedDB` عبر `storageEngine.ts` قبل إطلاق أي عملية مزامنة سحابية.
   - فعّل الحفظ التلقائي للمسودات (`usePersistentDraft`) كل 3 ثوانٍ أثناء الكتابة أو الإملاء الصوتي أو الرسم على الصور (`ImageMarkupModal`)، مع استعادة المسودة تلقائياً عند إعادة فتح النموذج أو بعد انقطاع مفاجئ.

2. **نظام لقطات النسخ الاحتياطي التلقائية المتدرجة (`Auto-Snapshots`):**
   - طوّر `src/utils/backupManager.ts` لإضافة آلية لقطات تلقائية محلية (`createAutoSnapshot`, `listAutoSnapshots`, `restoreAutoSnapshot`) تُخزَّن في `IndexedDB`:
     - تُنشأ لقطة تلقائية عند فتح التطبيق لأول مرة يومياً، وقبل أي عملية استيراد جماعي أو حذف متعدد أو استبدال بيانات.
     - تُبقي آخر 7 لقطات تلقائية وتحذف الأقدم تلقائياً لتوفير المساحة.
     - أضف واجهة بسيطة في `SettingsView.tsx` لعرض اللقطات التلقائية بالتاريخ وعدد العناصر وزر "استعادة هذه النسخة" مع تأكيد مزدوج (وإنشاء لقطة أمان قبل الاستعادة).

3. **حماية سلة المهملات وسجل التدقيق (`RecycleBinModal.tsx` & `AuditTrailModal.tsx`):**
   - اجعل أي حذف لملاحظة أو صورة أو IR ينتقل إلى سلة المهملات (`soft delete`) مع تسجيل المستخدم والوقت في سجل التدقيق (`AuditLog`)، ومنع الحذف النهائي الجماعي إلا بتأكيد صريح.

4. **تعقيم حقن HTML (`dangerouslySetInnerHTML`):**
   - في `src/components/IRManagementView.tsx` (وأي موضع يستخدم `dangerouslySetInnerHTML` مثل `frozenHtml`): أنشئ دالة تعقيم `sanitizeReportHtml(html: string)` تزيل وسوم `<script>`, `<iframe>`, `<object>`, `<embed>` وأي سمات تبدأ بـ `on*` أو روابط `javascript:` مع الإبقاء على تنسيق الجداول والخطوط والصور الآمنة (`data:image/` و`https://`).

---

## المرحلة 3: موثوقية المزامنة ومنع التعارضات (`cloudSync.ts`, `conflictResolver.ts`, `domainState.ts`)
1. **مصدر حقيقة واحد لدورة حياة المزامنة:**
   - اربط جميع التغييرات الصادرة بسجلات `SyncOperation` في `storageEngine.ts` بالحالات الصريحة: `pending` -> `inflight` -> `confirmed` / `failed`.
   - لا تُحدّث `BASE_REVISIONS` ولا تُزل علامة الانتظار إلا بعد استلام تأكيد الحفظ الفعلي من الخادم أو السحابة.

2. **معالجة سباقات التزامن ومهلة فحص الخادم:**
   - في `src/utils/cloudSync.ts`: اربط `sqlProbePromise` بمهلة زمنية صارمة (`timeout` 5 ثوانٍ) حتى لا يعلق الفحص إلى الأبد، وأعد ضبط حالة التهدئة (`sqlTransientDisabledUntil`) عند ضغط المستخدم على زر المزامنة اليدوية.
   - اعتمد على أرقام المراجعة التصاعدية (`revision`) وطابع الخادم الزمني بجانب `updatedAt` لتجنب أخطاء اختلاف ساعة الجهاز بين الموبايل والكمبيوتر.

3. **رفع آمن ومقاوم للتكرار للصور والوسائط (`Idempotent Media Sync`):**
   - حسّن `computeImageFingerprint` ليدمج حجم البيانات ونوع MIME وبصمة المحتوى لتقليل احتمالية التصادم.
   - احفظ ربط `mediaId` ورابط السحابة في `IndexedDB` **فقط** بعد نجاح رفع الملف الفعلي.
   - إذا فشل رفع صورة أو أكثر ضمن دفعة ملاحظات: أبقِ الملاحظة والصور غير المرفوعة في قائمة إعادة المحاولة (`queued_retry`) دون حذف المسار المحلي، وأعد ملخصاً واضحاً (`SyncBatchReport`: عدد الناجح، عدد المتعارض، عدد المؤجل للإعادة، والأخطاء) لعرضه بوضوح في واجهة `App.tsx` بدلاً من ابتلاع الأخطاء بصمت.

4. **تشديد أنواع TypeScript في `cloudSync.ts`:**
   - استبدل جميع استخدامات `any` غير المبررة (خاصة في `progressReport` وحمولات المزامنة) بواجهات دقيقة مستوردة من `src/types/index.ts` و`src/domain/domainState.ts`.

---

## المرحلة 4: تحسينات سير العمل المستوحاة من البرامج العالمية (Procore / Fieldwire / Dalux / ACC)
1. **دورة اعتماد واضحة ومؤشر تأخر (`Overdue`) على غرار Procore وDalux:**
   - أضف في نموذج `Observation` (`src/types/index.ts`) والمنطق (`src/domain/domainState.ts`) حقولاً اختيارية متوافقة مع البيانات القديمة:
     - `dueDate?: string` (تاريخ الاستحقاق للإغلاق).
     - `assignedTo?: string` (المهندس أو المقاول المسؤول عن التنفيذ).
     - `reviewStage?: 'open' | 'contractor_fixed' | 'consultant_verified' | 'closed'` (مسار اعتماد من مرحلتين: إصلاح المقاول ثم فحص وموافقة الاستشاري).
   - احسب تلقائياً حالة التأخر (`isOverdue`) عندما يكون `dueDate` أقدم من تاريخ اليوم والملاحظة غير مغلقة، وأضف شارة بصرية واضحة (`متأخر / Overdue`) وفلتر سريع لها في `ObservationsTableView.tsx` و`DashboardView.tsx`.

2. **ربط أسرع بين المخطط والملاحظة والصورة أوفلاين (`Fieldwire`):**
   - في `InteractivePlanView.tsx`: حسّن عرض الدبابيس على المخطط بحيث يعكس اللون حالة الملاحظة (`مفتوحة`، `تم الإصلاح بانتظار الاعتماد`، `مغلقة`، `متأخرة`)، مع بطاقة معاينة سريعة عند النقر تعرض الصورة المصغرة، والمنطقة، والمسؤول، وزر انتقال مباشر للتفاصيل أو الاعتماد.

3. **إدخال ميداني سريع بيد واحدة على الموبايل (`MobileFieldView.tsx`):**
   - أضف وضع "إدخال سريع متتابع" (`Quick Capture Mode`) يحتفظ بآخر منطقة (`zone`) وتخصص (`discipline`) ومقاول تم اختيارهم، بحيث يستطيع المهندس في الموقع التقاط صورة + إملاء صوتي أو ملاحظة سريعة + حفظ فوري أوفلاين في خطوتين فقط.

4. **تنظيم البيانات الوصفية للتقارير والفلترة (`Autodesk Construction Cloud`):**
   - تأكد من أن التصدير إلى Word (`wordExportV6.ts`) وExcel (`excelExportV6.ts`) يدعم تجميع الملاحظات وفلترتها حسب: المنطقة (`Zone`)، التخصص (`Discipline`)، المقاول المسؤول (`Contractor`)، وحالة التأخر (`Overdue`).

---

## المرحلة 5: تنظيف الكود الميت وإعادة الهيكلة التدريجية
1. **إزالة/عزل الكود غير المستخدم:**
   - تحقق من عدم وجود أي استيراد لـ `src/mobile/SnaglistMobileApp.tsx`، ثم احذفه أو انقله خارج شجرة البناء الفعلي لتقليل التشويش وحجم الحزمة.
2. **تقسيم الوحدات المستقلة من الملفات المتضخمة:**
   - استخرج الدوال المساعدة النقية والخطافات (`hooks`) من `MobileFieldView.tsx` و`InteractivePlanView.tsx` و`IRManagementView.tsx` و`App.tsx` إلى وحدات فرعية منظمة داخل `src/hooks/` و`src/utils/` دون كسر أي واجهة برمجية.

---

## المرحلة 6: التحقق النهائي والاختبارات (Verification)
1. أضف اختبارات وحدة وقبول في `tests/gem.acceptance.test.ts` تغطي:
   - تعقيم HTML في `sanitizeReportHtml`.
   - إنشاء واستعادة اللقطات الاحتياطية التلقائية في `backupManager.ts`.
   - منطق حساب التأخر (`isOverdue`) ومسار الاعتماد (`reviewStage`).
   - عدم فقدان رسائل واتساب قبل استدعاء `ack`.
2. شغّل `npx tsc --noEmit` وتأكد من خروج صفر أخطاء.
3. شغّل مجموعة الاختبارات كاملة وتأكد من نجاحها بنسبة 100%.