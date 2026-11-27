import { router } from 'expo-router';
import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../theme';
import { SheetHeader } from './ui';

export const closeRoute = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Layout shared by the routes presented as sheets: a header, scrolling content and an optional footer. */
export function RouteSheet({
  title,
  children,
  footer,
  right,
}: {
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <SafeAreaView style={styles.wrap} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SheetHeader title={title} onClose={closeRoute} right={right} />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  body: { padding: space.md, gap: space.lg, paddingBottom: space.xl },
  footer: { paddingHorizontal: space.md, paddingBottom: space.md, paddingTop: space.sm },
});
