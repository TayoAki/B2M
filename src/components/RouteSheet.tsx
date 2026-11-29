import { router, useNavigation } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useWide } from '../lib/layout';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../theme';
import { Confirm, SheetHeader } from './ui';

export const closeRoute = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** True once any of the values differs from what they were when the screen opened. */
export function useDirty(values: unknown) {
  const now = JSON.stringify(values);
  const [first] = useState(now);
  return now !== first;
}

/**
 * Asks before throwing away unsaved changes. While there are changes, the swipe-down
 * gesture and Android back button are held so the person gets the question first.
 */
export function useDiscardGuard(dirty: boolean) {
  const [asking, setAsking] = useState(false);
  const requestClose = () => (dirty ? setAsking(true) : closeRoute());

  // Hold the swipe-down gesture while there are changes, and always give it back on the way out:
  // the goal editor and goal view share one route, so the option must not outlive the editor.
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !dirty });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [navigation, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setAsking(true);
      return true;
    });
    return () => sub.remove();
  }, [dirty]);

  const guard = (
    <>
      <Confirm
        visible={asking}
        title="Discard changes?"
        message="You have changes that are not saved yet."
        confirmLabel="Discard"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          closeRoute();
        }}
      />
    </>
  );
  return { requestClose, guard };
}

/** Layout shared by the routes presented as sheets: a header, scrolling content and an optional footer. */
export function RouteSheet({
  title,
  children,
  footer,
  right,
  dirty = false,
}: {
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  right?: React.ReactNode;
  /** Unsaved changes: closing asks first. */
  dirty?: boolean;
}) {
  const { requestClose, guard } = useDiscardGuard(dirty);
  const sheet = (
    <SafeAreaView style={styles.wrap} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SheetHeader title={title} onClose={requestClose} right={right} />
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
      {guard}
    </SafeAreaView>
  );
  return <DesktopPanel onClose={requestClose}>{sheet}</DesktopPanel>;
}

/** On desktop, a sheet sits in a centered panel; a click outside closes it. On phones it is the sheet as is. */
export function DesktopPanel({ children, onClose = closeRoute }: { children: React.ReactNode; onClose?: () => void }) {
  const wide = useWide();
  const windowHeight = useWindowDimensions().height;
  if (!wide) return <>{children}</>;
  return (
    <View style={styles.backdrop}>
      <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={[styles.panel, { height: Math.min(860, windowHeight - 64) }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip, padding: 32 },
  panel: { flexShrink: 0, width: '100%', maxWidth: 560, borderRadius: 24, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, boxShadow: '0 24px 64px rgba(0,0,0,0.18)' },
  body: { padding: space.md, gap: space.lg, paddingBottom: space.xl },
  footer: { paddingHorizontal: space.md, paddingBottom: space.md, paddingTop: space.sm },
});
