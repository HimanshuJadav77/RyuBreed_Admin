import fs from 'fs';
import { getFirestore } from '../config/firebase.js';
import {
  DATA_TRANSFER_LIMITS,
  EXCEL_SCHEMA_VERSION,
  EXPORTABLE_WORKSHEETS,
  IMPORTABLE_WORKSHEETS,
  WORKSHEET_DEFS,
  generateErrorReportBuffer,
  generateImportTemplateBuffer,
} from '../services/excel-schema.js';
import {
  confirmExcelImport,
  getImportPreview,
  previewExcelImport,
} from '../services/excel-import.js';
import {
  cleanupExportJobFile,
  getExportJob,
  startExportJob,
} from '../services/excel-export.js';

export const DataTransferController = {
  getMetadata(req, res) {
    return res.json({
      success: true,
      schemaVersion: EXCEL_SCHEMA_VERSION,
      limits: DATA_TRANSFER_LIMITS,
      importableCategories: IMPORTABLE_WORKSHEETS.map((k) => ({
        key: k,
        label: WORKSHEET_DEFS[k].label,
        superAdminOnly: Boolean(WORKSHEET_DEFS[k].superAdminOnlyImport),
      })),
      exportableCategories: EXPORTABLE_WORKSHEETS.map((k) => ({
        key: k,
        label: WORKSHEET_DEFS[k].label,
        supportsDateFilter: Boolean(WORKSHEET_DEFS[k].dateField),
      })),
    });
  },

  async downloadTemplate(req, res) {
    try {
      const rawCats = typeof req.query.categories === 'string' ? req.query.categories : '';
      const categories = rawCats
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      const buffer = await generateImportTemplateBuffer(categories);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="ryubreed_import_template.xlsx"');
      return res.send(buffer);
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async previewImport(req, res) {
    try {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ success: false, error: 'Please upload an .xlsx file.' });
      }
      const db = req.db || getFirestore();
      const targetInstituteId = req.body?.targetInstituteId
        ? String(req.body.targetInstituteId).trim()
        : null;
      const onConflict = req.body?.onConflict ? String(req.body.onConflict).trim() : 'reject';

      const result = await previewExcelImport({
        db,
        buffer: req.file.buffer,
        fileName: req.file.originalname,
        adminUser: req.session.adminUser,
        targetInstituteId: targetInstituteId || null,
        onConflict,
      });

      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async confirmImport(req, res) {
    try {
      const { previewId, confirm } = req.body || {};
      const db = req.db || getFirestore();
      const result = await confirmExcelImport({
        db,
        previewId,
        adminUser: req.session.adminUser,
        confirm: confirm === true,
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async downloadErrorReport(req, res) {
    try {
      const { previewId } = req.body || {};
      const preview = previewId
        ? getImportPreview(previewId, req.session.adminUser?.uid || 'unknown')
        : null;
      const errors = preview ? preview.errors : Array.isArray(req.body?.errors) ? req.body.errors : [];
      const buffer = await generateErrorReportBuffer(errors);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="ryubreed_import_errors.xlsx"');
      return res.send(buffer);
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  startExport(req, res) {
    try {
      const {
        scope = 'selected',
        instituteIds = [],
        filter = {},
        categories = EXPORTABLE_WORKSHEETS,
        dateFrom = null,
        dateTo = null,
      } = req.body || {};

      const adminUser = req.session.adminUser;
      const isSuper = Boolean(adminUser?.isSuperAdmin || adminUser?.role === 'super_admin');
      if (scope === 'all' && !isSuper) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Super Admin role is required for all-institutes exports.',
        });
      }

      const db = req.db || getFirestore();
      const job = startExportJob({
        db,
        adminUser,
        scope,
        instituteIds: Array.isArray(instituteIds) ? instituteIds : [],
        filter: filter && typeof filter === 'object' ? filter : {},
        categories: Array.isArray(categories) ? categories : EXPORTABLE_WORKSHEETS,
        dateFrom,
        dateTo,
      });

      return res.json({
        success: true,
        jobId: job.jobId,
        status: job.status,
      });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  getExportStatus(req, res) {
    const job = getExportJob(req.params.jobId, req.session.adminUser?.uid || 'unknown');
    if (!job) {
      return res.status(404).json({ success: false, error: 'Export job not found.' });
    }
    return res.json({
      success: true,
      jobId: job.jobId,
      status: job.status,
      scope: job.scope,
      processedInstitutes: job.processedInstitutes,
      totalRows: job.totalRows,
      rowCounts: job.rowCounts,
      error: job.error,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    });
  },

  downloadExport(req, res) {
    const job = getExportJob(req.params.jobId, req.session.adminUser?.uid || 'unknown');
    if (!job) {
      return res.status(404).json({ success: false, error: 'Export job not found.' });
    }
    if (job.status !== 'completed' || !job.filePath || !fs.existsSync(job.filePath)) {
      return res.status(400).json({
        success: false,
        error: job.error || 'Export file is not ready or has already been downloaded.',
      });
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ryubreed_export_${job.scope}_${job.jobId}.xlsx"`
    );

    const stream = fs.createReadStream(job.filePath);
    const cleanup = () => cleanupExportJobFile(job.jobId);
    res.on('finish', cleanup);
    res.on('close', cleanup);
    stream.on('error', (err) => {
      cleanup();
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: err.message });
      }
    });
    stream.pipe(res);
  },
};

