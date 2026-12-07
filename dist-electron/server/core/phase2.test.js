import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from './db/connection.js';
import { runMigrations } from './db/migrator.js';
import { FileLogger } from './logger.js';
import { resolveDataPaths } from './paths.js';
import { buildSampleQrPayload, parseScannedQrCode } from './qrPayload.js';
import { deleteLabAttachment, listAttachments, readLabAttachmentFile, uploadLabAttachment, } from './services/attachmentsService.js';
import { loginWithCredentials, performFirstRunSetup } from './services/authService.js';
import { createCylinder, listCylinders, softDeleteCylinder, } from './services/cylindersService.js';
import { getDashboardSummary } from './services/dashboardService.js';
import { createField, createWell, getFieldDetail, getWellDetail, softDeleteField, softDeleteWell, } from './services/fieldsWellsService.js';
import { generateSamplePdfBuffer, renderSampleLanHtml, } from './services/lanServerService.js';
import { comparePvtAnalyses, createPvtAnalysis, getPvtAnalysisDetail, softDeletePvtAnalysis, } from './services/pvtService.js';
import { listRecycleBinItems, purgeRecycleBinItem, restoreRecycleBinItem, } from './services/recycleBinService.js';
import { addCustodyTransfer, createSample, getSampleDetail, lookupSampleByQrScan, recordSampleQcCheck, softDeleteSample, } from './services/samplesService.js';
import { createUser } from './services/usersService.js';
import { AppServiceError } from './types.js';
import { computeCylinderHydroState, convertDensity, convertPressure, convertTemperature, convertVolume, } from './units.js';
function createTempSandbox() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-phase2-test-'));
    const paths = resolveDataPaths(tempDir);
    const logger = new FileLogger(paths.dataDir);
    const db = openDatabase(paths.dbPath);
    runMigrations(db, logger);
    return { tempDir, paths, logger, db };
}
test('Phase 2 unit conversions and cylinder Hydro-test state computation', () => {
    const barVal = convertPressure(1450.3773773, 'psi', 'bar');
    assert.ok(barVal !== null && Math.abs(barVal - 100) < 0.001);
    assert.equal(convertPressure(null, 'psi', 'bar'), null);
    const cVal = convertTemperature(212, 'F', 'C');
    assert.ok(cVal !== null && Math.abs(cVal - 100) < 0.001);
    const fVal = convertTemperature(0, 'C', 'F');
    assert.equal(fVal, 32);
    const bblVal = convertVolume(158987.294928, 'cc', 'bbl');
    assert.ok(bblVal !== null && Math.abs(bblVal - 1) < 0.0001);
    assert.equal(convertDensity(0.85, 'g/cc', 'kg/m3'), 850);
    assert.equal(convertDensity(850, 'kg/m3', 'g/cc'), 0.85);
    const ref = new Date('2026-06-15T12:00:00Z');
    assert.equal(computeCylinderHydroState('2026-06-10', 30, ref).hydro_state, 'expired');
    assert.equal(computeCylinderHydroState('2026-06-25', 30, ref).hydro_state, 'expiring_soon');
    assert.equal(computeCylinderHydroState('2026-10-01', 30, ref).hydro_state, 'valid');
});
test('Phase 2 QR payload builder and multi-format scanner parser', () => {
    const payload = buildSampleQrPayload({
        sample_number: 'BHS-RML-2026-001',
        sample_type_code: 'BOTTOM_HOLE',
        sample_type_label: 'عينات قاع البئر',
        field_name: 'حقل الرميلة',
        well_name: 'بئر R-101',
        formation: 'تكوين المشرف',
        source: 'Bottom Hole Wireline',
        sampling_date: '2026-06-01',
        receipt_date: '2026-06-02',
        sample_pressure: 3250,
        sample_pressure_unit: 'psi',
        sample_temperature: 195,
        sample_temperature_unit: 'F',
        opening_pressure: 3240,
        opening_pressure_unit: 'psi',
        volume: 600,
        volume_unit: 'cc',
        choke_size: '32/64',
        cylinder_number: 'CYL-BH-01',
        receiver_name: 'المهندس علي',
        qc_status: 'passed',
    }, 'http://192.168.1.50:4872/lan/sample/BHS-RML-2026-001');
    const jsonParsed = parseScannedQrCode(JSON.stringify(payload));
    assert.equal(jsonParsed.sampleNumber, 'BHS-RML-2026-001');
    assert.equal(jsonParsed.offlinePayload?.sys, 'PVT-LAB-IRAQ');
    assert.equal(jsonParsed.offlinePayload?.pressure, '3250 psi');
    const urlParsed = parseScannedQrCode('http://10.0.0.15:4872/lan/sample/SHP-2026-099?dl=1');
    assert.equal(urlParsed.sampleNumber, 'SHP-2026-099');
    assert.equal(urlParsed.offlinePayload, null);
    const rawParsed = parseScannedQrCode('OIL-2026-007');
    assert.equal(rawParsed.sampleNumber, 'OIL-2026-007');
});
test('Phase 2 full lab workflow: Fields/Wells, Cylinders Hydro alerts, Samples Custody/QC/QR, PVT, Attachments, LAN PDF, Recycle Bin & RBAC', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        const manager = performFirstRunSetup(db, {
            username: 'lab_mgr',
            password: 'LabManager2026!',
            confirmPassword: 'LabManager2026!',
            fullName: 'مدير المختبر',
            divisionName: 'شعبة الموائع المكمنية (PVT)',
        });
        createUser(db, manager.token, {
            username: 'lab_eng',
            password: 'LabEngineer2026!',
            full_name: 'المهندس أحمد',
            role_code: 'engineer',
            division_name: 'شعبة الموائع المكمنية',
            job_title: 'مهندس مختبر PVT',
        });
        createUser(db, manager.token, {
            username: 'lab_view',
            password: 'LabViewer2026!',
            full_name: 'مراقب الجودة',
            role_code: 'viewer',
            division_name: 'شعبة الموائع المكمنية',
            job_title: 'مطلع',
        });
        const engineer = loginWithCredentials(db, 'lab_eng', 'LabEngineer2026!');
        const viewer = loginWithCredentials(db, 'lab_view', 'LabViewer2026!');
        // 1. RBAC checks: viewer cannot create fields/samples/pvt; engineer cannot soft-delete
        assert.throws(() => createField(db, viewer.token, { name: 'حقل محظور', code: 'BLK-01' }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        // 2. Fields & Wells CRUD + constraints
        const field = createField(db, engineer.token, {
            name: 'حقل الرميلة الشمالي',
            code: 'RML-N',
            location: 'البصرة',
            description: 'حقل رئيسي',
        });
        assert.throws(() => createField(db, engineer.token, { name: 'مكرر', code: 'rml-n' }), (err) => err instanceof AppServiceError && err.statusCode === 409);
        const well = createWell(db, engineer.token, {
            field_id: field.id,
            well_name: 'بئر R-105',
            well_code: 'R-105',
            well_type: 'نفطي منتج',
            formation: 'تكوين المشرف',
            status: 'منتج',
        });
        // Field with active well cannot be soft-deleted
        assert.throws(() => softDeleteField(db, manager.token, field.id), (err) => err instanceof AppServiceError && err.statusCode === 409);
        // 3. Cylinders & Hydro-test alert notifications
        const expiredCylinder = createCylinder(db, engineer.token, {
            cylinder_code: 'CYL-EXP-01',
            serial_number: 'SN-9901',
            cylinder_type: 'bottom_hole',
            capacity_value: 600,
            capacity_unit: 'cc',
            working_pressure: 10000,
            working_pressure_unit: 'psi',
            last_hydro_test_date: '2024-01-01',
            hydro_test_expiry_date: '2025-01-01',
            status: 'available',
        });
        assert.equal(expiredCylinder.hydro_state, 'expired');
        const cylList = listCylinders(db, viewer.token, { hydroFilter: 'expired' });
        assert.equal(cylList.total, 1);
        // 4. Samples creation (unique sample_number, auto QR, initial custody)
        const bhsSample = createSample(db, engineer.token, {
            sample_number: 'BHS-2026-001',
            sample_type_code: 'BOTTOM_HOLE',
            field_id: field.id,
            well_id: well.id,
            formation: 'تكوين المشرف',
            source: 'Wireline <Test> & "Station"',
            sampling_date: '2026-06-01',
            receipt_date: '2026-06-02',
            sample_pressure: 3420,
            sample_pressure_unit: 'psi',
            sample_temperature: 204,
            sample_temperature_unit: 'F',
            opening_pressure: 3410,
            opening_pressure_unit: 'psi',
            volume: 600,
            volume_unit: 'cc',
            choke_size: '32/64 in',
            cylinder_id: expiredCylinder.id,
            receiver_name: 'المهندس أحمد',
        });
        assert.equal(bhsSample.qr_enabled, 1);
        assert.ok(bhsSample.qr_payload_json.includes('BHS-2026-001'));
        assert.equal(bhsSample.cylinder_hydro_state, 'expired');
        // Duplicate sample number rejected with 409
        assert.throws(() => createSample(db, engineer.token, {
            sample_number: 'bhs-2026-001',
            sample_type_code: 'OIL_SAMPLE',
            field_id: field.id,
            well_id: well.id,
        }), (err) => err instanceof AppServiceError && err.statusCode === 409);
        // Chain of custody + QC Check
        addCustodyTransfer(db, engineer.token, bhsSample.id, {
            stage: 'moved_to_lab',
            from_location: 'غرفة الاستلام',
            to_location: 'مختبر PVT - خلية رقم 1',
            responsible_person: 'المهندس أحمد',
            notes: 'تم فحص الختم والانتقال',
        });
        const afterQc = recordSampleQcCheck(db, engineer.token, bhsSample.id, {
            qc_status: 'passed',
            qc_leak_check: 'passed',
            qc_pressure_check: 'passed',
            qc_checked_by: 'مدير الجودة',
            qc_notes: 'العينة صالحة وممثلة للمكمن',
        });
        assert.equal(afterQc.qc_status, 'passed');
        // Viewer blocked from QC & Custody
        assert.throws(() => recordSampleQcCheck(db, viewer.token, bhsSample.id, {
            qc_status: 'failed',
            qc_leak_check: 'failed',
            qc_pressure_check: 'failed',
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        const sampleDetail = getSampleDetail(db, viewer.token, bhsSample.id);
        assert.equal(sampleDetail.custodyLogs.length, 2);
        // QR Scan lookup using self-contained payload
        const qrLookup = lookupSampleByQrScan(db, viewer.token, afterQc.qr_payload_json);
        assert.equal(qrLookup.matchedSample?.id, bhsSample.id);
        assert.equal(qrLookup.parsed.offlinePayload?.qc_status, 'passed');
        // 5. Dashboard notifications include expired cylinder & pending QC alerts
        const dashBeforePvt = getDashboardSummary(db, paths, logger, manager.token);
        assert.equal(dashBeforePvt.expiredCylindersCount, 1);
        assert.ok(dashBeforePvt.notifications.some((n) => n.id === 'hydro-expired-cylinders'));
        // 6. PVT Analyses: zero fabricated values for blank fields + comparison
        const cme = createPvtAnalysis(db, engineer.token, {
            analysis_number: 'PVT-CME-001',
            sample_id: bhsSample.id,
            analysis_type: 'CME',
            test_date: '2026-06-05',
            reservoir_temperature: 204,
            reservoir_temperature_unit: 'F',
            saturation_pressure: 2850,
            saturation_pressure_unit: 'psi',
            density: null,
            api_gravity: 33.4,
            measurements: [
                {
                    stage_no: 1,
                    pressure: 4500,
                    pressure_unit: 'psi',
                    temperature: 204,
                    temperature_unit: 'F',
                    liquid_volume: null,
                    gas_volume: null,
                    total_volume: null,
                    volume_unit: 'cc',
                    relative_volume: 0.972,
                    oil_fvf_bo: null,
                    solution_gor_rs: null,
                    z_factor: null,
                    density: null,
                    viscosity_cp: null,
                    notes: '',
                },
            ],
            tester_name: 'المهندس أحمد',
        });
        assert.equal(cme.density, null);
        assert.equal(cme.measurements?.[0].oil_fvf_bo, null);
        const dle = createPvtAnalysis(db, engineer.token, {
            analysis_number: 'PVT-DLE-002',
            sample_id: bhsSample.id,
            analysis_type: 'DLE',
            test_date: '2026-06-06',
            reservoir_temperature: 95.5,
            reservoir_temperature_unit: 'C',
            saturation_pressure: 196.5,
            saturation_pressure_unit: 'bar',
            tester_name: 'المهندس أحمد',
        });
        const compared = comparePvtAnalyses(db, viewer.token, [cme.id, dle.id]);
        assert.equal(compared.length, 2);
        // 7. Attachments upload, magic-byte rejection & download
        const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF').toString('base64');
        const att = uploadLabAttachment(db, paths, engineer.token, {
            entity_type: 'pvt_analysis',
            entity_id: cme.id,
            filename: 'cme-lab-sheet.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdfBase64,
        });
        assert.equal(listAttachments(db, viewer.token, 'pvt_analysis', cme.id).length, 1);
        const downloaded = readLabAttachmentFile(db, paths, viewer.token, att.id);
        assert.equal(downloaded.buffer.toString('utf8').startsWith('%PDF-'), true);
        assert.throws(() => uploadLabAttachment(db, paths, engineer.token, {
            entity_type: 'sample',
            entity_id: bhsSample.id,
            filename: 'spoofed.pdf',
            mimeType: 'application/pdf',
            base64Data: Buffer.from('MZ-not-a-pdf-payload').toString('base64'),
        }), (err) => err instanceof AppServiceError && err.statusCode === 400);
        deleteLabAttachment(db, paths, engineer.token, att.id);
        assert.equal(getPvtAnalysisDetail(db, viewer.token, cme.id).attachments.length, 0);
        // 8. LAN HTML escaping & PDF binary buffer generation
        const html = renderSampleLanHtml(db, paths, 'BHS-2026-001');
        assert.equal(html.includes('Wireline &lt;Test&gt; &amp; &quot;Station&quot;'), true);
        const pdfBuf = generateSamplePdfBuffer(db, paths, 'BHS-2026-001');
        const pdfAscii = pdfBuf.toString('ascii');
        assert.equal(pdfAscii.startsWith('%PDF-1.4'), true);
        assert.equal(pdfAscii.includes('%%EOF'), true);
        // Detail endpoints for Field and Well
        assert.equal(getFieldDetail(db, viewer.token, field.id).samples.length, 1);
        assert.equal(getWellDetail(db, viewer.token, well.id).analyses.length, 2);
        // 9. Engineer blocked from soft deleting sample/pvt; Manager soft-deletes & Recycle Bin restores/purges
        assert.throws(() => softDeletePvtAnalysis(db, engineer.token, cme.id), (err) => err instanceof AppServiceError && err.statusCode === 403);
        softDeletePvtAnalysis(db, manager.token, cme.id);
        softDeletePvtAnalysis(db, manager.token, dle.id);
        softDeleteSample(db, manager.token, bhsSample.id);
        softDeleteWell(db, manager.token, well.id);
        softDeleteField(db, manager.token, field.id);
        softDeleteCylinder(db, manager.token, expiredCylinder.id);
        const bin = listRecycleBinItems(db, manager.token);
        assert.equal(bin.length, 6);
        // Cannot restore well while parent field is deleted
        assert.throws(() => restoreRecycleBinItem(db, manager.token, 'well', well.id), (err) => err instanceof AppServiceError && err.statusCode === 409);
        restoreRecycleBinItem(db, manager.token, 'field', field.id);
        restoreRecycleBinItem(db, manager.token, 'well', well.id);
        restoreRecycleBinItem(db, manager.token, 'sample', bhsSample.id);
        restoreRecycleBinItem(db, manager.token, 'pvt_analysis', cme.id);
        // Purge remaining deleted items in dependency order
        purgeRecycleBinItem(db, manager.token, 'pvt_analysis', dle.id);
        purgeRecycleBinItem(db, manager.token, 'cylinder', expiredCylinder.id);
        assert.equal(listRecycleBinItems(db, manager.token).length, 0);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
