import React from 'react';
import Modal from './Modal';

export default function DetailsDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'lg',
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={subtitle}
      footer={footer}
      size={size}
    >
      {children}
    </Modal>
  );
}