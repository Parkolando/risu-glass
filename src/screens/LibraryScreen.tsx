import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GlassButton } from '../components/glass/GlassButton';
import { GlassSurface } from '../components/glass/GlassSurface';
import { CharacterCard } from '../core/types';
import { useAppStore } from '../store/useAppStore';
import { GlassPalette, useLayoutMode } from '../theme/tokens';

interface LibraryScreenProps {
  palette: GlassPalette;
  onOpenChat: (charId: string) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({ palette, onOpenChat }) => {
  const {
    characters,
    activeCharacterId,
    selectCharacter,
    deleteCharacter,
    importFromPicker,
    exportCharacter,
  } = useAppStore();
  const { isTablet, isWideTablet } = useLayoutMode();

  const columns = isWideTablet ? 3 : isTablet ? 2 : 1;

  const confirmDelete = (char: CharacterCard) => {
    Alert.alert('캐릭터 삭제', `"${char.name}" 캐릭터와 모든 대화를 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => deleteCharacter(char.id) },
    ]);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topRow}>
        <View>
          <Text style={[styles.title, { color: palette.textPrimary }]}>캐릭터</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            .charx · .png · .jpeg · .risum · .risup 통합 가져오기
          </Text>
        </View>
        <GlassButton
          label="가져오기"
          icon="download-outline"
          variant="accent"
          palette={palette}
          onPress={() => {
            importFromPicker().catch(() => {});
          }}
        />
      </View>

      <View style={[styles.grid, columns > 1 && styles.gridMulti]}>
        {characters.map((char) => {
          const isSelected = char.id === activeCharacterId;
          const loreCount = char.globalLore.length;
          const regexCount = char.customscript.length;
          const luaCount = char.triggerscript.length;

          return (
            <Pressable
              key={char.id}
              onPress={() => {
                selectCharacter(char.id);
                onOpenChat(char.id);
              }}
              style={[
                styles.cardWrap,
                columns === 2 && styles.cardHalf,
                columns === 3 && styles.cardThird,
              ]}
            >
              <GlassSurface
                palette={palette}
                borderRadius={24}
                interactive
                elevated={isSelected}
                tintOverride={isSelected ? palette.accentSoft : undefined}
                style={styles.card}
              >
                <View style={styles.cardHeader}>
                  {char.image ? (
                    <Image source={{ uri: char.image }} style={styles.avatar} />
                  ) : (
                    <View
                      style={[
                        styles.avatarPlaceholder,
                        { backgroundColor: palette.accentSoft },
                      ]}
                    >
                      <Ionicons name="sparkles" size={24} color={palette.accent} />
                    </View>
                  )}

                  <View style={styles.cardMeta}>
                    <Text
                      style={[styles.charName, { color: palette.textPrimary }]}
                      numberOfLines={1}
                    >
                      {char.name}
                    </Text>
                    <Text
                      style={[styles.charDesc, { color: palette.textSecondary }]}
                      numberOfLines={2}
                    >
                      {char.creatorNotes || char.desc || '설명이 없습니다.'}
                    </Text>
                  </View>
                </View>

                <View style={styles.badges}>
                  <View style={[styles.badge, { backgroundColor: palette.surfaceTint }]}>
                    <Text style={[styles.badgeText, { color: palette.textSecondary }]}>
                      대화 {char.chats.length}
                    </Text>
                  </View>
                  {loreCount > 0 && (
                    <View style={[styles.badge, { backgroundColor: palette.surfaceTint }]}>
                      <Text style={[styles.badgeText, { color: palette.textSecondary }]}>
                        로어 {loreCount}
                      </Text>
                    </View>
                  )}
                  {regexCount > 0 && (
                    <View style={[styles.badge, { backgroundColor: palette.surfaceTint }]}>
                      <Text style={[styles.badgeText, { color: palette.textSecondary }]}>
                        정규식 {regexCount}
                      </Text>
                    </View>
                  )}
                  {luaCount > 0 && (
                    <View style={[styles.badge, { backgroundColor: palette.accentSoft }]}>
                      <Text style={[styles.badgeText, { color: palette.accent }]}>
                        Lua {luaCount}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.cardFooter}>
                  <GlassButton
                    label=".charx 내보내기"
                    icon="share-outline"
                    size="sm"
                    palette={palette}
                    onPress={() => {
                      exportCharacter(char.id, 'charx').catch((err) =>
                        Alert.alert('내보내기 오류', String(err))
                      );
                    }}
                  />
                  <GlassButton
                    icon="trash-outline"
                    size="sm"
                    variant="danger"
                    palette={palette}
                    onPress={() => confirmDelete(char)}
                  />
                </View>
              </GlassSurface>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    padding: 18,
    paddingBottom: 110,
  },
  topRow: {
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
  grid: {
    gap: 14,
  },
  gridMulti: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cardWrap: {
    width: '100%',
  },
  cardHalf: {
    width: '48.5%',
  },
  cardThird: {
    width: '31.8%',
  },
  card: {
    padding: 16,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 18,
  },
  avatarPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMeta: {
    flex: 1,
    gap: 3,
  },
  charName: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  charDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
});
