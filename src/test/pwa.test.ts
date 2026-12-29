import { describe, it, expect } from 'vitest';
import { swRefused } from '@/pwa';

describe('오프라인 실행 등록 조건', () => {
  it('게시된 주소와 사용자 도메인에서는 켠다', () => {
    expect(swRefused('toonpro.lovable.app', '', false, true)).toBe(false);
    expect(swRefused('preview-v2--shop.example.com', '', false, true)).toBe(false);
  });
  it('미리보기·개발·프레임·끄기 주소에서는 켜지 않는다', () => {
    expect(swRefused('id-preview--f0027f4c-7906-48aa-aa3c-666f1dfd1d8d.lovable.app', '', false, true)).toBe(true);
    expect(swRefused('preview-12--abc.lovable.app', '', false, true)).toBe(true);
    expect(swRefused('project--abc-dev.lovable.app', '', false, true)).toBe(true);
    expect(swRefused('abc.lovableproject.com', '', false, true)).toBe(true);
    expect(swRefused('toonpro.lovable.app', '?sw=off', false, true)).toBe(true);
    expect(swRefused('toonpro.lovable.app', '', true, true)).toBe(true);
    expect(swRefused('localhost', '', false, false)).toBe(true);
  });
});
