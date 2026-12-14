export interface Field {
  id: string;
  name: string;
  numeric?: boolean;
  singleSelect?: boolean;
  options?: string[];
}

export interface TableMeta {
  id: string;
  name: string;
}

export interface IssueStageRule {
  name: string;
  match: string[];
}

export interface TimeFilter {
  enabled: boolean;
  fieldId: string;
  /** 起始月份 YYYY-MM，空表示不限。 */
  from: string;
  /** 结束月份 YYYY-MM，空表示不限。 */
  to: string;
}

/** 与 issue.ts 共用的最小配置；本插件只做问题关闭率，所以 tableId 就是问题表。 */
export interface IssueConfig {
  tableId: string;
  companyFieldId: string;
  stageFieldId: string;
  closedFieldId: string;
  closedValues: string[];
  stages: IssueStageRule[];
  /** 保留字段：问题表没有公司字段时按货号关联（本插件暂不启用）。 */
  keyFieldId: string;
  productKeyFieldId: string;
}

export interface Config extends IssueConfig {
  title: string;
  filter: TimeFilter;
  sortBy: 'total' | 'name' | 'rate';
  decimals: 0 | 1 | 2;
  showNotDone: boolean;
  showTotalRow: boolean;
  lowRateEnabled: boolean;
  lowRateThreshold: number;
}

export const DEFAULT_CLOSED_VALUES = ['已闭环', '已关闭'];

export const DEFAULT_ISSUE_STAGES: IssueStageRule[] = [
  { name: '产品定义', match: ['产品定义'] },
  { name: '收集评审', match: ['收集评审', '设计评审'] },
  { name: '首样评审', match: ['首样评审', '首板体验', '手板'] },
  { name: '终样评审', match: ['终样评审'] },
];

function cloneStages(stages: IssueStageRule[]): IssueStageRule[] {
  return stages.map(stage => ({ name: stage.name, match: [...stage.match] }));
}

export function defaultConfig(): Config {
  return {
    title: '体验问题关闭率透视',
    filter: { enabled: false, fieldId: '', from: '', to: '' },
    tableId: '',
    companyFieldId: '',
    stageFieldId: '',
    closedFieldId: '',
    closedValues: [...DEFAULT_CLOSED_VALUES],
    stages: cloneStages(DEFAULT_ISSUE_STAGES),
    keyFieldId: '',
    productKeyFieldId: '',
    sortBy: 'total',
    decimals: 1,
    showNotDone: true,
    showTotalRow: true,
    lowRateEnabled: true,
    lowRateThreshold: 30,
  };
}

export function fieldName(fields: Field[], id: string): string {
  return fields.find(field => field.id === id)?.name ?? '';
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => (typeof item === 'string' && item.trim() ? [item.trim()] : []));
}

