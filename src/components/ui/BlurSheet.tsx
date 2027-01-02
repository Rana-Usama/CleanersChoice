import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import {BlurView} from '@react-native-community/blur';
import {NavigationContext} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Colors} from '../../constants/Themes';

// Stand-in when there is no navigator (tests): the route hook is a no-op.
const NoNavigation = createContext<any>(undefined);

const OPEN_SPRING = {damping: 22, stiffness: 220, mass: 0.9};
const CLOSE_MS = 200;

export interface BlurSheetProps {
  visible: boolean;
  /** Backdrop tap and Android back. Ignored while `dismissible` is false. */
  onClose?: () => void;
  /** False while saving, so a stray tap can't close mid-request. */
  dismissible?: boolean;
  /** Runs once the close animation has finished and the sheet is gone. */
  onHidden?: () => void;
  /**
   * Render in place instead of inside a <Modal>: for sheets that ARE a screen
   * (transparentModal routes). See useSheetRoute.
   */
  inline?: boolean;
  /** Styles merged onto the white sheet (radius, padding, max height…). */
  sheetStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  testID?: string;
}

/**
 * The app's bottom sheet: a blurred, dimmed backdrop that FADES in while the
 * sheet springs up from the bottom, and both animate out before it unmounts.
 * (A Modal with animationType="slide" moved the dark backdrop up with the
 * sheet, which read as a whole screen sliding in.)
 */
export const BlurSheet = ({
  visible,
  onClose,
  dismissible = true,
  onHidden,
  inline = false,
  sheetStyle,
  children,
  testID,
}: BlurSheetProps) => {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [sheetHeight, setSheetHeight] = useState(
    Dimensions.get('window').height,
  );
  const progress = useRef(new Animated.Value(0)).current;
  const shown = useRef(false);
  const onHiddenRef = useRef(onHidden);
  onHiddenRef.current = onHidden;

  useEffect(() => {
    if (visible) {
      shown.current = true;
      setMounted(true);
    } else if (!shown.current) {
      return; // Never opened: nothing to animate out.
    }
    const animation = visible
      ? Animated.spring(progress, {
          toValue: 1,
          ...OPEN_SPRING,
          useNativeDriver: true,
        })
      : Animated.timing(progress, {
          toValue: 0,
          duration: CLOSE_MS,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        });
    let alive = true;
    animation.start(({finished}) => {
      if (alive && finished && !visible) {
        shown.current = false;
        setMounted(false);
        onHiddenRef.current?.();
      }
    });
    // Unmounted (or reversed) mid-animation: stop, and never touch state after.
    return () => {
      alive = false;
      animation.stop();
    };
  }, [visible, progress]);

  if (!mounted) {
    return null;
  }

  const close = () => {
    if (dismissible) {
      onClose?.();
    }
  };
  const backdropOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [sheetHeight + 40, 0],
  });

  const content = (
    <View style={StyleSheet.absoluteFill} testID={testID}>
      <Animated.View
        style={[StyleSheet.absoluteFill, {opacity: backdropOpacity}]}>
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="dark"
          blurAmount={6}
          reducedTransparencyFallbackColor="rgba(15, 23, 42, 0.55)"
        />
        <View style={[StyleSheet.absoluteFill, s.tint]} />
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close sheet"
          onPress={close}
        />
      </Animated.View>
      <KeyboardAvoidingView
        pointerEvents="box-none"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[s.holder, {paddingTop: insets.top + 12}]}>
        <Animated.View
          onLayout={event => setSheetHeight(event.nativeEvent.layout.height)}
          style={[s.sheet, sheetStyle, {transform: [{translateY}]}]}>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );

  if (inline) {
    return content;
  }
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={close}>
      {content}
    </Modal>
  );
};

/**
 * For a sheet that is its own screen (transparentModal route, animation
 * 'none'): every way of leaving (goBack after saving, Android back, the
 * close button) first plays the close animation, then leaves.
 * Safe outside a navigator (tests): it just reports visible.
 */
export const useSheetRoute = () => {
  const navigation = useContext(NavigationContext ?? NoNavigation);
  const [visible, setVisible] = useState(true);
  const pending = useRef<any>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (!navigation?.addListener) {
      return;
    }
    return navigation.addListener('beforeRemove' as any, (event: any) => {
      if (leaving.current) {
        return;
      }
      event.preventDefault();
      pending.current = event.data.action;
      setVisible(false);
    });
  }, [navigation]);

  const onHidden = () => {
    if (navigation && pending.current) {
      leaving.current = true;
      navigation.dispatch(pending.current);
    }
  };
  return {visible, onHidden};
};

const s = StyleSheet.create({
  tint: {backgroundColor: 'rgba(15, 23, 42, 0.28)'},
  holder: {flex: 1, justifyContent: 'flex-end'},
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '100%',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: -6},
    elevation: 16,
  },
});
