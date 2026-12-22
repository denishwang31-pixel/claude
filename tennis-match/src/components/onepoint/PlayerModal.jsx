/* ============================================================
   원포인트 — 앱 안 재생 화면

   탭바 없이 화면 전체를 덮는다(모달). 닫으면 보던 목록 위치 그대로다.
   안드로이드 뒤로 = 닫기(onRequestClose).

   순서: 플레이어 → 영역·수준 → 제목 → 운영진 메모(시각 버튼) →
         봤어요·저장·유튜브 → 같은 영역 다음 영상 → 코치 한 줄
   코치는 맨 끝이다. 영상을 다 보고 "나 이거 안 되는데" 하는 순간에만
   눈에 들어오게 둔다.

   2026-12-16 저작권 표기: 제목 바로 아래 「출처: 채널 (YouTube)」, 맨 아래 고지와
   [게시 중단 요청](약관 문의 이메일로 메일). 휴대폰을 가로로 돌리면 플레이어만
   화면 가득(비율 유지) — 이 화면이 열려 있는 동안만 회전을 허용한다(orientation.js).
   세로 쇼츠는 9:16 칸으로 그린다(잘리지 않게).
   ============================================================ */
import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, Pressable, ScrollView, Linking, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { YouTubePlayer } from './YouTubePlayer';
import { VideoRow, MetaBadge, CoachLine, PAD, SourceLine } from './parts';
import { Icon } from '../Icon';
import { C } from '../../lib/theme';
import {
  catOf, levelLabel, parseStartAt, formatStart, videoIdOf, nextInCategory,
  detailNotice, takedownMailto,
} from '../../lib/onepoint';
import { contactEmail } from '../../lib/legalText';
import { allowRotation, lockPortrait } from '../../lib/orientation';

const MAXF = 1.3;
const LAND_SOURCE_H = 28;   // 가로 화면에서 출처 한 줄 높이

/* 가운데 [저장] 버튼이 글자 없이 그림만 보이던 문제(2026-12-16): 책갈피 이모지와 글자를 한 줄에
   두면 안드로이드 글꼴에 따라 이모지 폭이 크게 잡혀 글자가 밀려났다. 그림은 Ionicons 로
   따로 그리고 글자는 늘 함께 보이게 한다(한 줄, 줄어들면 글자를 줄임). */
