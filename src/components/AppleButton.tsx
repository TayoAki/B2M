import * as AppleAuthentication from 'expo-apple-authentication';
import React from 'react';
import { useColorScheme } from 'react-native';

/** Apple's own button, as its guidelines ask: black on light, white on dark. */
export function AppleButton({ onPress }: { onPress: () => void }) {
  const dark = useColorScheme() === 'dark';
  return (
    <AppleAuthentication.AppleAuthenticationButton
      testID="signin-apple"
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={28}
      style={{ width: '100%', height: 56 }}
      onPress={onPress}
    />
  );
}
