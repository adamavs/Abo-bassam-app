import { createDefaultConfig } from '../config/defaults';
import type { AppConfig, AppData, Project } from '../types';

export const STORAGE_KEY = 'alu_workshop_pro_v1';

export function createInitialAppData(): AppData {
  return {
    version: 1,
    config: createDefaultConfig(),
    projects: [],
    activeProjectId: null,
  };
}

export function mergeConfig(raw?: Partial<AppConfig>): AppConfig {
  const def = createDefaultConfig();
  if (!raw) return def;
  return {
    accessories: Array.isArray(raw.accessories) && raw.accessories.length > 0 ? raw.accessories : def.accessories,
    formulas: { ...def.formulas, ...(raw.formulas ?? {}) },
    aluminumTypes: Array.isArray(raw.aluminumTypes) && raw.aluminumTypes.length > 0 ? raw.aluminumTypes : def.aluminumTypes,
    aluminumColors: Array.isArray(raw.aluminumColors) && raw.aluminumColors.length > 0 ? raw.aluminumColors : def.aluminumColors,
    abajourTypes: Array.isArray(raw.abajourTypes) && raw.abajourTypes.length > 0 ? raw.abajourTypes : def.abajourTypes,
    barWeights6m: { ...def.barWeights6m, ...(raw.barWeights6m ?? {}) },
    weightSystems: Array.isArray(raw.weightSystems) && raw.weightSystems.length > 0 ? raw.weightSystems : def.weightSystems,
    cutting: { ...def.cutting, ...(raw.cutting ?? {}) },
    workshop: { ...def.workshop, ...(raw.workshop ?? {}) },
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialAppData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const projects = Array.isArray(parsed.projects) ? parsed.projects : [];
    const activeProjectId =
      parsed.activeProjectId && projects.some((p) => p.id === parsed.activeProjectId)
        ? parsed.activeProjectId
        : projects[0]?.id ?? null;

    return {
      version: 1,
      config: mergeConfig(parsed.config),
      projects,
      activeProjectId,
    };
  } catch {
    return createInitialAppData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface BackupValidationResult {
  kind: 'full' | 'project';
  data?: AppData;
  project?: Project;
  error?: string;
}

export function parseBackupJson(text: string): BackupValidationResult {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      return { kind: 'full', error: 'صيغة الملف غير صالحة.' };
    }

    // Full system backup
    if (Array.isArray(parsed.projects) && parsed.config) {
      const projects = parsed.projects as Project[];
      const activeProjectId =
        parsed.activeProjectId && projects.some((p) => p.id === parsed.activeProjectId)
          ? parsed.activeProjectId
          : projects[0]?.id ?? null;
      return {
        kind: 'full',
        data: {
          version: 1,
          config: mergeConfig(parsed.config),
          projects,
          activeProjectId,
        },
      };
    }

    // Single project backup
    if (
      typeof parsed.name === 'string' &&
      Array.isArray(parsed.pieces) &&
      Array.isArray(parsed.kitchenItems)
    ) {
      const proj: Project = {
        ...parsed,
        id: `proj_imp_${Date.now()}`,
        updatedAt: new Date().toISOString(),
        accordionItems: Array.isArray(parsed.accordionItems) ? parsed.accordionItems : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        materialOverrides: parsed.materialOverrides ?? {},
      };
      return { kind: 'project', project: proj };
    }

    return {
      kind: 'full',
      error: 'الملف لا يحتوي على نسخة احتياطية صالحة للنظام أو لمشروع.',
    };
  } catch {
    return { kind: 'full', error: 'تعذر قراءة ملف JSON. تأكد من سلامة الملف.' };
  }
}
