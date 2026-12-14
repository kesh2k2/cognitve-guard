import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cropProfilePhoto } from '../../services/preferences/localPreferences';
import type {
  PhotoDraft,
  PhotoPreview,
} from '../../services/preferences/localPreferences';
import { useUiTheme } from '../../theme/ThemeProvider';
import LineIcon from '../../components/icons/LineIcon';

type Framing = { x: number; y: number; zoom: number };
const initial = { x: 0.5, y: 0.5, zoom: 1 };

export default function ProfilePhotoCrop({
  preview,
  onConfirm,
  onCancel,
}: {
  preview: PhotoPreview;
  onConfirm: (photo: PhotoDraft) => void;
  onCancel: () => void;
}) {
  const theme = useUiTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState(0);
  const [framing, setFraming] = useState<Framing>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const current = useRef(framing);
  const gestureStart = useRef(framing);

  function update(next: Framing) {
    const zoom = Math.max(1, Math.min(preview.maxZoom, next.zoom));
    const side = Math.min(preview.width, preview.height) / zoom;
    const clamp = (value: number, sizeOfImage: number) => {
      const edge = side / (2 * sizeOfImage);
      return Math.min(1 - edge, Math.max(edge, value));
    };
    const adjusted = {
      zoom,
      x: clamp(next.x, preview.width),
      y: clamp(next.y, preview.height),
    };
    current.current = adjusted;
    setFraming(adjusted);
  }

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          !lock.current &&
          size > 0 &&
          (Math.abs(gesture.dx) > 5 || Math.abs(gesture.dy) > 5),
        onPanResponderGrant: () => {
          gestureStart.current = current.current;
        },
        onPanResponderMove: (_, gesture) => {
          const start = gestureStart.current;
          const side = Math.min(preview.width, preview.height) / start.zoom;
          update({
            ...start,
            x: start.x - (gesture.dx * side) / (size * preview.width),
            y: start.y - (gesture.dy * side) / (size * preview.height),
          });
        },
        // Framing updates use refs, so the active drag keeps one responder.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }),
    [preview, size],
  );
  const side = Math.min(preview.width, preview.height) / framing.zoom;
  const scale = size / side;

  async function confirm() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await cropProfilePhoto(
        preview,
        framing.x,
        framing.y,
        framing.zoom,
      );
      onConfirm(result);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Could not crop this picture.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const adjust = (x: number, y: number, zoom = 0) =>
    update({
      x: current.current.x + x,
      y: current.current.y + y,
      zoom: current.current.zoom + zoom,
    });
  return (
    <Modal
      transparent
      animationType="none"
      onRequestClose={() => {
        if (!lock.current) onCancel();
      }}
    >
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.modalBackground,
              paddingBottom: Math.max(14, insets.bottom),
            },
          ]}
        >
          <ScrollView contentContainerStyle={styles.body}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.text }]}
            >
              Crop profile picture
            </Text>
            <Text style={{ color: theme.secondary }}>
              Drag to reposition, or use the controls below.
            </Text>
            <View
              {...pan.panHandlers}
              accessibilityLabel="Square profile picture preview"
              onLayout={event => setSize(event.nativeEvent.layout.width)}
              style={[styles.frame, { backgroundColor: theme.skeleton }]}
            >
              {size > 0 && (
                <Image
                  source={{ uri: preview.uri }}
                  resizeMode="stretch"
                  accessible={false}
                  style={{
                    position: 'absolute',
                    width: preview.width * scale,
                    height: preview.height * scale,
                    left: size / 2 - framing.x * preview.width * scale,
                    top: size / 2 - framing.y * preview.height * scale,
                  }}
                  onError={() =>
                    setError(
                      'This image could not be previewed. Choose another picture.',
                    )
                  }
                />
              )}
              <View
                pointerEvents="none"
                style={[styles.guide, { borderColor: theme.onAccent }]}
              />
            </View>
            <View style={styles.controls}>
              {[
                { label: 'Move left', x: 0.07, y: 0 },
                { label: 'Move right', x: -0.07, y: 0 },
                { label: 'Move up', x: 0, y: 0.07 },
                { label: 'Move down', x: 0, y: -0.07 },
              ].map(({ label, x, y }) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => adjust(x, y)}
                  style={[
                    styles.button,
                    { backgroundColor: theme.secondarySurface },
                  ]}
                >
                  <Text style={{ color: theme.text }}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.controls}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
                disabled={busy || framing.zoom <= 1}
                onPress={() => adjust(0, 0, -0.2)}
                style={[styles.button, { backgroundColor: theme.selected }]}
              >
                <LineIcon name="minus" color={theme.primary} />
                <Text style={{ color: theme.text }}>Zoom out</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy || framing.zoom >= preview.maxZoom}
                onPress={() => adjust(0, 0, 0.2)}
                style={[styles.button, { backgroundColor: theme.selected }]}
              >
                <Text style={{ color: theme.text }}>Zoom in</Text>
              </Pressable>
            </View>
            {error !== '' && (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.semantic.error }}
              >
                {error}
              </Text>
            )}
            <View style={styles.controls}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={confirm}
                style={[styles.button, { backgroundColor: theme.primaryDark }]}
              >
                {busy ? (
                  <ActivityIndicator
                    accessibilityLabel="Cropping profile picture"
                    color={theme.onAccent}
                  />
                ) : (
                  <Text style={{ color: theme.onAccent }}>Confirm crop</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={onCancel}
                style={[
                  styles.button,
                  { backgroundColor: theme.secondarySurface },
                ]}
              >
                <Text style={{ color: theme.text }}>Cancel crop</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#141E29A0',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '94%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  body: { padding: 15, gap: 10 },
  title: { fontSize: 20, fontWeight: '700' },
  frame: {
    width: '100%',
    maxWidth: 300,
    alignSelf: 'center',
    aspectRatio: 1,
    overflow: 'hidden',
    borderRadius: 12,
  },
  guide: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderRadius: 12,
    opacity: 0.7,
  },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  button: {
    minHeight: 44,
    paddingHorizontal: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    gap: 4,
  },
});
