import { Redirect } from 'expo-router';
import React from 'react';
import { useStore } from '../lib/store';

export default function Index() {
  const { onboarded } = useStore();
  return <Redirect href={onboarded ? '/(tabs)' : '/welcome'} />;
}
