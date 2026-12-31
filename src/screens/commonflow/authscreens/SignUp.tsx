import {
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
  Platform,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Keyboard,
  TextInput,
  Dimensions,
} from 'react-native';
import React, {useEffect, useState} from 'react';
import {Fonts, IMAGES, Colors} from '../../../constants/Themes';
import {RFPercentage} from 'react-native-responsive-fontsize';
import GradientButton from '../../../components/GradientButton';
import ImagePicker from 'react-native-image-crop-picker';
import {useSelector} from 'react-redux';
import * as yup from 'yup';
import {Formik} from 'formik';
import auth from '@react-native-firebase/auth';
import storage from '@react-native-firebase/storage';
import {Image as CompressorImage} from 'react-native-compressor';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import messaging from '@react-native-firebase/messaging';
import {showToast} from '../../../utils/ToastMessage';
import firestore from '@react-native-firebase/firestore';
import Group from '../../../assets/svg/Group';
import Backarrow from '../../../assets/svg/Backarrow';
import BlueStars from '../../../assets/svg/BlueStars';
import {SafeAreaView} from 'react-native-safe-area-context';
import {KeyboardAwareScrollView} from 'react-native-keyboard-aware-scroll-view';
import {useSoftInputAdjustNothing} from '../../../hooks/useSoftInputMode';
import CleanerTermsSheet from '../../../components/CleanerTermsSheet';
import GalleryPermissionSheet from '../../../components/GalleryPermissionSheet';
import {isGalleryPermissionError} from '../../../utils/imagePickerErrors';
import CityStateField from '../../../components/CityStateField';
import {
  isValidServiceArea,
  ServiceArea,
  syncRequiredProfileMirror,
  US_PHONE_PATTERN,
} from '../../../utils/cleanerProfile';

const {width: screenWidth} = Dimensions.get('window');

const EmptyComponent = () => null;

const isRenderableComponent = (candidate: any) =>
  typeof candidate === 'function' ||
  !!(candidate && typeof candidate === 'object' && candidate.$$typeof);

const resolveSvgComponent = (moduleRef: any) => {
  let current = moduleRef;

  for (let i = 0; i < 5; i += 1) {
    if (isRenderableComponent(current)) {
      return current;
    }

    if (current && typeof current === 'object' && 'default' in current) {
      current = current.default;
      continue;
    }

    break;
  }

  return EmptyComponent;
};

const GroupComponent = resolveSvgComponent(Group);
const BackarrowComponent = resolveSvgComponent(Backarrow);
const BlueStarsComponent = resolveSvgComponent(BlueStars);
const starsImage = require('../../../assets/images/Starsss.webp');

