/* Firebase JS SDK 를 React Native 판으로 고르게 한다.
   package.json "exports" 해석이 켜져 있으면(SDK 53 부터 기본) firebase/app 과 @firebase/auth 가
   서로 다른 사본으로 들어와 "Component auth has not been registered yet" 으로 시작하자마자 죽는다.
   테니스 앱(tennis-match/metro.config.js)에서 확인한 설정 그대로다. */
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.unstable_enablePackageExports = false;

module.exports = config;
