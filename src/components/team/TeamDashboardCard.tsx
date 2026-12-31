import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import auth from '@react-native-firebase/auth';
import {useIsFocused, useNavigation} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useTeam} from '../../hooks/useTeam';

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/** Dashboard entry to the Team screen; same look as the Invoice earnings row. */
export const TeamDashboardCard = () => {
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  // Listen only while the Dashboard is on screen.
  const team = useTeam(focused ? auth().currentUser?.uid ?? null : null);
  const employees = team.employees.length;
  const invites = team.invites.length;
  const hasTeam = employees > 0 || invites > 0;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Team"
      activeOpacity={0.85}
      onPress={() => navigation.navigate('Team')}
      style={styles.card}>
      <View style={styles.icon}>
        <Icon name="account-group" size={20} color={Colors.gradient1} />
      </View>
      <View style={styles.grow}>
        <Text style={styles.label}>Team</Text>
        {team.loading ? (
          <ActivityIndicator
            size="small"
            color={Colors.gradient1}
            style={styles.loader}
          />
        ) : hasTeam ? (
          <>
            <Text style={styles.value}>{plural(employees, 'employee')}</Text>
            <Text style={styles.sub} numberOfLines={1}>
              {invites
                ? `${plural(invites, 'invite')} waiting to join`
                : 'Manage your team'}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>Add your employees</Text>
            <Text style={styles.sub} numberOfLines={2}>
              They clock in and out from their own phone.
            </Text>
          </>
        )}
      </View>
      <Icon name="chevron-right" size={20} color={Colors.gray400} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    borderRadius: 14,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.blueBg200,
  },
  grow: {flex: 1, minWidth: 0},
  label: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  value: {fontFamily: Fonts.fontBold, fontSize: 18, color: Colors.slateText},
  title: {fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.slateText},
  sub: {
    fontFamily: Fonts.fontRegular,
    fontSize: 11.5,
    color: Colors.secondaryText,
  },
  loader: {alignSelf: 'flex-start', marginTop: 6},
});
