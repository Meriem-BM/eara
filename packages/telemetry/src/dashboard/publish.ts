import { LangfuseClient } from '@langfuse/client';
import { CHARTS, type Chart, LIVE_ONLY } from './charts.ts';

// `pnpm observe:dashboard`: makes Eara's dashboard in Langfuse, or brings it up to date. Charts
// are found by name, so running it again never makes a second one. It replaces what is on that
// dashboard, so keep charts of your own on another.

const NAME = 'Eara';
const PER_PAGE = 100;
/** In Langfuse's grid of 12 columns: two charts a row. */
const SIZE = { width: 6, height: 6 };

// Reads LANGFUSE_BASE_URL and the two keys itself.
const { dashboards, dashboardWidgets } = new LangfuseClient().api.unstable;

interface Page<T> {
  data: T[];
  meta: { totalPages: number };
}

async function everyPage<T>(read: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const { data, meta } = await read(page);
    items.push(...data);
    if (page >= meta.totalPages) return items;
  }
}

const widgets = await everyPage((page) => dashboardWidgets.list({ page, limit: PER_PAGE }));

async function publish(chart: Chart): Promise<string> {
  const existing = widgets.find((widget) => widget.name === chart.name);
  const { id } =
    existing === undefined
      ? await dashboardWidgets.create(chart)
      : await dashboardWidgets.update(existing.id, chart);
  return id;
}

const placed = [];
for (const [index, chart] of CHARTS.entries()) {
  const widgetId = await publish(chart);
  placed.push({
    type: 'widget' as const,
    id: widgetId,
    widgetId,
    x: (index % 2) * SIZE.width,
    y: Math.floor(index / 2) * SIZE.height,
    ...SIZE,
  });
}

const dashboard = {
  name: NAME,
  description: 'Is it right, does it finish, is memory healthy, what does it cost and how fast.',
  definition: { widgets: placed },
  filters: [LIVE_ONLY],
};
const all = await everyPage((page) => dashboards.list({ page, limit: PER_PAGE }));
const existing = all.find(({ name }) => name === NAME);
if (existing === undefined) await dashboards.create(dashboard);
else await dashboards.update(existing.id, dashboard);

console.log(`The "${NAME}" dashboard has ${placed.length} charts. Find it under Dashboards.`);
