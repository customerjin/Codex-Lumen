import { describe, expect, test, vi } from 'vitest';

vi.mock('../src/config.js', () => ({
  DATA_DIR: '/tmp/happycodex-codex-config-test',
}));

const { buildCodexPermissionArgs } = await import('../src/codex-config.js');

describe('buildCodexPermissionArgs', () => {
  test('uses only the Codex bypass flag in unattended mode', () => {
    expect(
      buildCodexPermissionArgs({
        unattended: true,
        approvalMode: 'never',
        sandbox: 'danger-full-access',
      }),
    ).toEqual(['--dangerously-bypass-approvals-and-sandbox']);
  });

  test('uses ordinary approval and sandbox flags when unattended mode is off', () => {
    expect(
      buildCodexPermissionArgs({
        unattended: false,
        approvalMode: 'never',
        sandbox: 'danger-full-access',
      }),
    ).toEqual([
      '--ask-for-approval',
      'never',
      '--sandbox',
      'danger-full-access',
    ]);
  });
});
