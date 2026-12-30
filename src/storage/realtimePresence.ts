import type { RealtimeChannel } from '@supabase/supabase-js';
import type { AuthUser, CloudSyncSettings } from '../types';
import { getSupabaseClient } from './cloudSync';
import {
  ACCOUNT_BANNED_MESSAGE,
  isAdminUser,
  isSessionRevokedByAdmin,
} from './userAdminLogic';

export const PRESENCE_CHANNEL_NAME = 'workshop_online_presence';
export const HEARTBEAT_INTERVAL_MS = 30_000;

interface PresencePayload {
  user_id?: string;
  email?: string;
  full_name?: string;
  online_at?: string;
}

interface RealtimeAccessControlRow {
  user_id?: string;
  is_active?: boolean;
  token_version?: number;
}

function extractOnlineUserIds(
  state: Record<string, PresencePayload[]>
): Set<string> {
  const ids = new Set<string>();
  for (const [key, entries] of Object.entries(state)) {
    if (Array.isArray(entries) && entries.length > 0) {
      for (const entry of entries) {
        if (entry?.user_id && typeof entry.user_id === 'string') {
          ids.add(entry.user_id);
        } else if (key) {
          ids.add(key);
        }
      }
    }
  }
  return ids;
}

/**
 * Updates only the caller's own `last_seen` and `is_online` fields via SECURITY DEFINER RPC.
 * Returns `false` if the server reports `is_active = false` (banned).
 */
export async function sendPresenceHeartbeat(
  isOnline: boolean,
  settings?: Partial<CloudSyncSettings> | null
): Promise<boolean | null> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) return null;
    const { data, error } = await client.rpc('heartbeat_user_presence', {
      p_is_online: isOnline,
    });
    if (error) return null;
    return typeof data === 'boolean' ? data : null;
  } catch {
    return null;
  }
}

/**
 * Sends a wake-up broadcast signal on the Realtime channel immediately after the server
 * updates `is_active = false` (or increments `token_version`).
 * Receiving clients always re-verify against the server before kicking out.
 */
export async function broadcastKickUser(
  targetUserId: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<void> {
  try {
    const client = getSupabaseClient(settings);
    if (!client || !targetUserId) return;

    const existingChannel = client
      .getChannels()
      .find((ch) => ch.topic === `realtime:${PRESENCE_CHANNEL_NAME}`);

    if (existingChannel) {
      await existingChannel.send({
        type: 'broadcast',
        event: 'kick_user',
        payload: {
          targetUserId,
          issuedAt: new Date().toISOString(),
        },
      });
      return;
    }

    const tempChannel = client.channel(PRESENCE_CHANNEL_NAME);
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const timer = setTimeout(done, 2500);
      tempChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          void tempChannel
            .send({
              type: 'broadcast',
              event: 'kick_user',
              payload: {
                targetUserId,
                issuedAt: new Date().toISOString(),
              },
            })
            .finally(() => {
              void client.removeChannel(tempChannel);
              done();
            });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer);
          void client.removeChannel(tempChannel);
          done();
        }
      });
    });
  } catch {
    // Postgres changes listener and reconnect check act as authoritative backup
  }
}

export interface StartPresenceOptions {
  user: AuthUser;
  localTokenVersion?: number;
  settings?: Partial<CloudSyncSettings> | null;
  onPresenceChange: (onlineUserIds: Set<string>) => void;
  onUserTableChange?: () => void;
  onKicked: (reason: string) => void;
}

/**
 * Joins Supabase Realtime Presence (`workshop_online_presence`), updates `last_seen`
 * in `public.user_access_control` every 30 seconds, and listens for instant kick/ban
 * signals (`postgres_changes` + verified `broadcast` wake-up).
 */
