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

// Route names are unique app-wide: the employee guard (utils/employeeRoute.ts)
// checks the focused route's name, and the Customer app already has "Profile".
export type EmployeeTabParamList = {
  EmployeeClock: undefined;
  EmployeeHours: undefined;
  EmployeeProfile: undefined;
};

const TABS: Record<
  keyof EmployeeTabParamList,
  {label: string; icons: [string, string]}
> = {
  EmployeeClock: {
    label: 'Clock',
    icons: ['clock-time-four', 'clock-time-four-outline'],
  },
  EmployeeHours: {
    label: 'My Hours',
    icons: ['calendar-clock', 'calendar-clock-outline'],
  },
  EmployeeProfile: {
    label: 'Profile',
    icons: ['account-circle', 'account-circle-outline'],
  },
};

const Tab = createBottomTabNavigator<EmployeeTabParamList>();

/** Same look as the cleaner tab bar: slate bar, brand blue for the active tab. */
const EmployeeTabBar = ({state, navigation}: BottomTabBarProps) => {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        s.bar,
        {height: RFPercentage(8.5) + insets.bottom, paddingBottom: insets.bottom},
      ]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const tab = TABS[route.name as keyof EmployeeTabParamList];
        const color = focused ? Colors.gradient2 : Colors.secondaryText;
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
            <MaterialCommunityIcons
              name={tab.icons[focused ? 0 : 1]}
              size={24}
              color={color}
            />
            <Text style={[s.label, {color}]} numberOfLines={1}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const renderTabBar = (props: BottomTabBarProps) => <EmployeeTabBar {...props} />;

/** The Employee app: Clock · My Hours · Profile (Team Time Clock). */
const EmployeeNavigator = () => (
  <Tab.Navigator
    tabBar={renderTabBar}
    initialRouteName="EmployeeClock"
    screenOptions={{headerShown: false, tabBarHideOnKeyboard: true}}>
    <Tab.Screen name="EmployeeClock" component={EmployeeClock} />
    <Tab.Screen name="EmployeeHours" component={MyHours} />
    <Tab.Screen name="EmployeeProfile" component={EmployeeProfile} />
  </Tab.Navigator>
);

export default EmployeeNavigator;

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(241, 245, 249, 1)',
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
  label: {fontFamily: Fonts.fontMedium, fontSize: RFPercentage(1.5)},
});
