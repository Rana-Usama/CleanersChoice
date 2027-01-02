import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Modal, Pressable, StatusBar, Text} from 'react-native';
import {NavigationContext} from '@react-navigation/native';
import {BlurSheet, useSheetRoute} from '../src/components/ui/BlurSheet';
import {FocusAwareStatusBar} from '../src/components/ui/FocusAwareStatusBar';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

/** A tiny navigation double: focus/blur/beforeRemove listeners + dispatch. */
const fakeNavigation = () => {
  const listeners: Record<string, ((event: any) => void)[]> = {};
  let focused = true;
  return {
    isFocused: () => focused,
    addListener: (name: string, fn: (event: any) => void) => {
      (listeners[name] ||= []).push(fn);
      return () => {
        listeners[name] = listeners[name].filter(item => item !== fn);
      };
    },
    emit(name: string, event: any = {}) {
      if (name === 'focus' || name === 'blur') {
        focused = name === 'focus';
      }
      (listeners[name] || []).forEach(fn => fn(event));
    },
    dispatch: jest.fn(),
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('BlurSheet', () => {
  const Sheet = (props: any) => (
    <BlurSheet onClose={props.onClose} {...props}>
      <Text>Sheet body</Text>
    </BlurSheet>
  );
  const hasBody = (renderer: Renderer.ReactTestRenderer) =>
    renderer.root
      .findAllByType(Text)
      .some(n => n.props.children === 'Sheet body');

  it('renders nothing until opened, then a blurred modal sheet (no slide)', () => {
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(<Sheet visible={false} />);
    });
    expect(renderer.toJSON()).toBeNull();
    act(() => renderer.update(<Sheet visible />));
    const modal = renderer.root.findByType(Modal);
    expect(modal.props.animationType).toBe('none');
    expect(modal.props.transparent).toBe(true);
    expect(hasBody(renderer)).toBe(true);
    expect(
      renderer.root.findAll(n => n.props.blurType === 'dark').length,
    ).toBeGreaterThan(0);
  });

  it('closes from the backdrop unless it is not dismissible', () => {
    const onClose = jest.fn();
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(
        <Sheet visible onClose={onClose} dismissible={false} />,
      );
    });
    const backdrop = () => renderer.root.findByType(Pressable);
    act(() => backdrop().props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    act(() => renderer.update(<Sheet visible onClose={onClose} />));
    act(() => backdrop().props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('animates out, then unmounts and reports onHidden once', () => {
    const onHidden = jest.fn();
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(<Sheet visible onHidden={onHidden} />);
    });
    act(() => renderer.update(<Sheet visible={false} onHidden={onHidden} />));
    // Still on screen while it animates away.
    expect(hasBody(renderer)).toBe(true);
    act(() => jest.advanceTimersByTime(1000));
    expect(renderer.toJSON()).toBeNull();
    expect(onHidden).toHaveBeenCalledTimes(1);
  });

  it('never reports onHidden for a sheet that was never opened', () => {
    const onHidden = jest.fn();
    act(() => {
      Renderer.create(<Sheet visible={false} onHidden={onHidden} />);
    });
    act(() => jest.advanceTimersByTime(1000));
    expect(onHidden).not.toHaveBeenCalled();
  });

  it('renders inline (no Modal) for route sheets', () => {
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(<Sheet visible inline />);
    });
    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
    expect(hasBody(renderer)).toBe(true);
  });
});

describe('useSheetRoute', () => {
  it('holds leaving the screen until the close animation is done', () => {
    const navigation = fakeNavigation();
    const Screen = () => {
      const route = useSheetRoute();
      return (
        <BlurSheet inline visible={route.visible} onHidden={route.onHidden}>
          <Text>Form</Text>
        </BlurSheet>
      );
    };
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(
        <NavigationContext.Provider value={navigation as any}>
          <Screen />
        </NavigationContext.Provider>,
      );
    });
    const preventDefault = jest.fn();
    const action = {type: 'GO_BACK'};
    act(() =>
      navigation.emit('beforeRemove', {preventDefault, data: {action}}),
    );
    expect(preventDefault).toHaveBeenCalled();
    expect(navigation.dispatch).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1000));
    expect(navigation.dispatch).toHaveBeenCalledWith(action);
    // The re-dispatched removal is let through.
    const second = jest.fn();
    act(() =>
      navigation.emit('beforeRemove', {preventDefault: second, data: {action}}),
    );
    expect(second).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });
});

describe('FocusAwareStatusBar', () => {
  it('applies only while its screen is focused', () => {
    const navigation = fakeNavigation();
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(
        <NavigationContext.Provider value={navigation as any}>
          <FocusAwareStatusBar barStyle="light-content" />
        </NavigationContext.Provider>,
      );
    });
    expect(renderer.root.findAllByType(StatusBar)).toHaveLength(1);
    act(() => navigation.emit('blur'));
    expect(renderer.root.findAllByType(StatusBar)).toHaveLength(0);
    act(() => navigation.emit('focus'));
    expect(renderer.root.findAllByType(StatusBar)).toHaveLength(1);
  });

  it('works outside a navigator', () => {
    let renderer!: Renderer.ReactTestRenderer;
    act(() => {
      renderer = Renderer.create(
        <FocusAwareStatusBar barStyle="dark-content" />,
      );
    });
    expect(renderer.root.findByType(StatusBar).props.barStyle).toBe(
      'dark-content',
    );
  });
});
