import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {
  createBottomTabNavigator,
  BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {RFPercentage} from 'react-native-responsive-fontsize';
import {Colors, Fonts} from '../constants/Themes';
import EmployeeClock from '../screens/employeeflow/EmployeeClock';
import MyHours from '../screens/employeeflow/MyHours';
import EmployeeProfile from '../screens/employeeflow/EmployeeProfile';
import EmployeeCompany from '../screens/employeeflow/EmployeeCompany';

// Route names are unique app-wide: the employee guard (utils/employeeRoute.ts)
// checks the focused route's name, and the Customer app already has "Profile".
export type EmployeeTabParamList = {
  EmployeeClock: undefined;
  EmployeeHours: undefined;
  EmployeeCompany: undefined;
  EmployeeProfile: undefined;
};

const TABS: Record<
  keyof EmployeeTabParamList,
  {label: string; icons: [string, string]}
> = {
  EmployeeClock: {
    label: 'Clock',
    // The filled clock is a solid disc at this size; the pill marks "active".
    icons: ['clock-time-four-outline', 'clock-time-four-outline'],
  },
  EmployeeHours: {
    label: 'My Hours',
    icons: ['calendar-clock', 'calendar-clock-outline'],
  },
  EmployeeCompany: {
    label: 'Company',
    icons: ['office-building', 'office-building-outline'],
  },
  EmployeeProfile: {
    label: 'Profile',
    icons: ['account-circle', 'account-circle-outline'],
  },
};

const Tab = createBottomTabNavigator<EmployeeTabParamList>();

/** White bar; the active tab gets a soft brand-blue pill behind its icon. */
const EmployeeTabBar = ({state, navigation}: BottomTabBarProps) => {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        s.bar,
        {
          height: RFPercentage(8.5) + insets.bottom,
          paddingBottom: insets.bottom,
        },
      ]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const tab = TABS[route.name as keyof EmployeeTabParamList];
        const color = focused ? Colors.gradient1 : Colors.secondaryText;
        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{selected: focused}}
            accessibilityLabel={tab.label}
            activeOpacity={0.8}
            onPress={() => {
              if (!focused) {
                navigation.navigate(route.name);
              }
            }}
            style={s.tab}>
            <View style={[s.indicator, focused && s.indicatorOn]}>
              <MaterialCommunityIcons
                name={tab.icons[focused ? 0 : 1]}
                size={22}
                color={color}
              />
            </View>
            <Text style={[s.label, {color}]} numberOfLines={1}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const renderTabBar = (props: BottomTabBarProps) => (
  <EmployeeTabBar {...props} />
);

/** The Employee app: Clock · My Hours · Company · Profile (Team Time Clock). */
const EmployeeNavigator = () => (
  <Tab.Navigator
    tabBar={renderTabBar}
    initialRouteName="EmployeeClock"
    screenOptions={{headerShown: false, tabBarHideOnKeyboard: true}}>
    <Tab.Screen name="EmployeeClock" component={EmployeeClock} />
    <Tab.Screen name="EmployeeHours" component={MyHours} />
    <Tab.Screen name="EmployeeCompany" component={EmployeeCompany} />
    <Tab.Screen name="EmployeeProfile" component={EmployeeProfile} />
  </Tab.Navigator>
);

export default EmployeeNavigator;

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.lightBlueBorder,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingTop: 6,
  },
  indicator: {
    width: 56,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicatorOn: {backgroundColor: Colors.blueBg200},
  label: {fontFamily: Fonts.fontMedium, fontSize: RFPercentage(1.45)},
});
