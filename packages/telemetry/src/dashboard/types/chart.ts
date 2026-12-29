import type { LangfuseClient } from '@langfuse/client';

type Widgets = LangfuseClient['api']['unstable']['dashboardWidgets'];

export type Chart = Parameters<Widgets['create']>[0];

export type Filter = Chart['filters'][number];

export type Metric = Chart['metrics'][number];
