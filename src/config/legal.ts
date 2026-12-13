// Medical Reminder — Firebase Edition (v2.0.0)
export const LEGAL_CONFIG = {
  productName: 'Medical Reminder',
  operatorName: 'Medical Reminder Operations (Update Registered Legal Entity Name)',
  registeredAddress: 'Update Registered Business Address, City, State, PIN, India',
  supportEmail: 'support@medicalreminder.example',
  grievanceOfficerName: 'Update Grievance Officer Name',
  grievanceOfficerEmail: 'grievance@medicalreminder.example',
  jurisdiction: 'Pune, Maharashtra, India',
  effectiveDate: 'December 8, 2026',
  isPlaceholderOperatorDetails: true,
} as const;

export type LegalDocKey = 'privacy' | 'terms' | 'cookies' | 'refunds' | 'business';
