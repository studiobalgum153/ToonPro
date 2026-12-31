// 엔진 ON/OFF 설정 (로컬 저장)
export const engineOff = (id: string): boolean => { try { return !!JSON.parse(localStorage.getItem('tp.engineOff') ?? '{}')[id]; } catch { return false; } };
