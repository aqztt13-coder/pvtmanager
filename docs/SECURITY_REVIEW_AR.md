# تقرير المراجعة التقنية والأمنية — PVT Manager

**تاريخ المراجعة:** 7 ديسمبر 2026  
**المستودع:** https://github.com/aqztt13-coder/pvtmanager  
**فرع الإصلاح:** security-review-fixes

## نطاق المراجعة

تم فحص بنية Electron وReact وTypeScript وSQLite، وملفات التشغيل والبناء، وخدمات المصادقة والصلاحيات، وخدمات PVT والعينات، والمرفقات، والنسخ الاحتياطي والاستعادة، وخدمة LAN.

## الإصلاحات المضافة في الفرع

| المجال | الإجراء |
|---|---|
| Electron navigation | حصر التنقل المحلي في صفحة التطبيق المعبأة ومنع فتح ملفات محلية عشوائية |
| Electron file requests | السماح بتحميل موارد الملفات من مجلد dist فقط |
| Express payloads | خفض حجم JSON العام إلى 16MB، مع إبقاء مساحة كافية لملفات 10MB بعد Base64 |
| Auth API | إضافة حد لمحاولات المصادقة حسب عنوان الاتصال والمسار |
| Auth memory | تنظيف وتحديد حجم خرائط محاولات الدخول في الذاكرة |
| Windows build | إضافة Electron وelectron-builder وأوامر الاختبار والتحقق |
| Windows clean | استبدال rm -rf بسكربت Node متعدد المنصات |
| CI | إضافة فحوص TypeScript والاختبارات وبناء Setup.exe على Windows |

## ضوابط موجودة يجب المحافظة عليها

- تجزئة كلمات المرور باستخدام scrypt مع مقارنة ثابتة الزمن.
- حفظ رمز الجلسة في الذاكرة بدلاً من localStorage/sessionStorage.
- contextIsolation وsandbox وnodeIntegration=false في Electron.
- فحوص الصلاحيات داخل خدمات الأعمال الخلفية.
- استعلامات SQLite المعلّمة والمعاملات في عمليات كثيرة.
- فحص تواقيع الملفات وحجم المرفقات ومساراتها.
- ترحيلات SQLite مرقمة وسجل تدقيق وحذف منطقي.

## نتائج عالية الخطورة تحتاج إصلاحاً إضافياً واختبار قبول

### 1. تبديل مجلد البيانات
تم إيقاف تغيير مسار البيانات مؤقتاً في settingsService.ts مع إرجاع DATA_DIR_MIGRATION_REQUIRED؛ كانت النسخة السابقة تحفظ مؤشر المسار دون نقل قاعدة البيانات والمرفقات فعلياً. لا يُعاد تفعيل الخيار حتى تنفيذ نقل متزامن يشمل SQLite والمرفقات وإعادة تشغيل التطبيق.

### 2. الاستعادة الاحتياطية
مسار الاستعادة الحالي يحفظ لقطة لقاعدة البيانات فقط، ثم يغلق القاعدة ويستبدل ملفها ومجلد المرفقات بعمليات منفصلة. فشل إحدى عمليات الاستبدال قد يترك قاعدة البيانات والمرفقات في حالتين غير متطابقتين. يلزم استبدال ذري للقاعدة والمرفقات معاً واختبار فشل كل خطوة.

### 3. خدمة مشاركة العينات عبر LAN
تمت إضافة توقيعات HMAC مرتبطة برقم العينة وسرّ محفوظ في system_settings، والتحقق منها في خادم LAN وخادم Express. تُحدّث روابط QR المخزنة عند تفعيل LAN وتُدوّر المفاتيح عند تعطيله. الرموز المطبوعة قبل هذا الإصلاح تظل تحتوي بياناتها الذاتية، لكن رابط الشبكة القديم يحتاج إعادة إصدار وطباعة بعد تحديث السجل.

### 4. مسار خادم Express
أصبح الربط الافتراضي 127.0.0.1 باستخدام PVT_BIND_HOST. عند الحاجة إلى تشغيل واجهة API عبر الشبكة المحلية اضبط PVT_BIND_HOST=0.0.0.0 صراحةً، واحصر الوصول بجدار حماية الشبكة المحلية.

### 5. التحقق الهندسي من قياسات PVT
يجب استكمال اختبارات الوحدات والقيم الفيزيائية وترتيب مراحل القياس لأنواع CME وDLE وCCE وCVD وCMD بمراجعة مهندس PVT. لا ينبغي فرض حدود هندسية عامة دون الرجوع إلى بروتوكول المختبر وإجراءات الجودة.

## ملاحظات البناء

- Electron: 45.6.1، ويتضمن Node.js 24.23.0.
- electron-builder: 26.18.1.
- نسخة Node المطلوبة: 24.23.0 أو أحدث ضمن بيئة متوافقة.
- أمر verify يشغل TypeScript والاختبارات وبناء الواجهة.
- وجود Workflow لا يعني نجاح الاختبارات؛ يجب اعتماد نتائج GitHub Actions الفعلية.

## سياسة الحفاظ على البيانات

لا تتضمن التغييرات الحالية ترحيلاً لقاعدة البيانات أو حذف سجلات أو إعادة إنشاء الجداول. لا تنفذ استعادة فعلية على قاعدة الإنتاج أثناء اختبارات CI. قبل اعتماد نسخة التشغيل أنشئ نسخة احتياطية خارج مجلد التطبيق وتحقق من سلامتها، ثم اختبر الاستعادة على نسخة منفصلة.


## Hardening follow-up (December 2026)

The follow-up branch adds the following controls:

- First-run setup over the HTTP API is accepted only from a loopback address. Enabling LAN access does not expose administrator bootstrap.
- Authentication now uses asynchronous scrypt with N=65536, r=8, p=1 and stores the work parameters in the hash string. Existing legacy hashes are verified and upgraded after successful login.
- Unknown, deleted, disabled and wrong-password login attempts follow the same generic credential error path; missing accounts receive a dummy scrypt verification. API login attempts are keyed by source address and username with progressive delay.
- Session tokens are stored as SHA-256 digests. Migration 007 converts existing session rows, preserving active clients' raw bearer tokens across the migration. Password, role and account-status changes continue to revoke the affected user's sessions.
- The HTML print path no longer uses regex sanitization as a security boundary. Electron parses the supplied document inside a script-disabled sandboxed iframe, removes active elements/attributes and external resources, and applies a restrictive CSP before printing.
- Backup creation accepts only the destination configured by the manager in Settings (chosen through the Electron native directory picker); an arbitrary request-supplied directory is rejected.
- LAN sample links use per-sample random nonces and HMAC-SHA256 signatures, with constant-time comparison. Tokens are invalidated when LAN sharing is disabled and regenerated into active QR payloads when sharing is enabled.
- The LAN service can use HTTPS when both `PVT_LAN_TLS_CERT_FILE` and `PVT_LAN_TLS_KEY_FILE` point to a valid certificate/key pair. Without them it still uses HTTP, so it should be restricted to a trusted network or protected by a VPN. The service supports binding to a specific interface using `PVT_LAN_BIND_HOST`.
- Expired sessions are cleaned during boot-status checks and before a new session is created. Session rows are also removed on credential/role/deactivation changes.

The follow-up CI run is the acceptance gate; the changes are not considered production-ready until the complete test suite and Windows installer job pass.
