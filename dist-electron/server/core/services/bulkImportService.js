import ExcelJS from 'exceljs';
import { AppServiceError, } from '../types.js';
import { recordAuditLog } from './auditService.js';
import { assertPermission } from './rbacService.js';
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_ROWS = 2000;
const ENTITY_COLUMNS = {
    employees: [
        { key: 'employee_code', headerAr: 'الرقم الوظيفي *', required: true, hintAr: 'حروف إنجليزية/أرقام فريدة (2-40)' },
        { key: 'full_name', headerAr: 'الاسم الرباعي *', required: true, hintAr: 'الاسم الكامل للموظف' },
        { key: 'job_title', headerAr: 'العنوان الوظيفي', hintAr: 'مثال: مهندس مكامن أقدم' },
        { key: 'department', headerAr: 'القسم / الشعبة', hintAr: 'مثال: مختبر الموائع المكمنية (PVT)' },
        { key: 'specialty', headerAr: 'التخصص', hintAr: 'مثال: هندسة نفط / كيمياء' },
        { key: 'academic_qualification', headerAr: 'التحصيل الدراسي', hintAr: 'مثال: بكالوريوس / ماجستير' },
        { key: 'hire_date', headerAr: 'تاريخ التعيين', hintAr: 'YYYY-MM-DD' },
        { key: 'employment_status', headerAr: 'الحالة الوظيفية', hintAr: 'active / on_leave / seconded / retired / terminated' },
        { key: 'phone', headerAr: 'رقم الهاتف', hintAr: '07XXXXXXXXX' },
        { key: 'email', headerAr: 'البريد الإلكتروني', hintAr: 'اختياري' },
        { key: 'annual_leave_balance', headerAr: 'رصيد الإجازات السنوية', hintAr: 'رقم (افتراضي 30)' },
        { key: 'sick_leave_balance', headerAr: 'رصيد الإجازات المرضية', hintAr: 'رقم (افتراضي 15)' },
        { key: 'notes', headerAr: 'ملاحظات إدارية', hintAr: 'اختياري' },
    ],
    fields_wells: [
        { key: 'field_code', headerAr: 'رمز الحقل *', required: true, hintAr: 'حروف إنجليزية/أرقام (مثال: RM-01)' },
        { key: 'field_name', headerAr: 'اسم الحقل *', required: true, hintAr: 'اسم الحقل النفطي/الغازي' },
        { key: 'field_location', headerAr: 'موقع الحقل', hintAr: 'المحافظة / الرقعة' },
        { key: 'well_code', headerAr: 'رمز البئر *', required: true, hintAr: 'حروف إنجليزية/أرقام فريدة (مثال: RM-101)' },
        { key: 'well_name', headerAr: 'اسم / رقم البئر *', required: true, hintAr: 'اسم أو رقم البئر' },
        { key: 'well_type', headerAr: 'نوع البئر', hintAr: 'إنتاجي / حقن / استكشافي' },
        { key: 'formation', headerAr: 'التكوين المكمني', hintAr: 'مثال: المشرف / الزبير' },
        { key: 'well_status', headerAr: 'حالة البئر', hintAr: 'منتج / مغلق / قيد الصيانة' },
        { key: 'additional_info', headerAr: 'معلومات إضافية', hintAr: 'اختياري' },
    ],
    equipment: [
        { key: 'asset_id', headerAr: 'رقم الأصل *', required: true, hintAr: 'حروف إنجليزية/أرقام فريدة (2-40)' },
        { key: 'name', headerAr: 'اسم الجهاز *', required: true, hintAr: 'اسم الجهاز المختبري' },
        { key: 'manufacturer', headerAr: 'الشركة المصنعة', hintAr: 'مثال: Vinci / Chandler' },
        { key: 'model', headerAr: 'الموديل', hintAr: 'طراز الجهاز' },
        { key: 'serial_number', headerAr: 'الرقم التسلسلي', hintAr: 'S/N' },
        { key: 'purchase_date', headerAr: 'تاريخ الشراء', hintAr: 'YYYY-MM-DD' },
        { key: 'commissioning_date', headerAr: 'تاريخ التشغيل', hintAr: 'YYYY-MM-DD' },
        { key: 'location', headerAr: 'الموقع / المختبر', hintAr: 'موقع الجهاز داخل المختبر' },
        { key: 'operational_status', headerAr: 'الحالة التشغيلية', hintAr: 'operational / maintenance / calibration_due / out_of_service / retired' },
        { key: 'responsible_name', headerAr: 'المسؤول عن الجهاز', hintAr: 'اسم المسؤول' },
        { key: 'responsible_section', headerAr: 'الشعبة المسؤولة', hintAr: 'اسم الشعبة' },
        { key: 'next_maintenance_date', headerAr: 'موعد الصيانة القادم', hintAr: 'YYYY-MM-DD' },
        { key: 'next_calibration_date', headerAr: 'موعد المعايرة القادم', hintAr: 'YYYY-MM-DD' },
        { key: 'notes', headerAr: 'ملاحظات', hintAr: 'اختياري' },
    ],
    inventory: [
        { key: 'item_code', headerAr: 'رمز الصنف *', required: true, hintAr: 'حروف إنجليزية/أرقام فريدة (2-40)' },
        { key: 'name', headerAr: 'اسم الصنف / المادة *', required: true, hintAr: 'الاسم الكامل للمادة' },
        { key: 'category_code', headerAr: 'رمز التصنيف', hintAr: 'CHEMICALS / GASES / GLASSWARE / SPARE_PARTS / CONSUMABLES' },
        { key: 'current_quantity', headerAr: 'الكمية الحالية', hintAr: 'رقم >= 0' },
        { key: 'unit_of_measure', headerAr: 'وحدة القياس', hintAr: 'لتر / كغم / أسطوانة / قطعة' },
        { key: 'min_stock_threshold', headerAr: 'الحد الأدنى للتنبيه', hintAr: 'رقم >= 0' },
        { key: 'storage_location', headerAr: 'موقع الخزن', hintAr: 'خزانة / مخزن' },
        { key: 'receipt_date', headerAr: 'تاريخ الاستلام', hintAr: 'YYYY-MM-DD' },
        { key: 'expiry_date', headerAr: 'تاريخ الصلاحية', hintAr: 'YYYY-MM-DD' },
        { key: 'supplier', headerAr: 'المجهز / المورد', hintAr: 'اسم المورد' },
        { key: 'is_chemical', headerAr: 'مادة كيميائية؟', hintAr: 'نعم / لا أو true / false' },
        { key: 'hazard_classifications', headerAr: 'تصنيف المخاطر', hintAr: 'flammable, toxic, high_pressure, corrosive' },
        { key: 'notes', headerAr: 'ملاحظات', hintAr: 'اختياري' },
    ],
};
function assertValidEntityType(raw) {
    if (raw === 'employees' ||
        raw === 'fields_wells' ||
        raw === 'equipment' ||
        raw === 'inventory') {
        return raw;
    }
    throw new AppServiceError('نوع كيان الاستيراد غير مدعوم.', 400, 'INVALID_ENTITY_TYPE');
}
function cellToString(val) {
    if (val === null || val === undefined)
        return '';
    if (val instanceof Date) {
        return val.toISOString().slice(0, 10);
    }
    if (typeof val === 'object') {
        if ('text' in val && typeof val.text === 'string')
            return val.text.trim();
        if ('richText' in val && Array.isArray(val.richText)) {
            return val.richText.map((r) => r.text).join('').trim();
        }
        if ('result' in val && val.result !== undefined && val.result !== null) {
            return cellToString(val.result);
        }
        return '';
    }
    return String(val).trim();
}
function normalizeHeader(raw) {
    return raw.replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
function normalizeDateInput(raw) {
    const s = raw.trim();
    if (s === '')
        return { valid: true, value: '' };
    if (/^\d{4}-\d{2}-\d{2}$/.test(s))
        return { valid: true, value: s };
    // Also accept DD/MM/YYYY or YYYY/MM/DD
    const slashMatch = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
    if (slashMatch) {
        const [, y, m, d] = slashMatch;
        return {
            valid: true,
            value: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
        };
    }
    return { valid: false, value: s };
}
function mapEmploymentStatus(raw) {
    const s = raw.trim().toLowerCase();
    if (!s)
        return 'active';
    if (s === 'active' || s === 'على رأس العمل' || s === 'مستمر')
        return 'active';
    if (s === 'on_leave' || s === 'إجازة' || s === 'مجاز')
        return 'on_leave';
    if (s === 'seconded' || s === 'منسب')
        return 'seconded';
    if (s === 'retired' || s === 'متقاعد')
        return 'retired';
    if (s === 'terminated' || s === 'منتهي الخدمة' || s === 'مفصول')
        return 'terminated';
    return null;
}
function mapEquipmentStatus(raw) {
    const s = raw.trim().toLowerCase();
    if (!s)
        return 'operational';
    if (s === 'operational' || s === 'يعمل' || s === 'صالح')
        return 'operational';
    if (s === 'maintenance' || s === 'صيانة' || s === 'قيد الصيانة')
        return 'maintenance';
    if (s === 'calibration_due' || s === 'بحاجة لمعايرة')
        return 'calibration_due';
    if (s === 'out_of_service' || s === 'خارج الخدمة' || s === 'عاطل')
        return 'out_of_service';
    if (s === 'retired' || s === 'مستبعد' || s === 'متقاعد')
        return 'retired';
    return null;
}
function parseBoolInput(raw) {
    const s = raw.trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes' || s === 'نعم';
}
function parseHazardsInput(raw) {
    if (!raw.trim())
        return { valid: true, hazards: [], invalidTokens: [] };
    const map = {
        flammable: 'flammable',
        'قابل للاشتعال': 'flammable',
        toxic: 'toxic',
        'سام': 'toxic',
        high_pressure: 'high_pressure',
        'ضغط عالٍ': 'high_pressure',
        'ضغط عال': 'high_pressure',
        corrosive: 'corrosive',
        'آكل': 'corrosive',
        'حارق': 'corrosive',
    };
    const tokens = raw
        .split(/[,،;|]/)
        .map((t) => t.trim())
        .filter(Boolean);
    const hazards = [];
    const invalidTokens = [];
    for (const t of tokens) {
        const mapped = map[t.toLowerCase()];
        if (!mapped)
            invalidTokens.push(t);
        else if (!hazards.includes(mapped))
            hazards.push(mapped);
    }
    return { valid: invalidTokens.length === 0, hazards, invalidTokens };
}
export async function generateBulkImportTemplate(db, token, rawEntityType) {
    assertPermission(db, token, 'bulk_import.execute');
    const entityType = assertValidEntityType(rawEntityType);
    const cols = ENTITY_COLUMNS[entityType];
    const wb = new ExcelJS.Workbook();
    wb.creator = 'PVT Administrative System';
    wb.created = new Date();
    const dataSheet = wb.addWorksheet('البيانات', {
        views: [{ rightToLeft: true }],
    });
    dataSheet.columns = cols.map((c) => ({
        header: c.headerAr,
        key: c.key,
        width: Math.max(20, c.headerAr.length + 6),
    }));
    const headerRow = dataSheet.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF0B1F3A' },
        };
        cell.font = {
            name: 'Cairo',
            size: 11,
            bold: true,
            color: { argb: 'FFFFFFFF' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    const guideSheet = wb.addWorksheet('التعليمات والأكواد', {
        views: [{ rightToLeft: true }],
    });
    guideSheet.columns = [
        { header: 'العمود', key: 'header', width: 28 },
        { header: 'إلزامي؟', key: 'req', width: 12 },
        { header: 'التنسيق والقيم المقبولة', key: 'hint', width: 55 },
    ];
    const gHeader = guideSheet.getRow(1);
    gHeader.eachCell((cell) => {
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFC89B3C' },
        };
        cell.font = { bold: true, color: { argb: 'FF0B1F3A' } };
    });
    for (const c of cols) {
        guideSheet.addRow({
            header: c.headerAr.replace(' *', ''),
            req: c.required ? 'نعم' : 'اختياري',
            hint: c.hintAr,
        });
    }
    const arrayBuffer = await wb.xlsx.writeBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileNames = {
        employees: 'template_employees_import.xlsx',
        fields_wells: 'template_fields_wells_import.xlsx',
        equipment: 'template_equipment_import.xlsx',
        inventory: 'template_inventory_import.xlsx',
    };
    return { filename: fileNames[entityType], buffer };
}
async function parseAndValidateWorkbook(db, entityType, base64Xlsx) {
    if (!base64Xlsx || typeof base64Xlsx !== 'string') {
        throw new AppServiceError('لم يتم إرسال بيانات ملف Excel.', 400, 'EMPTY_FILE');
    }
    const cleanBase64 = base64Xlsx.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMPORT_BYTES) {
        throw new AppServiceError('حجم ملف Excel يجب أن يكون بين 1 بايت و 10 ميجابايت.', 400, 'FILE_TOO_LARGE');
    }
    // Verify ZIP/XLSX magic bytes PK\x03\x04
    if (buffer.length < 4 ||
        buffer[0] !== 0x50 ||
        buffer[1] !== 0x4b ||
        (buffer[2] !== 0x03 && buffer[2] !== 0x05)) {
        throw new AppServiceError('صيغة الملف غير صالحة. يرجى رفع ملف Excel (.xlsx) موثوق.', 400, 'INVALID_XLSX_FILE');
    }
    const wb = new ExcelJS.Workbook();
    try {
        await wb.xlsx.load(buffer);
    }
    catch {
        throw new AppServiceError('تعذر قراءة ملف Excel (.xlsx). يرجى التحقق من سلامة الملف.', 400, 'XLSX_PARSE_ERROR');
    }
    const sheet = wb.worksheets[0];
    if (!sheet) {
        throw new AppServiceError('ملف Excel لا يحتوي على أي ورقة عمل.', 400, 'EMPTY_WORKBOOK');
    }
    const specs = ENTITY_COLUMNS[entityType];
    const headerRow = sheet.getRow(1);
    const colIndexToKey = new Map();
    headerRow.eachCell((cell, colNumber) => {
        const rawHeader = normalizeHeader(cellToString(cell.value));
        if (!rawHeader)
            return;
        const matched = specs.find((s) => normalizeHeader(s.headerAr) === rawHeader ||
            s.key.toLowerCase() === rawHeader);
        if (matched) {
            colIndexToKey.set(colNumber, matched.key);
        }
    });
    // Ensure all required headers exist in sheet
    const foundKeys = new Set(colIndexToKey.values());
    const missingHeaders = specs
        .filter((s) => s.required && !foundKeys.has(s.key))
        .map((s) => s.headerAr.replace(' *', ''));
    if (missingHeaders.length > 0) {
        throw new AppServiceError(`الأعمدة الإلزامية التالية مفقودة في الصف الأول: ${missingHeaders.join('، ')}`, 400, 'MISSING_REQUIRED_HEADERS');
    }
    const rawRows = [];
    for (let r = 2; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const data = {};
        let hasAnyValue = false;
        colIndexToKey.forEach((key, colNumber) => {
            const val = cellToString(row.getCell(colNumber).value);
            if (val !== '')
                hasAnyValue = true;
            data[key] = val;
        });
        if (hasAnyValue) {
            rawRows.push({ rowNumber: r, data });
        }
    }
    if (rawRows.length === 0) {
        throw new AppServiceError('ورقة البيانات فارغة ولا تحتوي على أي صفوف للاستيراد.', 400, 'NO_DATA_ROWS');
    }
    if (rawRows.length > MAX_IMPORT_ROWS) {
        throw new AppServiceError(`الحد الأقصى للاستيراد في المرة الواحدة هو ${MAX_IMPORT_ROWS} صف.`, 400, 'TOO_MANY_ROWS');
    }
    const errors = [];
    const validRows = [];
    const previewRows = [];
    if (entityType === 'employees') {
        const existingCodes = new Set(db.prepare(`SELECT UPPER(employee_code) AS code FROM employees`).all().map((r) => r.code));
        const seenCodes = new Set();
        for (const { rowNumber, data } of rawRows) {
            let rowHasErr = false;
            const code = (data.employee_code ?? '').trim().toUpperCase();
            const fullName = (data.full_name ?? '').trim();
            if (!/^[A-Z0-9._-]{2,40}$/.test(code)) {
                errors.push({
                    rowNumber,
                    field: 'الرقم الوظيفي',
                    message: 'يجب أن يكون بين 2 و40 حرفاً إنجليزياً أو أرقاماً بدون فراغات.',
                });
                rowHasErr = true;
            }
            else if (existingCodes.has(code)) {
                errors.push({
                    rowNumber,
                    field: 'الرقم الوظيفي',
                    message: `الرقم الوظيفي (${code}) مسجل مسبقاً في النظام.`,
                });
                rowHasErr = true;
            }
            else if (seenCodes.has(code)) {
                errors.push({
                    rowNumber,
                    field: 'الرقم الوظيفي',
                    message: `الرقم الوظيفي (${code}) مكرر داخل ملف Excel.`,
                });
                rowHasErr = true;
            }
            seenCodes.add(code);
            if (fullName.length < 3 || fullName.length > 140) {
                errors.push({
                    rowNumber,
                    field: 'الاسم الرباعي',
                    message: 'الاسم الرباعي مطلوب (3 إلى 140 حرفاً).',
                });
                rowHasErr = true;
            }
            const hireDate = normalizeDateInput(data.hire_date ?? '');
            if (!hireDate.valid) {
                errors.push({
                    rowNumber,
                    field: 'تاريخ التعيين',
                    message: `تنسيق التاريخ غير صالح (${data.hire_date}). المطلوب YYYY-MM-DD.`,
                });
                rowHasErr = true;
            }
            const status = mapEmploymentStatus(data.employment_status ?? '');
            if (!status) {
                errors.push({
                    rowNumber,
                    field: 'الحالة الوظيفية',
                    message: `قيمة غير صالحة (${data.employment_status}).`,
                });
                rowHasErr = true;
            }
            const annualRaw = (data.annual_leave_balance ?? '').trim();
            const annual = annualRaw === '' ? 30 : Number(annualRaw);
            const sickRaw = (data.sick_leave_balance ?? '').trim();
            const sick = sickRaw === '' ? 15 : Number(sickRaw);
            if (!Number.isFinite(annual) || annual < 0) {
                errors.push({
                    rowNumber,
                    field: 'رصيد الإجازات السنوية',
                    message: 'يجب أن يكون رقماً غير سالب.',
                });
                rowHasErr = true;
            }
            if (!Number.isFinite(sick) || sick < 0) {
                errors.push({
                    rowNumber,
                    field: 'رصيد الإجازات المرضية',
                    message: 'يجب أن يكون رقماً غير سالب.',
                });
                rowHasErr = true;
            }
            if (!rowHasErr && status) {
                const clean = {
                    employee_code: code,
                    full_name: fullName,
                    job_title: (data.job_title ?? '').slice(0, 120),
                    department: (data.department ?? '').slice(0, 120),
                    specialty: (data.specialty ?? '').slice(0, 120),
                    academic_qualification: (data.academic_qualification ?? '').slice(0, 120),
                    hire_date: hireDate.value,
                    employment_status: status,
                    phone: (data.phone ?? '').slice(0, 40),
                    email: (data.email ?? '').slice(0, 120),
                    annual_leave_balance: annual,
                    sick_leave_balance: sick,
                    notes: (data.notes ?? '').slice(0, 1000),
                };
                validRows.push(clean);
                previewRows.push(clean);
            }
        }
    }
    else if (entityType === 'fields_wells') {
        const existingWells = new Set(db.prepare(`SELECT UPPER(well_code) AS code FROM wells`).all().map((r) => r.code));
        const seenWellCodes = new Set();
        for (const { rowNumber, data } of rawRows) {
            let rowHasErr = false;
            const fieldCode = (data.field_code ?? '').trim().toUpperCase();
            const fieldName = (data.field_name ?? '').trim();
            const wellCode = (data.well_code ?? '').trim().toUpperCase();
            const wellName = (data.well_name ?? '').trim();
            if (!/^[A-Z0-9._-]{2,40}$/.test(fieldCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز الحقل',
                    message: 'يجب أن يكون 2-40 حرفاً إنجليزياً أو أرقاماً.',
                });
                rowHasErr = true;
            }
            if (fieldName.length < 2 || fieldName.length > 120) {
                errors.push({
                    rowNumber,
                    field: 'اسم الحقل',
                    message: 'اسم الحقل مطلوب (2 إلى 120 حرفاً).',
                });
                rowHasErr = true;
            }
            if (!/^[A-Z0-9._-]{2,40}$/.test(wellCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز البئر',
                    message: 'يجب أن يكون 2-40 حرفاً إنجليزياً أو أرقاماً.',
                });
                rowHasErr = true;
            }
            else if (existingWells.has(wellCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز البئر',
                    message: `رمز البئر (${wellCode}) مسجل مسبقاً في النظام.`,
                });
                rowHasErr = true;
            }
            else if (seenWellCodes.has(wellCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز البئر',
                    message: `رمز البئر (${wellCode}) مكرر داخل ملف Excel.`,
                });
                rowHasErr = true;
            }
            seenWellCodes.add(wellCode);
            if (wellName.length < 1 || wellName.length > 120) {
                errors.push({
                    rowNumber,
                    field: 'اسم / رقم البئر',
                    message: 'اسم أو رقم البئر مطلوب.',
                });
                rowHasErr = true;
            }
            if (!rowHasErr) {
                const clean = {
                    field_code: fieldCode,
                    field_name: fieldName,
                    field_location: (data.field_location ?? '').slice(0, 180),
                    well_code: wellCode,
                    well_name: wellName,
                    well_type: (data.well_type ?? '').slice(0, 80),
                    formation: (data.formation ?? '').slice(0, 120),
                    well_status: (data.well_status ?? '').slice(0, 80),
                    additional_info: (data.additional_info ?? '').slice(0, 1000),
                };
                validRows.push(clean);
                previewRows.push(clean);
            }
        }
    }
    else if (entityType === 'equipment') {
        const existingAssets = new Set(db.prepare(`SELECT UPPER(asset_id) AS code FROM equipment`).all().map((r) => r.code));
        const seenAssets = new Set();
        for (const { rowNumber, data } of rawRows) {
            let rowHasErr = false;
            const assetId = (data.asset_id ?? '').trim().toUpperCase();
            const name = (data.name ?? '').trim();
            if (!/^[A-Z0-9._-]{2,40}$/.test(assetId)) {
                errors.push({
                    rowNumber,
                    field: 'رقم الأصل',
                    message: 'يجب أن يكون 2-40 حرفاً إنجليزياً أو أرقاماً.',
                });
                rowHasErr = true;
            }
            else if (existingAssets.has(assetId)) {
                errors.push({
                    rowNumber,
                    field: 'رقم الأصل',
                    message: `رقم الأصل (${assetId}) مسجل مسبقاً في النظام.`,
                });
                rowHasErr = true;
            }
            else if (seenAssets.has(assetId)) {
                errors.push({
                    rowNumber,
                    field: 'رقم الأصل',
                    message: `رقم الأصل (${assetId}) مكرر داخل ملف Excel.`,
                });
                rowHasErr = true;
            }
            seenAssets.add(assetId);
            if (name.length < 2 || name.length > 160) {
                errors.push({
                    rowNumber,
                    field: 'اسم الجهاز',
                    message: 'اسم الجهاز مطلوب (2 إلى 160 حرفاً).',
                });
                rowHasErr = true;
            }
            const status = mapEquipmentStatus(data.operational_status ?? '');
            if (!status) {
                errors.push({
                    rowNumber,
                    field: 'الحالة التشغيلية',
                    message: `قيمة غير صالحة (${data.operational_status}).`,
                });
                rowHasErr = true;
            }
            const purchaseDate = normalizeDateInput(data.purchase_date ?? '');
            const commDate = normalizeDateInput(data.commissioning_date ?? '');
            const maintDate = normalizeDateInput(data.next_maintenance_date ?? '');
            const calDate = normalizeDateInput(data.next_calibration_date ?? '');
            if (!purchaseDate.valid || !commDate.valid || !maintDate.valid || !calDate.valid) {
                errors.push({
                    rowNumber,
                    field: 'التواريخ',
                    message: 'أحد التواريخ غير صالح. الصيغة المطلوبة YYYY-MM-DD.',
                });
                rowHasErr = true;
            }
            if (!rowHasErr && status) {
                const clean = {
                    asset_id: assetId,
                    name,
                    manufacturer: (data.manufacturer ?? '').slice(0, 120),
                    model: (data.model ?? '').slice(0, 120),
                    serial_number: (data.serial_number ?? '').slice(0, 100),
                    purchase_date: purchaseDate.value,
                    commissioning_date: commDate.value,
                    location: (data.location ?? '').slice(0, 150),
                    operational_status: status,
                    responsible_name: (data.responsible_name ?? '').slice(0, 120),
                    responsible_section: (data.responsible_section ?? '').slice(0, 120),
                    next_maintenance_date: maintDate.value || null,
                    next_calibration_date: calDate.value || null,
                    notes: (data.notes ?? '').slice(0, 1000),
                };
                validRows.push(clean);
                previewRows.push(clean);
            }
        }
    }
    else if (entityType === 'inventory') {
        const existingItems = new Set(db.prepare(`SELECT UPPER(item_code) AS code FROM inventory_items`).all().map((r) => r.code));
        const categories = db
            .prepare(`SELECT code, label_ar FROM lookup_values WHERE category = 'inventory_categories' AND deleted_at IS NULL`)
            .all();
        const catByCode = new Map(categories.map((c) => [c.code.toUpperCase(), c]));
        const seenItems = new Set();
        for (const { rowNumber, data } of rawRows) {
            let rowHasErr = false;
            const itemCode = (data.item_code ?? '').trim().toUpperCase();
            const name = (data.name ?? '').trim();
            if (!/^[A-Z0-9._-]{2,40}$/.test(itemCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز الصنف',
                    message: 'يجب أن يكون 2-40 حرفاً إنجليزياً أو أرقاماً.',
                });
                rowHasErr = true;
            }
            else if (existingItems.has(itemCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز الصنف',
                    message: `رمز الصنف (${itemCode}) مسجل مسبقاً في النظام.`,
                });
                rowHasErr = true;
            }
            else if (seenItems.has(itemCode)) {
                errors.push({
                    rowNumber,
                    field: 'رمز الصنف',
                    message: `رمز الصنف (${itemCode}) مكرر داخل ملف Excel.`,
                });
                rowHasErr = true;
            }
            seenItems.add(itemCode);
            if (name.length < 2 || name.length > 160) {
                errors.push({
                    rowNumber,
                    field: 'اسم الصنف',
                    message: 'اسم الصنف مطلوب (2 إلى 160 حرفاً).',
                });
                rowHasErr = true;
            }
            const rawCat = (data.category_code ?? '').trim();
            let catCode = 'CONSUMABLES';
            let catLabel = catByCode.get('CONSUMABLES')?.label_ar ?? 'مستلزمات استهلاكية عامة';
            if (rawCat !== '') {
                const byCode = catByCode.get(rawCat.toUpperCase());
                const byLabel = categories.find((c) => c.label_ar === rawCat);
                const found = byCode ?? byLabel;
                if (found) {
                    catCode = found.code;
                    catLabel = found.label_ar;
                }
                else {
                    catCode = rawCat.toUpperCase();
                    catLabel = rawCat;
                }
            }
            const qtyRaw = (data.current_quantity ?? '').trim();
            const qty = qtyRaw === '' ? 0 : Number(qtyRaw);
            const minThRaw = (data.min_stock_threshold ?? '').trim();
            const minTh = minThRaw === '' ? 0 : Number(minThRaw);
            if (!Number.isFinite(qty) || qty < 0) {
                errors.push({
                    rowNumber,
                    field: 'الكمية الحالية',
                    message: 'الكمية يجب أن تكون رقماً >= 0.',
                });
                rowHasErr = true;
            }
            if (!Number.isFinite(minTh) || minTh < 0) {
                errors.push({
                    rowNumber,
                    field: 'الحد الأدنى للتنبيه',
                    message: 'الحد الأدنى يجب أن يكون رقماً >= 0.',
                });
                rowHasErr = true;
            }
            const receiptDate = normalizeDateInput(data.receipt_date ?? '');
            const expiryDate = normalizeDateInput(data.expiry_date ?? '');
            if (!receiptDate.valid || !expiryDate.valid) {
                errors.push({
                    rowNumber,
                    field: 'التواريخ',
                    message: 'تنسيق التاريخ غير صالح. المطلوب YYYY-MM-DD.',
                });
                rowHasErr = true;
            }
            const isChemical = parseBoolInput(data.is_chemical ?? '');
            const parsedHaz = parseHazardsInput(data.hazard_classifications ?? '');
            if (!parsedHaz.valid) {
                errors.push({
                    rowNumber,
                    field: 'تصنيف المخاطر',
                    message: `قيم غير معروفة: ${parsedHaz.invalidTokens.join('، ')}`,
                });
                rowHasErr = true;
            }
            if (!rowHasErr) {
                const clean = {
                    item_code: itemCode,
                    name,
                    category_code: catCode,
                    category_label: catLabel,
                    current_quantity: qty,
                    unit_of_measure: (data.unit_of_measure ?? '').trim() || 'وحدة',
                    min_stock_threshold: minTh,
                    storage_location: (data.storage_location ?? '').slice(0, 140),
                    receipt_date: receiptDate.value,
                    expiry_date: expiryDate.value || null,
                    supplier: (data.supplier ?? '').slice(0, 140),
                    is_chemical: isChemical || parsedHaz.hazards.length > 0 ? 1 : 0,
                    hazard_classifications_json: JSON.stringify(parsedHaz.hazards),
                    hazard_preview: parsedHaz.hazards.join(', '),
                    notes: (data.notes ?? '').slice(0, 1000),
                };
                validRows.push(clean);
                previewRows.push({
                    item_code: clean.item_code,
                    name: clean.name,
                    category_label: clean.category_label,
                    current_quantity: clean.current_quantity,
                    unit_of_measure: clean.unit_of_measure,
                    min_stock_threshold: clean.min_stock_threshold,
                    is_chemical: clean.is_chemical === 1 ? 'نعم' : 'لا',
                    expiry_date: clean.expiry_date ?? '',
                });
            }
        }
    }
    return {
        entityType,
        totalRows: rawRows.length,
        errors,
        validRows,
        previewRows: previewRows.slice(0, 50),
    };
}
export async function validateBulkImportFile(db, token, rawEntityType, base64Xlsx) {
    assertPermission(db, token, 'bulk_import.execute');
    const entityType = assertValidEntityType(rawEntityType);
    const parsed = await parseAndValidateWorkbook(db, entityType, base64Xlsx);
    return {
        entityType: parsed.entityType,
        totalRows: parsed.totalRows,
        validRowsCount: parsed.validRows.length,
        errors: parsed.errors,
        previewRows: parsed.previewRows,
        canCommit: parsed.errors.length === 0 && parsed.validRows.length > 0,
    };
}
export async function executeBulkImportFile(db, token, rawEntityType, base64Xlsx) {
    const ctx = assertPermission(db, token, 'bulk_import.execute');
    const entityType = assertValidEntityType(rawEntityType);
    const parsed = await parseAndValidateWorkbook(db, entityType, base64Xlsx);
    if (parsed.errors.length > 0 || parsed.validRows.length === 0) {
        throw new AppServiceError(`فشل التحقق قبل الاستيراد: يوجد ${parsed.errors.length} خطأ في الصفوف. يرجى تصحيح الملف والمحاولة مجدداً.`, 400, 'BULK_IMPORT_VALIDATION_FAILED');
    }
    const now = new Date().toISOString();
    let importedCount = 0;
    let secondaryImportedCount = 0;
    db.transaction(() => {
        if (entityType === 'employees') {
            const stmt = db.prepare(`
        INSERT INTO employees (
          employee_code, full_name, job_title, department, specialty,
          academic_qualification, hire_date, employment_status, phone, email,
          address, annual_leave_balance, sick_leave_balance, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, NULL)
      `);
            for (const r of parsed.validRows) {
                stmt.run(r.employee_code, r.full_name, r.job_title, r.department, r.specialty, r.academic_qualification, r.hire_date, r.employment_status, r.phone, r.email, r.annual_leave_balance, r.sick_leave_balance, r.notes, ctx.user.id, now, now);
                importedCount++;
            }
        }
        else if (entityType === 'fields_wells') {
            const findField = db.prepare(`SELECT id FROM fields WHERE code = ? COLLATE NOCASE`);
            const insertField = db.prepare(`
        INSERT INTO fields (
          name, code, location, description, notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, '', '', ?, ?, ?, NULL)
      `);
            const insertWell = db.prepare(`
        INSERT INTO wells (
          field_id, well_name, well_code, well_type, formation, status,
          additional_info, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `);
            for (const r of parsed.validRows) {
                const fieldCode = String(r.field_code);
                let fieldRow = findField.get(fieldCode);
                if (!fieldRow) {
                    const fRes = insertField.run(r.field_name, fieldCode, r.field_location, ctx.user.id, now, now);
                    fieldRow = { id: Number(fRes.lastInsertRowid) };
                    secondaryImportedCount++;
                }
                insertWell.run(fieldRow.id, r.well_name, r.well_code, r.well_type, r.formation, r.well_status, r.additional_info, ctx.user.id, now, now);
                importedCount++;
            }
        }
        else if (entityType === 'equipment') {
            const stmt = db.prepare(`
        INSERT INTO equipment (
          asset_id, name, manufacturer, model, serial_number,
          purchase_date, commissioning_date, location, operational_status,
          responsible_employee_id, responsible_name, responsible_section,
          next_maintenance_date, next_calibration_date, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `);
            for (const r of parsed.validRows) {
                stmt.run(r.asset_id, r.name, r.manufacturer, r.model, r.serial_number, r.purchase_date, r.commissioning_date, r.location, r.operational_status, r.responsible_name, r.responsible_section, r.next_maintenance_date, r.next_calibration_date, r.notes, ctx.user.id, now, now);
                importedCount++;
            }
        }
        else if (entityType === 'inventory') {
            const insertItem = db.prepare(`
        INSERT INTO inventory_items (
          item_code, name, category_code, category_label, current_quantity,
          unit_of_measure, min_stock_threshold, storage_location, receipt_date,
          expiry_date, supplier, is_chemical, hazard_classifications_json,
          notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `);
            const insertInitTx = db.prepare(`
        INSERT INTO inventory_transactions (
          item_id, transaction_type, quantity, balance_before, balance_after,
          transaction_date, performed_by_name, reference_no, notes, recorded_by, created_at
        ) VALUES (?, 'stock_in', ?, 0, ?, ?, ?, 'EXCEL-IMPORT', 'رصيد مستورد من ملف Excel', ?, ?)
      `);
            for (const r of parsed.validRows) {
                const res = insertItem.run(r.item_code, r.name, r.category_code, r.category_label, r.current_quantity, r.unit_of_measure, r.min_stock_threshold, r.storage_location, r.receipt_date, r.expiry_date, r.supplier, r.is_chemical, r.hazard_classifications_json, r.notes, ctx.user.id, now, now);
                const itemId = Number(res.lastInsertRowid);
                const qty = Number(r.current_quantity);
                if (qty > 0) {
                    insertInitTx.run(itemId, qty, qty, String(r.receipt_date || now.slice(0, 10)), ctx.user.full_name, ctx.user.id, now);
                }
                importedCount++;
            }
        }
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'BULK_IMPORT_EXECUTED',
            targetType: entityType,
            targetId: String(importedCount),
            details: {
                entityType,
                importedCount,
                secondaryImportedCount,
            },
        });
    })();
    const message = entityType === 'fields_wells'
        ? `تم استيراد ${importedCount} بئر بنجاح${secondaryImportedCount > 0 ? ` وإنشاء ${secondaryImportedCount} حقل جديد` : ''}.`
        : `تم استيراد ${importedCount} سجل بنجاح داخل قاعدة البيانات.`;
    return {
        entityType,
        importedCount,
        secondaryImportedCount,
        message,
    };
}
