import { Check, Plus, Settings2, Sparkles, Unplug } from 'lucide-react';
import {
  connectCalendar,
  connectGithub,
  disconnectCalendar,
  disconnectGithub,
} from '@web/app/home/integrations/actions.ts';
import type { Plugin, PluginId } from '@web/common/utils/plugins.ts';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { MenuItem, MenuLink, MoreMenu } from '@web/components/ui/more-menu.tsx';
import type { CatalogItem } from './catalog.ts';

const ACTIONS = {
  calendar: { connect: connectCalendar, disconnect: disconnectCalendar },
  github: { connect: connectGithub, disconnect: disconnectGithub },
};

interface ItemProps {
  item: CatalogItem;
  /** Undefined for what isn't built yet. */
  plugin: Plugin | undefined;
  workspaceId: string;
}

/** A plugin or a skill. Its button works once it's built. */
export function Item({ item, plugin, workspaceId }: ItemProps) {
  const { id, logo, name } = item;
  const detail = plugin?.detail ?? item.detail;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="grid size-9.5 shrink-0 place-items-center rounded-[10px] bg-surface shadow-[0_0_0_1px_var(--color-line)]">
        {logo === null ? (
          <Sparkles className="size-4.5 text-sky-ink" aria-hidden />
        ) : (
          <ServiceLogo name={logo} size={19} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{name}</p>
        <p className="truncate text-[13px] text-muted" title={detail}>
          {detail}
        </p>
      </div>
      {id === undefined || plugin === undefined || plugin.status === 'not_set_up' ? (
        <AddButton name={name} why={plugin ? 'Not set up on this server' : 'Coming soon'} />
      ) : (
        <Controls id={id} name={name} plugin={plugin} workspaceId={workspaceId} />
      )}
    </li>
  );
}

interface ControlsProps {
  id: PluginId;
  name: string;
  plugin: Plugin;
  workspaceId: string;
}

/** Adds a plugin. Once it's there, says so and offers what can be changed. */
function Controls({ id, name, plugin: { status, settings }, workspaceId }: ControlsProps) {
  const { connect, disconnect } = ACTIONS[id];
  return (
    <div className="flex shrink-0 items-center gap-1">
      {status === 'connected' ? (
        <Check className="size-4.5 text-mint-ink" role="img" aria-label="Added" />
      ) : (
        <form action={connect}>
          <CompanyField id={workspaceId} />
          <AddButton name={name} />
        </form>
      )}
      {status !== 'available' && (
        <MoreMenu label={`${name} options`}>
          {settings && (
            <MenuLink href={settings.url} icon={<Settings2 className="size-4" aria-hidden />}>
              {settings.label}
            </MenuLink>
          )}
          <form action={disconnect}>
            <CompanyField id={workspaceId} />
            <MenuItem type="submit" danger icon={<Unplug className="size-4" aria-hidden />}>
              Disconnect
            </MenuItem>
          </form>
        </MoreMenu>
      )}
    </div>
  );
}

/** `why` it can't be added yet, when it can't. */
function AddButton({ name, why }: { name: string; why?: string }) {
  return (
    <button
      type="submit"
      disabled={why !== undefined}
      title={why ?? `Add ${name}`}
      aria-label={why === undefined ? `Add ${name}` : `Add ${name} (${why.toLowerCase()})`}
      className="grid size-8 shrink-0 place-items-center rounded-full bg-white/8 text-ink transition-colors hover:bg-white/14 disabled:cursor-not-allowed disabled:bg-transparent disabled:text-faint"
    >
      <Plus className="size-4.5" aria-hidden />
    </button>
  );
}
