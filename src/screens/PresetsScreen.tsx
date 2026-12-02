import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassButton } from '../components/glass/GlassButton';
import { GlassSurface } from '../components/glass/GlassSurface';
import { useAppStore } from '../store/useAppStore';
import { GlassPalette } from '../theme/tokens';

interface PresetsScreenProps {
  palette: GlassPalette;
}

export const PresetsScreen: React.FC<PresetsScreenProps> = ({ palette }) => {
  const {
    presets,
    activePresetId,
    selectPreset,
    updatePreset,
    deletePreset,
    importFromPicker,
    exportPreset,
  } = useAppStore();

  const activePreset = presets.find((p) => p.id === activePresetId) ?? presets[0];

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.headerRow}>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>프리셋</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            .risup · .risupreset · RisuAI/SillyTavern .json 호환
          </Text>
        </View>
        <GlassButton
          label="프리셋 가져오기"
          icon="download-outline"
          variant="accent"
          palette={palette}
          onPress={() => {
            importFromPicker().catch(() => {});
          }}
        />
      </View>

      {/* Preset Selector Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillRow}
      >
        {presets.map((p) => {
          const selected = p.id === activePreset?.id;
          return (
            <Pressable key={p.id} onPress={() => selectPreset(p.id)}>
              <GlassSurface
                palette={palette}
                borderRadius={999}
                interactive
                tintOverride={selected ? palette.accentSoft : undefined}
                style={styles.presetPill}
              >
                <Ionicons
                  name={selected ? 'checkmark-circle' : 'options-outline'}
                  size={15}
                  color={selected ? palette.accent : palette.textSecondary}
                />
                <Text
                  style={[
                    styles.pillText,
                    { color: selected ? palette.accent : palette.textPrimary },
                  ]}
                >
                  {p.name}
                </Text>
              </GlassSurface>
            </Pressable>
          );
        })}
      </ScrollView>

      {activePreset && (
        <GlassSurface palette={palette} borderRadius={24} elevated style={styles.editorCard}>
          <View style={styles.cardHeader}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {activePreset.name}
            </Text>
            <View style={styles.headerButtons}>
              <GlassButton
                label=".risup 내보내기"
                icon="share-outline"
                size="sm"
                palette={palette}
                onPress={() => {
                  exportPreset(activePreset.id, 'risup').catch((err) =>
                    Alert.alert('내보내기 오류', String(err))
                  );
                }}
              />
              {presets.length > 1 && (
                <GlassButton
                  icon="trash-outline"
                  size="sm"
                  variant="danger"
                  palette={palette}
                  onPress={() =>
                    Alert.alert('프리셋 삭제', `"${activePreset.name}" 프리셋을 삭제할까요?`, [
                      { text: '취소', style: 'cancel' },
                      {
                        text: '삭제',
                        style: 'destructive',
                        onPress: () => deletePreset(activePreset.id),
                      },
                    ])
                  }
                />
              )}
            </View>
          </View>

          <View style={styles.numGrid}>
            <View style={styles.numField}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>
                Temperature (0~200)
              </Text>
              <TextInput
                keyboardType="numeric"
                value={String(activePreset.temperature)}
                onChangeText={(v) =>
                  updatePreset(activePreset.id, { temperature: Number(v) || 0 })
                }
                style={[
                  styles.input,
                  { color: palette.textPrimary, borderColor: palette.borderHairline },
                ]}
              />
            </View>

            <View style={styles.numField}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Max Response</Text>
              <TextInput
                keyboardType="numeric"
                value={String(activePreset.maxResponse)}
                onChangeText={(v) =>
                  updatePreset(activePreset.id, { maxResponse: Number(v) || 512 })
                }
                style={[
                  styles.input,
                  { color: palette.textPrimary, borderColor: palette.borderHairline },
                ]}
              />
            </View>

            <View style={styles.numField}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Max Context</Text>
              <TextInput
                keyboardType="numeric"
                value={String(activePreset.maxContext)}
                onChangeText={(v) =>
                  updatePreset(activePreset.id, { maxContext: Number(v) || 8192 })
                }
                style={[
                  styles.input,
                  { color: palette.textPrimary, borderColor: palette.borderHairline },
                ]}
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Main Prompt</Text>
            <TextInput
              multiline
              value={activePreset.mainPrompt}
              onChangeText={(v) => updatePreset(activePreset.id, { mainPrompt: v })}
              style={[
                styles.textarea,
                { color: palette.textPrimary, borderColor: palette.borderHairline },
              ]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Global Note</Text>
            <TextInput
              multiline
              value={activePreset.globalNote}
              onChangeText={(v) => updatePreset(activePreset.id, { globalNote: v })}
              placeholder="전역 노트 (선택)"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.textareaSmall,
                { color: palette.textPrimary, borderColor: palette.borderHairline },
              ]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              Prompt Template 블록 ({activePreset.promptTemplate?.length ?? 0}개)
            </Text>
            <View style={styles.templateChips}>
              {(activePreset.promptTemplate ?? []).map((item, idx) => (
                <View
                  key={`${item.type}_${idx}`}
                  style={[styles.templateChip, { backgroundColor: palette.surfaceTint }]}
                >
                  <Text style={[styles.templateChipText, { color: palette.textSecondary }]}>
                    {idx + 1}. {item.name || item.type}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </GlassSurface>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: 18,
    paddingBottom: 110,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  pillRow: {
    gap: 8,
    paddingBottom: 14,
  },
  presetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  editorCard: {
    padding: 18,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    flex: 1,
  },
  numGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  numField: {
    flex: 1,
    gap: 5,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    minHeight: 110,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  textareaSmall: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    minHeight: 74,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  templateChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  templateChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  templateChipText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
