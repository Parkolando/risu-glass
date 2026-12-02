import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassButton } from '../components/glass/GlassButton';
import { GlassSurface, isNativeLiquidGlass } from '../components/glass/GlassSurface';
import { generateId } from '../core/formats/binary';
import { LLMProviderId } from '../core/types';
import { ThemeMode, useAppStore } from '../store/useAppStore';
import { GlassPalette } from '../theme/tokens';

interface SettingsScreenProps {
  palette: GlassPalette;
}

const PROVIDERS: Array<{ id: LLMProviderId; label: string; defaultModel: string }> = [
  { id: 'openai', label: 'OpenAI', defaultModel: 'gpt-4o-mini' },
  { id: 'anthropic', label: 'Anthropic', defaultModel: 'claude-sonnet-4-5' },
  { id: 'google', label: 'Gemini', defaultModel: 'gemini-2.5-flash' },
  { id: 'openrouter', label: 'OpenRouter', defaultModel: 'anthropic/claude-sonnet-4' },
  { id: 'custom', label: 'Custom Proxy', defaultModel: 'gpt-4o' },
];

const THEME_MODES: Array<{ id: ThemeMode; label: string }> = [
  { id: 'system', label: '시스템' },
  { id: 'light', label: '라이트' },
  { id: 'dark', label: '다크' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ palette }) => {
  const {
    providerConfig,
    apiKeys,
    personas,
    activePersonaId,
    themeMode,
    updateProviderConfig,
    setProviderApiKey,
    upsertPersona,
    selectPersona,
    setThemeMode,
    importFromPicker,
  } = useAppStore();

  const activePersona = personas.find((p) => p.id === activePersonaId) ?? personas[0];
  const [showKey, setShowKey] = useState(false);

  const currentProvider = providerConfig.provider;
  const currentApiKey = apiKeys[currentProvider] ?? '';

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={[styles.title, { color: palette.textPrimary }]}>설정</Text>
      <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
        LLM 연결 · 페르소나 · Liquid Glass 테마 · RisuAI 마이그레이션
      </Text>

      {/* LLM Provider Card */}
      <GlassSurface palette={palette} borderRadius={24} elevated style={styles.card}>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>LLM 프로바이더</Text>
        <View style={styles.pillWrap}>
          {PROVIDERS.map((p) => {
            const active = p.id === currentProvider;
            return (
              <Pressable
                key={p.id}
                onPress={() =>
                  updateProviderConfig({
                    provider: p.id,
                    model: p.defaultModel,
                  })
                }
              >
                <GlassSurface
                  palette={palette}
                  borderRadius={999}
                  interactive
                  tintOverride={active ? palette.accentSoft : undefined}
                  style={styles.pill}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: active ? palette.accent : palette.textPrimary },
                    ]}
                  >
                    {p.label}
                  </Text>
                </GlassSurface>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.textSecondary }]}>모델 ID</Text>
          <TextInput
            value={providerConfig.model}
            onChangeText={(model) => updateProviderConfig({ model })}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="예: claude-sonnet-4-5 / gemini-2.5-pro / gpt-4o"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { color: palette.textPrimary, borderColor: palette.borderHairline },
            ]}
          />
        </View>

        {(currentProvider === 'custom' || currentProvider === 'openai' || currentProvider === 'anthropic') && (
          <View style={styles.field}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              {currentProvider === 'custom'
                ? 'Reverse Proxy Base URL (필수)'
                : 'Custom Base URL (선택)'}
            </Text>
            <TextInput
              value={providerConfig.baseUrl ?? ''}
              onChangeText={(baseUrl) => updateProviderConfig({ baseUrl })}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://your-proxy.example/v1"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { color: palette.textPrimary, borderColor: palette.borderHairline },
              ]}
            />
          </View>
        )}

        <View style={styles.field}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              API Key (Keychain / Keystore 암호화 저장)
            </Text>
            <Pressable onPress={() => setShowKey((v) => !v)}>
              <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '600' }}>
                {showKey ? '숨기기' : '보기'}
              </Text>
            </Pressable>
          </View>
          <TextInput
            value={currentApiKey}
            onChangeText={(val) => {
              setProviderApiKey(currentProvider, val).catch(() => {});
            }}
            secureTextEntry={!showKey}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="sk-..."
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { color: palette.textPrimary, borderColor: palette.borderHairline },
            ]}
          />
        </View>
      </GlassSurface>

      {/* Persona Card */}
      <GlassSurface palette={palette} borderRadius={24} elevated style={styles.card}>
        <View style={styles.labelRow}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>페르소나</Text>
          <GlassButton
            label="새 페르소나"
            icon="add"
            size="sm"
            palette={palette}
            onPress={() =>
              upsertPersona({
                id: generateId('persona'),
                name: `User ${personas.length + 1}`,
                personaPrompt: '',
              })
            }
          />
        </View>

        <View style={styles.pillWrap}>
          {personas.map((p) => {
            const active = p.id === activePersona?.id;
            return (
              <Pressable key={p.id} onPress={() => selectPersona(p.id)}>
                <GlassSurface
                  palette={palette}
                  borderRadius={999}
                  interactive
                  tintOverride={active ? palette.accentSoft : undefined}
                  style={styles.pill}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: active ? palette.accent : palette.textPrimary },
                    ]}
                  >
                    {p.name}
                  </Text>
                </GlassSurface>
              </Pressable>
            );
          })}
        </View>

        {activePersona && (
          <>
            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>이름 ({`{{user}}`})</Text>
              <TextInput
                value={activePersona.name}
                onChangeText={(name) => upsertPersona({ ...activePersona, name })}
                style={[
                  styles.input,
                  { color: palette.textPrimary, borderColor: palette.borderHairline },
                ]}
              />
            </View>
            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>페르소나 설명</Text>
              <TextInput
                multiline
                value={activePersona.personaPrompt}
                onChangeText={(personaPrompt) =>
                  upsertPersona({ ...activePersona, personaPrompt })
                }
                placeholder="캐릭터가 인식할 나의 설정을 입력하세요..."
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.textarea,
                  { color: palette.textPrimary, borderColor: palette.borderHairline },
                ]}
              />
            </View>
          </>
        )}
      </GlassSurface>

      {/* Appearance & Glass Engine Card */}
      <GlassSurface palette={palette} borderRadius={24} elevated style={styles.card}>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          Liquid Glass 디스플레이
        </Text>
        <View style={styles.pillWrap}>
          {THEME_MODES.map((m) => {
            const active = m.id === themeMode;
            return (
              <Pressable key={m.id} onPress={() => setThemeMode(m.id)}>
                <GlassSurface
                  palette={palette}
                  borderRadius={999}
                  interactive
                  tintOverride={active ? palette.accentSoft : undefined}
                  style={styles.pill}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: active ? palette.accent : palette.textPrimary },
                    ]}
                  >
                    {m.label}
                  </Text>
                </GlassSurface>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.infoBox, { backgroundColor: palette.surfaceTint }]}>
          <Ionicons
            name={isNativeLiquidGlass ? 'sparkles' : 'layers-outline'}
            size={18}
            color={palette.accent}
          />
          <Text style={[styles.infoText, { color: palette.textSecondary }]}>
            {isNativeLiquidGlass
              ? 'Apple iOS/iPadOS 26 네이티브 Liquid Glass(UIGlassEffect) 활성화됨'
              : Platform.OS === 'android'
              ? 'Android 최적화된 Frosted Blur / 반투명 글래스 모드 활성화됨'
              : '표준 반투명 글래스 폴백 모드 활성화됨'}
          </Text>
        </View>
      </GlassSurface>

      {/* Quick RisuAI Migration Card */}
      <GlassSurface palette={palette} borderRadius={24} elevated style={styles.card}>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          RisuAI 빠른 마이그레이션
        </Text>
        <Text style={[styles.infoText, { color: palette.textSecondary }]}>
          기존 RisuAI에서 내보낸 캐릭터(.charx, .png, .jpeg, .json), 모듈(.risum, .lorebook),
          프리셋(.risup, .risupreset, .json) 파일을 여러 개 한 번에 선택해 가져올 수 있습니다.
        </Text>
        <GlassButton
          label="RisuAI 파일 한 번에 가져오기"
          icon="folder-open-outline"
          variant="accent"
          palette={palette}
          onPress={() => {
            importFromPicker().catch(() => {});
          }}
        />
      </GlassSurface>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: 18,
    paddingBottom: 110,
    gap: 14,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    marginBottom: 4,
  },
  card: {
    padding: 18,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    minHeight: 90,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
});
