import { DEFAULT_ISSUE_STAGES, defaultConfig, type Config, type Field, type TableMeta } from './model.ts';
import { DEMO_ISSUE_RECORDS } from './demo-issues.ts';
import type { RecordItem } from './records.ts';

/** 用户在 Base 里补录的示例（产品定义 C/D、设计评审 A/B），让四段都有数据。 */
const EXTRA_ISSUE_RECORDS: RecordItem[] = [
  { recordId: 'iss-extra-1', fields: { fldIssueStage: '产品定义', fldIssueCompany: '马卡笔产品公司', fldIssueClosed: '未闭环' } },
  { recordId: 'iss-extra-2', fields: { fldIssueStage: '产品定义', fldIssueCompany: '马卡笔产品公司', fldIssueClosed: '未闭环' } },
  { recordId: 'iss-extra-3', fields: { fldIssueStage: '设计评审', fldIssueCompany: '马卡笔产品公司', fldIssueClosed: '未闭环' } },
  { recordId: 'iss-extra-4', fields: { fldIssueStage: '设计评审', fldIssueCompany: '马卡笔产品公司', fldIssueClosed: '未闭环' } },
];

export interface DemoData {
  config: Config;
  tables: TableMeta[];
  fields: Field[];
  tableName: string;
  records: RecordItem[];
}

export function demoData(): DemoData {
  const config = defaultConfig();
  config.title = '体验问题关闭率透视（演示）';
  config.tableId = 'tbl-demo-issue';
  config.companyFieldId = 'fldIssueCompany';
  config.stageFieldId = 'fldIssueStage';
  config.closedFieldId = 'fldIssueClosed';
  config.stages = DEFAULT_ISSUE_STAGES.map(rule => ({ ...rule, match: [...rule.match] }));
  config.filter = { enabled: true, fieldId: 'fldIssueLaunch', from: '2026-10', to: '2027-03' };

  const fields: Field[] = [
    {
      id: 'fldIssueCompany',
      name: '产品公司',
      singleSelect: true,
      options: [
        '活动铅笔产品公司',
        '个人型中性笔产品公司',
        '考试&套装公司',
        '马卡笔产品公司',
        '商务中性笔产品公司',
        '圆珠笔产品公司',
      ],
    },
    { id: 'fldIssueStage', name: '评审阶段', singleSelect: true, options: ['产品定义', '设计评审', '收集评审', '首样评审', '终样评审'] },
    { id: 'fldIssueClosed', name: '问题状态', singleSelect: true, options: ['已闭环', '未闭环'] },
    { id: 'fldIssueLaunch', name: '上市时间', singleSelect: false, options: [] },
  ];

  const months = ['2026-11', '2026-12', '2027-01', '2027-02'];
  return {
    config,
    tables: [{ id: 'tbl-demo-issue', name: '体验问题汇总表（演示数据）' }],
    fields,
    tableName: '体验问题汇总表（演示数据）',
    records: [...DEMO_ISSUE_RECORDS, ...EXTRA_ISSUE_RECORDS].map((record, index) => ({
      ...record,
      fields: { ...record.fields, fldIssueLaunch: months[index % months.length] },
    })),
  };
}
