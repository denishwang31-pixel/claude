/* ============================================================
   온보딩 — 클럽은 "반드시" 만들지 않아도 된다.

   세 갈래:
     1) 클럽 찾기   : 이름·지역으로 검색 → 가입 신청 → 운영진 승인 후 입장
        (초대코드를 알면 검색창에 코드를 넣어 승인 없이 바로 가입)
     2) 클럽 만들기 : 내가 회장이 되어 새 클럽 개설
     3) 나중에 하기 : 클럽 없이 앱 둘러보기(게스트 모집 게시판·용품 등)

   승인 대기 중에는 대기 화면이 뜨고, 운영진이 승인하는 즉시 자동 입장한다.

   마무리는 언제나 맨 아래 「가입하기」 하나(2026-10 앱 주인).
     예전에는 갈래마다 버튼이 달랐고(바로 가입하기 · 가입 신청 · 클럽 만들기),
     클럽 없이 들어가는 길은 밑줄 글씨 「나중에 할게요」라 버튼으로 보이지 않았다.
     이제 위에서 클럽을 고르거나(찾기) 정보를 채우거나(만들기) 「나중에」를 고른 뒤,
     맨 아래 「가입하기」를 누르면 고른 갈래대로 처리한다. 버튼 아래 한 줄이 무엇이 일어날지 말해 준다.
   ============================================================ */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, Image } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useApp } from './_layout';
import { auth } from '../firebaseConfig';
import {
  createClub, findClubByInviteCode, searchClubs, getClubDirectory,
  requestJoinClub, subMyJoinRequest, cancelJoinRequest, joinClubWithCode,
  checkClubPassword, subServiceStats, getMyMember,
} from '../src/lib/firestore';
import { seedClub } from '../src/lib/seed';
import { moveToClub, markPendingClub, skipOnboarding, getMySession, logout } from '../src/lib/auth';
import { JOIN_STATUS, BUSU_KEYS, APP_NAME } from '../src/lib/constants';
import { DEFAULT_SETTINGS, roundsFromSettings } from '../src/lib/schedule';
import { MonthField, Label } from '../src/components/pickers';
import { signupMissing, signupMissingText } from '../src/lib/profile';
import { RegionPicker } from '../src/components/RegionPicker';
import { useBackHandler } from '../src/hooks/useBackHandler';
import { AppButton, Touchable } from '../src/components/native';
import { Card, Btn, Field, Chip, SectionTitle, StatCard } from '../src/components/ui';
import { C, S, R, F } from '../src/lib/theme';

const TABS = [
  ['find', '클럽 찾기'],
  ['create', '클럽 만들기'],
  ['later', '나중에'],
];

