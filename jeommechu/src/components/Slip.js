/* 처방전 한 장. 화면에도 쓰고, 공유할 때는 card 로 그려 이미지로 찍는다.
   항상 종이색(PAPER)으로 그린다 — 어두운 테마에서도 처방전은 종이다. */
import React, { forwardRef } from 'react';
import { Text, View } from 'react-native';
import { FONT, PAPER as P } from '../ui.js';

const mono = { fontFamily: FONT.mono, fontSize: 11, letterSpacing: 0.6, color: P.ink2 };

function Dash() {
  return <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: P.line }} />;
}

const Slip = forwardRef(function Slip({ f, menu, reason, reasonLabel = '사유', nodded, card = false }, ref) {
  return (
    <View ref={ref} collapsable={false} style={{ backgroundColor: card ? P.bg : 'transparent', padding: card ? 14 : 0 }}>
      <View style={{ backgroundColor: P.paper, borderWidth: 1, borderColor: P.line, borderRadius: card ? 4 : 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={mono}>점메추리알 처방전</Text>
          <Text style={mono}>{f.issued}</Text>
        </View>
        <View style={{ paddingRight: nodded ? 70 : 0 }}>
          <Text style={{ fontWeight: '700', fontSize: 14, color: P.ink }}>{`진단: ${f.dx}`}</Text>
          <Text style={{ fontSize: 12, color: P.ink2, marginTop: 2 }}>{f.dx2}</Text>
        </View>
        <Dash />
        <View>
          <Text style={mono}>{reasonLabel}</Text>
          <Text style={{ fontFamily: FONT.display, fontSize: card ? 24 : 25, lineHeight: card ? 33 : 34, color: P.ink, marginTop: 4, minHeight: card ? 0 : 68 }}>{reason}</Text>
        </View>
        <Dash />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ fontSize: 34 }}>{menu.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={mono}>처방 메뉴</Text>
            <Text style={{ fontWeight: '700', fontSize: 17, color: P.ink }}>{menu.title}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
              {menu.tags.map((tg) => (
                <Text key={tg} style={{ fontSize: 12, color: P.ink2, backgroundColor: P.bg, borderRadius: 6, paddingHorizontal: 7, overflow: 'hidden' }}>{`#${tg}`}</Text>
              ))}
            </View>
          </View>
        </View>
        <View style={{ gap: 6 }}>
          <KV k="식후"><Text style={{ fontWeight: '700' }}>{f.dessert}</Text><Text style={{ color: P.ink2 }}>{` · ${f.dessertWhy}`}</Text></KV>
          <KV k="주의">{f.caution}</KV>
          {f.ctx ? <KV k="변수">{f.ctx}</KV> : null}
        </View>
        {nodded ? (
          <View pointerEvents="none" style={{ position: 'absolute', right: 14, top: 40, width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: P.red, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-14deg' }], backgroundColor: 'rgba(255,253,248,0.8)' }}>
            <Text style={{ fontFamily: FONT.display, fontSize: 16, lineHeight: 18, color: P.red, textAlign: 'center' }}>{'납득\n완료'}</Text>
          </View>
        ) : null}
      </View>
      {card ? (
        <View style={{ backgroundColor: P.yolk, marginTop: 10, borderRadius: 4, paddingVertical: 12, alignItems: 'center' }}>
          <Text style={{ fontFamily: FONT.display, fontSize: 17, color: P.ink }}>반박 시 네가 쏘는 걸로 간주함</Text>
        </View>
      ) : null}
    </View>
  );
});

function KV({ k, children }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Text style={[mono, { width: 34, paddingTop: 2 }]}>{k}</Text>
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 19, color: P.ink }}>{children}</Text>
    </View>
  );
}

export default Slip;
