import { getFirestore } from '../../config/firebase.js';
import { hasDirectFirestoreAccess, normalizeTimestamp, isJsonRequest } from './dashboard-domain.js';

function _getInstituteCollection(entity) {
  const defs = {
    students: 'students',
    batches: 'batches',
    staff: 'settings',
    attendance: 'attendanceRecords',
    feeStructures: 'feeStructures',
    feePayments: 'feePayments',
    homeworks: 'homeworks',
    tests: 'tests',
    studyMaterials: 'studyMaterials',
    lessonPlans: 'lessonPlans',
  };
  return defs[entity];
}

function _instituteDbRef(db, instituteId, entity) {
  const collection = _getInstituteCollection(entity);
  if (!collection) return null;
  return db.collection('institutes').doc(instituteId).collection(collection);
}

export async function getInstituteData(req, res) {
  try {
    const { instituteId } = req.params;
    const { entity } = req.params;

    // Validate entity type
    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    // Verify institute exists (best-effort, tolerate 403)
    let db;
    try {
      const hasAcc = hasDirectFirestoreAccess();
      if (hasAcc) {
        db = getFirestore();
        const instSnap = await db.collection('institutes').doc(instituteId).get();
        if (!instSnap.exists) {
          return res.status(404).json({ success: false, error: 'Institute not found.' });
        }
      } else {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }
    } catch {
      // Best-effort: continue even if institute lookup fails
    }

    db = db || getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    // List records scoped under institutes/{instituteId}/
    let docs = [];
    try {
      if (entity === 'staff') {
        const staffDoc = await db
          .collection('institutes')
          .doc(instituteId)
          .collection('settings')
          .doc('staff_directory')
          .get();
        if (staffDoc.exists) {
          const rawVal = staffDoc.data()?.value;
          let list = [];
          if (Array.isArray(rawVal)) list = rawVal;
          else if (typeof rawVal === 'string') {
            try {
              const parsed = JSON.parse(rawVal);
              if (Array.isArray(parsed)) list = parsed;
            } catch {
              list = [];
            }
          }
          for (const member of list) {
            docs.push({
              id: member.id || member.staffId || '',
              ...member,
              subjects: Array.isArray(member.subjects) ? member.subjects.join(', ') : member.subjects || '',
            });
          }
        }
      } else {
        const snap = await collectionRef.limit(100).get();
        snap.forEach((doc) => {
          const d = doc.data() || {};
          d.id = doc.id;
          docs.push(d);
        });
      }
    } catch {
      // Non-blocking
    }

    if (isJsonRequest(req)) {
      return res.json({
        success: true,
        entity,
        instituteId,
        records: docs,
        user: req.session.adminUser,
      });
    }

    return res.render('institute-data', {
      title: `Institute Data: ${entity}`,
      entity,
      instituteId,
      records: docs,
      user: req.session.adminUser,
    });
  } catch (e) {
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, error: e.message });
    }
    return res.render('institute-data', {
      title: 'Institute Data',
      error: e.message,
      user: req.session.adminUser,
    });
  }
}

export async function getInstituteRecord(req, res) {
  try {
    const { instituteId, entity, recordId } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    if (entity === 'staff') {
      const staffDoc = await db
        .collection('institutes')
        .doc(instituteId)
        .collection('settings')
        .doc('staff_directory')
        .get();
      if (staffDoc.exists) {
        const rawVal = staffDoc.data()?.value;
        let list = [];
        if (Array.isArray(rawVal)) list = rawVal;
        else if (typeof rawVal === 'string') {
          try {
            const parsed = JSON.parse(rawVal);
            if (Array.isArray(parsed)) list = parsed;
          } catch {
            list = [];
          }
        }
        const member = list.find((m) => m.id === recordId || m.staffId === recordId);
        if (member) {
          return res.json({ success: true, record: { ...member, id: recordId } });
        }
      }
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }

    const doc = await collectionRef.doc(recordId).get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }
    return res.json({ success: true, record: { id: doc.id, ...doc.data() } });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
}

export async function createInstituteData(req, res) {
  try {
    const { instituteId, entity } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    const record = {
      ...req.body,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const docRef = await collectionRef.add(record);
    return res.status(201).json({
      success: true,
      record: { id: docRef.id, ...record },
      message: 'Record created successfully.',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function updateInstituteData(req, res) {
  try {
    const { instituteId, entity, recordId } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    if (entity === 'staff') {
      const staffDoc = await db
        .collection('institutes')
        .doc(instituteId)
        .collection('settings')
        .doc('staff_directory')
        .get();
      if (!staffDoc.exists) {
        return res.status(404).json({ success: false, error: 'Staff directory not found.' });
      }
      const rawVal = staffDoc.data()?.value;
      let list = [];
      if (Array.isArray(rawVal)) list = rawVal;
      else if (typeof rawVal === 'string') {
        try {
          const parsed = JSON.parse(rawVal);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [];
        }
      }
      const idx = list.findIndex((m) => m.id === recordId || m.staffId === recordId);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }
      list[idx] = { ...list[idx], ...req.body, updatedAt: new Date().toISOString() };
      await staffDoc.ref.set({ value: list }, { merge: true });
      return res.json({ success: true, record: list[idx], message: 'Record updated successfully.' });
    }

    const docRef = collectionRef.doc(recordId);
    const doc = await docRef.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }
    await docRef.set(
      { ...req.body, updatedAt: new Date().toISOString() },
      { merge: true }
    );
    return res.json({ success: true, message: 'Record updated successfully.' });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function deleteInstituteData(req, res) {
  try {
    const { instituteId, entity, recordId } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    if (entity === 'staff') {
      const staffDoc = await db
        .collection('institutes')
        .doc(instituteId)
        .collection('settings')
        .doc('staff_directory')
        .get();
      if (!staffDoc.exists) {
        return res.status(404).json({ success: false, error: 'Staff directory not found.' });
      }
      const rawVal = staffDoc.data()?.value;
      let list = [];
      if (Array.isArray(rawVal)) list = rawVal;
      else if (typeof rawVal === 'string') {
        try {
          const parsed = JSON.parse(rawVal);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [];
        }
      }
      const idx = list.findIndex((m) => m.id === recordId || m.staffId === recordId);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }
      list.splice(idx, 1);
      await staffDoc.ref.set({ value: list }, { merge: true });
      return res.json({ success: true, message: 'Record deleted successfully.' });
    }

    const docRef = collectionRef.doc(recordId);
    const doc = await docRef.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }
    await docRef.delete();
    return res.json({ success: true, message: 'Record deleted successfully.' });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}