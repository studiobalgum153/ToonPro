import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { link, findRoot } = createRequire(import.meta.url)('../../electron/engine-link.cjs') as {
  link(src: string, engine: string, root: string, now?: number): { engine: string | null; backup: string | null; message: string };
  findRoot(src: string): string | null;
};

describe('기존 폴더 직접 연결', () => {
  let tmp = '';
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-link-')); });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const portable = () => {
    const src = path.join(tmp, 'ComfyUI_windows_portable');
    fs.mkdirSync(path.join(src, 'ComfyUI', 'models'), { recursive: true });
    fs.writeFileSync(path.join(src, 'run_nvidia_gpu.bat'), '');
    return src;
  };

  it('engine 폴더에 파일이 있어도 거부하지 않고 연결하며, 기존 파일은 지우지 않는다', () => {
    const src = portable(), root = path.join(tmp, 'ToonPro'), engine = path.join(root, 'engine');
    fs.mkdirSync(engine, { recursive: true });
    fs.writeFileSync(path.join(engine, 'old.txt'), 'keep');
    const done = link(src, engine, root, 1);
    expect(done.message).toBe('기존 폴더 연결 완료');
    expect(fs.existsSync(path.join(engine, 'run_nvidia_gpu.bat'))).toBe(true);
    expect(fs.readFileSync(path.join(done.backup!, 'old.txt'), 'utf8')).toBe('keep');
  });
  it('ComfyUI·models 같은 하위 폴더를 골라도 엔진 폴더를 찾아 연결한다', () => {
    const src = portable();
    expect(findRoot(path.join(src, 'ComfyUI', 'models'))).toBe(src);
    expect(findRoot(tmp)).toBe(src);
  });
  it('엔진을 찾지 못한 폴더(ollama 등)도 오류 없이 경로를 등록한다', () => {
    const src = path.join(tmp, 'ollama'), root = path.join(tmp, 'ToonPro');
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, 'model.bin'), 'x');
    const done = link(src, path.join(root, 'engine'), root);
    expect(done.message).toContain('기존 폴더 연결 완료');
    expect(JSON.parse(fs.readFileSync(path.join(root, 'linked.json'), 'utf8')).path).toBe(src);
  });
});

const rpc = vi.fn();
vi.mock('../webtoon/bridge', () => ({ rpc: (...a: unknown[]) => rpc(...a) }));

describe('추가 엔진 체크 상태 저장', () => {
  const engines = [
    { id: 'lora', name: '작가 화풍 학습 (LoRA)', locked: false, unlocked: true, installed: false, on: false },
    { id: 'online', name: '온라인 AI 웹허브 (라이트)', locked: true, unlocked: true, installed: true, on: true },
  ];
  beforeEach(() => { localStorage.clear(); rpc.mockReset(); rpc.mockImplementation(async (m: string) => (m === 'engineList' ? engines : undefined)); });
  afterEach(cleanup);

  it('체크하면 바로 저장하고, 창을 닫았다 다시 열어도 체크가 유지된다', async () => {
    const { ExtraEngines } = await import('../webtoon/ExtraEngines');
    const first = render(<ExtraEngines />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /LoRA/ }));
    expect(JSON.parse(localStorage.getItem('tp.enginePick')!)).toEqual(['lora']);
    expect(rpc).toHaveBeenCalledWith('enginePick', ['lora']);
    first.unmount();
    rpc.mockImplementation(async () => { throw new Error('연결 도우미 꺼짐'); });
    render(<ExtraEngines />);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /LoRA/ })).toBeChecked());
  });
  it('온라인 AI 웹허브는 설치 대상이 아니어서 체크박스와 설치 패키지 검사가 없다', async () => {
    const { ExtraEngines } = await import('../webtoon/ExtraEngines');
    render(<ExtraEngines />);
    expect(await screen.findByText(/온라인 AI 웹허브/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /웹허브/ })).toBeNull();
    expect(screen.getByRole('button', { name: '설치 시작' })).toBeDisabled();
  });
});
