import React, { useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, Plus, Trash2 } from 'lucide-react';
import {
  CalendarEventItem,
  PortalSettingsConfig,
  SettingsModuleKey,
} from '../../types/portalSettings';
import { NavTab } from '../../types/school';
import {
  SelectInputField,
  SettingsCard,
  TextareaInputField,
  TextInputField,
  ToggleSwitch,
} from './SettingsPrimitives';
import { TursoMediaStorageCard } from './TursoMediaStorageCard';

interface OpsPanelsProps {
  moduleKey: SettingsModuleKey;
  draft: PortalSettingsConfig;
  canEdit: boolean;
  isSuperAdmin: boolean;
  stats: {
    studentsCount: number;
    teachersCount: number;
    classesCount: number;
    resultsCount: number;
    logsCount: number;
  };
  downloadingBackup: boolean;
  onDownloadJsonBackup: () => void;
  onDownloadExcelBackup: () => void;
  onPatchSection: <K extends SettingsModuleKey>(
    key: K,
    patch: Partial<PortalSettingsConfig[K]>
  ) => void;
  onNavigate?: (tab: NavTab) => void;
}

const ALL_HW_FORMATS = ['PDF', 'JPG/PNG', 'DOCX', 'PPTX'];
const ALL_DOC_EXTS = ['PDF', 'JPG', 'PNG', 'XLSX', 'DOCX'];

