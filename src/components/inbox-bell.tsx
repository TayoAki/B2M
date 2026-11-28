import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { loadInbox } from '../lib/fittings';
import { useStore } from '../lib/store';
import { BellIcon, IconButton } from './icons';

/** Bell that opens the inbox, with a dot when something arrived since it was last opened. */
export function InboxBell() {
  const { installId, inboxReadAt } = useStore();
  const [latest, setLatest] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      if (installId) loadInbox(installId).then((m) => live && setLatest(m?.[0]?.at ?? null));
      return () => {
        live = false;
      };
    }, [installId]),
  );
  const unread = !!latest && (!inboxReadAt || latest > inboxReadAt);
  return (
    <IconButton label="Notifications" href="/inbox" dot={unread}>
      <BellIcon />
    </IconButton>
  );
}
