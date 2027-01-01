import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { scryptSync } from 'node:crypto';
import { matchesAdminPassword } from '../lib/admin-password.server';
import { AdminGate } from '../webtoon/AdminGate';

const check = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => check }));
vi.mock('../lib/admin.functions', () => ({ checkAdminPassword: vi.fn() }));
vi.mock('../webtoon/WebControlRoom', () => ({ WebControlRoom: () => <div role="dialog" aria-label="제작자 관제실" /> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function open() {
  render(<AdminGate><span>ToonPro</span></AdminGate>);
  fireEvent(window, new Event('tp-admin-open'));
}
describe('웹 관리자 확인', () => {
  it('기존 Electron scrypt 규칙으로 올바른 비밀번호만 허용한다', async () => {
    const hash = scryptSync('test-only-password', 'toonpro-admin', 32).toString('hex');
    expect(await matchesAdminPassword('test-only-password', hash)).toBe(true);
    expect(await matchesAdminPassword('wrong', hash)).toBe(false);
  });
  it('웹에서 확인하면 관제실을 열고 비밀번호 창은 닫는다', async () => {
    check.mockResolvedValue(true); open();
    expect(screen.queryByText(/설치 프로그램/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('관리자 비밀번호'), { target: { value: 'test-only' } });
    fireEvent.submit(screen.getByRole('button', { name: /^확인$/ }).closest('form')!);
    await waitFor(() => expect(screen.getByRole('dialog', { name: '제작자 관제실' })).toBeInTheDocument());
    expect(check).toHaveBeenCalledWith({ data: { password: 'test-only' } });
    expect(screen.queryByRole('dialog', { name: '관리자 인증' })).not.toBeInTheDocument();
  });
  it('잘못된 비밀번호로는 관제실을 열지 않는다', async () => {
    check.mockResolvedValue(false); open();
    fireEvent.change(screen.getByLabelText('관리자 비밀번호'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: /^확인$/ }));
    await screen.findByText('비밀번호가 다릅니다. 5번 틀리면 1분간 잠깁니다.');
    expect(screen.queryByRole('dialog', { name: '제작자 관제실' })).not.toBeInTheDocument();
  });
  it('웹 확인 요청이 실패하면 관제실을 열지 않고 재시도를 허용한다', async () => {
    check.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true); open();
    fireEvent.change(screen.getByLabelText('관리자 비밀번호'), { target: { value: 'test-only' } });
    fireEvent.click(screen.getByRole('button', { name: /^확인$/ }));
    await screen.findByText('비밀번호 확인에 실패했습니다. 인터넷 연결을 확인하고 다시 시도하세요.');
    expect(screen.queryByRole('dialog', { name: '제작자 관제실' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^확인$/ }));
    await screen.findByRole('dialog', { name: '제작자 관제실' });
  });
});
