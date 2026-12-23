// 구글 Apps Script 배포 주소를 여기에 넣고 APK 를 빌드하면, 선생님들은 서버 주소 없이 바로 로그인·회원가입 화면이 나옵니다.
// 비워 두면 앱 첫 화면에서 주소를 직접 넣거나 '연결 문자열'을 붙여넣습니다.
window.APP_CONFIG = {
  apiUrl: 'https://script.google.com/macros/s/AKfycbzRO8Ysmo6jEhOgGcWSe3bfoTqZVCnABgTjCINMCGmnXpZ8-hwq0L4WxrlZbFF40j4o/exec',
  // 초대 메시지에 넣을 기본 설치 링크 (관리 > 기본 설정에서 바꿀 수 있음). 드라이브 APK — '링크가 있는 모든 사용자' 공유 필요
  installUrl: 'https://drive.google.com/file/d/1zcPmaEuLI5tXPo0TPx_3pn5pIfPZCkIB/view?usp=sharing',
  // 초대 메시지에 함께 넣을 그림 설명서 링크 (드라이브 '사용설명서' 폴더 · 관리 > 기본 설정에서 바꿀 수 있음)
  manualUrl: 'https://drive.google.com/drive/folders/17rR9nWgYKuT5xPSbs4Mg4JetBv0qSvoy',
  version: '1.7.0',
};