const SignUp: React.FC = ({navigation}: any) => {
  const [selected, setSelected] = useState<boolean>(false);
  const [img, setImg] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState<boolean>(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const userFlow = useSelector((state: any) => state.userFlow);

  // The membership terms describe the Premium subscription, the job list and
  // the invoicing tools — all cleaner-only, so customers never see them.
  const isCleaner = userFlow?.userFlow === 'Cleaner';
  // Employees use the customer-style form (no business fields, no paywall)
  // but give their real name, because their manager sees it on their hours.
  const isEmployee = userFlow?.userFlow === 'Employee';
  const [termsSheetVisible, setTermsSheetVisible] = useState(false);
  const [showGalleryPermissionSheet, setShowGalleryPermissionSheet] =
    useState(false);

  useSoftInputAdjustNothing();

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, event => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Cleaners must provide business name, phone and service location up front:
  // together with an active subscription that is the whole visibility rule
  // (utils/cleanerProfile.ts). Customers keep the original optional phone.
  const validationSchema = yup.object({
    name: yup
      .string()
      .trim()
      .required(
        isCleaner
          ? 'Service / business name is required'
          : isEmployee
          ? 'Your full name is required'
          : 'Username is required',
      ),
    email: yup.string().email('Invalid email').required('Email is required'),
    phone: isCleaner
      ? yup
          .string()
          .required('Phone number is required')
          .matches(
            US_PHONE_PATTERN,
            'Enter a valid US phone number (e.g. +1-321-659-6898)',
          )
      : yup
          .string()
          .nullable()
          .notRequired()
          .matches(
            US_PHONE_PATTERN,
            'Enter a valid US phone number (e.g. +1-321-659-6898)',
          )
          .test(
            'optional-phone',
            'Enter a valid US phone number',
            value => !value || US_PHONE_PATTERN.test(value),
          ),
    serviceArea: yup
      .mixed<ServiceArea>()
      .nullable()
      .test(
        'service-area',
        'Select your service city from the list',
        value => !isCleaner || isValidServiceArea(value as ServiceArea | null),
      ),
    password: yup
      .string()
      .min(6, 'Password must be at least 6 characters long')
      .required('Password is required'),
    confirmPassword: yup
      .string()
      .oneOf([yup.ref('password')], 'Passwords must match')
      .required('Passwords must match'),
  });

  const uploadImg = () => {
    ImagePicker.openPicker({
      width: 1000,
      height: 1000,
      cropping: true,
    })
      .then(image => {
        setImg(image);
      })
      .catch((error: any) => {
        if (isGalleryPermissionError(error)) {
          setShowGalleryPermissionSheet(true);
        }
      });
  };

  const getSignupErrorMessage = (errorCode: any) => {
    switch (errorCode) {
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please sign in instead.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters long.';
      case 'auth/network-request-failed':
        return 'Network error. Please check your internet connection.';
      case 'auth/operation-not-allowed':
        return 'Email/password accounts are not enabled.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please try again later.';
      default:
        return 'Something went wrong while creating your account.';
    }
  };

  const handleSignUp = async (values: any) => {
    if (!selected) {
      showToast({
        type: 'info',
        title: 'Terms & Conditions',
        message: 'Please accept terms and conditions in order to proceed',
      });
      return;
    }

    setLoading(true);
    const normalizedEmail = values.email.toLowerCase();

    try {
      const userCredential = await auth().createUserWithEmailAndPassword(
        normalizedEmail,
        values.password,
      );
      const user = userCredential.user;

      let profileUrl = '';

      if (img) {
        const compressedImage = await CompressorImage.compress(img?.path, {
          compressionMethod: 'manual',
          maxWidth: 1000,
          quality: 0.8,
        });
        const reference = storage().ref(
          `profileImages/profile_${user.uid}.jpg`,
        );
        await reference.putFile(compressedImage);
        profileUrl = await reference.getDownloadURL();
      }

      await messaging().requestPermission();
      await messaging().registerDeviceForRemoteMessages();
      const fcmToken = await messaging().getToken();
      const userData = {
        name: values.name.trim(),
        email: normalizedEmail,
        phone: values.phone || null,
        uid: user.uid,
        profile: profileUrl || null,
        fcmToken: fcmToken || null,
        createdAt: new Date(),
        admin: false,
        role: userFlow?.userFlow,
        ...(userFlow?.userFlow === 'Cleaner' && {
          subscription: false,
          subscriptionId: null,
          cancelSubscription: false,
          serviceLocation: values.serviceArea,
          requiredProfileUpdatedAt: Date.now(),
        }),
      };

      await firestore().collection('Users').doc(user.uid).set(userData);

      // Create the cleaner's listing now (hidden until they subscribe) so the
      // payment webhooks have a document to stamp `visibleUntil` on. A failure
      // here is healed by syncRequiredProfileMirror on Dashboard focus.
      if (userFlow?.userFlow === 'Cleaner') {
        try {
          await syncRequiredProfileMirror(user.uid, userData);
        } catch (mirrorError) {
          console.log('[SignUp] listing mirror write failed:', mirrorError);
        }
      }
      await AsyncStorage.setItem('email', normalizedEmail);
      await AsyncStorage.setItem('password', values.password);
      await AsyncStorage.setItem('role', userFlow?.userFlow);

      showToast({
        type: 'success',
        title: 'Sign Up',
        message: 'Signed Up successfully',
      });

      if (isEmployee) {
        // Nothing else to set up: the employee joins a company with a code.
        navigation.reset({index: 0, routes: [{name: 'JoinCompany'}]});
        return;
      }
      // A brand-new cleaner has not accepted the instructions yet, so they
      // always start there — the paywall comes after.
      navigation.navigate(
        userFlow?.userFlow === 'Customer' ? 'Home' : 'CleanerInstructions',
      );
    } catch (error: any) {
      showToast({
        type: 'error',
        title: 'Sign Up Failed',
        message: getSignupErrorMessage(error.code),
      });
    } finally {
      setLoading(false);
    }
  };

  const formatPhoneNumber = (raw: string = ''): string => {
    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('1')) digits = digits.slice(1);
    if (digits.startsWith('0')) digits = digits.slice(1);
    digits = digits.slice(-10);

    if (digits.length < 10) return `+1-${digits}`;

    const area = digits.slice(0, 3);
    const prefix = digits.slice(3, 6);
    const line = digits.slice(6, 10);
    return `+1-${area}-${prefix}-${line}`;
  };

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <StatusBar
          barStyle={'light-content'}
          translucent
          backgroundColor="transparent"
        />
        <View style={styles.container}>
          <View style={styles.topSection}>
            <View style={styles.topPattern}>
              <GroupComponent
                width={screenWidth + RFPercentage(10)}
                height={RFPercentage(26)}
                style={styles.groupSvg}
              />
            </View>

            <View style={styles.topStarContainer} pointerEvents="none">
              <Image
                source={starsImage}
                resizeMode="contain"
                style={styles.topStar}
              />
            </View>

            <Image source={IMAGES.logo} resizeMode="contain" style={styles.logo} />
          </View>

          <View style={styles.formSheet}>
            <KeyboardAwareScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="none"
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.formScrollContent,
                keyboardHeight > 0 && {
                  paddingBottom: keyboardHeight + RFPercentage(6),
                },
              ]}
              enableOnAndroid
              extraHeight={Platform.OS === 'ios' ? 60 : 24}
              extraScrollHeight={Platform.OS === 'ios' ? 18 : 8}
              keyboardOpeningTime={0}>
              <View style={styles.formHeaderRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.backButton}
                  onPress={() =>
                    navigation.canGoBack()
                      ? navigation.goBack()
                      : navigation.navigate('UserSelection')
                  }>
                  <BackarrowComponent
                    width={RFPercentage(2)}
                    height={RFPercentage(2)}
                  />
                </TouchableOpacity>

                <Text style={styles.heading}>Sign Up</Text>
              </View>

              <Formik
                initialValues={{
                  name: '',
                  email: '',
                  phone: '',
                  password: '',
                  confirmPassword: '',
                  serviceArea: null as ServiceArea | null,
                }}
                validationSchema={validationSchema}
                onSubmit={values => handleSignUp(values)}>
                {({
                  handleChange,
                  handleBlur,
                  handleSubmit,
                  values,
                  errors,
                  touched,
                  setFieldValue,
                  setFieldTouched,
                }) => (
                  <>
                    <View style={styles.fieldContainer}>
                      <View
                        style={[
                          styles.inputContainer,
                          touched.name && errors.name && styles.inputError,
                        ]}>
                        <TextInput
                          placeholder={
                            isCleaner
                              ? 'Service / Business Name'
                              : isEmployee
                              ? 'Your Full Name'
                              : 'Username'
                          }
                          placeholderTextColor={Colors.placeholderColor}
                          onChangeText={handleChange('name')}
                          onBlur={handleBlur('name')}
                          value={values.name}
                          autoCapitalize="words"
                          style={styles.inputText}
                        />
                      </View>
                      {touched.name && errors.name ? (
                        <Text style={styles.errorText}>{errors.name}</Text>
                      ) : isEmployee ? (
                        <Text style={[styles.fieldHint, styles.nameHint]}>
                          Your manager sees this name on your hours.
                        </Text>
                      ) : null}

                      <View
                        style={[
                          styles.inputContainer,
                          styles.inputGap,
                          touched.email && errors.email && styles.inputError,
                        ]}>
                        <TextInput
                          placeholder="Email"
                          placeholderTextColor={Colors.placeholderColor}
                          onChangeText={handleChange('email')}
                          onBlur={handleBlur('email')}
                          value={values.email}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="email-address"
                          style={styles.inputText}
                        />
                      </View>
                      {touched.email && errors.email ? (
                        <Text style={styles.errorText}>{errors.email}</Text>
                      ) : null}

                      <View
                        style={[
                          styles.inputContainer,
                          styles.inputGap,
                          touched.password && errors.password && styles.inputError,
                        ]}>
                        <View style={styles.passwordRow}>
                          <TextInput
                            placeholder="Password"
                            placeholderTextColor={Colors.placeholderColor}
                            onChangeText={handleChange('password')}
                            onBlur={handleBlur('password')}
                            value={values.password}
                            autoCapitalize="none"
                            autoCorrect={false}
                            secureTextEntry={!showPassword}
                            style={[styles.inputText, styles.passwordInput]}
                          />
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => setShowPassword(!showPassword)}
                            style={styles.passwordToggle}>
                            <Ionicons
                              name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                              size={RFPercentage(2.1)}
                              color={Colors.secondaryText}
                            />
                          </TouchableOpacity>
                        </View>
                      </View>
                      {touched.password && errors.password ? (
                        <Text style={styles.errorText}>{errors.password}</Text>
                      ) : null}

                      <View
                        style={[
                          styles.inputContainer,
                          styles.inputGap,
                          touched.confirmPassword &&
                            errors.confirmPassword &&
                            styles.inputError,
                        ]}>
                        <View style={styles.passwordRow}>
                          <TextInput
                            placeholder="Confirm Password"
                            placeholderTextColor={Colors.placeholderColor}
                            onChangeText={handleChange('confirmPassword')}
                            onBlur={handleBlur('confirmPassword')}
                            value={values.confirmPassword}
                            autoCapitalize="none"
                            autoCorrect={false}
                            secureTextEntry={!showConfirmPassword}
                            style={[styles.inputText, styles.passwordInput]}
                          />
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() =>
                              setShowConfirmPassword(!showConfirmPassword)
                            }
                            style={styles.passwordToggle}>
                            <Ionicons
                              name={
                                showConfirmPassword
                                  ? 'eye-outline'
                                  : 'eye-off-outline'
                              }
                              size={RFPercentage(2.1)}
                              color={Colors.secondaryText}
                            />
                          </TouchableOpacity>
                        </View>
                      </View>
                      {touched.confirmPassword && errors.confirmPassword ? (
                        <Text style={styles.errorText}>
                          {errors.confirmPassword}
                        </Text>
                      ) : null}

                      <View
                        style={[
                          styles.inputContainer,
                          styles.inputGap,
                          touched.phone && errors.phone && styles.inputError,
                        ]}>
                        <TextInput
                          placeholder={
                            isCleaner ? 'Phone Number' : 'Phone Number (optional)'
                          }
                          placeholderTextColor={Colors.placeholderColor}
                          onChangeText={text => {
                            const formatted = formatPhoneNumber(text);
                            handleChange('phone')(formatted);
                          }}
                          onBlur={handleBlur('phone')}
                          value={values.phone}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="phone-pad"
                          maxLength={15}
                          style={styles.inputText}
                        />
                      </View>
                      {touched.phone &&
                      errors.phone &&
                      (isCleaner || values.phone !== '') ? (
                        <Text style={styles.errorText}>{errors.phone}</Text>
                      ) : null}

                      {isCleaner ? (
                        <View style={styles.inputGap}>
                          <Text style={styles.fieldLabel}>
                            Where do you offer your services?
                          </Text>
                          <Text style={styles.fieldHint}>
                            Customers near this city will find you.
                          </Text>
                          <CityStateField
                            value={values.serviceArea}
                            onChange={area => {
                              setFieldValue('serviceArea', area, true);
                              if (area) setFieldTouched('serviceArea', true, false);
                            }}
                            error={
                              touched.serviceArea && errors.serviceArea
                                ? String(errors.serviceArea)
                                : null
                            }
                            inputContainerStyle={styles.inputContainer}
                            inputTextStyle={styles.inputText}
                          />
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.termsRow}>
                      
                      {isCleaner ? (
                        <View style={styles.termsTouchable}>
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => setSelected(!selected)}
                            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                            style={styles.termsToggle}>
                            <View
                              style={[
                                styles.checkboxCircle,
                                selected && styles.checkboxCircleActive,
                              ]}>
                              {selected ? (
                                <View style={styles.checkboxInner} />
                              ) : null}
                            </View>
                            <Text style={styles.termsText}>I agree to</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => setTermsSheetVisible(true)}
                            hitSlop={{top: 8, bottom: 8, left: 4, right: 8}}>
                            <Text style={[styles.termsText, styles.termsLink]}>
                              Terms And Conditions
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => setSelected(!selected)}
                          style={styles.termsTouchable}>
                          <View
                            style={[
                              styles.checkboxCircle,
                              selected && styles.checkboxCircleActive,
                            ]}>
                            {selected ? (
                              <View style={styles.checkboxInner} />
                            ) : null}
                          </View>
                          <Text style={styles.termsText}>
                            I agree to terms and conditions
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.buttonContainer}>
                      <GradientButton
                        title="Sign Up"
                        onPress={() => handleSubmit()}
                        loading={loading}
                        disabled={loading}
                        style={styles.signUpButton}
                        textStyle={styles.signUpButtonText}
                      />

                      <View style={styles.bottomContainer}>
                        <Text style={styles.bottomText}>
                          Already have an account?
                        </Text>
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => navigation.navigate('SignIn')}>
                          <Text style={styles.loginText}>Login</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </>
                )}
              </Formik>
            </KeyboardAwareScrollView>
          </View>

          <View style={styles.starContainer} pointerEvents="none">
            <BlueStarsComponent style={styles.star} />
          </View>

          {isCleaner && (
            <CleanerTermsSheet
              visible={termsSheetVisible}
              onClose={() => setTermsSheetVisible(false)}
            />
          )}

          <GalleryPermissionSheet
            visible={showGalleryPermissionSheet}
            onClose={() => setShowGalleryPermissionSheet(false)}
          />
        </View>
      </SafeAreaView>
    </TouchableWithoutFeedback>
  );
};

