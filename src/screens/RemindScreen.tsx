import React from 'react';
import { ReminderAsk } from '../components/ReminderAsk';
import { closeRoute, RouteSheet } from '../components/RouteSheet';

export function RemindScreen() {
  return (
    <RouteSheet title="Reminders">
      <ReminderAsk onDone={closeRoute} />
    </RouteSheet>
  );
}
