import React, {createContext, useContext, useEffect, useState} from 'react';
import {StatusBar, StatusBarProps} from 'react-native';
import {NavigationContext} from '@react-navigation/native';

// Stand-in when there is no navigator (tests, previews): always "focused".
const NoNavigation = createContext<any>(undefined);

/**
 * A StatusBar that only applies while its screen is focused.
 *
 * Tab screens stay mounted, and React Native applies the most recently
 * mounted <StatusBar>. So the Clock tab's light icons stayed on after
 * switching to the white Company / Profile tabs, where they were invisible.
 */
export const FocusAwareStatusBar = (props: StatusBarProps) => {
  const navigation = useContext(NavigationContext ?? NoNavigation);
  const [focused, setFocused] = useState(
    () => navigation?.isFocused?.() ?? true,
  );
  useEffect(() => {
    if (!navigation?.addListener) {
      return;
    }
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  return focused ? <StatusBar {...props} /> : null;
};
