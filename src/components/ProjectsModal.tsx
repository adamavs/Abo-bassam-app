import {
  Copy,
  Download,
  FlaskConical,
  FolderKanban,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { calculateProjectSummary } from '../engine/calculations';
import type { AppConfig, Project } from '../types';
import { formatUsd } from '../utils/format';

interface ProjectsModalProps {
  open: boolean;
  projects: Project[];
  activeProjectId: string | null;
  config: AppConfig;
  initialShowCreate?: boolean;
  onClose: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (input: {
    name: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    aluminumType: string;
    aluminumColorId: string;
    weightSystemId: string;
    abajourType: string;
  }) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onExportProject: (project: Project) => void;
  onExportFullBackup: () => void;
  onImportJsonText: (text: string) => void;
  onLoadSampleProject: () => void;
}

export function ProjectsModal({
  open,
  projects,
  activeProjectId,
  config,
  initialShowCreate = false,
  onClose,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
  onExportProject,
  onExportFullBackup,
  onImportJsonText,
  onLoadSampleProject,
}: ProjectsModalProps) {
  const [showCreateForm, setShowCreateForm] = useState(initialShowCreate);
  const [name, setName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [aluminumType, setAluminumType] = useState(config.aluminumTypes[0] ?? 'مدار');
  const [aluminumColorId, setAluminumColorId] = useState(
    config.aluminumColors[0]?.id ?? 'silver'
  );
  const [weightSystemId, setWeightSystemId] = useState(
    config.weightSystems[0]?.id ?? 'madar_barakat'
  );
  const [abajourType, setAbajourType] = useState(config.abajourTypes[0] ?? 'مدار');
  const [formError, setFormError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('يرجى إدخال اسم المشروع.');
      return;
    }
    setFormError('');
    onCreateProject({
      name: name.trim(),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      aluminumType,
      aluminumColorId,
      weightSystemId,
      abajourType,
    });
    setName('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setShowCreateForm(false);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJsonText(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="projects-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <FolderKanban className="w-5 h-5 text-amber-400" />
            <h2 id="projects-modal-title" className="text-base font-bold">
              إدارة المشاريع والنسخ الاحتياطي
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المشاريع"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{showCreateForm ? 'عرض قائمة المشاريع' : 'إنشاء مشروع جديد'}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportFullBackup}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير نسخة كاملة (JSON)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>استيراد (JSON)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          {/* Create New Project Form */}
          {showCreateForm && (
            <form
              onSubmit={handleSubmitCreate}
              className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-slate-900">بيانات المشروع الجديد</h3>

              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="new-proj-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    اسم المشروع *
                  </label>
                  <input
                    id="new-proj-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: شقة الأستاذ أحمد - الطابق الثالث"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    autoFocus
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-proj-customer"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    اسم الزبون
                  </label>
                  <input
                    id="new-proj-customer"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="الاسم الكامل للزبون"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-proj-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    رقم الهاتف / الواتساب
                  </label>
                  <input
                    id="new-proj-phone"
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-proj-address"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    العنوان
                  </label>
                  <input
                    id="new-proj-address"
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="المدينة - الحي"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-proj-alu-type"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    نوع الألمنيوم
                  </label>
                  <select
                    id="new-proj-alu-type"
                    value={aluminumType}
                    onChange={(e) => setAluminumType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {config.aluminumTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-proj-alu-color"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    لون الألمنيوم (وسعر الكيلو)
                  </label>
                  <select
                    id="new-proj-alu-color"
                    value={aluminumColorId}
                    onChange={(e) => setAluminumColorId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {config.aluminumColors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (${c.pricePerKg}/كغ)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-proj-weight-sys"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    نظام الأوزان (كغ/سم)
                  </label>
                  <select
                    id="new-proj-weight-sys"
                    value={weightSystemId}
                    onChange={(e) => setWeightSystemId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {config.weightSystems.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-proj-abajour"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    نوع الأبجور الافتراضي
                  </label>
                  <select
                    id="new-proj-abajour"
                    value={abajourType}
                    onChange={(e) => setAbajourType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {config.abajourTypes.map((ab) => (
                      <option key={ab} value={ab}>
                        {ab}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  حفظ وفتح المشروع
                </button>
              </div>
            </form>
          )}

          {/* Projects List */}
          <div>
            <h3 className="text-xs font-bold text-slate-500 mb-3">
              المشاريع المحفوظة ({projects.length})
            </h3>

            {projects.length === 0 ? (
              <div className="text-center py-8 px-4 rounded-xl border border-dashed border-slate-300 text-sm text-slate-500">
                لا توجد مشاريع محفوظة بعد. اضغط على «إنشاء مشروع جديد» للبدء.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {projects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  const summary = calculateProjectSummary(proj, config);
                  const colorName =
                    config.aluminumColors.find((c) => c.id === proj.aluminumColorId)
                      ?.name ?? '';

                  return (
                    <div
                      key={proj.id}
                      className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        isActive ? 'bg-amber-50/60' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(proj.id);
                          onClose();
                        }}
                        className="text-right flex-1 min-w-0"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {proj.name}
                          </span>
                          {isActive && (
                            <span className="text-xs font-bold text-amber-700">
                              (المشروع النشط)
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          {proj.customerName && <span>{proj.customerName}</span>}
                          {proj.customerName && <span aria-hidden="true">·</span>}
                          <span>
                            {proj.aluminumType} {colorName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{proj.pieces.length} قطعة</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num font-semibold text-slate-700">
                            الفاتورة: {formatUsd(summary.netInvoiceTotal)}
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onExportProject(proj)}
                          title="تصدير هذا المشروع JSON"
                          aria-label={`تصدير مشروع ${proj.name}`}
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(proj.id)}
                          title="نسخ المشروع"
                          aria-label={`تكرار مشروع ${proj.name}`}
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          title="حذف المشروع"
                          aria-label={`حذف مشروع ${proj.name}`}
                          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer with subtle secondary Sample Loader button */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onLoadSampleProject();
              onClose();
            }}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>تحميل مثال تجريبي</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
