import { useState, useSyncExternalStore } from 'react';
import { MonitorDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { installState, promptInstall, subscribeInstall } from '@/pwa';

export function InstallButton() {
  const state = useSyncExternalStore(subscribeInstall, installState, () => 'hidden' as const);
  const [open, setOpen] = useState(false);
  if (state === 'hidden') return null;
  return <>
    <Button size="sm" onClick={async () => { if (!(await promptInstall())) setOpen(true); }}><MonitorDown size={14}/>앱 설치</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ToonPro 설치</DialogTitle>
          <DialogDescription>설치하면 독립 창으로 열리고, 한 번 접속한 뒤에는 인터넷 없이도 실행됩니다.</DialogDescription>
        </DialogHeader>
        {state === 'ios' ? <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Safari에서 <b>공유</b> 버튼(네모에서 위로 향하는 화살표)을 누릅니다.</li>
          <li>목록에서 <b>홈 화면에 추가</b>를 선택합니다.</li>
          <li>오른쪽 위 <b>추가</b>를 누르면 홈 화면에 아이콘이 생깁니다.</li>
        </ol> : <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>주소창 오른쪽의 설치 아이콘, 또는 브라우저 메뉴의 <b>앱 설치</b>·<b>홈 화면에 추가</b>를 선택하세요.</li>
          <li>편집기 미리보기에서는 설치되지 않습니다. 게시된 주소를 새 탭에서 열어 주세요.</li>
        </ul>}
      </DialogContent>
    </Dialog>
  </>;
}
