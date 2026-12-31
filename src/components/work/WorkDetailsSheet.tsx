import React, {useEffect, useState} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Colors, Fonts} from '../../constants/Themes';
import {WORK_DETAILS_MAX} from '../../../functions/src/workSessions/model';
import {WorkButton} from './WorkUI';

type Props = {
  visible: boolean;
  /** clockOut: asked when clocking out (optional, with Skip). edit: change saved details. */
  mode: 'clockOut' | 'edit';
  initial?: string;
  busy?: boolean;
  onSave(details: string): void;
  /** clockOut only: clock out without details. */
  onSkip?(): void;
  onClose(): void;
};

/** "What did you work on?" — shared by the Clock screen and My Hours. */
export const WorkDetailsSheet = ({
  visible,
  mode,
  initial = '',
  busy = false,
  onSave,
  onSkip,
  onClose,
}: Props) => {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(initial);
  useEffect(() => {
    if (visible) {
      setText(initial);
    }
  }, [visible, initial]);
  const trimmed = text.trim();
  const clockOut = mode === 'clockOut';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={busy ? undefined : onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.overlay}>
        <TouchableWithoutFeedback onPress={busy ? undefined : onClose}>
          <View style={s.backdrop} />
        </TouchableWithoutFeedback>
        <View
          style={[s.sheet, {paddingBottom: Math.max(insets.bottom, 16) + 8}]}>
          <View style={s.handle} />
          <View style={s.header}>
            <View style={s.grow}>
              <Text style={s.title}>
                {clockOut ? 'What did you work on?' : 'Work details'}
              </Text>
              <Text style={s.subtitle}>
                {clockOut ? 'Optional · ' : ''}Your manager sees this with your
                hours.
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close"
              disabled={busy}
              onPress={onClose}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              style={s.close}>
              <MaterialCommunityIcons
                name="close"
                size={18}
                color={Colors.secondaryText}
              />
            </TouchableOpacity>
          </View>
          <TextInput
            accessibilityLabel="Work details"
            value={text}
            onChangeText={setText}
            editable={!busy}
            autoFocus
            multiline
            maxLength={WORK_DETAILS_MAX}
            placeholder="e.g. Deep clean at 42 Oak St: kitchen, 2 bathrooms, windows"
            placeholderTextColor={Colors.gray400}
            textAlignVertical="top"
            style={s.input}
          />
          <Text style={s.counter}>
            {text.length}/{WORK_DETAILS_MAX}
          </Text>
          <View style={s.actions}>
            {clockOut ? (
              <>
                <WorkButton
                  variant="danger"
                  icon="stop-circle-outline"
                  label="Save & clock out"
                  busy={busy}
                  disabled={busy || !trimmed}
                  onPress={() => onSave(trimmed)}
                />
                <WorkButton
                  variant="ghost"
                  label="Skip and clock out"
                  disabled={busy}
                  onPress={() => onSkip?.()}
                />
              </>
            ) : (
              <WorkButton
                label="Save details"
                busy={busy}
                disabled={busy || trimmed === initial.trim()}
                onPress={() => onSave(trimmed)}
              />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const s = StyleSheet.create({
  overlay: {flex: 1, justifyContent: 'flex-end'},
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.gray300,
    marginBottom: 4,
  },
  header: {flexDirection: 'row', alignItems: 'flex-start', gap: 12},
  grow: {flex: 1, minWidth: 0},
  title: {fontFamily: Fonts.semiBold, fontSize: 18, color: Colors.slateText},
  subtitle: {
    marginTop: 2,
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.slate100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    minHeight: 112,
    maxHeight: 180,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: Fonts.fontRegular,
    fontSize: 15,
    lineHeight: 21,
    color: Colors.slateText,
    backgroundColor: Colors.white,
  },
  counter: {
    alignSelf: 'flex-end',
    marginTop: -6,
    fontFamily: Fonts.fontRegular,
    fontSize: 12,
    color: Colors.gray400,
  },
  actions: {gap: 8},
});