function num(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function hydrateConfig(raw: unknown): Config {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Record<string, unknown>;
  const config: Config = {
    ...base,
    title: typeof record.title === 'string' && record.title.trim() ? record.title : base.title,
    tableId: typeof record.tableId === 'string' ? record.tableId : '',
    companyFieldId: typeof record.companyFieldId === 'string' ? record.companyFieldId : '',
    stageFieldId: typeof record.stageFieldId === 'string' ? record.stageFieldId : '',
    closedFieldId: typeof record.closedFieldId === 'string' ? record.closedFieldId : '',
    closedValues: stringList(record.closedValues).length
      ? stringList(record.closedValues)
      : [...DEFAULT_CLOSED_VALUES],
    keyFieldId: typeof record.keyFieldId === 'string' ? record.keyFieldId : '',
    productKeyFieldId: typeof record.productKeyFieldId === 'string' ? record.productKeyFieldId : '',
    sortBy: record.sortBy === 'name' || record.sortBy === 'rate' ? record.sortBy : 'total',
    decimals: record.decimals === 0 ? 0 : record.decimals === 2 ? 2 : 1,
    showNotDone: typeof record.showNotDone === 'boolean' ? record.showNotDone : base.showNotDone,
    showTotalRow: typeof record.showTotalRow === 'boolean' ? record.showTotalRow : base.showTotalRow,
    lowRateEnabled:
      typeof record.lowRateEnabled === 'boolean' ? record.lowRateEnabled : base.lowRateEnabled,
    lowRateThreshold: Math.min(100, Math.max(0, Math.round(num(record.lowRateThreshold, base.lowRateThreshold)))),
    stages: base.stages,
  };
  const rawFilter =
    record.filter && typeof record.filter === 'object'
      ? (record.filter as Record<string, unknown>)
      : {};
  config.filter = {
    enabled: typeof rawFilter.enabled === 'boolean' ? rawFilter.enabled : false,
    fieldId: typeof rawFilter.fieldId === 'string' ? rawFilter.fieldId : '',
    from: monthText(rawFilter.from),
    to: monthText(rawFilter.to),
  };
  if (Array.isArray(record.stages)) {
    const parsed = record.stages
      .slice(0, 8)
      .flatMap(item => {
        if (!item || typeof item !== 'object') return [];
        const rule = item as Record<string, unknown>;
        const name = typeof rule.name === 'string' ? rule.name.trim() : '';
        const match = stringList(rule.match);
        return name && match.length ? [{ name, match }] : [];
      });
    if (parsed.length) config.stages = parsed;
  }
  return config;
}

export function validateConfig(config: Config, fields: Field[]): string[] {
  const errors: string[] = [];
  if (!config.tableId) errors.push('请选择问题汇总表');
  if (!config.companyFieldId) errors.push('请选择「产品公司」字段');
  if (!config.stageFieldId) errors.push('请选择「评审阶段」字段');
  if (!config.closedFieldId) errors.push('请选择「问题状态」字段');
  if (!config.closedValues.length) errors.push('请填写「已闭环」对应的状态值');

  if (config.filter.enabled) {
    if (!config.filter.fieldId) errors.push('请选择「上市时间」字段');
    if (config.filter.from && !MONTH_RE.test(config.filter.from)) {
      errors.push('起始月份格式应为 YYYY-MM');
    }
    if (config.filter.to && !MONTH_RE.test(config.filter.to)) {
      errors.push('结束月份格式应为 YYYY-MM');
    }
    if (config.filter.from && config.filter.to && config.filter.from > config.filter.to) {
      errors.push('起始月份不能晚于结束月份');
    }
  }

  const names = new Set<string>();
  config.stages.forEach((rule, index) => {
    if (!rule.name.trim()) errors.push(`阶段 ${index + 1} 的展示名不能为空`);
    else if (names.has(rule.name)) errors.push(`阶段名「${rule.name}」重复`);
    else names.add(rule.name);
    if (!rule.match.length) errors.push(`阶段「${rule.name || index + 1}」缺少匹配取值`);
  });

  const ids = fields.map(field => field.id);
  for (const [label, id] of [
    ['产品公司', config.companyFieldId],
    ['评审阶段', config.stageFieldId],
    ['问题状态', config.closedFieldId],
    ['上市时间', config.filter.fieldId],
  ] as const) {
    if (id && !ids.includes(id)) errors.push(`字段「${label}」在问题表中不存在，请重新选择`);
  }
  return errors;
}

export function autoFill(config: Config, fields: Field[]): Config {
  const next: Config = { ...config, closedValues: [...config.closedValues], stages: cloneStages(config.stages) };
  next.filter = { ...config.filter };
  const byName = (pattern: RegExp) => fields.find(field => pattern.test(field.name));
  if (!next.filter.fieldId) next.filter.fieldId = pickLaunchField(fields);
  if (!next.companyFieldId) {
    next.companyFieldId = byName(/产品公司|公司/ )?.id ?? '';
  }
  if (!next.stageFieldId) {
    next.stageFieldId = byName(/评审阶段|阶段/)?.id ?? '';
  }
  if (!next.closedFieldId) {
    next.closedFieldId = byName(/问题状态|闭环|状态/)?.id ?? '';
  }
  if (next.closedFieldId) {
    const suggestion = suggestClosedValues(fields.find(field => field.id === next.closedFieldId));
    if (!next.closedValues.length || (next.closedValues.length === DEFAULT_CLOSED_VALUES.length && next.closedValues.every((value, index) => value === DEFAULT_CLOSED_VALUES[index]))) {
      next.closedValues = suggestion;
    }
  }
  return next;
}

export function suggestClosedValues(field?: Field): string[] {
  if (!field) return [...DEFAULT_CLOSED_VALUES];
  const options = (field.options ?? []).map(option => option.trim()).filter(Boolean);
  const hits = options.filter(option => /已闭环|已关闭|关闭|闭环|完成/.test(option) && !/未|否/.test(option));
  if (hits.length) return hits;
  if (field.numeric) return ['1'];
  return [...DEFAULT_CLOSED_VALUES];
}

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function monthText(value: unknown): string {
  return typeof value === 'string' && MONTH_RE.test(value) ? value : '';
}

export function pickLaunchField(fields: Field[]): string {
  const exact = fields.find(field => field.name === '上市时间');
  if (exact) return exact.id;
  return fields.find(field => /上市时间|上市日期|上市月份/.test(field.name))?.id ?? '';
}

function segmentText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (value && typeof value === 'object') {
    const item = value as Record<string, unknown>;
    if (typeof item.text === 'string') return item.text;
    if (typeof item.name === 'string') return item.name;
  }
  return '';
}

/** 把日期时间戳或「2026年12月 / 26年12月 / 2026-12」文本归一成 YYYY-MM。 */
export function monthOf(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }
  if (Array.isArray(value)) {
    const joined = value.map(segmentText).filter(Boolean).join(' ');
    return joined ? monthOf(joined) : null;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  const match = text.match(/(\d{4}|\d{2})\s*[年/.-]\s*(\d{1,2})/) ?? text.match(/^(\d{4})(\d{2})$/);
  if (!match) return null;
  let year = Number(match[1]);
  if (year < 100) year += 2000;
  const month = Number(match[2]);
  if (year < 1900 || month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** 按月份区间过滤问题记录；未填写/无法识别上市时间的问题会被排除并计数。 */
export function filterByMonth<T extends { fields: Record<string, unknown> }>(
  records: T[],
  filter: TimeFilter,
): { records: T[]; skipped: number } {
  if (!filter.enabled || !filter.fieldId) return { records, skipped: 0 };
  const kept: T[] = [];
  let skipped = 0;
  for (const record of records) {
    const month = monthOf(record.fields[filter.fieldId]);
    if (!month) {
      skipped++;
      continue;
    }
    if (filter.from && month < filter.from) {
      skipped++;
      continue;
    }
    if (filter.to && month > filter.to) {
      skipped++;
      continue;
    }
    kept.push(record);
  }
  return { records: kept, skipped };
}
