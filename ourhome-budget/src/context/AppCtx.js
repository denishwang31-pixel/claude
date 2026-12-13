/* 앱 전역 상태 — 로그인 세션(app/_layout.jsx)과 가계부 데이터(BudgetProvider)
   Court 는 app/_layout 에서 AppCtx 를 내보냈다. 여기선 화면들이 _layout 을 import 하며 생기는
   순환을 피하려고 따로 뺐다. */
import { createContext, useContext } from 'react';

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx) || {};

export const BudgetCtx = createContext(null);
export const useBudget = () => useContext(BudgetCtx) || {};
