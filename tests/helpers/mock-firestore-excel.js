/**
 * Excel import/export-specific Firestore mock - with batch support.
 * Re-exports from the shared mock-firestore module for backward compatibility.
 */
export { createMockFirestore, buildWorkbookBuffer, testUsers, createTestInstitute, createAcademicTestData, flattenAcademicDataForFirestore } from './mock-firestore.js';