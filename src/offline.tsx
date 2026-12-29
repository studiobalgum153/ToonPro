import { createRoot } from 'react-dom/client';
import { Toaster } from '@/components/ui/sonner';
import Workspace from '@/webtoon/Workspace';
import './styles.css';

createRoot(document.getElementById('root')!).render(<><Workspace /><Toaster /></>);
