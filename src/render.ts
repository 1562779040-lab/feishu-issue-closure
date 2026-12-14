import type { Config, Field } from './model.ts';
import type { IssueCell, IssuePivotResult, IssueStageStat } from './issue.ts';
import { formatRate } from './pivot.ts';

export function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g, char => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function percent(rate: number | null): number {
  return rate === null ? 0 : Math.max(0, Math.min(100, rate * 100));
}

function bar(cell: IssueCell, config: Config, label: string): string {
  const low = config.lowRateEnabled && cell.rate !== null && cell.rate * 100 < config.lowRateThreshold;
  return (
    `<span class="rate">` +
    `<span class="track${low ? ' is-low' : ''}" role="img" aria-label="${escapeHTML(
      `${label} 关闭率 ${formatRate(cell.rate, config.decimals)}`,
    )}"><i style="width:${percent(cell.rate).toFixed(2)}%"></i></span>` +
    `<b class="num${low ? ' low' : ''}">${formatRate(cell.rate, config.decimals)}</b>` +
    `</span>`
  );
}

function kpi(stat: IssueStageStat, config: Config): string {
  const low = config.lowRateEnabled && stat.rate !== null && stat.rate * 100 < config.lowRateThreshold;
  return (
    `<div class="kpi${low ? ' is-low' : ''}">` +
    `<span class="kpi-name">${escapeHTML(stat.name)}</span>` +
    `<strong class="kpi-rate">${formatRate(stat.rate, config.decimals)}</strong>` +
    `<span class="kpi-frac">${stat.total ? `${stat.closed} / ${stat.total} 已闭环` : '暂无问题'}</span>` +
    `<span class="track${low ? ' is-low' : ''}"><i style="width:${percent(stat.rate).toFixed(2)}%"></i></span>` +
    `</div>`
  );
}

function stageTable(config: Config, result: IssuePivotResult, index: number): string {
  const stat = result.stages[index]!;
  const body = result.companies
    .map(company => {
      const cell = company.cells[index]!;
      const low = config.lowRateEnabled && cell.rate !== null && cell.rate * 100 < config.lowRateThreshold;
      return (
        `<tr${low ? ' class="low"' : ''}>` +
        `<th scope="row" title="${escapeHTML(company.company)}">${escapeHTML(company.company)}</th>` +
        `<td class="rate-cell">${bar(cell, config, company.company)}</td>` +
        `<td class="num">${cell.closed}</td>` +
        `<td class="num">${cell.total}</td>` +
        `${config.showNotDone ? `<td class="num">${cell.open}</td>` : ''}` +
        `</tr>`
      );
    })
    .join('');

  const totalRow = config.showTotalRow
    ? `<tfoot><tr class="total">` +
      `<th scope="row">合计</th>` +
      `<td class="rate-cell">${bar(result.totals[index]!, config, '合计')}</td>` +
      `<td class="num">${stat.closed}</td>` +
      `<td class="num">${stat.total}</td>` +
      `${config.showNotDone ? `<td class="num">${stat.open}</td>` : ''}` +
      `</tr></tfoot>`
    : '';

  return (
    `<section class="stage" data-stage="${escapeHTML(stat.name)}">` +
    `<header class="stage-head"><h2>${escapeHTML(stat.name)}</h2>` +
    `<span class="stage-sub">问题 ${stat.total} 条 · 已闭环 ${stat.closed} 条</span></header>` +
    `<div class="scroll"><table class="grid">` +
    `<colgroup><col class="col-company" /><col /><col class="col-num" /><col class="col-num" />` +
    `${config.showNotDone ? '<col class="col-num" />' : ''}</colgroup>` +
    `<thead><tr>` +
    `<th scope="col">产品公司</th>` +
    `<th scope="col">关闭率（已闭环 / 问题数）</th>` +
    `<th scope="col" class="num">已闭环</th>` +
    `<th scope="col" class="num">问题数</th>` +
    `${config.showNotDone ? '<th scope="col" class="num">未闭环</th>' : ''}` +
    `</tr></thead>` +
    `<tbody>${body || `<tr><td class="empty" colspan="${config.showNotDone ? 5 : 4}">暂无问题数据</td></tr>`}</tbody>` +
    `${totalRow}</table></div>` +
    `</section>`
  );
}

function filterText(config: Config): string {
  if (!config.filter.enabled || !config.filter.fieldId) return '';
  const from = config.filter.from || '不限';
  const to = config.filter.to || '不限';
  return `上市时间 ${from} ~ ${to}`;
}

