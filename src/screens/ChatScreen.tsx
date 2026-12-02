import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ChatComposer } from '../components/chat/ChatComposer';
import { MessageBubble } from '../components/chat/MessageBubble';
import { GlassButton } from '../components/glass/GlassButton';
import { GlassGroup, GlassSurface } from '../components/glass/GlassSurface';
import {
  buildCombinedBackgroundHtml,
  buildDisplayText,
  getActiveMessageText,
} from '../core/engine/chatOrchestrator';
import { ChatMessage, DEFAULT_PRESET_TEMPLATE } from '../core/types';
import { useAppStore } from '../store/useAppStore';
import { GlassPalette } from '../theme/tokens';

interface ChatScreenProps {
  palette: GlassPalette;
  onBackToLibrary?: () => void;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({ palette, onBackToLibrary }) => {
  const {
    characters,
    modules,
    presets,
    personas,
    activeCharacterId,
    activePresetId,
    activePersonaId,
    isGenerating,
    streamingText,
    sendMessage,
    regenerateLastReply,
    stopGeneration,
    swipeMessage,
    editMessage,
    deleteMessage,
    createNewChat,
    selectChat,
    updateChatNote,
  } = useAppStore();

  const [showNoteModal, setShowNoteModal] = useState(false);
  const [showSessionsModal, setShowSessionsModal] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const character = characters.find((c) => c.id === activeCharacterId) ?? characters[0];
  const chat =
    character?.chats.find((ch) => ch.id === character.activeChatId) ?? character?.chats[0];
  const preset = presets.find((p) => p.id === activePresetId) ?? DEFAULT_PRESET_TEMPLATE;
  const persona =
    personas.find((p) => p.id === activePersonaId) ?? {
      id: 'default-persona',
      name: 'User',
      personaPrompt: '',
    };

  const activeModuleCount = modules.filter((m) => m.enabled).length;

  const backgroundHtml = useMemo(() => {
    if (!character || !chat) return '';
    return buildCombinedBackgroundHtml(character, modules, chat, persona);
  }, [character, modules, chat, persona]);

  const displayMessages = useMemo(() => {
    if (!chat) return [];
    const list = [...chat.messages];
    if (isGenerating) {
      list.push({
        id: '__streaming__',
        role: 'char',
        data: streamingText || '생각하는 중...',
      });
    }
    return list;
  }, [chat, isGenerating, streamingText]);

  if (!character || !chat) {
    return (
      <View style={styles.emptyWrap}>
        <Ionicons name="chatbubbles-outline" size={48} color={palette.textMuted} />
        <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
          선택된 캐릭터가 없습니다
        </Text>
        <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
          캐릭터 탭에서 .charx / .png 카드를 가져와 대화를 시작해 보세요.
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      {/* Floating Liquid Glass Header */}
      <View style={styles.headerWrap}>
        <GlassSurface palette={palette} borderRadius={24} elevated style={styles.headerBar}>
          <View style={styles.headerLeft}>
            {onBackToLibrary && (
              <Pressable onPress={onBackToLibrary} hitSlop={10} style={styles.backBtn}>
                <Ionicons name="chevron-back" size={22} color={palette.textPrimary} />
              </Pressable>
            )}
            {character.image ? (
              <Image source={{ uri: character.image }} style={styles.headerAvatar} />
            ) : (
              <View style={[styles.headerAvatarFallback, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="sparkles" size={16} color={palette.accent} />
              </View>
            )}
            <View style={styles.headerTitleCol}>
              <Text style={[styles.headerName, { color: palette.textPrimary }]} numberOfLines={1}>
                {character.name}
              </Text>
              <Text style={[styles.headerSub, { color: palette.textMuted }]} numberOfLines={1}>
                {preset.name} · 모듈 {activeModuleCount}개
              </Text>
            </View>
          </View>

          <GlassGroup spacing={6} style={styles.headerActions}>
            <GlassButton
              icon="document-text-outline"
              size="sm"
              palette={palette}
              onPress={() => {
                setNoteDraft(chat.note);
                setShowNoteModal(true);
              }}
            />
            <GlassButton
              icon="layers-outline"
              size="sm"
              palette={palette}
              onPress={() => setShowSessionsModal(true)}
            />
            <GlassButton
              icon="add"
              size="sm"
              variant="accent"
              palette={palette}
              onPress={() => createNewChat(character.id)}
            />
          </GlassGroup>
        </GlassSurface>
      </View>

      {/* Messages List */}
      <FlatList
        ref={listRef}
        data={displayMessages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => {
          listRef.current?.scrollToEnd({ animated: true });
        }}
        renderItem={({ item }) => {
          const isStreamingItem = item.id === '__streaming__';
          const activeRaw = isStreamingItem ? item.data : getActiveMessageText(item);
          const renderedText = isStreamingItem
            ? activeRaw
            : buildDisplayText(activeRaw, character, chat, preset, persona, modules);

          return (
            <MessageBubble
              message={item}
              renderedText={renderedText}
              senderName={item.role === 'user' ? persona.name || 'User' : character.name}
              backgroundHtml={backgroundHtml}
              palette={palette}
              isStreaming={isStreamingItem}
              onSwipe={
                !isStreamingItem ? (dir) => swipeMessage(item.id, dir) : undefined
              }
              onEdit={
                !isStreamingItem ? (nextText) => editMessage(item.id, nextText) : undefined
              }
              onDelete={!isStreamingItem ? () => deleteMessage(item.id) : undefined}
            />
          );
        }}
      />

      {/* Floating Liquid Glass Composer */}
      <ChatComposer
        palette={palette}
        isGenerating={isGenerating}
        onSend={(t) => {
          sendMessage(t).catch(() => {});
        }}
        onStop={stopGeneration}
        onRegenerate={() => {
          regenerateLastReply().catch(() => {});
        }}
      />

      {/* Author's Note Modal */}
      <Modal
        visible={showNoteModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowNoteModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassSurface palette={palette} borderRadius={26} elevated style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
              Author&apos;s Note (대화 노트)
            </Text>
            <Text style={[styles.modalSub, { color: palette.textSecondary }]}>
              프롬프트의 authornote 슬롯에 주입됩니다. CBS({`{{char}}`}, {`{{user}}`}) 지원.
            </Text>
            <TextInput
              multiline
              value={noteDraft}
              onChangeText={setNoteDraft}
              placeholder="이 대화의 분위기, 규칙, 상황 등을 입력하세요..."
              placeholderTextColor={palette.textMuted}
              style={[
                styles.modalInput,
                { color: palette.textPrimary, borderColor: palette.borderHairline },
              ]}
            />
            <View style={styles.modalRow}>
              <GlassButton
                label="취소"
                size="sm"
                palette={palette}
                onPress={() => setShowNoteModal(false)}
              />
              <GlassButton
                label="저장"
                size="sm"
                variant="accent"
                palette={palette}
                onPress={() => {
                  updateChatNote(noteDraft);
                  setShowNoteModal(false);
                }}
              />
            </View>
          </GlassSurface>
        </View>
      </Modal>

      {/* Chat Sessions Modal */}
      <Modal
        visible={showSessionsModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSessionsModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassSurface palette={palette} borderRadius={26} elevated style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
              대화 세션 ({character.chats.length})
            </Text>
            {character.chats.map((session) => {
              const selected = session.id === chat.id;
              return (
                <Pressable
                  key={session.id}
                  onPress={() => {
                    selectChat(character.id, session.id);
                    setShowSessionsModal(false);
                  }}
                  style={[
                    styles.sessionItem,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.surfaceTint,
                      borderColor: palette.borderHairline,
                    },
                  ]}
                >
                  <Text style={[styles.sessionName, { color: palette.textPrimary }]}>
                    {session.name}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    메시지 {session.messages.length}개
                  </Text>
                </Pressable>
              );
            })}
            <View style={styles.modalRow}>
              <GlassButton
                label="새 대화"
                icon="add"
                size="sm"
                variant="accent"
                palette={palette}
                onPress={() => {
                  createNewChat(character.id);
                  setShowSessionsModal(false);
                }}
              />
              <GlassButton
                label="닫기"
                size="sm"
                palette={palette}
                onPress={() => setShowSessionsModal(false)}
              />
            </View>
          </GlassSurface>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  headerWrap: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  backBtn: {
    padding: 2,
  },
  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
  },
  headerAvatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleCol: {
    flex: 1,
  },
  headerName: {
    fontSize: 16,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  listContent: {
    paddingTop: 8,
    paddingBottom: 16,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    minHeight: 110,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  modalRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  sessionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sessionName: {
    fontSize: 14,
    fontWeight: '600',
  },
});
