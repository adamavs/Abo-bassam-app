import { CATEGORY_LABELS, PROFILE_LABELS } from '../config/defaults';
import type { AppConfig, Project } from '../types';
import { formatNum, formatSyp, formatUsd } from '../utils/format';
import type { ProjectSummary } from './calculations';

export function buildInvoiceWhatsAppText(
  project: Project,
  summary: ProjectSummary,
  config: AppConfig
): string {
  const w = config.workshop;
  const colorName =
    config.aluminumColors.find((c) => c.id === project.aluminumColorId)?.name ?? '';
  const lines: string[] = [];

  lines.push(`*${w.name}*`);
  if (w.phone) lines.push(`هاتف: ${w.phone}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*فاتورة وكشف حساب مشروع:* ${project.name}`);
  if (project.customerName) lines.push(`*الزبون:* ${project.customerName}`);
  lines.push(`*الألمنيوم:* ${project.aluminumType} - ${colorName}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);

  if (summary.pieceCalcs.length > 0) {
    lines.push(`*بنود الألمنيوم والأبجور:*`);
    summary.pieceCalcs.forEach((pc, idx) => {
      const cat = CATEGORY_LABELS[pc.piece.category];
      lines.push(
        `${idx + 1}. ${pc.piece.label || cat} (${cat}) | ${pc.piece.width}×${pc.piece.height} سم × ${pc.piece.qty} | المساحة: ${formatNum(pc.totalClientArea)} م² | السعر: ${formatUsd(pc.totalPrice)}`
      );
    });
  }

  if (summary.kitchenCalcs.length > 0) {
    lines.push(``);
    lines.push(`*بنود المطبخ:*`);
    summary.kitchenCalcs.forEach((kc, idx) => {
      const unitInfo =
        kc.item.category === 'unit'
          ? `العدد: ${kc.item.qty}`
          : `العرض: ${kc.item.widthCm} سم (${formatNum(kc.effectiveMeasure)} م)`;
      lines.push(
        `${idx + 1}. ${kc.item.name} | ${unitInfo} | السعر: ${formatUsd(kc.totalPrice)}`
      );
    });
  }

  if (summary.accordionCalcs.length > 0) {
    lines.push(``);
    lines.push(`*بنود الأكورديون:*`);
    summary.accordionCalcs.forEach((ac, idx) => {
      lines.push(
        `${idx + 1}. ${ac.item.label} | ${ac.item.width}×${ac.item.height} سم (${ac.item.openings === 1 ? 'فتحة' : 'فتحتان'} - ${ac.slats} شفرة) × ${ac.item.qty} | السعر: ${formatUsd(ac.totalPrice)}`
      );
    });
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*الإجمالي قبل الخصم:* ${formatUsd(summary.grandSubtotal)}`);
  if (summary.discount > 0) {
    lines.push(`*الخصم:* -${formatUsd(summary.discount)}`);
  }
  lines.push(`*صافي الفاتورة:* ${formatUsd(summary.netInvoiceTotal)}`);
  if (w.showSyp) {
    lines.push(`(بالمقابل: ${formatSyp(summary.netInvoiceTotal, w.sypExchangeRate)})`);
  }
  lines.push(`*مجموع الدفعات:* ${formatUsd(summary.totalPaid)}`);
  lines.push(`*المتبقي على الزبون:* ${formatUsd(summary.remainingBalance)}`);
  if (w.showSyp && summary.remainingBalance > 0) {
    lines.push(`(بالمقابل: ${formatSyp(summary.remainingBalance, w.sypExchangeRate)})`);
  }
  if (w.invoiceNotes) {
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(w.invoiceNotes);
  }

  return lines.join('\n');
}

export function buildWorkshopWhatsAppText(
  project: Project,
  summary: ProjectSummary,
  config: AppConfig
): string {
  const colorName =
    config.aluminumColors.find((c) => c.id === project.aluminumColorId)?.name ?? '';
  const lines: string[] = [];

  lines.push(`*أمر تفصيل الورشة ومعمل الأبجور*`);
  lines.push(`*المشروع:* ${project.name} | *الألمنيوم:* ${project.aluminumType} (${colorName})`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);

  const aluPieces = summary.pieceCalcs.filter((p) => p.piece.category !== 'abajour');
  if (aluPieces.length > 0) {
    lines.push(`*تفصيل وخصم القطع:*`);
    aluPieces.forEach((pc, idx) => {
      const cat = CATEGORY_LABELS[pc.piece.category];
      const hasHajib = pc.hajibW > 0 || pc.hajibH > 0;
      const dimHeader = hasHajib
        ? `${pc.baseWidth}×${pc.baseHeight} + حاجب ${pc.hajibW}×${pc.hajibH} = فعلي ${pc.effectiveWidth}×${pc.effectiveHeight} سم`
        : `${pc.piece.width}×${pc.piece.height} سم`;
      lines.push(
        `\n${idx + 1}) ${pc.piece.label || cat} [${cat}] (${dimHeader} × ${pc.piece.qty}):`
      );
      pc.profileCuts.forEach((c) => {
        const extra = c.hajibAdded && c.cutDetail ? ` [${c.cutDetail}]` : '';
        lines.push(
          `   • ${PROFILE_LABELS[c.profile]} (${c.note}): ${formatNum(c.length)} سم × ${c.countPerPiece * pc.piece.qty}${extra}`
        );
      });
      if (pc.glassAreaPerUnit > 0 && pc.glassWidth && pc.glassHeight) {
        lines.push(
          `   • بلور: ${formatNum(pc.glassWidth)}×${formatNum(pc.glassHeight)} سم (المساحة الكلية: ${formatNum(pc.totalGlassArea)} م²)`
        );
      }
      if (pc.screenAreaPerUnit > 0 && pc.screenWidth && pc.screenHeight) {
        lines.push(
          `   • منخل: ${formatNum(pc.screenWidth)}×${formatNum(pc.screenHeight)} سم (${formatNum(pc.totalScreenArea)} م²)`
        );
      }
      if (pc.fiberAreaPerUnit > 0 && pc.fiberWidth && pc.fiberHeight) {
        lines.push(
          `   • فايبر: ${formatNum(pc.fiberWidth)}×${formatNum(pc.fiberHeight)} سم (${formatNum(pc.totalFiberArea)} م²)`
        );
      }
    });
  }

  const abajours = summary.pieceCalcs.filter((p) => p.piece.category === 'abajour');
  if (abajours.length > 0) {
    lines.push(`\n━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`*أمر معمل الأبجور:*`);
    abajours.forEach((ab, idx) => {
      lines.push(
        `${idx + 1}. ${ab.piece.label || 'أبجور'} (${ab.piece.abajourType}) × ${ab.piece.qty} | عرض القص: ${formatNum(ab.abajourCutWidth ?? 0)} سم | الشفرات: ${ab.abajourSlatCount} (قياس ${ab.piece.slatSize} سم) | مساحة المعمل: ${formatNum(ab.abajourTotalFactoryArea ?? 0)} م²`
      );
    });
  }

  return lines.join('\n');
}