function meta(config: Config, result: IssuePivotResult, tableName: string): string {
  const notes: string[] = [];
  if (result.skipped) notes.push(`上市时间过滤 ${result.skipped} 条`);
  if (result.noCompany) notes.push(`未关联产品公司 ${result.noCompany} 条`);
  if (result.noStage) notes.push(`未匹配阶段 ${result.noStage} 条`);
  const table = tableName ? `问题表：${escapeHTML(tableName)} · ` : '';
  const range = filterText(config);
  return (
    `${table}${result.recordCount} 条问题` +
    (range ? ` · ${escapeHTML(range)}` : '') +
    (notes.length ? ` · ${escapeHTML(notes.join(' · '))}` : '')
  );
}

export function renderBoard(
  config: Config,
  result: IssuePivotResult | null,
  tableName: string,
  editable = true,
  error = '',
): string {
  if (!result) {
    return (
      `<div class="boot"><span class="spinner"></span><p>正在读取体验问题汇总表…</p></div>`
    );
  }
  return (
    `<div class="cockpit">` +
    `<header class="cockpit-head"><div class="titles">` +
    `<h1>${escapeHTML(config.title)}</h1>` +
    `<p class="meta">${meta(config, result, tableName)}</p>` +
    `</div><div class="tools">` +
    `<button type="button" class="ghost" data-action="refresh">刷新</button>` +
    `<button type="button" class="ghost" data-action="export">导出 CSV</button>` +
    `${editable ? '<button type="button" class="ghost" data-action="edit">配置</button>' : ''}` +
    `</div></header>` +
    (error ? `<p class="warn">${escapeHTML(error)}</p>` : '') +
    `<section class="kpis">${result.stages.map(stat => kpi(stat, config)).join('')}</section>` +
    `<div class="stages">${result.stages.map((_, index) => stageTable(config, result, index)).join('')}</div>` +
    `<footer class="foot"><span>口径：关闭率 = 已闭环 / 问题总数；已闭环 = 问题状态命中「${escapeHTML(
      config.closedValues.join(' / '),
    )}」。插件直接读问题表全量数据，不跟随仪表盘外层筛选。</span>` +
    `<span>数据更新于 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}</span></footer>` +
    `</div>`
  );
}

