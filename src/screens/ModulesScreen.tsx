import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { GlassButton } from '../components/glass/GlassButton';
import { GlassSurface } from '../components/glass/GlassSurface';
import { useAppStore } from '../store/useAppStore';
import { GlassPalette } from '../theme/tokens';

interface ModulesScreenProps {
  palette: GlassPalette;
}

export const ModulesScreen: React.FC<ModulesScreenProps> = ({ palette }) => {
  const { modules, toggleModule, deleteModule, importFromPicker, exportModule } = useAppStore();

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.headerRow}>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>모듈</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            .risum · .lorebook · .json 로어북/정규식/Lua 트리거/CSS
          </Text>
        </View>
        <GlassButton
          label="모듈 추가"
          icon="add"
          variant="accent"
          palette={palette}
          onPress={() => {
            importFromPicker().catch(() => {});
          }}
        />
      </View>

      {modules.length === 0 ? (
        <GlassSurface palette={palette} borderRadius={24} style={styles.emptyCard}>
          <Ionicons name="extension-puzzle-outline" size={38} color={palette.textMuted} />
          <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
            설치된 모듈이 없습니다
          </Text>
          <Text style={[styles.emptyDesc, { color: palette.textSecondary }]}>
            RisuAI에서 내보낸 .risum 모듈이나 로어북 파일을 불러오면 로어북·정규식·Lua 트리거·상태창 CSS가 자동으로 적용됩니다.
          </Text>
        </GlassSurface>
      ) : (
        <View style={styles.list}>
          {modules.map((mod) => (
            <GlassSurface
              key={mod.id}
              palette={palette}
              borderRadius={22}
              elevated={Boolean(mod.enabled)}
              style={styles.card}
            >
              <View style={styles.cardTop}>
                <View style={styles.flex}>
                  <Text style={[styles.modName, { color: palette.textPrimary }]}>{mod.name}</Text>
                  {mod.description ? (
                    <Text
                      style={[styles.modDesc, { color: palette.textSecondary }]}
                      numberOfLines={2}
                    >
                      {mod.description}
                    </Text>
                  ) : null}
                </View>
                <Switch
                  value={Boolean(mod.enabled)}
                  onValueChange={() => toggleModule(mod.id)}
                  trackColor={{ true: palette.accent, false: palette.surfaceTint }}
                />
              </View>

              <View style={styles.chips}>
                <View style={[styles.chip, { backgroundColor: palette.surfaceTint }]}>
                  <Text style={[styles.chipText, { color: palette.textSecondary }]}>
                    로어북 {mod.lorebook?.length ?? 0}
                  </Text>
                </View>
                <View style={[styles.chip, { backgroundColor: palette.surfaceTint }]}>
                  <Text style={[styles.chipText, { color: palette.textSecondary }]}>
                    정규식 {mod.regex?.length ?? 0}
                  </Text>
                </View>
                <View style={[styles.chip, { backgroundColor: palette.surfaceTint }]}>
                  <Text style={[styles.chipText, { color: palette.textSecondary }]}>
                    트리거 {mod.trigger?.length ?? 0}
                  </Text>
                </View>
                {mod.backgroundEmbedding ? (
                  <View style={[styles.chip, { backgroundColor: palette.accentSoft }]}>
                    <Text style={[styles.chipText, { color: palette.accent }]}>HTML/CSS</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.footerRow}>
                <GlassButton
                  label=".risum 내보내기"
                  icon="share-outline"
                  size="sm"
                  palette={palette}
                  onPress={() => {
                    exportModule(mod.id).catch((err) => Alert.alert('내보내기 오류', String(err)));
                  }}
                />
                <GlassButton
                  icon="trash-outline"
                  size="sm"
                  variant="danger"
                  palette={palette}
                  onPress={() =>
                    Alert.alert('모듈 삭제', `"${mod.name}" 모듈을 삭제할까요?`, [
                      { text: '취소', style: 'cancel' },
                      { text: '삭제', style: 'destructive', onPress: () => deleteModule(mod.id) },
                    ])
                  }
                />
              </View>
            </GlassSurface>
          ))}
        </View>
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
    marginBottom: 18,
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
  emptyCard: {
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  list: {
    gap: 12,
  },
  card: {
    padding: 16,
    gap: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modName: {
    fontSize: 16,
    fontWeight: '700',
  },
  modDesc: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
