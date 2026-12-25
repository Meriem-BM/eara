import type { Role } from '@eara/core';

export const ROLES: Record<Role, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

/** "Sara Lindqvist" → "SL" */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
