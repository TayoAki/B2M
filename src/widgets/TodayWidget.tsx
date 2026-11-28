import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, containerBackground, font, foregroundStyle, lineLimit, minimumScaleFactor, padding, shapes, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

/**
 * The home screen and Lock Screen widget: what is left today, the streak, and a tap to log.
 * Everything it shows is worked out in the app and passed in as text, because widget code runs
 * in its own runtime with no access to the app's state (see WidgetBridge).
 */
export type TodayWidgetProps = {
  left: string; // "$42.50"
  label: string; // "Left today" or "Over today"
  sub: string; // "Payday in 6 days"
  streak: number;
  over: boolean;
};

const TodayWidget = (props: TodayWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  // Everything used here must be declared inside the function: the widget bundle only keeps its body.
  const lime = '#C8F169';
  const coral = '#FF6B57';
  const ink = '#15150F';
  const accent = props.over ? coral : lime;
  const url = 'leftover://expense';
  const family = environment.widgetFamily;

  if (family === 'accessoryInline') {
    return <Text modifiers={[widgetURL(url)]}>{`${props.left} ${props.over ? 'over' : 'left'} today`}</Text>;
  }
  if (family === 'accessoryCircular') {
    return (
      <VStack modifiers={[containerBackground('clear', 'widget'), widgetURL(url)]}>
        <Text modifiers={[font({ size: 10, weight: 'semibold' })]}>{props.over ? 'Over' : 'Left'}</Text>
        <Text modifiers={[font({ size: 15, weight: 'bold' }), minimumScaleFactor(0.5), lineLimit(1)]}>{props.left}</Text>
      </VStack>
    );
  }
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" modifiers={[containerBackground('clear', 'widget'), widgetURL(url)]}>
        <Text modifiers={[font({ size: 12, weight: 'semibold' })]}>{props.label}</Text>
        <Text modifiers={[font({ size: 22, weight: 'bold' }), minimumScaleFactor(0.5), lineLimit(1)]}>{props.left}</Text>
        <Text modifiers={[font({ size: 11 }), lineLimit(1)]}>{props.sub}</Text>
      </VStack>
    );
  }

  const number = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(accent)]}>{props.label.toUpperCase()}</Text>
      <Text modifiers={[font({ size: family === 'systemMedium' ? 40 : 32, weight: 'heavy', design: 'rounded' }), foregroundStyle('#FFFFFF'), minimumScaleFactor(0.4), lineLimit(1)]}>
        {props.left}
      </Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#FFFFFFB3'), lineLimit(1)]}>{props.sub}</Text>
    </VStack>
  );
  const streak = props.streak > 0 ? `🔥 ${props.streak}` : '';

  if (family === 'systemMedium') {
    return (
      <HStack modifiers={[containerBackground(ink, 'widget'), widgetURL(url), padding({ all: 4 })]}>
        {number}
        <Spacer />
        <VStack alignment="trailing" spacing={10}>
          {streak ? <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle('#FF9A52')]}>{streak}</Text> : null}
          <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle(ink), padding({ horizontal: 14, vertical: 8 }), background(lime, shapes.capsule())]}>+ Log</Text>
        </VStack>
      </HStack>
    );
  }
  return (
    <VStack alignment="leading" modifiers={[containerBackground(ink, 'widget'), widgetURL(url)]}>
      {number}
      <Spacer />
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(lime)]}>+ Log</Text>
        <Spacer />
        {streak ? <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle('#FF9A52')]}>{streak}</Text> : null}
      </HStack>
    </VStack>
  );
};

export default createWidget<TodayWidgetProps>('TodayWidget', TodayWidget, {
  left: '–',
  label: 'Left today',
  sub: 'Open Leftover to start',
  streak: 0,
  over: false,
});
