import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createRequire } from 'node:module';
import { InstallProgress, reconnectEngine, type InstallProgressInfo } from '../webtoon/InstallProgress';

const load = createRequire(import.meta.url);
type Tracker = { start(): void; done(): void; at(key: string): (percent: number, received?: number, total?: number) => void };
const createProgress = load('../../electron/install-progress.cjs') as (send: (v: InstallProgressInfo) => void, models: string[], now: () => number) => Tracker;
type LoginApp = { isPackaged: boolean; getPath(name: string): string; getLoginItemSettings(): { openAtLogin: boolean }; setLoginItemSettings(v: { openAtLogin: boolean }): void };
type FakeFs = { existsSync(p: string): boolean; writeFileSync(p: string, v: string): void };
const autostart = load('../../electron/autostart.cjs') as (app: LoginApp, fs: FakeFs) => { init(): boolean; set(on: boolean): boolean };

afterEach(cleanup);

describe('설치 진행 상황', () => {
  it('단계명, 0~100 전체 진행률, 용량과 속도를 보낸다', () => {
    const sent: InstallProgressInfo[] = [];
    let clock = 0;
    const progress = createProgress((v) => sent.push(v), ['그림 모델', '윤곽 모델'], () => clock);
    progress.start();
    expect(sent.at(-1)).toMatchObject({ percent: 0, done: false });
    const comfy = progress.at('comfy');
    comfy(0, 0, 2e9);
    expect(sent.at(-1)?.message).toBe('1/3 그림 엔진 다운로드 중...');
    clock = 2000;
    comfy(50, 1e9, 2e9);
    expect(sent.at(-1)).toMatchObject({ step: 1, steps: 3, itemPercent: 50, received: 1e9, total: 2e9, speed: 5e8 });
    const half = sent.at(-1)!.percent;
    clock = 3000;
    progress.at('model:0')(10, 1, 10);
    expect(sent.at(-1)?.message).toBe('2/3 그림 모델 다운로드 중...');
    expect(sent.at(-1)!.percent).toBeGreaterThan(half);
    clock = 4000;
    progress.at('writer-install')(0);
    expect(sent.at(-1)?.message).toBe('3/3 글 엔진 설치 중...');
    clock = 5000;
    progress.at('writer-model')(100, 5, 5);
    expect(sent.at(-1)!.percent).toBeLessThan(100);
    expect(sent.map((v) => v.percent)).toEqual([...sent.map((v) => v.percent)].sort((a, b) => a - b));
    progress.done();
    expect(sent.at(-1)).toMatchObject({ message: '모든 엔진 설치가 완료되었습니다!', percent: 100, done: true });
  });

  it('게이지와 용량·속도를 화면에 표시한다', () => {
    render(<InstallProgress installing finished={false} reconnecting={false} connected={false}
      progress={{ message: '2/3 그림 모델 다운로드 중...', percent: 42, item: '그림 모델 (1/5)', itemPercent: 30, received: 2.1e9, total: 6.9e9, speed: 12.3e6, done: false }} />);
    expect(screen.getByText('2/3 그림 모델 다운로드 중...')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '전체 설치 진행률' })).toHaveAttribute('aria-valuenow', '42');
    expect(screen.getByText('그림 모델 (1/5) 30% · 2.10GB / 6.90GB · 12.3MB/s')).toBeInTheDocument();
  });

  it('완료하면 안내를 보여 주고 엔진이 연결될 때까지 다시 확인한다', async () => {
    render(<InstallProgress installing={false} finished reconnecting connected={false} progress={undefined} />);
    expect(screen.getByText('✅ 모든 엔진 설치가 완료되었습니다!')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '전체 설치 진행률' })).toHaveAttribute('aria-valuenow', '100');
    const check = vi.fn().mockResolvedValueOnce('preparing').mockResolvedValueOnce('connected');
    expect(await reconnectEngine(check, 5, 0)).toBe(true);
    expect(check).toHaveBeenCalledTimes(2);
  });
});

describe('연결 도우미 자동 실행', () => {
  const fake = (isPackaged: boolean) => {
    let openAtLogin = false;
    const files = new Set<string>();
    const app: LoginApp = { isPackaged, getPath: () => '/data', getLoginItemSettings: () => ({ openAtLogin }), setLoginItemSettings: (v) => { openAtLogin = v.openAtLogin; } };
    const fs: FakeFs = { existsSync: (p) => files.has(p), writeFileSync: (p) => { files.add(p); } };
    return { auto: autostart(app, fs), again: () => autostart(app, fs) };
  };
  it('처음 실행하면 시작프로그램에 등록한다', () => {
    expect(fake(true).auto.init()).toBe(true);
  });
  it('사용자가 끈 뒤에는 다음 실행에서 다시 켜지 않는다', () => {
    const { auto, again } = fake(true);
    auto.init();
    expect(auto.set(false)).toBe(false);
    expect(again().init()).toBe(false);
    expect(again().set(true)).toBe(true);
  });
  it('개발 실행은 등록하지 않는다', () => {
    expect(fake(false).auto.init()).toBe(false);
  });
});
