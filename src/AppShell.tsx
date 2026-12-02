import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassButton } from './components/glass/GlassButton';
import { GlassGroup, GlassSurface } from './components/glass/GlassSurface';
import { ChatScreen } from './screens/ChatScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { ModulesScreen } from './screens/ModulesScreen';
import { PresetsScreen } from './screens/PresetsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { useAppStore } from './store/useAppStore';
import { useGlassTheme, useLayoutMode } from './theme/tokens';

type NavTab = 'library' | 'chat' | 'modules' | 'presets' | 'settings';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'library', label: '캐릭터', icon: 'albums-outline', iconActive: 'albums' },
  { id: 'chat', label: '채팅', icon: 'chatbubble-ellipses-outline', iconActive: 'chatbubble-ellipses' },
  { id: 'modules', label: '모듈', icon: 'extension-puzzle-outline', iconActive: 'extension-puzzle' },
  { id: 'presets', label: '프리셋', icon: 'options-outline', iconActive: 'options' },
  { id: 'settings', label: '설정', icon: 'settings-outline', iconActive: 'settings' },
];

export const AppShell: React.FC = () => {
  const {
    hydrated,
    hydrate,
    characters,
    activeCharacterId,
    selectCharacter,
    themeMode,
    statusBanner,
    clearBanner,
    importFromPicker,
  } = useAppStore();

  const palette = useGlassTheme(themeMode);
  const { isTablet } = useLayoutMode();
  const [activeTab, setActiveTab] = useState<NavTab>('chat');

  useEffect(() => {
    hydrate().catch(() => {});
  }, [hydrate]);

  if (!hydrated) {
    return (
      <LinearGradient colors={palette.canvasGradient} style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={palette.accent} />
      </LinearGradient>
    );
  }

  const renderMainPane = () => {
    switch (activeTab) {
      case 'library':
        return (
          <LibraryScreen
            palette={palette}
            onOpenChat={() => setActiveTab('chat')}
          />
        );
      case 'chat':
        return (
          <ChatScreen
            palette={palette}
            onBackToLibrary={!isTablet ? () => setActiveTab('library') : undefined}
          />
        );
      case 'modules':
        return <ModulesScreen palette={palette} />;
      case 'presets':
        return <PresetsScreen palette={palette} />;
      case 'settings':
        return <SettingsScreen palette={palette} />;
    }
  };

  return (
    <LinearGradient colors={palette.canvasGradient} style={styles.root}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />

      {/* Subtle ambient light orbs behind Liquid Glass for natural depth & refraction */}
      <View
        pointerEvents="none"
        style={[
          styles.orbTopRight,
          {
            backgroundColor: palette.isDark
              ? 'rgba(59, 130, 246, 0.22)'
              : 'rgba(96, 165, 250, 0.26)',
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.orbBottomLeft,
          {
            backgroundColor: palette.isDark
              ? 'rgba(139, 92, 246, 0.18)'
              : 'rgba(167, 139, 250, 0.22)',
          },
        ]}
      />

      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        {/* Floating Status Toast */}
        {statusBanner && (
          <View style={styles.toastWrap}>
            <GlassSurface palette={palette} borderRadius={999} elevated style={styles.toastPill}>
              <Text style={[styles.toastText, { color: palette.textPrimary }]} numberOfLines={2}>
                {statusBanner}
              </Text>
              <Pressable onPress={clearBanner} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={palette.textMuted} />
              </Pressable>
            </GlassSurface>
          </View>
        )}

        {isTablet ? (
          /* Adaptive iPadOS 26 Split View (iPad Air 11" M2 & iPad Pro 13" M4) */
          <View style={styles.tabletSplit}>
            <GlassSurface palette={palette} borderRadius={28} elevated style={styles.sidebar}>
              <View style={styles.brandRow}>
                <Text style={[styles.brandText, { color: palette.textPrimary }]}>RisuGlass</Text>
                <GlassButton
                  icon="download-outline"
                  size="sm"
                  variant="accent"
                  palette={palette}
                  onPress={() => {
                    importFromPicker().catch(() => {});
                  }}
                />
              </View>

              <View style={styles.sidebarNav}>
                {NAV_ITEMS.map((item) => {
                  const selected = activeTab === item.id;
                  const iconName =
                    item.id === 'presets'
                      ? selected
                        ? 'options'
                        : 'options-outline'
                      : selected
                      ? item.iconActive
                      : item.icon;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setActiveTab(item.id)}
                      style={[
                        styles.sidebarItem,
                        selected && { backgroundColor: palette.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name={iconName}
                        size={19}
                        color={selected ? palette.accent : palette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.sidebarItemText,
                          { color: selected ? palette.accent : palette.textPrimary },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.sidebarSectionLabel, { color: palette.textMuted }]}>
                최근 캐릭터
              </Text>
              <ScrollView showsVerticalScrollIndicator={false} style={styles.sidebarCharList}>
                {characters.map((c) => {
                  const selected = c.id === activeCharacterId && activeTab === 'chat';
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        selectCharacter(c.id);
                        setActiveTab('chat');
                      }}
                      style={[
                        styles.sidebarCharRow,
                        selected && { backgroundColor: palette.surfaceTint },
                      ]}
                    >
                      {c.image ? (
                        <Image source={{ uri: c.image }} style={styles.sidebarAvatar} />
                      ) : (
                        <View
                          style={[
                            styles.sidebarAvatarFallback,
                            { backgroundColor: palette.accentSoft },
                          ]}
                        >
                          <Ionicons name="sparkles" size={14} color={palette.accent} />
                        </View>
                      )}
                      <Text
                        style={[styles.sidebarCharName, { color: palette.textPrimary }]}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </GlassSurface>

            <View style={styles.tabletDetail}>{renderMainPane()}</View>
          </View>
        ) : (
          /* Mobile Layout (Galaxy S26 Ultra & iPhone) with Floating Liquid Glass Tab Bar */
          <View style={styles.mobileRoot}>
            <View style={styles.mobileContent}>{renderMainPane()}</View>

            <View style={styles.floatingTabWrap}>
              <GlassGroup spacing={8}>
                <GlassSurface palette={palette} borderRadius={999} elevated style={styles.tabBar}>
                  {NAV_ITEMS.map((item) => {
                    const selected = activeTab === item.id;
                    const iconName =
                      item.id === 'presets'
                        ? selected
                          ? 'options'
                          : 'options-outline'
                        : selected
                        ? item.iconActive
                        : item.icon;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => setActiveTab(item.id)}
                        style={[
                          styles.tabItem,
                          selected && { backgroundColor: palette.accentSoft },
                        ]}
                      >
                        <Ionicons
                          name={iconName}
                          size={20}
                          color={selected ? palette.accent : palette.textSecondary}
                        />
                        <Text
                          style={[
                            styles.tabLabel,
                            { color: selected ? palette.accent : palette.textSecondary },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </GlassSurface>
              </GlassGroup>
            </View>
          </View>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
  },
  orbTopRight: {
    position: 'absolute',
    top: -90,
    right: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
  },
  orbBottomLeft: {
    position: 'absolute',
    bottom: -110,
    left: -90,
    width: 320,
    height: 320,
    borderRadius: 160,
  },
  toastWrap: {
    position: 'absolute',
    top: 10,
    left: 20,
    right: 20,
    zIndex: 40,
    alignItems: 'center',
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    maxWidth: 500,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  // iPadOS Split View
  tabletSplit: {
    flex: 1,
    flexDirection: 'row',
    padding: 14,
    gap: 14,
  },
  sidebar: {
    width: 264,
    padding: 16,
    gap: 14,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  sidebarNav: {
    gap: 4,
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  sidebarItemText: {
    fontSize: 15,
    fontWeight: '600',
  },
  sidebarSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
    paddingHorizontal: 6,
  },
  sidebarCharList: {
    flex: 1,
  },
  sidebarCharRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 14,
    marginBottom: 4,
  },
  sidebarAvatar: {
    width: 30,
    height: 30,
    borderRadius: 10,
  },
  sidebarAvatarFallback: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidebarCharName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  tabletDetail: {
    flex: 1,
  },
  // Mobile layout
  mobileRoot: {
    flex: 1,
  },
  mobileContent: {
    flex: 1,
  },
  floatingTabWrap: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    paddingTop: 4,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 999,
    gap: 2,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
  },
});
