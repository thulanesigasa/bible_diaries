import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const mobileRequire = createRequire(new URL('../../mobile/package.json', import.meta.url));
const React = mobileRequire('react');
const { renderToStaticMarkup } = mobileRequire('react-dom/server');
const ts = mobileRequire('typescript');

// Render the actual gate and navigator together. The router double records
// screen mounting; a hidden View does not prevent these child effects.
function renderStartup(user, status, bypass = false, verificationHold = false, issue = null, offline = false) {
  const mounted = [];
  const View = ({ children }) => React.createElement('div', null, children);
  const Stack = ({ children }) => React.createElement(React.Fragment, null, children);
  Stack.Protected = ({ guard, children }) => guard ? children : null;
  Stack.Screen = ({ name }) => { mounted.push(name); return null; };
  let stateIndex = 0;
  const mocks = {
    react: { ...React, useState: initial => React.useState([status, issue][stateIndex++] ?? initial) },
    'react-native': { View, Text: View, TouchableOpacity: View, ActivityIndicator: View, Image: View, StyleSheet: { create: s => s } },
    'expo-router': { Stack, useRouter: () => ({ replace() {} }), useSegments: () => ['(auth)', 'login'] },
    './KeyboardForm': { KeyboardForm: View },
    '../src/lib/offline-feed.mjs': { cannotReachService: () => false },
    '../src/lib/supabase': { supabase: {} },
    './MfaSettings': { default: View, __esModule: true },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    'lucide-react-native': Object.fromEntries(
      ['ChevronRight', 'Heart', 'LifeBuoy', 'LockKeyhole', 'LogOut', 'MailCheck',
        'RefreshCw', 'ShieldAlert', 'ShieldCheck', 'Sparkles'].map(name => [name, View]),
    ),
    '../assets/images/icon.png': 'bible-diaries-icon',
  };
  function load(file) {
    const source = readFileSync(new URL(`../../mobile/components/${file}.tsx`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true,
    } });
    const module = { exports: {} };
    vm.runInNewContext(outputText, {
      module, exports: module.exports, require: id => {
        assert.ok(id in mocks, `Unexpected dependency: ${id}`);
        return mocks[id];
      },
    }, { filename: file });
    return module.exports;
  }
  const gate = load('EligibilityGate');
  mocks['./EligibilityGate'] = gate;
  const Navigator = load('AppNavigator').default;
  const markup = renderToStaticMarkup(React.createElement(gate.default, { user, bypass, verificationHold, accent: '#0EA5E9', renderOffline: offline ? () => React.createElement('div', null, 'Offline reading') : undefined }, React.createElement(Navigator, { accent: '#0EA5E9', verificationHold })));
  return { mounted, markup };
}

for (const [name, user, status, bypass] of [
  ['signed out', null, null, false],
  ['checking member access', { id: 'alice' }, null, false],
  ['incomplete registration', { id: 'alice' }, { account: 'alice', setup_required: true }, false],
  ['MFA required', { id: 'alice' }, { account: 'alice', mfa_required: true }, false],
  ['guardian approval pending', { id: 'alice' }, { account: 'alice', ready: false }, false],
  ['stale eligibility after account switch', { id: 'bob' }, { account: 'alice', ready: true }, false],
  ['public route bypass while blocked', { id: 'alice' }, null, true],
]) {
  test(`startup does not mount member screens when ${name}`, () => {
    const { mounted } = renderStartup(user, status, bypass);
    assert.ok(mounted.includes('(auth)'));
    assert.ok(mounted.includes('auth/confirm'));
    assert.ok(mounted.includes('policies/[slug]'));
    assert.ok(mounted.includes('help/[slug]'));
    assert.equal(mounted.includes('(tabs)'), false);
    assert.equal(mounted.includes('post/[id]'), false);
    assert.equal(mounted.includes('chat/[id]'), false);
    assert.equal(mounted.includes('settings/account'), false);
  });
}
test('eligible current account mounts member screens', () => {
  const { mounted } = renderStartup({ id: 'alice' }, { account: 'alice', ready: true });
  assert.ok(mounted.includes('(tabs)'));
  assert.ok(mounted.includes('post/[id]'));
  assert.ok(mounted.includes('chat/[id]'));
  assert.ok(mounted.includes('settings/account'));
});


test('ordinary startup does not flash the account-access screen while checking', () => {
  const { markup } = renderStartup({ id: 'alice' }, null);
  assert.doesNotMatch(markup, /Your account access|Opening your account details|Check again|Sign out/);
  const blocked = renderStartup({ id: 'alice' }, { account: 'alice', ready: false, guardian_status: 'pending' });
  assert.match(blocked.markup, /Waiting for guardian approval/);
});

test('accepting an OTP does not mount Home until the success sheet is acknowledged', () => {
  const user = { id: 'alice' };
  const ready = { account: 'alice', ready: true };
  assert.equal(renderStartup(user, ready, true, true).mounted.includes('(tabs)'), false);
  assert.equal(renderStartup(user, ready, true, false).mounted.includes('(tabs)'), true);
});

test('account check errors show the right recovery action without unlocking member screens', () => {
  const user = { id: 'alice' };
  const email = renderStartup(user, null, false, false, { account: user.id, kind: 'email' });
  assert.match(email.markup, /Confirm your email.*Back to sign in/);
  assert.equal(email.mounted.includes('(tabs)'), false);
  const retry = renderStartup(user, null, false, false, { account: user.id, kind: 'retry' });
  assert.match(retry.markup, /Couldn’t check access.*Check again/);
  assert.doesNotMatch(retry.markup, /Back to sign in/);
  assert.equal(retry.mounted.includes('(tabs)'), false);
});

test('offline reading replaces member routes without bypassing access checks', () => {
  const user = { id: 'alice' };
  const transport = { account: 'alice', kind: 'offline' };
  const cached = renderStartup(user, { account: 'alice', ready: true }, false, false, transport, true);
  assert.match(cached.markup, /Offline reading/);
  assert.equal(cached.mounted.includes('(tabs)'), false);
  assert.equal(cached.mounted.includes('post/[id]'), false);
  const unrelated = renderStartup({ id: 'bob' }, null, false, false, transport, true);
  assert.doesNotMatch(unrelated.markup, /Offline reading/);
});
