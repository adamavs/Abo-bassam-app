import { Copy, Plus, Printer, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_LABELS } from '../config/defaults';
import type { ProjectSummary } from '../engine/calculations';
import { buildInvoiceWhatsAppText } from '../engine/whatsapp';
import type { AppConfig, PaymentRecord, Project } from '../types';
import {
  formatCurrencyDual,
  formatNum,
  generateId,
  todayIso,
} from '../utils/format';

interface InvoicePaymentsTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
  onUpdateProject: (patch: Partial<Project>) => void;
  onNotify: (msg: string) => void;
}

const PAYMENT_METHODS: PaymentRecord['method'][] = ['نقدي', 'حوالة', 'شيك', 'أخرى'];

export function InvoicePaymentsTab({
  project,
  summary,
  config,
  onUpdateProject,
  onNotify,
}: InvoicePaymentsTabProps) {
  const [payDate, setPayDate] = useState(todayIso());
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<PaymentRecord['method']>('نقدي');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState('');

  const colorName =
    config.aluminumColors.find((c) => c.id === project.aluminumColorId)?.name ??
    '';

  const handleAddPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(payAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setPayError('يرجى إدخال مبلغ دفعة صحيح أكبر من الصفر.');
      return;
    }
    setPayError('');
    const nextPayment: PaymentRecord = {
      id: generateId('pay'),
      date: payDate || todayIso(),
      amount: num,
      method: payMethod,
      notes: payNotes.trim() || 'دفعة حساب',
    };
    onUpdateProject({ payments: [...project.payments, nextPayment] });
    setPayAmount('');
    setPayNotes('');
    onNotify('تم تسجيل الدفعة وتحديث الرصيد المتبقي.');
  };

  const updatePayment = (id: string, patch: Partial<PaymentRecord>) => {
    onUpdateProject({
      payments: project.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const deletePayment = (id: string) => {
    onUpdateProject({
      payments: project.payments.filter((p) => p.id !== id),
    });
    onNotify('تم حذف الدفعة.');
  };

  const handleCopyWhatsApp = async () => {
    const text = buildInvoiceWhatsAppText(project, summary, config);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('تم نسخ ملخص الفاتورة وكشف الحساب جاهزاً للواتساب.');
    } catch {
      onNotify('تعذر النسخ التلقائي للحافظة.');
    }
  };

  const netDual = formatCurrencyDual(summary.netInvoiceTotal, config.workshop);
  const paidDual = formatCurrencyDual(summary.totalPaid, config.workshop);
  const remDual = formatCurrencyDual(summary.remainingBalance, config.workshop);

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            فاتورة الزبون وسجل الدفعات
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            فاتورة رسمية جاهزة للطباعة بشعار وبيانات الورشة مع كشف حساب دقيق للدفعات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <Copy className="w-4 h-4" />
            <span>نسخ ملخص للواتساب</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الفاتورة</span>
          </button>
        </div>
      </div>

      {/* Printable Invoice Card */}
      <article className="print-container bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Workshop Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
          <div className="flex items-center gap-4">
            {config.workshop.logoDataUrl && (
              <img
                src={config.workshop.logoDataUrl}
                alt={config.workshop.name}
                className="w-16 h-16 rounded-xl object-cover border border-slate-200"
              />
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {config.workshop.name}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
                {config.workshop.phone && (
                  <span className="font-mono-num">هاتف: {config.workshop.phone}</span>
                )}
                {config.workshop.address && <span>{config.workshop.address}</span>}
              </div>
            </div>
          </div>

          <div className="text-left space-y-1 text-xs text-slate-600">
            <div className="text-base font-extrabold text-slate-900">فاتورة / كشف حساب</div>
            <div className="font-mono-num">التاريخ: {todayIso()}</div>
            <div>
              الألمنيوم: <span className="font-bold text-slate-900">{project.aluminumType} - {colorName}</span>
            </div>
          </div>
        </header>

        {/* Customer Info */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100 text-xs sm:text-sm">
          <div>
            <span className="text-slate-500">المشروع: </span>
            <span className="font-bold text-slate-900">{project.name}</span>
          </div>
          <div>
            <span className="text-slate-500">الزبون: </span>
            <span className="font-bold text-slate-900">
              {project.customerName || '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-500">الهاتف / العنوان: </span>
            <span className="font-semibold text-slate-800">
              {[project.customerPhone, project.customerAddress].filter(Boolean).join(' · ') || '—'}
            </span>
          </div>
        </div>

        {/* Itemized Invoice Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-900 text-white text-xs font-bold">
              <tr>
                <th className="py-3 px-3 w-10 text-center">#</th>
                <th className="py-3 px-3">البيان والوصف</th>
                <th className="py-3 px-3">المقاس / التفاصيل</th>
                <th className="py-3 px-3 text-center">الكمية / المساحة</th>
                <th className="py-3 px-3 text-left">سعر الوحدة ($)</th>
                <th className="py-3 px-4 text-left">الإجمالي ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.pieceCalcs.map((pc, i) => (
                <tr key={pc.piece.id}>
                  <td className="py-2.5 px-3 text-center font-mono-num text-xs text-slate-400">
                    {i + 1}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {pc.piece.label || CATEGORY_LABELS[pc.piece.category]}{' '}
                    <span className="font-normal text-xs text-slate-500">
                      ({CATEGORY_LABELS[pc.piece.category]})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono-num text-xs text-slate-600">
                    {pc.piece.width}×{pc.piece.height} سم × {pc.piece.qty}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono-num text-slate-700">
                    {formatNum(pc.totalClientArea)} م²
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono-num text-slate-700">
                    {formatCurrencyDual(pc.piece.pricePerM2, config.workshop).usd}
                  </td>
                  <td className="py-2.5 px-4 text-left font-mono-num font-bold text-slate-900">
                    {formatCurrencyDual(pc.totalPrice, config.workshop).usd}
                  </td>
                </tr>
              ))}

              {summary.kitchenCalcs.map((kc, i) => (
                <tr key={kc.item.id}>
                  <td className="py-2.5 px-3 text-center font-mono-num text-xs text-slate-400">
                    {summary.pieceCalcs.length + i + 1}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {kc.item.name}{' '}
                    <span className="font-normal text-xs text-slate-500">(مطبخ)</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono-num text-xs text-slate-600">
                    {kc.item.category === 'unit'
                      ? 'بند بالعدد'
                      : `عرض ${kc.item.widthCm} سم`}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono-num text-slate-700">
                    {kc.item.category === 'unit'
                      ? `${kc.effectiveMeasure} قطعة`
                      : `${formatNum(kc.effectiveMeasure)} م`}
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono-num text-slate-700">
                    {formatCurrencyDual(kc.item.unitPrice, config.workshop).usd}
                  </td>
                  <td className="py-2.5 px-4 text-left font-mono-num font-bold text-slate-900">
                    {formatCurrencyDual(kc.totalPrice, config.workshop).usd}
                  </td>
                </tr>
              ))}

              {summary.accordionCalcs.map((ac, i) => (
                <tr key={ac.item.id}>
                  <td className="py-2.5 px-3 text-center font-mono-num text-xs text-slate-400">
                    {summary.pieceCalcs.length + summary.kitchenCalcs.length + i + 1}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {ac.item.label}{' '}
                    <span className="font-normal text-xs text-slate-500">
                      (أكورديون {ac.item.openings === 1 ? 'فتحة' : 'فتحتان'})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono-num text-xs text-slate-600">
                    {ac.item.width}×{ac.item.height} سم ({ac.slats} شفرة · عرض {ac.calcW})
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono-num text-slate-700">
                    ×{ac.item.qty}
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono-num text-slate-700">
                    {formatCurrencyDual(ac.unitPrice, config.workshop).usd}
                  </td>
                  <td className="py-2.5 px-4 text-left font-mono-num font-bold text-slate-900">
                    {formatCurrencyDual(ac.totalPrice, config.workshop).usd}
                  </td>
                </tr>
              ))}

              {summary.pieceCalcs.length === 0 &&
                summary.kitchenCalcs.length === 0 &&
                summary.accordionCalcs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      لا توجد بنود في الفاتورة حتى الآن.
                    </td>
                  </tr>
                )}
            </tbody>
          </table>
        </div>

        {/* Totals & Balance Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Workshop Notes */}
          <div className="text-xs text-slate-600 leading-relaxed space-y-2">
            {project.notes && (
              <div>
                <div className="font-bold text-slate-800">ملاحظات المشروع:</div>
                <p>{project.notes}</p>
              </div>
            )}
            {config.workshop.invoiceNotes && (
              <div className="pt-2 border-t border-slate-100">
                <div className="font-bold text-slate-800">شروط وملاحظات الورشة:</div>
                <p>{config.workshop.invoiceNotes}</p>
              </div>
            )}
          </div>

          {/* Financial Totals Box */}
          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">الإجمالي الكلي قبل الخصم</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrencyDual(summary.grandSubtotal, config.workshop).usd}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="invoice-discount" className="text-slate-600">
                الخصم ($)
              </label>
              <input
                id="invoice-discount"
                type="number"
                min="0"
                step="1"
                value={project.discount}
                onChange={(e) =>
                  onUpdateProject({ discount: Math.max(0, Number(e.target.value)) })
                }
                className="no-print w-28 px-2.5 py-1 text-left text-sm bg-white border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <span className="hidden print-only font-mono-num font-bold text-red-700">
                -{formatCurrencyDual(summary.discount, config.workshop).usd}
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-base font-extrabold text-slate-900">
              <span>صافي الفاتورة</span>
              <div className="text-left">
                <div className="font-mono-num">{netDual.usd}</div>
                {netDual.syp && (
                  <div className="text-xs font-normal text-slate-500 font-mono-num">
                    {netDual.syp}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between text-emerald-700 font-bold">
              <span>مجموع الدفعات المستلمة</span>
              <span className="font-mono-num">- {paidDual.usd}</span>
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t-2 border-slate-900 text-base font-extrabold">
              <span className="text-slate-900">المتبقي على الزبون</span>
              <div className="text-left">
                <div
                  className={`font-mono-num text-lg ${
                    summary.remainingBalance > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {remDual.usd}
                </div>
                {remDual.syp && (
                  <div className="text-xs font-normal text-slate-500 font-mono-num">
                    {remDual.syp}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* Payment Ledger Section */}
      <section className="no-print bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">سجل الدفعات</h3>
            <p className="text-xs text-slate-500">
              المتبقي على الزبون = الإجمالي الكلي - الخصم - مجموع الدفعات
            </p>
          </div>
          <div className="text-xs font-bold text-slate-700 font-mono-num">
            عدد الدفعات: {project.payments.length} · الإجمالي المدفوع: {paidDual.usd}
          </div>
        </div>

        {/* Add Payment Form */}
        <form
          onSubmit={handleAddPayment}
          className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
        >
          {payError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {payError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-3">
              <label htmlFor="pay-date" className="block text-xs font-semibold text-slate-700 mb-1">
                التاريخ
              </label>
              <input
                id="pay-date"
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="pay-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                المبلغ ($) *
              </label>
              <input
                id="pay-amount"
                type="number"
                step="0.5"
                min="0.1"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="pay-method" className="block text-xs font-semibold text-slate-700 mb-1">
                طريقة الدفع
              </label>
              <select
                id="pay-method"
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(e.target.value as PaymentRecord['method'])
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="pay-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                بيان / ملاحظة
              </label>
              <input
                id="pay-notes"
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="مثال: دفعة أولى"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>تسجيل دفعة</span>
              </button>
            </div>
          </div>
        </form>

        {/* Payments Table */}
        {project.payments.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-400">
            لم يتم تسجيل أي دفعات لهذا المشروع بعد.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 w-36">التاريخ</th>
                  <th className="py-2.5 px-3 w-32">المبلغ ($)</th>
                  <th className="py-2.5 px-3 w-28">الطريقة</th>
                  <th className="py-2.5 px-3">البيان / الملاحظة</th>
                  <th className="py-2.5 px-3 w-14 text-center">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {project.payments.map((pay) => (
                  <tr key={pay.id}>
                    <td className="py-2 px-3">
                      <input
                        type="date"
                        value={pay.date}
                        aria-label="تاريخ الدفعة"
                        onChange={(e) => updatePayment(pay.id, { date: e.target.value })}
                        className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md font-mono-num"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={pay.amount}
                        aria-label="مبلغ الدفعة"
                        onChange={(e) =>
                          updatePayment(pay.id, { amount: Number(e.target.value) })
                        }
                        className="w-full px-2 py-1 text-sm font-bold text-emerald-700 border border-slate-200 rounded-md font-mono-num"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={pay.method}
                        aria-label="طريقة الدفع"
                        onChange={(e) =>
                          updatePayment(pay.id, {
                            method: e.target.value as PaymentRecord['method'],
                          })
                        }
                        className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={pay.notes}
                        aria-label="ملاحظة الدفعة"
                        onChange={(e) => updatePayment(pay.id, { notes: e.target.value })}
                        className="w-full px-2 py-1 text-sm border border-slate-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => deletePayment(pay.id)}
                        aria-label="حذف الدفعة"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
