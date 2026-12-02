import React, { useState, useMemo } from 'react';
import DataTable from '../components/DataTable.jsx';
import { Plus } from 'lucide-react';

const ENTITY_TYPES = [
  { key: 'students', label: 'Students' },
  { key: 'batches', label: 'Batches' },
  { key: 'staff', label: 'Staff Directory' },
  { key: 'attendance', label: 'Attendance Records' },
  { key: 'feeStructures', label: 'Fee Structures' },
  { key: 'feePayments', label: 'Fee Payments' },
  { key: 'homeworks', label: 'Homework' },
  { key: 'tests', label: 'Tests' },
  { key: 'studyMaterials', label: 'Study Materials' },
  { key: 'lessonPlans', label: 'Lesson Plans' },
];

function entityPickerClass(selected, key) {
  if (selected === key) return 'bg-indigo-600 hover:bg-indigo-500 text-white';
  return 'text-zinc-400 hover:text-zinc-200 bg-zinc-900/50';
}

function InstituteDataSection({ institute, onAction, showInstituteData, setShowInstituteData }) {
  const instId = institute ? (institute.id || institute._id || '') : '';
  const [selectedEntity, setSelectedEntity] = useState('students');
  const [entityRecords, setEntityRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState('');
  const [formValues, setFormValues] = useState({});

  const loadRecords = async () => {
    setIsLoading(true);
    try {
      const result = await onAction(`/api/institutes/${instId}/data/${selectedEntity}`, {
        method: 'GET',
      });
      setEntityRecords(result.records || []);
    } catch (err) {
      console.error('Failed to load records:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useState(() => { loadRecords(); }, [selectedEntity]);

  const columns = [
    { key: 'id', label: 'ID', width: '120px' },
    { key: 'name', label: 'Name', width: '200px' },
  ];

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await onAction(`/api/institutes/${instId}/data/${selectedEntity}`, {
        method: 'POST',
        payload: formValues,
      });
      setShowAddForm(false);
      setFormValues({});
      loadRecords();
    } catch (err) {
      console.error('Create failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await onAction(`/api/institutes/${instId}/data/${selectedEntity}/${editingRecordId}`, {
        method: 'PUT',
        payload: formValues,
      });
      setShowAddForm(false);
      setEditingRecordId(null);
      setFormValues({});
      loadRecords();
    } catch (err) {
      console.error('Update failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteConfirmId) return;
    setIsLoading(true);
    try {
      await onAction(`/api/institutes/${instId}/data/${selectedEntity}/${deleteConfirmId}`, {
        method: 'DELETE',
      });
      setDeleteConfirmId('');
      setEditingRecordId(null);
      setFormValues({});
      loadRecords();
    } catch (err) {
      console.error('Delete failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const renderFormFields = () => <div>Select entity type</div>;

  return (
    <div>
      <h2 className="text-zinc-100">Institute Data - {selectedEntity}</h2>
      <p className="text-zinc-400">Manage institute records.</p>
      <div className="grid grid-cols-2 gap-2 mb-4">
        {ENTITY_TYPES.map((entity) => (
          <button
            key={entity.key}
            type="button"
            onClick={() => setSelectedEntity(entity.key)}
            className={entityPickerClass(selectedEntity, entity.key)}
          >
            {entity.label}
          </button>
        ))}
      </div>
      {isLoading && <span>Loading...</span>}
      {entityRecords.length === 0 && <p>No records found.</p>}
      {entityRecords.length > 0 && (
        <DataTable rows={entityRecords} columns={columns} rowKey={(row) => row.id} />
      )}
      {showAddForm && (
        <form onSubmit={handleAddSubmit}>
          <input type="hidden" value={instId} />
          <div>{renderFormFields()}</div>
          <button type="submit">Save</button>
          <button type="button" onClick={() => setShowAddForm(false)}>Cancel</button>
        </form>
      )}
    </div>
  );
}

export default InstituteDataSection;