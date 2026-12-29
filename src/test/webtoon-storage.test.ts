import 'fake-indexeddb/auto';
import { Blob as NodeBlob } from 'node:buffer';
import { describe, it, expect } from 'vitest';
import { clearAll, loadDoc, loadLayer, saveProject } from '@/webtoon/storage';
import { sampleDoc } from '@/webtoon/types';
describe('원고와 레이어 자동 저장',()=>{
 it('원고와 이미지가 함께 저장되고 다시 열어 복구된다',async()=>{
  await clearAll();const doc=sampleDoc();doc.title='복구할 원고';const blob=new NodeBlob(['local pixels'],{type:'image/png'}) as unknown as Blob;
  await saveProject(doc,[['layer-test',blob]],[]);
  expect((await loadDoc())?.doc.title).toBe('복구할 원고');
  expect((await loadLayer('layer-test'))?.size).toBe(blob.size);
  await saveProject({...doc,title:'수정본'},[],['layer-test']);
  expect((await loadDoc())?.doc.title).toBe('수정본');expect(await loadLayer('layer-test')).toBeUndefined();
 });
});
