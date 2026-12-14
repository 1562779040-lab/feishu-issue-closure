import './style.css';
import * as host from './host.ts';
import {
  autoFill,
  defaultConfig,
  filterByMonth,
  pickLaunchField,
  suggestClosedValues,
  validateConfig,
  type Config,
  type Field,
  type TableMeta,
} from './model.ts';
import { pivotIssues, type IssuePivotResult } from './issue.ts';
import { buildCSV, escapeHTML, renderBoard, renderConfigForm } from './render.ts';
import type { DemoData } from './demo.ts';

type Phase = 'boot' | 'form' | 'board' | 'fatal';

interface State {
  phase: Phase;
  config: Config;
  tables: TableMeta[];
  fields: Field[];
  tableName: string;
  creating: boolean;
  saved: boolean;
  editing: boolean;
  viewing: boolean;
  errors: string[];
  message: string;
  busy: boolean;
  progress: string;
  error: string;
  demo: boolean;
  demoData: DemoData | null;
  result: IssuePivotResult | null;
}

const state: State = {
  phase: 'boot',
  config: defaultConfig(),
  tables: [],
  fields: [],
  tableName: '',
  creating: false,
  saved: false,
  editing: false,
  viewing: false,
  errors: [],
  message: '',
  busy: false,
  progress: '',
  error: '',
  demo: false,
  demoData: null,
  result: null,
};

const app = document.querySelector<HTMLDivElement>('#app');

let sequence = 0;
let controller: AbortController | null = null;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function render(): void {
  if (!app) return;
  switch (state.phase) {
    case 'boot':
      app.innerHTML =
        `<div class="boot"><span class="spinner"></span><p>正在连接飞书多维表格…</p>` +
        `${state.progress ? `<p class="hint">${escapeHTML(state.progress)}</p>` : ''}</div>`;
      return;
    case 'fatal':
      app.innerHTML =
        `<div class="panel"><h1>无法加载</h1><p class="fatal">${escapeHTML(state.error)}</p>` +
        `<div class="actions"><button type="button" data-action="retry">重试</button></div></div>`;
      return;
    case 'form':
      app.innerHTML = renderConfigForm(
        state.config,
        state.tables,
        state.fields,
        state.errors,
        state.message,
        state.busy,
      );
      return;
    case 'board':
      app.innerHTML = renderBoard(
        state.config,
        state.result,
        state.tableName,
        !state.viewing && state.saved,
        state.error,
      );
      return;
    default:
      return;
  }
}

async function refreshFields(): Promise<void> {
  if (!state.config.tableId) {
    state.fields = [];
    return;
  }
  state.fields = await host.readFieldList(state.config.tableId);
  state.config = autoFill(state.config, state.fields);
}

async function load(): Promise<void> {
  if (state.demo && state.demoData) {
    state.tableName = state.demoData.tableName;
    state.fields = state.demoData.fields;
    const filtered = filterByMonth(state.demoData.records, state.config.filter);
    state.result = pivotIssues(filtered.records, state.config, [], new Map(), state.config.sortBy);
    state.result.skipped = filtered.skipped;
    state.phase = 'board';
    render();
    return;
  }
  if (!state.config.tableId) {
    state.phase = 'form';
    render();
    return;
  }
  const id = ++sequence;
  controller?.abort();
  const current = new AbortController();
  controller = current;

  state.phase = 'board';
  state.result = null;
  state.progress = '正在读取问题记录…';
  render();

  try {
    const { fields, records } = await host.readTable(state.config.tableId, current.signal, count => {
      state.progress = `已读取 ${count} 条问题…`;
      if (!state.result) render();
    });
    if (id !== sequence) return;
    state.fields = fields;
    state.tableName = state.tables.find(table => table.id === state.config.tableId)?.name ?? '';
    const errors = validateConfig(state.config, fields);
    if (errors.length) {
      state.errors = errors;
      state.message = '字段有变化，请重新确认配置。';
      state.editing = true;
      state.phase = 'form';
      render();
      return;
    }
    const filtered = filterByMonth(records, state.config.filter);
    state.result = pivotIssues(filtered.records, state.config, [], new Map(), state.config.sortBy);
    state.result.skipped = filtered.skipped;
    state.error = '';
    render();
    await host.rendered();
  } catch (error) {
    if (current.signal.aborted) return;
    state.phase = 'fatal';
    state.error = message(error);
    render();
  }
}

async function saveForm(): Promise<void> {
  if (state.demo) {
    state.message = '演示模式只用于本地预览样式，配置不会保存到飞书。';
    render();
    return;
  }
  const errors = validateConfig(state.config, state.fields);
  state.errors = errors;
  if (errors.length) {
    render();
    return;
  }
  state.busy = true;
  state.message = '';
  render();
  try {
    await host.saveConfig(state.config);
    state.saved = true;
    state.creating = false;
    state.editing = false;
    state.busy = false;
    document.title = state.config.title;
    await host.watchTable(state.config.tableId, () => {
      void load();
    });
    await load();
  } catch (error) {
    state.busy = false;
    state.errors = [message(error)];
    render();
  }
}

async function openForm(): Promise<void> {
  state.editing = true;
  state.phase = 'form';
  state.errors = [];
  state.message = '';
  try {
    if (!state.fields.length) await refreshFields();
  } catch (error) {
    state.message = message(error);
  }
  render();
}

function cancel(): void {
  if (!state.saved) {
    state.message = '还没有保存过配置，请先选择字段并保存。';
    render();
    return;
  }
  state.editing = false;
  state.phase = 'board';
  state.errors = [];
  render();
}

