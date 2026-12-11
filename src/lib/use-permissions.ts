'use client';

import { useSyncExternalStore } from 'react';
import type { PermissionKey } from '@pulsefeedback/shared';
import {
  getCurrentUser,
  getPermissions,
  subscribePermissions,
  type CurrentUser,
} from './api';

/** Current logged-in user's permissions, kept in sync with lib/api.ts's central store. */
export function usePermissions(): PermissionKey[] {
  return useSyncExternalStore(subscribePermissions, getPermissions, getPermissions);
}

export function useHasPermission(permission: PermissionKey): boolean {
  return usePermissions().includes(permission);
}

const none = () => null;

/** The signed-in user (identity + role), or null before the session has been verified. */
export function useCurrentUser(): CurrentUser | null {
  return useSyncExternalStore(subscribePermissions, getCurrentUser, none);
}
