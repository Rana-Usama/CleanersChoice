import React, {useRef, useState} from 'react';
import {StyleSheet, Text, TextInput, View} from 'react-native';
import auth from '@react-native-firebase/auth';
import {Colors, Fonts} from '../../../constants/Themes';
import {WorkRecordLayout} from '../../../components/work/WorkRecordLayout';
import {WorkButton} from '../../../components/work/WorkUI';
import {workStyles as s} from '../../../components/work/workTheme';
import {
  createInvite,
  createTeamRequestId,
  getCompanyName,
  TeamServiceError,
} from '../../../services/teamService';
import {
  formatInviteCode,
  normalizeOptionalEmail,
  normalizeOptionalPhone,
  normalizePersonName,
} from '../../../types/team';
import type {CompanyInvite} from '../../../types/team';
import {inviteExpiryLabel, shareInvite} from '../../../utils/teamInvite';

type Field = 'name' | 'phone' | 'email';

const validate = (
  values: Record<Field, string>,
): Partial<Record<Field, string>> => {
  const errors: Partial<Record<Field, string>> = {};
  if (!normalizePersonName(values.name)) {
    errors.name = "Enter the employee's name.";
  }
  if (normalizeOptionalPhone(values.phone) === undefined) {
    errors.phone = 'Enter a valid phone number or leave it empty.';
  }
  if (normalizeOptionalEmail(values.email) === undefined) {
    errors.email = 'Enter a valid email or leave it empty.';
  }
  return errors;
};

/** Sheet: name (+ optional phone/email) → invite code → share. */
const AddEmployee = ({navigation}: any) => {
  const ownerId = auth().currentUser?.uid;
  const [values, setValues] = useState<Record<Field, string>>({
    name: '',
    phone: '',
    email: '',
  });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState<CompanyInvite | null>(null);
  const [companyName, setCompanyName] = useState('our team');
  // Same id for retries of the same form; a fresh one once the form changes.
  const requestId = useRef('');
  if (!requestId.current) {
    requestId.current = createTeamRequestId();
  }
  const errors = validate(values);
  const valid = !Object.keys(errors).length;

  const change = (field: Field) => (text: string) => {
    setValues(current => ({...current, [field]: text}));
    if (error) {
      requestId.current = createTeamRequestId();
      setError('');
    }
  };

  const create = async () => {
    setTouched({name: true, phone: true, email: true});
    if (!valid || busy || !ownerId) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await createInvite({
        requestId: requestId.current,
        name: values.name,
        phone: values.phone || null,
        email: values.email || null,
      });
      setCompanyName((await getCompanyName(ownerId)) ?? 'our team');
      setInvite(created);
    } catch (failure) {
      setError(
        failure instanceof TeamServiceError
          ? failure.message
          : 'Could not create the invite. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const close = () => navigation.goBack();

  if (invite) {
    return (
      <WorkRecordLayout
        sheet
        title="Invite ready"
        subtitle={`Send this code to ${invite.name}.`}
        onBack={close}
        footer={
          <View style={a.footer}>
            <WorkButton
              label="Share invite"
              icon="share-variant"
              onPress={() => {
                shareInvite(invite, companyName);
              }}
            />
            <WorkButton label="Done" variant="ghost" onPress={close} />
          </View>
        }>
        <View style={a.codeCard}>
          <Text style={s.eyebrow}>Invite code</Text>
          <Text style={a.code} selectable>
            {formatInviteCode(invite.code)}
          </Text>
          <Text style={s.sml}>
            Works once · {inviteExpiryLabel(invite, Date.now())}
          </Text>
          {invite.email ? (
            <Text style={[s.sml, a.lockText]}>
              Only {invite.email} can use this code
            </Text>
          ) : null}
        </View>
        <View style={a.steps}>
          <Text style={s.navTitle}>
            What {invite.name.split(' ')[0]} does next
          </Text>
          <Text style={s.help}>
            1. Download CleanersChoice{'\n'}2. Sign up
            {invite.email ? ` with ${invite.email}` : ''} and choose “Employee /
            Join My Team”{'\n'}3. Enter this code
          </Text>
          <Text style={s.sml}>
            They appear under Employees once they join. You can find this code
            later on the Team screen.
          </Text>
        </View>
      </WorkRecordLayout>
    );
  }

  const field = (
    key: Field,
    label: string,
    props: React.ComponentProps<typeof TextInput>,
    hint?: string,
  ) => (
    <View style={a.group}>
      <Text style={a.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={values[key]}
        onChangeText={change(key)}
        onBlur={() => setTouched(current => ({...current, [key]: true}))}
        editable={!busy}
        placeholderTextColor={Colors.gray400}
        style={[a.input, touched[key] && !!errors[key] && a.inputError]}
        {...props}
      />
      {touched[key] && errors[key] ? (
        <Text style={a.fieldError}>{errors[key]}</Text>
      ) : hint ? (
        <Text style={s.sml}>{hint}</Text>
      ) : null}
    </View>
  );

  return (
    <WorkRecordLayout
      sheet
      title="Add employee"
      subtitle="They get a code to join your team."
      onBack={close}
      footer={
        <WorkButton
          label={busy ? 'Creating…' : 'Create invite'}
          icon="ticket-confirmation-outline"
          busy={busy}
          disabled={busy || (!valid && !!touched.name)}
          onPress={() => {
            create();
          }}
        />
      }>
      {field('name', 'Full name', {
        placeholder: 'e.g. Jessica Lee',
        autoCapitalize: 'words',
        autoComplete: 'name',
        maxLength: 60,
        returnKeyType: 'next',
      })}
      {field('phone', 'Phone (optional)', {
        placeholder: 'For your reference',
        keyboardType: 'phone-pad',
        maxLength: 20,
      })}
      {field(
        'email',
        'Email (optional)',
        {
          placeholder: 'name@email.com',
          keyboardType: 'email-address',
          autoCapitalize: 'none',
          autoCorrect: false,
          maxLength: 254,
        },
        'Locks the code to this person: they must sign up with this email to use it.',
      )}
      {error ? (
        <View style={[s.card, s.warnCard]}>
          <Text style={s.error}>{error}</Text>
        </View>
      ) : null}
    </WorkRecordLayout>
  );
};

export default AddEmployee;

const a = StyleSheet.create({
  group: {gap: 6},
  label: {
    fontFamily: Fonts.fontMedium,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: Fonts.fontRegular,
    fontSize: 14.5,
    color: Colors.slateText,
    backgroundColor: Colors.white,
  },
  inputError: {borderColor: Colors.red500},
  fieldError: {fontFamily: Fonts.fontRegular, fontSize: 12, color: '#B91C1C'},
  footer: {gap: 8},
  codeCard: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.gradient2,
    backgroundColor: Colors.blueBg200,
  },
  code: {
    fontFamily: Fonts.fontBold,
    fontSize: 32,
    letterSpacing: 4,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  steps: {gap: 6},
  lockText: {textAlign: 'center', paddingHorizontal: 12},
});
