import React from 'react';
import { View } from 'react-native';
import { Body, Display, H2, Screen, Small } from '../../components/ui';
import { config } from '../../lib/config';
import { privacy } from '../../lib/legal';
import { space } from '../../theme';

export default function Page() {
  return (
    <Screen back>
      <Display>Privacy Policy</Display>
      <Small style={{ marginTop: space.xs }}>Last updated {config.policyUpdated}</Small>
      {privacy.map((sec) => (
        <View key={sec.title} style={{ marginTop: space.lg, gap: space.sm }}>
          <H2>{sec.title}</H2>
          {sec.body.map((p) => (
            <Body key={p} style={{ fontSize: 15, lineHeight: 22 }}>{p}</Body>
          ))}
        </View>
      ))}
    </Screen>
  );
}
