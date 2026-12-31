import {
  Image,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import React from 'react';
import {Fonts, IMAGES, Colors, Icons} from '../../../constants/Themes';
import {RFPercentage} from 'react-native-responsive-fontsize';
import SelectionButton from '../../../components/SelectionButton';
import HeaderComponent from '../../../components/HeaderComponent';
import {useDispatch} from 'react-redux';
import {setUserFlow} from '../../../redux/Actions';
import {TouchableOpacity} from 'react-native';

const UserSelection: React.FC = ({navigation}: any) => {
  const dispatch = useDispatch();

  const handleNext = () => {
    dispatch(setUserFlow('Customer'));
    navigation.navigate('SignUp');
  };

  const handleNext2 = () => {
    dispatch(setUserFlow('Cleaner'));
    navigation.navigate('SignUp');
  };

  // Team Time Clock: employees sign up, then join their company with a code.
  const handleEmployee = () => {
    dispatch(setUserFlow('Employee'));
    navigation.navigate('SignUp');
  };
  const handleGuest = () => {
    dispatch(setUserFlow('Guest'));
    navigation.reset({
      index: 0,
      routes: [{name: 'Home'}],
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar
        barStyle={'dark-content'}
        translucent
        backgroundColor="transparent"
      />
      <View style={styles.container}>
        <HeaderComponent />
        <View style={styles.titleContainer}>
          <Text style={styles.title}>Register Yourself As</Text>
        </View>
         <View style={styles.descriptionContainer}>
          <Text style={styles.description}>
            Let us know how you would like to register yourself!
          </Text>
        </View>
        <View style={styles.selectionContainer}>
          <SelectionButton
            title="Customer / Get Cleaning Service"
            onPress={handleNext}
            icon={Icons.customer}
          />
        </View>
        <View
          style={[styles.selectionContainer, {marginTop: RFPercentage(2.5)}]}>
          <SelectionButton
            title="Business Owner / Cleaner"
            onPress={handleNext2}
            icon={Icons.owner}
          />
        </View>
        <View
          style={[styles.selectionContainer, {marginTop: RFPercentage(2.5)}]}>
          <SelectionButton
            title="Employee / Join My Team"
            onPress={handleEmployee}
            icon={Icons.employee}
          />
        </View>

        {/* Continue as Guest Button */}
        <View style={styles.guestContainer}>
          <TouchableOpacity onPress={handleGuest} activeOpacity={0.8}>
            <Text style={styles.guestText}>Continue as Guest</Text>
          </TouchableOpacity>
        </View>


        <View style={styles.buttonInnerContainer}>
          <Text style={styles.bottomText}>Already have an account?</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => navigation.navigate('SignIn')}>
            <Text style={styles.signIn}>SignIn</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.imageContainer}>
        <Image
          source={IMAGES.stars}
          resizeMode="contain"
          style={styles.image}
        />
      </View>
    </SafeAreaView>
  );
};

export default UserSelection;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    backgroundColor: Colors.background,
    marginTop:Platform.OS === "android" ? RFPercentage(5) : 0
  },
  titleContainer: {
    marginTop: RFPercentage(5),
    alignSelf: 'center',
    width: '90%',
    justifyContent: 'center',
  },
  title: {
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.6),
    textAlign: 'center',
  },
  selectionContainer: {
    marginTop: RFPercentage(5),
    width: '90%',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  descriptionContainer: {
    marginTop: RFPercentage(2),
    width: '90%',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  description: {
    color: Colors.primaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.9),
    textAlign: 'center',
    width: '80%',
  },
  guestContainer: {
    marginTop: RFPercentage(2.5),
    alignItems: 'center',
  },
  guestText: {
    color: Colors.gradient1,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.1),
    textDecorationLine: 'underline',
  },
  imageContainer: {
    position: 'absolute',
    bottom: RFPercentage(14),
    right: RFPercentage(1.5),
  },
  image: {
    width: RFPercentage(8),
    height: RFPercentage(8),
  },
  buttonInnerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: RFPercentage(4),
    alignSelf:'center'
  },
  bottomText: {
    color: Colors.secondaryText,
    fontSize: RFPercentage(1.8),
    fontFamily: Fonts.fontRegular,
  },
  signIn: {
    color: Colors.gradient1,
    fontSize: RFPercentage(1.8),
    fontFamily: Fonts.fontMedium,
    left: 3,
  },
});
