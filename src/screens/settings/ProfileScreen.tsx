import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import {
  avatars,
  defaultProfile,
  discardProfilePhoto,
  normalizeProfile,
  pickProfilePhoto,
  profileLimits,
} from '../../services/preferences/localPreferences';
import type {
  LocalProfile,
  PhotoChange,
  PhotoDraft,
  PhotoPreview,
} from '../../services/preferences/localPreferences';
import ProfilePhotoCrop from './ProfilePhotoCrop';
import { usePreferences } from '../../services/preferences/PreferencesProvider';
import {
  DashboardHeading,
  DashboardPanel,
} from '../dashboard/components/DashboardPanel';
import { dashboardColors as c } from '../dashboard/dashboardTheme';
import {
  ProfileAvatar,
  SettingsPage,
  SettingAction,
  preferenceStyles as pBase,
} from './PreferencesLayout';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';
import { MotionEntrance, useGentleLayout } from '../../components/motion';

export default function ProfileScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'MyProfile'>) {
  const p = useThemedStyles(pBase);
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const transition = useGentleLayout();
  const { preferences, loading, loadError, retryPreferences, saveProfile } =
    usePreferences();
  const startEditing = useRef(route.params?.edit === true);
  const [draft, setDraft] = useState<LocalProfile | null>(null);
  useEffect(() => {
    if (loading || loadError || !startEditing.current) return;
    startEditing.current = false;
    setDraft({
      displayName: preferences.displayName,
      occupation: preferences.occupation,
      avatar: preferences.avatar,
    });
  }, [loading, loadError, preferences]);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);
  const [stagedPhoto, setStagedPhoto] = useState<PhotoDraft | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const photoFiles = useRef<{ preview?: string; staged?: string }>({});
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const files = photoFiles.current;
    return () => {
      active.current = false;
      if (files.preview)
        void discardProfilePhoto(files.preview).catch(() => undefined);
      if (files.staged)
        void discardProfilePhoto(files.staged).catch(() => undefined);
    };
  }, []);

  function release(kind: 'preview' | 'staged') {
    const id = photoFiles.current[kind];
    delete photoFiles.current[kind];
    if (id) void discardProfilePhoto(id).catch(() => undefined);
    if (kind === 'preview') setPreview(null);
    else setStagedPhoto(null);
  }

  async function choosePhoto() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setPicking(true);
    setFailed(false);
    setFeedback('');
    try {
      const selected = await pickProfilePhoto();
      if (!selected) return;
      if (!active.current) {
        await discardProfilePhoto(selected.id);
        return;
      }
      photoFiles.current.preview = selected.id;
      setPreview(selected);
    } catch (error) {
      if (active.current) {
        setFailed(true);
        setFeedback(
          error instanceof Error ? error.message : 'Could not open a picture.',
        );
      }
    } finally {
      saving.current = false;
      if (active.current) {
        setBusy(false);
        setPicking(false);
      }
    }
  }

  const chooseAvatar = (avatar: LocalProfile['avatar']) => {
    if (!draft) return;
    release('staged');
    setRemovePhoto(Boolean(preferences.photoUri));
    setDraft({ ...draft, avatar });
  };

  const visiblePhoto =
    stagedPhoto?.uri ?? (removePhoto ? null : preferences.photoUri);
  const dirty =
    draft !== null &&
    (draft.displayName.trim() !== preferences.displayName ||
      draft.occupation.trim() !== preferences.occupation ||
      draft.avatar !== preferences.avatar ||
      Boolean(stagedPhoto) ||
      removePhoto);

  const confirmDiscard = (discard: () => void) =>
    Alert.alert(
      'Discard profile changes?',
      'Your saved profile will stay as it is.',
      [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard changes', style: 'destructive', onPress: discard },
      ],
    );
  usePreventRemove(dirty || busy || preview !== null, ({ data }) => {
    if (!busy) confirmDiscard(() => navigation.dispatch(data.action));
  });

  const save = async () => {
    if (!draft || saving.current) return;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    setFeedback('');
    try {
      const change: PhotoChange = stagedPhoto
        ? { kind: 'replace', id: stagedPhoto.id }
        : { kind: removePhoto ? 'remove' : 'keep' };
      await saveProfile(normalizeProfile(draft), change);
      release('staged');
      setRemovePhoto(false);
      transition();
      setDraft(null);
      setFeedback('Profile saved on this device.');
    } catch (error) {
      setFailed(true);
      setFeedback(
        error instanceof Error ? error.message : 'Could not save your profile.',
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <SettingsPage title="My Profile" back={navigation.goBack}>
      <DashboardPanel>
        <View style={p.row}>
          <ProfileAvatar
            avatar={draft?.avatar ?? preferences.avatar}
            photoUri={visiblePhoto}
            size={58}
          />
          <View style={p.flex}>
            <Text style={p.title}>
              {preferences.displayName || 'Your profile'}
            </Text>
            {preferences.occupation !== '' && (
              <Text style={p.copy}>{preferences.occupation}</Text>
            )}
            <Text style={p.copy}>Saved only on this device</Text>
          </View>
        </View>
        {loading && (
          <Text style={p.copy} accessibilityLiveRegion="polite">
            Loading your saved profile…
          </Text>
        )}
        {loadError && (
          <>
            <Text style={p.copy} accessibilityRole="alert">
              {loadError}
            </Text>
            <SettingAction
              label="Retry loading profile"
              onPress={retryPreferences}
            />
          </>
        )}
        {!loading && !loadError && !draft && (
          <SettingAction
            label="Edit profile"
            onPress={() => {
              transition();
              setFeedback('');
              setDraft({
                displayName: preferences.displayName,
                occupation: preferences.occupation,
                avatar: preferences.avatar,
              });
            }}
          />
        )}
      </DashboardPanel>
      {draft && (
        <MotionEntrance>
          <DashboardPanel>
            <DashboardHeading title="Edit profile" icon="user" />
            <Text style={p.copy}>Display name</Text>
            <TextInput
              accessibilityLabel="Display name"
              placeholder="Leave blank for a generic greeting"
              placeholderTextColor={ui.paint(c.secondary, 'text')}
              style={styles.input}
              value={draft.displayName}
              editable={!busy}
              maxLength={profileLimits.displayName}
              autoCapitalize="words"
              onChangeText={displayName => setDraft({ ...draft, displayName })}
            />
            <Text style={p.copy}>Occupation or role (optional)</Text>
            <TextInput
              accessibilityLabel="Occupation or role"
              placeholder="Optional"
              placeholderTextColor={ui.paint(c.secondary, 'text')}
              style={styles.input}
              value={draft.occupation}
              editable={!busy}
              maxLength={profileLimits.occupation}
              onChangeText={occupation => setDraft({ ...draft, occupation })}
            />
            <Text style={p.title}>Profile picture</Text>
            <Text style={p.copy}>
              Pictures stay on this device. Choose a JPEG, PNG or WebP up to 10
              MB.
            </Text>
            <SettingAction
              label={
                picking
                  ? 'Preparing picture…'
                  : visiblePhoto
                  ? 'Choose a different picture'
                  : 'Choose a profile picture'
              }
              disabled={busy}
              onPress={choosePhoto}
            />
            {visiblePhoto && (
              <SettingAction
                label="Remove picture"
                disabled={busy}
                onPress={() => chooseAvatar(draft.avatar)}
              />
            )}
            <Text style={p.title}>Built-in avatars</Text>
            <View style={styles.avatars}>
              {avatars.map(avatar => (
                <Pressable
                  accessibilityRole="radio"
                  key={avatar}
                  accessibilityLabel={`${avatar} avatar`}
                  accessibilityState={{
                    checked: !visiblePhoto && draft.avatar === avatar,
                    disabled: busy,
                  }}
                  disabled={busy}
                  style={[
                    styles.option,
                    !visiblePhoto && draft.avatar === avatar && styles.selected,
                  ]}
                  onPress={() => chooseAvatar(avatar)}
                >
                  <ProfileAvatar avatar={avatar} size={42} />
                </Pressable>
              ))}
            </View>
            <SettingAction
              label="Reset optional details"
              disabled={busy}
              onPress={() => {
                chooseAvatar(defaultProfile.avatar);
                setDraft({
                  ...draft,
                  occupation: '',
                  avatar: defaultProfile.avatar,
                });
              }}
            />
            <SettingAction
              label={busy && !picking ? 'Saving…' : 'Save profile'}
              disabled={busy}
              onPress={save}
            />
            {busy && (
              <ActivityIndicator
                color={ui.primary}
                accessibilityLabel={
                  picking ? 'Preparing picture' : 'Saving profile'
                }
              />
            )}
            <SettingAction
              label="Cancel"
              disabled={busy}
              onPress={() => {
                const close = () => {
                  transition();
                  release('staged');
                  setRemovePhoto(false);
                  setDraft(null);
                  setFeedback('');
                };
                if (dirty) confirmDiscard(close);
                else close();
              }}
            />
          </DashboardPanel>
        </MotionEntrance>
      )}
      {feedback !== '' && (
        <Text
          style={[
            p.feedback,
            { color: failed ? ui.semantic.error : ui.semantic.success },
          ]}
          accessibilityLiveRegion="polite"
        >
          {feedback}
        </Text>
      )}
      {preview && (
        <ProfilePhotoCrop
          preview={preview}
          onCancel={() => release('preview')}
          onConfirm={photo => {
            release('preview');
            release('staged');
            photoFiles.current.staged = photo.id;
            setRemovePhoto(false);
            setStagedPhoto(photo);
          }}
        />
      )}
    </SettingsPage>
  );
}

const stylesBase = StyleSheet.create({
  input: {
    minHeight: 48,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: c.edge,
    borderRadius: 10,
    color: c.ink,
    backgroundColor: c.paper,
  },
  avatars: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: 5,
  },
  option: {
    padding: 3,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  selected: { borderColor: c.emerald, backgroundColor: '#E1F2E6' },
});