export function renderConfigForm(
  config: Config,
  tables: { id: string; name: string }[],
  fields: Field[],
  errors: string[],
  message: string,
  busy: boolean,
): string {
  const tableOptions = tables
    .map(
      table =>
        `<option value="${escapeHTML(table.id)}"${table.id === config.tableId ? ' selected' : ''}>${escapeHTML(table.name)}</option>`,
    )
    .join('');

  const fieldOptions = (list: Field[], selected: string, filter?: (field: Field) => boolean) =>
    `<option value="">请选择…</option>` +
    list
      .filter(field => (filter ? filter(field) : true))
      .map(
        field =>
          `<option value="${escapeHTML(field.id)}"${field.id === selected ? ' selected' : ''}>${escapeHTML(field.name)}</option>`,
      )
      .join('');

  const stageRows = config.stages
    .map(
      (rule, index) =>
        `<div class="stage-row">` +
        `<label class="lbl">阶段 ${index + 1}` +
        `<input type="text" data-role="stage-name" data-index="${index}" value="${escapeHTML(rule.name)}" maxlength="24" />` +
        `</label>` +
        `<label class="lbl wide">问题表阶段取值（逗号分隔）` +
        `<input type="text" data-role="stage-match" data-index="${index}" value="${escapeHTML(rule.match.join(','))}" />` +
        `</label>` +
        `</div>`,
    )
    .join('');

  return (
    `<div class="panel">` +
    `<h1>问题关闭率配置</h1>` +
    `<p class="hint">透视「体验问题汇总表」的评审阶段与问题状态，按四个阶段 × 产品公司统计已闭环 / 问题总数。飞书仪表盘插件读全表数据，不受外层筛选影响。</p>` +
    `${errors.length ? `<ul class="errors">${errors.map(error => `<li>${escapeHTML(error)}</li>`).join('')}</ul>` : ''}` +
    `${message ? `<p class="message">${escapeHTML(message)}</p>` : ''}` +
    `<div class="grid-form">` +
    `<label class="lbl wide">问题汇总表<select data-role="table">${
      tableOptions || '<option value="">（没有可选表）</option>'
    }</select></label>` +
    `<label class="lbl wide">产品公司字段<select data-role="company">${fieldOptions(
      fields,
      config.companyFieldId,
      field => !field.numeric,
    )}</select></label>` +
    `<label class="lbl wide">评审阶段字段<select data-role="stage">${fieldOptions(
      fields,
      config.stageFieldId,
      field => !field.numeric,
    )}</select></label>` +
    `<label class="lbl wide">问题状态字段<select data-role="closed">${fieldOptions(
      fields,
      config.closedFieldId,
    )}</select></label>` +
    `<label class="lbl wide">已闭环状态值（逗号分隔）` +
    `<input type="text" data-role="closed-values" value="${escapeHTML(config.closedValues.join(','))}" />` +
    `</label>` +
    `<label class="lbl wide">标题<input type="text" data-role="title" value="${escapeHTML(config.title)}" maxlength="40" /></label>` +
    `</div>` +
    `<h2>四个阶段</h2>` +
    stageRows +
    `<p class="hint">左边是展示名，右边填问题表「评审阶段」里的对应取值（可多个别名，逗号分隔）。匹配不到的问题会在标题下方提示条数。</p>` +
    `<h2>上市时间筛选</h2>` +
    `<div class="grid-form">` +
    `<label class="check wide"><input type="checkbox" data-role="filter-enabled"${config.filter.enabled ? ' checked' : ''} />按上市时间（月份）筛选问题</label>` +
    `<label class="lbl wide">上市时间字段<select data-role="filter-field">${fieldOptions(
      fields,
      config.filter.fieldId,
    )}</select></label>` +
    `<label class="lbl">起始月份<input type="month" data-role="filter-from" value="${escapeHTML(config.filter.from)}" /></label>` +
    `<label class="lbl">结束月份<input type="month" data-role="filter-to" value="${escapeHTML(config.filter.to)}" /></label>` +
    `</div>` +
    `<p class="hint">问题表读全量后按「上市时间」字段的月份过滤；留空表示该端不限，未填写上市时间的问题会被排除并在标题下方提示。</p>` +
    `<h2>统计口径</h2>` +
    `<div class="grid-form">` +
    `<label class="lbl">公司排序` +
    `<select data-role="sort">` +
    `<option value="total"${config.sortBy === 'total' ? ' selected' : ''}>按问题数</option>` +
    `<option value="name"${config.sortBy === 'name' ? ' selected' : ''}>按名称</option>` +
    `<option value="rate"${config.sortBy === 'rate' ? ' selected' : ''}>按关闭率</option>` +
    `</select></label>` +
    `<label class="lbl">百分比小数位` +
    `<select data-role="decimals">` +
    `<option value="0"${config.decimals === 0 ? ' selected' : ''}>0</option>` +
    `<option value="1"${config.decimals === 1 ? ' selected' : ''}>1</option>` +
    `<option value="2"${config.decimals === 2 ? ' selected' : ''}>2</option>` +
    `</select></label>` +
    `<label class="lbl">低关闭率标红阈值(%)` +
    `<input type="number" data-role="threshold" min="0" max="100" step="1" value="${config.lowRateThreshold}" />` +
    `</label>` +
    `<label class="check"><input type="checkbox" data-role="showNotDone"${config.showNotDone ? ' checked' : ''} />显示「未闭环」列</label>` +
    `<label class="check"><input type="checkbox" data-role="showTotal"${config.showTotalRow ? ' checked' : ''} />显示合计行</label>` +
    `<label class="check"><input type="checkbox" data-role="lowRate"${config.lowRateEnabled ? ' checked' : ''} />启用低关闭率标红</label>` +
    `</div>` +
    `<div class="actions">` +
    `<button type="button" data-action="save"${busy ? ' disabled' : ''}>${busy ? '保存中…' : '保存并预览'}</button>` +
    `<button type="button" class="ghost" data-action="cancel">取消</button>` +
    `</div></div>`
  );
}

function csvCell(value: string): string {
  const cell = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

export function buildCSV(config: Config, result: IssuePivotResult): string {
  const rows: string[][] = [['阶段', '产品公司', '已闭环', '问题数', '未闭环', '关闭率']];
  result.stages.forEach((stat, index) => {
    for (const company of result.companies) {
      const cell = company.cells[index]!;
      rows.push([
        stat.name,
        company.company,
        String(cell.closed),
        String(cell.total),
        String(cell.open),
        formatRate(cell.rate, config.decimals),
      ]);
    }
    const total = result.totals[index]!;
    rows.push([
      stat.name,
      '合计',
      String(total.closed),
      String(total.total),
      String(total.open),
      formatRate(total.rate, config.decimals),
    ]);
  });
  const range = filterText(config);
  if (range) rows.push([], ['上市时间筛选', range.split(' ').slice(1).join(' ')]);
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