export const SettingsOpsPanels: React.FC<OpsPanelsProps> = ({
  moduleKey,
  draft,
  canEdit,
  isSuperAdmin,
  stats,
  downloadingBackup,
  onDownloadJsonBackup,
  onDownloadExcelBackup,
  onPatchSection,
  onNavigate,
}) => {
  const [newBlock, setNewBlock] = useState('');
  const [newDocItem, setNewDocItem] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState('2026-08-15');
  const [newEventType, setNewEventType] =
    useState<CalendarEventItem['type']>('Gazetted Holiday');

  const dis = !canEdit;

  // 11. HOSTEL SETTINGS
  if (moduleKey === 'hostel') {
    const h = draft.hostel;
    const handleAddBlock = () => {
      const name = newBlock.trim();
      if (!name || h.blocks.includes(name)) return;
      onPatchSection('hostel', { blocks: [...h.blocks, name] });
      setNewBlock('');
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Residential Hostel, Dormitories & Mess Policy"
          description="Configure hostel wings, warden contacts, curfew rules, and mess meal timings for residential students."
          badge={h.enabled ? `${h.blocks.length} Wings Active` : 'Disabled'}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Enable Residential Hostel Management"
              checked={h.enabled}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { enabled: v })}
            />
            <ToggleSwitch
              label="Require Parent Approval for Gate Outpass"
              description="Student cannot leave campus hostel without guardian confirmation"
              checked={h.requireParentApprovalForOutpass}
              disabled={dis || !h.enabled}
              onChange={(v) =>
                onPatchSection('hostel', { requireParentApprovalForOutpass: v })
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <TextInputField
              label="Chief Warden Name"
              value={h.wardenName}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { wardenName: v })}
            />
            <TextInputField
              label="Warden Emergency Phone"
              value={h.wardenPhone}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { wardenPhone: v })}
            />
            <TextInputField
              label="Default Dorm Capacity (Beds)"
              type="number"
              min={1}
              max={60}
              value={h.defaultDormCapacity}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('hostel', { defaultDormCapacity: Number(v) || 8 })
              }
            />
            <TextInputField
              label="Monthly Hostel Lodging Fee (₹)"
              type="number"
              min={0}
              value={h.monthlyHostelFee}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('hostel', { monthlyHostelFee: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Monthly Mess / Food Fee (₹)"
              type="number"
              min={0}
              value={h.monthlyMessFee}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('hostel', { monthlyMessFee: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Evening Curfew / Roll-Call Time"
              type="time"
              value={h.curfewTime}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { curfewTime: v })}
            />
            <TextInputField
              label="Mess Breakfast Time"
              type="time"
              value={h.messBreakfastTime}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { messBreakfastTime: v })}
            />
            <TextInputField
              label="Mess Lunch Time"
              type="time"
              value={h.messLunchTime}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { messLunchTime: v })}
            />
            <TextInputField
              label="Mess Dinner Time"
              type="time"
              value={h.messDinnerTime}
              disabled={dis}
              onChange={(v) => onPatchSection('hostel', { messDinnerTime: v })}
            />
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-xs font-bold text-slate-700">Hostel Blocks / Wings</div>
            <div className="flex flex-wrap gap-2">
              {h.blocks.map((block) => (
                <span
                  key={block}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#eef1f6] text-[#0b245b] text-xs font-bold"
                >
                  {block}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        onPatchSection('hostel', {
                          blocks: h.blocks.filter((b) => b !== block),
                        })
                      }
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            {canEdit && (
              <div className="flex items-center gap-2 max-w-md pt-1">
                <input
                  type="text"
                  value={newBlock}
                  onChange={(e) => setNewBlock(e.target.value)}
                  placeholder="Add hostel block (e.g. Vivekanand Bhawan)"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-[#0b245b]"
                />
                <button
                  type="button"
                  onClick={handleAddBlock}
                  className="px-3.5 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  + Add Wing
                </button>
              </div>
            )}
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 12. LIBRARY SETTINGS
  if (moduleKey === 'library') {
    const l = draft.library;
    return (
      <SettingsCard
        title="Library Borrowing Rules & Overdue Fine Settings"
        description="Set book issue quotas, return duration limits, and per-day overdue fines for students and staff."
        badge={`Overdue: ₹${l.overdueFinePerDay}/day`}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ToggleSwitch
            label="Enable Library Module"
            checked={l.enabled}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { enabled: v })}
          />
          <ToggleSwitch
            label="Allow Book Reservations"
            checked={l.allowReservations}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { allowReservations: v })}
          />
          <ToggleSwitch
            label="Barcode / ISBN Scanner Mode"
            checked={l.barcodeScannerEnabled}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { barcodeScannerEnabled: v })}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <TextInputField
            label="Max Books per Student"
            type="number"
            min={1}
            max={20}
            value={l.maxBooksStudent}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { maxBooksStudent: Number(v) || 1 })}
          />
          <TextInputField
            label="Max Books per Teacher / Staff"
            type="number"
            min={1}
            max={30}
            value={l.maxBooksStaff}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { maxBooksStaff: Number(v) || 1 })}
          />
          <TextInputField
            label="Student Issue Duration (Days)"
            type="number"
            min={1}
            max={90}
            value={l.studentIssueDays}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { studentIssueDays: Number(v) || 14 })}
          />
          <TextInputField
            label="Staff Issue Duration (Days)"
            type="number"
            min={1}
            max={180}
            value={l.staffIssueDays}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { staffIssueDays: Number(v) || 30 })}
          />
          <TextInputField
            label="Overdue Fine per Day (₹)"
            type="number"
            min={0}
            value={l.overdueFinePerDay}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { overdueFinePerDay: Number(v) || 0 })}
          />
          <TextInputField
            label="Max Overdue Fine Cap (₹)"
            type="number"
            min={0}
            value={l.maxOverdueFine}
            disabled={dis}
            onChange={(v) => onPatchSection('library', { maxOverdueFine: Number(v) || 0 })}
          />
          <TextInputField
            label="Lost Book Penalty Multiplier (× MRP)"
            type="number"
            min={1}
            max={5}
            step="0.5"
            value={l.lostBookPenaltyMultiplier}
            disabled={dis}
            onChange={(v) =>
              onPatchSection('library', { lostBookPenaltyMultiplier: Number(v) || 1 })
            }
          />
        </div>
      </SettingsCard>
    );
  }

  // 13. HOMEWORK & ASSIGNMENT SETTINGS
  if (moduleKey === 'homework') {
    const hw = draft.homework;
    const toggleFormat = (fmt: string) => {
      if (dis) return;
      const exists = hw.allowedFormats.includes(fmt);
      onPatchSection('homework', {
        allowedFormats: exists
          ? hw.allowedFormats.filter((x) => x !== fmt)
          : [...hw.allowedFormats, fmt],
      });
    };

    return (
      <SettingsCard
        title="Homework & Digital Assignment Rules"
        description="Control submission deadlines, allowed attachment formats, and teacher grading style."
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ToggleSwitch
            label="Enable Digital Homework"
            checked={hw.enabled}
            disabled={dis}
            onChange={(v) => onPatchSection('homework', { enabled: v })}
          />
          <ToggleSwitch
            label="Allow Late Submissions"
            checked={hw.allowLateSubmission}
            disabled={dis}
            onChange={(v) => onPatchSection('homework', { allowLateSubmission: v })}
          />
          <ToggleSwitch
            label="Notify Parents on New Assignment"
            checked={hw.notifyParentsOnAssign}
            disabled={dis}
            onChange={(v) => onPatchSection('homework', { notifyParentsOnAssign: v })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <TextInputField
            label="Max Attachment Size (MB)"
            type="number"
            min={1}
            max={50}
            value={hw.maxAttachmentMb}
            disabled={dis}
            onChange={(v) => onPatchSection('homework', { maxAttachmentMb: Number(v) || 10 })}
          />
          <TextInputField
            label="Default Submission Window (Days)"
            type="number"
            min={1}
            max={30}
            value={hw.defaultSubmissionDays}
            disabled={dis}
            onChange={(v) =>
              onPatchSection('homework', { defaultSubmissionDays: Number(v) || 3 })
            }
          />
          <SelectInputField
            label="Teacher Evaluation Style"
            value={hw.gradingStyle}
            disabled={dis}
            options={[
              { value: 'Grades', label: 'Letter Grades (A+ to D)' },
              { value: 'Marks', label: 'Numeric Marks' },
              { value: 'Remarks Only', label: 'Written Remarks Only' },
            ]}
            onChange={(v) =>
              onPatchSection('homework', {
                gradingStyle: v as PortalSettingsConfig['homework']['gradingStyle'],
              })
            }
          />
        </div>

        <div>
          <div className="text-xs font-bold text-slate-700 mb-2">Allowed Submission File Formats</div>
          <div className="flex flex-wrap gap-2">
            {ALL_HW_FORMATS.map((fmt) => {
              const active = hw.allowedFormats.includes(fmt);
              return (
                <button
                  key={fmt}
                  type="button"
                  disabled={dis}
                  onClick={() => toggleFormat(fmt)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold cursor-pointer disabled:opacity-60 ${
                    active ? 'bg-[#0b245b] text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {fmt}
                </button>
              );
            })}
          </div>
        </div>
      </SettingsCard>
    );
  }

  // 14. CERTIFICATE & ID CARD SETTINGS
  if (moduleKey === 'certificate') {
    const c = draft.certificate;
    return (
      <div className="space-y-5">
        <SettingsCard
          title="Report Card, TC, Bonafide & Character Certificate Designer"
          description="Customize official A4 report card toggles and serial prefixes for Transfer, Bonafide, and Character Certificates."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Show Official School Watermark"
              checked={c.showWatermark}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { showWatermark: v })}
            />
            <ToggleSwitch
              label="Show Principal Signature Block"
              checked={c.showPrincipalSignature}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { showPrincipalSignature: v })}
            />
            <ToggleSwitch
              label="Show Class Teacher Signature Block"
              checked={c.showClassTeacherSignature}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { showClassTeacherSignature: v })}
            />
            <ToggleSwitch
              label="Show Physical & Discipline Parameters"
              checked={c.showPhysicalParams}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { showPhysicalParams: v })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SelectInputField
              label="Report Card Template"
              value={c.reportCardStyle}
              disabled={dis}
              options={[
                { value: 'SV Gurukulam Official', label: 'SV Gurukulam Official A4' },
                { value: 'Royal Navy Editorial', label: 'Royal Navy Editorial A4' },
              ]}
              onChange={(v) =>
                onPatchSection('certificate', {
                  reportCardStyle: v as PortalSettingsConfig['certificate']['reportCardStyle'],
                })
              }
            />
            <TextInputField
              label="Transfer Certificate (TC) Prefix"
              value={c.tcPrefix}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { tcPrefix: v })}
            />
            <TextInputField
              label="Bonafide Certificate Prefix"
              value={c.bonafidePrefix}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { bonafidePrefix: v })}
            />
            <TextInputField
              label="Character Certificate Prefix"
              value={c.characterPrefix}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { characterPrefix: v })}
            />
          </div>

          <TextInputField
            label="Certificate Verification Footer Note"
            value={c.certificateFooterNote}
            disabled={dis}
            onChange={(v) => onPatchSection('certificate', { certificateFooterNote: v })}
          />
        </SettingsCard>

        <SettingsCard
          title="Student & Staff ID Card Template Setup"
          description="Configure card orientation, QR/Barcode placement, emergency contact, and A4 batch printing."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SelectInputField
              label="ID Card Orientation"
              value={c.idCardOrientation}
              disabled={dis}
              options={[
                { value: 'Vertical', label: 'Vertical Portrait' },
                { value: 'Horizontal', label: 'Horizontal Landscape' },
              ]}
              onChange={(v) =>
                onPatchSection('certificate', {
                  idCardOrientation: v as 'Vertical' | 'Horizontal',
                })
              }
            />
            <SelectInputField
              label="Scan Code Placement"
              value={c.idCardCodeType}
              disabled={dis}
              options={[
                { value: 'QR Code', label: 'QR Code (Front/Back)' },
                { value: 'Barcode', label: '1D Barcode' },
                { value: 'Both', label: 'Both QR + Barcode' },
              ]}
              onChange={(v) =>
                onPatchSection('certificate', {
                  idCardCodeType: v as 'QR Code' | 'Barcode' | 'Both',
                })
              }
            />
            <SelectInputField
              label="A4 Batch Print Layout"
              value={c.idCardBatchPerA4}
              disabled={dis}
              options={[
                { value: '8', label: '8 Cards per A4 Sheet' },
                { value: '10', label: '10 Cards per A4 Sheet' },
              ]}
              onChange={(v) => onPatchSection('certificate', { idCardBatchPerA4: v as '8' | '10' })}
            />
            <TextInputField
              label="Campus Emergency Helpline"
              value={c.idCardEmergencyPhone}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { idCardEmergencyPhone: v })}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <ToggleSwitch
              label="Print Student Blood Group on ID Card"
              checked={c.idCardShowBloodGroup}
              disabled={dis}
              onChange={(v) => onPatchSection('certificate', { idCardShowBloodGroup: v })}
            />
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('id-cards')}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Student &amp; Teacher ID Card Studio
              </button>
            )}
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 15. DOCUMENT & FILE SETTINGS
  if (moduleKey === 'documentFile') {
    const d = draft.documentFile;
    const toggleExt = (ext: string) => {
      if (dis) return;
      const exists = d.allowedExtensions.includes(ext);
      onPatchSection('documentFile', {
        allowedExtensions: exists
          ? d.allowedExtensions.filter((e) => e !== ext)
          : [...d.allowedExtensions, ext],
      });
    };
    const handleAddDoc = () => {
      const label = newDocItem.trim();
      if (!label || d.mandatoryStudentDocs.includes(label)) return;
      onPatchSection('documentFile', {
        mandatoryStudentDocs: [...d.mandatoryStudentDocs, label],
      });
      setNewDocItem('');
    };

    return (
      <SettingsCard
        title="Document Uploads, PDF Archive & Admission Checklist"
        description="Control file upload limits, Result PDF retention, and required student admission documents."
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <TextInputField
            label="Max Upload File Size (MB)"
            type="number"
            min={1}
            max={50}
            value={d.maxUploadMb}
            disabled={dis}
            onChange={(v) => onPatchSection('documentFile', { maxUploadMb: Number(v) || 10 })}
          />
          <TextInputField
            label="Archive Retention Policy (Years)"
            type="number"
            min={1}
            max={25}
            value={d.retentionYears}
            disabled={dis}
            onChange={(v) => onPatchSection('documentFile', { retentionYears: Number(v) || 7 })}
          />
          <ToggleSwitch
            label="Auto-Archive Uploaded Result PDFs"
            checked={d.autoArchiveResultPdfs}
            disabled={dis}
            onChange={(v) => onPatchSection('documentFile', { autoArchiveResultPdfs: v })}
          />
        </div>

        <div>
          <div className="text-xs font-bold text-slate-700 mb-2">Allowed Upload Extensions</div>
          <div className="flex flex-wrap gap-2">
            {ALL_DOC_EXTS.map((ext) => {
              const active = d.allowedExtensions.includes(ext);
              return (
                <button
                  key={ext}
                  type="button"
                  disabled={dis}
                  onClick={() => toggleExt(ext)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold cursor-pointer disabled:opacity-60 ${
                    active ? 'bg-[#0b245b] text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  .{ext}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="text-xs font-bold text-slate-700">Mandatory Admission Document Checklist</div>
          <div className="flex flex-wrap gap-2">
            {d.mandatoryStudentDocs.map((doc) => (
              <span
                key={doc}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold"
              >
                {doc}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      onPatchSection('documentFile', {
                        mandatoryStudentDocs: d.mandatoryStudentDocs.filter((x) => x !== doc),
                      })
                    }
                    className="text-amber-700 hover:text-rose-600 cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          {canEdit && (
            <div className="flex items-center gap-2 max-w-md pt-1">
              <input
                type="text"
                value={newDocItem}
                onChange={(e) => setNewDocItem(e.target.value)}
                placeholder="Add required document (e.g. Caste Certificate)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-[#0b245b]"
              />
              <button
                type="button"
                onClick={handleAddDoc}
                className="px-3.5 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                + Add
              </button>
            </div>
          )}
        </div>
      </SettingsCard>
    );
  }

  // 16. APPEARANCE & THEME SETTINGS
  if (moduleKey === 'appearance') {
    const ap = draft.appearance;
    return (
      <SettingsCard
        title="Appearance, Theme Palette & Display Formatting"
        description="Preserve the signature SV Gurukulam Royal Navy, White & Flame Gold design with readable display preferences."
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                name: 'Royal Navy & Flame Gold',
                colors: ['#0b245b', '#e5a91f', '#eef1f6'],
                desc: 'Official SV Gurukulam emblem palette',
              },
              {
                name: 'Midnight Sapphire',
                colors: ['#071940', '#2563eb', '#f1f5f9'],
                desc: 'Deep institutional navy contrast',
              },
              {
                name: 'Classic Slate Navy',
                colors: ['#0f1b33', '#d97706', '#f8fafc'],
                desc: 'Crisp editorial neutral tones',
              },
            ] as const
          ).map((preset) => {
            const active = ap.themePreset === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                disabled={dis}
                onClick={() => onPatchSection('appearance', { themePreset: preset.name })}
                className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'border-[#0b245b] bg-[#0b245b]/5 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-2">
                  {preset.colors.map((hex) => (
                    <span
                      key={hex}
                      className="w-6 h-6 rounded-full border border-black/10"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="text-xs font-extrabold text-[#0b245b]">{preset.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{preset.desc}</div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SelectInputField
            label="Typography Scale"
            value={ap.fontScale}
            disabled={dis}
            options={[
              { value: 'Standard', label: 'Standard (Compact ERP)' },
              { value: 'Comfortable', label: 'Comfortable' },
              { value: 'Large', label: 'Large Accessibility' },
            ]}
            onChange={(v) =>
              onPatchSection('appearance', {
                fontScale: v as PortalSettingsConfig['appearance']['fontScale'],
              })
            }
          />
          <SelectInputField
            label="Date Display Format"
            value={ap.dateFormat}
            disabled={dis}
            options={[
              { value: 'DD Mon YYYY', label: '11 Dec 2026' },
              { value: 'DD/MM/YYYY', label: '11/12/2026' },
              { value: 'YYYY-MM-DD', label: '2026-12-11' },
            ]}
            onChange={(v) =>
              onPatchSection('appearance', {
                dateFormat: v as PortalSettingsConfig['appearance']['dateFormat'],
              })
            }
          />
          <TextInputField
            label="Currency Symbol"
            value={ap.currencySymbol}
            disabled={dis}
            onChange={(v) => onPatchSection('appearance', { currencySymbol: v })}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <ToggleSwitch
            label="Compact Navigation Density"
            checked={ap.sidebarCompact}
            disabled={dis}
            onChange={(v) => onPatchSection('appearance', { sidebarCompact: v })}
          />
          <ToggleSwitch
            label="High-Contrast A4 Print Mode"
            description="Ensure razor-sharp marksheet & receipt borders when printing"
            checked={ap.highContrastPrintMode}
            disabled={dis}
            onChange={(v) => onPatchSection('appearance', { highContrastPrintMode: v })}
          />
        </div>
      </SettingsCard>
    );
  }

  // 17. CALENDAR & HOLIDAY SETTINGS
  if (moduleKey === 'calendarHoliday') {
    const cal = draft.calendarHoliday;
    const handleAddEvent = () => {
      if (!newEventTitle.trim() || !newEventDate) return;
      const item: CalendarEventItem = {
        id: `ev_${Date.now().toString(36)}`,
        title: newEventTitle.trim(),
        date: newEventDate,
        type: newEventType,
      };
      const sorted = [...cal.events, item].sort((a, b) => a.date.localeCompare(b.date));
      onPatchSection('calendarHoliday', { events: sorted });
      setNewEventTitle('');
    };

    return (
      <SettingsCard
        title="Holiday, Exam & PTM Academic Calendar"
        description="Configure annual gazetted holidays, weekend rules, and Parent-Teacher Meeting (PTM) dates."
        badge={`${cal.events.length} Dates`}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SelectInputField
            label="Weekly Off / Weekend Rule"
            value={cal.weekendRule}
            disabled={dis}
            options={[
              { value: 'Sunday Only', label: 'Sunday Only (6-Day School)' },
              {
                value: 'Sunday + 2nd & 4th Saturday',
                label: 'Sunday + 2nd & 4th Saturday',
              },
              { value: 'Saturday & Sunday', label: 'Saturday & Sunday (5-Day School)' },
            ]}
            onChange={(v) =>
              onPatchSection('calendarHoliday', {
                weekendRule: v as PortalSettingsConfig['calendarHoliday']['weekendRule'],
              })
            }
          />
          <ToggleSwitch
            label="Notify Staff & Parents on New Calendar Events"
            checked={cal.notifyOnNewEvent}
            disabled={dis}
            onChange={(v) => onPatchSection('calendarHoliday', { notifyOnNewEvent: v })}
          />
        </div>

        <div className="space-y-2">
          {cal.events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-xs font-mono-num font-bold shrink-0">
                  {ev.date}
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-[#0f1b33] truncate">
                    {ev.title}
                  </div>
                  <div className="text-[11px] font-bold text-amber-700">{ev.type}</div>
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    onPatchSection('calendarHoliday', {
                      events: cal.events.filter((x) => x.id !== ev.id),
                    })
                  }
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                  aria-label={`Remove ${ev.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {canEdit && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-5">
              <TextInputField
                label="Holiday / Event Title"
                value={newEventTitle}
                placeholder="e.g. Annual Sports Day / PTM"
                onChange={setNewEventTitle}
              />
            </div>
            <div className="sm:col-span-3">
              <TextInputField
                label="Date"
                type="date"
                value={newEventDate}
                onChange={setNewEventDate}
              />
            </div>
            <div className="sm:col-span-2">
              <SelectInputField
                label="Category"
                value={newEventType}
                options={[
                  { value: 'Gazetted Holiday', label: 'Holiday' },
                  { value: 'PTM', label: 'PTM' },
                  { value: 'School Event', label: 'Event' },
                  { value: 'Exam', label: 'Exam' },
                ]}
                onChange={(v) => setNewEventType(v as CalendarEventItem['type'])}
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={handleAddEvent}
                className="w-full inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#e5a91f]" />
                Add
              </button>
            </div>
          </div>
        )}
      </SettingsCard>
    );
  }

  // 18. BACKUP & RECOVERY SETTINGS
  if (moduleKey === 'backupRecovery') {
    const b = draft.backupRecovery;
    return (
      <div className="space-y-5">
        <SettingsCard
          title="Automated Cloud Backup Policy"
          description="Schedule regular cloud snapshots of student records, marksheets, fees, and portal settings."
          badge={b.lastBackupAt ? `Last Backup: ${b.lastBackupAt}` : 'Ready to Backup'}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Enable Automated Scheduled Backups"
              checked={b.autoBackupEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('backupRecovery', { autoBackupEnabled: v })}
            />
            <ToggleSwitch
              label="Include Uploaded Result PDF Archive"
              checked={b.includePdfArchive}
              disabled={dis}
              onChange={(v) => onPatchSection('backupRecovery', { includePdfArchive: v })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SelectInputField
              label="Backup Frequency"
              value={b.frequency}
              disabled={dis}
              options={[
                { value: 'Daily', label: 'Daily Automatic' },
                { value: 'Weekly', label: 'Weekly (Every Sunday)' },
                { value: 'Monthly', label: 'Monthly (1st of Month)' },
              ]}
              onChange={(v) =>
                onPatchSection('backupRecovery', {
                  frequency: v as PortalSettingsConfig['backupRecovery']['frequency'],
                })
              }
            />
            <TextInputField
              label="Scheduled Run Time"
              type="time"
              value={b.scheduledTime}
              disabled={dis}
              onChange={(v) => onPatchSection('backupRecovery', { scheduledTime: v })}
            />
            <TextInputField
              label="Retain Last N Snapshots"
              type="number"
              min={3}
              max={90}
              value={b.retentionCount}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('backupRecovery', { retentionCount: Number(v) || 15 })
              }
            />
          </div>
        </SettingsCard>

        {isSuperAdmin && (
          <>
            <SettingsCard
              title="Instant Manual School Backup Export"
              description="Download an immediate snapshot of all live Supabase records (Students, Teachers, Classes, Results, Fees & Settings)."
            >
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={downloadingBackup}
                  onClick={onDownloadJsonBackup}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs sm:text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4 text-[#e5a91f]" />
                  {downloadingBackup ? 'Preparing Snapshot...' : 'Download Full Backup (.json)'}
                </button>
                <button
                  type="button"
                  disabled={downloadingBackup}
                  onClick={onDownloadExcelBackup}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Full School Excel (.xlsx)
                </button>
              </div>
            </SettingsCard>
            <TursoMediaStorageCard />
          </>
        )}
      </div>
    );
  }

  // 19. SECURITY, PRIVACY & STAFF HR POLICY
  if (moduleKey === 'securityPrivacy') {
    const s = draft.securityPrivacy;
    return (
      <div className="space-y-5">
        <SettingsCard
          title="Authentication Security, 2FA & Data Privacy"
          description="Enforce Two-Factor Authentication, password strength policies, and login lockout protection."
          badge="Principal Only"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ToggleSwitch
              label="Enforce 2FA for Administrators"
              description="Require second-step verification for Admin logins"
              checked={s.enforce2FAForAdmins}
              disabled={dis}
              onChange={(v) => onPatchSection('securityPrivacy', { enforce2FAForAdmins: v })}
            />
            <ToggleSwitch
              label="Require Strong Passwords"
              description="Uppercase, lowercase, numbers & symbols"
              checked={s.requireStrongPassword}
              disabled={dis}
              onChange={(v) => onPatchSection('securityPrivacy', { requireStrongPassword: v })}
            />
            <ToggleSwitch
              label="Mask Parent Phone for Non-Admins"
              description="Hide full guardian phone numbers from restricted views"
              checked={s.maskParentPhoneForTeachers}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { maskParentPhoneForTeachers: v })
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TextInputField
              label="Session Idle Timeout (Mins)"
              type="number"
              min={5}
              max={1440}
              value={s.sessionTimeoutMinutes}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { sessionTimeoutMinutes: Number(v) || 60 })
              }
            />
            <TextInputField
              label="Min Password Length"
              type="number"
              min={6}
              max={32}
              value={s.minPasswordLength}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { minPasswordLength: Number(v) || 8 })
              }
            />
            <TextInputField
              label="Max Failed Login Attempts"
              type="number"
              min={3}
              max={15}
              value={s.maxFailedLoginAttempts}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { maxFailedLoginAttempts: Number(v) || 5 })
              }
            />
            <TextInputField
              label="Account Lockout Duration (Mins)"
              type="number"
              min={5}
              max={120}
              value={s.lockoutMinutes}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { lockoutMinutes: Number(v) || 15 })
              }
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Staff Payroll & Annual Leave Policy"
          description="Configure teacher & staff Casual, Medical, and Earned leave quotas along with HRA, PF, and late deduction rules."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <TextInputField
              label="Casual Leave Quota (Days/Year)"
              type="number"
              min={0}
              max={60}
              value={s.casualLeaveQuota}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { casualLeaveQuota: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Medical Leave Quota (Days/Year)"
              type="number"
              min={0}
              max={60}
              value={s.medicalLeaveQuota}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { medicalLeaveQuota: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Earned Leave Quota (Days/Year)"
              type="number"
              min={0}
              max={60}
              value={s.earnedLeaveQuota}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { earnedLeaveQuota: Number(v) || 0 })
              }
            />
            <TextInputField
              label="HRA Component (% of Basic)"
              type="number"
              min={0}
              max={50}
              value={s.hraPercent}
              disabled={dis}
              onChange={(v) => onPatchSection('securityPrivacy', { hraPercent: Number(v) || 0 })}
            />
            <TextInputField
              label="Provident Fund / PF Deduction (%)"
              type="number"
              min={0}
              max={25}
              value={s.pfPercent}
              disabled={dis}
              onChange={(v) => onPatchSection('securityPrivacy', { pfPercent: Number(v) || 0 })}
            />
            <TextInputField
              label="1 Half-Day Deduction After N Lates"
              type="number"
              min={1}
              max={15}
              value={s.lateDeductionAfterCount}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('securityPrivacy', { lateDeductionAfterCount: Number(v) || 3 })
              }
            />
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 20. SYSTEM & ACTIVITY SETTINGS
  if (moduleKey === 'systemActivity') {
    const sys = draft.systemActivity;
    return (
      <div className="space-y-5">
        <SettingsCard
          title="System Maintenance, Audit Logs & Portal Defaults"
          description="Control maintenance notices, activity audit trail retention, and portal locale settings."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Portal Maintenance Mode"
              description="Display maintenance notice to non-admin staff"
              checked={sys.maintenanceMode}
              disabled={dis}
              onChange={(v) => onPatchSection('systemActivity', { maintenanceMode: v })}
            />
            <ToggleSwitch
              label="Auto-Sync Roll Numbers on Result Save"
              description="Keep class merit roll numbers synced automatically"
              checked={sys.autoSyncRollOnResultSave}
              disabled={dis}
              onChange={(v) => onPatchSection('systemActivity', { autoSyncRollOnResultSave: v })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TextInputField
              label="Audit Log Retention (Days)"
              type="number"
              min={7}
              max={1095}
              value={sys.auditLogRetentionDays}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('systemActivity', { auditLogRetentionDays: Number(v) || 180 })
              }
            />
            <SelectInputField
              label="Audit Log Verbosity"
              value={sys.logLevel}
              disabled={dis}
              options={[
                { value: 'All Actions', label: 'All Portal Actions' },
                { value: 'Admin & Security Only', label: 'Admin & Security Events Only' },
              ]}
              onChange={(v) =>
                onPatchSection('systemActivity', {
                  logLevel: v as PortalSettingsConfig['systemActivity']['logLevel'],
                })
              }
            />
            <TextInputField
              label="System Timezone"
              value={sys.timezone}
              disabled={dis}
              onChange={(v) => onPatchSection('systemActivity', { timezone: v })}
            />
            <SelectInputField
              label="Portal Language Labels"
              value={sys.portalLanguage}
              disabled={dis}
              options={[
                { value: 'English', label: 'English (Formal)' },
                { value: 'English + Hinglish Labels', label: 'English + Hinglish Helper Labels' },
              ]}
              onChange={(v) =>
                onPatchSection('systemActivity', {
                  portalLanguage: v as PortalSettingsConfig['systemActivity']['portalLanguage'],
                })
              }
            />
          </div>

          <TextareaInputField
            label="Maintenance Notice Message"
            rows={2}
            value={sys.maintenanceMessage}
            disabled={dis}
            onChange={(v) => onPatchSection('systemActivity', { maintenanceMessage: v })}
          />
        </SettingsCard>

        <SettingsCard
          title="Live Institutional Database Overview"
          description="Real-time counts from your connected school portal records."
        >
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Students', value: stats.studentsCount },
              { label: 'Teachers', value: stats.teachersCount },
              { label: 'Classes', value: stats.classesCount },
              { label: 'Results', value: stats.resultsCount },
              { label: 'Audit Logs', value: stats.logsCount },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl bg-[#eef1f6] p-3.5 text-center border border-slate-200/70"
              >
                <div className="font-display text-xl font-black text-[#0b245b] tabular-nums">
                  {item.value}
                </div>
                <div className="text-[11px] font-bold text-slate-600 mt-0.5">{item.label}</div>
              </div>
            ))}
          </div>
          {onNavigate && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('activity-logs')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#e5a91f]" />
                Open Full Activity Audit Trail
              </button>
            </div>
          )}
        </SettingsCard>
      </div>
    );
  }

  return null;
};
