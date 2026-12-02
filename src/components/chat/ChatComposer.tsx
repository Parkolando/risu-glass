import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { GlassPalette } from '../../theme/tokens';
import { GlassGroup, GlassSurface } from '../glass/GlassSurface';

interface ChatComposerProps {
  palette: GlassPalette;
  isGenerating: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onRegenerate: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  palette,
  isGenerating,
  onSend,
  onStop,
  onRegenerate,
}) => {
  const [text, setText] = useState('');

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || isGenerating) return;
    setText('');
    onSend(trimmed);
  };

  return (
    <GlassGroup spacing={8} style={styles.container}>
      <Pressable
        onPress={onRegenerate}
        disabled={isGenerating}
        style={({ pressed }) => ({ opacity: isGenerating ? 0.35 : pressed ? 0.7 : 1 })}
      >
        <GlassSurface
          palette={palette}
          borderRadius={999}
          interactive
          elevated
          style={styles.circleBtn}
        >
          <Ionicons name="refresh" size={20} color={palette.textPrimary} />
        </GlassSurface>
      </Pressable>

      <GlassSurface palette={palette} borderRadius={26} elevated style={styles.inputPill}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="메시지를 입력하세요..."
          placeholderTextColor={palette.textMuted}
          multiline
          maxLength={12000}
          style={[styles.input, { color: palette.textPrimary }]}
        />
        {isGenerating ? (
          <Pressable onPress={onStop} style={[styles.sendCircle, { backgroundColor: palette.danger }]}>
            <Ionicons name="stop" size={16} color="#FFF" />
          </Pressable>
        ) : (
          <Pressable
            onPress={handleSend}
            disabled={!text.trim()}
            style={[
              styles.sendCircle,
              {
                backgroundColor: text.trim() ? palette.accent : palette.accentSoft,
              },
            ]}
          >
            <Ionicons
              name="arrow-up"
              size={18}
              color={text.trim() ? '#FFF' : palette.textMuted}
            />
          </Pressable>
        )}
      </GlassSurface>
    </GlassGroup>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  circleBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 44,
  },
  input: {
    flex: 1,
    fontSize: 15,
    maxHeight: 130,
    paddingTop: 6,
    paddingBottom: 6,
    paddingRight: 8,
  },
  sendCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