export function startUserPresenceSession(
  options: StartPresenceOptions
): () => void {
  const {
    user,
    localTokenVersion,
    settings,
    onPresenceChange,
    onUserTableChange,
    onKicked,
  } = options;

  const client = getSupabaseClient(settings);
  if (!client || !user.id) {
    return () => {};
  }

  let disposed = false;
  let kickedOnce = false;
  const triggerKick = (reason: string) => {
    if (disposed || kickedOnce) return;
    kickedOnce = true;
    onKicked(reason);
  };

  const verifyServerAccessState = async () => {
    if (disposed || kickedOnce) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { data, error } = await client.rpc('get_my_profile');
      if (error || !data) return;
      const row = (Array.isArray(data) ? data[0] : data) as
        | RealtimeAccessControlRow
        | undefined;
      if (!row || row.user_id !== user.id) return;
      const check = isSessionRevokedByAdmin(localTokenVersion, {
        isActive: row.is_active !== false,
        tokenVersion:
          typeof row.token_version === 'number' ? row.token_version : 1,
      });
      if (check.revoked) {
        triggerKick(check.reason ?? ACCOUNT_BANNED_MESSAGE);
      }
    } catch {
      // Transient network error — never kick offline users
    }
  };

  const runHeartbeat = () => {
    if (disposed || kickedOnce) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    void sendPresenceHeartbeat(true, settings).then((activeState) => {
      if (activeState === false) {
        triggerKick(ACCOUNT_BANNED_MESSAGE);
      }
    });
  };

  // Use deterministic channel per client session
  const channel: RealtimeChannel = client.channel(PRESENCE_CHANNEL_NAME, {
    config: {
      presence: {
        key: user.id,
      },
      broadcast: {
        self: false,
      },
    },
  });

  const emitPresence = () => {
    if (disposed) return;
    const state = channel.presenceState<PresencePayload>();
    onPresenceChange(extractOnlineUserIds(state));
  };

  channel
    .on('presence', { event: 'sync' }, emitPresence)
    .on('presence', { event: 'join' }, emitPresence)
    .on('presence', { event: 'leave' }, emitPresence)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'user_access_control',
        filter: `user_id=eq.${user.id}`,
      },
      (payload) => {
        if (disposed) return;
        const row = (payload.new ?? {}) as RealtimeAccessControlRow;
        if (row.is_active === false) {
          triggerKick(ACCOUNT_BANNED_MESSAGE);
          return;
        }
        if (typeof row.token_version === 'number') {
          const check = isSessionRevokedByAdmin(localTokenVersion, {
            isActive: true,
            tokenVersion: row.token_version,
          });
          if (check.revoked) {
            triggerKick(check.reason ?? ACCOUNT_BANNED_MESSAGE);
          }
        }
      }
    )
    .on('broadcast', { event: 'kick_user' }, (message) => {
      if (disposed) return;
      const targetUserId = (message?.payload as { targetUserId?: string } | undefined)
        ?.targetUserId;
      if (targetUserId === user.id) {
        // Verify against the authoritative DB state before terminating the session
        void verifyServerAccessState();
      }
    });

  if (isAdminUser(user) && onUserTableChange) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'user_access_control',
      },
      () => {
        if (!disposed) {
          onUserTableChange();
        }
      }
    );
  }

  channel.subscribe((status) => {
    if (disposed || status !== 'SUBSCRIBED') return;
    void channel.track({
      user_id: user.id,
      email: user.email,
      full_name: user.workshopName,
      online_at: new Date().toISOString(),
    });
    runHeartbeat();
  });

  // Update `last_seen` every 30 seconds while online
  const intervalId = window.setInterval(runHeartbeat, HEARTBEAT_INTERVAL_MS);

  const handleBeforeUnload = () => {
    void sendPresenceHeartbeat(false, settings);
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  return () => {
    disposed = true;
    window.clearInterval(intervalId);
    window.removeEventListener('beforeunload', handleBeforeUnload);
    void sendPresenceHeartbeat(false, settings);
    try {
      void channel.untrack();
    } catch {
      // Ignore cleanup errors
    }
    void client.removeChannel(channel);
  };
}
