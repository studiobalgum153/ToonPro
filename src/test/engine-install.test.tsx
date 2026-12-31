import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRequire } from 'node:module';
import { EngineInstall } from '../webtoon/EngineInstall';

const checkVram = createRequire(import.meta.url)('../../electron/install-policy.cjs') as (spec: { ok: boolean; vram: number }, options?: { forceLowVram: unknown }) => void;
const low = { name: 'GTX 1650', vram: 4, ram: 16, ok: false, tier: 'none' as const, freeGB: 50, installed: false };
afterEach(cleanup);
describe('낮은 VRAM 강제 설치', () => {
  it('4GB에서도 무시하고 자동 설치를 누를 수 있고 강제 옵션을 전달한다', () => {
    const install = vi.fn();
    render(<EngineInstall spec={low} installing={false} onInstall={install} />);
    const button = screen.getByRole('button', { name: '무시하고 자동 설치' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(install).toHaveBeenCalledWith(true);
    expect(() => checkVram(low, { forceLowVram: true })).not.toThrow();
  });
  it('명시적으로 무시하지 않은 낮은 VRAM 설치는 경고로 중단한다', () => {
    expect(() => checkVram(low)).toThrow('무시하고 자동 설치');
    expect(() => checkVram(low, { forceLowVram: 'true' })).toThrow();
  });
  it('설치 중 중복 실행과 저장 공간 부족은 무시할 수 없다', () => {
    const { rerender } = render(<EngineInstall spec={low} installing={true} onInstall={vi.fn()} />);
    expect(screen.getByRole('button', { name: '무시하고 자동 설치' })).toBeDisabled();
    rerender(<EngineInstall spec={{ ...low, freeGB: 29 }} installing={false} onInstall={vi.fn()} />);
    expect(screen.getByRole('button', { name: '무시하고 자동 설치' })).toBeDisabled();
  });
});