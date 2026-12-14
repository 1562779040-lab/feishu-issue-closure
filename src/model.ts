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
  ] as const) {
    if (id && !ids.includes(id)) errors.push(`字段「${label}」在问题表中不存在，请重新选择`);
  }
  return errors;
}

export function autoFill(config: Config, fields: Field[]): Config {
  const next: Config = { ...config, closedValues: [...config.closedValues], stages: cloneStages(config.stages) };
  const byName = (pattern: RegExp) => fields.find(field => pattern.test(field.name));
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