function exportCSV(): void {
  if (!state.result) return;
  const csv = buildCSV(state.config, state.result);
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${state.config.title}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function boot(): Promise<void> {
  state.phase = 'boot';
  state.progress = '';
  render();
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === '1') {
    // 本地预览：pnpm dev 后打开 /?demo=1，生产构建不含这段数据。
    const { demoData } = await import('./demo.ts');
    const demo = demoData();
    state.demo = true;
    state.demoData = demo;
    state.config = demo.config;
    state.tables = demo.tables;
    state.fields = demo.fields;
    state.tableName = demo.tableName;
    state.saved = true;
    document.title = demo.config.title;
    const filteredDemo = filterByMonth(demo.records, demo.config.filter);
    state.result = pivotIssues(filteredDemo.records, demo.config, [], new Map(), demo.config.sortBy);
    state.result.skipped = filteredDemo.skipped;
    state.phase = 'board';
    render();
    return;
  }
  if (!host.isFeishu) {
    state.phase = 'fatal';
    state.error = '请在飞书多维表格的仪表盘中打开本插件：独立浏览器页面无法连接飞书数据。';
    render();
    return;
  }
  try {
    const info = await host.connect();
    state.config = info.config;
    state.tables = info.tables;
    state.creating = info.creating;
    state.saved = info.saved;
    state.viewing = info.viewing;
    document.title = info.config.title;
    await refreshFields();
    if (info.creating || !info.saved) {
      state.editing = true;
      state.phase = 'form';
      render();
      return;
    }
    await load();
    // 查看态没有配置面板，也要跟随表的增删改实时刷新。
    await host.watchTable(state.config.tableId, () => {
      void load();
    });
    host.subscribe(
      () => {
        void load();
      },
      config => {
        state.config = config;
        void load();
      },
    );
    await host.syncTheme();
  } catch (error) {
    state.phase = 'fatal';
    state.error = message(error);
    render();
  }
}

function onClick(event: Event): void {
  const element = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!element) return;
  switch (element.dataset.action) {
    case 'save':
      void saveForm();
      break;
    case 'cancel':
      cancel();
      break;
    case 'refresh':
      void load();
      break;
    case 'export':
      exportCSV();
      break;
    case 'edit':
      void openForm();
      break;
    case 'retry':
      void boot();
      break;
    default:
      break;
  }
}

async function onChange(event: Event): Promise<void> {
  const target = event.target as HTMLInputElement;
  const role = target.dataset.role;
  if (!role) return;
  const value = target.value;

  switch (role) {
    case 'table': {
      if (state.config.tableId === value) return;
      state.config = {
        ...state.config,
        tableId: value,
        companyFieldId: '',
        stageFieldId: '',
        closedFieldId: '',
        filter: { ...state.config.filter, fieldId: '' },
      };
      state.message = '正在读取字段…';
      render();
      try {
        await refreshFields();
      } catch (error) {
        state.errors = [message(error)];
      }
      state.message = '';
      render();
      return;
    }
    case 'company':
      state.config.companyFieldId = value;
      break;
    case 'stage':
      state.config.stageFieldId = value;
      break;
    case 'closed':
      state.config.closedFieldId = value;
      state.config.closedValues = suggestClosedValues(
        state.fields.find(field => field.id === value),
      );
      break;
    case 'sort':
      state.config.sortBy = value === 'name' || value === 'rate' ? value : 'total';
      break;
    case 'decimals':
      state.config.decimals = value === '0' ? 0 : value === '2' ? 2 : 1;
      break;
    case 'showNotDone':
      state.config.showNotDone = target.checked;
      break;
    case 'showTotal':
      state.config.showTotalRow = target.checked;
      break;
    case 'lowRate':
      state.config.lowRateEnabled = target.checked;
      break;
    case 'filter-enabled':
      state.config.filter.enabled = target.checked;
      if (target.checked && !state.config.filter.fieldId) {
        state.config.filter = {
          ...state.config.filter,
          fieldId: pickLaunchField(state.fields),
        };
      }
      break;
    case 'filter-field':
      state.config.filter.fieldId = value;
      break;
    case 'filter-from':
      state.config.filter.from = value;
      break;
    case 'filter-to':
      state.config.filter.to = value;
      break;
    default:
      break;
  }
  render();
}

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  const role = target.dataset.role;
  if (!role) return;
  const value = target.value;
  switch (role) {
    case 'title':
      state.config.title = value;
      break;
    case 'closed-values':
      state.config.closedValues = value
        .split(/[,，;；]/)
        .map(item => item.trim())
        .filter(Boolean);
      break;
    case 'stage-name': {
      const rule = state.config.stages[Number(target.dataset.index)];
      if (rule) rule.name = value;
      break;
    }
    case 'stage-match': {
      const rule = state.config.stages[Number(target.dataset.index)];
      if (rule) {
        rule.match = value
          .split(/[,，;；]/)
          .map(item => item.trim())
          .filter(Boolean);
      }
      break;
    }
    case 'threshold': {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        state.config.lowRateThreshold = Math.min(100, Math.max(0, Math.round(parsed)));
      }
      break;
    }
    case 'filter-from':
      state.config.filter.from = value;
      break;
    case 'filter-to':
      state.config.filter.to = value;
      break;
    default:
      break;
  }
}

app?.addEventListener('click', onClick);
app?.addEventListener('change', event => {
  void onChange(event);
});
app?.addEventListener('input', onInput);

void boot();
