/* ============================================================
   송금 뒤 납부 신고 — 앱 어디에서나 동작하는 두 가지 (2026-12-24, src/lib/payReport.js)

   1) 「송금하셨나요?」 팝업 — 송금 버튼을 눌렀던 회원이 앱에 다시 들어오면 한 번 묻는다.
      [예] = 그 회비 납부 신고 + 공유 안내 / [아니오] = 닫기. 같은 회비에 한 번만(payPrompt.js).
   2) 공유로 바로 신고(안드로이드, 새 빌드부터) — 송금 완료 화면 [공유] → Court 를 고르면
      로그인한 회원 본인의 미납 회비 중 맞는 달로 납부 신고를 올리고 공유 문구를 증거로 남긴다.
      신원은 공유한 계정으로 정한다(문구 속 이름은 가려져 와서 쓰지 않는다).

   화면은 그리지 않는다 — 하단 탭 레이아웃(app/(tabs)/_layout.jsx)에 한 번 얹는다.
   ============================================================ */
import { useCallback, useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useRouter } from 'expo-router';
import { fileFeeClaim, getMyFeesOnce } from '../lib/firestore';
import { reportFromText, reportNote, pickPeriod, METHOD_NAME } from '../lib/payReport';
import { promptDue, markAsked, pendingKey } from '../lib/payPrompt';
import { useIncomingShare, shareSupported } from '../lib/shareIntent';
import { todayYmd } from '../lib/today';

const monthLabel = (key) => {
  const [y, m] = String(key).split('-');
  return m ? `${y}년 ${Number(m)}월` : `${y}년`;
};

export function PayFollowUp({ clubId, me }) {
  const router = useRouter();
  const asking = useRef(false);
  const goMyFees = useCallback(
    () => router.push({ pathname: '/(tabs)/more', params: { open: 'myfees', from: 'home' } }),
    [router],
  );

  /* ---- 1) 「송금하셨나요?」 ---- */
  const check = useCallback(async () => {
    if (!clubId || !me || asking.current) return;
    const p = await promptDue(clubId);
    if (!p) return;
    asking.current = true;
    await markAsked(p);   // 한 번만 — 답을 고르기 전에 앱이 꺼져도 다시 묻지 않는다
    Alert.alert(
      '송금하셨나요?',
      `${monthLabel(p.key)} 회비 ${Number(p.amount || 0).toLocaleString()}원 (${METHOD_NAME[p.method] || '송금'})`,
      [
        { text: '아니오', style: 'cancel', onPress: () => { asking.current = false; } },
        {
          text: '예',
          onPress: async () => {
            /* 송금 버튼을 타고 간 뒤의 [예] = 자동 확정 대상(linked) */
            const rep = { method: p.method, amount: p.amount, paidAt: todayYmd(), evidence: '', via: 'prompt', linked: true };
            try { await fileFeeClaim(clubId, me, p.key, reportNote(rep), rep); } catch (e) { /* 아래 안내는 그대로 */ }
            asking.current = false;
            Alert.alert(
              '납부 신고를 보냈습니다',
              `송금 버튼을 거쳐 신고해서 곧 납부 확정으로 바뀝니다(금액·계좌가 다르면 총무가 확인).${shareSupported()
                ? '\n\n송금 앱의 완료 화면에서 [공유] → Court 를 고르면 송금 내역이 증거로 함께 저장됩니다.' : ''}`,
            );
          },
        },
      ],
      { cancelable: true, onDismiss: () => { asking.current = false; } },
    );
  }, [clubId, me]);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => sub?.remove?.();
  }, [check]);

  /* ---- 2) 공유로 바로 신고 ---- */
  const { hasShareIntent, shareIntent, resetShareIntent } = useIncomingShare();
  useEffect(() => {
    if (!hasShareIntent) return;
    const text = String(shareIntent?.text || shareIntent?.webUrl || '').trim();
    resetShareIntent();
    if (!text) return;
    if (!clubId || !me) {
      Alert.alert('로그인이 필요합니다', '클럽에 들어간 뒤 송금 앱에서 다시 [공유] → Court 를 골라 주세요.');
      return;
    }
    (async () => {
      try {
        const rep = { ...reportFromText(text, todayYmd()), via: 'share' };
        const mine = await getMyFeesOnce(clubId, me);
        const pk = await pendingKey(clubId);
        const key = pickPeriod(mine.periods, rep.amount, pk);
        rep.linked = !!pk && pk === key;   // 그 회비의 송금 버튼을 타고 갔으면 자동 확정 대상
        if (!key) {
          Alert.alert('신고할 미납 회비가 없습니다', '이미 모두 납부 처리되어 있거나, 아직 클럽이 회비를 만들지 않았습니다. 궁금하면 총무에게 문의해 주세요.');
          return;
        }
        await fileFeeClaim(clubId, me, key, reportNote(rep), rep);
        await markAsked({ clubId, key });   // 공유로 신고했으면 「송금하셨나요?」는 다시 묻지 않는다
        Alert.alert(
          '납부 신고를 보냈습니다',
          `${monthLabel(key)} 회비 · ${reportNote(rep)}\n공유한 송금 내역을 증거로 함께 보냈습니다. ${rep.linked ? '송금 버튼을 거쳐 보내서 곧 납부 확정으로 바뀝니다(금액·계좌가 다르면 총무가 확인).' : '총무가 확인하면 납부 완료로 바뀝니다.'}`,
          [{ text: '확인' }, { text: '내 회비 보기', onPress: goMyFees }],
        );
      } catch (e) {
        Alert.alert('신고를 보내지 못했습니다', '인터넷 연결을 확인하고 송금 앱에서 다시 [공유] → Court 를 골라 주세요.');
      }
    })();
  }, [hasShareIntent]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

export default PayFollowUp;