function ActionBtn({ label, icon, on, onPress, a11y }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || label}
      accessibilityState={on == null ? undefined : { selected: !!on }}
      style={({ pressed }) => ({
        flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
        backgroundColor: on ? C.green : C.surface, borderWidth: 1, borderColor: on ? C.green : C.border,
        opacity: pressed ? 0.8 : 1,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 }}>
        {!!icon && <Icon name={icon} size={18} color={on ? '#FFFFFF' : C.text} />}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={MAXF}
          style={{ flexShrink: 1, fontSize: 15, fontWeight: '800', color: on ? '#FFFFFF' : C.text }}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function PlayerModal({
  video, videos, isWatched, isSaved, onToggleWatched, onToggleSaved, onMarkWatched,
  onOpenVideo, onOpenCategory, coachCount, onGoCoach, onClose, backLabel,
}) {
  const insets = useSafeAreaInsets();
  const player = useRef(null);
  const v = video;
  const cat = v ? catOf(v) : '';
  const startAt = v ? parseStartAt(v.note, v.url) : null;
  const noteStart = v ? parseStartAt(v.note) : null;   // 버튼은 메모에서 시각을 찾았을 때만
  const { next, others } = nextInCategory(videos, v);
  const watched = v && isWatched ? isWatched(v.id) : false;
  const saved = v && isSaved ? isSaved(v.id) : false;
  const level = v ? levelLabel(v.level) : '';
  const win = useWindowDimensions();
  const landscape = !!v && win.width > win.height;
  const email = contactEmail();
  const takedown = v ? takedownMailto(email, v, v.channel) : null;

  /* 이 화면이 열려 있는 동안만 가로 회전을 허용하고, 닫으면 다시 세로로 */
  const open = !!v;
  useEffect(() => {
    if (!open) return undefined;
    allowRotation();
    return () => { lockPortrait(); };
  }, [open]);

  return (
    <Modal visible={!!v} animationType="slide" onRequestClose={onClose} statusBarTranslucent
      supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}>
      {!!v && (
        /* 가로로 돌리면 머리·아래 내용은 숨기고 플레이어만 화면 가득(비율 유지, 잘라 내지 않음).
           ⚠️ 플레이어는 같은 자리·같은 key 로 둔다 — 새로 만들면 보던 위치가 처음으로 돌아간다. */
        <View style={{ flex: 1, backgroundColor: landscape ? '#000' : C.bg }}>
          {/* 재생 화면 위쪽은 어두운 머리라 상태표시줄 글자를 밝게(닫으면 앱 기본 dark 로 돌아간다) */}
          <StatusBar style="light" />
          {!landscape && (
          <View style={{ backgroundColor: C.ink, paddingTop: insets.top }}>
            <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="뒤로"
                style={({ pressed }) => ({
                  minHeight: 48, minWidth: 48, paddingHorizontal: 8, flexDirection: 'row',
                  alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1,
                })}>
                <Text allowFontScaling={false} style={{ color: '#FFFFFF', fontSize: 28, lineHeight: 30, fontWeight: '500' }}>‹</Text>
                <Text maxFontSizeMultiplier={MAXF} style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800' }}>{backLabel || cat}</Text>
              </Pressable>
            </View>
          </View>

          )}
          <ScrollView scrollEnabled={!landscape}
            contentContainerStyle={landscape
              ? { flexGrow: 1, justifyContent: 'center', alignItems: 'center' }
              : { paddingBottom: insets.bottom + 24 }}>
            <View style={{ alignItems: 'center', backgroundColor: '#000' }}>
              <YouTubePlayer
                key={v.id}
                ref={player}
                videoId={videoIdOf(v)}
                start={startAt || 0}
                url={v.url}
                vertical={!!v.vertical}
                fill={landscape}
                reserveH={LAND_SOURCE_H}
                onEnded={() => onMarkWatched?.(v.id)}
              />
            </View>
            {/* 가로에서도 출처가 늘 보이게 — 플레이어 밖 아래 줄(플레이어를 덮지 않는다) */}
            {landscape && (
              <SourceLine channel={v.channel} style={{ marginTop: 0, height: LAND_SOURCE_H, lineHeight: LAND_SOURCE_H, color: '#CBD5E1' }} />
            )}

            {!landscape && (
            <View style={{ paddingHorizontal: PAD, paddingTop: PAD, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <MetaBadge>{cat}</MetaBadge>
                {!!level && <MetaBadge tone="level">{level}</MetaBadge>}
              </View>
              <Text maxFontSizeMultiplier={MAXF} style={{ marginTop: 8, fontSize: 22, fontWeight: '800', color: C.text, lineHeight: 30 }}>
                {v.title}
              </Text>
              <SourceLine channel={v.channel} style={{ marginTop: 4, fontSize: 14 }} />

              {!!v.note && (
                <View style={{ marginTop: 16, borderRadius: 16, backgroundColor: C.greenSoft, padding: PAD }}>
                  <Text maxFontSizeMultiplier={MAXF} style={{ fontSize: 13, fontWeight: '800', color: C.green }}>
                    메모
                  </Text>
                  <Text maxFontSizeMultiplier={MAXF} style={{ marginTop: 4, fontSize: 16, fontWeight: '700', color: C.text, lineHeight: 23 }}>{v.note}</Text>
                  {noteStart != null && (
                    <Pressable onPress={() => player.current?.seekTo(noteStart)} accessibilityRole="button"
                      style={({ pressed }) => ({
                        marginTop: 12, alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 16,
                        borderRadius: 12, borderWidth: 1.5, borderColor: C.green, backgroundColor: C.surface,
                        justifyContent: 'center', opacity: pressed ? 0.8 : 1,
                      })}>
                      <Text maxFontSizeMultiplier={MAXF} style={{ fontSize: 15, fontWeight: '800', color: C.green }}>▶ {formatStart(noteStart)}</Text>
                    </Pressable>
                  )}
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                {!!onToggleWatched && (
                  <ActionBtn icon={watched ? 'checkmark-circle' : 'checkmark-circle-outline'} label="봤어요" on={watched} a11y="봤어요" onPress={() => onToggleWatched(v.id)} />
                )}
                {!!onToggleSaved && (
                  <ActionBtn icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? '저장됨' : '저장'} on={saved} a11y="저장" onPress={() => onToggleSaved(v.id)} />
                )}
                <ActionBtn icon="open-outline" label="유튜브" a11y="유튜브에서 열기" onPress={() => Linking.openURL(v.url).catch(() => {})} />
              </View>

              {!!next && !!onOpenVideo && (
                <View style={{ marginTop: 24 }}>
                  <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center' }}>
                    <Text maxFontSizeMultiplier={MAXF} style={{ fontSize: 16, fontWeight: '800', color: C.text }}>{cat} 다음 영상</Text>
                    {others > 1 && !!onOpenCategory && (
                      <Pressable onPress={() => onOpenCategory(cat)} accessibilityRole="button"
                        style={({ pressed }) => ({ marginLeft: 'auto', minHeight: 48, justifyContent: 'center', paddingLeft: 12, opacity: pressed ? 0.6 : 1 })}>
                        <Text maxFontSizeMultiplier={MAXF} style={{ fontSize: 15, fontWeight: '800', color: C.green }}>{others - 1}개 더 ›</Text>
                      </Pressable>
                    )}
                  </View>
                  <VideoRow v={next} watched={isWatched ? isWatched(next.id) : false} showCategory={false} onPress={() => onOpenVideo(next)} />
                </View>
              )}

              {!!onGoCoach && (
                <CoachLine card onPress={() => onGoCoach(null)} />
              )}

              {/* 저작권 고지 — 맨 아래 */}
              <View style={{ marginTop: 24, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.border }}>
                <Text maxFontSizeMultiplier={MAXF} style={{ fontSize: 13, fontWeight: '500', color: C.sub, lineHeight: 20 }}>
                  {detailNotice(v.channel)}
                </Text>
                {!!takedown && (
                  <Pressable onPress={() => Linking.openURL(takedown).catch(() => {})} accessibilityRole="button"
                    accessibilityLabel="이 영상 게시 중단 요청"
                    style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                    <Text maxFontSizeMultiplier={MAXF} style={{ fontSize: 14, fontWeight: '800', color: C.sub, textDecorationLine: 'underline' }}>
                      게시 중단 요청
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
            )}
          </ScrollView>
        </View>
      )}
    </Modal>
  );
}

export default PlayerModal;