export default function Onboarding() {
  /* ⚠️ 클럽에 들어간 뒤에는 **반드시** switchClub 을 불러야 한다.

     라우팅 가드(_layout.jsx)는 session.clubId 를 보고 "클럽이 없으면
     온보딩으로" 되돌린다. 그런데 session 은 로그인 상태가 바뀔 때만
     새로 읽는다. 클럽을 만들고 router.replace('/(tabs)') 만 하면
     가드가 여전히 clubId=null 을 보고 **온보딩으로 도로 보낸다**.

     화면은 그대로인 것처럼 보이고, 온보딩이 스택의 유일한 화면이라
     뒤로가기를 누르면 앱이 꺼진다. 나갈 길이 아예 없다.
     실제로 그렇게 막혔다 — 클럽을 만들었는데 아무 데도 못 갔다. */
  const { switchClub, markSkipped } = useApp();
  const router = useRouter();
  const params = useLocalSearchParams();
  const uid = auth.currentUser?.uid;

  const [tab, setTab] = useState(params?.mode === 'create' ? 'create' : 'find');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [booting, setBooting] = useState(true);
  /* 이미 클럽이 있는데 "다른 클럽 찾기"로 들어온 경우.
     이 사람에게 "시작하기 / 내 정보"를 다시 물으면 안 된다 — 이미 다 있다.
     프로필은 기존 클럽의 내 회원 정보에서 가져오고, 화면은 검색만 보여 준다. */
  const [switching, setSwitching] = useState(false);

  /* 공통 프로필 */
  /* 카카오·네이버·구글로 들어온 사람은 그쪽 이름을 미리 채워 둔다(고칠 수 있다) */
  const [myName, setMyName] = useState(() => String(auth.currentUser?.displayName || '').slice(0, 20));
  /* 성별은 미리 고르지 않는다 — 필수 칸이라 본인이 눌러야 한다(예전엔 '남'이 미리 골라져 있었다) */
  const [gender, setGender] = useState('');
  /* [가입하기]를 눌렀는데 빈 필수 칸이 있으면 그 칸 이름을 빨갛게 */
  const [showMissing, setShowMissing] = useState(false);
  const scrollRef = useRef(null);
  const [startedAt, setStartedAt] = useState('');
  const [busu, setBusu] = useState('');
  const [myRegion, setMyRegion] = useState('');
  const [svc, setSvc] = useState(null);

  /* 클럽 찾기 */
  const [kw, setKw] = useState('');
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);

  /* 승인 대기 */
  const [pending, setPending] = useState(null);   // { clubId, clubName, status }
  /* 검색 결과에서 고른 클럽 — 맨 아래 「가입하기」가 이 클럽으로 처리한다 */
  const [picked, setPicked] = useState(null);
  /* 비밀번호가 있는 클럽: 'password'(바로 입장) | 'request'(가입 신청) */
  const [joinWay, setJoinWay] = useState('request');
  const [pwInput, setPwInput] = useState('');

  /* 클럽 만들기 */
  const [clubName, setClubName] = useState('');
  const [region, setRegion] = useState('');
  const [clubImage, setClubImage] = useState('');
  const [joinPw, setJoinPw] = useState('');
  const [courts, setCourts] = useState('2');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('13:00');
  const [roundMinutes, setRoundMinutes] = useState(40);
  const [withDemo, setWithDemo] = useState(false);

  /* 이전 상태 복원 — 앱을 껐다 켜도 대기 화면으로 돌아온다 */
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!uid) { setBooting(false); return; }
      try {
        const s = await getMySession(uid);
        if (!alive) return;
        if (s.clubId) {
          setSwitching(true);
          /* users 문서에 이름이 없을 수도 있다(예전 가입 경로).
             그때는 지금 소속 클럽의 내 회원 문서에서 채운다 — 이게 비어 있으면
             가입 신청 버튼이 전부 비활성이라 "검색이 안 되는" 것처럼 보인다. */
          try {
            const me = await getMyMember(s.clubId, uid);
            if (alive && me?.name) {
              setMyName(me.name);
              if (me.gender) setGender(me.gender);
              if (me.startedAt) setStartedAt(me.startedAt);
              if (me.busu) setBusu(me.busu);
              if (me.region) setMyRegion(me.region);
            }
          } catch (e) { /* 못 읽어도 아래 users 프로필로 대체 */ }
        }
        if (s.profile?.name) {
          setMyName(s.profile.name);
          if (s.profile.gender) setGender(s.profile.gender);
          if (s.profile.startedAt) setStartedAt(s.profile.startedAt);
          if (s.profile.busu) setBusu(s.profile.busu);
          if (s.profile.region) setMyRegion(s.profile.region);
        }
        if (s.pendingClubId) {
          const dir = await getClubDirectory(s.pendingClubId);
          if (alive) setPending({ clubId: s.pendingClubId, clubName: dir?.name || '클럽', status: JOIN_STATUS.PENDING });
        }
      } catch (e) { /* 무시 — 새로 시작 */ }
      if (alive) setBooting(false);
    })();
    return () => { alive = false; };
  }, [uid]);

  useEffect(() => subServiceStats(setSvc), []);

  /* 딥링크(초대 링크)로 들어온 코드 자동 입력 */
  useEffect(() => {
    if (params?.code) { setTab('find'); setKw(String(params.code).toUpperCase()); }
  }, [params?.code]);

  /* 승인 대기 중이면 내 신청 문서를 구독하다가 승인되는 즉시 입장 */
  useEffect(() => {
    if (!pending?.clubId || !uid) return undefined;
    const unsub = subMyJoinRequest(pending.clubId, uid, async (req) => {
      if (!req) return;
      if (req.status === JOIN_STATUS.APPROVED) {
        await moveToClub(uid, pending.clubId, buildProfile());
        switchClub(pending.clubId);
        router.replace('/(tabs)');
      } else if (req.status === JOIN_STATUS.REJECTED) {
        setPending((p) => (p ? { ...p, status: JOIN_STATUS.REJECTED } : p));
      }
    });
    return () => unsub && unsub();
  }, [pending?.clubId, uid]);

  /* 안드로이드 뒤로가기 — 검색 결과/대기 화면을 먼저 정리 */
  useBackHandler(() => {
    if (pending) return true;               // 대기 화면에선 앱 종료 대신 그대로
    if (searched) { setSearched(false); setResults([]); return true; }
    return false;
  });

  const buildProfile = () => {
    const p = {
      name: myName.trim(),
      gender,
      grade: '',
      busu: busu || '',
      region: myRegion || '',
    };
    const s = (startedAt || '').trim();
    if (s) {
      const norm = /^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s;
      if (!Number.isNaN(new Date(norm).getTime())) p.startedAt = norm;
    }
    return p;
  };

  /* ---------------- 검색 ---------------- */
  const doSearch = async () => {
    setErr(''); setSearching(true);
    try {
      const code = kw.trim().toUpperCase();
      // 6자리 코드처럼 보이면 초대코드부터 확인
      if (/^[A-Z0-9]{6}$/.test(code)) {
        const found = await findClubByInviteCode(code);
        if (found) {
          const hit = { id: found.clubId, name: found.clubName, byCode: true, code };
          setResults([hit]);
          setPicked(hit);          // 초대코드로 찾은 클럽은 하나뿐이라 바로 고른다
          setSearched(true); setSearching(false);
          return;
        }
      }
      const list = await searchClubs(kw);
      setResults(Array.isArray(list) ? list : []);
      setSearched(true);
      setPicked(null);
    } catch (e) { setErr('검색에 실패했습니다. 잠시 후 다시 시도하세요.'); }
    setSearching(false);
  };

  /* ---------------- 초대코드로 즉시 가입 ---------------- */
  const doJoinByCode = async (club) => {
    if (!uid) return setErr('로그인이 필요합니다.');
    if (!myName.trim()) return setErr('이름을 먼저 입력하세요.');
    setErr(''); setBusy(true);
    try {
      const profile = buildProfile();
      await joinClubWithCode(club.id, uid, profile, club.code);
      await moveToClub(uid, club.id, profile);
      switchClub(club.id);
      router.replace('/(tabs)');
    } catch (e) { setErr('가입에 실패했습니다. 코드를 확인하세요.'); }
    setBusy(false);
  };

  /* ---------------- 비밀번호로 즉시 가입 ---------------- */
  const doJoinByPassword = async (pwClub) => {
    if (!uid || !pwClub) return;
    if (!myName.trim()) return setErr('이름을 먼저 입력하세요.');
    setErr(''); setBusy(true);
    try {
      const ok = await checkClubPassword(pwClub.id, pwInput);
      if (!ok) {
        setErr('비밀번호가 맞지 않습니다. 운영진에게 확인하거나 [가입 신청]을 이용하세요.');
        setBusy(false);
        return;
      }
      const profile = buildProfile();
      await joinClubWithCode(pwClub.id, uid, profile, '');
      await moveToClub(uid, pwClub.id, profile);
      switchClub(pwClub.id);
      router.replace('/(tabs)');
    } catch (e) {
      setErr('가입에 실패했습니다. [가입 신청]을 이용해 주세요.');
    }
    setBusy(false);
  };

  /* ---------------- 가입 신청(승인 대기) ---------------- */
  const doRequest = async (club) => {
    if (!uid) return setErr('로그인이 필요합니다.');
    if (!myName.trim()) return setErr('이름을 먼저 입력하세요.');
    setErr(''); setBusy(true);
    try {
      const profile = buildProfile();
      await requestJoinClub(club.id, uid, profile);
      await markPendingClub(uid, club.id, profile);
      setPending({ clubId: club.id, clubName: club.name, status: JOIN_STATUS.PENDING });
    } catch (e) { setErr('가입 신청에 실패했습니다. 잠시 후 다시 시도하세요.'); }
    setBusy(false);
  };

  const doCancelRequest = async () => {
    if (!uid || !pending) return;
    setBusy(true);
    try {
      await cancelJoinRequest(pending.clubId, uid);
      await markPendingClub(uid, null, null);
    } catch (e) { /* 이미 지워졌을 수 있음 */ }
    setPending(null); setBusy(false);
  };

  /* ---------------- 클럽 만들기 ---------------- */
  const doCreate = async () => {
    if (!uid) return setErr('로그인이 필요합니다.');
    setErr(''); setBusy(true);
    try {
      const profile = buildProfile();
      const settings = {
        ...DEFAULT_SETTINGS,
        courts: Math.max(1, Math.min(20, Number(courts) || 2)),
        startTime, endTime, roundMinutes, region: region.trim(),
      };
      const { clubId } = await createClub(
        clubName.trim(), settings, { uid, ...profile },
        { image: clubImage.trim(), joinPassword: joinPw.trim() },
      );
      /* 기본 설정·데모 데이터는 실패해도 클럽 만들기를 막지 않는다 — 클럽은 이미 만들어졌다.
         예전엔 여기서 실패하면 "생성 실패"만 뜨고, 만들어진 클럽은 계정과 이어지지 않은 채
         검색에만 남았다(2026-12-22). 다시 누르면 같은 이름 클럽이 또 생겼다. */
      try { await seedClub(clubId, withDemo, uid); } catch (e) { /* 코트·규칙은 나중에 설정에서 */ }
      await moveToClub(uid, clubId, profile);
      switchClub(clubId);
      router.replace('/(tabs)');
    } catch (e) {
      /* 원인을 알 수 있게 오류 종류를 덧붙인다(permission-denied 등) */
      setErr(`클럽 생성에 실패했습니다. 다시 시도하세요.${e?.code ? ` (${e.code})` : ''}`);
    }
    setBusy(false);
  };

  /* ---------------- 나중에 하기 ---------------- */
  const doSkip = async () => {
    if (!uid) return;
    setBusy(true);
    try {
      await skipOnboarding(uid, myName.trim() ? buildProfile() : null);
    } catch (e) {
      setBusy(false);
      setErr('가입 정보를 저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      return;
    }
    setBusy(false);
    /* ⚠️ 앱의 로그인 상태에도 "클럽 없이 둘러보기"를 알려야 한다. 안 그러면 라우팅 가드가
          클럽도 없고 둘러보기도 아니라며 이 화면으로 다시 돌려보낸다(실제로 그랬다). */
    markSkipped?.();
    router.replace('/(tabs)');
  };

  /* ---------------- 가입하기 — 고른 갈래대로 ---------------- */
  const plan = (() => {
    if (switching && (tab === 'later' || (tab === 'find' && !picked))) {
      return { ok: true, label: '돌아가기', hint: '지금 클럽으로 돌아갑니다.', run: () => router.replace('/(tabs)') };
    }
    if (tab === 'create') {
      if (!clubName.trim()) return { ok: false, label: '가입하기', hint: '위에 클럽 이름을 넣어 주세요.' };
      return { ok: true, label: '가입하기', hint: `「${clubName.trim()}」 클럽을 만들고 회장으로 시작합니다.`, run: doCreate };
    }
    if (tab === 'find' && picked) {
      if (picked.byCode) return { ok: true, label: '가입하기', hint: `초대코드로 「${picked.name}」에 바로 들어갑니다.`, run: () => doJoinByCode(picked) };
      if (picked.hasPassword && joinWay === 'password') {
        if (!pwInput) return { ok: false, label: '가입하기', hint: '클럽 비밀번호를 넣어 주세요.' };
        return { ok: true, label: '가입하기', hint: `비밀번호로 「${picked.name}」에 바로 들어갑니다.`, run: () => doJoinByPassword(picked) };
      }
      return { ok: true, label: '가입하기', hint: `「${picked.name}」에 가입 신청을 보냅니다. 운영진이 승인하면 들어갑니다.`, run: () => doRequest(picked) };
    }
    return {
      ok: true, label: '가입하기',
      hint: tab === 'find'
        ? '클럽을 고르지 않았습니다 — 클럽 없이 가입하고 먼저 둘러봅니다. 클럽은 나중에 [더보기]에서 찾거나 만들 수 있어요.'
        : '클럽 없이 가입하고 먼저 둘러봅니다. 클럽은 나중에 [더보기]에서 찾거나 만들 수 있어요.',
      run: doSkip,
    };
  })();
  /* 이미 클럽이 있는 사람(switching)은 프로필 칸이 안 보이니 묻지 않는다 */
  const missing = switching ? [] : signupMissing({ name: myName, gender, region: myRegion, startedAt });
  const missingText = signupMissingText(missing);
  const miss = (k) => showMissing && missing.includes(k);
  const finish = () => {
    if (missing.length) {
      setShowMissing(true);      // 칸 이름이 빨개지고, 버튼 아래 안내가 빠진 칸을 이름으로 알려 준다
      setErr('');
      scrollRef.current?.scrollTo?.({ y: 0, animated: true });
      return;
    }
    if (!plan.ok) { setErr(plan.hint); return; }
    setErr('');
    plan.run();
  };

  if (booting) {
    return (
      <View style={{ flex: 1, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.lime} />
      </View>
    );
  }

  /* ================= 승인 대기 화면 ================= */
  if (pending) {
    const rejected = pending.status === JOIN_STATUS.REJECTED;
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24 }}>
        <Card style={{ backgroundColor: C.ink, borderColor: C.green, alignItems: 'center', paddingVertical: 28 }}>
          <Text style={{ fontSize: 40 }}>{rejected ? '🙏' : '⏳'}</Text>
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700', marginTop: 10 }}>
            {rejected ? '가입이 거절되었습니다' : '가입 승인을 기다리는 중'}
          </Text>
          <Text style={{ color: C.lime, fontSize: 14, fontWeight: '800', marginTop: 6 }}>{pending.clubName}</Text>
          <Text style={{ color: '#BFE3D3', fontSize: 12, textAlign: 'center', marginTop: 12, lineHeight: 18 }}>
            {rejected
              ? '다른 클럽을 찾아보거나, 클럽 운영진에게 직접 문의해 보세요.'
              : '클럽 운영진이 승인하면 이 화면에서 자동으로 입장합니다.\n앱을 껐다 켜도 됩니다.'}
          </Text>
        </Card>

        <View style={{ marginTop: 16, gap: 8 }}>
          <Btn full tone="ghost" disabled={busy} onPress={doCancelRequest}>
            {rejected ? '다른 클럽 찾기' : '신청 취소하고 다시 고르기'}
          </Btn>
          <Btn full tone="ghost" disabled={busy} onPress={doSkip}>클럽 없이 먼저 둘러보기</Btn>
        </View>
        {err ? <Text style={{ fontSize: 12, color: C.danger, textAlign: 'center', marginTop: 10 }}>{err}</Text> : null}
      </View>
    );
  }

  /* ================= 일반 온보딩 ================= */
  return (
    <ScrollView ref={scrollRef} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, paddingTop: 56, paddingBottom: 48 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: C.ink }}>
        {switching ? '클럽 찾기' : '시작하기'}
      </Text>
      <Text style={{ fontSize: 12, color: C.sub, marginTop: 4 }}>
        {switching
          ? `${myName ? `${myName}님, ` : ''}다른 클럽을 찾아보세요. 둘러보기만 해도 됩니다.`
          : '클럽은 나중에 정해도 됩니다. 빨간 * 표시는 꼭 넣어 주세요.'}
      </Text>

      {/* 내 프로필 — 이미 클럽이 있는 사람에게는 다시 묻지 않는다 */}
      <Card style={{ marginTop: S.lg, display: switching ? 'none' : 'flex' }}>
        <Label required missing={miss('name')} hint="클럽 안에서 보일 이름">내 이름</Label>
        <Field placeholder="이름" value={myName} onChangeText={setMyName} />

        <View style={{ marginTop: S.md }}>
          <Label required missing={miss('gender')} hint="혼합복식 대진에 씁니다">성별</Label>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[['M', '남'], ['F', '여']].map(([k, l]) => (
              <Chip key={k} tone={gender === k ? 'green' : 'outline'} onPress={() => setGender(k)}>{l}</Chip>
            ))}
          </View>
        </View>

        <View style={{ marginTop: S.md }}>
          <Label hint="선택 · 대회 참가 자격 기준">부수</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
            <Chip tone={!busu ? 'green' : 'outline'} onPress={() => setBusu('')}>모름</Chip>
            {BUSU_KEYS.map((b) => (
              <Chip key={b} tone={busu === b ? 'green' : 'outline'} onPress={() => setBusu(b)}>{b}</Chip>
            ))}
          </View>
        </View>

        <View style={{ marginTop: S.md }}>
          <Label required missing={miss('region')} hint="가까운 클럽과 게스트 모집을 찾는 기준">활동 지역</Label>
          <RegionPicker value={myRegion} onChange={setMyRegion} labels={false} />
        </View>

        <View style={{ marginTop: S.md }}>
          <Label required missing={miss('startedAt')} hint="대충이라도 괜찮아요 · 한 번 저장하면 바꿀 수 없습니다">테니스 시작 년월</Label>
          <MonthField value={startedAt} onChange={setStartedAt} />
          <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 5, lineHeight: 15 }}>
            공정한 대회 운영을 위한 구력 확인제도입니다. 잘못 넣으면 회장만 초기화할 수 있으니 신중히 입력하세요.
          </Text>
        </View>
      </Card>

      {/* 탭 */}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
        {TABS.map(([k, label]) => (
          <Pressable key={k} onPress={() => { setTab(k); setErr(''); }}
            style={{
              flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center',
              backgroundColor: tab === k ? C.green : '#fff',
              borderWidth: tab === k ? 0 : 1, borderColor: C.border,
            }}>
            <Text style={{ fontWeight: '800', fontSize: 13, color: tab === k ? C.lime : C.sub }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'find' ? (
        <>
          <Card style={{ marginTop: 12 }}>
            <Label hint="클럽 이름·지역 또는 6자리 초대코드">클럽 검색</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Field placeholder="예: 그린스매시 / 과천 / ABC234"
                autoCapitalize="characters" value={kw} onChangeText={setKw}
                onSubmitEditing={doSearch} returnKeyType="search" style={{ flex: 1 }} />
              <Btn disabled={searching} onPress={doSearch}>{searching ? '…' : '검색'}</Btn>
            </View>
            <Text style={{ fontSize: 11, color: C.faint, marginTop: 8, lineHeight: 16 }}>
              · <Text style={{ fontWeight: '700' }}>초대코드</Text>를 받았다면 그대로 입력하세요 — 승인 없이 바로 가입됩니다.{'\n'}
              · 코드가 없으면 클럽을 찾아 고른 뒤, 맨 아래 <Text style={{ fontWeight: '700' }}>가입하기</Text>를 누르면 가입 신청이 갑니다.{'\n'}
              · 클럽을 고르지 않고 가입하면 클럽 없이 먼저 둘러봅니다.
            </Text>
          </Card>

          {searched && (
            <>
              <SectionTitle right={
                <Chip tone="outline" onPress={() => { setSearched(false); setResults([]); setPicked(null); }}>지우기</Chip>
              }>검색 결과 {results.length}곳{results.length > 1 ? ' · 눌러서 고르기' : ''}</SectionTitle>

              {results.map((c) => (
                <Card key={c.id} style={{
                  marginBottom: S.sm,
                  ...(picked?.id === c.id ? { borderColor: C.green, borderWidth: 2, backgroundColor: C.greenSoft } : {}),
                }}>
                  <Pressable onPress={() => { setPicked(picked?.id === c.id ? null : c); setJoinWay('request'); setPwInput(''); setErr(''); }}
                    accessibilityRole="radio" accessibilityState={{ selected: picked?.id === c.id }}
                    style={{ flexDirection: 'row', gap: 12 }}>
                    {c.image ? (
                      <Image source={{ uri: c.image }} style={{ width: 56, height: 56, borderRadius: R.md }} />
                    ) : (
                      <View style={{
                        width: 56, height: 56, borderRadius: R.md, backgroundColor: C.greenSoft,
                        alignItems: 'center', justifyContent: 'center',
                      }}>
                        <Text style={{ fontSize: 24 }}>🎾</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <Text style={{ fontSize: 15, fontWeight: '800' }}>{c.name}</Text>
                        {c.byCode && <Chip tone="lime">초대코드 확인됨</Chip>}
                        {!c.byCode && c.hasPassword && <Chip tone="outline">🔒 비밀번호</Chip>}
                      </View>
                      {!c.byCode && (
                        <>
                          <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 3 }}>
                            {c.region || '지역 미등록'}
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                            <Text style={{ fontSize: 11.5, color: C.male, fontWeight: '700' }}>
                              남 {c.maleCount || 0}
                            </Text>
                            <Text style={{ fontSize: 11.5, color: C.female, fontWeight: '700' }}>
                              여 {c.femaleCount || 0}
                            </Text>
                            <Text style={{ fontSize: 11.5, color: C.faint }}>
                              총 {c.memberCount || 0}명
                            </Text>
                          </View>
                        </>
                      )}
                    </View>
                    {/* 고르기 표시 */}
                    <View style={{
                      width: 24, height: 24, borderRadius: 12, alignSelf: 'center',
                      borderWidth: picked?.id === c.id ? 7 : 2, borderColor: picked?.id === c.id ? C.green : C.border,
                      backgroundColor: C.surface,
                    }} />
                  </Pressable>

                  {/* 고른 클럽 — 비밀번호가 있으면 입장 방법을 고른다. 처리는 맨 아래 「가입하기」가 */}
                  {picked?.id === c.id && !c.byCode && c.hasPassword && (
                    <View style={{ marginTop: S.md }}>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <Chip tone={joinWay === 'password' ? 'green' : 'outline'} onPress={() => setJoinWay('password')}>🔒 비밀번호로 바로 입장</Chip>
                        <Chip tone={joinWay === 'request' ? 'green' : 'outline'} onPress={() => setJoinWay('request')}>가입 신청 (운영진 승인)</Chip>
                      </View>
                      {joinWay === 'password' && (
                        <View style={{ marginTop: S.sm }}>
                          <Field secureTextEntry placeholder="운영진에게 받은 클럽 비밀번호" value={pwInput} onChangeText={setPwInput} />
                        </View>
                      )}
                    </View>
                  )}
                </Card>
              ))}

              {results.length === 0 && (
                <Card>
                  <Text style={{ fontSize: 12, color: C.sub, lineHeight: 18 }}>
                    검색 결과가 없습니다.{'\n'}
                    클럽 이름 일부만 넣어도 찾아집니다. 그래도 없으면 운영진에게 초대코드를 받거나,
                    직접 <Text style={{ fontWeight: '700' }}>클럽 만들기</Text>로 개설하세요.
                  </Text>
                </Card>
              )}
            </>
          )}
        </>
      ) : tab === 'create' ? (
        <Card style={{ marginTop: 12 }}>
          <Label>클럽 이름</Label>
          <Field placeholder="예: 그린스매시 테니스클럽" value={clubName} onChangeText={setClubName} />

          <View style={{ marginTop: S.md }}>
            <Label hint="다른 사람이 검색할 때 쓰입니다">활동 지역</Label>
            <RegionPicker value={region} onChange={setRegion} labels={false} />
          </View>

          <View style={{ marginTop: S.md }}>
            <Label hint="선택 · 클럽 검색 결과에 표시됩니다">대표 이미지 URL</Label>
            <Field placeholder="https://..." autoCapitalize="none" value={clubImage} onChangeText={setClubImage} />
          </View>

          <View style={{ marginTop: S.md }}>
            <Label hint="선택 · 아는 사람은 승인 없이 바로 입장">클럽 가입 비밀번호</Label>
            <Field placeholder="비워두면 승인제로만 운영" value={joinPw} onChangeText={setJoinPw} />
            <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 5, lineHeight: 15 }}>
              비밀번호를 정해두면 회원이 클럽을 검색해 바로 들어올 수 있습니다.
              비워두면 가입 신청 → 운영진 승인 경로만 열립니다.
            </Text>
          </View>

          <View style={{ marginTop: 14 }}>
            <Label hint="나중에 [클럽 설정]에서 변경 가능">운영 설정</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>코트 면수</Text>
                <Field keyboardType="number-pad" value={courts} onChangeText={setCourts} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>시작</Text>
                <Field placeholder="10:00" value={startTime} onChangeText={setStartTime} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>종료</Text>
                <Field placeholder="13:00" value={endTime} onChangeText={setEndTime} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {[30, 40, 45, 60].map((v) => (
                <Chip key={v} tone={roundMinutes === v ? 'green' : 'outline'} onPress={() => setRoundMinutes(v)}>{v}분/타임</Chip>
              ))}
            </View>
            <Text style={{ fontSize: 11, color: C.green2, marginTop: 6 }}>
              → 총 {roundsFromSettings({ startTime, endTime, roundMinutes })}타임 진행 예정
            </Text>
          </View>

          <Pressable onPress={() => setWithDemo(!withDemo)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 }}>
            <View style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: withDemo ? C.green : '#e7e5e4', alignItems: 'center', justifyContent: 'center' }}>
              {withDemo && <Text style={{ color: C.lime, fontWeight: '700', fontSize: 12 }}>✓</Text>}
            </View>
            <Text style={{ fontSize: 12, color: C.sub }}>데모 회원·모임 데이터로 시작 (체험용)</Text>
          </Pressable>

          <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 12, lineHeight: 15 }}>
            맨 아래 「가입하기」를 누르면 클럽이 만들어지고 내가 회장이 됩니다. 초대코드가 자동 발급되어 [더보기]에서 링크로 바로 초대할 수 있어요.
          </Text>
        </Card>
      ) : null}

      {tab === 'later' && (
        <Card style={{ marginTop: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: C.text }}>클럽 없이 먼저 둘러보기</Text>
          <Text style={{ fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 18 }}>
            클럽 없이도 원포인트 영상, 게스트 모집 게시판, 코트 찾기, 대회 찾기를 볼 수 있습니다.
            클럽은 언제든 [더보기]에서 찾거나 만들 수 있어요.
          </Text>
        </Card>
      )}

      {err ? <Text style={{ fontSize: 12, color: C.danger, textAlign: 'center', marginTop: 12 }}>{err}</Text> : null}

      {/* 마무리 — 언제나 이 버튼 하나 */}
      <View style={{ marginTop: 24 }}>
        <Btn full disabled={busy} onPress={finish}>
          {busy ? '처리 중…' : plan.label}
        </Btn>
        <Text style={{ fontSize: 12, color: plan.ok && !missing.length ? C.sub : C.danger, marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
          {missing.length ? missingText : plan.hint}
        </Text>
      </View>

      {!!svc && (svc.clubs > 0 || svc.members > 0) && (
        <Card style={{ marginTop: S.xl }}>
          <Text style={[F.label, { marginBottom: 10, textAlign: 'center' }]}>{APP_NAME}와 함께하는 중</Text>
          <View style={{ flexDirection: 'row', gap: S.sm }}>
            <StatCard value={(svc.clubs || 0).toLocaleString()} label="클럽" />
            <StatCard value={(svc.members || 0).toLocaleString()} label="회원" />
            <StatCard value={(svc.matches || 0).toLocaleString()} label="누적 경기" />
          </View>
        </Card>
      )}

      <View style={{ marginTop: S.xxl, alignItems: 'center' }}>
        <Pressable onPress={logout} hitSlop={10}>
          <Text style={{ fontSize: 12, color: C.faint }}>다른 계정으로 로그인</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