export default SignUp;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#407BFF',
  },
  container: {
    flex: 1,
    backgroundColor: '#407BFF',
  },
  topSection: {
    height: RFPercentage(25.5),
    backgroundColor: '#407BFF',
    borderBottomLeftRadius: RFPercentage(4),
    borderBottomRightRadius: RFPercentage(4),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topPattern: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.06,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  groupSvg: {
    marginTop: RFPercentage(-3),
  },
  logo: {
    width: RFPercentage(22.5),
    height: RFPercentage(8),
    marginTop: RFPercentage(-7.5),
    tintColor: Colors.white,
  },
  formSheet: {
    flex: 1,
    marginTop: RFPercentage(-7),
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RFPercentage(4),
    borderTopRightRadius: RFPercentage(4),
    paddingTop: RFPercentage(2.4),
    paddingHorizontal: RFPercentage(2.4),
  },
  formScrollContent: {
    flexGrow: 1,
    paddingBottom: RFPercentage(5),
  },
  formHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: RFPercentage(2.2),
  },
  backButton: {
    width: RFPercentage(4.2),
    height: RFPercentage(4.2),
    borderRadius: RFPercentage(2.7),
    backgroundColor: 'rgba(160, 160, 160, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: RFPercentage(1.8),
  },
  heading: {
    color: '#1E1E1E',
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(2.05),
    marginLeft: RFPercentage(-0.25),
  },
  fieldContainer: {
    marginTop: RFPercentage(0.6),
  },
  inputContainer: {
    height: RFPercentage(7),
    borderWidth: RFPercentage(0.14),
    borderColor: '#E5E7EB',
    borderRadius: RFPercentage(2.1),
    paddingHorizontal: RFPercentage(2.2),
    backgroundColor: Colors.white,
    justifyContent: 'center',
  },
  inputText: {
    fontSize: RFPercentage(1.8),
    fontFamily: Fonts.fontRegular,
    color: Colors.inputTextColor,
    paddingVertical: 0,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  passwordInput: {
    flex: 1,
  },
  passwordToggle: {
    marginLeft: RFPercentage(1),
    paddingVertical: RFPercentage(0.3),
  },
  inputGap: {
    marginTop: RFPercentage(1.8),
  },
  inputError: {
    borderColor: Colors.error,
  },
  fieldLabel: {
    fontSize: RFPercentage(1.75),
    fontFamily: Fonts.fontMedium,
    color: Colors.gray800,
    marginLeft: RFPercentage(0.45),
  },
  nameHint: {
    marginTop: RFPercentage(0.6),
    marginBottom: 0,
  },
  fieldHint: {
    fontSize: RFPercentage(1.5),
    fontFamily: Fonts.fontRegular,
    color: Colors.secondaryText,
    marginLeft: RFPercentage(0.45),
    marginBottom: RFPercentage(0.9),
  },
  errorText: {
    color: Colors.error,
    fontSize: RFPercentage(1.5),
    fontFamily: Fonts.fontRegular,
    marginTop: RFPercentage(0.55),
    marginLeft: RFPercentage(0.45),
  },
  termsRow: {
    marginTop: RFPercentage(2.1),
  },
  termsTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  termsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  termsLink: {
    color: Colors.gradient1,
    textDecorationLine: 'underline',
    fontFamily: Fonts.fontMedium,
  },
  checkboxCircle: {
    width: RFPercentage(2),
    height: RFPercentage(2),
    borderRadius: RFPercentage(1.5),
    borderWidth: RFPercentage(0.1),
    borderColor: '#6B7280',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxCircleActive: {
    borderColor: Colors.gradient1,
  },
  checkboxInner: {
    width: RFPercentage(1.45),
    height: RFPercentage(1.45),
    borderRadius: RFPercentage(0.8),
    backgroundColor: Colors.gradient1,
  },
  termsText: {
    fontSize: RFPercentage(1.6),
    color: '#6B7280',
    marginLeft: RFPercentage(0.7),
    fontFamily: Fonts.fontRegular,
  },
  buttonContainer: {
    marginTop: RFPercentage(4),
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  signUpButton: {
    width: '100%',
    height: RFPercentage(6.2),
    borderRadius: RFPercentage(100),
  },
  signUpButtonText: {
    fontSize: RFPercentage(2),
    fontFamily: Fonts.fontMedium,
  },
  bottomContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: RFPercentage(3),
    justifyContent: 'center',
  },
  bottomText: {
    color: Colors.secondaryText,
    fontSize: RFPercentage(1.6),
    fontFamily: Fonts.fontRegular,
  },
  loginText: {
    color: Colors.gradient1,
    fontSize: RFPercentage(1.6),
    fontFamily: Fonts.fontMedium,
    marginLeft: RFPercentage(0.55),
  },
  topStarContainer: {
    position: 'absolute',
    left: RFPercentage(1.4),
    top: RFPercentage(0),
    zIndex: 1,
  },
  topStar: {
    width: RFPercentage(7.5),
    height: RFPercentage(7.5),
  },
  starContainer: {
    position: 'absolute',
    right: RFPercentage(0.9),
    bottom: RFPercentage(2),
    opacity: 0.18,
  },
  star: {
    width: RFPercentage(9),
    height: RFPercentage(9),
  },
});