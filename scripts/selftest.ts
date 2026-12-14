import assert from 'node:assert/strict';
import { demoData } from '../src/demo.ts';
import { defaultConfig, filterByMonth, monthOf, type Config } from '../src/model.ts';
import { pivotIssues } from '../src/issue.ts';
import { buildCSV } from '../src/render.ts';
import type { RecordItem } from '../src/records.ts';

const demo = demoData();
const result = pivotIssues(demo.records, demo.config, [], new Map(), 'total');

assert.equal(result.recordCount, 76, '演示数据应为 76 条问题（72 原始 + 4 条示例）');
assert.deepEqual(
  result.stages.map(stat => [stat.name, stat.closed, stat.total]),
  [
    ['产品定义', 0, 2],
    ['收集评审', 0, 2],
    ['首样评审', 12, 21],
    ['终样评审', 22, 33],
  ],
  '四个阶段的已闭环/问题数应与截图一致',
);
assert.equal(result.noCompany, 18, '演示数据有 18 条未关联公司的问题');
assert.equal(result.noStage, 0);
assert.equal(result.companies.length, 6, '未关联公司的记录不应生成空公司行');
assert.equal(result.companies[0]!.company, '活动铅笔产品公司', '默认按问题数降序');
assert.equal(result.companies[0]!.cells[2]!.rate, 1, '活动铅笔首样评审应 100% 已闭环');

// 用户补录的「设计评审」必须落进「收集评审」，而不是单独一行。
const extra = result.companies.find(company => company.company === '马卡笔产品公司')!;
assert.equal(extra.cells[0]!.total, 2, '产品定义列应有 2 条');
assert.equal(extra.cells[1]!.total, 2, '设计评审列应归入收集评审');

// 合成数据校验别名、状态值、未匹配阶段与 CSV。
const config: Config = {
  ...defaultConfig(),
  tableId: 'tblIssue',
  companyFieldId: 'co',
  stageFieldId: 'st',
  closedFieldId: 'cl',
  closedValues: ['已闭环'],
};
const records: RecordItem[] = [
  { recordId: '1', fields: { st: '首样评审', co: '甲公司', cl: '已闭环' } },
  { recordId: '2', fields: { st: '首板体验', co: '甲公司', cl: '未闭环' } },
  { recordId: '3', fields: { st: '终样评审', co: '甲公司', cl: '已闭环' } },
  { recordId: '4', fields: { st: '设计评审', co: '乙公司', cl: '已闭环' } },
  { recordId: '5', fields: { st: '', co: '乙公司', cl: '已闭环' } },
  { recordId: '6', fields: { st: '首样评审', co: '', cl: '已闭环' } },
  { recordId: '7', fields: { st: '未知阶段', co: '乙公司', cl: '已闭环' } },
];
const synthetic = pivotIssues(records, config, [], new Map(), 'total');
assert.deepEqual(synthetic.stages.map(stat => stat.name), ['产品定义', '收集评审', '首样评审', '终样评审']);
assert.deepEqual(
  synthetic.totals.map(cell => [cell.closed, cell.total]),
  [
    [0, 0],
    [1, 1],
    [1, 2],
    [1, 1],
  ],
  '首板体验归入首样评审；未填/未知阶段不落入任何阶段',
);
assert.equal(synthetic.noCompany, 1);
assert.equal(synthetic.noStage, 2);
assert.equal(synthetic.companies[0]!.cells[2]!.rate, 0.5);

const csv = buildCSV(config, synthetic);
assert.ok(csv.includes('关闭率'), 'CSV 应带关闭率列');
assert.ok(csv.includes('甲公司'), 'CSV 应包含公司行');

const injected = pivotIssues(
  [{ recordId: 'x', fields: { st: '首样评审', co: '=HYPERLINK("http://x")', cl: '已闭环' } }],
  config,
  [],
  new Map(),
  'total',
);
assert.ok(buildCSV(config, injected).includes("'=HYPERLINK"), 'CSV 应对公式开头的文本加单引号');

// 上市时间筛选：收窄到单月后应排除其他月份，并统计被过滤条数。
const narrow = filterByMonth(demo.records, {
  ...demo.config.filter,
  from: '2026-12',
  to: '2026-12',
});
assert.ok(narrow.records.length < demo.records.length, '收窄月份应过滤掉记录');
assert.ok(narrow.skipped > 0, '应统计被过滤的条数');
assert.ok(
  narrow.records.every(record => monthOf(record.fields.fldIssueLaunch) === '2026-12'),
  '过滤后只保留目标月份的问题',
);
assert.equal(
  filterByMonth(demo.records, { ...demo.config.filter, enabled: false }).records.length,
  demo.records.length,
  '关闭筛选时不丢记录',
);

console.log('selftest: all assertions passed');
