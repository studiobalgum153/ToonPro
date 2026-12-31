// VRAM 권장은 명시적으로 무시할 수 있지만 드라이버·디스크 검사는 설치기에서 유지합니다.
module.exports = function checkVram(spec, options) {
  if (!spec.ok && options?.forceLowVram !== true) {
    throw new Error(`그래픽 메모리 ${spec.vram}GB: 내 PC 그림 생성에는 6GB 이상을 권장합니다. 경고를 확인한 뒤 무시하고 자동 설치를 선택할 수 있습니다.`);
  }
};